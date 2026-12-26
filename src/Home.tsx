import { PencilLine, RefreshCw, ArrowRight } from "lucide-react";
import MoversStrip from "./Movers";
import SwapHold from "./SwapHold";
import Shortcuts, { type QuickAccess } from "./Shortcuts";
import { keyOf } from "./hotkeys";
import { GuardTileBody } from "./SafetyNet";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ProfileInfo, STRICTNESS_NAMES } from "./types";
import type { PobState } from "./BuildView";
import { currentStrategy, type AtlasStore } from "./AtlasTreeView";
import KeyList from "./KeyList";
import Panels, { spot, type Layouts, type Panel } from "./Panels";
import Tonight from "./Tonight";
import { GoldSwitch } from "./GoldRares";

type Change = { index: number; at: number; what: string };
type PriceInfo = { settings: { enabled: boolean }; info?: { league?: string; updated?: string | null } };

/** "5 min ago", "3 h ago", "2 days ago". */
function ago(secs: number) {
  const s = Math.max(0, Date.now() / 1000 - secs);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** A Home panel's inside: what it says, then a link to its page. */
function TileBody({ children, action, onAction }: { children: ReactNode; action: string; onAction: () => void }) {
  return (
    <div className="home-tile panel">
      <div className="home-tile-body">{children}</div>
      <button className="link" onClick={onAction}>{action} →</button>
    </div>
  );
}

// Home as panels he arranges (12 Dec 2026, "make all our windows modular like the build one"). Rows are 30px.
const H = spot({});
const HOME_LAYOUT: Layouts = {
  lg: [H("filter", 0, 0, 3, 6), H("recent", 3, 0, 3, 6), H("prices", 6, 0, 3, 6), H("safety", 9, 0, 3, 6),
    H("build", 0, 6, 3, 5), H("atlas", 3, 6, 3, 5), H("craft", 6, 6, 3, 5), H("keys", 0, 11, 12, 7)],
  md: [H("filter", 0, 0, 4, 6), H("recent", 4, 0, 4, 6), H("prices", 8, 0, 4, 6), H("safety", 0, 6, 4, 6),
    H("build", 4, 6, 4, 6), H("atlas", 8, 6, 4, 6), H("craft", 0, 12, 4, 5), H("keys", 4, 12, 8, 9)],
  sm: [H("filter", 0, 0, 1, 6), H("recent", 0, 6, 1, 5), H("prices", 0, 11, 1, 5), H("safety", 0, 16, 1, 6),
    H("build", 0, 22, 1, 5), H("atlas", 0, 27, 1, 5), H("craft", 0, 32, 1, 5), H("keys", 0, 37, 1, 10)],
};

/** The first page: what's set up, what changed lately, and the keys that matter in game. */
export default function Home({ profile, keys, go, goGold, search, gameName, onAdd, ...quick }: QuickAccess & {
  profile: ProfileInfo | null; keys: Record<string, string>; go: (tab: string) => void; search: () => void;
  gameName: string; onAdd: () => void;
  /** Opens Tiers › Gold, where Rares for gold's settings are (PoE 2). */
  goGold: () => void;
}) {
  const [history, setHistory] = useState<Change[] | null>(null);
  const [prices, setPrices] = useState<PriceInfo | null>(null);
  const [build, setBuild] = useState<PobState | null | undefined>(undefined);
  const [atlas, setAtlas] = useState<AtlasStore | null>(null);
  const [reloaded, setReloaded] = useState("");

  useEffect(() => {
    if (!profile) { setHistory([]); setPrices(null); return; }
    const changes = () => invoke<Change[]>("get_history", { id: profile.id }).then(setHistory).catch(() => setHistory([]));
    changes();
    const un = listen("filter-changed", changes);
    const load = () => invoke<PriceInfo>("get_price_settings", { id: profile.id }).then(setPrices).catch(() => setPrices(null));
    load();
    const pricesOff = listen("prices-updated", load);
    return () => { un.then(f => f()); pricesOff.then(f => f()); };
  }, [profile?.id]);
  useEffect(() => {
    const loadBuild = () => { invoke<PobState | null>("pob_get").then(setBuild).catch(() => setBuild(null)); };
    loadBuild();
    invoke<AtlasStore>("atlas_list").then(setAtlas).catch(() => setAtlas(null));
    // Switching game swaps the shown build (7 Dec).
    const un = listen("pob-imported", loadBuild);
    return () => { un.then((f) => f()); };
  }, []);

  const reloadKey = keyOf(keys, "key_reload");
  const reload = async () => {
    setReloaded("Reloading…");
    try {
      await invoke("reload_filter", { fromEditor: true });
      setReloaded("Reloaded in game");
    } catch (err) {
      setReloaded(String(err) || "Open the game and try again.");
    }
  };
  useEffect(() => {
    if (!reloaded || reloaded === "Reloading…") return;
    const id = setTimeout(() => setReloaded(""), 5000);
    return () => clearTimeout(id);
  }, [reloaded]);
  const built = profile?.strictness != null
    ? <>NeverSink <b>{STRICTNESS_NAMES[profile.strictness]}</b>{profile.base_version ? <span className="muted"> · version {profile.base_version}</span> : null}</>
    : <>Your own filter file</>;
  const recent = (history ?? []).slice().sort((a, b) => b.at - a.at).slice(0, 3);
  const strat = currentStrategy(atlas);
  const updated = prices?.info?.updated ? ago(Date.parse(prices.info.updated) / 1000) : null;


  return (
    <div className="home">
      <section className="ec-hero">
        <div className="ec-kicker">{profile ? "Active loot filter" : "Loot filter"} <i/> {gameName}
          {prices?.info?.league && <><i/>{prices.info.league}</>}</div>
        <h1>{profile?.name ?? "Set up a filter"}</h1>
        {profile ? <>
          <div className="ec-meta">{built}
            <button onClick={() => go("edits")}>{profile.rules.length} {profile.rules.length === 1 ? "edit" : "edits"} <ArrowRight size={13}/></button>
          </div>
          <div className="ec-actions">
            <button className="primary" onClick={search}><PencilLine size={16}/> Edit an item</button>
            <button onClick={reload} disabled={reloaded === "Reloading…"}><RefreshCw size={15}/> Reload in game {reloadKey && <kbd>{reloadKey}</kbd>}</button>
            {profile.game === "Poe2" && <GoldSwitch settings={goGold} />}
          </div>
          {reloaded && <output className="ec-feedback">{reloaded}</output>}
        </> : <>
          <p>Your other game's filters will stay as they are.</p>
          <button className="primary" onClick={onAdd}>Create a {gameName} filter <ArrowRight size={16}/></button>
        </>}
      </section>
      <Shortcuts {...quick} game={gameName} go={go} />
      {profile && build !== undefined && <GettingStarted steps={[
        { done: (profile?.rules.length ?? 0) > 0, text: <>Change how an item drops: hover it in game and press <kbd>{keys.key_quick_edit ?? "F2"}</kbd></>, page: "find", button: "Or pick one here" },
        { done: build != null, text: <>Add your Path of Building build, to see its gems and gear in game</>, page: "build", button: "My build" },
        { done: (atlas?.list.length ?? 0) > 0, text: <>Pick an atlas tree for the endgame, shown in game with <kbd>{keys.key_atlas ?? "F7"}</kbd></>, page: "atlas", button: "Atlas tree" },
      ].filter(step => gameName !== "PoE 2" || step.page !== "atlas")} go={go} game={gameName} />}

      {gameName !== "PoE 2" && <Tonight go={go} />}
      {gameName === "PoE 2" && <SwapHold />}
      <MoversStrip key={gameName} />

      <Panels title="Overview" compactBreakpoints storeKey={"home-panels-" + gameName} defaults={HOME_LAYOUT} hint={false} panels={([
        !profile
          ? { id: "filter", title: "Filter details", body: <TileBody action={`Set up a ${gameName} filter`} onAction={onAdd}>
              <div className="home-big">No {gameName} filter yet</div>
              <div className="muted small">Your filters are for the other game. Make one for {gameName} to change how its loot drops.</div>
            </TileBody> }
          : { id: "filter", title: "Filter details", body: <TileBody action="Filters" onAction={() => go("profiles")}>
              <div className="home-big">{profile.name} <span className="muted small">{profile.game === "Poe1" ? "PoE 1" : "PoE 2"}</span></div>
              <div>{built}</div>
              {profile.old_file && <div className="home-old">Out of date: made from a file with NeverSink {profile.old_file.version}. Update it on the Filters page.</div>}
              <div className="muted small">{profile.rules.length ? `${profile.rules.length} of your own changes on top` : "No changes of your own yet"}
                {profile.theme ? ` · ${profile.theme} theme` : ""}</div>
              <div className="muted small">{profile.output_file}</div>
            </TileBody> },
        { id: "recent", title: "Recent changes", body: <TileBody action="My edits" onAction={() => go("edits")}>
          {history === null ? <span className="muted">Loading…</span>
            : recent.length === 0 ? <span className="muted">Nothing changed yet. Press {keys.key_quick_edit ?? "F2"} on an item in game to start.</span>
            : <ul className="home-list">{recent.map((c) => <li key={c.index}><span>{c.what}</span><span className="muted small">{ago(c.at)}</span></li>)}</ul>}
        </TileBody> },
        { id: "prices", title: "Price tiers", body: <TileBody action="Price tiers" onAction={() => go("prices")}>
          {prices === null ? <span className="muted">Not loaded</span> : prices.settings.enabled
            ? <><div><span className="home-on">On</span> valuable drops stand out by price</div>
                <div className="muted small">{prices.info?.league ?? ""}{updated ? ` · updated ${updated}` : ""}</div></>
            : <><div><span className="home-off">Off</span> NeverSink's own tiers</div>
                <div className="muted small">Switch on to tier uniques and cards by live price</div></>}
        </TileBody> },
        { id: "safety", title: "Hidden item safety net", body: <TileBody action="More" onAction={() => { try { localStorage.setItem("settings.section", "price"); } catch { /* not kept */ } go("settings"); }}>
          <GuardTileBody key={gameName} game={gameName === "PoE 2" ? "Poe2" : "Poe1"} />
        </TileBody> },
        { id: "build", title: "Your build", body: <TileBody action={build ? "My build" : "Import a build"} onAction={() => go("build")}>
          {build === undefined ? <span className="muted">Loading…</span> : build
            ? <><div className="home-big">{build.build.ascendancy || build.build.class}</div>
                <div className="muted small">Level {build.build.level} · {keys.key_build ?? "F6"} shows it in game</div></>
            : <span className="muted">No build yet. Paste a Path of Building link, or add a Mobalytics guide, to see it in game.</span>}
        </TileBody> },
        gameName !== "PoE 2" && { id: "atlas", title: "Atlas strategy", body: <TileBody action="Atlas tree" onAction={() => go("atlas")}>
          {strat
            ? <><div className="home-big">{strat.name}</div><div className="muted small">{keys.key_atlas ?? "F7"} shows it in game</div></>
            : <span className="muted">None yet. Import one from maxroll or pathofexile.com.</span>}
        </TileBody> },
        gameName !== "PoE 2" && { id: "craft", title: "Crafting", body: <TileBody action="Crafting" onAction={() => go("craft")}>
          <span className="muted">Press {keys.key_price ?? "Ctrl+D"} on an item and click <b>Craft this</b>, or pick a base here to find the cheapest way to a mod.</span>
        </TileBody> },
        { id: "keys", title: "In game", body: <div className="home-keys-panel">
          <KeyList keys={keys} strip />
          <div className="home-keys-links">
            <button className="link small" onClick={() => go("help")}>What each one does →</button>
            <button className="link small" onClick={() => go("settings")}>Change hotkeys →</button>
            <span className="muted small">Rest the mouse on a key to see what it does.</span>
          </div>
        </div> },
      ] as (Panel | false)[]).filter((x): x is Panel => !!x)} />
    </div>
  );
}

/** "Getting started" for someone new (28 Nov 2026, whole-app check: nothing said where to start after setup). Hides
 *  itself once every step is done, or for good with Hide. */
function GettingStarted({ steps, go, game }: { game: string;  steps: { done: boolean; text: ReactNode; page: string; button: string }[]; go: (tab: string) => void }) {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem("home.start-hidden."+game) === "1"; } catch { return false; } });
  const done = steps.filter((x) => x.done).length;
  if (hidden || done === steps.length) return null;
  return (
    <section className="home-start" aria-label="Getting started">
      <div className="home-start-head"><h3 aria-level={2}>Getting started</h3><span className="muted small">{done} of {steps.length} done</span>
        <button className="link small" onClick={() => { setHidden(true); try { localStorage.setItem("home.start-hidden."+game, "1"); } catch { /* fine */ } }}>Hide</button></div>
      <ol>{steps.map((x, i) => (
        <li key={i} className={x.done ? "done" : ""}>
          <span className="home-start-n" aria-hidden>{x.done ? "✓" : i + 1}</span>
          <span className="home-start-t">{x.text}</span>
          {!x.done && <button onClick={() => go(x.page)}>{x.button}</button>}
        </li>
      ))}</ol>
    </section>
  );
}
