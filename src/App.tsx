import { AdminCard } from "./KeysCheck";
import CompareDrops from "./CompareDrops";
import type { Item as SampleItem } from "./types";
import { ChevronDown, ChevronsLeft, ChevronsRight, Pin, PinOff } from "lucide-react";
import { reloadPersisted, usePersist } from "./usePersist";
import { newListNames, showNewLists } from "./Wishlist";
import { friendly } from "./errors";
import { PoeLogin, needsLogin } from "./LoginNeeded";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Help from "./Help";
import ErrorBoundary from "./ErrorBoundary";
import { MainTitleBar } from "./WinFrame";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Overview } from "./types";
import type { Source } from "./ItemPanel";
import { ItemIcon } from "./icons";
import Setup from "./Setup";
import Profiles from "./Profiles";
import Edits from "./Edits";
import Batch from "./Batch";
import Prices from "./Prices";
import Themes from "./Themes";
import SettingsPage from "./Settings";
import Find from "./Find";
import Tiers from "./Tiers";
import Gear from "./Gear";
import MyBuild from "./MyBuild";
import { pruneLive } from "./wishLive";
import Resell from "./Resell";
import Tests from "./Tests";
import Maps from "./Maps";
import StashSearches from "./StashSearches";
import StashSearches2 from "./StashSearches2";
import Wealth from "./Wealth";
import Bulk from "./Bulk";
import PlayTools from "./Play";
import Atlas from "./Atlas";
import Craft from "./Craft";
import Craft2 from "./Craft2";
import Home from "./Home";
import Search from "./Search";
import PriceCheck from "./PriceCheck";
import Challenges from "./Challenges";
import WebToolPage from "./WebToolPage";
import { startGuideWatch } from "./guideWatch";
import { WEB_TOOLS, type WebToolId } from "./webTools";
import { backToGame, typingIn } from "./backKey";
import { HOTKEYS, keyOf } from "./hotkeys";
import { recordBought, type BoughtEvent } from "./tradeBought";
import { answerShop, type ShopAsk } from "./shopPrice";
import { SALES_EVERY } from "./sales";
import { runHelpers } from "./agents";
import { livePricesOn } from "./livePrices";
import Agents from "./AgentsPage";
import Health from "./HealthPage";
import Flip from "./Flip";
import Unsold from "./UnsoldPage";
import { ratesOf, sitting, type Shop } from "./unsold";

/** Where the main window's look is kept (Settings writes it too). */
export const APP_LOOK_KEY = "app.look";

type Tab = "compare" | "home" | "help" | "find" | "presets" | "tiers" | "gear" | "build" | "wishlist" | "tests" | "maps" | "searches" | "atlas" | "wealth" | "bulk" | "resell" | "unsold" | "flip" | "agents" | "health" | "pricecheck" | "craft" | "play" | "runs" | "challenges" | "edits" | "prices" | "themes" | "batch" | "profiles" | "settings" | WebToolId;

/** Small line icons for the side menu. */
/** Each page's colour: a tinted tile behind its menu icon (and page title) so the menu is easy to scan. */
const COLOURS: Record<Tab, string> = {
  compare: "#eab975", find: "#6aa8ff", tiers: "#ff8a65", presets: "#b48cff", themes: "#ff7eb6", prices: "#5fd38a",
  edits: "#4fd1c5", batch: "#ffa95a",
  build: "#7ad0ff", wishlist: "#7ad0ff", tests: "#7ad0ff", gear: "#f0b45a",
  maps: "#8bd67a", searches: "#8bd67a", atlas: "#a78bfa", wealth: "#f5c542", bulk: "#f5c542", resell: "#f5c542", unsold: "#f5c542", flip: "#f5c542", agents: "#9fb0c8", health: "#9fb0c8", pricecheck: "#f5c542", craft: "#ff9f6b", play: "#6fd0a6", runs: "#8bd67a", challenges: "#e9b46a",
  profiles: "#9fb0c8", settings: "#9fb0c8", help: "#6aa8ff", home: "#e2b96f",
  solvedexile: "#6fc6d8",
  mobalytics: "#6fc6d8", trade: "#6fc6d8",
};

const ICONS: Record<Tab, string> = {
  wishlist: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  compare: "M3 4h18v16H3zM12 2v20M6 11h3M15 11h3M16.5 9.5v3",
  home: "M4 11l8-7 8 7M6 9.5V20h4.5v-5.5h3V20H18V9.5",
  runs: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  challenges: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3",
  find: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm10 17-5.2-5.2",
  tiers: "M4 6h16M4 12h16M4 18h16M7 4v4M12 10v4M17 16v4",
  presets: "M5 4v16M12 4v16M19 4v16M3 8h4M10 15h4M17 10h4",
  themes: "M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.2-1.6-.4-1 .3-2 1.4-2H17a4 4 0 0 0 4-4c0-5.5-4-10.4-9-10.4zM7.5 11h.01M10 7h.01M15 7h.01",
  prices: "M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3",
  edits: "M4 6h12M4 12h16M4 18h9M18 16l3 3M17 3l4 4-9 9H8v-4z",
  batch: "M4 7h13v13H4zM8 3h12v12",
  gear: "M14 3l7 7-9 9-3-3-4 4-2-2 4-4-3-3 9-9zM14 3l-2 6 3 3 6-2",
  build: "M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8",
  tests: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 14h9",
  maps: "M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14",
  searches: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L21 21",
  atlas: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 3v18M4 7.5l8 4.5 8-4.5",
  wealth: "M4 7h16v12H4zM4 7l2-3h12l2 3M9 12h6",
  pricecheck: "M3 12V4h8l10 10-8 8zM7.5 7.5h.01",
  bulk: "M4 9h16l-1.5 11h-13zM8 9l4-5 4 5M9 13v4M15 13v4",
  // A shop bag with an arrow going out: selling back what you bought.
  unsold: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2",
  flip: "M4 16l5-5 4 4 7-8M15 7h5v5",
  health: "M3 12h4l2.5-6 4 12 2.5-6H21",
  agents: "M6 9h12v10H6zM12 9V5M10 5h4M9.5 13v1.5M14.5 13v1.5M3.5 13v3M20.5 13v3",
  resell: "M5 8h14l-1.2 12H6.2zM9 8V6a3 3 0 0 1 6 0v2M12 17.5v-5.5M9.8 14.2L12 12l2.2 2.2",
  play: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  craft: "M14 4l6 6-3 3-6-6zM11 7L4 14l2 2 7-7M6 16l-2 4 4-2M15 15l5 5",
  profiles: "M3 7h6l2 2h10v10H3zM3 7v12",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15l1.6 1-2 3.4-1.8-.7a7 7 0 0 1-2 1.2L15 22h-4l-.3-2.1a7 7 0 0 1-2-1.2l-1.8.7-2-3.4 1.6-1a7 7 0 0 1 0-2.4l-1.6-1 2-3.4 1.8.7a7 7 0 0 1 2-1.2L11 2h4l.3 2.1a7 7 0 0 1 2 1.2l1.8-.7 2 3.4-1.6 1a7 7 0 0 1 0 2.4z",
  // Web tools: a globe.
  solvedexile: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.5 9h17M3.5 15h17M12 3c-2.4 2.6-3.6 5.6-3.6 9s1.2 6.4 3.6 9c2.4-2.6 3.6-5.6 3.6-9S14.4 5.6 12 3z",
  mobalytics: "M5 4h11l3 3v13H5zM8 9h8M8 13h8M8 17h5",
  // The trade site: two arrows swapping.
  trade: "M4 8h13l-3-3M20 16H7l3 3",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01",
};

type MenuItem = { id: Tab; name: string; hint: string };
/** The groups' colours (22 Nov, GROBBS picked "more, smaller groups" with a colour per kind of group):
 *  blue = the filter, amber = your changes, green = playing, purple = money. */
const G_FILTER = "#7fb2ea", G_CHANGES = "#e9b46a", G_PLAY = "#6fd0a6", G_MONEY = "#c9a3ea", G_WEB = "#6fc6d8";
/** Four groups (28 Nov 2026, he picked sidebar "A · four groups" after the whole-app check: the two filter groups and
 *  "Your changes" merged, "While you play" became Endgame, the grey line under each group became its hover tip so the
 *  menu fits without scrolling). Before that: small groups, each with a line saying what's in it; Settings and Help sit at the bottom. Wording and grouping from
 *  mock-up "B · Sorted by what you're doing" (22 Nov 2026): his build sits with the gear for it, the things used while
 *  playing are together, and the price check has its own page under Money. Each hint is also the page's subtitle and
 *  what Ctrl+K search matches, so it says plainly what's on the page. */
const MENU: { group: string; sub?: string; colour?: string; items: MenuItem[] }[] = [
  { group: "", items: [
    { id: "home", name: "Home", hint: "Your filter at a glance, recent changes and your in-game keys" },
  ] },
  { group: "Loot filter", sub: "Your filter, how items look, and everything you've changed (F2 and F3 in game)", colour: G_FILTER, items: [
    { id: "profiles", name: "Filters", hint: "Which filter you're editing, how strict it is, and its NeverSink version" },
    { id: "presets", name: "Presets", hint: "Ready-made changes: levelling, your build's weapons and armour, league mechanics" },
    { id: "themes", name: "Themes", hint: "Recolour the whole filter in one go" },
    { id: "tiers", name: "Tiers", hint: "NeverSink's ranked item lists: move items up or down, hide them, change their look" },
    { id: "prices", name: "Price tiers", hint: "Make valuable items stand out using poe.ninja prices (off until you turn it on)" },
    { id: "edits", name: "My edits", hint: "Everything you've changed: undo it, see the history, preview drops" },
    { id: "batch", name: "Batch mode", hint: "Collect items in game (F3, then Ctrl+C on each) and change them all at once" },
    { id: "compare", name: "Compare drops", hint: "See what your edits change before you reload in game. The left side is your original base filter." },
  ] },
  { group: "Build and gear", sub: "Your build at every stage, Act 1 to endgame, and gear for it", colour: G_PLAY, items: [
    { id: "build", name: "My build", hint: "Your Path of Building build: gems, gear and tree for every stage, Act 1 to endgame" },
    { id: "wishlist", name: "Wishlist", hint: "What to buy for your builds, step by step, beside the trade site: tick things off, click to buy" },
    { id: "tests", name: "Tests", hint: "Things to try in game, with a tick, your numbers for each run and notes: the evidence for the next change to your build" },
    { id: "gear", name: "Unique finder", hint: "Uniques you can wear at your level that suit your skill, cheapest first, with trade links" },
    { id: "craft", name: "Crafting", hint: "What can roll on an item, and the cheapest way to get the mods you want" },
  ] },
  { group: "Endgame", sub: "Your atlas tree, maps you can run, and windows over the game", colour: G_CHANGES, items: [
    { id: "atlas", name: "Atlas tree", hint: "Atlas tree plans from maxroll or pathofexile.com, over the game with F7" },
    { id: "maps", name: "Map mods", hint: "Map mods your build can't run, a stash search for good maps, and maps to buy" },
    { id: "searches", name: "Stash searches", hint: "Searches for your stash and vendors: maps or waystones, gear, flasks, tablets, relics, items worth money, your prices. Save any to F10" },
    { id: "runs", name: "My maps", hint: "Your map runs and what each dropped, death notes, and this session (from the map tracker, F9)" },
    { id: "challenges", name: "Challenges", hint: "League challenges: what you have left, and map runs that tick off several at once" },
    { id: "play", name: "Game windows", hint: "Set up the windows over the game: levelling route (F8), map tracker (F9), searches (F10), cheat sheets (F11), notes" },
  ] },
  { group: "Money", sub: "What items sell for, what your stash is worth, what you earn", colour: G_MONEY, items: [
    { id: "pricecheck", name: "Price check", hint: "What an item sells for: hover it in game and press Ctrl+D. Plus your saved and live searches" },
    { id: "wealth", name: "Stash worth", hint: "What your stash is worth, what to sell, and what each farming strategy earns" },
    { id: "bulk", name: "Sell in bulk", hint: "Sell lots of one kind (currency, essences, cards, lifeforce…): the price to type in game, the total and a Discord post" },
    { id: "resell", name: "Resell", hint: "Gear you bought to use for a while, like twink levelling gear: what you paid, what it sells for now, and one click to sell it" },
    { id: "unsold", name: "Not selling", hint: "What has been in your PoE 2 shop for six hours or more, and what to ask instead" },
    { id: "flip", name: "Flip", hint: "PoE 2 items creators just showed, or that are selling out, before the price moves. Buy low, sell when they catch on" },
  ] },
  // Fan websites shown inside Lodestone (11 Dec 2026, he asked: dock every web tool he uses, Solved Exile first).
  { group: "Web tools", sub: "Fan websites you use next to the game, right here so you don't alt-tab out", colour: G_WEB,
    items: WEB_TOOLS.map((w) => ({ id: w.id, name: w.name, hint: w.hint })) },
];
/** A page's colour: its group's colour, or its own (Home, Settings, Help). */
const tabColour = (t: Tab) => MENU.find((g) => g.items.some((i) => i.id === t))?.colour ?? COLOURS[t];
const BOTTOM: MenuItem[] = [
  { id: "agents", name: "Agents", hint: "What runs by itself, how often, what it found last, and a pause button for each" },
  { id: "health", name: "Health", hint: "What went wrong by itself, what got slower, and what Lodestone takes of your PC" },
  { id: "settings", name: "Settings", hint: "Hotkeys, league, price check, trading, maps, looks and AI" },
  { id: "help", name: "Help", hint: "Quick answers, and what each hotkey does" },
];
/** Pages with no menu entry (28 Nov 2026): Change an item opens from search (Ctrl+F) or F2's Modify this rule. */
const HIDDEN: MenuItem[] = [
    { id: "find", name: "Change an item", hint: "The item you picked in Search (Ctrl+F): change how it drops, or describe a change in your own words" },
];
const ALL: MenuItem[] = [...MENU.flatMap((g) => g.items), ...HIDDEN, ...BOTTOM];

function Icon({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}

/** After any change to the filter (from any page): a short note at the bottom that it's saved, what to press in game,
 *  and Undo. Fades away by itself after a few seconds (stays while the mouse is on it). */
function SavedNote({ reloadKey, onUndo }: { reloadKey: string; onUndo: () => void }) {
  const [note, setNote] = useState<{ what: string; n: number } | null>(null);
  const [undone, setUndone] = useState("");
  const [hover, setHover] = useState(false);
  useEffect(() => {
    const un = listen<string>("filter-changed", (e) => { setUndone(""); setNote((p) => ({ what: e.payload, n: (p?.n ?? 0) + 1 })); });
    return () => { un.then((f) => f()); };
  }, []);
  useEffect(() => {
    if (!note || hover) return;
    const t = setTimeout(() => setNote(null), undone ? 2500 : 6000);
    return () => clearTimeout(t);
  }, [note, hover, undone]);
  if (!note) return null;
  return (
    <div key={note.n} className="saved-note" role="status" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <span className="saved-tick" aria-hidden="true">✓</span>
      {undone ? <span>Undone: {undone}</span> : <>
        <span><b>Saved</b> <span className="saved-what">{note.what}</span></span>
        <span className="muted">Press <kbd>{reloadKey}</kbd> in game to see it</span>
        <button className="link" onClick={() => invoke<string | null>("undo_last").then((w) => { setUndone(w ?? note.what); onUndo(); }).catch(() => {})}>Undo</button>
      </>}
      <button className="link saved-x" aria-label="Close" onClick={() => setNote(null)}>×</button>
    </div>
  );
}

type UpdateInfo = { version: string; current: string; notes: string };

/** A new version was downloaded in the background: it only installs when he clicks (never mid-game by itself). */
function UpdateBar() {
  const [u, setU] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    invoke<UpdateInfo | null>("update_status").then(setU).catch(() => {});
    const a = listen<UpdateInfo>("update-ready", (e) => setU(e.payload));
    return () => { a.then((f) => f()); };
  }, []);
  if (!u) return null;
  return (
    <div className="update-bar">
      <span><b>Version {u.version} is ready</b> <span className="muted small">(you have {u.current})</span>
        {u.notes && <span className="muted small"> · {u.notes}</span>}</span>
      <button className="primary" disabled={busy} onClick={() => { setBusy(true); setErr("");
        invoke("update_install").catch((e) => { setErr(friendly(e)); setBusy(false); }); }}>
        {busy ? "Updating…" : "Restart to update"}</button>
      {err && <span className="danger-text small">{err}</span>}
    </div>
  );
}

/** A file of the app was damaged (a crash, a power cut): what happened to it, until he closes the bar. */
function TroubleBar() {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => { const t = window.setTimeout(() => invoke<string[]>("file_trouble").then((l) => setList(l ?? [])).catch(() => {}), 1500); return () => window.clearTimeout(t); }, []);
  if (list.length === 0) return null;
  return (
    <div className="update-bar">
      <span>{list.map((l) => <span key={l} style={{ display: "block" }}>{l}</span>)}</span>
      <button onClick={() => setList([])}>OK</button>
    </div>
  );
}

/** An update changed how filters are built, so yours were rebuilt: the game needs to load them once. */
function RebuiltBar() {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    invoke<string[]>("rebuilt_filters", { seen: false }).then((n) => setNames(n ?? [])).catch(() => {});
    const a = listen<string[]>("filters-rebuilt", (e) => setNames(e.payload));
    return () => { a.then((f) => f()); };
  }, []);
  if (names.length === 0) return null;
  return (
    <div className="update-bar">
      <span><b>{names.length === 1 ? `“${names[0]}” was rebuilt` : "Your filters were rebuilt"} after the update.</b> <span className="muted small">Press F4 in game to load it.</span></span>
      <button onClick={() => { setNames([]); invoke("rebuilt_filters", { seen: true }).catch(() => {}); }}>OK</button>
    </div>
  );
}

type Nearby = { name: string; chaos: number | null; moved_up: boolean; hidden_by_you: boolean };
type Rescued = { profile: string; filter: string; label: string; item: string; why: string; at: number;
  details?: string[]; type_path?: string[]; tier?: string | null; nearby?: Nearby[]; edit_label?: string };

const chaosText = (c: number | null) => c == null ? "" : c >= 10 ? `${Math.round(c)}c` : `${c.toFixed(1)}c`;

/** Safety net (11 Dec): an item you hid by name got valuable (NeverSink moved it up, or its price passed your limit),
 *  so its hide was switched off. The note stays (on every page, after restarts and updates) until you answer it. */
function RescuedBar({ goEdit, goTier }: { goEdit: (profile: string, label: string) => void; goTier: (profile: string, type_path: string[], tier: string | null) => void }) {
  const [list, setList] = useState<Rescued[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState<string[]>([]);
  useEffect(() => {
    const load = () => invoke<Rescued[]>("rescued_hides").then((l) => setList(l ?? [])).catch(() => {});
    load();
    const a = listen("hides-rescued", load);
    return () => { a.then((f) => f()); };
  }, []);
  if (list.length === 0) return null;
  const key = (r: Rescued) => r.profile + "|" + r.label;
  const answer = (r: Rescued, hide: boolean) => {
    setList((l) => l.filter((x) => key(x) !== key(r)));
    invoke("rescued_answer", { profile: r.profile, label: r.label, hide }).catch(() => {});
  };
  const showToo = (r: Rescued, item: string) =>
    invoke<string>("rescued_show_too", { profile: r.profile, item }).then(() => setShown((s) => [...s, r.profile + "|" + item])).catch(() => {});
  return (
    <div className="rescue-card" role="alert">
      <div className="rescue-head">
        <span className="rescue-badge">!</span>
        <div>
          <b>{list.length === 1 ? "An item you hid is showing again" : `${list.length} items you hid are showing again`}</b>
          <div className="muted small">It may be worth picking up now. Keep it showing, or hide it again: this stays here until you pick one. Press F4 in game to load the change.</div>
        </div>
      </div>
      {list.map((r) => {
        const k = key(r), isOpen = open === k;
        return (
          <div key={k} className="rescue-row">
            <div className="rescue-main">
              <ItemIcon base={r.item} size={36} />
              <div className="rescue-what">
                <b>{r.item}</b> <span className="muted small">in “{r.filter}”</span>
                <div className="small">{r.why[0].toUpperCase() + r.why.slice(1)}.</div>
              </div>
              <div className="rescue-btns">
                <button className="primary" onClick={() => answer(r, false)}>Keep showing</button>
                <button onClick={() => answer(r, true)}>Hide it again</button>
                <button className="ghost" onClick={() => setOpen(isOpen ? null : k)}>{isOpen ? "Close" : "Why did it come back?"}</button>
              </div>
            </div>
            {isOpen && (
              <div className="rescue-why">
                <ul>{(r.details ?? [r.why]).map((d) => <li key={d}>{d}</li>)}</ul>
                <div className="rescue-go">
                  <button onClick={() => goEdit(r.profile, r.edit_label ?? r.label)}>Go to your edit</button>
                  {r.type_path && r.type_path.length > 0 && <button onClick={() => goTier(r.profile, r.type_path!, r.tier ?? null)}>Open its NeverSink tier</button>}
                </div>
                {r.nearby && r.nearby.length > 0 && <>
                  <div className="rescue-sub">In the same NeverSink tier{r.tier ? ` (${r.tier})` : ""}: check whether any of these should show too</div>
                  <div className="rescue-near">
                    {r.nearby.map((n) => {
                      const done = shown.includes(r.profile + "|" + n.name);
                      return (
                        <div key={n.name} className={`rescue-item ${n.hidden_by_you ? "hid" : ""}`}>
                          <ItemIcon base={n.name} size={24} />
                          <span>{n.name}</span>
                          {n.chaos != null && <span className="muted small">{chaosText(n.chaos)}</span>}
                          {n.moved_up && <span className="rescue-tag up">moved up too</span>}
                          {n.hidden_by_you && !done && <><span className="rescue-tag">you hide this</span>
                            <button className="small-btn" onClick={() => showToo(r, n.name)}>Show this too</button></>}
                          {done && <span className="rescue-tag up">showing now</span>}
                        </div>
                      );
                    })}
                  </div>
                </>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Loot isn't being counted because the pathofexile.com login has run out (24 Nov: 17 maps went by without it being noticed). */
function LoginBar() {
  const [note, setNote] = useState("");
  useEffect(() => {
    const take = (v: { tracker: { loot_note: string } } | null) => setNote(v?.tracker?.loot_note ?? "");
    invoke<{ tracker: { loot_note: string } }>("play_view").then(take).catch(() => {});
    const a = listen<{ tracker: { loot_note: string } }>("play-update", (e) => take(e.payload));
    const b = listen<{ ok: boolean }>("poe-login", (e) => { if (e.payload.ok) setNote(""); });
    return () => { a.then((f) => f()); b.then((f) => f()); };
  }, []);
  if (!needsLogin(note)) return null;
  return (
    <div className="update-bar login-bar">
      <span><b>Your pathofexile.com login has run out</b> <span className="muted small">Map loot isn't being counted until you log in again.</span></span>
      <PoeLogin big label="Log in again" onDone={() => setNote("")} />
    </div>
  );
}

export default function App() {
  const [ov, setOv] = useState<Overview | null>(null);
  // The guide he follows on Mobalytics, kept up to date in the background (guideWatch.ts).
  useEffect(() => startGuideWatch(), []);
  // The game the app is in (title bar switch / the game in front): only its filters are shown.
  const [game, setGame] = useState<"Poe1" | "Poe2" | null>(null);
  useEffect(() => {
    const load = () => { invoke<{ game: "Poe1" | "Poe2" }>("game_mode").then((m) => setGame(m.game)).catch(() => {}); };
    load();
    const un = listen("game-changed", load);
    return () => { un.then((f) => f()); };
  }, []);
  // The editor always opens on Home; Alt+← takes you back to the page you were on last time.
  const [nav, navigate] = useState(() => {
    let last: Tab | undefined;
    try { last = ALL.find(i => i.id === localStorage.getItem("tab"))?.id; } catch { /* no storage */ }
    const stack: Tab[] = last && last !== "home" ? [last, "home"] : ["home"];
    return { stack, index: stack.length - 1 };
  });
  const tab = nav.stack[nav.index];
  const back = nav.index > 0 ? () => navigate(n => ({ ...n, index: Math.max(0, n.index - 1) })) : undefined;
  const forward = nav.index + 1 < nav.stack.length ? () => navigate(n => ({ ...n, index: Math.min(n.stack.length-1, n.index+1) })) : undefined;
  const [closed, setClosed] = usePersist<string[]>("menu.closed", ["Endgame", "Money", "Web tools"]);
  const [compact, setCompact] = usePersist("menu.rail", false);
  // 19 Dec 2026, he asked for a hide box "just like Claude has", for more room: the menu goes away completely, and the
  // button at the top left (or Ctrl+B) brings it back.
  const [menuHidden, setMenuHidden] = usePersist("menu.hidden", false);
  const [pins1, save1] = usePersist<string[]>("home.pins.1", ["pricecheck","build","atlas","craft"]);
  const [pins2, save2] = usePersist<string[]>("home.pins.2", ["pricecheck","build","wealth","searches"]);
  const [pins, savePins] = game === "Poe2" ? [pins2, save2] as const : [pins1, save1] as const;
  const togglePin = (id: string) => savePins(old => old.includes(id) ? old.filter(x => x !== id) : [...old, id]);
  useEffect(() => {
    const group = MENU.find(g => g.items.some(i => i.id === tab))?.group;
    if (group) setClosed(old => old.includes(group) ? old.filter(x => x !== group) : old);
    try { localStorage.setItem("tab", tab); } catch { /* no storage */ }
  }, [tab]);
  useEffect(() => {
    const menu = document.querySelector(".side nav");
    const selected = menu?.querySelector(".menu-item.on");
    if (!menu || !selected) return;
    const box = menu.getBoundingClientRect(), row = selected.getBoundingClientRect();
    if (row.bottom > box.bottom) menu.scrollTop += row.bottom - box.bottom;
    if (row.top < box.top) menu.scrollTop -= box.top - row.top;
  }, [tab, closed, compact, !!ov]);
  const [searching, setSearching] = useState(false);
  const [itemMode, setItemMode] = useState(false);
  const searchItems = () => { setItemMode(true); setSearching(true); };
  /** An item picked in the Ctrl+K search, for the Find page to show. */
  const [findPick, setFindPick] = useState<{ base_type: string; item_class: string; sample?: SampleItem } | null>(null);
  /** A change typed in the search box ("hide normal 2h swords"), for the Change an item page to work out. */
  const [askStart, setAskStart] = useState<{ text: string; n: number } | null>(null);
  /** A help question picked in the search, for Help to open. */
  const [helpStart, setHelpStart] = useState(0);
  /** The main window's look (Settings → Main window look): "colourful" (a colour per page) or "calm" (plain icons, gold for
   *  the page you're on). Kept in localStorage; Settings tells this window with an "app-look" event. */
  const [look, setLook] = useState<string>(() => {
    try {
      // 16 Dec: he liked ChatGPT's Eclipse redesign, so everyone moves to it once; the old looks stay in Settings.
      if (!localStorage.getItem("app.look.eclipse-v1")) { localStorage.setItem("app.look.eclipse-v1", "1"); localStorage.setItem(APP_LOOK_KEY, "eclipse"); }
      return localStorage.getItem(APP_LOOK_KEY) || "eclipse";
    } catch { return "eclipse"; }
  });
  useEffect(() => {
    // Tooltip Gold and Mono Amber sit on the Calm layout and add their own colours.
    document.body.classList.toggle("look-eclipse", look === "eclipse");
    document.body.classList.toggle("look-calm", ["calm", "tooltip", "mono"].includes(look));
    document.body.classList.toggle("look-tooltip", look === "tooltip");
    document.body.classList.toggle("look-mono", look === "mono");
    const on = (e: Event) => setLook((e as CustomEvent<string>).detail);
    window.addEventListener("app-look", on);
    return () => window.removeEventListener("app-look", on);
  }, [look]);
  /** Bumped by the Saved note's Undo: the open page reloads so it shows the filter as it is now. */
  const [undoN, setUndoN] = useState(0);
  /** The Wishlist is the trade page with its list open: which of the two menu lines is lit (25 Dec 2026). */
  const [onWish, setOnWish] = useState(false);
  const setTab = (to: Tab) => {
    setOnWish(to === "wishlist");
    // The wishlist lives beside the trade site since 23 Dec 2026: links to its old page open it there.
    if (to === "wishlist") {
      try { localStorage.setItem("trade.side", '"wish"'); localStorage.setItem("trade.wishlist", "true"); } catch { /* it opens as it was */ }
      reloadPersisted("trade.side"); reloadPersisted("trade.wishlist");
    }
    const t: Tab = to === "wishlist" ? "trade" : to;
    if (!ALL.some(i => i.id === t)) return;
    navigate(n => {
      if (t === n.stack[n.index]) return n;
      const stack = [...n.stack.slice(0, n.index + 1), t].slice(-60);
      return { stack, index: stack.length - 1 };
    });
  };
  useEffect(() => {
    setFindPick(null);
    setAskStart(null);
  },[game, ov?.active]);
  // Revisiting the page through history must not submit the previous question again.
  useEffect(() => { if (tab !== "find") setAskStart(null); }, [tab]);
  const [error, setError] = useState("");
  /** "Modify rule" from the quick menu: which rule to show. */
  const [focus, setFocus] = useState<Source | null>(null);
  const [adding, setAdding] = useState(false);
  /** In-game hotkeys from Settings, shown next to their pages. */
  const [keys, setKeys] = useState<Record<string, string>>({});
  useEffect(() => {
    const load = () => invoke<Record<string, unknown>>("get_settings").then((s) => setKeys(Object.fromEntries(Object.entries(s).filter(([k, v]) => k.startsWith("key_") && typeof v === "string") as [string, string][]))).catch(() => {});
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [tab]);

  const refresh = useCallback(async () => {
    try { setOv(await invoke<Overview>("overview")); } catch (e) { setError(String(e)); }
  }, []);

  // Live prices on every PoE 2 filter, new ones too (24 Dec).
  useEffect(() => { if (ov) livePricesOn(ov.profiles).then((on) => { if (on.length) refresh(); }).catch(() => {}); }, [ov, refresh]);

  // Trade helper step 6: "Bought it?" said yes over the game: tick the wishlist item, put it on Resell.
  useEffect(() => {
    const un = listen<BoughtEvent>("trade-bought", (e) => { recordBought(e.payload); pruneLive(e.payload.poe2); });
    // The next-steps window over the game ticked something on a wishlist (22 Dec).
    const pc = listen<string>("persist-changed", (e) => { reloadPersisted(e.payload); if (e.payload.startsWith("wishlists")) pruneLive(e.payload.endsWith(".poe2")); });
    // The shop key (Alt+S, PoE 2) asks what to list something for.
    const sh = listen<ShopAsk>("shop-ask", (e) => { answerShop(e.payload); });
    return () => { for (const u of [un, pc, sh]) u.then((f) => f()).catch(() => {}); };
  }, []);

  // Resell marks what sold by itself (23 Dec): the trade site's sales history, now and then.
  // How many listings have sat too long, beside Not selling in the menu (23 Dec, he asked for a reminder to drop them).
  const [stuck, setStuck] = useState(0);
  useEffect(() => {
    if (game !== "Poe2") { setStuck(0); return; }
    const look = () => { invoke<Shop>("shop_view").then((v) => setStuck(sitting(v?.listed?.items ?? [], ratesOf(v)).length)).catch(() => {}); };
    look();
    const un = listen("agents-changed", look), every = window.setInterval(look, SALES_EVERY);
    return () => { un.then((f) => f()).catch(() => {}); window.clearInterval(every); };
  }, [game]);
  useEffect(() => {
    if (!game) return;
    const p2 = game === "Poe2";
    const go = () => { runHelpers(p2).catch(() => {}); };
    const first = window.setTimeout(go, 60_000), every = window.setInterval(go, SALES_EVERY);
    return () => { window.clearTimeout(first); window.clearInterval(every); };
  }, [game]);

  useEffect(() => {
    refresh();
    const a = listen("batch-mode", (e) => { if (e.payload) setTab("batch"); refresh(); });
    const c = listen("active-changed", () => refresh());
    const d = listen("neversink-updated", () => refresh());
    // "Open the editor" in a window over the game: show that page.
    const o = listen<string>("open-tab", (e) => setTab(e.payload as Tab));
    const g = listen<Source>("goto-rule", (e) => {
      const src = e.payload;
      setTab(src.kind === "neversink" ? "tiers" : src.kind === "edit" ? "edits" : src.kind === "preset" ? "presets" : src.kind === "price" ? (src.section ? "tiers" : "prices") : "find");
      setFocus({ ...src });
      refresh();
    });
    // Other pages can send you somewhere (e.g. Settings → "Open the Maps page").
    const onGoto = (e: Event) => { const t = (e as CustomEvent<string>).detail as Tab; if (t) setTab(t); };
    window.addEventListener("goto-tab", onGoto);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => { a.then((f) => f()); c.then((f) => f()); d.then((f) => f()); o.then((f) => f()); g.then((f) => f()); window.removeEventListener("focus", onFocus); window.removeEventListener("goto-tab", onGoto); };
  }, [refresh]);

  // Keyboard: Ctrl+F opens the one search box (Ctrl+K too; 23 Nov he asked for Ctrl+F); Ctrl+1…9 opens the menu's pages in order;
  // Alt+← goes back to the page you were on before.
  useEffect(() => {
    const pages: Tab[] = MENU.flatMap((g) => g.items.map((i) => i.id)).filter(id => id !== "compare");
    const onKey = (e: KeyboardEvent) => {
      if (!ov?.profiles.length || adding || document.querySelector("dialog[open]") || (e.target as HTMLElement)?.classList?.contains("keybox")) return;
      if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === "f" || e.key.toLowerCase() === "k")) {
        e.preventDefault();
        setItemMode(false); setSearching((s) => !s);
      } else if (searching) return;
      else if (e.ctrlKey && !e.altKey && /^[1-9]$/.test(e.key) && pages[+e.key - 1]) {
        e.preventDefault();
        setTab(pages[+e.key - 1]);
      } else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setMenuHidden((h) => !h);
      } else if (e.altKey && e.key === "ArrowLeft" && back) {
        e.preventDefault();
        back();
      } else if (e.altKey && e.key === "ArrowRight" && forward) {
        e.preventDefault();
        forward();
      } else if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        // 19 Dec, he asked: Escape goes back to the game too. Only when nothing on the page uses it: a dialog or the
        // search is open (checked above), or a menu, an edit box or a list calls preventDefault. That's decided once
        // every other listener has had the key. In a text box, the first Escape leaves the box and the next one goes.
        const t = e.target as HTMLElement | null;
        setTimeout(() => {
          if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
          if (typingIn(t)) { if (document.activeElement === t) t?.blur(); return; }
          invoke("editor_to_game").catch(() => {});
        }, 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // The "Open the editor" key again: back to the game (26 Nov, he asked). Heard before anything on the page (capture), so
  // no menu or search box can keep it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!backToGame(e, keyOf(keys, "key_editor"))) return;
      e.preventDefault(); e.stopImmediatePropagation();
      invoke("editor_to_game").catch(() => {});
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [keys]);

  // Each page comes back scrolled where you left it (also after a restart).
  useEffect(() => {
    const el = document.scrollingElement as HTMLElement | null;
    if (!el || !ov) return;
    const key = `scroll.${tab}`;
    let saved = 0;
    try { saved = +(localStorage.getItem(key) ?? 0); } catch { /* none */ }
    // Pages fill in after their data arrives: put the scroll back a few times while they settle.
    const timers = [0, 150, 500, 1200].map((ms) => setTimeout(() => { if (saved && el.scrollTop < 5) el.scrollTop = saved; }, ms));
    let t = 0;
    const onScroll = () => { clearTimeout(t); t = window.setTimeout(() => { try { localStorage.setItem(key, String(Math.round(el.scrollTop))); } catch { /* not kept */ } }, 200); };
    window.addEventListener("scroll", onScroll);
    return () => { timers.forEach(clearTimeout); clearTimeout(t); window.removeEventListener("scroll", onScroll); };
  }, [tab, !!ov]);

  if (!ov) return error ? <div className="page">{error}</div> : <LoadingShell />;
  if (ov.profiles.length === 0 || adding) {
    return <><MainTitleBar /><Setup ov={ov} startGame={game ?? undefined} onDone={() => { setAdding(false); setTab("home"); refresh(); }} onCancel={ov.profiles.length ? () => setAdding(false) : undefined} /></>;
  }

  // Only the filters for the game the app is in (7 Dec: "we can't edit a PoE 1 filter in PoE 2").
  const shown = game ? ov.profiles.filter((p) => p.game === game) : ov.profiles;
  const active = shown.find((p) => p.id === ov.active) ?? shown[0] ?? null;
  const gameName = game === "Poe2" ? "PoE 2" : "PoE 1";
  const noFilter = <NoGameFilter name={gameName} onAdd={() => setAdding(true)} />;

  const available = ALL.filter(i => !(game === "Poe2" && POE1_ONLY.includes(i.id)));
  const current = ALL.find((i) => i.id === tab);
  const isWeb = WEB_TOOLS.some((w) => w.id === tab);
  const pages: Tab[] = MENU.flatMap((g) => g.items.map((i) => i.id)).filter(id => id !== "compare");
  // The in-game key for a page (from Settings): the only key shown in the menu, to keep it calm. Hover = how it works.
  const KEY_OF_PAGE: Partial<Record<Tab, string>> = { edits: "key_quick_edit", batch: "key_batch", build: "key_build",
    atlas: "key_atlas", pricecheck: "key_price", profiles: "key_reload", play: "key_level", find: "key_quick_edit", searches: "key_searches", runs: "key_tracker" };
  const gameKey = (t: Tab): [string, string] | null => {
    const h = HOTKEYS.find((x) => x.setting === KEY_OF_PAGE[t]);
    return h ? [keyOf(keys, h.setting), `In game: ${h.name}. ${h.how}`] : null;
  };
  const item = (i: MenuItem) => {
    const n = pages.indexOf(i.id) + 1;
    const here = n >= 1 && n <= 9 ? `Ctrl+${n}` : "";
    const g = gameKey(i.id);
    const on = i.id === "wishlist" ? tab === "trade" && onWish : tab === i.id && !(i.id === "trade" && onWish);
    const fresh = i.id === "wishlist" ? newListNames(game === "Poe2") : [];
    return (
      <button key={i.id} aria-label={i.name} aria-current={on ? "page" : undefined} className={`menu-item ${on ? "on" : ""}`} title={`${i.name} · ${i.hint}${here ? " (" + here + ")" : ""}`} onClick={() => { setTab(i.id); if (i.id === "wishlist") showNewLists(); }}>
        <span className="menu-ico" style={{ "--c": tabColour(i.id) } as CSSProperties}><Icon d={ICONS[i.id]} /></span><span>{i.name}</span>
        {i.id === "batch" && ov.batch_on && <span className="menu-dot" title="Batch mode is on" />}
        {fresh.length > 0 && <span className="menu-count" title={`New: ${fresh.join(", ")}`}>New</span>}
        {i.id === "unsold" && stuck > 0 && <span className="menu-count" title={`${stuck} listed for six hours or more: time to drop the price`}>{stuck}</span>}
        {g && <span className="menu-keys"><span className="menu-key game" title={g[1]}>{g[0]}</span></span>}
      </button>
    );
  };
  return (
    <>
    <MainTitleBar back={back} forward={forward} home={() => setTab("home")} search={() => {setItemMode(false); setSearching(true);}}
      menu={{ hidden: menuHidden, toggle: () => setMenuHidden(!menuHidden) }} />
    <div className={`shell${compact ? " rail" : ""}${menuHidden ? " nomenu" : ""}`}>
      <aside className="side">
        <div className="ec-side-title"><label className="side-label" htmlFor="profile">Active filter</label>
          <button title={compact ? "Show the names" : "Pictures only (a narrow menu)"} onClick={() => setCompact(!compact)}>{compact ? <ChevronsRight size={16}/> : <ChevronsLeft size={16}/>}</button>
        </div>
        {active ? (
          <select id="profile" className="profile-pick" value={active.id}
            onChange={async (e) => { await invoke("set_active", { id: e.target.value }); refresh(); }}>
            {shown.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        ) : (
          <button className="profile-pick no-filter-pick" onClick={() => setAdding(true)} title={`Make a loot filter for ${gameName}`}>
            No {gameName} filter yet · <span className="link">Set one up</span>
          </button>
        )}
        <nav className="menu" aria-label="Tools">
          {MENU.map(g => {
            const items = g.items.filter(i => available.includes(i));
            if (!items.length) return null;
            const open = compact || !closed.includes(g.group);
            return <div key={g.group || "top"} className="menu-group" style={{ "--g": g.colour } as CSSProperties}>
              {g.group && <button className="ec-group" aria-expanded={open} title={g.sub}
                onClick={() => setClosed(open ? [...closed, g.group] : closed.filter(x => x !== g.group))}>
                {g.group}<ChevronDown size={14}/>
              </button>}
              {open && items.map(item)}
            </div>;
          })}
        </nav>
        <div className="menu-bottom">
          {BOTTOM.map(item)}

        </div>
      </aside>

      <main className={`content ${tab === "craft" || tab === "build" || isWeb ? "wide" : ""} ${isWeb ? "webpage" : ""}`}>
        <UpdateBar />
        <AdminCard />
        <TroubleBar />
        <LoginBar />
        <RebuiltBar />
        <RescuedBar
          goEdit={async (profile, label) => {
            if (active?.id !== profile) { await invoke("set_active", { id: profile }).catch(() => {}); await refresh(); }
            setTab("edits"); setFocus({ kind: "edit", label, type_path: [], tier: null, section: null, tier_name: null });
          }}
          goTier={async (profile, type_path, tier) => {
            if (active?.id !== profile) { await invoke("set_active", { id: profile }).catch(() => {}); await refresh(); }
            setTab("tiers"); setFocus({ kind: "neversink", label: "", type_path, tier, section: null, tier_name: null });
          }} />
        <ErrorBoundary key={tab + undoN} where={ALL.find((i) => i.id === tab)?.name}>
        <div key={tab} className="page-in">
        {tab !== "home" && !isWeb && <div className="content-head">
          {available.includes(current!) && <button className="ec-pin" aria-pressed={pins.includes(tab)} onClick={() => togglePin(tab)}
            title={pins.includes(tab) ? "Remove from quick access" : "Pin to quick access"}>
            {pins.includes(tab) ? <PinOff size={15}/> : <Pin size={15}/>} {pins.includes(tab) ? "Unpin" : "Pin to Home"}</button>}
          <h1><span className="head-icon" style={{ "--c": tabColour(tab) } as CSSProperties}><Icon d={ICONS[tab]} /></span>{current?.name}</h1>
          <div className="muted small">{current?.hint}</div>
        </div>}
      {!active && FILTER_TABS.includes(tab) && noFilter}
      {tab === "compare" && active && <CompareDrops key={active.id} profile={active} edit={item => {
        setAskStart(null); setFindPick({base_type:item.base_type,item_class:item.item_class,sample:item}); setTab("find");
      }}/>}
      {tab === "edits" && active && <Edits key={active.id} profile={active} onChange={refresh} focus={focus?.kind === "edit" ? focus : null} />}
      {tab === "prices" && active && <Prices profile={active} />}
      {tab === "themes" && active && <Themes profile={active} others={(ov?.profiles ?? []).filter((p) => p.game !== active.game)} onChange={refresh} />}
      {tab === "settings" && <SettingsPage />}
      {tab === "home" && <Home key={gameName + (active?.id ?? "")} shortcuts={available.filter(i => i.id !== "home").map(i => ({
        ...i, binding: gameKey(i.id)?.[0], icon: <Icon d={ICONS[i.id]}/>
      }))} pins={pins} togglePin={togglePin} profile={active} gameName={gameName} onAdd={() => setAdding(true)} keys={keys} go={(t) => setTab(t as Tab)} search={searchItems}
        goGold={() => { setTab("tiers"); setFocus({ kind: "neversink", label: "", type_path: ["gold"], tier: null, section: null, tier_name: null }); }} />}
      {tab === "find" && active && <Find key={active.id} onChange={refresh} pick={findPick} ask={askStart} openSearch={searchItems} />}
      {tab === "help" && <Help key={helpStart} start={helpStart} keys={keys} go={(t) => setTab(t as Tab)} />}
      {tab === "gear" && game !== "Poe2" && <Gear />}
      {tab === "build" && <MyBuild />}
      {tab === "tests" && <Tests />}
      {tab === "maps" && game !== "Poe2" && <Maps />}
      {tab === "searches" && (game === "Poe2" ? <StashSearches2 /> : <StashSearches />)}
      {game === "Poe2" && POE1_ONLY.includes(tab) && <div className="card no-game-filter"><h3>PoE 1 only</h3>
        <p className="muted">This page is for Path of Exile 1. Everything on it is kept: switch to PoE 1 at the top to see it.</p></div>}
      {tab === "atlas" && game !== "Poe2" && <Atlas go={(t) => setTab(t as Tab)} />}
      {tab === "wealth" && <Wealth />}
      {tab === "bulk" && <Bulk />}
      {tab === "resell" && game && <Resell key={game} game={game} />}
      {tab === "unsold" && <Unsold game={game ?? ""} />}
      {tab === "flip" && <Flip game={game ?? ""} />}
      {tab === "agents" && <Agents />}
      {tab === "health" && <Health />}
      {tab === "pricecheck" && <PriceCheck keys={keys} />}
      {tab === "play" && <PlayTools />}
      {tab === "runs" && <PlayTools view="maps" />}
      {tab === "challenges" && <Challenges key={game} />}
      {WEB_TOOLS.filter((w) => w.id === tab).map((w) => <WebToolPage key={w.id} tool={w} covered={searching} game={game}
        pin={available.includes(current!) ? <button className="ec-pin" aria-pressed={pins.includes(tab)} onClick={() => togglePin(tab)}
          title={pins.includes(tab) ? "Remove from quick access on Home" : "Pin to quick access on Home"}>
          {pins.includes(tab) ? <PinOff size={15}/> : <Pin size={15}/>} {pins.includes(tab) ? "Unpin" : "Pin"}</button> : null} />)}
      {tab === "craft" && (game === "Poe2" ? <Craft2 /> : <Craft />)}
      {tab === "tiers" && active && <Tiers profile={active} onChange={refresh} focus={focus?.kind === "neversink" || (focus?.kind === "price" && focus.section) ? focus : null} />}
      {tab === "presets" && active && <Find key="presets" view="presets" onChange={refresh} />}
      {tab === "batch" && active && <Batch on={ov.batch_on} onChange={refresh} />}
      {tab === "profiles" && active && <Profiles ov={ov} active={active} game={game} onChange={refresh} onNew={() => setAdding(true)} />}
        </div>
        </ErrorBoundary>
      </main>
    </div>
    <SavedNote reloadKey={keys.key_reload ?? "F4"} onUndo={() => { refresh(); setUndoN((n) => n + 1); }} />
    {searching && <Search key={gameName} itemsFirst={itemMode} pages={available} onClose={() => setSearching(false)}
      goPage={(id) => setTab(id as Tab)}
      goHelp={(i) => { setHelpStart(i); setTab("help"); }}
      goItem={(f) => { setAskStart(null); setFindPick({ ...f }); setTab("find"); }}
      goAsk={(text) => { setFindPick(null); setAskStart({ text, n: Date.now() }); setTab("find"); }}
      profileId={active?.id}
      goTier={(h) => { setTab("tiers"); setFocus({ kind: "neversink", label: h.title, type_path: h.type_path, tier: h.tier, section: null, tier_name: null }); }} />}
    </>
  );
}

/** While the app starts: the shape of the page, gently shimmering, instead of a blank "Loading…". */
function LoadingShell() {
  return (
    <div className="skel-shell">
      <aside className="side">
        <span className="skel" style={{ height: 18, width: "70%", margin: "0 8px 10px" }} />
        <span className="skel" style={{ height: 34 }} />
        {Array.from({ length: 9 }, (_, i) => <span key={i} className="skel" style={{ height: 26, opacity: 1 - i * 0.07 }} />)}
      </aside>
      <main className="content">
        <span className="skel" style={{ height: 30, width: 220 }} />
        <span className="skel" style={{ height: 14, width: 340 }} />
        <span className="skel" style={{ height: 150, borderRadius: 14 }} />
        <span className="skel" style={{ height: 220, borderRadius: 14 }} />
      </main>
    </div>
  );
}

/** Pages for PoE 1 only, hidden in PoE 2 (7 Dec: "nothing for PoE 1 should work in PoE 2 unless it's a crossover"):
 *  the atlas tree (PoE 1's atlas) and map mods (PoE 1's map mods). Crafting has its own PoE 2 page (17 Dec). The rest works in both,
 *  each game with its own saved data. */
// Unique finder ("gear"): PoE 1's uniques, levels and trade site.
const POE1_ONLY: string[] = ["atlas", "maps", "gear"];

/** The loot filter pages that need a filter of the game the app is in. */
const FILTER_TABS: string[] = ["compare", "profiles", "presets", "themes", "tiers", "prices", "edits", "batch", "find"];

/** In PoE 2 with only PoE 1 filters (or the other way round): the filter pages say so, with a way to make one. */
function NoGameFilter({ name, onAdd }: { name: string; onAdd: () => void }) {
  return (
    <div className="card no-game-filter">
      <h3>No {name} filter yet</h3>
      <p className="muted">Your filters are for the other game, and a filter only works in the game it was made for.
        Make one for {name} here: pick how strict it is, and everything on these pages works for it.</p>
      <button className="primary" onClick={onAdd}>Set up a {name} filter</button>
    </div>
  );
}
