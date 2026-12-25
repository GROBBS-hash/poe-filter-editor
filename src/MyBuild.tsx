import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import BuildView from "./BuildView";
import GuideView, { type GuideStore, addGuideFromPage, emptyStore, loadGuides, saveGuides } from "./GuideView";
import { Menu } from "./GuideSteps";
import { Tip } from "./Help";
import { GUIDE_READ } from "./mobaGuide";
import { checkGuide, watchState, type WatchState } from "./guideWatch";
import { cardClass, cardName, classLook } from "./buildCards";
import { useGuideLevel } from "./useGuideLevel";
import { NextPage } from "./NextSteps";
import { isOwn, makeRageGuide, RAGE_URL } from "./ownGuide";
import { makeSquireGuide, offerSquire, SQUIRE_URL } from "./squireGuide";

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
  useEffect(() => {
    loadGuides().then((s) => { const more = offerSquire(s); setGuides(more ?? s); if (more) saveGuides(more).catch(() => {}); });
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
  const activeUrl = guides.active ?? guides.list[0]?.url ?? null;
  const activeGuide = guides.list.find((x) => x.url === activeUrl);
  const activeOwn = isOwn(activeGuide);
  const level = useGuideLevel(activeGuide);
  const removeGuide = (url: string) => {
    const g = guides.list.find((x) => x.url === url);
    if (!g || !confirm(`Take "${g.title}" out of your build guides? You can add it again from its link any time.`)) return;
    const list = guides.list.filter((x) => x.url !== url);
    putGuides({ ...guides, list, active: guides.active === url ? (list[0]?.url ?? null) : guides.active });
  };
  // Step by step (17 Dec 2026, mock-up A): everything that isn't the guide itself sits in the bar's two menus.
  const [adding, setAdding] = useState(false);
  const [page, setPageRaw] = useState<"now" | "guide" | "pob">(() => { const p = localStorage.getItem("mybuild-page"); return p === "pob" || p === "now" ? p : "guide"; });
  const setPage = (p: "now" | "guide" | "pob") => { setPageRaw(p); try { localStorage.setItem("mybuild-page", p); } catch { /* not kept */ } };
  const findGuide = () => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "mobalytics" }));
  const okChange = () => { const v = { ...watch, change: null }; localStorage.setItem("guide-watch", JSON.stringify(v)); setWatch(v); };
  const status = activeOwn ? null
    : busy === "guide" ? <span>Checking Mobalytics…</span>
    : watch.change ? <span className="gw-changed">{activeGuide?.author || "The writer"} updated it {ago(watch.change.at)}: {watch.change.what.slice(0, 3).join(" · ")}{watch.change.what.length > 3 ? ` and ${watch.change.what.length - 3} more` : ""}
        {" "}<button className="link small" onClick={okChange}>OK</button></span>
    : watch.error ? <span className="gw-bad" title={watch.error.replace(/^Error: /, "")}>couldn't check for changes</span>
    : watch.checked ? <span><span className="gw-ok">✓ up to date</span> (checked {ago(watch.checked)})</span> : null;
  // Every guide in sight (17 Dec 2026: in a "Switch guide" menu he couldn't find Ky's guide), as character cards (25 Dec, buildCards.ts).
  const guideTabs = (
    <div className="gw-whos" role="tablist" aria-label="Your build guides">
      {guides.list.map((x) => {
        const look = classLook(x.asc, x.cls), tag = cardClass(x);
        return (
          <button key={x.url} role="tab" aria-selected={x.url === activeUrl} className={`gw-who ${x.url === activeUrl ? "on" : ""}`} title={x.author && x.author !== "You" ? `${x.title}\nby ${x.author}` : x.title}
            style={{ "--c": tag === "Any class" ? "#7dbcf0" : look.color ?? "var(--gold)" } as CSSProperties} onClick={() => putGuides({ ...guides, active: x.url })}>
            <span className="gw-who-pic">{look.img && <img src={look.img} alt="" />}</span>
            <span className="gw-who-name">{cardName(x)}</span>
            {tag && <span className="gw-who-cls">{tag}</span>}
          </button>
        );
      })}
      <Menu label={<><span className="gw-who-pic" aria-hidden="true">+</span><span className="gw-who-name">Add a guide</span></>} className="gw-who gw-who-add" items={[
        { label: "Add a guide from its link…", onClick: () => setAdding(true) },
        { label: "Find a guide on Mobalytics", hint: "Browse guides inside Lodestone, then press Add this guide there", onClick: findGuide },
        guides.list.some((x) => x.game === "Poe2") && !guides.list.some((x) => x.url === RAGE_URL)
          && { label: "Make our own Rage poison Assassin", hint: "One build put together from Blakeu, Spud and Uncovering, with a tree you plan here", onClick: makeOwn },
        !guides.list.some((x) => x.url === SQUIRE_URL)
          && { label: "Add our Immortal Squire Knight", hint: "Twink levelling to BigWingz's endgame, from BigWingz, Jorgen and Ruetoo", onClick: () => putGuides({ ...guides, list: [makeSquireGuide(), ...guides.list], active: SQUIRE_URL }) },
      ]} />
    </div>
  );
  const menu = [
    !activeOwn && { label: busy === "guide" ? "Checking…" : "Check for changes now", hint: "Lodestone also checks by itself every 3 minutes while it's open", disabled: !!busy, onClick: checkNow },
    !!activeUrl && { sep: true },
    !!activeUrl && { label: "Remove this guide", onClick: () => removeGuide(activeUrl) },
  ];
  const addRow = (
    <div className="card gw-add">
      <h2>{guides.list.length ? "Add a build guide" : "Follow a build guide"}</h2>
      <p className="muted small">Paste the link of a build guide on Mobalytics. Its stages come in here to click through: what to do, gems,
        gear, the passive tree and quest rewards. The levelling window (F8) shows the stage you're on.</p>
      <div className="row">
        <input className="text grow" autoFocus={adding} placeholder="https://mobalytics.gg/poe-2/builds/…" value={guideLink}
          onChange={(e) => setGuideLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && guideLink.trim() && !busy) addGuide(guideLink).then(() => setAdding(false)); if (e.key === "Escape") setAdding(false); }} />
        <button className="primary" disabled={!!busy || !guideLink.trim()} onClick={() => addGuide(guideLink).then(() => setAdding(false))}>{busy === "guide" ? "Reading…" : "Add guide"}</button>
        <button className="link" title="Browse guides on Mobalytics inside Lodestone, then press Add this guide there" onClick={findGuide}>Find a guide</button>
        {guides.list.length > 0 && <button className="link" onClick={() => setAdding(false)}>Cancel</button>}
      </div>
    </div>
  );
  const notice = guideMsg && <div className="note gw-notice">{guideMsg} <button className="link small" onClick={() => setGuideMsg("")}>OK</button></div>;
  const guidePage = guides.list.length > 0
    ? <>
        {guideTabs}
        {adding && addRow}
        <GuideView store={guides} setStore={putGuides} level={level} steps={{ status, menu, notice }} />
      </>
    : <>{notice}{addRow}</>;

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

  // Two tabs (17 Dec 2026): the guide to click through, and the Path of Building builds on their own.
  return (
    <>
      <div className="gw-seg mb-pages" role="tablist">
        <button role="tab" aria-selected={page === "now"} className={page === "now" ? "on" : ""} onClick={() => setPage("now")}>What do I do now?</button>
        <button role="tab" aria-selected={page === "guide"} className={page === "guide" ? "on" : ""} onClick={() => setPage("guide")}>Build guide</button>
        <button role="tab" aria-selected={page === "pob"} className={page === "pob" ? "on" : ""} onClick={() => setPage("pob")}>Path of Building builds</button>
      </div>
      {page === "now" && <NextPage />}
      {page === "guide" && guidePage}
      {page === "pob" && <>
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
      {shown && <div className="card"><BuildView key={key} /></div>}
      </>}
    </>
  );
}
