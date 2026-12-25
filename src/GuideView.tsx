import { LevelTag } from "./LevelTag";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import React, { useEffect, useRef, useState } from "react";
import { friendly } from "./errors";
import { RoomBar } from "./RoomBar";
import { type Guide, type Line, findDocument, lineText, parseMobalytics, rarityClass, stageFor } from "./mobaGuide";
import { GearSet, Gems, gemSets, LookFor, Notes, picsOf } from "./GuideParts";
import { GuideAscendancy, GuideNotables, GuideTreeMap, TreeFallbackNote, treeStage, type TreeFocus } from "./GuideTree";
import { useGuideLevel } from "./useGuideLevel";
import GuidePanels, { type Panel } from "./GuidePanels";
import { watchState, type WatchState } from "./guideWatch";
import { isOwn } from "./ownGuide";
import { SQUIRE_URL } from "./squireGuide";
import BuyGear from "./BuildWishlist";
import PlannerButton from "./PlannerButton";
import TreePlanner, { RoutePanel } from "./TreePlanner";
import BestGains from "./BestGains";
import { useOwned } from "./ownedItems";
import { buyGear, GearGrid, HaveIt, isOwned, Menu, type MenuItem, Stepper, stageName } from "./GuideSteps";
import type { GuideTree as StageTree } from "./mobaGuide";
import { bestGems, missingSlots, slotName } from "./guideBest";
import { gearLevel, stageLevels } from "./useLevels";
import type { Fill } from "./guideBest";
import { usePersist } from "./usePersist";
import "./guide.css";

/** Why an item is there when the guide left its slot empty at this stage. */
const fillNote = (f: Fill) => {
  const next = f.next ? `. Next: ${f.next.name}${f.next.level ? ` at level ${f.next.level}` : ""}` : "";
  if (!f.ready) return "keep what you have until then";
  return f.later ? `not in this stage: ${stageName(f.from)} has it, and you can wear it now` : `still on from ${stageName(f.from)}${next}`;
};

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

const agoShort = (t: number) => { const m = Math.round((Date.now() - t) / 60_000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };

/** The bar of My build's step-by-step guide: how the guide check went, the guide switcher, more menu items, a message. */
export type StepsBar = { status?: React.ReactNode; switcher?: React.ReactNode; menu?: (MenuItem | null | false)[]; notice?: React.ReactNode };

/** One guide, stage by stage: searches, what to look for, gear, gems and where to get them, notes, quest rewards.
 *  With `steps` (My build, 17 Dec 2026) it's laid out step by step; without (the F6 window), as panels. */
export default function GuideView({ store, setStore, level, inGame, steps }: { store: GuideStore; setStore: (s: GuideStore) => void; level: number | null; inGame?: boolean; steps?: StepsBar }) {
  const g = store.list.find((x) => x.url === store.active) ?? store.list[0];
  const [note, setNote] = useState("");
  // Best links for a character with money (23 Dec 2026, his ask), or the guide's own for this stage.
  const [twink, setTwink] = usePersist("guide-best-links", true);
  const [open, setOpen] = useState<string | null>(null);
  const owned = useOwned(g?.game === "Poe2");
  const [focus, setFocus] = useState<TreeFocus>(null);
  // Own builds (ownGuide.ts): the stage whose tree is being planned.
  const [editing, setEditing] = useState<number | null>(null);
  // What the writer last changed (guideWatch.ts), shown on the stage tabs and at the top of a changed stage.
  const [watch, setWatch] = useState<WatchState>(watchState);
  useEffect(() => {
    const f = () => setWatch(watchState());
    window.addEventListener("guide-watch", f);
    const un = listen("guides-changed", f);
    return () => { window.removeEventListener("guide-watch", f); un.then((x) => x()); };
  }, []);
  // Step by step: the part opened under the stage (tree, rewards…), kept between visits; ← / → change stage.
  const [more, setMoreRaw] = useState<string | null>(() => localStorage.getItem("guide-more"));
  const setMore = (v: string | null) => { setMoreRaw(v); try { if (v) localStorage.setItem("guide-more", v); else localStorage.removeItem("guide-more"); } catch { /* not kept */ } };
  const barRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<(d: number) => void>(() => {});
  useEffect(() => {
    if (!steps) return;
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable=true]") || t.isContentEditable)) return;
      navRef.current(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [!!steps]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return null;
  const change = watch.change && watch.change.title === g.title && watch.change.stages ? watch.change : null;
  const changedIn = (title: string) => (change && !(change.seen ?? []).includes(title) ? change.stages?.[title] ?? null : null);
  const seen = (title: string) => {
    if (!change) return;
    const v = { ...watch, change: { ...change, seen: [...(change.seen ?? []), title] } };
    try { localStorage.setItem("guide-watch", JSON.stringify(v)); } catch { /* not kept */ }
    setWatch(v);
  };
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
  const own = isOwn(g) && !inGame;
  const putGuide = (ng: typeof g) => setStore({ ...store, list: store.list.map((x) => (x.url === g.url ? ng : x)) });
  const saveTree = (si: number, t: StageTree) => { putGuide({ ...g, updated: new Date().toISOString(), stages: g.stages.map((x, i) => (i === si ? { ...x, tree: t } : x)) }); setEditing(null); };
  const addStage = () => {
    const name = window.prompt("Name of the new stage (e.g. \"After 3 divines\")", `Stage ${g.stages.length + 1}`);
    if (!name?.trim()) return;
    const last = g.stages[g.stages.length - 1];
    putGuide({ ...g, stages: [...g.stages, { ...last, title: name.trim(), notes: [], tree: last?.tree ? JSON.parse(JSON.stringify(last.tree)) : null }] });
    setStage(g.stages.length);
  };
  const renameStage = (i: number) => {
    const name = window.prompt("New name for this stage", g.stages[i].title);
    if (name?.trim()) putGuide({ ...g, stages: g.stages.map((x, j) => (j === i ? { ...x, title: name.trim() } : x)) });
  };
  const acts = [...new Set(g.rewards.map((r) => r.act))];
  const pics = picsOf(g.stages);
  const date = g.updated ? new Date(g.updated).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
  const si = s ? g.stages.indexOf(s) : -1;

  // Each part of the stage, built once: the panels (F6) and the step-by-step page (My build) lay them out differently.
  const search = !!s && s.searches.length > 0 && (
    <>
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
    </>
  );
  // What you can use here: your level when you're in this stage, else the level it starts at.
  const span = s && g.game === "Poe2" ? stageLevels(g.stages, si) : null;
  const now = !span ? null : level && level >= span.from ? Math.min(level, span.to) : span.from;
  // Slots the writer left out at this stage, from the nearest stage that has them (guideBest.ts).
  const fills = own || !s ? [] : missingSlots(g.stages, si, g.game === "Poe2" ? gearLevel : undefined, now ?? undefined);
  const best = s && g.game === "Poe2" && !own ? bestGems(g.stages, si) : [];
  const better = best.some((b, i) => b.gem !== s!.gems[i]);
  const gemsBody = !!s && s.gems.length > 0 && <>
    {better && <div className="gd-best">
      <button className={`wish-pill ${twink ? "on" : ""}`} aria-pressed={twink} onClick={() => setTwink(true)} title="Support gems have no level requirement, so you can use the endgame ones now. Each needs 5 of an attribute.">Best links</button>
      <button className={`wish-pill ${twink ? "" : "on"}`} aria-pressed={!twink} onClick={() => setTwink(false)} title="Exactly what the writer put at this stage">As the guide has it</button>
    </div>}
    <Gems gems={better && twink ? best.map((b) => b.gem) : s.gems} pics={pics} sets={gemSets(g.stages, si)} now={now} />
    {better && twink && <p className="muted small">The best links the writer gives each skill at any later stage. Support gems have no level requirement, only 5 of an attribute each. Skill gems do: each says its level.</p>}
  </>;
  const gear = !!s && s.gear.length > 0 && (
    <div className="gd-gear-list">
      {s.gear.map((x, i) => (
        <div key={i} className="gp-slot buyable" role="button" tabIndex={0} title={`${x.mods.length ? `${x.name}\n${x.mods.join("\n")}` : x.name}\n\nClick to buy it on the trade site`}
          onClick={() => buyGear(x, g.game)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); buyGear(x, g.game); } }}>
          <span className="gp-pic">{x.icon ? <img src={x.icon} alt="" /> : <span>{x.slot.slice(0, 1)}</span>}</span>
          <span className="gp-slot-name">{slotName(x.slot)}<GearSet mods={x.mods} /></span>
          <span className="gp-gear"><span className={rarityClass(x)}>{x.name}</span>
            {x.mods.length > 0 && <span className="muted small">{x.mods.join(" · ")}</span>}</span>
          {isOwned(owned, x) && <HaveIt />}
          {g.game === "Poe2" && <LevelTag n={gearLevel(x.name)} now={now} />}
        </div>
      ))}
      {fills.map((f, i) => (
        <div key={`f${i}`} className={`gp-slot buyable gd-fill ${f.ready ? "" : "gp-locked"}`} role="button" tabIndex={0} title={`Not in the guide at this stage. ${f.later ? "What to work towards" : "From an earlier stage"}: ${f.from}.\n${f.item.mods.join("\n")}\n\nClick to buy it on the trade site`}
          onClick={() => buyGear(f.item, g.game)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); buyGear(f.item, g.game); } }}>
          <span className="gp-pic">{f.item.icon ? <img src={f.item.icon} alt="" /> : <span>{f.item.slot.slice(0, 1)}</span>}</span>
          <span className="gp-slot-name">{slotName(f.item.slot)}</span>
          <span className="gp-gear"><span className={rarityClass(f.item)}>{f.item.name}</span>
            <span className="muted small">{fillNote(f)}</span></span>
          {isOwned(owned, f.item) && <HaveIt />}
          {g.game === "Poe2" && <LevelTag n={f.level} now={now} />}
        </div>
      ))}
      {!!s.squire?.length && <><div className="gw-sub">The Squire wears</div><GearGrid gear={s.squire} game={g.game} now={now ? now - 1 : now} /></>}
    </div>
  );
  const rewardsDone = g.rewards.filter((r) => done.has(r.quest)).length;
  const rewards = g.rewards.length > 0 && acts.map((a) => (
    <div key={a} className="gd-act">
      <div className="gd-act-name">{a}</div>
      {g.rewards.filter((r) => r.act === a).map((r) => (
        <label key={r.quest} className={`gd-reward ${done.has(r.quest) ? "done" : ""}`}>
          <input type="checkbox" checked={done.has(r.quest)} onChange={() => tick(r.quest)} />
          <span><b>{r.quest}</b>{r.area ? <span className="muted"> ({r.area})</span> : null}{r.what ? `: ${r.what}` : ""}</span>
        </label>
      ))}
    </div>
  ));
  const notes = g.notes.length > 0 && g.notes.map((n) => (
    <div key={n.title} className="gd-note">
      <button className="gd-fold" aria-expanded={open === n.title} onClick={() => setOpen(open === n.title ? null : n.title)}>
        {open === n.title ? "▾" : "▸"} {n.title || "Notes"}
      </button>
      {open === n.title && <Notes lines={n.lines} pics={pics} />}
    </div>
  ));
  // A stage the writer left without a tree shows the last tree before it, with a note saying so.
  const ti = s ? treeStage(g, si) : -1;
  const hasTree = ti >= 0;
  const treeBody = !s ? null : own && editing === si
    ? <TreePlanner key={si} g={g} stage={si} guides={store.list} onSave={(t) => saveTree(si, t)} onClose={() => setEditing(null)} />
    : own && !s.tree
      ? <div className="tp-empty"><p className="muted">No tree planned for <b>{s.title}</b> yet.</p>
          <button className="primary" onClick={() => setEditing(si)}>Plan this tree</button>
          <p className="muted small">Start from the stage before, another guide, or a top player's Path of Building code, then click passives to change it.</p></div>
      : hasTree && <><TreeFallbackNote g={g} stage={si} /><GuideTreeMap g={g} stage={ti} focus={focus} minHeight={160} onEdit={own ? () => setEditing(si) : undefined} /></>;
  // Clicking a notable finds it on the tree (step by step: opens the tree first).
  const pickNode = (id: number) => {
    setFocus((f) => ({ id, n: (f?.n ?? 0) + 1 }));
    if (!steps) return;
    setMore("tree");
    // The tree sits under the stage: bring it on screen, once it's drawn.
    window.setTimeout(() => barRef.current?.parentElement?.querySelector(".gw-more-body.tree")?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
  };
  const panels: Panel[] = !s ? [] : [
    { id: "tree", title: "Passive tree", body: treeBody, fill: true },
    own
      ? { id: "notables", title: "Your route: what to take next", body: <RoutePanel g={g} stage={si} done={done} tick={tick} onPick={pickNode} /> }
      : { id: "notables", title: "Notables in order", body: hasTree && <><TreeFallbackNote g={g} stage={si} /><GuideNotables g={g} stage={ti} onPick={pickNode} /></> },
    { id: "gains", title: "Best gains first: what to do next", body: own && g.url !== SQUIRE_URL && <BestGains g={g} stage={si} putGuide={putGuide} />, fill: true },
    { id: "gems", title: "Gems", body: gemsBody },
    { id: "gear", title: "Gear", body: gear },
    { id: "search", title: "Search at vendors and in your stash", body: search },
    { id: "look", title: "What to look for", body: lookFor(s.gearNotes).length > 0 && <LookFor lines={lookFor(s.gearNotes)} pics={pics} /> },
    { id: "where", title: "Where to get gems", body: s.gemNotes.length > 0 && <Notes lines={s.gemNotes} pics={pics} /> },
    { id: "how", title: "How to play this stage", body: s.notes.length > 0 && <Notes lines={s.notes} pics={pics} /> },
    { id: "asc", title: "Ascendancy", body: hasTree && !!g.asc && <GuideAscendancy g={g} stage={ti} />, fill: true },
    { id: "rewards", title: `Quest rewards to take (${rewardsDone} of ${g.rewards.length} done)`, body: rewards },
    { id: "notes", title: "Guide notes", body: notes },
  ];
  const body = (id: string) => panels.find((p) => p.id === id)?.body || null;
  const diff = s ? changedIn(s.title) : null;
  const diffBox = diff && (
    <div className="gd-whatchanged">
      <div className="gd-whatchanged-head"><b>What {g.author || "the writer"} changed in this stage</b>
        <span className="muted small"> · {agoShort(change!.at)}</span><span className="grow" />
        <button className="small" onClick={() => seen(s!.title)}>Got it</button></div>
      <ul>{diff.map((d) => <li key={d}>{d}</li>)}</ul>
    </div>
  );

  if (steps) {
    // Ticked: the stages your character has passed. None without a character for this guide.
    const upTo = here ?? 0;
    const nav = (d: number) => {
      const i = si + d;
      if (i < 0 || i >= g.stages.length) return;
      setStage(i);
      barRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    };
    navRef.current = nav;
    const icon = [...g.stages].reverse().flatMap((x) => x.gems).find((x) => x.icon && !/BlankGem/i.test(x.icon))?.icon;
    const prev = g.stages[si - 1], next = g.stages[si + 1];
    const extras: [string, string][] = ([
      ["tree", "Passive tree"], ["gains", "Best gains first"], ["asc", "Ascendancy"], ["look", "What to look for"],
      ["where", "Where to get gems"], ["rewards", `Quest rewards (${rewardsDone} of ${g.rewards.length})`], ["notes", `${isOwn(g) ? "Build" : g.author ? `${g.author}'s` : "Guide"} notes`],
    ] as [string, string][]).filter(([id]) => body(id));
    const shownMore = extras.some(([id]) => id === more) ? more : null;
    return (
      <div className="gw">
        <div className="gw-bar" ref={barRef}>
          <div className="gw-top">
            <span className="gw-icon">{icon ? <img src={icon} alt="" /> : <b>{(g.asc || g.cls || g.title).slice(0, 1)}</b>}</span>
            <div className="gw-head">
              <div className="gw-title">{g.title}</div>
              <div className="gw-meta">
                {isOwn(g) ? <span>Our build{g.sources?.length ? ` · from ${g.sources.join(", ")}` : ""}{date ? ` · changed ${date}` : ""}</span>
                  : <span>{g.author ? `${g.author} · ` : ""}Mobalytics{date ? ` · updated ${date}` : ""}</span>}
                {(g.asc || g.cls) && <span className="gd-chip small">{g.asc || g.cls}</span>}
                {steps.status}
              </div>
            </div>
            <div className="gw-acts">
              {steps.switcher}
              <PlannerButton key={`p${g.url}`} g={g} />
              <BuyGear key={g.url} guide={g} />
              <Menu label="⋯" title="More" className="gw-dots" items={[
                !isOwn(g) && { label: `Open on Mobalytics`, hint: "The guide's own page, with its videos and comments", onClick: () => invoke("open_url", { url: g.url }) },
                own && { label: "Rename this stage", onClick: () => renameStage(si) },
                own && { label: "Add a stage", hint: "A new stage after the last, starting with its tree", onClick: addStage },
                ...(steps.menu ?? []),
              ]} />
            </div>
          </div>
          {g.stages.length > 1 && <Stepper g={g} si={si} here={here} upTo={upTo} changed={(t) => !!changedIn(t)} onPick={setStage} />}
        </div>
        {steps.notice}
        {diffBox}
        {s ? <>
          <div className="gw-grid">
            <div className="gw-col">
              <section className="gw-card">
                <h3>{stageName(s.title)} · what to do{s.notes.length > 0 && <span className="gw-h-note">tick as you go</span>}</h3>
                {s.notes.length > 0
                  ? <Notes lines={s.notes} pics={pics} tick={{ prefix: `note:${s.title}:`, done: (k) => done.has(k), toggle: tick }} />
                  : <p className="muted small">{g.author || "The writer"} wrote nothing for this stage: its gems and gear are on the right{body("look") ? ", and what to look for on gear is under the stage" : ""}.</p>}
                {search && <div className="gw-search"><div className="gw-sub">Vendor search</div>{search}</div>}
              </section>
              {body("notables") && (
                <section className="gw-card gw-picks">
                  <h3>{own ? "Your route: what to take next" : "Passive points this stage"}<span className="grow" />
                    {body("tree") && <button className="small" onClick={() => setMore(shownMore === "tree" ? null : "tree")}>{shownMore === "tree" ? "Hide tree" : "Open tree"}</button>}</h3>
                  {body("notables")}
                </section>
              )}
            </div>
            <div className="gw-col">
              {body("gems") && <section className="gw-card"><h3>Gems</h3>{body("gems")}</section>}
              {s.gear.length > 0 && <section className="gw-card"><h3>Gear<span className="gw-h-note">hover for what to look for · click to buy</span></h3><GearGrid gear={s.gear} game={g.game} now={now} />
                {fills.length > 0 && <><div className="gw-sub">Not in the guide at this stage: what comes next, or stays on</div><GearGrid gear={fills.map((f) => ({ ...f.item, mods: [fillNote(f), ...f.item.mods] }))} game={g.game} now={now} /></>}</section>}
              {!!s.squire?.length && <section className="gw-card"><h3>The Squire's gear<span className="gw-h-note">he wears it, not you · click to buy</span></h3><GearGrid gear={s.squire} game={g.game} now={now ? now - 1 : now} /></section>}
            </div>
          </div>
          {extras.length > 0 && (
            <div className="gw-more">
              <span className="gw-more-lab">More for this stage:</span>
              {extras.map(([id, name]) => <button key={id} className={`gw-chip ${shownMore === id ? "on" : ""}`} aria-pressed={shownMore === id} onClick={() => setMore(shownMore === id ? null : id)}>{name}</button>)}
            </div>
          )}
          {shownMore && <section className={`gw-card gw-more-body ${shownMore}`}><h3>{extras.find(([id]) => id === shownMore)?.[1]}<span className="grow" /><button className="link small" onClick={() => setMore(null)}>Close</button></h3>{body(shownMore)}</section>}
          {g.stages.length > 1 && (
            <div className="gw-nav">
              <button disabled={!prev} onClick={() => nav(-1)}>← {prev ? stageName(prev.title) : "Back"}</button>
              <span className="gw-where">Stage {si + 1} of {g.stages.length}{here === si ? " · you're here" : ""} · the ← and → keys work too</span>
              <button className="primary" disabled={!next} onClick={() => nav(1)}>{next ? `Next: ${stageName(next.title)}` : "Last stage"} →</button>
            </div>
          )}
        </> : <p className="muted">This guide has no stages yet.</p>}
      </div>
    );
  }

  return (
    <div className="gd">
      <div className="gd-head">
        <b className="gd-title">{g.title}</b>
        {isOwn(g) ? <span className="gd-chip gd-own">Our build{g.sources?.length ? ` · from ${g.sources.join(", ")}` : ""}{date ? ` · changed ${date}` : ""}</span>
          : <span className="gd-chip">Mobalytics · {g.author}{date ? ` · updated ${date}` : ""}</span>}
        {(g.asc || g.cls) && <span className="gd-chip">{g.asc || g.cls}</span>}
        <span className="grow" />
        {own && <button className="link small" title="Rename the stage showing" onClick={() => renameStage(Math.min(pick, g.stages.length - 1))}>Rename stage</button>}
        {own && <button className="link small" title="A new stage after the last, starting with its tree (e.g. what to change after your next few divines)" onClick={addStage}>+ Stage</button>}
        {!isOwn(g) && <button className="link small" onClick={() => invoke("open_url", { url: g.url })}>Open the guide</button>}
      </div>

      {g.stages.length > 0 && (
        <div className="gd-tabs" role="tablist">
          {g.stages.map((x, i) => (
            <button key={i} role="tab" aria-selected={x === s} className={`gd-tab ${x === s ? "on" : ""}`} onClick={() => setStage(i)}>
              {x.title}{here === i && <span className="gd-you">you're here</span>}
              {changedIn(x.title) && <span className="gd-tab-changed" title={`Changed by the writer: ${changedIn(x.title)!.join("; ")}`}>changed</span>}
            </button>
          ))}
        </div>
      )}

      {s && <>
        {diffBox}
        <GuidePanels panels={panels.filter((p) => p.body)} inGame={inGame} />
      </>}

      {isOwn(g)
        ? <p className="muted small">Your own build: each note says who it came from. The gear to buy is on the wishlist beside the trade site.</p>
        : <p className="muted small">From {g.author}'s guide on Mobalytics. Open it there for videos and comments.</p>}
    </div>
  );
}

/** The levelling window's strip (F8): this stage's search, and what the guide says to pick up in the zone you're in. */
export function GuideStrip({ zone }: { zone: string | null }) {
  const [store, setStore] = useState<GuideStore | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    loadGuides().then(setStore);
    const c = listen("guides-changed", () => loadGuides().then(setStore));
    return () => { c.then((f) => f()); };
  }, []);
  const g = store?.list.find((x) => x.url === store.active) ?? store?.list[0];
  const level = useGuideLevel(g);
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
