import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import React, { useEffect, useState } from "react";
import { friendly } from "./errors";
import { RoomBar } from "./RoomBar";
import { type Guide, type Line, findDocument, lineText, parseMobalytics, stageFor } from "./mobaGuide";
import { Gems, LookFor, Notes, picsOf } from "./GuideParts";
import GuideTreeCard from "./GuideTree";
import "./guide.css";

/** Saved guides: the guides themselves, the one showing, the stage picked for each, and the rewards you ticked. */
export type GuideStore = { list: Guide[]; active: string | null; stage: Record<string, number>; done: Record<string, string[]> };
export const emptyStore: GuideStore = { list: [], active: null, stage: {}, done: {} };

export const loadGuides = () => invoke<GuideStore>("guides_get").then((s) => ({ ...emptyStore, ...s })).catch(() => emptyStore);
export const saveGuides = (s: GuideStore) => invoke("guides_save", { v: s });

/** Reads the guide open in Web tools > Mobalytics and saves it (newest first, and the one showing). */
export async function addGuideFromPage(): Promise<Guide> {
  const r = await invoke<{ url: string; state: unknown }>("webtool_read_guide");
  const found = findDocument(r.state);
  if (!found) throw new Error("That page has no build guide in it. Open a build guide on Mobalytics (its address has /builds/ in it).");
  const g = parseMobalytics(found, r.url);
  const s = await loadGuides();
  await saveGuides({ ...s, list: [g, ...s.list.filter((x) => x.url !== g.url)], active: g.url });
  return g;
}

/** A line of the writer's notes: gems, items and passives they named stand out. */
export function GuideLine({ l }: { l: Line }) {
  return (
    <div className={`gd-line ${l.list ? "li" : ""}`}>
      {l.parts.map((p, i) => p.kind && p.kind !== "link"
        ? <span key={i} className={`gd-thing ${/support/i.test(p.kind) ? "sup" : /gem/i.test(p.kind) ? "gem" : "item"}`}>{p.t}</span>
        : <span key={i}>{p.t}</span>)}
    </div>
  );
}

/** "Regex: …" and "For an in-depth explanation … click here." aren't priorities: leave them out of "What to look for". */
const lookFor = (lines: Line[]) => lines.filter((l) => { const t = lineText(l); return t && !/"[^"]+"/.test(t) && !/click here/i.test(t); });

/** One guide, stage by stage: searches, what to look for, gear, gems and where to get them, notes, quest rewards. */
export default function GuideView({ store, setStore, level }: { store: GuideStore; setStore: (s: GuideStore) => void; level: number | null }) {
  const g = store.list.find((x) => x.url === store.active) ?? store.list[0];
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [showRewards, setShowRewards] = useState(window.innerWidth < 1100);
  const [pane, setPane] = useState("");
  // 11 Dec, his pick "C" from three mock-ups: the stage's cards on the left, the tree (and where to get gems, how to play)
  // in tabs on the right, so a stage fits on one 2560x1440 screen. Upright screens (1440 wide) put the tabs under the
  // cards with a taller tree; small windows get one column of cards.
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => { const f = () => setWin({ w: window.innerWidth, h: window.innerHeight }); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const layout = win.w >= 1100 ? "c" : "stack";
  const sideBySide = win.w >= 1900;
  if (!g) return null;
  const here = level ? stageFor(g, level) : null;
  const pick = store.stage[g.url] ?? here ?? 0;
  const s = g.stages[Math.min(pick, g.stages.length - 1)];
  const done = new Set(store.done[g.url] ?? []);
  const flash = (t: string) => { setNote(t); window.setTimeout(() => setNote((n) => (n === t ? "" : n)), 2500); };
  const setStage = (i: number) => setStore({ ...store, stage: { ...store.stage, [g.url]: i } });
  const tick = (q: string) => {
    const d = new Set(done);
    if (d.has(q)) d.delete(q); else d.add(q);
    setStore({ ...store, done: { ...store.done, [g.url]: [...d] } });
  };
  const saveF10 = async (name: string, text: string) => {
    try {
      const v = await invoke<{ saved: { name: string; text: string }[] }>("searches_get");
      if (v.saved.some((x) => x.text === text)) { flash("Already in your F10 searches"); return; }
      await invoke("searches_save", { list: [...v.saved, { name, text }] });
      flash("Saved: it's in the F10 Searches window");
    } catch (e) { flash(friendly(e)); }
  };
  const acts = [...new Set(g.rewards.map((r) => r.act))];
  const pics = picsOf(g.stages);
  const date = g.updated ? new Date(g.updated).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";

  return (
    <div className={`gd ${layout !== "stack" ? "gd-wide" : ""}`}>
      <div className="gd-head">
        <b className="gd-title">{g.title}</b>
        <span className="gd-chip">Mobalytics · {g.author}{date ? ` · updated ${date}` : ""}</span>
        {(g.asc || g.cls) && <span className="gd-chip">{g.asc || g.cls}</span>}
        <span className="grow" />
        <button className="link small" onClick={() => invoke("open_url", { url: g.url })}>Open the guide</button>
      </div>

      {g.stages.length > 0 && (
        <div className="gd-tabs" role="tablist">
          {g.stages.map((x, i) => (
            <button key={i} role="tab" aria-selected={x === s} className={`gd-tab ${x === s ? "on" : ""}`} onClick={() => setStage(i)}>
              {x.title}{here === i && <span className="gd-you">you're here</span>}
            </button>
          ))}
        </div>
      )}

      {s && (() => {
        const search = s.searches.length > 0 && (
          <div className="gd-card" key="search">
            <h3>Search at vendors and in your stash</h3>
            {s.searches.map((q) => (
              <div key={q.text} className="gd-search">
                <code>{q.text}</code>
                <div className="gd-actions">
                  <RoomBar used={q.text.length} />
                  <button className="small" onClick={() => invoke("copy_text", { text: q.text }).then(() => flash("Copied"))}>Copy</button>
                  <button className="small" title="Open a vendor or your stash in game first" onClick={() => invoke("search_type", { text: q.text }).then(() => flash("Put in the game's search box")).catch((e) => flash(friendly(e)))}>Put in game</button>
                  <button className="small" onClick={() => saveF10(`${g.asc || g.cls}: ${s.title}`, q.text)}>Save to F10</button>
                </div>
              </div>
            ))}
            {note && <p className="muted small">{note}</p>}
          </div>
        );
        const look = lookFor(s.gearNotes).length > 0 && (
          <div className="gd-card gd-span2" key="look">
            <h3>What to look for</h3>
            <LookFor lines={lookFor(s.gearNotes)} pics={pics} />
          </div>
        );
        const gems = s.gems.length > 0 && (
          <div className="gd-card" key="gems">
            <h3>Gems</h3>
            <Gems gems={s.gems} pics={pics} />
          </div>
        );
        const where = s.gemNotes.length > 0 && (
          <div className="gd-card gd-span2" key="where">
            <h3>Where to get them</h3>
            <Notes lines={s.gemNotes} pics={pics} />
          </div>
        );
        const gear = s.gear.length > 0 && (
          <div className="gd-card" key="gear">
            <h3>Gear</h3>
            <div className="gd-gear-list">
            {s.gear.map((x, i) => (
              <div key={i} className="gp-slot" title={x.mods.length ? `${x.name}\n${x.mods.join("\n")}` : x.name}>
                <span className="gp-pic">{x.icon ? <img src={x.icon} alt="" /> : <span>{x.slot.slice(0, 1)}</span>}</span>
                <span className="gp-slot-name">{x.slot}</span>
                <span className="gp-gear"><span className={x.unique ? "gd-unique" : ""}>{x.name}</span>
                  {x.mods.length > 0 && <span className="muted small">{x.mods.join(" · ")}</span>}</span>
              </div>
            ))}
            </div>
          </div>
        );
        const how = s.notes.length > 0 && (
          <div className="gd-card gd-span2" key="how">
            <h3>How to play this stage</h3>
            <Notes lines={s.notes} pics={pics} />
          </div>
        );
        const wide = layout !== "stack";
        const tree = <GuideTreeCard key="tree" g={g} stage={g.stages.indexOf(s)} height={!wide ? 460 : sideBySide ? 600 : Math.min(900, Math.max(520, win.h - 1100))} />;
        /** Cards behind small tabs, so the stage fits on one screen. */
        const tabbed = (panes: [string, React.ReactNode][]) => {
          const shown = panes.filter(([, n]) => n);
          const cur = shown.find(([k]) => k === pane) ?? shown[0];
          return shown.length > 0 && (
            <div className="gd-col gd-tabbed">
              <div className="gd-tabs small">{shown.map(([k]) => <button key={k} className={`gd-tab ${cur?.[0] === k ? "on" : ""}`} onClick={() => setPane(k)}>{k}</button>)}</div>
              {cur?.[1]}
            </div>
          );
        };
        if (layout === "c") return (
          <div className={`gd-lay-c ${sideBySide ? "side" : "under"}`}>
            <div className="gd-lay-c-left">{search}{gems}{look}{gear}</div>
            {tabbed([["Passive tree", tree], ["Where to get gems", where], ["How to play", how]])}
          </div>
        );
        return (
          <>
            <div className="gd-grid">{search}{look}{gems}{where}{gear}{how}</div>
            {tree}
          </>
        );
      })()}

      {g.rewards.length > 0 && (
        <div className={`gd-card gd-rewards ${layout !== "stack" ? "wide" : ""}`}>
          <h3>
            <button className="gd-fold" aria-expanded={showRewards} onClick={() => setShowRewards(!showRewards)}>{showRewards ? "▾" : "▸"} Quest rewards to take</button>
            <span className="muted small"> ({g.rewards.filter((r) => done.has(r.quest)).length} of {g.rewards.length} done)</span>
          </h3>
          {showRewards && acts.map((a) => (
            <div key={a} className="gd-act">
              <div className="gd-act-name">{a}</div>
              {g.rewards.filter((r) => r.act === a).map((r) => (
                <label key={r.quest} className={`gd-reward ${done.has(r.quest) ? "done" : ""}`}>
                  <input type="checkbox" checked={done.has(r.quest)} onChange={() => tick(r.quest)} />
                  <span><b>{r.quest}</b>{r.area ? <span className="muted"> ({r.area})</span> : null}{r.what ? `: ${r.what}` : ""}</span>
                </label>
              ))}
            </div>
          ))}
        </div>
      )}

      {g.notes.length > 0 && (
        <div className={`gd-notes ${layout !== "stack" ? "wide" : ""}`}>
          {g.notes.map((n) => (
            <div key={n.title} className="gd-card">
              <button className="gd-fold" aria-expanded={open === n.title} onClick={() => setOpen(open === n.title ? null : n.title)}>
                {open === n.title ? "▾" : "▸"} {n.title || "Notes"}
              </button>
              {open === n.title && <Notes lines={n.lines} pics={pics} />}
            </div>
          ))}
        </div>
      )}
      <p className="muted small">From {g.author}'s guide on Mobalytics. Open it there for videos and comments.</p>
    </div>
  );
}

/** The levelling window's strip (F8): this stage's search, and what the guide says to pick up in the zone you're in. */
export function GuideStrip({ zone, level }: { zone: string | null; level: number | null }) {
  const [store, setStore] = useState<GuideStore | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    loadGuides().then(setStore);
    const c = listen("guides-changed", () => loadGuides().then(setStore));
    return () => { c.then((f) => f()); };
  }, []);
  const g = store?.list.find((x) => x.url === store.active) ?? store?.list[0];
  if (!g) return null;
  const s = g.stages[level ? stageFor(g, level) : (store?.stage[g.url] ?? 0)];
  const z = (zone ?? "").toLowerCase().replace(/^the /, "");
  const atZone = (t: string) => z.length > 2 && t.toLowerCase().includes(z);
  const gemsHere = s ? s.gemNotes.filter((l) => atZone(lineText(l).split(":")[0])) : [];
  const done = new Set(store?.done[g.url] ?? []);
  const rewardsHere = g.rewards.filter((r) => !done.has(r.quest) && (atZone(r.area) || atZone(r.quest)));
  const q = s?.searches[0];
  if (!s) return null;
  return (
    <div className="gd-strip">
      <div className="gd-strip-head"><b>{g.asc || g.cls} guide</b> <span className="muted small">{s.title}</span></div>
      {gemsHere.map((l, i) => <div key={i} className="gd-strip-here">Here: <GuideLine l={l} /></div>)}
      {rewardsHere.map((r) => <div key={r.quest} className="gd-strip-here">Here: <b>{r.quest}</b>{r.what ? ` gives ${r.what}` : ""}</div>)}
      {q && (
        <div className="gd-strip-search">
          <code title={q.text}>{q.text}</code>
          <button className="small" onClick={() => invoke("search_type", { text: q.text }).then(() => setMsg("")).catch((e) => setMsg(friendly(e)))}>Put in game</button>
        </div>
      )}
      {msg && <div className="muted small">{msg}</div>}
    </div>
  );
}
