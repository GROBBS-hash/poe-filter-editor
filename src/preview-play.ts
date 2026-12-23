import psSample from "./preview-price-search.json";
import challengesView from "./preview-challenges.json";
// Sample data for the play windows in the browser preview: preview-app.html?play=level (or tracker, searches,
// sheet, notes, choice). Shapes mirror play_app.rs / journey.rs.
const now = Math.floor(Date.now() / 1000);

const step = (act: number, parts: [string, string][], subs: string[] = [], rewards: [string, boolean, string][] = []) => ({ act, parts, subs, rewards });

export const levelView = {
  pos: 41, total: 412, current: 2, zone: "The Crossroads", zone_level: 9, char_level: 11, class: "Witch", xp_keep: 1,
  gem_search: "arc|flame wa|frostbo|holy fl|inc d", gems_left_out: [], manual: false, credit: "Route: exile-leveling (MIT)",
  options: { league_start: true, bandit: "kill_all", library: true },
  trials: [{ zone: "The Crypt", lab: "Normal", done: true, here: false }, { zone: "The Chamber of Sins", lab: "Normal", done: false, here: true },
    { zone: "The Crematorium", lab: "Normal", done: false, here: false }],
  res_penalty: 0, poe2: false,
  steps: [
    step(2, [["text", "Take the "], ["wp", "Waypoint"], ["text", " to "], ["enter", "The Crossroads"]]),
    step(2, [["text", "Talk to "], ["quest", "Yeena"], ["text", ", take the "], ["item", "Quicksilver Flask"]]),
    step(2, [["enter", "The Chamber of Sins"], ["text", " · "], ["kill", "Fidelitas"], ["text", " · take the "], ["item", "Baleful Gem"]],
      ["Trial of Ascendancy on level 1"], [["Arc", true, "Yeena"], ["Frostblink", false, "Yeena"]]),
    step(2, [["text", "Go back to "], ["enter", "The Forest Encampment"]]),
    step(2, [["enter", "The Riverways"], ["text", " → "], ["enter", "The Western Forest"]]),
  ],
};

const CDN = "https://web.poecdn.com/image/Art/2DItems/";
const L = (name: string, cat: string, stack: number, value: number, icon = "", tier: number | null = null) =>
  ({ name, cat, stack, value, icon: icon ? CDN + icon : "", tier });
const parkLoot = [
  L("Divine Orb", "currency", 1, 212, "Currency/CurrencyModValues.png"),
  { ...L("Unidentified Legion Sword", "uniques", 1, 8, "", 3), high: 424 },
  L("Ashes of the Stars Onyx Amulet", "uniques", 1, 95, "", 2),
  L("The Nurse", "cards", 1, 38, "Divination/InventoryIcon.png"),
  L("Chaos Orb", "currency", 23, 23, "Currency/CurrencyRerollRare.png"),
  L("Exalted Orb", "currency", 1, 14, "Currency/CurrencyAddModToRare.png"),
  L("Map (Tier 16)", "maps", 3, 12),
  L("Divination Scarab of Curation", "scarabs", 2, 9),
  L("Orb of Alchemy", "currency", 9, 4, "Currency/CurrencyUpgradeToRare.png"),
  L("Simulacrum Splinter", "fragments", 6, 4),
  L("Rain of Chaos", "cards", 3, 3, "Divination/InventoryIcon.png"),
  L("Unidentified Leather Belt", "uniques", 1, 1, "", 3),
];
const run = (name: string, level: number, inside: number, made: number | null, deaths = 0, loot: ReturnType<typeof L>[] = [], ago = 0) =>
  ({ name, area: "MapWorlds" + name, level, seed: 1, start: now - ago - inside - 60, last_enter: now - ago - inside, in_map: inside, left: now - ago, deaths, portals: 0, mods: [], made, paused: 0, loot });
export const sampleRuns = [
  run("Tower", 83, 280, null, 0, [L("Divination Scarab of Ambush", "scarabs", 4, 38), L("Chaos Orb", "currency", 31, 31, "Currency/CurrencyRerollRare.png"), L("Rain of Chaos", "cards", 4, 4, "Divination/InventoryIcon.png")], 2400),
  run("Strand", 83, 210, null, 0, [L("Mageblood Heavy Belt", "uniques", 1, 22000, "", 1), L("Chaos Orb", "currency", 12, 12, "Currency/CurrencyRerollRare.png")], 1800),
  run("Cursed Crypt", 83, 236, null, 0, [L("Chaos Orb", "currency", 18, 18, "Currency/CurrencyRerollRare.png"), L("Map (Tier 16)", "maps", 2, 8), L("Simulacrum Splinter", "fragments", 3, 2)], 1200),
  { ...run("Colonnade", 83, 304, null, 3, [L("The Nurse", "cards", 1, 38, "Divination/InventoryIcon.png"), L("Exalted Orb", "currency", 1, 14, "Currency/CurrencyAddModToRare.png"), L("Chaos Orb", "currency", 9, 9, "Currency/CurrencyRerollRare.png")], 600), paused: 95 },
];

export const playView = {
  tracker: {
    current: { ...run("Park", 83, 252, null, 0, parkLoot), portals: 1, mods: ["Monsters have 60% increased Critical Strike Chance", "Area contains two Unique Bosses", "+30% Monster pack size"] },
    inside: true, current_inside: 252, paused: false, recent: sampleRuns.slice().reverse(),
    today: { runs: 12, avg_inside: 291, avg_cycle: 372, per_hour: 9.7, deaths: 2, avg_made: null },
    all: { runs: 140, avg_inside: 300, avg_cycle: 380, per_hour: 9.5, deaths: 21, avg_made: null },
    char_name: "NerfDis", char_level: 91,
    watch_ms: 83_400, watch_running: false, laps: [41_200, 83_400], now,
    session: { start: now - 3600, played: 3600, maps: 4, map_time: 1030, per_hour: 9, deaths: 3, levels: 0, made: null, best: null,
      loot: parkLoot.map((l, i) => ({ ...l, stack: l.stack * (i % 3 + 2), value: l.value * (i % 3 + 2) })), loot_value: 2140, loot_maps: 5, loot_secs: 3000 },
    pause: { on: true, ready: true, esc_ready: false, note: "" },
    loot_prefs: { on: true, hide: ["gear"], min_chaos: 2 },
    loot_note: "", left: { n: 12, more: false, fresh: true }, over_panels: false, strategies: [[1, "Ritual + Harvest"], [2, "Vaal Temple rush"]], strategy: 1,
    divine: 212,
  },
};

export const searchView = {
  made: [{ name: "Your build's gems", text: "arc|flame wa|frostbo|holy fl" }, { name: "My map regex (Map mods page)", text: "\"!s def|t reg\"" }],
  saved: [{ name: "Movement speed", text: "\"y: +\\d\\d% m\"" }, { name: "3-links", text: "-\\w-\\w-" }, { name: "Chromatic (RGB)", text: "r-g-b|r-b-g|g-r-b|g-b-r|b-r-g|b-g-r" },
    { name: "Life and resistances", text: "\"to max.*life\" \"res\"" }, { name: "Quality gems", text: "quality: \\+" }],
};

export const choiceView = {
  divine: 260, error: null,
  read: {
    kind: "altar", pick: 0, priced: [], lines: [],
    choices: [
      { heading: "Map boss", score: 3, danger: false, lines: [{ text: "Drops additional Currency Items", kind: "reward", note: null }, { text: "Gains 25% increased Movement Speed", kind: "", note: null }] },
      { heading: "Eldritch minions", score: -5, danger: true, lines: [{ text: "Drops 2 additional Divination Cards", kind: "reward", note: null }, { text: "Monsters reflect 18% of Elemental Damage", kind: "danger", note: "can't run" }] },
    ],
  },
};

export const notesText = "Buy: 6-link for the Arc witch (under 1 div)\nNext: run Strand with Ambush scarabs\nCheck Kirac missions after act 10";

/** The split timer (?play=splits): his Scion in act 2 against his best run (real times from his log, 27 Nov). */
const bestRun = [14, 30, 46, 57, 71, 84, 98, 112, 123, 132].map((m) => m * 60 + 20);
const bestSeg = [13, 14, 11, 11, 10, 11, 11, 13, 10, 9].map((m) => m * 60 + 40);
export const splitsView = {
  name: "PeeOhEe", class: "Scion", level: 24, played: 41 * 60 + 5, live: true, done: false,
  rows: bestRun.map((b, i) => ({ label: i === 4 ? "Act 5 · Kitava" : i === 9 ? "Act 10 · Kitava" : "Act " + (i + 1), mine: i === 0 ? 23 * 60 + 10 : null, best: b,
    seg: i === 0 ? 23 * 60 + 10 : null, best_seg: bestSeg[i], gold: false, level: i === 0 ? 13 : null })),
  best_name: "AssIsAssInAss", best_total: bestRun[9], sum_best: bestSeg.reduce((a, b) => a + b, 0),
  past: [{ idx: 28, name: "PeeOhEe", class: "Scion", started: 1795764826, acts: 1, time: 1390, best: false, hidden: false },
    { idx: 14, name: "AssIsAssInAss", class: "Shadow", started: 1773576222, acts: 10, time: bestRun[9], best: true, hidden: false }],
};

/** ?play=splits&new: a character just made, no finished run to race yet (&game=poe2: PoE 2's 6 acts). His 17 Dec screenshot. */
const splitsNew = (poe2: boolean) => ({
  name: "PeOoEe", class: "Ranger", level: 2, played: 7, live: true, done: false,
  rows: Array.from({ length: poe2 ? 6 : 10 }, (_, i) => ({ label: !poe2 && (i === 4 || i === 9) ? `Act ${i + 1} · Kitava` : `Act ${i + 1}`,
    mine: null, best: null, seg: null, best_seg: null, gold: false, level: null })),
  best_name: null, best_total: null, sum_best: null, past: [],
});

/** The Mercenary check (?play=merc, ?play=merc&strip for the strip before any Ctrl+D). Example numbers. */
export const mercView = {
  name: "Elvira Tarika", stage: "beaten", recruit_how: "trade", recruit: 35, recruit_listed: 7, divine: 150,
  items: [
    { name: "Headhunter", base: "Leather Belt", rarity: "Unique", chaos: 630, how: "ninja", listed: null },
    { name: "Dusk Shell", base: "Assassin's Garb", rarity: "Rare", chaos: 40, how: "trade", listed: 12 },
    { name: "Doom Loop", base: "Ruby Ring", rarity: "Rare", chaos: null, how: "pricing", listed: null },
  ],
  gems: [{ name: "Wrath", support: false, tier: null }, { name: "Arrow Nova", support: true, tier: 3 }, { name: "More Duration", support: true, tier: 2 }],
  helps: ["Determination: helps you"],
  verdict: { kind: "kill", best: 0, kill: 630, recruit: 35, why: "Its best item is worth more than a Mercenary like it" },
  skills: [
    { name: "Sunder of Trarthus", brick: false, supports: [
      { name: null, family: null, tier: 2, brick: false },
      { name: "Greater Brutality", family: "Brutality", tier: 3, brick: true },
      { name: "Greater Faster Attacks", family: "Faster Attacks", tier: 3, brick: false }] },
    { name: "Ground Slam", brick: false, supports: [
      { name: "Greater Rage on Hit", family: null, tier: 3, brick: false },
      { name: "Brutality", family: "Brutality", tier: 2, brick: true }] },
    { name: "Burrow", brick: false, supports: [{ name: "Pulverise", family: "Pulverise", tier: 2, brick: false }] },
    { name: "Determination", brick: false, supports: [] },
    { name: "Leap Slam", brick: true, supports: [] },
  ],
};
export const mercStrip = { ...mercView, stage: "met", items: [], gems: [], skills: [], recruit: null, recruit_listed: null, recruit_how: "", helps: [],
  verdict: { kind: "check", best: null, kill: null, recruit: null, why: "Hover its items and press Ctrl+D" } };

/** Which play windows are up in the preview (Game windows page: Show / Hide). */
const winState: Record<string, string> = { level: "closed", tracker: "open", searches: "closed", sheet: "map", notes: "closed", splits: "closed" };

/** Answers the play windows' commands; null = not a play command. */
export function playMock(cmd: string, args?: unknown): unknown {
  switch (cmd) {
    case "level_view": case "level_move": return location.search.includes("game=poe2") ? { ...levelView, poe2: true, zone: "Clearfell", zone_id: "g1_2", class: "Shadow" } : levelView;
    case "play_windows_state": return { ...winState };
    case "play_toggle": { const l = (args as { label: string }).label; winState[l] = winState[l] === "open" ? "closed" : "open"; return null; }
    case "tracker_set_tracking": (playView.tracker as { tracking?: boolean }).tracking = (args as { on: boolean }).on; return { ...playView, tracker: { ...playView.tracker } };
    case "play_view": case "watch_action": case "maps_done": case "pause_prefs": case "loot_prefs_save": return playView;
    case "maps_history": return sampleRuns;
    case "play_prefs_get": return false;
    case "altar_auto_get": case "runeshape_auto_get": return true;
    case "searches_get": return searchView;
    case "notes_get": return notesText;
    case "splits_view": return location.search.includes("new") ? splitsNew(location.search.includes("game=poe2")) : splitsView;
    case "challenges_view": case "challenges_tick": case "challenges_clear_ticks":
      return location.search.includes("game=poe2") ? { league: "Conquerors of Wraeclast", starts: "11 Dec 2026, 11 am Pacific (19:00 UTC)", done: 0, of: 0, site_total: null, next_reward: null, read_at: null, list: [], plans: [], current: null, logged_in: true, poe2: true, setup: [], threads: [] } : challengesView;
    case "merc_view": return location.search.includes("strip") ? mercStrip : mercView;
    case "sheets_list": return [];
    case "lab_layout": return { lab: "normal", date: new Date().toISOString().slice(0, 10), page: "https://www.poelab.com/",
      data: "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='840' height='300'><rect width='840' height='300' fill='#2a2418'/><text x='420' y='155' fill='#c8a96a' font-size='28' text-anchor='middle'>Lab layout (preview)</text></svg>") };
    default: return undefined;
  }
}

// ---------- price search (?play=pricesearch) ----------
type PsItem = { name: string; base: string; cat: string; value: number; variant?: string | null; listings?: number | null; volume?: number | null; trend?: number[] | null; change?: number | null };
/** A rough copy of filter_core::price_search for the browser preview (versions grouped, name matches first). */
export function previewPriceSearch(q: string) {
  const query = q.trim().toLowerCase().replace(/'/g, "");
  const groups = new Map<string, { name: string; base: string; cat: string; kind: string; versions: object[]; main: number; ninja: string; trade: string }>();
  for (const it of psSample.items as PsItem[]) {
    if (!query || !(it.name.toLowerCase().replace(/'/g, "").includes(query) || it.base.toLowerCase().includes(query))) continue;
    const k = it.name + "|" + it.base + "|" + it.cat;
    const g = groups.get(k) ?? { name: it.name, base: it.base, cat: it.cat, kind: it.cat.replace(/([a-z])([A-Z])/g, "$1 $2"), versions: [], main: 0, ninja: "https://poe.ninja", trade: "https://www.pathofexile.com/trade" };
    g.versions.push({ label: it.variant ?? "", value: it.value, listings: it.listings ?? null, sold: it.volume ? Math.round(it.volume / it.value) : null, change: it.change ?? null, trend: it.trend ?? null });
    groups.set(k, g);
  }
  const results = [...groups.values()].map((g) => {
    const vs = (g.versions as { value: number; listings: number | null }[]).sort((a, b) => b.value - a.value);
    const main = vs.reduce((best, v, i) => (v.listings ?? 0) > (vs[best].listings ?? 0) ? i : best, 0);
    return { ...g, versions: vs, main };
  }).sort((a, b) => Number(!a.name.toLowerCase().startsWith(query)) - Number(!b.name.toLowerCase().startsWith(query))
    || (b.versions[b.main] as { value: number }).value - (a.versions[a.main] as { value: number }).value);
  return { poe2: false, league: psSample.league, unit: "c", per_div: 171.7, updated: psSample.updated, results };
}
