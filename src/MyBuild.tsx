import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import BuildView from "./BuildView";
import GuideView, { type GuideStore, addGuideFromPage, emptyStore, loadGuides, saveGuides } from "./GuideView";
import { Tip } from "./Help";
import { GUIDE_READ } from "./mobaGuide";
import { checkGuide, watchState, type WatchState } from "./guideWatch";
import { isOwn, makeRageGuide, RAGE_URL } from "./ownGuide";
import { isKyGuide, KY_GUIDE_URL, KY_ROUTE_URL, makeKyRoute } from "./kyRoute";

type Saved = { id: string; name: string; link: string; class: string; level: number; active: boolean; old?: string | null };

const isLink = (l: string) => /^https?:\/\//.test(l);
const shortLink = (l: string) => l.replace(/^https?:\/\/(www\.)?/, "");

/** Save several Path of Building builds and swap between them; the shown one is used here, over the game (F6) and by the levelling guide. */
export default function MyBuild() {
  const [list, setList] = useState<Saved[]>([]);
  const [showOld, setShowOld] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [key, setKey] = useState(0);
  // Editing a build's code in place (28 Nov, he asked to copy or edit the PoB code here).
  const [editing, setEditing] = useState<{ id: string; code: string } | null>(null);
  const copyCode = async (b: Saved) => {
    try { await navigator.clipboard.writeText(await invoke<string>("pob_code", { id: b.id })); setMsg(`Copied the code of ${b.name}. In Path of Building: Import/Export Build, paste it in.`); }
    catch (e) { setMsg(String(e)); }
  };
  const editCode = async (b: Saved) => {
    try { setEditing({ id: b.id, code: await invoke<string>("pob_code", { id: b.id }) }); } catch (e) { setMsg(String(e)); }
  };

  const load = () => invoke<Saved[]>("pob_list").then(setList).catch(() => setList([]));
  useEffect(() => {
    load();
    const c = listen("pob-imported", () => { load(); setKey((k) => k + 1); });
    return () => { c.then((f) => f()); };
  }, []);
  const shown = list.find((b) => b.active);

  // Build guides from Mobalytics (11 Dec 2026): stages, searches, gems and where to get them, quest rewards.
  const [guides, setGuides] = useState<GuideStore>(emptyStore);
  const [guideLink, setGuideLink] = useState("");
  const [guideMsg, setGuideMsg] = useState("");
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => {
    loadGuides().then(setGuides);
    invoke<{ char_level: number | null }>("level_view").then((v) => setLevel(v.char_level)).catch(() => {});
    // The background check (guideWatch.ts) saved a newer reading of the guide.
    const un = listen("guides-changed", () => loadGuides().then(setGuides));
    return () => { un.then((f) => f()); };
  }, []);
  const [watch, setWatch] = useState<WatchState>(watchState);
  const [, setNow] = useState(0);
  useEffect(() => {
    const f = (e: Event) => setWatch((e as CustomEvent<WatchState>).detail);
    window.addEventListener("guide-watch", f);
    const t = window.setInterval(() => setNow(Date.now()), 30_000); // "checked 2 min ago" moves on
    return () => { window.removeEventListener("guide-watch", f); clearInterval(t); };
  }, []);
  const checkNow = async () => {
    setBusy("guide"); setGuideMsg("");
    try { const what = await checkGuide(); if (!what.length) setGuideMsg("Checked: no changes since last time."); }
    catch { await addGuide(guides.active ?? guides.list[0].url); } finally { setBusy((b) => (b === "guide" ? "" : b)); }
  };
  const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60_000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };
  const putGuides = (s: GuideStore) => { setGuides(s); saveGuides(s).catch((e) => setGuideMsg(String(e))); };
  const addGuide = async (url: string) => {
    setBusy("guide"); setGuideMsg("");
    try {
      // Loads it in Web tools > Mobalytics (Mobalytics turns away plain downloads) and reads it from there.
      await invoke("webtool_go", { id: "mobalytics", url: url.trim() });
      const g = await addGuideFromPage();
      setGuides(await loadGuides());
      setGuideMsg(`Added ${g.title}: ${g.stages.length} stage${g.stages.length === 1 ? "" : "s"}, ${g.rewards.length} quest rewards.`);
      setGuideLink("");
    } catch (e) { setGuideMsg(String(e)); } finally { setBusy(""); }
  };
  // Guides read by an older version (no trees before 0.2.180, no weapons before GUIDE_READ 3): read them again once.
  const refreshed = useRef(false);
  useEffect(() => {
    const g = guides.list.find((x) => x.url === (guides.active ?? guides.list[0]?.url));
    if (!g || isOwn(g) || refreshed.current || busy || (g.read ?? 0) >= GUIDE_READ) return;
    refreshed.current = true;
    addGuide(g.url);
  }, [guides]); // eslint-disable-line react-hooks/exhaustive-deps
  // Our own Rage build (15 Dec 2026): made from the guide showing, so its tree starts where you are.
  const makeOwn = () => {
    const have = guides.list.find((x) => x.url === RAGE_URL);
    if (have) { putGuides({ ...guides, active: RAGE_URL }); return; }
    const base = guides.list.find((x) => x.url === (guides.active ?? guides.list[0]?.url) && x.game === "Poe2") ?? guides.list.find((x) => x.game === "Poe2");
    putGuides({ ...guides, list: [makeRageGuide(base), ...guides.list], active: RAGE_URL });
    setGuideMsg(`Made "Rage poison Assassin (ours)". Its first stage is a copy of ${base ? `${base.author}'s last tree` : "a blank tree"}: press Edit tree to make it match your character.`);
  };
  // Ky's Pathfinder as a twink, level 1 to endgame (17 Dec 2026). Reads Ky's guide first when it isn't saved, for his trees.
  // A route made by an older version (0.2.236 had six stages) gets an "Update" button.
  const kyRoute = guides.list.find((x) => x.url === KY_ROUTE_URL);
  const kyOld = !!kyRoute && kyRoute.stages.length !== makeKyRoute(undefined).stages.length;
  const makeKy = async () => {
    const have = guides.list.find((x) => x.url === KY_ROUTE_URL);
    if (have && !kyOld) { putGuides({ ...guides, active: KY_ROUTE_URL }); return; }
    let store = guides;
    if (!store.list.some(isKyGuide)) { await addGuide(KY_GUIDE_URL); store = await loadGuides(); }
    const base = store.list.find(isKyGuide);
    putGuides({ ...store, list: [makeKyRoute(base), ...store.list.filter((x) => x.url !== KY_ROUTE_URL)], active: KY_ROUTE_URL });
    setGuideMsg(base ? "Made \"Ky's Pathfinder: twink route (ours)\": buying the gear, one stage per act with what to do and skip, then Ky's Blade Vortex build. F8 follows your level."
      : "Made the twink route, but Ky's guide couldn't be read, so the Blade Vortex stages have no trees yet. Add his guide and press the button again.");
  };
  const activeOwn = isOwn(guides.list.find((x) => x.url === (guides.active ?? guides.list[0]?.url)));
  const removeGuide = (url: string) => {
    const list = guides.list.filter((x) => x.url !== url);
    putGuides({ ...guides, list, active: guides.active === url ? (list[0]?.url ?? null) : guides.active });
  };
  const guideCard = (
    <div className="card">
      <h2>Build guides <Tip>Paste the link of a build guide on Mobalytics. Its stages (like "Level 1-13"), searches for vendors,
        what to look for on gear, gems and where to get them, and quest rewards come in here. The levelling window (F8) shows
        the stage you're on and what to pick up in each zone.</Tip></h2>
      {guides.list.length > 1 && (
        <div className="row">
          {guides.list.map((x) => (
            <button key={x.url} className={x.url === (guides.active ?? guides.list[0]?.url) ? "primary" : ""} onClick={() => putGuides({ ...guides, active: x.url })}>{x.asc || x.cls}: {x.title}</button>
          ))}
        </div>
      )}
      {guides.list.some((x) => x.game === "Poe2") && !guides.list.some((x) => x.url === RAGE_URL) && (
        <div className="note gd-own-offer">
          <b>Doing your own thing?</b> Make <b>Rage poison Assassin (ours)</b>: one build put together from Blakeu, Spud and Uncovering,
          with a tree you plan here by clicking passives, and the route to it.{" "}
          <button className="primary small" onClick={makeOwn}>Make our build</button>
        </div>
      )}
      {(!kyRoute || kyOld) && (
        <div className="note gd-own-offer">
          {kyOld ? <><b>New: speed tips in the twink route.</b> One stage per act with what to do, what to skip and the level to be at.{" "}</>
            : <><b>Levelling Ky's Pathfinder as a twink?</b> Make a step-by-step route: buy the gear on your main, one stage per act
          with what to do and skip, then Ky's Blade Vortex build in maps. The levelling window (F8) follows your level.{" "}</>}
          <button className="primary small" disabled={!!busy} onClick={makeKy}>{busy === "guide" ? "Reading Ky's guide…" : kyOld ? "Update the twink route" : "Make the twink route"}</button>
        </div>
      )}
      {guides.list.length > 0 && !activeOwn && watch.change && (
        <div className="note gd-changed">
          <b>The writer updated the guide ({ago(watch.change.at)}).</b> Changed: {watch.change.what.join(" · ")}.
          {watch.change.stages && <> The stages marked <span className="gd-tab-changed">changed</span> say exactly what's different.</>}
          {" "}<button className="link small" onClick={() => { const v = { ...watch, change: null }; localStorage.setItem("guide-watch", JSON.stringify(v)); setWatch(v); }}>OK</button>
        </div>
      )}
      {guides.list.length > 0 && !activeOwn && (
        <div className="row gd-watch">
          <button className="primary small" disabled={!!busy} title="Checks Mobalytics for changes now (it also checks by itself every 3 minutes)" onClick={checkNow}>{busy === "guide" ? "Checking…" : "Check for changes"}</button>
          <span className="muted small">Lodestone checks the guide on Mobalytics by itself every 3 minutes while it's open
            {watch.checked ? ` · last checked ${ago(watch.checked)}` : ""}{watch.error ? ` · the last check didn't work (${watch.error.replace(/^Error: /, "")})` : ""}.</span>
        </div>
      )}
      {guideMsg && <div className="note">{guideMsg}</div>}
      {guides.list.length > 0 && <GuideView store={guides} setStore={putGuides} level={level} />}
      <div className="row">
        <input className="text grow" placeholder="Add a guide: https://mobalytics.gg/poe-2/builds/…" value={guideLink}
          onChange={(e) => setGuideLink(e.target.value)} onKeyDown={(e) => e.key === "Enter" && guideLink.trim() && !busy && addGuide(guideLink)} />
        <button className="primary" disabled={!!busy || !guideLink.trim()} onClick={() => addGuide(guideLink)}>{busy === "guide" ? "Reading…" : "Add guide"}</button>
        <button className="link" title="Browse guides on Mobalytics inside Lodestone, then press Add this guide there" onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "mobalytics" }))}>Find a guide</button>
        {(guides.active ?? guides.list[0]?.url) && (
          <>
            <button className="link" onClick={() => removeGuide(guides.active ?? guides.list[0].url)}>Remove</button>
          </>
        )}
      </div>
    </div>
  );

  const add = async (from: string, replace?: string) => {
    setBusy(replace ?? "add"); setMsg("");
    try {
      const before = list.length;
      const s = await invoke<{ build: { ascendancy: string; class: string; stages: unknown[] } }>("pob_import", { link: from, replace: replace ?? null });
      const after = await invoke<Saved[]>("pob_list");
      setList(after);
      const n = s.build.stages.length;
      const what = `${s.build.ascendancy || s.build.class} with ${n} stage${n > 1 ? "s" : ""}`;
      setMsg(replace || after.length === before ? `Updated ${what}. It's the one showing now.` : `Saved ${what} and switched to it. Press F6 in game to see it.`);
      if (!replace) setLink("");
      return true;
    } catch (e) { setMsg(String(e)); return false; } finally { setBusy(""); }
  };
  const show = async (id: string) => {
    setBusy(id); setMsg("");
    try { await invoke("pob_switch", { id }); await load(); } catch (e) { setMsg(String(e)); } finally { setBusy(""); }
  };
  const rename = async () => {
    if (!renaming) return;
    try { await invoke("pob_rename", { id: renaming.id, name: renaming.name }); setRenaming(null); load(); } catch (e) { setMsg(String(e)); }
  };
  const remove = async (b: Saved) => {
    if (!confirm(`Remove “${b.name}” from your saved builds? You can add it again from its link any time.`)) return;
    try { await invoke("pob_remove", { id: b.id }); await load(); setMsg(`Removed ${b.name}.`); } catch (e) { setMsg(String(e)); }
  };

  // With a guide, it comes first (11 Dec: he follows guides and didn't want to scroll past the build list); else last.
  const hasGuide = guides.list.length > 0;
  return (
    <>
      {hasGuide && guideCard}
      <div className="card">
        <h2>Your builds <Tip>Save as many Path of Building builds as you like (a league starter, a second character, a build
          you're trying out) and click <b>Show this one</b> to swap. The one showing is used here, over the game with <b>F6</b>, and by
          the levelling guide. Each build remembers which stage you were on. <b>Update</b> picks up changes you made in PoB.</Tip></h2>
        {list.length > 0 && (
          <ul className="rules profiles-list mb-list">
            {list.filter((b) => showOld || !b.old || b.active).map((b) => (
              <li key={b.id} className={b.active ? "mb-on" : ""}>
                <span>
                  {renaming?.id === b.id ? (
                    <span className="row">
                      <input className="text" autoFocus value={renaming.name} onChange={(e) => setRenaming({ id: b.id, name: e.target.value })}
                        onKeyDown={(e) => { if (e.key === "Enter") rename(); if (e.key === "Escape") setRenaming(null); }} />
                      <button className="primary" onClick={rename}>Save</button>
                      <button className="link" onClick={() => setRenaming(null)}>Cancel</button>
                    </span>
                  ) : (
                    <><b>{b.name}</b> {b.active && <span className="tag">Showing</span>} {b.old && <span className="muted small" title="Saved in a league that has ended">({b.old})</span>}</>
                  )}
                  <div className="muted small">
                    {b.class}{b.level ? ` · level ${b.level} in PoB` : ""}{b.link ? ` · ${isLink(b.link) ? shortLink(b.link) : b.link}` : ""}
                  </div>
                </span>
                <span className="row">
                  {!b.active && <button className="primary" disabled={!!busy} onClick={() => show(b.id)}>{busy === b.id ? "Switching…" : "Show this one"}</button>}
                  {isLink(b.link) && <button disabled={!!busy} onClick={() => add(b.link, b.id)}>{busy === b.id ? "Updating…" : "Update"}</button>}
                  <button className="link" title="Copy its Path of Building code, to paste into PoB (Import/Export Build) or share" onClick={() => copyCode(b)}>Copy code</button>
                  <button className="link" title="Paste in a newer code from Path of Building (after you changed the build there)" onClick={() => editing?.id === b.id ? setEditing(null) : editCode(b)}>Edit code</button>
                  <button className="link" onClick={() => setRenaming({ id: b.id, name: b.name })}>Rename</button>
                  <button className="link" onClick={() => remove(b)}>Remove</button>
                </span>
                {editing?.id === b.id && (
                  <div className="mb-code">
                    <div className="muted small">The build's Path of Building code. Changed the build in PoB? Export it there (Import/Export Build, Copy), paste it here over this one and press Save. The stages, gear and tree here update; your ticks stay.</div>
                    <textarea className="text" rows={4} spellCheck={false} value={editing.code} onChange={(e) => setEditing({ id: b.id, code: e.target.value })} />
                    <span className="row">
                      <button className="primary" disabled={!!busy || !editing.code.trim()} onClick={async () => { if (await add(editing.code, b.id)) setEditing(null); }}>{busy === b.id ? "Saving…" : "Save"}</button>
                      <button className="link" onClick={() => setEditing(null)}>Cancel</button>
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {list.some((b) => b.old && !b.active) && <button className="link small" title="Builds saved in leagues that have ended" onClick={() => setShowOld(!showOld)}>{showOld ? "Hide old leagues" : `Old leagues (${list.filter((b) => b.old && !b.active).length})`}</button>}
        <div className="row">
          <input className="text grow" placeholder="Add a build: https://pobb.in/… or paste the code from PoB" value={link}
            onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === "Enter" && link.trim() && !busy && add(link)} />
          <button className="primary" disabled={!!busy || !link.trim()} onClick={() => add(link)}>{busy === "add" ? "Loading…" : list.length ? "Add build" : "Load build"}</button>
        </div>
        {msg && <div className="note">{msg}</div>}
      </div>
      {!hasGuide && guideCard}
      {shown && <div className="card"><BuildView key={key} /></div>}
    </>
  );
}
