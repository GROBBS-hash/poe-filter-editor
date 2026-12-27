// Dev tool: the main window in a normal browser with sample data, to check layout and styling.
// With the editor running (`npm run tauri dev`), open http://localhost:1420/preview-app.html
// Pages that need more than the sample data show empty states; Wealth and the menu are the main targets.
import previewGuides from "./preview-guide.json";
import { SQ_ART } from "./wishlistGuides";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { createRoot } from "react-dom/client";
import App from "./App";
import AtlasOverlay from "./AtlasOverlay";
import maxrollSample from "../core/data/test_maxroll_vg1ga30g.json";
import atlasData from "../public/atlas_poe1.json";
import BuildOverlay from "./BuildOverlay";
import GuideTreeWindow from "./GuideTreeWindow";
import "./styles.css";
import "./eclipse.css";
import "./fonts.css";
import { startFonts } from "./fonts";
{ const f = new URLSearchParams(location.search).get("font"); if (f) localStorage.setItem("app.font", f); } // ?font=trade | fontin | plain | eclipse
startFonts(); // Settings › Looks › Font
import { ChoiceWindow, LevelWindow, NotesWindow, SearchesWindow, SheetWindow, TrackerWindow } from "./Play";
import { SplitsWindow } from "./Splits";
import { ChallengesWindow } from "./Challenges";
import { NextWindow } from "./NextSteps";
import { ShopTabWindow } from "./ShopTab";
import { MercWindow } from "./Merc";
import { VoiceWindow, type VoiceView } from "./Voice";
import { choiceView, playMock, previewPriceSearch } from "./preview-play";
import PriceSearch from "./PriceSearch";
import { emit } from "@tauri-apps/api/event";
import powerSample from "./preview-power.json";
import poe2Bases from "../core/data/poe2_bases.json";
import goldTable from "../core/data/poe2_gold_rares.json";
import { ExchangeHelper, type HelpView } from "./ExchangeHelper";
import { RuneshapeWindow, WarSpoilsWindow, type RunePanel, type SpoilsView } from "./Runeshape";
import { useEffect as useEffectWs, useState as useStateWs } from "react";

// ?page=guide opens My build (no "build" in the address: that opens the overlay); &scroll scrolls to the guide (and a guide layout) straight away: for full-size screenshots from headless Edge.
// ?section=voice: which part of Settings opens (?page=settings).
{ const s = new URLSearchParams(location.search).get("section"); if (s) { try { localStorage.setItem("settings.section", s); } catch { /* none */ } } }
// ?craftitem: the Crafting page starts with a sample item, as if it came from Ctrl+D's Craft this.
if (new URLSearchParams(location.search).has("craftitem")) { try { localStorage.setItem("craft.item", "Item Class: Body Armours\nRarity: Rare\nDoom Wrap\nHexer's Robe"); } catch { /* none */ } }
{ const q = new URLSearchParams(location.search); const t = q.get("page"); if (t) setTimeout(() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: t === "guide" ? "build" : t })), 400); if (q.has("scroll")) setTimeout(() => { document.querySelector(".gd-head")?.scrollIntoView({ block: "start" }); document.documentElement.scrollTop = 0; document.body.scrollTop = 0; }, 2500); }
const now = Math.floor(Date.now() / 1000);
const snap = (t: number, total: number) => ({ time: t, league: "Covens", total, divine: 217, tabs: [["Frags", total * 0.6], ["GEM", total * 0.2]], profile: "Dump tabs" });
const wealth = {
  account: "Exile#1234", has_sessid: true, league: "Covens", min: 10, minutes: 3, divine: 217, now,
  tabs: ["Frags", "BREACH", "DELI", "Div", "GEM", "Dump 1", "Dump 2", "~price 55 chaos", "~price 55 chaos"].map((name, index) => ({ index, name, kind: "PremiumStash", colour: "#c9a94a" })),
  tracked: [5, 6], profiles: [{ name: "Dump tabs", tabs: [0, 1, 4] }], active: "Dump tabs", rares: 12, rares_priced: 0, rares_todo: 12,
  snapshots: [snap(now - 7200, 160), snap(now - 3600, 141), snap(now - 60, 584)],
  missed: [["Blight Thread", 50, 133], ["Legion Thread", 18, 65.7], ["Bestiary Thread", 29, 47.8], ["Summon Carrion Golem of Hordes", 1, 21]]
    .map(([name, stack, value]) => ({ tab: "Frags", name, stack, value, x: 3, y: 2, listed: false, icon: "", places: 1 })),
  last_items: [["Frags", "Blight Thread", 30, 80], ["Frags", "Blight Thread", 20, 53], ["Frags", "Legion Thread", 18, 65.7], ["GEM", "Summon Carrion Golem of Hordes", 1, 21], ["GEM", "Vaal Grace", 1, 5], ["GEM", "Enlighten Support", 1, 160]]
    .map(([tab, name, stack, value]) => ({ tab, name, stack, value, x: 2, y: 4, listed: name === "Vaal Grace", icon: "", places: 1 })),
  sessions: [], current: { name: "Strand alch and go", league: "Covens", tabs: [5, 6], start: now - 2400, end: null, start_value: 300, last_value: 445, paused: 0, paused_at: null },
  strategies: [["Strand alch and go", 3, 2.5, 212]],
};

// My build › What do I do now? and the Alt+N window (?page=guide / ?play=next). ?next=empty: no gear yet; ?next=copying: Add my gear is on.
const nextMode = new URLSearchParams(location.search).get("next");
let nextSheet: number[] | null = nextMode === "empty" || nextMode === "untyped" ? null : [75, 71, 48, 22];
const nextView = () => {
  const p = (slot: string, name: string, base: string, rarity = "rare") => ({ slot, name, base, rarity, icon: "" });
  const s = (id: string, slots: string[], tone: string, title: string, text: string, button: string, art: string, ex: string | null = null) => ({ id, slots, tone, title, text, button, art, search: ex ? null : { type: art }, ex });
  return { poe2: true, character: "", by_hand: true, at: nextMode === "empty" ? null : Math.floor(Date.now() / 1000) - 240, login: false, copying: nextMode === "copying", copied: nextMode === "copying" ? ["Helmet", "Ring 1"] : [], note: nextMode === "copying" ? "Added Doom Loop (Ring 1)" : "",
    sheet: nextSheet, pieces: nextMode === "empty" ? [] : [p("Weapon 1", "Grim Barb", "Skinning Knife"), p("Weapon 2", "Death Fang", "Skinning Knife"), p("Helmet", "Dread Veil", "Hunter Hood"), p("Body Armour", "Doom Coat", "Waxed Jacket"),
      p("Ring 1", "Doom Loop", "Iron Ring"), p("Ring 2", "Blackheart", "Iron Ring", "unique"), p("Amulet", "Hate Charm", "Lunar Amulet"), p("Gloves", "Rift Hold", "Suede Bracers"), p("Belt", "Bramble Cord", "Heavy Belt"), p("Boots", "Vortex Stride", "Lizardscale Boots"), p("Charm 1", "Ruby Charm", "Ruby Charm", "magic")],
    steps: nextMode === "empty" ? [] : [...(nextSheet ? [s("res-lightning@Ring 1:Doom Loop", ["Ring 1"], "fix", "Lightning resistance is 48%", "A ring with 27% or more gets you to 75%. Your old one also gives 10% cold.", "Find a ring", "Topaz Ring"),
      s("res-cold@Gloves:Rift Hold", ["Gloves"], "fix", "Cold resistance is 71%", "Gloves with 4% or more get you to 75%.", "Find gloves", "Suede Bracers")] : []),
      s("charm", ["Charm 2"], "fix", "Empty charm slot", "Your belt holds 2 and Lodestone knows 1. Wearing one already? Add it with Ctrl+C.", "Find a charm", "Thawing Charm"),
      s("sockets", ["Body Armour", "Boots"], "up", "2 empty sockets", "In your body armour and boots. Try a Storm Rune: on armour it adds lightning resistance.", "Buy runes", "Storm Rune", "storm-rune")] };
};
// ?guides: three guides, to try the pills on My build and in the F6 window (?build=none&game=poe2&guides).
let guideStore = new URLSearchParams(location.search).has("guides") ? { ...previewGuides, list: [previewGuides.list[0], ...[["Ritualist", "[1.0] Radiant Grief Ritualist - Leveling & End Game"], ["Assassin", "[1.0] The ULTIMATE Shadow Leveling Build"]]
  .map(([asc, title]) => ({ ...previewGuides.list[0], url: `https://mobalytics.gg/poe-2/builds/${asc}`, asc, title }))] } : previewGuides;
let wishLives: { key: string; name: string; n: number; cur: string; query: unknown; how: string }[] = [];
let savedSearches = [
  { id: 1, name: "Stygian Vise, life + res", live: true, setup: { filters: [{ enabled: true, label: "+# to maximum Life" }, { enabled: true, label: "+#% total Elemental Resistance" }] } },
  { id: 2, name: "Large Cluster Jewel: Lightning", live: false, setup: { filters: [{ enabled: true, label: "1 Added Passive Skill is Thunderstruck" }] } },
];
// Tiers → Map tiers: NeverSink-like map rules (whites T1-5, yellows T6-10, reds T11-16); hidden ones remembered here.
const mapHidden = new Set<string>(["maps_d_t1", "maps_d_t2"]);
let batchItems = [
  { item_class: "Rings", rarity: "Normal", name: null, base_type: "Iron Ring", item_level: 70, corrupted: false, mirrored: false, unidentified: false },
  { item_class: "Stackable Currency", rarity: "Currency", name: null, base_type: "Orb of Alteration", item_level: null, stack_size: 4, corrupted: false, mirrored: false, unidentified: false },
  { item_class: "Body Armours", rarity: "Unique", name: "Tabula Rasa", base_type: "Simple Robe", item_level: 68, corrupted: false, mirrored: false, unidentified: false },
];
let cjRule: { kind: string; style: Record<string, unknown> } | null = null;
let jmRule: { kind: string; mods: string[]; min: number } | null = { kind: "Highlight:", mods: ["Shimmering"], min: 0 };
let tiersCache: unknown = null;
const mapStyle = (b: string) => ({ font_size: 45, muted: false, text: b === "d" ? [255, 255, 255, 255] : [0, 0, 0, 255],
  background: b === "d" ? [20, 20, 0, 255] : b === "c" ? [235, 235, 120, 255] : [235, 235, 235, 255], border: b === "a" ? [255, 0, 0, 255] : null,
  beam: b === "d" ? "White" : "Yellow", minimap_parts: [b === "d" ? 2 : 1, b === "d" ? "White" : "Red", "Square"] });
const extrasOff = new Set<string>();
let farmOn = true, farmFilter = false;
const basesOn: number | null = 179;
const mapTiers = () => ({
  extras: [["upgrade", "Upgrade borders", "A red border on maps above the tier you're running now, so upgrades stand out."], ["bands", "Tier group borders", "A dark border on red maps and a light one on lower maps."], ["implicit", "Implicit borders", "A gold border on maps with implicit mods (e.g. from the atlas)."]]
    .map(([key, title, what]) => ({ key, title, what, tiers: [key], on: !extrasOff.has(key), border: key === "upgrade" ? [220, 50, 0, 255] : key === "bands" ? [0, 0, 0, 255] : [255, 180, 0, 255], sample_tier: key === "implicit" ? 10 : 14 })),
  tiers: Array.from({ length: 16 }, (_, i) => { const t = i + 1; const b = t >= 14 ? "a" : t >= 11 ? "b" : t >= 6 ? "c" : "d"; const tier = `maps_${b}_t${t}`;
    return { map_tier: t, band: b, tier, name: `Maps ${b} t${t}`, visibility: mapHidden.has(tier) ? "Hide" : "Show", style: mapStyle(b), bases: [], note: "", min_stack: null }; }),
  special: [["influenced", "Influenced maps (Shaper, Elder, Conquerors, Zana)", 4], ["blighted", "Blighted maps", 3], ["nightmare", "Valdo's, nightmare & guardian maps", 3]]
    .map(([k, title, n]) => ({ type_path: ["maps", k], title, group: "Maps", shared_bases: true,
      tiers: Array.from({ length: n as number }, (_, i) => ({ tier: "t" + i, name: "Tier " + i, visibility: "Show", style: mapStyle("a"), bases: [], note: "", min_stack: null })) }))
    .concat([{ type_path: ["maps", "implicitmod"], title: "Citadel (conqueror) maps", group: "Maps", shared_bases: true, tiers: ["t1", "any"].map((tier) => ({ tier, name: tier === "t1" ? "Citadel maps, tier 14+" : "Citadel maps, lower tiers", visibility: "Show", style: { font_size: 45, muted: false, text: [145, 30, 220, 255], border: [145, 30, 220, 255], background: tier === "t1" ? [235, 220, 245, 255] : [200, 200, 200, 255], beam: "Purple", minimap_parts: [tier === "t1" ? 0 : 1, "Purple", "Square"] }, bases: [], note: "", min_stack: null })) }])
    .concat([{ type_path: ["maps", "influenced"], title: "Originator maps (Zana memories)", group: "Maps", shared_bases: true, tiers: [
      { tier: "zanamap", name: "Originator maps, tier 14+", visibility: "Show", style: { font_size: 45, muted: false, text: [100, 0, 122, 255], border: [100, 0, 122, 255], background: [255, 255, 255, 255], beam: "Red", minimap_parts: [0, "Red", "Square"] }, bases: [], note: "", min_stack: null },
      { tier: "zanamaplow", name: "Originator maps, lower tiers", visibility: "Show", style: { font_size: 45, muted: false, text: [145, 30, 220, 255], border: [145, 30, 220, 255], background: [200, 200, 200, 255], beam: "Purple", minimap_parts: [1, "Purple", "Square"] }, bases: [], note: "", min_stack: null }] }]),
});
// ?build shows the F6 build window instead, with a sample build.
const buildWin = location.search.includes("build");
let pobList = [
  { id: "b1", name: "Kinetic Fusillade Hierophant", link: "https://pobb.in/-qaBw-u7dKYl", class: "Hierophant", level: 94, active: true },
  { id: "b2", name: "Righteous Fire Chieftain", link: "https://pobb.in/abc123", class: "Chieftain", level: 88, active: false },
  { id: "b3", name: "Scion KF levelling", link: "(pasted code)", class: "Ascendant", level: 70, active: false },
];
const gem = (name: string, colour: string, support = false) => ({ name, level: 20, quality: 20, enabled: true, support, colour });
const pob = async () => {
  // ?build=none: no Path of Building build (F6 then shows the guide, if one is added).
  if (location.search.includes("build=none")) return null;
  // ?build=real: a real build from public/_pob_sample.json (POB_JSON=public/_pob_sample.json cargo run -p filter-core --example pobdump -- code.txt).
  if (location.search.includes("build=real")) {
    const build = await fetch("/_pob_sample.json").then((r) => r.json());
    const st = Number(new URLSearchParams(location.search).get("stage") ?? build.active);
    return { build, stage: st, link: "", follow: false, checks: [] };
  }
  const t = await fetch("/tree_poe1.json").then((r) => r.json());
  const ids = Object.keys(t.nodes).map(Number);
  const stage = (title: string, n: number) => ({ title, tree: { version: "3.30", nodes: ids.slice(200, 200 + n), url: "" },
    groups: [{ label: "Main", slot: "Body Armour", enabled: true, gems: [gem("Arc", "b"), gem("Spell Echo", "b", true), gem("Lightning Penetration", "b", true), gem("Elemental Focus", "g", true), gem("Added Lightning Damage", "b", true), gem("Inspiration", "r", true)] },
      { label: "", slot: "Helmet", enabled: true, gems: [gem("Herald of Ash", "r"), gem("Arcane Surge", "b", true)] },
      { label: "", slot: "Helmet", enabled: true, gems: [gem("Flame Dash", "b"), gem("Faster Casting", "b", true)] },
      { label: "Swap", slot: "Weapon 1 Swap", enabled: true, gems: [gem("Clarity", "b")] }],
    gear: [{ slot: "Body Armour", rarity: "rare", name: "Doom Shelter", base: "Vaal Regalia", lines: ["Sockets: B-B-B-G-B-R", "+90 to maximum Life"], copy: "x" },
      { slot: "Helmet", rarity: "rare", name: "Doom Crown", base: "Hubris Circlet", lines: ["Sockets: R-B B-B", "+80 to maximum Life"], copy: "x" }, { slot: "Flask 1", rarity: "unique", name: "Coruscating Elixir", base: "Ruby Flask", lines: [], copy: "x" }, { slot: "Flask 2", rarity: "magic", name: "Examiner's Topaz Flask of the Rainbow", base: "Topaz Flask", lines: [] }],
    jewels: [{ node: 7960, notables: ["Doryani's Lesson", "Inspired Oppression", "Overshock"], item: { slot: "Jewel socket 7960", rarity: "rare", name: "8 Passive Only! Not 9!", base: "Large Cluster Jewel", lines: ["Adds 8 Passive Skills", "1 Added Passive Skill is Overshock"], copy: "x" } },
      { node: 26196, notables: [], item: { slot: "Jewel socket 26196", rarity: "unique", name: "Brutal Restraint", base: "Timeless Jewel", lines: ["Denoted service of 7000 dekhara in the akhara of Balbala"], copy: "x" } },
      { node: null, notables: [], item: { slot: "Belt Abyssal Socket 1", rarity: "rare", name: "Bleed + CB Avoidance Jewel", base: "Hypnotic Eye Jewel", lines: ["+12% chance to Avoid Bleeding"] } }] });
  return { build: { class: "Witch", ascendancy: "Elementalist", level: 50, active: 1, stages: [stage("Start of Maps", 90), stage("End of Early Maps", 120), { ...stage("Mercenary: endgame", 0), groups: [{ label: "", slot: "Weapon 1", enabled: true, gems: [gem("Frost Blades", "g"), gem("Hypothermia", "g", true), gem("Elemental Damage with Attacks", "r", true)] }] }] }, stage: 1, link: "", follow: false,
    checks: [0, 1].map((i) => ({ title: "", level: i ? 68 : 60, level_guessed: false, str: 100, dex: 100, int: 150, points: 90, points_have: 90, short: [0, 0, 0], mana: null, speed: null, notes: [],
      later: i ? [{ slot: "Helmet", level: 69, instead: "Lunaris Circlet" }] : [] })) };
};
// Atlas strategies: maxroll's "Leaguestart Shrine/Magic Atlas" (variant 2 is a full tree) with sample notes.
// Add ?atlas-window to the address to see the F7 window instead of the main window.
const mxVariant = JSON.parse((maxrollSample as { data: string }).data).profiles[1].atlas.variants[0];
// Steps the way core/src/atlas.rs makes them (a step ends at a notable/keystone or where the next point isn't joined).
const atlasSteps = (pts: number[]) => {
  const nodes = atlasData.nodes as unknown as Record<string, [number, number, number, string]>;
  const adj = new Map<number, Set<number>>();
  for (const e of atlasData.edges as number[][]) { for (const [a, b] of [[e[0], e[1]], [e[1], e[0]]]) { if (!adj.has(a)) adj.set(a, new Set()); adj.get(a)!.add(b); } }
  const out: { name: string; node: number; nodes: number[]; total: number }[] = [];
  let cur: number[] = [], total = 0;
  pts.forEach((n, i) => {
    cur.push(n);
    const next = pts[i + 1];
    if (next === undefined || !adj.get(n)?.has(next) || [1, 2].includes(nodes[n]?.[2])) { total += cur.length; out.push({ name: nodes[n]?.[3] ?? "", node: n, nodes: cur, total }); cur = []; }
  });
  return out;
};
const note = (title: string, lines: [string, string][]) => ({ title, lines: lines.map(([kind, text]) => ({ kind, depth: 0, text })) });
let atlas = { active: 1, variant: 0, list: [
  { id: 1, name: "Leaguestart Shrine/Magic Atlas", site: "maxroll", link: "https://maxroll.gg/poe/farming-strategy-planner/vg1ga30g", author: "palsteron", imported: now,
    device: { maps: ["City Square Map"], threads: ["Ritual ×8", "Breach", "Incursion"], rolls: ["30% increased Pack size"], text: "Activate the Sacred Flora before doing ritual." },
    notes: [note("About", [["p", "Shrines and magic packs early in the league, cheap to run."]]), note("How to play", [["h", "Maps"], ["li", "Run any tier 16 with 30% pack size."], ["li", "Click every shrine."]])],
    variants: [{ name: "Shrines", nodes: [29045, ...mxVariant.history], steps: atlasSteps(mxVariant.history), choices: Object.entries(mxVariant.masteries).map(([n, e]) => [Number(n), e]),
      notes: [note("Map device & setup", [["li", "Breach Thread · Ritual Thread · Abyss Thread"]])] }],
    own_notes: "Sell shrine maps in bulk." },
  { id: 2, name: "My essence tree", site: "official", link: "", author: "", imported: now, device: null, notes: [], own_notes: "",
    variants: [{ name: "Atlas tree", nodes: [29045, ...mxVariant.history.slice(0, 40)], steps: atlasSteps(mxVariant.history.slice(0, 40)), choices: [], notes: [] }] },
] };
const atlasWindow = location.search.includes("atlas-window");
const voiceMock = (phase: string): VoiceView => ({ phase: phase as VoiceView["phase"], ready: true, key: "Alt+V", can_undo: phase === "done", reload: phase === "done", stays: phase === "ask",
  heard: phase === "ask" ? "Hide white rings and quarterstaves" : phase === "note" ? "What's the weather like?" : "For the next little while, I want all mana flasks to show.",
  text: phase === "ask" ? "Hiding all normal Rings and all Quarterstaves" : phase === "note" ? "That isn't a loot filter change." : "Showing all Mana Flasks for an hour",
  pics: phase === "ask" ? ["Ruby Ring", "Wrapped Quarterstaff"] : ["Gargantuan Mana Flask"],
  running: [{ id: 1, words: "Showing all Mana Flasks for an hour", until: Date.now() / 1000 + 2520 }] });
// ?play=level (tracker, searches, sheet, notes, choice) shows that play window with sample data (preview-play.ts).
const playWin = new URLSearchParams(location.search).get("play") ?? (location.search.includes("sheet") ? "sheet" : null);
const sheetWin = playWin != null;
mockWindows(playWin ? playWin : atlasWindow ? "atlas" : buildWin ? "build" : "main");
// My edits + saved looks: a few edits, two using "My chase look", one switched off.
const lookStyle = (rgb: number[], beam: string | null) => ({ font_size: 45, text: [...rgb, 255], border: [...rgb, 255], background: [20, 20, 20, 240],
  beam: beam ? { colour: beam, temp: false } : null, minimap: beam ? { size: 1, colour: beam, shape: "Star" } : null, sound: { kind: "Default" }, label_hidden: false });
let looks = [{ name: "My chase look", style: lookStyle([255, 60, 60], "Red") }, { name: "Good stuff", style: lookStyle([255, 200, 40], "Yellow") }];
const curStyle = (s: { font_size: number; text: number[]; border: number[] | null; background: number[]; beam: { colour: string } | null }) =>
  ({ font_size: s.font_size, text: s.text, border: s.border, background: s.background, beam: s.beam?.colour ?? null, muted: false });
const edit = (base: string, cls: string, look: string | null, off = false, show = true) => {
  const st = looks.find((l) => l.name === look)?.style ?? lookStyle([180, 140, 255], null);
  return { label: `${show ? "Style" : "Hide"}: ${base}`, off, look, detail: { label: `${show ? "Style" : "Hide"}: ${base}`, show, item_class: cls, base_type: base, rarity: null, style: curStyle(st), look, off } };
};
let rules = [edit("Divine Orb", "Stackable Currency", "My chase look"), edit("Mirror of Kalandra", "Stackable Currency", "My chase look"),
  edit("Chaos Orb", "Stackable Currency", null, true), edit("Iron Ring", "Rings", null, false, false)];
const relook = () => { rules = rules.map((r) => r.look ? edit(r.detail.base_type, r.detail.item_class, looks.some((l) => l.name === r.look) ? r.look : null, r.off, r.detail.show) : r); };
// ?game=poe2 starts the preview in PoE 2 (switching later only recolours: the fake has no events).
let previewGame = new URLSearchParams(location.search).get("game") === "poe2" ? { game: "Poe2", auto: true, has_filter: false } : { game: "Poe1", auto: true, has_filter: true };
let fresh = new URLSearchParams(location.search).has("setup");
let goldSettings: Record<string, unknown> = { on: location.search.includes("gold=on"), min_per_square: 600, min_campaign: 60, min_ilvl: 0, max_size: 0, campaign: false, look: null };
let created: {game:string; name:string; strictness:number | null} | undefined;
mockIPC((cmd, args) => {
  if (cmd === "overview" && fresh) return { profiles: [], poe1_dir:"", poe2_dir:"", batch_on:false };
  if (cmd === "list_filters") return [];
  if (cmd === "create_profile") { created = args as typeof created; fresh = false; return "new"; }
  if (cmd === "set_active" && created) {
    previewGame = {...previewGame, game:created.game,has_filter:true};
    void emit("game-changed",created.game); return null;
  }
  if (cmd === "reload_filter") throw "Preview only · Reload is available in the desktop app.";
  if (cmd === "preview_drops") {
    const level = (args as {areaLevel?: number}).areaLevel ?? 83;
    const items = [...rules, edit("Exalted Orb","Stackable Currency",null), edit("Portal Scroll","Stackable Currency",null)];
    const base = items.map(r => ({
      item:{base_type:r.detail.base_type, item_class:r.detail.item_class, rarity:r.detail.item_class==="Rings"?"Rare":"Currency", corrupted:false, mirrored:false, unidentified:false},
      text:r.detail.base_type, visibility:level>60 && r.detail.base_type==="Portal Scroll" ? "Hide":"Show",
      style:{font_size:34, text:[235,202,142,255],background:[0,0,0,200],muted:false},
      reason:"Base filter · " + r.detail.item_class,by_user_edit:false
    }));
    return {area_level:level,base,drops:base.map((d,i) => !rules[i] || rules[i].off ? d :
      {...d, reason:rules[i].label,visibility:rules[i].detail.show?"Show":"Hide",by_user_edit:true,style:rules[i].detail.style})};
  }
  if (cmd === "game_mode") return previewGame;
  if (cmd === "guides_get") return guideStore;
  // The trade site's tabs (25 Dec): a unique with a long picture, one without its own picture, a rare.
  if (cmd === "webtool_tabs") return { active: 1, tabs: [{ key: 0, title: "Trade site", icon: null }, { key: 1, title: "Agnar", icon: SQ_ART.agnar }, { key: 2, title: "Polcirkeln", icon: SQ_ART.polcirkeln }, { key: 3, title: "Rare gloves for him", icon: null }, { key: 4, title: "Tabula Rasa", icon: null }] };
  if (cmd === "guides_save") { guideStore = (args as { v: typeof guideStore }).v; emit("guides-changed"); return null; }
  if (cmd === "tests_get") return { state: {}, own: [] };
  if (cmd === "tests_save") return null;
  // Best gains first (made-up numbers: the real ones come from Path of Building for PoE 2).
  if (cmd === "pob2_found") return true;
  // Wishlist live prices (made up, from how long the search is): 1 divine = 32 chaos = 224 exalted, like 17 Dec.
  if (cmd === "wish_price") { const n = JSON.stringify((args as { query?: unknown })?.query ?? "").length; const c = [0.4, 3, 21, 45, 90][n % 5]; return n % 7 === 0 ? { total: 0, divine: 32.35, exalted: 0.1444 } : { total: 20 + (n % 80), low: c * 0.8, typical: c, divine: 32.35, exalted: 0.1444 }; }
  if (cmd === "gain_listings") return [1.2, 0.4, 2.6].map((div, i) => ({ text: "Rarity: RARE", name: `Sample item ${i + 1}`, amount: Math.round(div * 139), currency: "exalted", div, mods: [] }));
  if (cmd === "pob2_gains") {
    const n = ((args as { changes: unknown[] }).changes ?? []).length;
    return { base: { dps: 120000, ehp: 9000, life: 2400, es: 0 }, full: false,
      changes: Array.from({ length: n }, (_, i) => ({ dps: 120000 * (1 + ((i * 37) % 40) / 100), ehp: 9000 * (1 + ((i * 13) % 9) / 100), life: 2400, es: 0 })) };
  }
  if (cmd === "stash_price_list") return [[["The Apothecary", 1850, "apot"], ["House of Mirrors", 1200, "e of m"], ["The Doctor", 640, "doct"], ["Unrequited Love", 410, "requi"],
    ["The Fiend", 220, "fien"], ["Brother's Gift", 95, "r's g"], ["The Nurse", 60, "nurs"], ["Seven Years Bad Luck", 31, "n yea"], ["The Enlightened", 18, "nligh"], ["Rain of Chaos", 0.4, "in of"]], "chaos"];
  if (cmd === "searches_get") return { saved: [], made: [{ name: "My build's gems (vendor)", text: '"holy fl|infused ch|controlled d|elemental f|arcane s"' },
    { name: "My map regex (Map mods page)", text: '"!eflec|t reg|s as e|ss rec" "las d.*([8-9]\\d|\\d{3})%"' }] };
  if (cmd === "poe2_listed_get" || cmd === "poe2_listed_read") return { time: 1765100000, league: "Runes of Aldur", account: "Preview", total: 199,
    items: [
      { name: "Gifts from Above Prismatic Ring", tab: "~price 15 exalted", icon: "", stack: 1, kind: "Unique", market: 2600, amount: 15, currency: "exalted", asking: 1390, instant: false },
      { name: "Breach Tablet", tab: "Tablets", icon: "", stack: 1, kind: "Magic", market: 7000, amount: 20, currency: "divine", asking: 10010 * 9.27, instant: false },
      { name: "Thaumaturgic Flux", tab: "~price 15 exalted", icon: "", stack: 1, kind: "Gem", market: 1500, amount: 15, currency: "exalted", asking: 1390, instant: false },
      { name: "Sharpened Ruby of Frenzy", tab: "~price 15 exalted", icon: "", stack: 1, kind: "Rare", market: null, amount: 15, currency: "exalted", asking: 1390, instant: false },
    ] };
  if (cmd === "money_unit") return previewGame.game === "Poe2" ? { small: "exalted", per_chaos: 92.7 } : { small: "chaos", per_chaos: 1 };
  if (cmd === "set_game") { const g = (args as { game: string }).game; previewGame = { ...previewGame, game: g, has_filter: g === "Poe1" }; void emit("game-changed", g); return null; }
  if (cmd === "set_game_auto") { previewGame = { ...previewGame, auto: (args as { on: boolean }).on }; return null; }
  if (cmd === "carry_look") return { theme: "NeverSink: Cobalt (PoE 2)", new_theme: null, exact: 2, by_level: 1, items: 7, hides: 0,
    skipped: ["Style: Orb of Alteration: Orb of Alteration not in the other game", "maps › t16: no tier like it in the other game's filter"] };
  if (cmd === "overview") return { profiles: [...(created?[{...created,id:"new",output_file:created.name+".filter",rules:[],base_file:""}]:[]),{ id: "mid", name: "Mid-Game", strictness: 2, base_version: "8.21.2", game: "Poe1", base_file: "", output_file: "Mid-Game.filter", rules: rules.map((r, index) => ({ index, shadowed_by: null, ...r })) },
    { id: "d2", name: "Red maps - D2 sounds", game: "Poe2", base_file: "", output_file: "D2.filter", rules: [], base_version: "0.52.0b", old_file: { version: "0.52", newest: "1.0", level: 2 } }], active: created ? "new":"mid", poe1_dir: "", poe2_dir: "", batch_on: false };
  if (cmd === "set_base") return { warnings: [], sounds_kept: 108, sounds_skipped: ["a", "b", "c"] };
  if (cmd === "list_looks") return looks.map((l) => ({ ...l, used_by: rules.filter((r) => r.look === l.name).length }));
  if (cmd === "save_look") {
    const a = args as { look: { name: string; style: ReturnType<typeof lookStyle> }; oldName: string | null };
    if (looks.some((l) => l.name.toLowerCase() === a.look.name.toLowerCase() && l.name !== a.oldName)) throw `You already have a look called “${a.look.name}”`;
    looks = a.oldName ? looks.map((l) => l.name === a.oldName ? a.look : l) : [...looks, a.look];
    rules = rules.map((r) => r.look === a.oldName ? { ...r, look: a.look.name } : r); relook(); return [];
  }
  if (cmd === "delete_look") { const n = (args as { name: string }).name; looks = looks.filter((l) => l.name !== n); rules = rules.map((r) => r.look === n ? { ...r, look: null, detail: { ...r.detail, look: null } } : r); return null; }
  // Share packs (Filters page).
  if (cmd === "export_pack") return { code: "LODE1:eNrtWm1v2zYQ_iuEPrexJcf50m9pm24BsqFo0hRY0Q-0RNtcJFIjqThO0P-" + "x".repeat(300), file_name: "Mid-Game.lodestone",
    summary: { name: "Mid-Game", game: "Poe1", strictness: 2, edits: rules.length, edits_off: rules.filter((r) => r.off).length, looks: looks.map((l) => l.name), theme: "Ember", prices: true } };
  if (cmd === "read_pack") { const t = String((args as { text?: string }).text ?? ""); if (!t.startsWith("LODE1:")) throw "That isn't a share code or pack file (codes start with LODE1:)";
    return { name: "Sam's Strict", game: "Poe1", strictness: 3, edits: 31, edits_off: 2, looks: ["Chase", "Quiet"], theme: "Ember", prices: true }; }
  if (cmd === "import_pack") return "sams-strict";
  if (cmd === "set_rule_off") { const a = args as { index: number; off: boolean }; rules = rules.map((r, i) => i === a.index ? { ...r, off: a.off, detail: { ...r.detail, off: a.off } } : r); return []; }
  // An expired pathofexile.com login: the stash scan says so (shows the "Log in again" message). The login window can't open here.
  if (cmd === "wealth_scan") throw "Your pathofexile.com login has expired: press \"Log in again\" (or \"Log in with pathofexile.com\" in Settings → Map tracker).";
  if (cmd === "poe_login") return null;
  // Sell in bulk: a few groups, the basket priced like the app (fraction "total/count" in chaos, divines from 1 div each).
  if (cmd === "bulk_get") return { divine: 180, league: "Keepers", scanned: Math.floor(Date.now() / 1000) - 1500, profile: "", has_sessid: true,
    groups: ["Currency", "Essences", "Div cards", "Fragments", "Lifeforce", "Threads"],
    items: ([["Divine Orb", "Currency", 3, 180, "$$$"], ["Orb of Alchemy", "Currency", 380, 0.3, "Dump 1, Currency"], ["Orb of Fusing", "Currency", 140, 0.45, "Currency"],
      ["Deafening Essence of Contempt", "Essences", 18, 6, "Dump 1"], ["Deafening Essence of Greed", "Essences", 24, 4, "Dump 1, Dump 2"], ["Shrieking Essence of Hatred", "Essences", 40, 1.2, "Dump 2"], ["Screaming Essence of Woe", "Essences", 3, 0.5, "Dump 2"],
      ["The Wrath", "Div cards", 9, 11, "Cards"], ["Rain of Chaos", "Div cards", 30, 0.4, "Cards"], ["Fragment of the Hydra", "Fragments", 4, 30, "Frags"],
      ["Wild Crystallised Lifeforce", "Lifeforce", 4200, 0.02, "Dump 2"], ["Abyss Thread", "Threads", 12, 3, "Dump 1"]] as [string, string, number, number, string][])
      .map(([name, group, have, each, tabs]) => ({ name, group, have, each, icon: "", tabs, set: name === "The Wrath" ? 8 : name === "Rain of Chaos" ? 8 : null })) };
  if (cmd === "bulk_basket") {
    const a = args as { picks: { name: string; count: number; each: number }[]; discount: number; title: string; character: string };
    const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : Math.max(1, x));
    const rows = a.picks.map((p) => {
      const each = p.each * (1 - a.discount / 100);
      if (each >= 180) { const d = Math.round(each / 18) / 10; return { name: p.name, count: p.count, note: { amount: String(d), currency: "divine", each: d * 180 }, total: d * 180 * p.count }; }
      const t = Math.max(1, Math.round(each * p.count)); const g = gcd(t, p.count);
      return { name: p.name, count: p.count, note: { amount: p.count / g === 1 ? String(t / g) : `${t / g}/${p.count / g}`, currency: "chaos", each: t / p.count }, total: t };
    });
    const total = rows.reduce((s, r) => s + r.total, 0);
    const txt = (c: number) => (c >= 180 ? `${Math.round(c)}c (${+(c / 180).toFixed(1)} div)` : `${Math.round(c)}c`);
    const post = rows.length ? [`WTS Keepers · ${a.title || "Bulk"}`, ...rows.map((r) => `${r.count}x ${r.name} · ${Math.round(r.total)}c`),
      `All for ${txt(total)}${a.discount ? ` · ${a.discount}% under market` : ""}`, ...(a.character ? [`IGN: @${a.character}`] : [])].join("\n") : "";
    return { rows, total, total_text: txt(total), post };
  }
  if (cmd === "bulk_live") return new Promise((r) => setTimeout(() => r({ chaos: (args as { each: number }).each * ((args as { name: string }).name.includes("Lifeforce") ? 50 : 0.92), offers: 20, url: "", fair: !(args as { name: string }).name.includes("Lifeforce") }), 400));
  // Resell's sold tracking (23 Dec): a Goldrim sold just now.
  // Resell priced by its rolls (23 Dec).
  if (cmd === "roll_price") return { total: 40, loose: 0, rolls: ["38% to all Elemental Resistances", "46% increased Rarity of Items found"], divine: 27.8, exalted: 0.09,
    listings: [20, 20, 25, 30, 40].map((n, i) => ({ amount: n, currency: "exalted", chaos: n * 0.09, account: `s${i}`, indexed: "2026-12-22T00:00:00Z" })) };
  // Sell from my bag (23 Dec): two on Resell (put there below), one that isn't.
  if (cmd === "shop_league") return "L";
  if (cmd === "shop_bag") { localStorage.setItem("resell.poe2", JSON.stringify([{ id: "r1", name: "Goldrim", kind: "unique", paid: { n: 5, cur: "exalted" }, at: 1 }, { id: "r2", name: "Greymake", kind: "unique", paid: { n: 9, cur: "chaos" }, at: 1 }]));
    const t = (r: string, n: string, b: string) => `Item Class: X\nRarity: ${r}\n${n}\n${b}\n--------\nx`;
    setTimeout(() => emit("shop-bag", [{ id: "bag0", x: 0, y: 0, text: t("Unique", "Goldrim", "Felt Cap") }, { id: "bag2", x: 2, y: 0, text: t("Unique", "Greymake", "Steel Plate") }, { id: "bag4", x: 4, y: 0, text: t("Rare", "Storm Whorl", "Ruby Ring") }]), 100); return null; }
  // Reprice my shop (23 Dec): his COINS tab.
  if (cmd === "shop_view") return { poe2: true, divine: 28, exalted: 0.07, open: "COINS", listed: { time: Date.now() / 1000 - 300, total: 6, items: ([["Prospero's Coin - Strike Twice", 4, "chaos", 0, 6], ["Prospero's Coin - Force of Will", 5, "chaos", 1, 10], ["Prospero's Coin - Dreamer's Path", 1, "chaos", 0, 5], ["Storm Whorl Ruby Ring", 25, "exalted", 11, 11], ["Prospero's Coin - Storm's Recollection", 2, "divine", 1, 6], ["Prospero's Coin - Sunder the Flesh", 4, "chaos", 2, 0]] as [string, number, string, number, number][]).map(([name, amount, currency, x, y], i) => ({ id: `i${i}`, name, kind: i === 3 ? "Rare" : "Magic", amount, currency, x, y, w: 1, h: 1, tab: "COINS", icon: "", indexed: i === 5 ? new Date().toISOString() : "2026-12-15T07:22:08Z" })) } };
  if (cmd === "play_hours") return Array.from({ length: 200 }, (_, i) => [Math.floor(Date.now() / 3600_000) * 3600 - i * 3600, i % 24 < 6 ? 3000 : 0]).filter((x) => x[1] > 0);
  // ?saleslog: a few days of coins and a few others.
  if (cmd === "trade_sales" && location.search.includes("saleslog")) return Array.from({ length: 14 }, (_, i) => { const x = ([["Prospero's Coin - Strike Twice", 4, "chaos"], ["Prospero's Coin - Force of Will", 5, "chaos"], ["Goldrim", 15, "exalted"], ["Prospero's Coin - Strike Twice", 3, "chaos"], ["Greymake", 1, "divine"]] as [string, number, string][])[i % 5];
    const u = x[0] === "Goldrim" || x[0] === "Greymake"; return { id: `l${i}`, name: x[0], base: u ? (x[0] === "Goldrim" ? "Felt Cap" : "Steel Plate") : x[0], type: u ? (x[0] === "Goldrim" ? "Felt Cap" : "Steel Plate") : x[0], text: i === 3 ? "" : `Item Class: X\nRarity: ${u ? "Unique" : "Magic"}\n${x[0]}\n${u ? "Felt Cap\n" : ""}--------\nItem Level: ${60 + i}\n--------\n+${30 + i}(25-40)% to all Elemental Resistances\n${40 + i}(30-50)% increased Rarity of Items found\n--------\nCorrupted`, n: x[1], cur: x[2], at: new Date(Math.floor(Date.now() / 86400_000) * 86400_000 - i * i * 0.6 * 3600_000).toISOString() }; });
  if (cmd === "trade_sales") return location.search.includes("nosale") ? [] : [{ id: "s1", name: "Goldrim", base: "Felt Cap", type: "Felt Cap", n: 15, cur: "exalted", at: new Date().toISOString() }];
  if (cmd === "wealth_get" || cmd === "wealth_tabs_refresh") return { ...wealth };
  // His PoE 2 log on 19 Dec, newest level-up first (wishlist "for your level" rows); ?nolevel = none read yet.
  if (cmd === "log_characters") return location.search.includes("nolevel") ? [] : [["PeOoEe", "Pathfinder", 39], ["PoisonBV", "Assassin", 77]];
  if (cmd === "wealth_profile_use") return { ...Object.assign(wealth, { active: (args as { name: string }).name }) };
  if (cmd === "wealth_profile_save") { const a = args as { name: string; tabs: number[]; old: string | null };
    const p = { name: a.name, tabs: a.tabs };
    const i = wealth.profiles.findIndex((x) => x.name === a.old);
    if (i >= 0) wealth.profiles[i] = p; else wealth.profiles.push(p);
    return { ...wealth };
  }
  if (cmd === "buy_base_item") return { total: 3480, ilvl: 75, notables: [["Doryani's Lesson", 68], ["Inspired Oppression", 75], ["Overshock", 50]] };
  if (cmd === "buy_build_merc") return new Promise((r) => setTimeout(() => r({ total: 75, need: 2, greater: true, skill: "Frost Blades", supports: ["Hypothermia", "Elemental Damage with Attacks"], looked: 40, all_url: "", query: {},
    good: [{ name: "Krastin, the Vain", build: "Combatant", price: "30 div", seller: "a", on_main: 2, main_supports: ["Added Lightning 2", "Faster Attacks 2", "Greater Elemental Damage with Attacks 3", "Greater Hypothermia 3"], others: ["Inspiring Cry", "Herald of Ice", "Static Strike", "Purity of Ice", "Wrath"] },
      { name: "Thrassel, the Azadin Carver", build: "Infamous Combatant", price: "50 div", seller: "b", on_main: 2, main_supports: ["Greater Hypothermia 3", "Greater Added Lightning 3", "Multistrike 2", "Greater Elemental Damage with Attacks 3"], others: ["Inspiring Cry", "Herald of Ice", "Static Strike", "Wrath", "Frostblink"] }] }), 600));
  if (cmd === "get_price_settings") {
    // The six-step currency ladder (same as prices::ladder) and today's example stacks (15 Dec prices).
    const lk = (font_size: number, text: number[], border: number[] | null, background: number[], beam: string | null, mm: [number, string, string] | null, id: string, volume: number) =>
      ({ font_size, text, border, background, beam: beam && { colour: beam, temp: false }, minimap: mm && { size: mm[0], colour: mm[1], shape: mm[2] }, sound: { kind: "Builtin", id, volume }, label_hidden: false });
    const ladder = [
      { min: 10, divines: 10, style: lk(45, [255, 255, 255, 255], [255, 255, 255, 255], [140, 40, 200, 255], "Purple", [0, "Purple", "Star"], "6", 300) },
      { min: 1, divines: 1, style: lk(45, [255, 0, 0, 255], [255, 0, 0, 255], [255, 255, 255, 255], "Red", [0, "Red", "Star"], "6", 300) },
      { min: 50, style: lk(44, [255, 255, 255, 255], [255, 255, 255, 255], [240, 90, 35, 255], "Orange", [0, "Orange", "Diamond"], "1", 300) },
      { min: 20, style: lk(42, [0, 0, 0, 255], [0, 0, 0, 255], [255, 210, 60, 255], "Yellow", [1, "Yellow", "Circle"], "2", 250) },
      { min: 5, style: lk(39, [255, 255, 255, 255], [255, 255, 255, 255], [50, 50, 50, 255], "White", [2, "White", "Circle"], "3", 200) },
      { min: 1, style: lk(36, [230, 230, 230, 255], [120, 120, 120, 255], [20, 20, 20, 240], null, [2, "Grey", "Circle"], "4", 150) },
    ];
    const p2 = previewGame.game === "Poe2";
    const examples = p2
      ? [["Divine Orb", 1, 144.8], ["Greater Exalted Orb", 13, 11.72], ["Chaos Orb", 3, 5.45], ["Orb of Alchemy", 4, 1.57], ["Exalted Orb", 6, 1], ["Chaos Orb", 1, 5.45], ["Regal Orb", 8, 0.52], ["Orb of Transmutation", 5, 0.12]]
      : [["Divine Orb", 1, 253.5], ["Orb of Annulment", 4, 8.14], ["Chromatic Orb", 12, 2.5], ["Chaos Orb", 5, 1], ["Orb of Alchemy", 30, 0.1017], ["Orb of Transmutation", 40, 0.0393], ["Chaos Orb", 1, 1], ["Orb of Alchemy", 3, 0.1017]];
    return { settings: { enabled: true, groups: [{ group: "Currency", enabled: true, tiers: ladder, hide_below: null, whole_stack: true }, { group: "DivinationCards", enabled: true, tiers: [], hide_below: null }, { group: "Uniques", enabled: true, tiers: [], hide_below: null }],
    dust: { enabled: true, tiers: [100000, 50000, 25000].map((min, i) => ({ min, style: { font_size: 45 - i * 3, text: [175, 96, 37, 255], border: [175, 96, 37, 255], background: [10, 30, 45, 255], beam: null, minimap: null, sound: { kind: "Default" }, label_hidden: false } })) } },
    game: p2 ? "Poe2" : "Poe1", info: { unit: p2 ? "exalted" : "chaos", league: p2 ? "Conquerors of Wraeclast" : "Covens", updated: new Date().toISOString(), count: 18432, divine: p2 ? 144.8 : 253.5 }, ladder, examples };
  }
  if (cmd === "price_count_below") return [Math.round(Math.min(480, (args as { limit: number }).limit * 60)), 512];
  if (cmd === "price_thin_cards") { const min = (args as { minSold: number }).minSold; return ([["Nook's Crown", 15, 0.2], ["The Gambler", 8.65, 13], ["The Pack Leader", 4, 0.2], ["The Lich", 2.95, 3.7], ["The Master Artisan", 1.18, 5.7], ["Immortal Resolve", 3.3, 1], ["The Beast", 3.5, 0.7]] as [string, number, number][]).filter((c) => c[2] < min); }
  if (cmd === "set_price_settings") return [];
  if (cmd === "wealth_find") {
    const all = [
      { tab_index: 28, tab: "TENDY", name: "Woe Buckle Stygian Vise", kind: "Rare", stack: 1, x: 3, y: 1, icon: "", ilvl: 84, note: "", value: 210,
        mods: "Item Level: 84\n+32% to Chaos Resistance\n+47 to maximum Energy Shield\n38% increased Elemental Damage with Attack Skills" },
      { tab_index: 5, tab: "$$$", name: "Divine Orb", kind: "Currency", stack: 9, x: 0, y: 0, icon: "", ilvl: 0, note: "", value: 1953, mods: "Stack Size: 9/20" },
      { tab_index: 18, tab: "GEM", name: "Vaal Grace", kind: "Gem", stack: 1, x: 5, y: 0, icon: "", ilvl: 0, note: "in Rage Touch Paladin Gloves", value: null, mods: "Level: 20" },
    ];
    const q = String((args as { query: string }).query).toLowerCase().trim();
    const hits = q ? all.filter((f) => (f.name + f.kind + f.mods).toLowerCase().includes(q)) : [];
    return { items: 4231, time: now, league: "Covens", total: hits.length, hits };
  }
  if (cmd === "map_tool_get") return { source: "poe.re (preview)", bad: [1], pasted: "", use_pasted: false, wants: { quantity: null, pack_size: null, rarity: null, more_maps: null, more_currency: null, more_scarabs: null, more_cards: null, tier_min: null, kind: "any", corrupted_ok: true },
    mods: [{ id: 1, text: "Monsters reflect 18% of Elemental Damage", token: "s def", scary: 900, nightmare: false, trade_id: null, danger: "Elemental reflect" },
      { id: 2, text: "Players cannot Regenerate Life, Mana or Energy Shield", token: "t reg", scary: 800, nightmare: false, trade_id: null, danger: "No regen" }] };
  if (cmd === "map_tool_stats") return [["enchant.stat_667284445", "Area is dominated by Terror Shrines"], ["enchant.stat_1468737867", "Area contains an additional Shrine"], ["implicit.stat_2878321598", "Area contains up to 1 Shrine"],
    ["enchant.stat_1715784068", "Players in Area are #% Delirious"], ["explicit.stat_1000591322", "Area contains many Totems"]].map(([id, text]) => ({ id, text, min: null }));
  if (cmd === "map_tool_regex") return "\"!s def\"";
  if (cmd === "map_regex_read") return (args as { text: string }).text.includes("t reg") ? [1, 2] : [];
  // Real icons when the editor is running (vite serves the app's icon list), else none.
  // public/_icons.json (git-ignored) when present: a picture list with the extra sources merged in, else his own.
  if (cmd === "price_search") return previewPriceSearch((args as { q: string }).q);
  if (cmd === "get_icons") return fetch("/preview-data/icons?poe2").then((r) => r.ok ? r.json() : Promise.reject()).catch(() => fetch("/preview-data/icons").then((r) => r.json())).catch(() => ({}));
  if (cmd === "league_get" || cmd === "league_set") {
    const p = (args as { league?: string } | undefined)?.league ?? null;
    return [{ game: "Poe1", automatic: "Covens", now: p ?? "Covens", updated: new Date().toISOString(), picked: p, gone: false,
      choices: ["Covens", "Hardcore Covens", "Standard", "Hardcore"].map((id) => ({ id, name: id, file: "" })) }];
  }
  // The trade page's "Your gear" link (?page=trade; &gear=pob for a pasted Path of Building code).
  if (cmd === "trade_gear") return new URLSearchParams(location.search).get("gear") === "pob"
    ? { source: "pob", who: "Your gear: Pathfinder level 64, 9 pieces, from Path of Building", at: Math.floor(Date.now() / 1000) - 7200, poe2: true }
    : { source: "", who: "", at: null, poe2: true };
  // The trade page's side list tabs (trade helper step 4): ?page=trade&side=fav|recent|live|ignored.
  if (cmd === "trade_lists" || cmd === "trade_lists_edit") {
    const now = Math.floor(Date.now() / 1000);
    const boots = "https://web.poecdn.com/gen/image/WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9CYXNldHlwZXMvQm9vdHNEZXgwNSIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/316987efab/BootsDex05.png";
    const hit = (id: string, name: string, price: string, seller: string, mins: number, search = "") => ({ id, name, base: "Dragonscale Boots", price, seller, art: boots,
      url: "https://pathofexile2.com/trade/search/poe2/Standard", mods: ["30% increased Movement Speed", "+78 to maximum Life"], at: now - mins * 60, tab: 0, search });
    return {
      pins: [{ ...hit("p1", "Wrath Tread", "2 ex", "Anarok-_-X#1238", 20), at: Date.now() - 1200000 }],
      ignored: [{ account: "BopOwns#7849", at: now - 3600 }, { account: "PriceFixer#0001", at: now - 86400 * 2 }],
      recent: [
        { id: "r1", label: "Boots · 25+% increased Movement Speed, 70+ to maximum Life", league: "Conquerors of Wraeclast", total: 1243, at: now - 120 },
        { id: "r2", label: "Ring · 30+% to Fire Resistance, 30+% to Cold Resistance, +# to maximum Life, 1 more", league: "Conquerors of Wraeclast", total: 88, at: now - 900 },
        { id: "r3", label: "Demon Road · Dragonscale Boots", league: "Conquerors of Wraeclast", total: 12, at: now - 3600 },
      ],
      saved: [
        { id: "r1", label: "Boots · 25+% increased Movement Speed, 70+ to maximum Life", league: "Conquerors of Wraeclast", folder: "Upgrades", at: now - 7200 },
        { id: "s2", label: "Quarterstaff · 150+% increased Physical Damage", league: "Rise of the Abyssal", folder: "Upgrades", at: now - 86400 * 40 },
        { id: "s3", label: "Unique · Tacati's Ire", league: "Conquerors of Wraeclast", folder: "", at: now - 86400 },
      ],
      live: [hit("l1", "Gale Stride", "5 ex", "Seller#1111", 1, "Boots · 25+% increased Movement Speed"), hit("l2", "Doom Track", "1 div", "Seller#2222", 4, "Boots · 25+% increased Movement Speed")],
      searches: [{ id: "r1", label: "Boots · 25+% increased Movement Speed, 70+ to maximum Life", tab: 0, alert: true, sound: true, game: true },
        { id: "r2", label: "Ring · 30+% to Fire Resistance, 30+% to Cold Resistance", tab: 3, alert: true, sound: false, game: false }],
      sound: { kind: "Builtin", id: "ShExalted", volume: 220 },
      silent: [{ account: "Quiet#4321", key: "Quiet#4321", char: "QuietSeller", s: 2, a: 0, w: 2, last: Date.now() / 1000 - 3600 },
        { account: "SlowChar", key: "@SlowChar", char: "SlowChar", s: 1, w: 1, last: Date.now() / 1000 - 86400 }],
    };
  }
  if (cmd === "trade_room") return { search: { left: 6, of: 7, window: 10, blocked: 0 }, fetch: { left: 11, of: 11, window: 4, blocked: 0 } };
  if (cmd === "trade_search_url") return "https://pathofexile2.com/trade/search/poe2/Standard";
  if (cmd === "trade_gear_paste") return { source: "pob", who: "Your gear: Pathfinder level 64, 9 pieces, from Path of Building", at: Math.floor(Date.now() / 1000), poe2: true };
  if (cmd === "get_settings") return { key_atlas:"F7", key_quick_edit:"F2",key_batch:"F3",key_reload:"F4",key_cycle:"F5",key_build:"F6",cycle_enabled:true, fallback_area_level:83,claude_api_key:"" };
  // ?play=level: the F8 window at his 17 Dec screenshot's place (Clearfell, Act 1), to check resizing and see-through.
  // The words are what Rust sends now (core/data/levelling_poe2.json, written out by tools/build_levelling_poe2.mjs).
  if (cmd === "level_view" || cmd === "level_move") {
    const st = (act: number, parts: [string, string][], subs: string[] = []) => ({ act, parts, subs, rewards: [] });
    return { pos: 3, total: 300, current: 1, zone: "Clearfell", zone_id: null, zone_level: 2, char_level: 2, class: null, xp_keep: 1, gem_search: "", gems_left_out: [],
      options: { league_start: false, bandit: "", library: false }, manual: false, credit: "", trials: [], res_penalty: 0, poe2: true,
      steps: [st(1, [["text", "Talk to Renly for a skill gem, then enter "], ["enter", "Clearfell"]]),
        st(1, [["text", "Optional: Orb of Transmutation from the league mechanic · skill gem in the campfire"]]),
        st(1, [["text", "Optional: skill gem from the "], ["kill", "Devourer"], ["text", " in "], ["enter", "Mud Burrow"]], ["Support gem from Renly (reward)"]),
        st(1, [["text", "Kill "], ["kill", "Beira"], ["text", ", then enter "], ["enter", "The Grelwood"]]),
        st(1, [["text", "Optional: Orb of Transmutation from the league mechanic · skill gem from the "], ["kill", "Bramble boss"], ["text", " (tanky)"]]),
        st(1, [["text", "Optional: flasks and a support gem in the witch's hut"]])] };
  }
  if (cmd === "list_level_presets") {
    const p2 = previewGame.game === "Poe2";
    return p2 ? { game: "Poe2", maps_from: 65, current: null, vendor_ranges: [[1, 16], [16, 24], [24, 42], [42, 68]],
      armour_types: [["ar", "Armour"], ["ar_ev", "AR/EV"], ["ev", "Evasion"], ["ev_es", "EV/ES"], ["es", "Energy Shield"], ["ar_es", "AR/ES"]],
      weapons: ["Two Hand Maces", "One Hand Maces", "Two Hand Swords", "One Hand Swords", "Daggers", "Quarterstaves", "Spears", "Bows", "Crossbows", "Quivers", "Traps", "Wands", "Sceptres", "Staves", "Talismans", "Foci", "Tower Shields", "Crest Shields", "Targes", "Bucklers"],
      builds: [{ id: "custom", title: "Custom", keep: [], armour: [] }, { id: "warrior", title: "Warrior", keep: ["Two Hand Maces", "One Hand Maces", "Tower Shields"], armour: ["ar", "ar_ev", "ar_es"] },
        { id: "ranger", title: "Ranger", keep: ["Bows", "Quivers"], armour: ["ev", "ar_ev", "ev_es"] }, { id: "huntress", title: "Huntress", keep: ["Spears", "Bucklers"], armour: ["ev", "ar_ev", "ev_es"] },
        { id: "mercenary", title: "Mercenary", keep: ["Crossbows"], armour: ["ar_ev", "ev", "ar"] }, { id: "monk", title: "Monk", keep: ["Quarterstaves"], armour: ["ev", "ev_es"] },
        { id: "witch", title: "Witch", keep: ["Wands", "Sceptres", "Staves", "Foci"], armour: ["es", "ar_es", "ev_es"] }, { id: "sorceress", title: "Sorceress", keep: ["Staves", "Wands", "Foci"], armour: ["es", "ev_es"] },
        { id: "druid", title: "Druid", keep: ["Talismans", "Staves"], armour: ["ar_es", "es", "ar"] },
        { id: "duelist", title: "Duelist", keep: ["One Hand Swords", "Two Hand Swords", "Targes"], armour: ["ar_ev", "ar", "ev"] },
        { id: "shadow", title: "Shadow", keep: ["Daggers", "Traps"], armour: ["ev", "ev_es", "es"] }] }
    : { game: "Poe1", maps_from: 68, current: null, vendor_ranges: [[1, 16], [16, 24], [24, 42], [42, 68]],
      armour_types: [["ar", "Armour"], ["ar_ev", "AR/EV"], ["ev", "Evasion"], ["ev_es", "EV/ES"], ["es", "Energy Shield"], ["ar_es", "AR/ES"]],
      weapons: ["Warstaves", "Two Hand Maces", "Two Hand Axes", "One Hand Maces", "One Hand Axes", "Two Hand Swords", "One Hand Swords", "Thrusting One Hand Swords", "Bows", "Quivers", "Claws", "Daggers", "Rune Daggers", "Wands", "Sceptres", "Staves", "Shields"],
      builds: [{ id: "custom", title: "Custom", keep: [], armour: [] }, { id: "claw", title: "Claw & Dagger", keep: ["Claws", "Daggers", "Rune Daggers"], armour: ["ev", "ev_es"] }] };
  }
  if (cmd === "apply_level_preset") return [];
  if (cmd === "list_base_picks") return { game: location.search.includes("game=poe2") ? "Poe2" : "Poe1", bases: poe2Bases, current: null };
  if (cmd === "apply_base_picks") return [];
  // Rares for gold (17 Dec): ?gold=on starts it switched on.
  if (cmd === "gold_rares_state") return { poe2: location.search.includes("game=poe2"), settings: goldSettings, bands: goldTable.bands, bases: goldTable.bases,
    default_look: { font_size: 36, text: [232, 182, 84, 255], border: [232, 182, 84, 255], background: [38, 26, 8, 235], beam: null, minimap: { size: 2, colour: "Yellow", shape: "Circle" }, sound: { kind: "Default" }, label_hidden: false } };
  if (cmd === "set_gold_rares") { goldSettings = (args as { settings: typeof goldSettings }).settings; return []; }
  if (cmd === "game_note_text") return "Rares for gold: ON · filter reloaded";
  if (cmd === "rescued_show_too") return "Red-Maps";
  if (cmd === "rescued_hides") return location.search.includes("rescue") ? [
    { profile: "red-maps", filter: "Red-Maps", label: "Hide: Omen of Return", item: "Omen of Return", why: "NeverSink moved it up to tier 2 in his latest update", at: 0,
      details: ["You had hidden it by name in “Red-Maps”: the edit “Hide: Omen of Return” in My edits.", "NeverSink's update (version 8.22.0): before, it was in currency → trial → omen, tier t5 (hidden); now it's in currency → trial → omen, tier t2 (shows).", "When NeverSink moves something up, it's because it's worth more now, so the editor switched your edit off (it's kept in My edits, not deleted).", "poe.ninja price now: about 38c each.", "He moved these up into the same tier too: Omen of Refreshment."],
      type_path: ["currency", "trial", "omen"], tier: "t2",
      nearby: [{ name: "Omen of Amelioration", chaos: 60, moved_up: false, hidden_by_you: true }, { name: "Omen of Refreshment", chaos: 41, moved_up: true, hidden_by_you: false }, { name: "Omen of Fortune", chaos: 25, moved_up: false, hidden_by_you: false }] },
    { profile: "blasting", filter: "Blasting", label: "Hide: Jeweller's Orb", item: "Jeweller's Orb", why: "it's worth about 25c now (your limit is 20c)", at: 0 },
  ] : [];
  // Price check page: saved searches (Live on/off and delete work in the preview).
  if (cmd === "saved_list") return savedSearches;
  // Wishlist live searches.
  if (cmd === "wish_live_get") return wishLives;
  if (cmd === "wish_live_set") { const a = args as { key: string; name: string; n: number; cur: string; query: unknown }; wishLives = [...wishLives.filter((l) => l.key !== a.key), { ...a, how: wishLives.length < 3 ? "instant" : "turns" }]; return wishLives; }
  if (cmd === "wish_live_off") { const a = args as { keys: string[] }; wishLives = wishLives.filter((l) => !a.keys.includes(l.key)); return wishLives; }
  if (cmd === "saved_live") { const a = args as { id: number; on: boolean }; savedSearches = savedSearches.map((s) => s.id === a.id ? { ...s, live: a.on } : s); return savedSearches; }
  if (cmd === "saved_delete") { const a = args as { id: number }; savedSearches = savedSearches.filter((s) => s.id !== a.id); return savedSearches; }
  { const p = playMock(cmd, args); if (p !== undefined) return p; }
  if (cmd === "exchange_items") return { names: ["Divine Orb", "Chaos Orb", "Exalted Orb", "Orb of Annulment", "Omen of Light", "Orb of Chance"], newest: Date.now() / 1000 - 5400, hours: 3 };
  if (cmd === "exchange_convert") {
    const st = (from: string, to: string, rate: number) => ({ from, to, rate, traded_from: 1000, traded_to: 1000 * rate });
    return { hubs: ["Divine Orb", "Chaos Orb", "Exalted Orb"], newest: Date.now() / 1000 - 5400, hours: 3,
      direct: { steps: [st("Chaos Orb", "Divine Orb", 0.03188)], out: 3.19 },
      routes: [{ steps: [st("Chaos Orb", "Exalted Orb", 7.063), st("Exalted Orb", "Divine Orb", 0.004776)], out: 3.37 }, { steps: [st("Chaos Orb", "Divine Orb", 0.03188)], out: 3.19 }] };
  }
  // Agents, Flip and Not selling (23 Dec).
  // ?voice=listening | thinking | ask | done | note (with ?play=voice).
  if (cmd === "voice_view") return voiceMock(new URLSearchParams(location.search).get("voice") ?? "done");
  if (cmd.startsWith("voice_")) return null;
  if (cmd === "health_view") { const t = Math.floor(Date.now() / 1000), d = Math.floor(t / 86400), days = (n: number, was: number, now: number) => [2, 1, 0].map((b) => ({ day: d - b, n, ms: n * (b ? was : now), max: (b ? was : now) * 2, bad: 0 })); return { since: t - 200000,
    problems: [{ id: "ritual-flicker", title: "Ritual prices flickered", count: 3, first: t - 9000, last: t - 700, seen: [[t - 700, "Greentusk"], [t - 8000, "Omen of Resurgence"]], picture: "C:/x/read-1.bmp", fixed: null, back: true }, { id: "trade-pause", title: "The trade site made Lodestone wait", count: 1, first: t - 5000, last: t - 5000, seen: [[t - 5000, "10 min for reading listings, at 12:40"]], picture: null, fixed: null, back: false },
      { id: "shop-short", title: "Not all your listings were read", count: 12, first: t - 90000, last: t - 60000, seen: [[t - 60000, "50 of 148"]], picture: null, fixed: t - 40000, back: false }],
    times: { poe2_listed_read: days(3, 21000, 62000), trade_search: days(20, 900, 950), get_settings: days(60, 12, 14), flip_view: days(4, 300, 320), shop_view: [{ day: d, n: 2, ms: 80, max: 60, bad: 0 }] },
    used: [{ day: d, game: true, n: 90, cpu: 0.8, cpu_max: 3.1, mb: 2600, mb_max: 3100 }, { day: d, game: false, n: 40, cpu: 0.3, cpu_max: 6, mb: 2300, mb_max: 2900 }] }; }
  if (cmd === "agents_view") return { paused: ["unsold"], with_game: false, playing: false, nightly: true, now: "flip", runs: { sales: { at: Date.now() / 1000 - 600, ms: 700, said: "2 new sales", bad: [], times: 9 }, worth: { at: Date.now() / 1000 - 590, ms: 21000, said: "2 priced, 5 to go", bad: [], times: 9 },
    nightly: { at: Date.now() / 1000 - 30000, ms: 61000, said: "2 things need a look", bad: ["Pages: tiers-poe2-1000 sticks out sideways by 12 px", "Sold too cheap: Goldrim sold for 5 exalted, others with rolls like yours asked from 15"], times: 3 } } };
  if (cmd === "agent_may") return false;
  if (cmd === "flip_view") { const d = Date.now() / 1000 - 86400 * 3.4, v = { by: "ShaydPoE", title: "This NEW Unique Jewel is INSANE - Thorns Ritualist", video: "x", why: "video", was: 0, left: 0, at: d, unique: true, start: 1 };
    return { divine: 28, league: "L", rows: [{ ...v, name: "Greymake", base: "Steel Plate", why: "fewer", was: 240, left: 90, at: Date.now() / 1000 - 7200, after: [null, null, null], each: 40, listings: 90, points: [0, 2, 1, 0, 3, 2, 4], since: 3, mine: true },
      { ...v, name: "Pale Sovereign's Demand", base: "Heavy Belt", after: [24, 30, 45], each: 530, listings: 10000, points: [0, -3.4, 6.4, 32.3, 38.6, 54.5, 72.7], since: 62, mine: false },
      { ...v, name: "Cradle of Blood", base: "Life Flask", after: [-27, -25, -63], each: 56, listings: 2537, points: [0, 16.7, -8.2, -34.7, -32.8, -65.9, -66.6], since: -64, mine: false }] }; }
  // 25 Dec 2026's real answer.
  if (cmd === "planner_save") { (window as unknown as Record<string, unknown>).__planner = args; return (args as { files: unknown[] }).files.length; }
  if (cmd === "swap_view") return { newest: Date.now() / 1000 - 5400, gold: [["Exalted Orb", 120], ["Chaos Orb", 160], ["Divine Orb", 800]], flips: new URLSearchParams(location.search).get("flips") === "none" ? [] : [
    { from: "Exalted Orb", via: "Fracturing Orb", to: "Chaos Orb", pay: 795, take: 63.2, least: 10.9, usual: 19.4, traded: 99 },
    { from: "Chaos Orb", via: "Orb of Annulment", to: "Divine Orb", pay: 8.1, take: 0.3703, least: 10.2, usual: 14.8, traded: 2789 }], rows: [
    { have: "Chaos Orb", to: "Divine Orb", rate: 0.04143, day: -2.184, also: [{ to: "Exalted Orb", rate: 13.68, day: 4.266 }], week: [0.04971, 0.05261, 0.0443, 0.04098, 0.0364, 0.03889, 0.04236, 0.04143], call: "wait", right: 0, of: 0, shaky: false },
    { have: "Exalted Orb", to: "Divine Orb", rate: 0.003214, day: -6.187, also: [{ to: "Chaos Orb", rate: 0.0731, day: -4.092 }], week: [0.003845, 0.003722, 0.00332, 0.003385, 0.003328, 0.00335, 0.003426, 0.003214], call: "swap", right: 7, of: 9, shaky: false },
    { have: "Divine Orb", to: "Chaos Orb", rate: 24.14, day: 2.233, also: [{ to: "Exalted Orb", rate: 311.1, day: 6.595 }], week: [20.12, 19.01, 22.57, 24.4, 27.47, 25.71, 23.61, 24.14], call: "wait", right: 0, of: 0, shaky: false },
    { have: "Orb of Annulment", to: "Divine Orb", rate: 0.3803, day: -12.3, also: [{ to: "Chaos Orb", rate: 8.908, day: -10.34 }, { to: "Exalted Orb", rate: 105.2, day: -6.52 }], week: [0.225, 0.2683, 0.2823, 0.3468, 0.3647, 0.4187, 0.4269, 0.3744], call: "swap", right: 2, of: 3, shaky: true },
    { have: "Perfect Exalted Orb", to: "Divine Orb", rate: 2.126, day: -19.57, also: [{ to: "Chaos Orb", rate: 49.82, day: -17.78 }, { to: "Exalted Orb", rate: 596.6, day: -14.27 }], week: [1.709, 1.712, 1.849, 2.338, 2.593, 2.704, 2.607, 2.096], call: "swap", right: 2, of: 3, shaky: true },
    { have: "Perfect Chaos Orb", to: "Divine Orb", rate: 2.295, day: -14.5, also: [{ to: "Chaos Orb", rate: 53.64, day: -12.59 }, { to: "Exalted Orb", rate: 615.3, day: -8.864 }], week: [1.557, 1.606, 1.849, 2.336, 2.82, 2.662, 2.645, 2.261], call: "swap", right: 3, of: 3, shaky: true },
    { have: "Greater Exalted Orb", to: "Divine Orb", rate: 0.01972, day: -26.61, also: [{ to: "Chaos Orb", rate: 0.4141, day: -24.98 }, { to: "Exalted Orb", rate: 6.565, day: -21.78 }], week: [0.05677, 0.04718, 0.03523, 0.02651, 0.02386, 0.02561, 0.02571, 0.01887], call: "swap", right: 7, of: 9, shaky: false },
    { have: "Greater Chaos Orb", to: "Divine Orb", rate: 0.1258, day: -3.387, also: [{ to: "Chaos Orb", rate: 2.902, day: -1.229 }, { to: "Exalted Orb", rate: 32.96, day: 2.985 }], week: [0.143, 0.1499, 0.1283, 0.1188, 0.1061, 0.1138, 0.1256, 0.1213], call: "swap", right: 4, of: 6, shaky: false },
    { have: "Perfect Jeweller's Orb", to: "Divine Orb", rate: 0.4663, day: -15.16, also: [{ to: "Chaos Orb", rate: 10.72, day: -13.26 }, { to: "Exalted Orb", rate: 131.3, day: -9.564 }], week: [0.8412, 0.8251, 0.6897, 0.5673, 0.4783, 0.4706, 0.5303, 0.4499], call: "swap", right: 7, of: 9, shaky: false },
    { have: "Fracturing Orb", to: "Divine Orb", rate: 2.754, day: 0.5124, also: [{ to: "Chaos Orb", rate: 64.57, day: 2.757 }, { to: "Exalted Orb", rate: 737.5, day: 7.141 }], week: [2.156, 1.822, 1.814, 1.848, 2.676, 2.654, 2.693, 2.707], call: "wait", right: 0, of: 0, shaky: false },
    { have: "Vaal Orb", to: "Divine Orb", rate: 0.01591, day: -12.14, also: [{ to: "Chaos Orb", rate: 0.3766, day: -10.17 }, { to: "Exalted Orb", rate: 5.642, day: -6.341 }], week: [0.01437, 0.01989, 0.01719, 0.01566, 0.01359, 0.01491, 0.01822, 0.01601], call: "swap", right: 2, of: 4, shaky: true },
    { have: "Orb of Chance", to: "Divine Orb", rate: 0.05007, day: -7.747, also: [{ to: "Chaos Orb", rate: 1.133, day: -5.686 }, { to: "Exalted Orb", rate: 14.39, day: -1.663 }], week: [0.04585, 0.04781, 0.03763, 0.06993, 0.05712, 0.05388, 0.0525, 0.04843], call: "swap", right: 5, of: 7, shaky: false },] };
  if (cmd === "price_movers") {
    const r = (name: string, cat: string, each: number, change: number) => ({ name, cat, each, change,
      points: [0, change * 0.2, change * 0.35, change * 0.5, change * 0.8, change] });
    return { against: "Chaos Orbs", divine: 260, rows: [r("Offering to the Goddess", "Fragment", 14, 225.7), r("Allflame Ember of the Gilded", "AllflameEmber", 9, 171.4),
      r("Tattoo of the Ramako Shaman", "Tattoo", 5, 129.8), r("Writhing Invitation", "Invitation", 40, 114.3), r("Orb of Annulment", "Currency", 18, 22.5),
      r("Divine Orb", "Currency", 260, 4.1), r("Essence of Greed", "Essence", 3, -8.2), r("Blight Thread", "Currency", 2.6, -20),
      r("Tattoo of the Arohongui Scout", "Tattoo", 3, -51.9), r("Tempering Orb", "Currency", 6, -55.1), r("The Maven's Writ", "Fragment", 110, -64.6),
      r("Chaotic Disposition", "DivinationCard", 4, -74.6)] };
  }
  if (cmd === "price_kinds") {
    const all = [["Divine Orb", 260, "Currency"], ["Exalted Orb", 0.13, "Currency"], ["Chaos Orb", 1, "Currency"], ["Omen of Light", 900, "Ritual"],
      ["Omen of Whittling", 45, "Ritual"], ["Greater Essence of the Body", 3, "Essences"], ["Breach Splinter", 0.2, "Breach"], ["Blight Thread", 2.6, "Fragment"],
      ["Legion Thread", 3.6, "Fragment"], ["Enlighten Support", 160, "SkillGem"], ["Simulacrum Splinter", 1.5, "Delirium"], ["Soul Core of Tacati", 4, "SoulCores"]];
    const names = (args as { names: string[] | null }).names;
    return all.filter(([n]) => !names || names.includes(n as string)).map(([name, each, cat]) => ({ name, each, cat }));
  }
  if (cmd === "price_names") return Object.fromEntries((args as { names: string[] }).names.map((n, i) => [n, n === "Divine Orb" ? 260 : [1, 1, 1, 1, 2, 2, 3, 4, 6, 9, 14, 30, 90, 600][i % 14]]));
  if (cmd === "atlas_list") return atlas;
  if (cmd === "atlas_use") { const a = args as { id: number; variant: number }; atlas = { ...atlas, active: a.id, variant: a.variant }; return atlas; }
  if (cmd === "atlas_rename") { const a = args as { id: number; name: string }; atlas = { ...atlas, list: atlas.list.map((s) => s.id === a.id ? { ...s, name: a.name } : s) }; return atlas; }
  if (cmd === "atlas_own_notes") { const a = args as { id: number; text: string }; atlas = { ...atlas, list: atlas.list.map((s) => s.id === a.id ? { ...s, own_notes: a.text } : s) }; return atlas; }
  if (cmd === "atlas_delete") { const a = args as { id: number }; atlas = { ...atlas, list: atlas.list.filter((s) => s.id !== a.id) }; return atlas; }
  if (cmd === "atlas_import") throw "The preview can't reach maxroll: try it in the app";
  if (cmd === "atlas_save_tree") {
    const a = args as { id: number; variant: number; nodes: number[]; choices: [number, number][]; asNew: string };
    const pts = a.nodes.filter((n) => n !== 29045);
    const edit = (s: (typeof atlas.list)[number]) => ({ ...s, variants: s.variants.map((x, i) => i === a.variant ? { ...x, nodes: [29045, ...pts], steps: atlasSteps(pts), choices: a.choices } : x) }) as typeof s;
    const src = atlas.list.find((s) => s.id === a.id)!;
    atlas = a.asNew ? { ...atlas, list: [...atlas.list, { ...edit(src), id: 77, name: a.asNew }] }
      : { ...atlas, active: a.id, list: atlas.list.map((s) => s.id === a.id ? edit(s) : s) };
    return atlas;
  }
  if (cmd === "atlas_optimise" || cmd === "atlas_save_plan") {
    // A real plan when there is one (ATLAS_OPT_OUT=… atlas_opt::show, copied to public/_plan_profit.json), else a stand-in: maxroll's sample tree, shorter for fewer points, minus blocked nodes.
    const ask = (args as { ask: { mechanics: string[]; priority: string; lock: number[]; block: number[] } }).ask;
    const n = ask.priority === "fewest" ? 60 : ask.priority === "balanced" ? 90 : mxVariant.history.length;
    const pts = [...new Set([...ask.lock, ...mxVariant.history.slice(0, n)])].filter((x: number) => !ask.block.includes(x));
    const nodes = atlasData.nodes as unknown as Record<string, [number, number, number, string]>;
    const notable = pts.filter((x: number) => nodes[x]?.[2] === 1);
    const work = (x: number, i: number) => ({ node: x, name: nodes[x][3], value: 4 - i * 0.1, why: `${ask.mechanics[0]} node · taken by ${5 - (i % 4)} of 7 trees`, sure: i < 3 ? "both" : "maths", kept: i === 4 ? 0.5 : 1 });
    const plan = { nodes: [29045, ...pts], steps: atlasSteps(pts), choices: [], points: pts.length, budget: 150,
      top: notable.slice(0, 10).map(work), weak: notable.slice(10, 12).map((x: number, i: number) => ({ ...work(x, i), why: "on the way to better nodes" })), trees_used: 7,
      notes: ["Eater of Worlds side only: a map has one Eldritch influence"] };
    if (cmd === "atlas_optimise") return fetch(`/_plan_${ask.priority}.json`).then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : plan)).catch(() => plan);
    atlas = { ...atlas, active: 99, list: [...atlas.list, { ...atlas.list[0], id: 99, name: `${ask.mechanics.join(" + ")} (optimiser)`, site: "optimiser", link: "", ...({ ask } as object) }] };
    return atlas;
  }
  if (cmd === "pob_get") return pob();
  if (cmd === "pob_power") return new Promise((r) => setTimeout(() => r(powerSample), 1500));
  if (cmd === "upgrade_plans") return { character: "NerfDis", stage: "End of Early Maps", plans: [
    { slot: "Weapon 1", current: "Doom Song", wants: [], now: 141.2, not_counted: [], dps: { pdps: 141.2, edps: 17.6, total: 158.8, aps: 1.76, kind: "pdps", category: "weapon.wand" } },
    { slot: "Helmet", current: "Doom Crown", now: 80, not_counted: [], wants: [{ stat: "Life", id: "pseudo.pseudo_total_life", weight: 1, why: "Life keeps you alive", on: true }] }] };
  if (cmd === "upgrade_search") return { total: 312, url: "https://www.pathofexile.com/trade", logged_in: true, items: [
    { name: "Tornado Wand", base: "Imbued Wand", price: "1 alch", score: 169, better_by: 28, lines: ["Adds 12 to 22 Physical Damage", "25% increased Attack Speed"], icon: "", pob: { CombinedDPS: 412, Life: 0, Mana: -12, Dex: 18 } },
    { name: "Coiled Wand", base: "Imbued Wand", price: "2 alch", score: 148, better_by: 7, lines: ["Adds 8 to 16 Physical Damage"], icon: "" }] };
  if (cmd === "pob_list") return location.search.includes("build=none") ? [] : pobList;
  if (cmd === "pob_code") return "eNrtWVtv2zYU_isEnrfGdp30oUCBtmuHAt0WtFv3UBQGJdE2V4kSSMqOV-S_7xxeJMqWnMs2YA97cciPh-d-I-PvEyeZspJXkz-NQT64kL4" + "x".repeat(400);
  if (cmd === "pob_switch") { const id = (args as { id: string }).id; pobList = pobList.map((b) => ({ ...b, active: b.id === id })); return null; }
  if (cmd === "pob_rename") { const a = args as { id: string; name: string }; pobList = pobList.map((b) => b.id === a.id ? { ...b, name: a.name } : b); return null; }
  if (cmd === "pob_remove") { const id = (args as { id: string }).id; pobList = pobList.filter((b) => b.id !== id); return null; }
  if (cmd === "build_tree_opt") return [true, "P"];
  if (cmd === "sound_sets") return [{ name: "Diablo 2 sounds", files: ["OnlineFilters/charm.wav", "OnlineFilters/identify.wav", "OnlineFilters/rare.wav"] }];
  if (cmd === "list_sounds") return ["Take it boy.mp3", "OnlineFilters/amulet.wav", "OnlineFilters/charm.wav", "OnlineFilters/identify.wav", "OnlineFilters/rare.wav", "OnlineFilters/levelup.wav"];
  // Crafting page: public/_craft_pool.json / _craft_ways.json when present (cargo run --example craftof with CRAFT_JSON=public).
  // PoE 2 Crafting: public/_craft2_*.json (CRAFT2_JSON=public cargo test -p filter-core --lib craft2::show -- --ignored).
  if (cmd === "craft2_bases") return ["Hexer's Robe", "Expert Hexer's Robe", "Expert Leather Vest"];
  if (cmd === "craft2_ways" && (args as { key?: string } | undefined)?.key !== "ColdResistance") return [];
  if (cmd === "craft2_pool") return fetch("/_craft2_pool.json").then((r) => r.ok ? r.json() : null).catch(() => null);
  if (cmd === "craft2_ways") return fetch("/_craft2_ways.json").then((r) => r.ok ? r.json() : []).catch(() => []);
  if (cmd === "craft2_start") return { base: "Hexer's Robe", ilvl: 82, have: ["prefix|+184 to maximum Life", "suffix|+38% to Fire Resistance", "suffix|+29 to Intelligence"], name: "Doom Wrap", rarity: "Rare", corrupted: false };
  if (cmd === "craft_bases") return ["Eternal Burgonet", "Hubris Circlet", "Vaal Regalia", "Unset Ring", "Paladin Boots"];
  if (cmd === "craft_pool") return fetch("/_craft_pool.json").then((r) => r.ok ? r.json() : null).catch(() => null);
  if (cmd === "craft_ways") return fetch("/_craft_ways.json").then((r) => r.ok ? r.json() : []).catch(() => []);
  if (cmd === "craft_start") return fetch("/_craft_start.json").then((r) => r.ok ? r.json() : null).catch(() => null);
  if (cmd === "craft_plan") return fetch("/_craft_ways.json").then((r) => r.ok ? r.json() : []).catch(() => []);
  // public/_craft_routes.json: cargo run --example routesof with CRAFT_JSON=public.
  if (cmd === "craft_routes") return fetch("/_craft_routes.json").then((r) => r.ok ? r.json() : null).catch(() => null);
  if (cmd === "craft_now") return { name: "Kraken Shell", mods: [["+112 to maximum Life", "ok"], ["+44% to Fire Resistance", "ok"], ["+28 to Strength", "junk"]],
    missing: ["+#% to Cold Resistance", "+#% to Lightning Resistance"], left: 1650, unlucky: 4300, done: false, note: "",
    warnings: ["It already has a bench mod: only one is allowed unless you add \"Can have up to 3 Crafted Modifiers\" (2 Divine). Remove it at the bench before crafting another."],
    options: [{ title: "Lock your prefixes, then Orb of Annulment", why: "The bench lock keeps your prefixes safe. It sits in a suffix slot, so the Annul picks from 3: 1 junk, 1 you want (it can take those too).",
      icon: "Orb of Annulment", chance: 1 / 3, cost_each: 75, average: 450, risk: 2, check: "The 1–2 mod bench locks are new in 3.30: check the lock shows on the item before you annul." },
      { title: "Exalted Orb for +#% to Cold Resistance", why: "", icon: "Exalted Orb", chance: 0.09, cost_each: 1, average: 11, risk: 1, check: null },
      { title: "Bench craft: +#% to Lightning Resistance", why: "", icon: "Orb of Alteration", chance: 1, cost_each: 4, average: 4, risk: 0, check: null }] };
  if (cmd === "craft_buy_plan") return new Promise((ok) => setTimeout(() => ok({ summary: [2400, 3100], total: 6, url: "https://www.pathofexile.com/trade", divine: 221, listings: [] }), 600));
  if (cmd === "craft_buy") return new Promise((ok) => setTimeout(() => ok({ summary: [380, 520], total: 37, url: "https://www.pathofexile.com/trade", divine: 221, listings: [] }), 600));
  // Tiers sections: public/_tiers.json when present (tierdump --json from a real filter), else none.
  if (cmd === "get_tiers") return tiersCache ? JSON.parse(JSON.stringify(tiersCache))
    : fetch("/_tiers.json").then((r) => r.ok ? r.json() : []).catch(() => []).then((s) => (tiersCache = s, JSON.parse(JSON.stringify(s))));
  // Step condition chips: change the cached copy (words are rough here; the real app words them in Rust).
  if (cmd === "set_tier_conds") {
    const a = args as { typePath: string[]; tier: string; set: Record<string, string>; undo: string[] };
    type C = { key: string; value: string; words: string; kind: string };
    const sec = (tiersCache as { type_path: string[]; tiers: { tier: string; conds: C[]; changed?: string[] }[] }[] | null)
      ?.find((s) => s.type_path.join(">") === a.typePath.join(">"));
    const t = sec?.tiers.find((x) => x.tier === a.tier);
    if (t) {
      t.changed = [...new Set([...(t.changed ?? []).filter((k) => !a.undo.includes(k)), ...Object.keys(a.set)])];
      for (const [k, v] of Object.entries(a.set)) {
        t.conds = t.conds.filter((c) => c.key !== k);
        if (v) t.conds.push({ key: k, value: v, words: `${k} ${v}`.replace(">= ", "").replace("True", "yes"), kind: k === "Rarity" ? "rarity" : ["True", "False"].includes(v) ? "yesno" : "number" });
      }
    }
    return [];
  }
  // Batch mode: three items collected in game.
  if (cmd === "batch_list") return batchItems;
  if (cmd === "batch_forget") { const k = (args as { keys: string[] | null }).keys; batchItems = k ? batchItems.filter((i) => !k.includes(`${i.rarity}|${i.base_type}|${i.rarity === "Unique" ? i.name ?? "" : ""}`)) : []; return null; }
  if (cmd === "item_status") {
    const it = (args as { item: { base_type: string } }).item;
    // Like his Red-Maps: an F2 edit on every rare Tier 16 map wins over the Map tiers looks ("Your edit wins").
    if (it.base_type === "Map (Tier 16)") return { area_level: 83, stackable: false, status: { assumptions: [], by_stack: [], verdict: { visibility: "Show", reason: "",
      by_user_edit: true, uncertain: [], decided_by: "Style: Rare Map (Tier 16)",
      style: { font_size: 45, text: [145, 30, 220, 255], border: [145, 30, 220, 255], background: [255, 255, 255, 255] },
      source: { kind: "edit", label: "Style: Rare Map (Tier 16)", type_path: [], tier: null, section: null, tier_name: null } } } };
    // His Hexed Blade on "Red maps - d2 sounds" (26 Dec): a filter from before daggers.
    if (it.base_type === "Hexed Blade") return { area_level: 69, stackable: false, outdated: { missing: "Daggers", better: ["Red maps - Uber - D2", "Early Maps"], id: "d2", old_file: location.search.includes("oldfile") ? { version: "0.52", newest: "1.0", level: 2 } : null },
      status: { assumptions: [], by_stack: [], verdict: { visibility: "Show", reason: "", by_user_edit: false, uncertain: [], decided_by: "",
      style: { font_size: 45, text: [0, 255, 255, 255], border: [0, 255, 255, 255], background: [255, 0, 255, 255], sound: "Game sound 3" },
      source: { kind: "neversink", label: "", type_path: ["anyremaining"], tier: "restex", section: "Everything else", tier_name: "New items, not tiered yet" } } } };
    const hidden = it.base_type === "Iron Ring";
    // Like his Omen of Return (24 Nov): hidden by an edit for just this one item.
    if (hidden) return { area_level: 83, stackable: false, status: { assumptions: [], by_stack: [], verdict: { visibility: "Hide", reason: "", by_user_edit: true, uncertain: [],
      decided_by: "Hide: Iron Ring", style: { font_size: 40, text: [255, 255, 255, 255], border: null, background: [0, 0, 0, 200] },
      source: { kind: "edit", label: "Hide: Iron Ring", type_path: [], tier: null, section: null, tier_name: null, only_base: "Iron Ring" } } } };
    return { area_level: 83, stackable: false, status: { assumptions: [], by_stack: [], verdict: { visibility: hidden ? "Hide" : "Show", reason: "", by_user_edit: false, uncertain: [], decided_by: "",
      style: { font_size: 40, text: [255, 255, 255, 255], border: null, background: [0, 0, 0, 200] },
      source: { kind: "neversink", label: "", type_path: ["currency"], tier: "t4chaos", section: "Currency", tier_name: "Tier 4 · about a Chaos Orb", conds: ["stackable currency"] } } } };
  }
  // "Jewels with my mods" on the Jewels page (24 Nov): one saved edit holding the mod names.
  // Tiers → Threads (24 Nov): poe.ninja's Thread prices, cheapest first.
  if (cmd === "get_threads") return { unit: "chaos", limit: null, stack: null,
    shows: { "Incursion Thread": { from: 2, kind: "edit", label: "Hide: Incursion Thread (stacks under 2)", rule: 0, parent: null }, "Breach Thread": { from: 1, kind: "", label: "", rule: null, parent: null } }, items: [["Expedition Thread", 0.28], ["Betrayal Thread", 0.3], ["Incursion Thread", 0.31],
    ["Blight Thread", 0.39], ["Ritual Thread", 0.41], ["Breach Thread", 0.46], ["Ultimatum Thread", 1.62], ["Bestiary Thread", 2.62], ["Legion Thread", 5.28], ["Abyss Thread", 5.53]] };
  if (cmd === "jewel_mods") return [
    { name: "Shimmering", text: "(6-8)% increased maximum Energy Shield", prefix: true, tags: [] },
    { name: "Vivid", text: "(5-7)% increased maximum Life", prefix: true, tags: [] },
    { name: "of Haste", text: "(3-5)% increased Attack Speed", prefix: false, tags: [] },
    { name: "of Berserking", text: "(2-4)% increased Attack and Cast Speed", prefix: false, tags: [] }];
  if (cmd === "get_rule" && String((args as { label?: string }).label ?? "").includes("Jewels with my mods")) {
    const label = String((args as { label: string }).label);
    if (!jmRule || !label.startsWith(jmRule.kind)) throw "not there";
    return ["preview", 1, { label, show: true, item_class: "Jewels", base_type: "", mods: jmRule.mods, mods_min: jmRule.min,
      style: { text: [255, 255, 255, 255], border: [175, 96, 255, 255], background: [60, 20, 90, 255], font_size: 40, muted: false } }];
  }
  if (cmd === "delete_rule" && (args as { index: number }).index === 1) { jmRule = null; return null; }
  if ((cmd === "apply_quick_action" || cmd === "apply_custom_style") && ((args as { opts?: { mods?: string[] } }).opts?.mods?.length ?? 0) > 0) {
    const o = (args as { opts: { mods: string[]; mods_min: number } }).opts;
    jmRule = { kind: cmd === "apply_custom_style" ? "Style:" : "Highlight:", mods: o.mods, min: o.mods_min };
    return { label: "ok", warnings: [] };
  }
  // The "Corrupted rare jewels" switch on the Jewels page: one saved edit, highlighted or restyled.
  if (cmd === "get_rule" && String((args as { label?: string }).label ?? "").includes("Corrupted Rare every Jewels")) {
    const label = String((args as { label: string }).label);
    if (!cjRule || !label.startsWith(cjRule.kind)) throw "That edit lives in another profile";
    return ["preview", 0, { label, show: true, item_class: "Jewels", base_type: "", style: cjRule.style }];
  }
  if (cmd === "delete_rule") { cjRule = null; return null; }
  if (cmd === "apply_quick_action" || cmd === "apply_custom_style") {
    const a = args as { action?: string; style?: { text: number[]; border: number[] | null; background: number[]; font_size: number } };
    if (a.action === "hide") cjRule = null;
    else cjRule = a.style
      ? { kind: "Style:", style: { text: a.style.text, border: a.style.border, background: a.style.background, font_size: a.style.font_size, muted: false } }
      : { kind: "Highlight:", style: { text: [255, 255, 255, 255], border: [175, 96, 255, 255], background: [60, 20, 90, 255], font_size: 40, muted: false } };
    return { label: "ok", warnings: [] };
  }
  if (cmd === "next_view") return nextView();
  if (cmd === "next_sheet") { nextSheet = (args as { values: number[] }).values; setTimeout(() => window.dispatchEvent(new Event("next-reload"))); return null; }
  if (cmd === "get_map_tiers") return mapTiers();
  // Themes page: three built-in themes, six value levels each (Chase → Junk).
  if (cmd === "list_themes") {
    const lv = (h: number[]) => [0.42, 0.3, 0.2, 0.11, 0.05, 0].map((t, i) => ({
      text: h.map((c) => Math.min(255, Math.round(c * (1 - i * 0.12)))).concat(255), border: i < 3 ? h.concat(255) : null,
      background: h.map((c) => Math.floor(c * t)).concat([255, 245, 230, 210, 180, 140][i]) }));
    return { builtin: [{ name: "Classic PoE", levels: lv([255, 150, 60]) }, { name: "Ember", levels: lv([255, 150, 60]) }, { name: "Dracula", levels: lv([120, 200, 255]) }, { name: "NeverSink: Abyss", levels: lv([120, 230, 130]), neversink_style: "poe1_abyss", game: "poe1" }], custom: [] };
  }
  // Its cards: real drops per theme (dev: dump his with THEME_CARDS_OUT=.claude/theme-cards.json, see preview.rs).
  if (cmd === "theme_cards") return fetch("/.claude/theme-cards.json").then((r) => r.json());
  if (cmd === "deaths_get" || cmd === "deaths_avoid") {
    const r = (name: string, runs: number, bad_runs: number, deaths: number, stands_out = false) => ({ name, runs, bad_runs, deaths, other_runs: 50 - runs, other_bad: 8 - bad_runs, stands_out });
    return { recent: [{ time: now - 4000, map: "City Square", area: "MapWorldsCitySquare", level: 83, char_level: 94, secs: 312, mods: ["Players are Cursed with Enfeeble", "38% increased Monster Attack Speed"] }, { time: now - 90000, map: "Strand", area: "MapWorldsStrand", level: 83, char_level: 93, secs: 95, mods: [] }],
      patterns: { runs: 50, deaths: 14, bad_runs: 8, with_mods: 22, maps: [r("Colonnade", 6, 4, 7, true), r("City Square", 20, 2, 3), r("Strand", 9, 2, 4)],
        mods: [r("Players are Cursed with Enfeeble", 7, 4, 6, true), r("38% increased Monster Attack Speed", 9, 3, 4), r("Monsters fire 2 additional Projectiles", 8, 1, 1)] }, avoid: ["can", "on", "can"] };
  }
  if (cmd === "tonight_get") { const m = (args as { minutes: number }).minutes; return [
    { kind: "sell", title: "Sell 10 things you haven't listed", reason: "Most valuable: 50 × Blight Thread, 18 × Legion Thread, The Nurse", worth: [262, 262], items: [["Blight Thread", ""], ["Legion Thread", ""], ["Bestiary Thread", ""], ["The Nurse", ""]], mechs: [], action: "highlight", button: "Highlight in stash", as_of: now - 9000 },
    { kind: "run", title: `Run ${Math.floor(m / 6)} Ritual + Harvest maps`, reason: "23 of your maps made about 89c each after costs. First buy 64 Ritual Threads", worth: [m * 18, m * 41], items: [], mechs: ["ritual", "harvest"], action: "tab:atlas", button: "Show the plan", as_of: null },
    { kind: "fix", title: "Skip maps with “Players are Cursed with Enfeeble”", reason: "You died in 4 of 7 maps with it, and in 2 of 15 without", worth: null, items: [], mechs: [], action: "avoid:x", button: "Put it on my can't-run list", as_of: null }]; }
  // "Farm this": a farm in use, its Threads and what it made.
  if (cmd === "farm_start") { farmOn = true; (window as unknown as { farmArgs: unknown }).farmArgs = args; }
  if (cmd === "farm_stop") { farmOn = false; return null; }
  if (cmd === "farm_filter") farmFilter = (args as { on: boolean }).on;
  if (["farm_now", "farm_start", "farm_costs", "farm_use_tree", "farm_filter"].includes(cmd)) return !farmOn ? null : {
    farm: { title: "Ritual + Harvest", keys: ["ritual", "harvest"], strategy: 3, strategy_name: "Farm: Ritual + Harvest", threads: [["Ritual Thread", 8], ["Harvest Thread", 4]], maps: ["Strand Map", "City Square Map"],
      rolls: "70%+ more Currency found in Area", drops: ["Omen of Amelioration"], started: now - 9000, plan: 20, map_cost: 4, other_cost: 2, thread_cost: null },
    threads: [{ name: "Ritual Thread", each_map: 8, need: 160, have: 96, buy: 64, each: 3.1, bulk: "ritual-thread" }, { name: "Harvest Thread", each_map: 4, need: 80, have: 80, buy: 0, each: 2.6, bulk: "harvest-thread" }],
    threads_now: 35.2, cost: 41.2, divine: 179, tree_in_use: true, tree_saved: true, scanned: now - 4000, in_filter: farmFilter,
    profit: { maps: 23, loot: 130, cost: 41.2, net: 88.8, hour: 1500, likely: [1075, 2500], hour_div: 8.4, likely_div: [6, 14], few: false } };
  if (cmd === "bases_get" || cmd === "bases_save") return { min: basesOn, influenced: false, total: 41, divine: 179, known: true,
    list: [["Focused Amulet", 83, 6534, 41], ["Simplex Amulet", 83, 1508, 38], ["Helical Ring", 84, 2692, 114], ["Gloam Ring", 83, 1616, 67], ["Dusk Ring", 83, 718, 76], ["Cord Belt", 86, 359, 54], ["Crystal Belt", 86, 100, 73]]
      .map(([base, ilvl, value, listings]) => ({ base, ilvl, value, listings, influence: "" })) };
  if (cmd === "dust_picks") return { total: 4, updated: "2026-11-28", list: [
    { base: "Fossilised Spirit Shield", names: ["Prism Guardian", "Rise of the Phoenix"], low: 525000, high: 900000, uniques: 2, tier: 0, ilvl: 66, neversink: false },
    { base: "Grand Mana Flask", names: ["Doedre's Elixir"], low: 266000, high: 266000, uniques: 1, tier: 0, ilvl: 68, neversink: false },
    { base: "Vaal Gauntlets", names: ["Atziri's Acuity", "Doryani's Fist"], low: 112000, high: 300000, uniques: 2, tier: 0, ilvl: 73, neversink: false },
    { base: "Jewelled Foil", names: ["Cospri's Malice"], low: 109000, high: 109000, uniques: 1, tier: 0, ilvl: 74, neversink: false }] };
  if (cmd === "base_worth") return { worth: { influence: "", ilvl: 86, value: 7665, listings: 86, if_level: false }, divine: 179, loud: null };
  // The farm finder (dev: FARM_OUT=.claude/farm.json, see core farm.rs).
  if (cmd === "farm_find") { const want = (args as { ask: { want: string[] } }).ask.want ?? [];
    return fetch(want.length ? `/.claude/farm-${want.join("+")}.json` : "/.claude/farm.json").then((r) => r.json()); }
  // Levelling gear page: a level 50 Elementalist and a few levelling uniques.
  if (cmd === "gear_setup") return { character: ["Witch", "Elementalist", 50], league: "Keepers", gems: { Body: ["Arc", "Spell Echo"] },
    stats: [{ id: "life", name: "Life" }, { id: "resistances", name: "Resistances" }, { id: "movement_speed", name: "Movement speed" }, { id: "spell_damage", name: "Spell damage" }] };
  if (cmd === "gear_picks") {
    const u = (name: string, base: string, cls: string, level: number, slot: string, mods: string[], matched: string[], price: number | null) =>
      ({ unique: { name, base, class: cls, level, mods, stats: matched }, slot, matched, wearable: level <= 50, trade: "https://www.pathofexile.com/trade", price });
    return [
      u("Goldrim", "Leather Cap", "Helmets", 1, "Helmet", ["+30 to Evasion Rating", "+40% to all Elemental Resistances"], ["resistances"], 1),
      u("Seven-League Step", "Rawhide Boots", "Boots", 1, "Boots", ["50% increased Movement Speed"], ["movement_speed"], 85),
      u("Tabula Rasa", "Simple Robe", "Body Armours", 1, "Body", ["Item has 6 White Sockets", "6 linked"], [], 12),
      u("Lochtonial Caress", "Iron Gauntlets", "Gloves", 10, "Gloves", ["10% increased Attack and Cast Speed", "+15 to maximum Life"], ["life"], 1),
      u("Wanderlust", "Wool Shoes", "Boots", 1, "Boots", ["20% increased Movement Speed", "Cannot be Frozen"], ["movement_speed"], 1),
    ];
  }
  if (cmd === "get_rule" && (args as {index?: number}).index != null) {
    const i = (args as {index:number}).index; return ["mid",i,rules[i]?.detail,null];
  }
  if (cmd === "get_history") return [{ index: 0, at: Math.floor(Date.now() / 1000) - 600, what: "Hid normal Two Hand Maces" }];
  if (cmd === "search_items") { const q = String((args as { q?: string })?.q ?? "").toLowerCase(); return [["Divine Orb", "Stackable Currency"], ["Divine Vessel", "Map Fragments"], ["Divine Life Flask", "Life Flasks"], ["Chaos Orb", "Stackable Currency"], ["Mageblood", "Belts"]].filter(([b]) => b.toLowerCase().includes(q)).map(([base_type, item_class]) => ({ base_type, item_class })); }
  // Presets page (Find view="presets"): a few league-mechanic presets.
  if (cmd === "list_farm_presets") return [
    { id: "breach", title: "Breach", hint: "Splinters, blessings and breach rings stand out", count: 14 },
    { id: "expedition", title: "Expedition", hint: "Artifacts and logbooks louder", count: 9 },
    { id: "delirium", title: "Delirium", hint: "Orbs and simulacrum splinters highlighted", count: 21 },
    { id: "harvest", title: "Harvest", hint: "Lifeforce stacks louder", count: 4 },
  ];
  if (cmd === "set_tiers") { const a = args as { tiers: string[]; show: boolean | null; clearStyle?: boolean; reset?: boolean }; for (const t of a.tiers) { if (a.clearStyle) extrasOff.add(t); else if (a.reset) extrasOff.delete(t); } for (const t of a.tiers) { if (a.show === false) mapHidden.add(t); else if (a.show) mapHidden.delete(t); } return []; }
  return null;
}, { shouldMockEvents: true });

try { if (!localStorage.getItem("tab")) localStorage.setItem("tab", "wealth"); } catch { /* fine */ }
if (!buildWin && !atlasWindow && !sheetWin) document.body.classList.add("main");
if (sheetWin) document.body.classList.add("overlay");
// For checking pages from the browser console: await __go("Themes") opens that sidebar page.
(window as unknown as { __go: (n: string) => Promise<boolean> }).__go = async (name: string) => {
  const el = Array.from(document.querySelectorAll<HTMLButtonElement>(".side button")).find((b) => b.textContent?.trim().startsWith(name));
  el?.click(); await new Promise((r) => setTimeout(r, 900)); window.scrollTo(0, 0); return !!el;
};
if (buildWin) document.body.classList.add("overlay");
if (atlasWindow) document.body.classList.add("overlay");
const PLAY_WINS: Record<string, () => React.ReactElement> = { level: LevelWindow, tracker: TrackerWindow, searches: SearchesWindow, sheet: SheetWindow, notes: NotesWindow, splits: SplitsWindow, challenges: ChallengesWindow, next: NextWindow, shoptab: ShopTabWindow, merc: MercWindow, choice: ChoiceWindow, pricesearch: PriceSearch, voice: VoiceWindow };
function PlayPreview() { const W = PLAY_WINS[playWin ?? ""] ?? SheetWindow; if (playWin === "choice") setTimeout(() => emit("choice-read", choiceView), 300); const [w, h] = ({ level: [380, 440], tracker: [280, 360], searches: (localStorage.getItem("f10.tab") === "make" ? [1120, 860] : [320, 380]), sheet: [900, 600], notes: [360, 420], splits: [250, 350], challenges: [300, 460], next: [380, 560], shoptab: [430, 760], voice: [560, 190], merc: [380, 600], choice: [380, 480], pricesearch: [860, 520] } as Record<string, number[]>)[playWin ?? ""] ?? [900, 600]; return <div style={{ width: w, height: h, position: "relative", transform: "translateZ(0)" }}><style>{`.bo,.ps{height:${h}px !important}`}</style><W /></div>; }
// ?warspoils: the War Spoils prices over his 15 Dec screenshot (mockups/warspoils-shot.png, kept out of git): the cells
// cut out here the way runeshape_app::start_spoils does (grid at 33,97 in that picture, 103 px cells every 106.3 px).
// ?warspoils=waystones: his 15 Dec chest of three tier 10 waystones (not currency: nothing should be priced).
// ?warspoils=gear: his 17 Dec chest of gear (12 x 12), with the five uniques the app's test found in it (spoils_grid_shot).
const SPOILS_SHOT = `/mockups/warspoils-${new URLSearchParams(location.search).get("warspoils") || "shot"}.png`;
function SpoilsPreview() {
  const [v, setV] = useStateWs<SpoilsView | null>(null);
  const gear = SPOILS_SHOT.endsWith("gear.png");
  useEffectWs(() => { (async () => {
    const base = "https://raw.githubusercontent.com/GROBBS-hash/poe-filter-editor/prices/";
    const [prices, icons] = await Promise.all([fetch(base + "poe2.json").then((r) => r.json()), fetch(base + "poe2_icons.json").then((r) => r.json())]);
    const orbs = { ex_icon: icons["Exalted Orb"] ?? null, div_icon: icons["Divine Orb"] ?? null };
    const divine = prices.items.find((i: { name: string }) => i.name === "Divine Orb")?.value ?? null;
    if (gear) {
      const un = (row: number, col: number, w: number, h: number, name: string, value: number, more: number | null) => ({ row, col, w, h, name, value, more, sure: true });
      setV({ cells: [], pitch: 106.3, size: 103, cands: [], divine, cols: 12, rows: 12, ...orbs, uniques: [un(0, 0, 2, 3, "Wandering Reliquary", 0.68, 6.73),
        un(3, 0, 2, 2, "Ezomyte Peak", 0.95, 20.19), un(5, 0, 2, 2, "Luminous Pace", 0.95, null), un(7, 0, 2, 3, "Icetomb", 1.91, null), un(0, 2, 2, 2, "Crown of Thorns", 1.37, 13.46)] });
      return;
    }
    const CATS = ["Currency", "Fragments", "Essences", "SoulCores", "Runes", "Ritual", "Expedition", "Delirium", "Breach", "Verisium", "Abyss", "Idols", "Forgemarks"];
    const cands = (prices.items as { name: string; cat: string; value: number; variant?: string }[]).filter((i) => CATS.includes(i.cat) && !i.variant && icons[i.name]).map((i) => ({ name: i.name, icon: icons[i.name], value: i.value }));
    // Unpriced look-alikes, as the app adds them (mockups/spoil/, downloaded from the trade site's list).
    for (let n = 1; n <= 16; n++) cands.push({ name: `Waystone (Tier ${n})`, icon: `/mockups/spoil/waystone-${n}.png`, value: -1 });
    for (const n of ["Abyss", "Boss", "Breach", "Delirium", "Expedition", "Generic", "Incursion", "MasteredDomain", "Ritual"]) cands.push({ name: `Tablet ${n}`, icon: `/mockups/spoil/tablet-${n}.webp`, value: -1 });
    const img = new Image(); img.src = SPOILS_SHOT; await img.decode();
    const c = document.createElement("canvas"); c.width = 20; c.height = 20; const ctx = c.getContext("2d", { willReadFrequently: true })!;
    const cells = [];
    for (let row = 0; row < 5; row++) for (let col = 0; col < 8; col++) {
      ctx.drawImage(img, 33 + col * 106.3, 97 + row * 106.3, 103, 103, 0, 0, 20, 20);
      const d = ctx.getImageData(0, 0, 20, 20).data; const px: number[] = [];
      for (let i = 0; i < 400; i++) px.push(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      cells.push({ row, col, px, count: null });
    }
    setV({ cells, pitch: 106.3, size: 103, cands, divine, ...orbs });
  })(); }, []);
  return <div style={{ width: 940, height: gear ? 1450 : 640, position: "relative", background: `url(${SPOILS_SHOT})` }}>
    {v && <div style={{ position: "absolute", left: 33, top: 97, width: 106.3 * (v.cols ?? 8), height: 106.3 * (v.rows ?? 5), transform: "translateZ(0)" }}><WarSpoilsWindow start={v} /></div>}
  </div>;
}
// ?favours: PoE 2 Ritual "Favours" prices over his 19 Dec Alt+R picture (mockups/favours-shot.png, kept out of git: his
// read-1797666594.bmp cut at 560,200). Squares cut out the way runeshape_app::start_favours does (inside the gold lines:
// 102.9 px squares every 105.36 px from 55,334.5 in that picture); the three uniques are the ones the app's test found
// (favours_shot): Atziri's Disdain, Midnight Braid, and the faded Oaksworn.
// ?favours=checked (19 Dec): Oaksworn as if poe.ninja's price had crashed 91% this week (faded, down arrow), and Midnight
// Braid with a Ctrl+D price of 14 ex (blue tick).
// ?favours=deferred (19 Dec): his read-1797677519 (mockups/favours-deferred-shot.png, kept out of git, cut the same way):
// two deferred Greentusks and a deferred stack, with what the app's test found in it (favours_shot).
// ?favours=memory (26 Dec): his read-1798279148 (mockups/favours-memory-shot.png, kept out of git, cut the same way), with
// the prices remembered. A "favours-look" event says what the window looks like now: { cover: squares, defer: squares, mouse }.
function FavoursPreview() {
  const variant = new URLSearchParams(location.search).get("favours");
  const demo = variant === "checked", deferredShot = variant === "deferred", mem = variant === "memory";
  const [look, setLook] = useStateWs<{ looks: number[]; deferred: [number, number][]; mouse: [number, number] | null } | undefined>(undefined);
  const shot = mem ? "/mockups/favours-memory-shot.png" : deferredShot ? "/mockups/favours-deferred-shot.png" : "/mockups/favours-shot.png";
  const [v, setV] = useStateWs<SpoilsView | null>(null);
  const [gx, gy, pitch, size] = [55, 334.5, 105.36, 102.86];
  useEffectWs(() => { (async () => {
    const base = "https://raw.githubusercontent.com/GROBBS-hash/poe-filter-editor/prices/";
    const [prices, icons] = await Promise.all([fetch(base + "poe2.json").then((r) => r.json()), fetch(base + "poe2_icons.json").then((r) => r.json())]);
    const orbs = { ex_icon: icons["Exalted Orb"] ?? null, div_icon: icons["Divine Orb"] ?? null };
    const divine = prices.items.find((i: { name: string }) => i.name === "Divine Orb")?.value ?? null;
    const CATS = ["Currency", "Fragments", "Essences", "SoulCores", "Runes", "Ritual", "Expedition", "Delirium", "Breach", "Verisium", "Abyss", "Idols", "Forgemarks"];
    const cands = (prices.items as { name: string; cat: string; value: number; variant?: string }[]).filter((i) => CATS.includes(i.cat) && !i.variant && icons[i.name]).map((i) => ({ name: i.name, icon: icons[i.name], value: i.value }));
    for (let n = 1; n <= 16; n++) cands.push({ name: `Waystone (Tier ${n})`, icon: `/mockups/spoil/waystone-${n}.png`, value: -1 });
    for (const n of ["Abyss", "Boss", "Breach", "Delirium", "Expedition", "Generic", "Incursion", "MasteredDomain", "Ritual"]) cands.push({ name: `Tablet ${n}`, icon: `/mockups/spoil/tablet-${n}.webp`, value: -1 });
    const un = (row: number, col: number, w: number, h: number, name: string, more: number | null) => {
      const all = (prices.items as { name: string; value: number; listings?: number; change?: number }[]).filter((i) => i.name === name);
      const main = all.reduce((a, b) => ((b.listings ?? 0) > (a.listings ?? 0) ? b : a));
      const fell = demo && name === "Oaksworn" ? -91 : main.change != null && main.change <= -50 ? main.change : null;
      return { row, col, w, h, name, value: main.value, more, sure: true, fell, deferred: deferred.some(([r, cc]) => r === row + h - 1 && cc === col + w - 1) };
    };
    const deferred: [number, number][] = mem ? [[2, 1], [3, 0]] : deferredShot ? [[2, 1], [3, 0], [6, 1]] : [];
    const uniques = mem ? [un(0, 0, 2, 3, "Greentusk", null), un(4, 0, 2, 3, "The Black Doubt", null), un(8, 0, 1, 1, "Igniferis", null), un(7, 1, 2, 3, "Necromantle", null)] : deferredShot
      ? [un(0, 0, 2, 3, "Greentusk", null), un(4, 0, 2, 3, "Greentusk", null), { ...un(0, 2, 2, 3, "Feathered Fortress", null), sure: false }, un(3, 2, 2, 4, "Shyaba", 120.8)]
      : [un(0, 0, 2, 2, "Atziri's Disdain", 268.4), un(2, 0, 2, 1, "Midnight Braid", null), un(3, 0, 2, 3, "Oaksworn", 35.51)];
    const taken = new Set(uniques.flatMap((u) => Array.from({ length: u.w * u.h }, (_, i) => `${u.row + Math.floor(i / u.w)},${u.col + (i % u.w)}`)));
    const img = new Image(); img.src = shot; await img.decode();
    const c = document.createElement("canvas"); c.width = 20; c.height = 20; const ctx = c.getContext("2d", { willReadFrequently: true })!;
    const cells = [];
    for (let row = 0; row < 10; row++) for (let col = 0; col < 12; col++) {
      if (taken.has(`${row},${col}`)) continue;
      ctx.drawImage(img, gx + col * pitch, gy + row * pitch, size, size, 0, 0, 20, 20);
      const d = ctx.getImageData(0, 0, 20, 20).data; const px: number[] = [];
      for (let i = 0; i < 400; i++) px.push(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      cells.push({ row, col, px, count: null, deferred: deferred.some(([r, cc]) => r === row && cc === col) });
    }
    const sq = new Image(); sq.src = "/src-tauri/assets/ritual_square.png"; await sq.decode();
    ctx.drawImage(sq, 0, 0, sq.width * size / pitch, sq.width * size / pitch, 0, 0, 20, 20);
    const empty = Array.from(ctx.getImageData(0, 0, 20, 20).data).filter((_, i) => i % 4 !== 3);
    const full = new Set(["0,2", "1,2", "3,0", "3,1", "7,0", "9,0", ...taken]);
    const looks = Array.from({ length: 120 }, (_, i) => (full.has(`${Math.floor(i / 12)},${i % 12}`) ? i + 1 : 0));
    if (mem) window.addEventListener("favours-look", (e) => {
      const d = (e as CustomEvent<{ cover?: [number, number][]; defer?: [number, number][]; mouse?: [number, number] }>).detail, l = [...looks];
      for (const [r, cc] of d.cover ?? []) l[r * 12 + cc] = 900 + r * 12 + cc;
      setLook({ looks: l, deferred: [...deferred, ...(d.defer ?? [])], mouse: d.mouse ?? null });
    });
    setV({ cells, pitch, size, cands, divine, cols: 12, rows: 10, ...orbs, favours: true, empty, uniques, deferred, looks: mem ? looks : undefined,
      checked: demo ? [{ row: 2, col: 1, name: "Midnight Braid", value: 14 }] : [] });
  })(); }, []);
  return <div style={{ width: 1400, height: 1500, position: "relative", background: `url(${shot})` }}>
    {v && <div style={{ position: "absolute", left: gx, top: gy, width: pitch * 12, height: pitch * 10, transform: "translateZ(0)" }}><WarSpoilsWindow start={v} look={look} /></div>}
  </div>;
}
// ?runeshape: the Runeshape prices over his 15 Dec screenshot (mockups/runeshape-shot.png, kept out of git), placed
// the way runeshape_app::show places the window at 4K (u = 2160).
function RunePreview() {
  if (location.search.includes("gems")) return <RuneGemsPreview />;
  const ic = (f: string) => `https://assets.poe.ninja/poe2/items/stackablecurrency/${f}.webp`;
  const rows: [string, number, number | null, string, boolean?, boolean?][] = [["1x Swift Alloy", 328, 2.04, "pureverisium"], ["2x Chaos Orb", 423, 10.68, "currencyrerollrare", false, true],
    ["3x Orb of Alchemy", 518, 4.73, "currencyupgradetorare"], ["3x Exalted Orb", 613, 3, "currencyaddmodtorare"], ["1x Orb of Alchemy", 708, 1.58, "currencyupgradetorare"],
    ["1x Chaos Orb", 803, 5.34, "currencyrerollrare"], ["2x Exalted Orb", 898, 2, "currencyaddmodtorare"], ["1x Runic Alloy", 993, 2.23, "scrapverisium", true],
    ["1x Regal Orb", 1088, 0.52, "currencyupgrademagictorare"], ["1x Exalted Orb", 1183, 1, "currencyaddmodtorare"]];
  const u = 2160, top = 328 - 0.02 * u;
  const panel: RunePanel = { divine: 147, ex_icon: ic("currencyaddmodtorare"), div_icon: ic("currencymodvalues"), rows: rows.map(([text, y, value, f, thin, best]) => ({ text, y: y + 18 - top, h: 0.016 * u, value, high: null, thin: !!thin, best: !!best, icon: ic(f) })) };
  return <div style={{ width: 1700, height: 1400, position: "relative", transform: "scale(.55)", transformOrigin: "0 0", background: "url(/mockups/runeshape-shot.png)" }}>
    <div style={{ position: "absolute", left: 1073 + 0.025 * u, top, width: 0.17 * u, height: 1256 - top, transform: "translateZ(0)" }}><RuneshapeWindow start={panel} /></div>
  </div>;
}
// ?runeshape=gems: his 16 Dec remnant with only gems and a Verisium Pile (mockups/runeshape-gems-shot.png, kept out of
// git), trade prices as they came back live that day; ?runeshape=gems-wait: three still being asked (no star yet).
function RuneGemsPreview() {
  const gem = (p: string) => `https://web.poecdn.com/gen/image/${p}.png`;
  const waiting = location.search.includes("wait");
  const rows: [string, number, number | null, string | null, boolean][] = [
    ["Verisium Pile", 328, null, null, false],
    ["Support: Concussive Runes", 426, 11.62, gem("WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvTmV3U3VwcG9ydC9FeHBlZGl0aW9uUHVtbWVsR2VtIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/7dee65055b/ExpeditionPummelGem"), true],
    ["Skill: Conductive Runes", 518, 1.0, gem("WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvRXhwZWRpdGlvblJ1bmV3b3JkSGF6YXJkR2VtIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/8cf57b277b/ExpeditionRunewordHazardGem"), true],
    ["Skill: Repulsion", 613, 5.81, gem("WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvRXhwZWRpdGlvbk1hcmtvZlJlcHVsc2lvbkdlbSIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/c09c73ba99/ExpeditionMarkofRepulsionGem"), true],
    ["Skill: Frostflame Nova", 708, null, null, true],
    ["Skill: Fragments Of The Past", 803, null, null, true],
    ["Skill: Eternal March", 898, 3.0, gem("WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvRXhwZWRpdGlvbldhcmRmb3JnZWRNaW5pb25zR2VtIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/f9aedddb36/ExpeditionWardforgedMinionsGem"), true],
    ["Skill: Detonate Living", 993, null, null, true],
  ];
  const u = 2160, top = 328 - 0.02 * u;
  const best = waiting ? -1 : rows.reduce((b, r, i) => (r[2] ?? -1) > (rows[b][2] ?? -1) ? i : b, 0);
  // The window gets screen pixels and divides by the screen scale; this page is already in page pixels, so undo that.
  const d = window.devicePixelRatio || 1;
  const orb = (f: string) => `https://assets.poe.ninja/poe2/items/stackablecurrency/${f}.webp`;
  const panel: RunePanel = { divine: 147, ex_icon: orb("currencyaddmodtorare"), div_icon: orb("currencymodvalues"), rows: rows.map(([text, y, value, icon, isGem], i) => ({
    text, y: (y + 18 - top) * d, h: 0.016 * u * d, value, high: null, thin: false, best: i === best, icon, gem: isGem, pending: waiting && isGem && value == null })) };
  return <div style={{ width: 1700, height: 1400, position: "relative", transform: "scale(.55)", transformOrigin: "0 0", background: "url(/mockups/runeshape-gems-shot.png)" }}>
    <div style={{ position: "absolute", left: 1073 + 0.025 * u, top, width: 0.17 * u, height: 1060 - top, transform: "translateZ(0)" }}><RuneshapeWindow start={panel} /></div>
  </div>;
}
// ?exchangehelp=one|seven|note|small: the Currency Exchange helper over his 24 Dec picture (mockups/exchange-shot.jpg, kept out
// of git), with the numbers the app's test (exchange_shots) got from his pictures.
function ExchangePreview() {
  const kind = new URLSearchParams(location.search).get("exchangehelp");
  const [icons, setIcons] = useStateWs<Record<string, string> | null>(null);
  useEffectWs(() => { fetch("https://raw.githubusercontent.com/GROBBS-hash/poe-filter-editor/prices/poe2_icons.json").then((r) => r.json()).then(setIcons); }, []);
  if (!icons) return null;
  const row = (name: string, n: number, worth: number, each: number, live = true, least = false) => ({ name, n, worth, live, least, gold: n * each, icon: icons[name] ?? null });
  const one = kind === "one";
  const view: HelpView = { have: "Auric Gold", qty: one ? 1 : 7, gold: 119540, small: kind === "small", u: 1080 * (window.devicePixelRatio || 1),
    rows: one ? [row("Chaos Orb", 39, 1.65, 160), row("Exalted Orb", 404, 1.38, 120, false), row("Divine Orb", 1, 1, 800, true, true)]
      : [row("Divine Orb", 12, 12, 800), row("Chaos Orb", 273, 11.57, 160, false), row("Exalted Orb", 2828, 9.64, 120, false)],
    note: kind === "note" ? { more: 1.17, worth: 26, steps: [{ name: "Orb of Alchemy", n: 63000, icon: null }, { name: "Divine Orb", n: 26, icon: null }] } : null };
  return <div style={{ position: "fixed", inset: 0, background: "url(/mockups/exchange-shot.jpg) 0 0 / 1920px 1080px no-repeat" }}>
    <div style={{ position: "absolute", left: 263, top: 548, width: 730, height: 394, transform: "translateZ(0)" }}><ExchangeHelper start={view} /></div></div>;
}
createRoot(document.getElementById("root")!).render(location.search.includes("exchangehelp") ? <ExchangePreview /> : location.search.includes("favours") ? <FavoursPreview /> : location.search.includes("warspoils") ? <SpoilsPreview /> : location.search.includes("runeshape") ? <RunePreview /> : location.search.includes("guidetree") ? <GuideTreeWindow /> : playWin ? <PlayPreview /> : atlasWindow ? <AtlasOverlay /> : buildWin ? <BuildOverlay /> : <App />);
