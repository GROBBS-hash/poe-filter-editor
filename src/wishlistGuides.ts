/** Wishlists made from a guide: the order to craft and buy a build's gear in. The first is SebK's life-stacking
 *  Fireball Gladiator (3.30), the budget ladder in tools/sebk_fireball (every choice checked in Path of Building,
 *  trade prices from 29 Nov 2026). A guide's items live here, not in the saved list, so fixes reach old lists too. */

import { gemArt } from "./gemInfo";
import type { LevelInfo } from "./forLevel";
import TENDRILS_MD from "./data/guides/mastert-tendrils-crafting.md?raw";
import CHECK_MD from "./data/guides/nerfdis-build-check.md?raw";
import NEXT_MD from "./data/guides/nerfdis-next-steps.md?raw";
import SHAYD_MD from "./data/guides/shayd-defiler-guide.md?raw";

export type Kind = "unique" | "rare" | "magic" | "normal" | "gem" | "currency";
/** One craft step: [picture, what to do]. */
export type Step = [string, string];
export type WishItem = {
  id: string;
  /** Picture: an item or base name. */
  icon: string;
  name: string;
  kind: Kind;
  /** How many (each gets its own tick). */
  n?: number;
  /** The price as the guide says it ("~4d", "a few c each"). */
  cost: string;
  /** About what one costs, in divines, for the savings bar. */
  div: number;
  what: string;
  how?: Step[];
  warn?: string;
  note?: string;
  /** "Look for" lines: the mods and rolls that matter (the guide's own rolls, breakpoints, flask enchants). */
  rolls?: string[];
  /** The name has markdown (**bold**, links) and no fixed picture: the row looks for an item name in it. */
  md?: boolean;
  /** Words for the stash search: every word must be on the item (name, kind or mods). Found ones tick themselves. */
  find?: string;
  /** A gem must be at least this level to count as found (the stash has low-level ones too). */
  level?: number;
  /** A picture link (PoE 2 items: the game's own art, not in the PoE 1 picture list). */
  art?: string;
  /** Trade searches for the Buy button(s). Guides write `{buy: Name}` (see parseBuys). */
  buy?: Buy[];
  /** A rare from a build guide (BuildWishlist.tsx): bought by its base with the guide's mods, so it has no price of its own. */
  gear?: { slot: string; name: string; unique: boolean; mods: string[]; icon: string | null };
  /** Gems drawn as pictures under the row: each skill with its supports (PoE 2; pictures and hover text in gemInfo.ts). */
  gems?: GemLink[];
  /** The gems are in the order to get them: number them. */
  gemsInOrder?: boolean;
  /** Gems with no links (a guide's "the other gems"), drawn as pictures in one wrapping row. */
  gemList?: string[];
  /** A row that follows your level from the game's log (19 Dec 2026): its name, price and Buy searches for a level
   *  (see forLevel.ts; the guide's `classes` say whose level). */
  forLevel?: (level: number) => Partial<WishItem>;
};
/** One skill gem and the supports linked to it. */
export type GemLink = { skill: string; sups: string[]; note?: string;
  /** Whose it is or when, under its name in the Gems view: "Your Squire, holding a quarterstaff". */ on?: string;
  /** A gem that waits for a later socket: the level that socket opens at (an ascendancy skill's sockets come with your level). */ from?: Record<string, number> };
/** One Buy button: its words and the trade site search (the "query" part). */
export type Buy = { label: string; q?: Record<string, unknown>; /** Bulk exchange id (currency is sold in bulk, not as single listings). In PoE 2 the row says to buy it on the game's own Currency Exchange instead: no Buy, no price asked (his call, 25 Dec 2026). `label` is then the item's full name. */ ex?: string;
  /** Trade sort, when cheapest first isn't the point (18 Dec: levelling bows by damage, e.g. { dps: "desc" }). */ sort?: Record<string, string> };

/** Pulls the `{buy: ...}` markers out of a guide line. Forms:
 *  `{buy: The Wise Oak}` searches with the site's own search box (uniques, bases, gems, currency, beasts);
 *  `{buy: Unset Ring; ilvl 80; clean}` adds item level 80+ and "not corrupted, fractured or mirrored";
 *  `{buy Staff: {"type": ..., "stats": ...}}` is a ready trade query, with "Staff" on the button;
 *  `{buy Regal Orb: bulk regal}` opens the bulk exchange (currency) for that exchange id. */
export function parseBuys(line: string): { text: string; buys: Buy[] } {
  const buys: Buy[] = [];
  let text = "", i = 0;
  for (;;) {
    const at = line.indexOf("{buy", i);
    if (at < 0) { text += line.slice(i); break; }
    let depth = 0, end = at;
    for (; end < line.length; end++) { if (line[end] === "{") depth++; else if (line[end] === "}" && --depth === 0) break; }
    const inner = line.slice(at + 4, end);
    const colon = inner.indexOf(":");
    text += line.slice(i, at);
    i = end + 1;
    if (colon < 0) continue;
    const label = inner.slice(0, colon).trim();
    const body = inner.slice(colon + 1).trim();
    if (body.startsWith("{")) {
      try { buys.push({ label: label || "Buy", q: JSON.parse(body) }); } catch { /* a typo in the guide: no button */ }
      continue;
    }
    const bulk = body.match(/^bulks+(S+)$/);
    if (bulk) { buys.push({ label: label || bulk[1], ex: bulk[1] }); continue; }
    const [term, ...opts] = body.split(";").map((x) => x.trim());
    const q: Record<string, unknown> = { term };
    const misc: Record<string, unknown> = {};
    for (const o of opts) {
      const lv = o.match(/^ilvl\s+(\d+)$/);
      if (lv) misc.ilvl = { min: Number(lv[1]) };
      if (o === "clean") Object.assign(misc, { corrupted: { option: "false" }, fractured_item: { option: "false" }, mirrored: { option: "false" } });
    }
    if (Object.keys(misc).length) q.filters = { misc_filters: { filters: misc } };
    buys.push({ label: label || term, q });
  }
  return { text: text.replace(/\s+$/, "").replace(/\s{2,}/g, " "), buys };
}
/** PoE 2's trade site has one equipment_filters group where PoE 1 has weapon_filters and armour_filters (12 Dec 2026:
 *  "Unknown filter group: weapon_filters"). Same as trade_api::for_game in Rust. */
function poe2Filters(q: Record<string, any> | undefined): Record<string, any> | undefined {
  const f = q?.filters;
  if (!f || (!f.weapon_filters && !f.armour_filters)) return q;
  const { weapon_filters, armour_filters, ...rest } = f;
  const eq = { ...(rest.equipment_filters?.filters ?? {}), ...(weapon_filters?.filters ?? {}), ...(armour_filters?.filters ?? {}) };
  return { ...q, filters: { ...rest, equipment_filters: { filters: eq } } };
}
/** The search a Buy button runs (instant buyout, cheapest first); the wishlist's live prices run the same one. */
export function tradeQuery(b: Buy, poe2 = false) {
  return { query: { status: { option: "securable" }, ...(poe2 ? poe2Filters(b.q) : b.q) }, sort: b.sort ?? { price: "asc" } };
}
/** A search packed for PoE 2's trade site, which moved to pathofexile2.com (19 Dec 2026) and doesn't read `?q=`: the
 *  search goes in the link's last part, gzipped JSON in base64 for links, as the site's own Search button makes it
 *  (same as `trade_link::pack` in core). */
async function packSearch(v: unknown): Promise<string> {
  const gz = new Blob([JSON.stringify(v)]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(gz).arrayBuffer());
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** The trade site with the search filled in (instant buyout, cheapest first). PoE 2's new site always opens cheapest
 *  first: a Buy's own sort (Ky's levelling rings by total flat damage) only works in PoE 1. */
export async function tradeUrl(league: string, b: Buy, poe2 = false): Promise<string> {
  const lg = encodeURIComponent(league);
  if (poe2) {
    const site = "https://pathofexile2.com/trade";
    if (b.ex) return `${site}/exchange/poe2/${lg}/${await packSearch({ status: { option: "online" }, have: ["exalted", "chaos", "divine"], want: [b.ex] })}`;
    return `${site}/search/poe2/${lg}/${await packSearch(tradeQuery(b, true).query)}`;
  }
  const site = "https://www.pathofexile.com/trade";
  if (b.ex) {
    const ex = { exchange: { status: { option: "online" }, have: ["chaos", "divine"], want: [b.ex] } };
    return `${site}/exchange/${lg}?q=${encodeURIComponent(JSON.stringify(ex))}`;
  }
  return `${site}/search/${lg}?q=${encodeURIComponent(JSON.stringify(tradeQuery(b, poe2)))}`;
}
export type WishGroup = { name?: string; items: WishItem[]; /** Lines shown above the items (markdown guides). */ notes?: string[] };
export type WishPhase = {
  id: string; title: string; sub: string; note?: string; notes?: string[];
  /** Every gem to have in at this stage, for the wishlist's Gems view (else the gems on its rows). */
  gems?: GemLink[];
  /** Part of the baseline: when every baseline phase is ticked, you can swap. */
  base?: boolean;
  /** Shown under the phase. */
  after?: string;
  /** Where the folded-in how-to goes (group index) and its name, when it describes the finished phase rather than the first thing to do. */
  stepsAt?: number; stepsName?: string;
  groups: WishGroup[];
  /** Set by the wishlist on a phase with rows that follow your level: which level and whose (forLevel.ts). */
  level?: LevelInfo;
};
export type Guide = { id: string; name: string; intro: string; source: string; phases: WishPhase[];
  /** A PoE 2 guide (shown, and its Buy buttons open trade, in PoE 2 only). */ poe2?: boolean;
  /** The league its Buy buttons search (else your Stash worth league). */ league?: string;
  /** Its character's classes, before and after ascending: rows with `forLevel` follow that character's level in the game's log. */ classes?: string[];
  /** The intro has more lines (markdown guides). */ introLines?: string[];
  /** Its phases are stages in order: the wishlist numbers them (not "The plan" or "Other ways to level"). */ numbered?: boolean };

const JEWEL_CRAFT: Step[] = [
  ["Cobalt Jewel", "Get a plain jewel: a drop, or about 10c on trade."],
  ["Orb of Transmutation", "Orb of Transmutation: makes it magic (blue)."],
  ["Orb of Alteration", "Orb of Alteration until you hit EITHER \"% increased maximum Life\" OR the crit multiplier."],
  ["Orb of Augmentation", "Orb of Augmentation to add the other one. Wrong mod? Back to Alteration."],
  ["Vaal Orb", "Got both? Vaal Orb. Still blue (about half the time) = done. Turned rare or unique = ruined, make another."],
];
const RING_CRAFT: Step[] = [
  ["Helical Ring", "Buy a Helical Ring base, item level 84+ (about 4d)."],
  ["Orb of Scouring", "Orb of Scouring to wipe it."],
  ["Deafening Essence of Scorn", "Deafening Essence of Scorn (about 16c) again and again. It always adds crit multi. Stop when cast speed rolls too (or life, for a cheap ring)."],
  ["Chaos Orb", "Bench craft the gap: life into the empty prefix, or Strength / a chaos-resistance hybrid into the last suffix."],
  ["Divine Orb", "Budget 10-15d. Not done by then? Buy one instead (80-100d with cast speed)."],
];
const AMULET_CRAFT: Step[] = [
  ["Simplex Amulet", "Buy a Simplex Amulet base (about 4d; plain item level 84+ ones 10-30d)."],
  ["Orb of Scouring", "Orb of Scouring to wipe it."],
  ["Deafening Essence of Scorn", "Deafening Essence of Scorn until LIFE is the prefix. Crit multi comes out around 70-82%."],
  ["Prismatic Oil", "Anoint it with Force of Darkness (next item)."],
  ["Divine Orb", "Budget 10-15d. Not done? Buy one (about 80d for 100%+ crit and 350+ life)."],
];
const NEG_WARN = "These Heist bases often show NEGATIVE mods on trade (like -139 Strength). I could not find out why. Try 5 essences first and stop if negatives keep appearing.";

const SEBK: Guide = {
  id: "sebk-fireball",
  name: "SebK Fireball swap",
  intro: "Keep playing NerfDis. Tick things off as they land in your SebK stash tab, in this order. When phases A, B and C are all ticked " +
    "(the baseline, about 210 divines), respec and swap. In My build, follow \"Step 2: + Greater Spell Echo\".",
  source: "SebK's PoB (pobb.in/XV1WIKD4z8pC), every choice checked in Path of Building. Prices from trade, 29 Nov.",
  phases: [
    { id: "A", title: "Phase A", sub: "Craft now, while playing NerfDis", base: true,
      note: "Cheap to do bit by bit. The magic jewels are where crafting saves the most (about 35d).",
      groups: [
        { name: "Corrupted magic jewels (they must stay blue)", items: [
          { id: "cobalt", icon: "Cobalt Jewel", name: "Cobalt Jewel", kind: "magic", n: 5, cost: "a few c each", div: 0.05,
            what: "5-7% increased maximum Life + 12-15% Critical Strike Multiplier for Spell Damage, corrupted", how: JEWEL_CRAFT,
            note: "Corrupted bonus lines are worth about 3% together. Do not chase them.",
            find: "cobalt magic maximum life multiplier spell corrupted" },
          { id: "crimson", icon: "Crimson Jewel", name: "Crimson Jewel", kind: "magic", n: 3, cost: "a few c each", div: 0.05,
            what: "5-7% increased maximum Life + 12-15% Critical Strike Multiplier with Elemental Skills, corrupted", how: JEWEL_CRAFT,
            find: "crimson magic maximum life multiplier elemental corrupted" },
        ] },
        { name: "Cluster jewels (buy: crafting is not cheaper)", items: [
          { id: "lc-spell", icon: "Large Cluster Jewel", name: "Large Cluster: Spell Damage", kind: "rare", cost: "~20c", div: 0.1,
            what: "8 passives, with Mage Hunter. Without this jewel damage drops ~23%.", find: "large cluster spell mage hunter",
            buy: [{"label":"Large cluster, Mage Hunter","q":{"type":"Large Cluster Jewel","stats":[{"type":"and","filters":[{"id":"enchant.stat_3948993189","value":{"option":10}},{"id":"enchant.stat_3086156145","value":{"min":8,"max":8}},{"id":"explicit.stat_2118664144"}]}]}}] },
          { id: "lc-chaos", icon: "Large Cluster Jewel", name: "Large Cluster: Chaos Damage", kind: "rare", cost: "~12d", div: 12,
            what: "Overwhelming Malice + Touch of Cruelty + Unholy Grace", find: "large cluster overwhelming malice cruelty unholy grace",
            buy: [{"label":"Large chaos cluster","q":{"type":"Large Cluster Jewel","stats":[{"type":"and","filters":[{"id":"enchant.stat_3948993189","value":{"option":16}},{"id":"explicit.stat_770408103"},{"id":"explicit.stat_2780712583"},{"id":"explicit.stat_4186213466"}]}]}}] },
          { id: "mc-area", icon: "Medium Cluster Jewel", name: "Medium Cluster: Area Damage", kind: "rare", n: 4, cost: "~3-4d each", div: 3.5,
            what: "4 passives, Assert Dominance + Towering Threat", find: "medium cluster assert dominance towering threat",
            buy: [{"label":"Medium area cluster","q":{"type":"Medium Cluster Jewel","stats":[{"type":"and","filters":[{"id":"enchant.stat_3948993189","value":{"option":31}},{"id":"enchant.stat_3086156145","value":{"min":4,"max":4}},{"id":"explicit.stat_4222265138"},{"id":"explicit.stat_3536778624"}]}]}}] },
        ] },
        { name: "Gems", items: [
          { id: "enlighten", icon: "Enlighten Support", name: "Enlighten, level 4", kind: "gem", cost: "~7d", div: 7,
            what: "For the auras in the helmet", find: "enlighten support", level: 4 },
          { id: "gems", icon: "Fireball", name: "The other gems", kind: "gem", cost: "cheap", div: 1, buy: [],
            what: "Hover a gem to see what it does.", gemList: ["Fireball", "Pinpoint", "Overloaded Intensity", "Sacrifice", "Increased Area of Effect", "Spell Echo", "Faster Casting", "Frostblink of Wintry Blast", "Lifetap", "Flesh and Stone", "Purity of Elements", "Tempest Shield", "Despair", "Pact of Beidat", "Enhance", "Immortal Call", "Convocation", "Automation", "Meat Shield", "Raise Spectre x2", "Minion Life", "Animate Guardian"] },
        ] },
      ] },
    { id: "B", title: "Phase B", sub: "Cheap uniques and basic gear, ~25d", base: true,
      note: "Leave the claw till late if you can: prices keep falling (it dropped about 75% in a week).",
      groups: [
        { name: "Uniques", items: [
          { id: "claw", icon: "The Covetous Dark", name: "The Covetous Dark", kind: "unique", cost: "~25d", div: 25,
            what: "\"Skills fire an additional Projectile\" + \"Gain a random Shrine Buff … when you Blind\"",
            find: "covetous dark additional projectile shrine" },
          { id: "apostate", icon: "The Apostate", name: "The Apostate", kind: "unique", cost: "~4d", div: 4,
            what: "NOT corrupted. The corrupted +2 AoE one costs ~150d for ~6% damage.", find: "the apostate" },
          { id: "gull", icon: "The Gull", name: "The Gull", kind: "unique", cost: "~1d", div: 1, what: "45%+ shrine effect roll if cheap", find: "the gull" },
          { id: "rathpith", icon: "Rathpith Globe", name: "Rathpith Globe", kind: "unique", cost: "cheap", div: 0.2, what: "The life-to-damage engine", find: "rathpith globe" },
          { id: "dissolution", icon: "Dissolution of the Flesh", name: "Dissolution of the Flesh", kind: "unique", cost: "~1d", div: 1,
            what: "30% more maximum life", find: "dissolution of the flesh" },
          { id: "adorned", icon: "The Adorned", name: "The Adorned", kind: "unique", cost: "~1d", div: 1,
            what: "75-89% roll. The 90%+ ones are ~47d for only ~5% more damage.", find: "the adorned" },
          { id: "inspired", icon: "Inspired Learning", name: "Foulborn Inspired Learning", kind: "unique", n: 2, cost: "~4d each", div: 4,
            what: "Steals rare monster mods while mapping", find: "inspired learning" },
          { id: "screams", icon: "Screams of the Desiccated", name: "Screams of the Desiccated", kind: "unique", cost: "~0.5d", div: 0.5,
            what: "MASSIVE version. The version is fixed on the belt, so buy the right one.", find: "screams desiccated" },
          { id: "jars", icon: "The Writhing Jar", name: "The Writhing Jar", kind: "unique", n: 5, cost: "cheap", div: 0.02, what: "All five flasks", find: "writhing jar" },
        ] },
        { name: "Wickerman parts", items: [
          { id: "w-head", icon: "Shaper's Head", name: "Shaper's Head", kind: "normal", cost: "~0.6d", div: 0.6, what: "Head", find: "shaper's head" },
          { id: "w-body", icon: "Corrupted Carapace", name: "Greater Corrupted Carapace", kind: "normal", cost: "~2d", div: 2, what: "Torso", find: "greater corrupted carapace" },
          { id: "w-arm", icon: "Desert Sword", name: "Desert Sword", kind: "normal", cost: "~2d", div: 2, what: "Arm", find: "desert sword" },
          { id: "w-leg", icon: "Skeleton Wheel", name: "Skeleton Wheel", kind: "normal", cost: "~1c", div: 0.01, what: "Leg", find: "skeleton wheel" },
        ] },
        { name: "Gloves and boots", items: [
          { id: "gloves", icon: "Warlock Gloves", name: "Gloves", kind: "rare", cost: "~10c", div: 0.05, what: "Life + 40+ Dexterity + resistances. The claw needs 113 Dexterity.",
            buy: [{"label":"Gloves","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.gloves"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":50}},{"id":"pseudo.pseudo_total_dexterity","value":{"min":40}},{"id":"pseudo.pseudo_total_elemental_resistance","value":{"min":40}}]}]}}] },
          { id: "boots", icon: "Warlock Boots", name: "Boots", kind: "rare", cost: "a few c", div: 0.03, what: "Life + 25%+ movement speed + resistances",
            buy: [{"label":"Boots","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.boots"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":50}},{"id":"pseudo.pseudo_increased_movement_speed","value":{"min":25}},{"id":"pseudo.pseudo_total_elemental_resistance","value":{"min":40}}]}]}}] },
        ] },
      ] },
    { id: "C", title: "Phase C", sub: "Rings, amulet, Greater Spell Echo, ~130d", base: true,
      after: "Baseline reached: swap. Everything above is in your stash, so respec and swap. Gladiator is a Duelist ascendancy like your Cyclone " +
        "Slayer (DooDooDooDooDoo), so that character can be converted. In My build, follow \"Step 2: + Greater Spell Echo\".",
      groups: [
        { name: "Jewellery", items: [
          { id: "rings", icon: "Helical Ring", name: "Helical Ring", kind: "rare", n: 3, cost: "~10-20d each", div: 15,
            what: "Life 90+ and crit multi 30%+. One of them with chaos resistance.", how: RING_CRAFT, warn: NEG_WARN,
            find: "helical ring maximum life multiplier" },
          { id: "amu-cheap", icon: "Onyx Amulet", name: "Amulet (for now)", kind: "rare", cost: "~1d", div: 1, what: "Any amulet with life + crit multi",
            buy: [{"label":"Amulet","q":{"filters":{"type_filters":{"filters":{"category":{"option":"accessory.amulet"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":70}},{"id":"pseudo.pseudo_global_critical_strike_multiplier","value":{"min":25}}]}]}}] },
        ] },
        { name: "The big one", items: [
          { id: "gse", icon: "Greater Spell Echo Support", name: "Greater Spell Echo", kind: "gem", cost: "~80d", div: 80,
            what: "Best value of the whole build: ~1.7x damage. Goes in the Fireball link.", find: "greater spell echo" },
        ] },
      ] },
    { id: "S3", title: "Step 3", sub: "After the swap, ~110d", groups: [{ items: [
      { id: "kalandra", icon: "Kalandra's Touch", name: "Kalandra's Touch", kind: "unique", cost: "~17d", div: 17, what: "Replaces ring 2. It copies ring 1.", find: "kalandra's touch" },
      { id: "simplex", icon: "Simplex Amulet", name: "Simplex Amulet", kind: "rare", cost: "~80d or craft", div: 80,
        what: "Life + 100%+ crit multi", how: AMULET_CRAFT, warn: NEG_WARN, find: "simplex amulet maximum life multiplier" },
      { id: "anoint", icon: "Prismatic Oil", name: "Anoint: Force of Darkness", kind: "currency", cost: "~10d", div: 10,
        what: "1 Prismatic Oil + 2 Opalescent Oil on the amulet. +13% damage in PoB.",
        buy: [{"label":"Prismatic Oil","ex":"prismatic-oil"},{"label":"Opalescent Oil","ex":"opalescent-oil"}] },
    ] }] },
    { id: "S4", title: "Step 4", sub: "~80-160d", groups: [{ items: [
      { id: "cs-rings", icon: "Helical Ring", name: "Helical Ring with cast speed", kind: "rare", n: 2, cost: "~80-100d each or craft", div: 90,
        what: "Life + crit multi + CAST SPEED. One with chaos resistance. Biggest single jump: ~1.7x damage.", how: RING_CRAFT, warn: NEG_WARN,
        find: "helical ring maximum life multiplier cast speed" },
      { id: "fire1", icon: "Chaos Orb", name: "+1% fire resistance", kind: "currency", cost: "cheap", div: 0, what: "Fire resistance ends 1% short at this step",
        buy: [] },
    ] }] },
    { id: "S5", title: "Step 5", sub: "~245d", groups: [{ items: [
      { id: "voices", icon: "Voices", name: "Voices", kind: "unique", cost: "~245d", div: 245, what: "The 3-passive version", find: "voices" },
      { id: "cobalt-v", icon: "Cobalt Jewel", name: "Three more magic jewels", kind: "magic", n: 3, cost: "a few c each", div: 0.05,
        what: "For the Voices sockets. Same recipe as phase A.", how: JEWEL_CRAFT },
    ] }] },
    { id: "S6", title: "Step 6", sub: "The giga piece, ~1150d", groups: [{ items: [
      { id: "echoing", icon: "Screams of the Desiccated", name: "Screams of the Desiccated", kind: "unique", cost: "~1150d", div: 1150,
        what: "ECHOING version. About 2x casts, but ~2,800 less life than Massive." },
    ] }] },
  ],
};

// Crouching Tuna's Flame Link aura bot Luminary (3.30): his video (youtu.be/LmPlhW97buY) and Maxroll planner yv3bhk0g
// (profiles "Omni Merc" and "Mageblood/HH"). Prices: poe.ninja and live trade searches, Covens, 30 Nov 2026 (1 div = ~145c).
const HELM_CRAFT: Step[] = [
  ["Lich's Circlet", "An energy shield helmet base, item level 84+ (he uses a Lich's Circlet)."],
  ["Deafening Essence of Loathing", "Deafening Essence of Loathing until it has the top % energy shield or top flat energy shield line."],
  ["Fracturing Orb", "Fracturing Orb when it has 4 mods: about a 50/50 to lock in the ES (still sells for ~9-10d) or the reservation efficiency (the jackpot: those sell for 40d+)."],
  ["Corroded Fossil", "Suffixes with fossils: Corroded (no elemental res), Glyphic (the +2 aura gems line) and Faceted (+1 Strength / Intelligence gems)."],
  ["Eldritch Chaos Orb", "Easy finish: Eldritch Chaos Orb with an Ember to reroll the prefixes until top ES, block mana on the bench, Foulborn Exalt, bench-craft +1 AoE gems. He says +1 instead of +2 is fine and saves a lot."],
];
const BODY_CRAFT: Step[] = [
  ["Vaal Regalia", "An energy shield body with a fractured % ES, flat ES or hybrid ES line, item level 84+."],
  ["Deafening Essence of Loathing", "Deafening Essence of Loathing until the energy shield is good."],
  ["Foulborn Exalted Orb", "Block mana on the bench, then Foulborn Exalts to fill the prefixes. Keep a suffix open if you can (he likes the ES regen craft)."],
  ["Greater Eldritch Ember", "The implicit: \"increased effect of Non-Curse Auras\" (his is 14%) from Eldritch Embers / Ichors. Resistances don't matter."],
];
const MERC_HANDS_CRAFT: Step[] = [
  ["Fracturing Orb", "Get a base with a FRACTURED abyssal socket: Fractured Fossil + Hollow Fossil (about 1 in 4-5 tries), or a Fracturing Orb. He spent 60d trying and gave up: buying one is about 20d."],
  ["Deafening Essence of Envy", "Essence of Envy (chaos res) until it also rolls an attribute (Dexterity goes to 60)."],
  ["Veiled Chaos Orb", "Gloves: bench \"suffixes cannot be changed\", Veiled Chaos Orb, and get physical-to-fire/lightning conversion (Harvest can change the element). Boots: chance to gain Onslaught on kill (not needed if you keep Ceinture of Benevolence)."],
  ["Murderous Eye Jewel", "An abyss jewel in the socket gives the Mercenary phasing on kill, so he doesn't get stuck on walls. One socket is the must-have."],
];
const TUNA: Guide = {
  id: "tuna-flamelink",
  name: "Flame Link aura bot",
  intro: "Crouching Tuna's Luminary: you are the support, your Mercenary carries two Covetous Dark claws and does the killing. " +
    "The Flame Link (or Arcane Link) to him gives his claws huge flat fire damage, and every claw hit gets it (Destructive Link only buffs one claw). " +
    "Your Luminary PeeOhEe may already have some of this from Ruetoo's guide: tick what you own. " +
    "Baseline (phases 1-2) = the \"Omni Merc\" version in his planner. Then Headhunter on the Mercenary (he says get it BEFORE Mageblood), then Mageblood. " +
    "His build uses Chaos Inoculation, so life doesn't matter.",
  source: "Crouching Tuna's video (youtu.be/LmPlhW97buY) and Maxroll planner (maxroll.gg/poe/planner/yv3bhk0g, PoB maxroll.gg/poe/pob/4bkyo033). " +
    "Prices from poe.ninja and live trade searches, Covens, 30 Nov.",
  phases: [
    { id: "you", title: "Phase 1", sub: "Your gear: the aura bot", base: true,
      note: "Most uniques here are a few chaos. The money is in the gems, tattoos and a few jewels.",
      groups: [
        { name: "Uniques", items: [
          { id: "seer", icon: "The Dark Seer", name: "The Dark Seer", kind: "unique", cost: "~70c", div: 0.5, what: "Weapon: +2 spell gems, blind gives Malediction", find: "the dark seer" },
          { id: "aegis", icon: "Aegis Aurora", name: "Aegis Aurora", kind: "unique", cost: "~20d with +2 (plain ~30c)", div: 20,
            what: "Shield. The corrupted \"+2 to level of socketed duration gems\" = +2 Flame Link, which is where the damage comes from. A plain one (~30c) works to start.", find: "aegis aurora",
            buy: [{ label: "Aegis Aurora, +2 duration", q: { name: "Aegis Aurora", type: "Champion Kite Shield", stats: [{ type: "and", filters: [{ id: "implicit.stat_2115168758", value: { min: 2 } }] }] } }] },
          { id: "phrecia", icon: "The Hand of Phrecia", name: "The Hand of Phrecia", kind: "unique", cost: "~8c", div: 0.06,
            what: "Gloves: 39% more aura effect on you and your link target. \"Just too OP\" (but your Animate Guardian gets no auras unless linked).", find: "hand of phrecia" },
          { id: "zana", icon: "Zana's Ingenuity", name: "Zana's Ingenuity", kind: "unique", cost: "~40c", div: 0.3,
            what: "Ring: your elemental res can't be penetrated, and you dodge chained projectiles", find: "zana's ingenuity" },
          { id: "ventor", icon: "Ventor's Gamble", name: "Ventor's Gamble", kind: "unique", cost: "a few c", div: 0.02,
            what: "Ring: mostly for 13-15% mana reservation efficiency, plus resistances", find: "ventor's gamble",
            buy: [{ label: "Ventor's Gamble, 13%+ reservation", q: { name: "Ventor's Gamble", type: "Gold Ring", stats: [{ type: "and", filters: [{ id: "explicit.stat_4237190083", value: { min: 13 } }] }] } }] },
          { id: "bubonic", icon: "Bubonic Trail", name: "Bubonic Trail (2 jewel sockets)", kind: "unique", cost: "~4d", div: 4,
            what: "Boots: 24% reservation efficiency with a unique abyss jewel in. Triggers Death Walk.", find: "bubonic trail",
            buy: [{ label: "Bubonic Trail, 2 sockets", q: { name: "Bubonic Trail", type: "Murder Boots", stats: [{ type: "and", filters: [{ id: "explicit.stat_3527617737", value: { min: 2 } }] }] } }] },
          { id: "tecrod", icon: "Tecrod's Gaze", name: "Tecrod's Gaze", kind: "unique", cost: "~40c", div: 0.3,
            what: "The unique abyss jewel for the boots (any unique works). Best with an \"avoid being stunned\" implicit.", find: "tecrod's gaze" },
          { id: "abyss-es", icon: "Murderous Eye Jewel", name: "Abyss jewel: flat energy shield", kind: "magic", cost: "a few c", div: 0.05,
            what: "The boots' second socket: +40 max energy shield (his also has armour if you haven't killed recently)",
            buy: [{"label":"Magic abyss jewel, energy shield","q":{"filters":{"type_filters":{"filters":{"category":{"option":"jewel.abyss"},"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_energy_shield","value":{"min":35}}]}]}}] },
          { id: "ceinture", icon: "Ceinture of Benevolence", name: "Ceinture of Benevolence", kind: "unique", cost: "~2c", div: 0.01,
            what: "Belt (until Mageblood): your flasks also apply to your Mercenary", find: "ceinture of benevolence" },
        ] },
        { name: "Rares (craft or buy)", items: [
          { id: "helm", icon: "Lich's Circlet", name: "Helmet: +2 aura gems", kind: "rare", cost: "~4-8d (40d+ with reservation)", div: 6,
            what: "Energy shield, +2 socketed aura gems, + Strength or Intelligence gems. Wrath + Anger + Generosity + Enlighten go in it.", how: HELM_CRAFT,
            find: "level of socketed aura gems",
            buy: [{ label: "Helmet +2 aura, 300 ES", q: { filters: { type_filters: { filters: { category: { option: "armour.helmet" } } }, armour_filters: { filters: { es: { min: 300 } } } }, stats: [{ type: "and", filters: [{ id: "explicit.stat_2452998583", value: { min: 2 } }] }] } }] },
          { id: "body", icon: "Vaal Regalia", name: "Body: aura effect implicit", kind: "rare", cost: "~1d+", div: 1.5,
            what: "High energy shield + \"increased effect of Non-Curse Auras\" implicit", how: BODY_CRAFT,
            buy: [{ label: "Body 12%+ aura implicit, 600 ES", q: { filters: { type_filters: { filters: { category: { option: "armour.chest" } } }, armour_filters: { filters: { es: { min: 600 } } } }, stats: [{ type: "and", filters: [{ id: "implicit.stat_1880071428", value: { min: 12 } }] }] } }] },
          { id: "amulet", icon: "Replica Dragonfang's Flight", name: "Replica Dragonfang's Flight, +3 Flame Link", kind: "unique", cost: "~15-20d for +3", div: 15,
            what: "Amulet. +1 / +2 Flame Link ones are far cheaper, or a rare with +1 all gems / +2 fire gems (his first one). A good corruption is a bonus.", find: "replica dragonfang's flight",
            buy: [{ label: "Replica Dragonfang +3 Flame Link", q: { name: "Replica Dragonfang's Flight", type: "Onyx Amulet", stats: [{ type: "and", filters: [{ id: "explicit.indexable_skill_263", value: { min: 3 } }] }] } }] },
        ] },
        { name: "Flasks", items: [
          { id: "rumi", icon: "Rumi's Concoction", name: "Rumi's Concoction", kind: "unique", cost: "~5c", div: 0.03, what: "Block", find: "rumi's concoction" },
          { id: "flasks", icon: "Sapphire Flask", name: "Magic utility flasks", kind: "magic", n: 4, cost: "a few c each", div: 0.03,
            what: "\"Used when charges reach full\" enchant + charges when hit. One with reduced curse effect, one with life regen, one armour, one movement speed. His Sapphire flask + the Mercenary's Purity of Ice puts you at 90% max cold res.",
            buy: [{"label":"Curse flask","q":{"filters":{"type_filters":{"filters":{"category":{"option":"flask"},"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1582728645"},{"id":"explicit.stat_4265534424"}]}]}},{"label":"Regen flask","q":{"filters":{"type_filters":{"filters":{"category":{"option":"flask"},"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1582728645"}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_871270154"},{"id":"crafted.stat_871270154"}]}]}},{"label":"Armour flask","q":{"filters":{"type_filters":{"filters":{"category":{"option":"flask"},"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1582728645"},{"id":"explicit.stat_1693613464"}]}]}},{"label":"Speed flask","q":{"filters":{"type_filters":{"filters":{"category":{"option":"flask"},"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1582728645"}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_3182498570"},{"id":"crafted.stat_3182498570"}]}]}}] },
        ] },
        { name: "Jewels", items: [
          { id: "watcher", icon: "Watcher's Eye", name: "Watcher's Eye: phasing with Haste", kind: "unique", cost: "~1d (~50d with Determination too)", div: 1,
            what: "\"You have Phasing while affected by Haste\" (he says it's mandatory). His also has Determination physical damage reduction: only 7 of those for sale, from 50d.", find: "watcher's eye phasing haste",
            buy: [{ label: "Watcher's Eye, Haste phasing", q: { name: "Watcher's Eye", type: "Prismatic Jewel", stats: [{ type: "and", filters: [{ id: "explicit.stat_1346311588" }] }] } },
              { label: "+ Determination too", q: { name: "Watcher's Eye", type: "Prismatic Jewel", stats: [{ type: "and", filters: [{ id: "explicit.stat_1873457881" }, { id: "explicit.stat_1346311588" }] }] } }] },
          { id: "hubris", icon: "Elegant Hubris", name: "Elegant Hubris, Caspiro, 4891", kind: "unique", cost: "none for sale 30 Nov", div: 3,
            what: "Timeless jewel: the tree is built around its nodes (the tattoos go on them). This exact number had no listings on 30 Nov: check Buy again, or ask in his Discord.", find: "elegant hubris",
            buy: [{ label: "Elegant Hubris 4891", q: { name: "Elegant Hubris", type: "Timeless Jewel", stats: [{ type: "and", filters: [{ id: "explicit.pseudo_timeless_jewel_caspiro", value: { min: 4891, max: 4891 } }] }] } }] },
          { id: "ie", icon: "Impossible Escape", name: "Impossible Escape: Vaal Pact", kind: "unique", cost: "~20c", div: 0.15,
            what: "Lets the tree take nodes around Vaal Pact. He calls it greedy (it was 60-100d when he recorded; 20c on trade 30 Nov).", find: "impossible escape vaal pact",
            buy: [{ label: "Impossible Escape, Vaal Pact", q: { name: "Impossible Escape", type: "Viridian Jewel", stats: [{ type: "and", filters: [{ id: "explicit.stat_2422708892", value: { option: 10808 } }] }] } }] },
          { id: "instinct", icon: "Unnatural Instinct", name: "Unnatural Instinct", kind: "unique", cost: "~6d", div: 6, what: "", find: "unnatural instinct" },
          { id: "meek", icon: "Might of the Meek", name: "Might of the Meek", kind: "unique", cost: "~18c", div: 0.12,
            what: "Best with a corrupted \"cannot be inflicted with Corrupted Blood\" implicit (needed once Mageblood takes your jewel slots)", find: "might of the meek" },
          { id: "leap", icon: "Intuitive Leap", name: "Intuitive Leap", kind: "unique", cost: "~25c", div: 0.17, what: "", find: "intuitive leap" },
          { id: "lom", icon: "The Light of Meaning", name: "The Light of Meaning (energy shield)", kind: "unique", cost: "~10c", div: 0.1, what: "The maximum energy shield version", find: "light of meaning" },
          { id: "small", icon: "Small Cluster Jewel", name: "Small clusters: reservation efficiency + energy shield", kind: "rare", n: 2, cost: "cheap", div: 0.3,
            what: "\"Reservation efficiency\" small clusters with energy shield on the small passives", find: "small cluster jewel energy shield",
            buy: [{"label":"Small cluster, reservation + ES","q":{"type":"Small Cluster Jewel","stats":[{"type":"and","filters":[{"id":"enchant.stat_3948993189","value":{"option":54}},{"id":"explicit.stat_2643685329"}]}]}}] },
        ] },
        { name: "Tattoos (on the Elegant Hubris nodes)", items: [
          { id: "t-hinekora", icon: "Tattoo of the Hinekora Warrior", name: "Tattoo of the Hinekora Warrior", kind: "currency", n: 21, cost: "~39c each", div: 0.27, what: "3% max energy shield each", find: "hinekora warrior",
            buy: [{"label":"Tattoo of the Hinekora Warrior","ex":"tattoo-of-the-hinekora-warrior"}] },
          { id: "t-ngamahu", icon: "Tattoo of the Ngamahu Firewalker", name: "Tattoo of the Ngamahu Firewalker", kind: "currency", n: 5, cost: "~154c each", div: 1.07, what: "+6% fire res each", find: "ngamahu firewalker",
            buy: [{"label":"Tattoo of the Ngamahu Firewalker","ex":"tattoo-of-the-ngamahu-firewalker"}] },
          { id: "t-tasalio", icon: "Tattoo of the Tasalio Tideshifter", name: "Tattoo of the Tasalio Tideshifter", kind: "currency", n: 7, cost: "~9c each", div: 0.06, what: "10% avoid stun each: stop when your Defence tab says 100%", find: "tasalio tideshifter",
            buy: [{"label":"Tattoo of the Tasalio Tideshifter","ex":"tattoo-of-the-tasalio-tideshifter"}] },
          { id: "t-kitava", icon: "Tattoo of the Kitava Blood Drinker", name: "Tattoo of the Kitava Blood Drinker", kind: "currency", cost: "~2c", div: 0.01, what: "", find: "kitava blood drinker",
            buy: [{"label":"Tattoo of the Kitava Blood Drinker","ex":"tattoo-of-the-kitava-blood-drinker"}] },
          { id: "t-treachery", icon: "Runegraft of Treachery", name: "Runegraft of Treachery", kind: "currency", cost: "not priced", div: 0.5, what: "15% increased reservation efficiency. None listed as single items on 30 Nov: look for it on the bulk exchange (currency tab).", find: "runegraft of treachery",
            buy: [{"label":"Runegraft of Treachery","ex":"runegraft-of-treachery"}] },
        ] },
        { name: "Gems", items: [
          { id: "enlighten", icon: "Enlighten Support", name: "Enlighten, level 4", kind: "gem", n: 2, cost: "~7d each", div: 7.3, level: 4,
            what: "One with the helmet auras, one with the body armour auras", find: "enlighten support" },
          { id: "empower", icon: "Empower Support", name: "Empower, level 4", kind: "gem", cost: "~8d", div: 7.8, level: 4, what: "With Flame Link in the shield", find: "empower support" },
          { id: "flamelink", icon: "Flame Link", name: "Flame Link, level 21", kind: "gem", cost: "cheap", div: 0.05, level: 21, what: "The whole build. 20/20 is fine to start.", find: "flame link" },
          { id: "wrath", icon: "Wrath", name: "Wrath, level 21", kind: "gem", cost: "~1.5d", div: 1.5, level: 21, what: "", find: "wrath" },
          { id: "auras21", icon: "Anger", name: "Anger, Discipline, Precision, level 21", kind: "gem", n: 3, cost: "~0.3-1.6d each", div: 1,
            what: "21/20 corrupted where you can. 20/20 works.",
            buy: [{ label: "Anger 21", q: { type: "Anger", filters: { misc_filters: { filters: { gem_level: { min: 21 } } } } } }, { label: "Discipline 21", q: { type: "Discipline", filters: { misc_filters: { filters: { gem_level: { min: 21 } } } } } }, { label: "Precision 21", q: { type: "Precision", filters: { misc_filters: { filters: { gem_level: { min: 21 } } } } } }] },
          { id: "gems", icon: "Determination", name: "The other gems", kind: "gem", cost: "cheap", div: 0.5, buy: [],
            what: "Companionship at level 3 (~0.5d). Hover a gem to see what it does.", gemList: ["Generosity", "Determination", "Vaal Haste", "Purity of Elements", "Tempest Shield", "Assassin's Mark", "Shield Charge", "Faster Attacks", "Frostblink", "Vaal Smite", "Meat Shield", "Companionship", "Minion Life", "Animate Guardian"] },
        ] },
      ] },
    { id: "merc", title: "Phase 2", sub: "The Mercenary: two claws and Crystallised Omniscience", base: true,
      note: "A Combatant-type Mercenary using Frost Blades or Static Strike, with Chain and Elemental Damage with Attacks. " +
        "He needs chaos resistance of at least 0. His elemental resistances come from your Purity of Elements and his own Purity of Ice.",
      after: "Baseline reached: this is Tuna's \"Omni Merc\" version. Next: Headhunter on the Mercenary.",
      groups: [
        { name: "Weapons and uniques", items: [
          { id: "claws", icon: "The Covetous Dark", name: "The Covetous Dark", kind: "unique", n: 2, cost: "~14.5d each", div: 14.5,
            what: "\"The thing of this league\". Enchant attack speed into them if you can.", find: "covetous dark" },
          { id: "bsc", icon: "Black Sun Crest", name: "Black Sun Crest", kind: "unique", cost: "a few c", div: 0.05,
            what: "Helmet: % to all attributes, feeds Omniscience. Any helmet works; Black Sun Crest is best.", find: "black sun crest" },
          { id: "omni", icon: "Crystallised Omniscience", name: "Crystallised Omniscience", kind: "unique", cost: "~25c", div: 0.2,
            what: "Amulet: all his attributes become penetration and resistance, so his other gear is stacked with attributes. A plain one: Tuna's \"+1 curse\" corruption is 900d+ (see the last phase).", find: "crystallised omniscience" },
          { id: "soulthirst", icon: "Soulthirst", name: "Soulthirst", kind: "unique", cost: "~3c", div: 0.02, what: "Belt until Headhunter", find: "soulthirst" },
        ] },
        { name: "Rares", items: [
          { id: "m-body", icon: "Full Wyrmscale", name: "Body: explode + frenzy on hit", kind: "rare", cost: "~3-8d", div: 6,
            what: "\"Enemies you kill have a chance to explode\" + frenzy charge on hit, with Dexterity. Awakener's Orb the two mods together. Shrines make the explosions huge.",
            buy: [{ label: "Body explode + frenzy", q: { filters: { type_filters: { filters: { category: { option: "armour.chest" } } } }, stats: [{ type: "and", filters: [{ id: "explicit.stat_2323242761" }, { id: "explicit.stat_3295179224" }] }] } }] },
          { id: "m-ring-ew", icon: "Opal Ring", name: "Ring: Elemental Weakness on hit", kind: "rare", cost: "~0.5d with attributes", div: 0.5,
            what: "Curse on hit + attributes (-15% enemy res)",
            buy: [{ label: "Ring, Elemental Weakness on hit", q: { filters: { type_filters: { filters: { category: { option: "accessory.ring" } } } }, stats: [{ type: "and", filters: [{ id: "explicit.stat_2028847114" }] }] } }] },
          { id: "m-ring-omni", icon: "Amethyst Ring", name: "Ring: attributes + elemental attack damage", kind: "rare", cost: "~4-8d", div: 5,
            what: "40+ Str, Dex and Int and elemental damage with attacks. Catalyst it for attributes.",
            buy: [{ label: "Omni ring", q: { filters: { type_filters: { filters: { category: { option: "accessory.ring" } } } }, stats: [{ type: "and", filters: [{ id: "pseudo.pseudo_increased_elemental_damage_with_attack_skills", value: { min: 30 } }, { id: "pseudo.pseudo_total_strength", value: { min: 40 } }, { id: "pseudo.pseudo_total_dexterity", value: { min: 40 } }, { id: "pseudo.pseudo_total_intelligence", value: { min: 40 } }] }] } }] },
          { id: "m-gloves", icon: "Dragonscale Gauntlets", name: "Gloves: fractured abyssal socket", kind: "rare", cost: "~23d", div: 23,
            what: "Chaos res + an attribute + physical conversion. He calls the socket a luxury, but one socket is the must-have (see boots).", how: MERC_HANDS_CRAFT,
            buy: [{ label: "Gloves, fractured abyss socket", q: { filters: { type_filters: { filters: { category: { option: "armour.gloves" } } } }, stats: [{ type: "and", filters: [{ id: "fractured.stat_3527617737" }] }] } }] },
          { id: "m-boots", icon: "Two-Toned Boots", name: "Boots: chaos res + attribute", kind: "rare", cost: "a few c (~23d with the socket)", div: 0.5,
            what: "Chaos res + attribute. One abyss socket (the gloves') is enough to start; a second socket on the boots is ~23d. Onslaught on kill is only needed with Mageblood.", how: MERC_HANDS_CRAFT,
            buy: [{ label: "Boots, fractured abyss socket", q: { filters: { type_filters: { filters: { category: { option: "armour.boots" } } } }, stats: [{ type: "and", filters: [{ id: "fractured.stat_3527617737" }] }] } }] },
          { id: "m-abyss", icon: "Murderous Eye Jewel", name: "Abyss jewels for the Mercenary", kind: "rare", n: 2, cost: "cheap", div: 0.3,
            what: "Phasing on kill (the important one), attack speed if you crit recently, crit multi if you killed recently",
            buy: [{"label":"Abyss jewel, phasing on kill","q":{"filters":{"type_filters":{"filters":{"category":{"option":"jewel.abyss"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2918708827"}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_1585344030"},{"id":"explicit.stat_2937483991"}]}]}}] },
        ] },
      ] },
    { id: "ag", title: "Phase 3", sub: "Animate Guardian", groups: [{ items: [
      { id: "kingmaker", icon: "Kingmaker", name: "Kingmaker", kind: "unique", cost: "~30d", div: 30, what: "He calls it absolutely mandatory for the Guardian", find: "kingmaker" },
      { id: "garb", icon: "Garb of the Ephemeral", name: "Garb of the Ephemeral", kind: "unique", cost: "~2d", div: 2, what: "\"Very good\" on the Guardian", find: "garb of the ephemeral" },
    ] }] },
    { id: "hh", title: "Phase 4", sub: "Headhunter on the Mercenary", note: "His top priority once the claws and gear are done: \"night and day\". Mageblood is mostly comfort.",
      groups: [{ items: [
        { id: "headhunter", icon: "Headhunter", name: "Headhunter", kind: "unique", cost: "~190d", div: 190, what: "Replaces Soulthirst on the Mercenary", find: "headhunter" },
      ] }] },
    { id: "mb", title: "Phase 5", sub: "Mageblood (the \"Mageblood/HH\" version)", groups: [{ items: [
      { id: "mageblood", icon: "Mageblood", name: "Mageblood (4 flasks)", kind: "unique", cost: "~280d", div: 280, what: "Replaces Ceinture of Benevolence. Give the Mercenary Onslaught-on-kill boots now.", find: "mageblood" },
      { id: "melding", icon: "Melding of the Flesh", name: "Melding of the Flesh", kind: "unique", cost: "~6d", div: 6, what: "All max res up to your highest (90 with the Mercenary's Purity of Ice)", find: "melding of the flesh" },
      { id: "mb-flasks", icon: "Sapphire Flask", name: "Mageblood flasks: increased effect", kind: "magic", n: 4, cost: "~1d each", div: 1,
        what: "Each 69-70% effect (with the 25% Foulborn line) + reduced duration, plus curse effect / life regen / armour / movement speed",
        buy: [{"label":"Curse flask","q":{"filters":{"type_filters":{"filters":{"category":{"option":"flask"},"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_2448920197","value":{"min":65}},{"id":"explicit.stat_2448920197"},{"id":"explicit.stat_4265534424"}]}]}},{"label":"Regen flask","q":{"filters":{"type_filters":{"filters":{"category":{"option":"flask"},"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_2448920197","value":{"min":65}},{"id":"explicit.stat_2448920197"}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_871270154"},{"id":"crafted.stat_871270154"}]}]}},{"label":"Armour flask","q":{"filters":{"type_filters":{"filters":{"category":{"option":"flask"},"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_2448920197","value":{"min":65}},{"id":"explicit.stat_2448920197"},{"id":"explicit.stat_1693613464"}]}]}},{"label":"Speed flask","q":{"filters":{"type_filters":{"filters":{"category":{"option":"flask"},"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_2448920197","value":{"min":65}},{"id":"explicit.stat_2448920197"}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_3182498570"},{"id":"crafted.stat_3182498570"}]}]}}] },
      { id: "t-ramako", icon: "Tattoo of the Ramako Fleetfoot", name: "Tattoo of the Ramako Fleetfoot", kind: "currency", n: 3, cost: "~68c each", div: 0.47, what: "Movement speed, on the spare tattoo spots", find: "ramako fleetfoot",
        buy: [{"label":"Tattoo of the Ramako Fleetfoot","ex":"tattoo-of-the-ramako-fleetfoot"}] },
    ] }] },
    { id: "extra", title: "Optional", sub: "Extras for later", groups: [{ items: [
      { id: "omni-curse", icon: "Crystallised Omniscience", name: "Omniscience with \"+1 curse\" (Tuna's)", kind: "unique", cost: "900d to 3 mirrors", div: 0,
        what: "Lets the Mercenary curse with Elemental Weakness on hit on top of other curses (-15% enemy res). Only 3 for sale on 30 Nov. Not counted in the totals.",
        buy: [{ label: "Omniscience, +1 curse", q: { name: "Crystallised Omniscience", type: "Onyx Amulet", stats: [{ type: "and", filters: [{ id: "implicit.stat_30642521" }] }] } }] },
      { id: "paradoxica", icon: "Paradoxica", name: "Paradoxica", kind: "unique", n: 2, cost: "~1d each", div: 1,
        what: "Swap the claws for two (attack speed or crit + penetration) when bossing: the claws' single target is weak", find: "paradoxica" },
    ] }] },
  ],
};

/** Trade-search helpers for the EK list. */
const st = (id: string, value?: Record<string, number>) => ({ id, ...(value ? { value } : {}) });
const uq = (name: string, type: string, ...filters: ReturnType<typeof st>[]) =>
  ({ name, type, ...(filters.length ? { stats: [{ type: "and", filters }] } : {}) });
/** Heart of the Well's random mods: the site keeps them under Desecrated or Explicit, so either one counts (23 Dec 2026). */
const heartQ = (stat: string, min: number) => ({ name: "Heart of the Well", type: "Diamond",
  stats: [{ type: "count", value: { min: 1 }, filters: [st(`desecrated.${stat}`, { min }), st(`explicit.${stat}`, { min })] }] });
const rareQ = (category: string, ...filters: ReturnType<typeof st>[]) =>
  ({ filters: { type_filters: { filters: { category: { option: category } } } }, stats: [{ type: "and", filters }] });
const hubris = (seed: number) => uq("Elegant Hubris", "Timeless Jewel", st("explicit.pseudo_timeless_jewel_caspiro", { min: seed, max: seed }));

/** Redvile's EK shrine stacker (Elementalist), his budget tiers from the 3.30 sheet (PoBs updated 25 Nov 2026).
 *  Phase 1 = his Low budget PoB piece by piece; later phases = what each next tier changes (diffed from his PoBs). */
const REDVILE_EK: Guide = {
  id: "redvile-ek",
  name: "Redvile EK shrine",
  intro: "Your level 95 Elementalist already has the class: respec to Redvile's \"EK Low budget\" tree (My build, Redvile EK stages) and buy phase 1. " +
    "Then climb his tiers. Phase 1 is the baseline (about 140 divines at today's prices; Redvile's sheet says 200, but claws dropped). " +
    "Cheapest start: one claw instead of two (he says the build still works, about 20d less) and plain Frostblink.",
  source: "Redvile's build sheet (3.30 tab, PoBs updated 25 Nov): Low pobb.in/0M1bmTSy3DyM, Mid /MjMUkPJPZ2t0, Mid-high /GzJpxEcpU4Jx, High /RJFe8O1A5p74. " +
    "Prices from poe.ninja and live trade searches, Covens, 30 Nov.",
  phases: [
    { id: "setup", title: "Setup", sub: "Before your first map",
      note: "Free, but each one matters.",
      groups: [{ items: [
        { id: "respec", icon: "", md: true, name: "Respec to his \"EK Low budget\" tree (Orbs of Regret)", kind: "normal", cost: "", div: 0,
          what: "My build: add \"Redvile EK shrine stacker (PoB code).txt\" if it isn't there, pick the \"EK Low budget\" stage, follow its tree." },
        { id: "mapmods", icon: "", md: true, name: "Block two map mods", kind: "normal", cost: "", div: 0,
          what: "\"Buffs on Players expire (30-100)% faster\" and \"Players cannot Regenerate Life, Mana or Energy Shield\". These kill this build. Add them to the app's Map check.",
          note: "From the High budget tier only the first, and only for comfort." },
        { id: "spectres", icon: "", md: true, name: "Raise Spectre: Perfect Guardian Turtle + Pain Artist", kind: "normal", cost: "", div: 0,
          what: "Raise them from corpses (the Corpse tab on the exchange sells Perfect ones). From mid-high: Turtle + Tiger." },
        { id: "vclarity", icon: "", md: true, name: "Vaal Clarity for low-mana maps", kind: "normal", cost: "", div: 0, what: "Pop it on maps with reduced mana." },
      ] }] },
    { id: "low", title: "Phase 1", sub: "Low budget: 400% rarity (about 140d)", base: true,
      after: "Baseline done: you're farming. Next is his Mid budget, which is mostly Headhunter.",
      groups: [
        { name: "Weapons and armour", items: [
          { id: "claws", icon: "The Covetous Dark", name: "The Covetous Dark, shrine + extra projectile", kind: "unique", n: 2, cost: "~20d each", div: 20.4,
            what: "The heart of the build: blinding a rare or unique gives you a random shrine for 15 seconds. Get both mods: \"Gain a random Shrine Buff ... when you Blind\" AND \"Skills fire an additional Projectile\". Shrine-only ones are just ~2d cheaper.",
            note: "Super budget: one claw to start (Redvile: \"build op\").", find: "covetous dark shrine",
            buy: [{ label: "Claw: shrine + projectile", q: uq("The Covetous Dark", "Eye Gouger", st("explicit.stat_3653779134"), st("explicit.stat_74338099")) }] },
          { id: "gull", icon: "The Gull", name: "The Gull", kind: "unique", cost: "~120c", div: 0.8, what: "Helmet: makes shrines when you kill", find: "the gull" },
          { id: "blunderbore", icon: "Blunderbore", name: "Blunderbore", kind: "unique", cost: "~9c", div: 0.06, what: "Body: two shrine buffs all the time, and stronger shrines", find: "blunderbore" },
          { id: "asenath", icon: "Asenath's Gentle Touch", name: "Asenath's Gentle Touch", kind: "unique", cost: "~5c", div: 0.03, what: "Gloves: Temporal Chains on hit", find: "asenath's gentle touch" },
          { id: "wondertrap", icon: "Wondertrap", name: "Wondertrap", kind: "unique", cost: "~4c", div: 0.03, what: "Boots: +100% item rarity on low life (Petrified Blood keeps you there)", find: "wondertrap" },
          { id: "marylene", icon: "Marylene's Fallacy", name: "Marylene's Fallacy, anointed Last Rites", kind: "unique", cost: "~10c + anoint", div: 0.2, what: "Amulet. Anoint it with Last Rites.", find: "marylene's fallacy" },
          { id: "lostunity", icon: "Lost Unity", name: "Lost Unity", kind: "unique", cost: "~23d", div: 23, what: "Ring: grants Herald of the Hive", find: "lost unity" },
          { id: "ring", icon: "Two-Stone Ring", name: "Rare ring: life, cast speed, resistances", kind: "rare", cost: "~2-4d", div: 3,
            what: "His: Two-Stone (fire/lightning), +49 life, 11% cast speed, +13% all res, crafted mana cost. Use it to fix your resistances.",
            buy: [{ label: "Ring: life + cast speed", q: rareQ("accessory.ring", st("pseudo.pseudo_total_life", { min: 40 }), st("explicit.stat_2891184298", { min: 8 }), st("pseudo.pseudo_total_elemental_resistance", { min: 50 })) }] },
          { id: "belt", icon: "Cord Belt", name: "Rare belt: life + resistances", kind: "rare", cost: "~1-3d", div: 2,
            what: "His: +115 life, cold and lightning res, crafted fire res, anointed Longshot (needs a belt anoint enchant).",
            buy: [{ label: "Belt: 100 life + res", q: rareQ("accessory.belt", st("pseudo.pseudo_total_life", { min: 100 }), st("pseudo.pseudo_total_elemental_resistance", { min: 70 })) }] },
        ] },
        { name: "Flasks", items: [
          { id: "atziri", icon: "Atziri's Promise", name: "Atziri's Promise", kind: "unique", cost: "~3c", div: 0.02, find: "atziri's promise", what: "" },
          { id: "cinder", icon: "Cinderswallow Urn", name: "Cinderswallow Urn", kind: "unique", cost: "~3d", div: 3, what: "With \"used when charges reach full\"", find: "cinderswallow urn" },
          { id: "magicflasks", icon: "Quartz Flask", name: "Quartz (item rarity), Gold, Quicksilver (curse effect)", kind: "magic", n: 3, cost: "a few c each", div: 0.03,
            what: "His: Quartz with +20-30% rarity, Gold, Quicksilver with reduced curse effect. All with \"used when charges reach full\".",
            buy: [{"label":"Quartz flask","q":{"type":"Quartz Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"}]},{"type":"count","value":{"min":1},"filters":[{"id":"crafted.stat_3251705960","value":{"min":20}},{"id":"explicit.stat_3251705960","value":{"min":20}},{"id":"explicit.stat_1740200922","value":{"min":20}}]}]}},{"label":"Gold flask","q":{"type":"Gold Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"}]}]}},{"label":"Quicksilver flask","q":{"type":"Quicksilver Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_4265534424"}]}]}}] },
        ] },
        { name: "Jewels", items: [
          { id: "hubris", icon: "Elegant Hubris", name: "Elegant Hubris, Caspiro, 26220", kind: "unique", cost: "~45d (5 listed)", div: 45,
            what: "His exact number. A different Elegant Hubris is ~1d but gives different stats: buy this last in the phase.", find: "elegant hubris",
            buy: [{ label: "Elegant Hubris 26220", q: hubris(26220) }] },
          { id: "stormshroud", icon: "Stormshroud", name: "Stormshroud", kind: "unique", cost: "~5d", div: 4.8, what: "Avoid shock counts for all elemental ailments", find: "stormshroud" },
          { id: "inspired", icon: "Inspired Learning", name: "Inspired Learning", kind: "unique", n: 2, cost: "~25c each", div: 0.17,
            what: "Kill rares, steal their mods: the cheap version of Headhunter", find: "inspired learning" },
          { id: "fragility", icon: "Fragility", name: "Fragility", kind: "unique", cost: "~5c", div: 0.03,
            what: "Gets around the Eater altar's \"less recovery per endurance charge\" mod", find: "fragility" },
          { id: "largecl", icon: "Large Cluster Jewel", name: "Large chaos clusters with Unholy Grace", kind: "rare", n: 2, cost: "~5c each", div: 0.04,
            what: "Only Unholy Grace matters (he says buy the cheapest; clusters.poetools.dev finds cheap ones). His also have Touch of Cruelty, Overwhelming Malice / Unwaveringly Evil.",
            buy: [{ label: "Large cluster, Unholy Grace", q: { type: "Large Cluster Jewel", stats: [{ type: "and", filters: [st("explicit.stat_4186213466")] }] } }] },
          { id: "medcl", icon: "Medium Cluster Jewel", name: "Medium herald cluster: Empowered Envoy + Endbringer", kind: "rare", cost: "~1d", div: 1,
            buy: [{ label: "Envoy + Endbringer", q: { type: "Medium Cluster Jewel", stats: [{ type: "and", filters: [st("explicit.stat_2032453153"), st("explicit.stat_2150878631")] }] } }], what: "" },
          { id: "cobalt", icon: "Cobalt Jewel", name: "Cobalt jewels: 6% life + res / mana cost", kind: "rare", n: 2, cost: "cheap", div: 0.1,
            what: "One with 6% life + fire and lightning res, one with 6% life + mana cost efficiency",
            buy: [{"label":"Life + fire/lightning res","q":{"type":"Cobalt Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_983749596","value":{"min":6}},{"id":"explicit.stat_3441501978","value":{"min":10}}]}]}},{"label":"Life + mana cost","q":{"type":"Cobalt Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_983749596","value":{"min":6}},{"id":"explicit.stat_4101445926","value":{"min":10}}]}]}}] },
        ] },
        { name: "Gems", items: [
          { id: "ek", icon: "Ethereal Knives of the Massacre", name: "Ethereal Knives of the Massacre, level 21", kind: "gem", cost: "~1d", div: 1, level: 21, what: "The skill, with Spellblade", find: "ethereal knives of the massacre" },
          { id: "enl4", icon: "Enlighten Support", name: "Enlighten, level 4", kind: "gem", cost: "~7d", div: 7.3, level: 4, what: "Herald stacking needs the reservation", find: "enlighten support" },
          { id: "enl3", icon: "Enlighten Support", name: "Enlighten, level 3", kind: "gem", cost: "~10c", div: 0.07, level: 3, what: "The second one", find: "enlighten support" },
          { id: "frostblink", icon: "Frostblink of Wintry Blast", name: "Frostblink of Wintry Blast", kind: "gem", cost: "~3d (plain Frostblink 1c)", div: 3, what: "Movement. Plain Frostblink to start.", find: "frostblink of wintry blast" },
          { id: "gems", icon: "Herald of Ash", name: "The other gems", kind: "gem", cost: "cheap", div: 0.5, buy: [],
            what: "Hover a gem to see what it does.", gemList: ["Spellblade", "Item Rarity", "Faster Casting x2", "Faster Projectiles", "Petrified Blood", "Arrogance", "Herald of Ash", "Herald of Ice", "Herald of Thunder", "Herald of Purity", "Herald of Agony", "Inspiration", "Arctic Armour", "Summon Stone Golem", "Summon Lightning Golem", "Summon Flame Golem", "Summon Chaos Golem", "Raise Spectre (21)"] },
        ] },
        { name: "Wickerman parts", items: [
          { id: "w-head", icon: "Shaper's Head", name: "Shaper's Head (Shaper's Presence)", kind: "normal", cost: "~45c", div: 0.3, what: "Shaper's Presence for 10s when you kill a rare",
            buy: [{ label: "Shaper's Head", q: { type: "Shaper's Head", stats: [{ type: "and", filters: [st("implicit.stat_1091613629", { min: 1, max: 1 })] }] } }] },
          { id: "w-torso", icon: "Bat's Wings", name: "Greater Bat's Wings", kind: "normal", cost: "~5.7d", div: 5.7, what: "20-30% avoid elemental ailments",
            buy: [{ label: "Greater Bat's Wings", q: { type: "Bat's Wings", stats: [{ type: "and", filters: [st("implicit.stat_3005472710", { min: 20, max: 30 })] }] } }] },
          { id: "w-arm", icon: "Severed Scythe-hand", name: "Severed Scythe-hand", kind: "normal", cost: "~1c", div: 0.01, what: "Recover 5% of life on kill" },
          { id: "w-leg", icon: "Smouldering Leg", name: "Greater Smouldering Leg", kind: "normal", cost: "~1.4d", div: 1.4, what: "8-12% more from your boots (Wondertrap's rarity)",
            buy: [{ label: "Greater Smouldering Leg", q: { term: "Greater Smouldering Leg" } }] },
        ] },
      ] },
    { id: "mid", title: "Phase 2", sub: "Mid budget: + Headhunter (his 450d)",
      note: "Headhunter takes over from the two Inspired Learnings (it steals every mod of every rare you kill). Your rare belt goes.",
      groups: [{ items: [
        { id: "hh", icon: "Headhunter", name: "Headhunter", kind: "unique", cost: "~190d", div: 190, what: "Belt", find: "headhunter" },
        { id: "we", icon: "Watcher's Eye", name: "Watcher's Eye: 4-6% life/ES/mana + Clarity mana cost", kind: "unique", cost: "~25d", div: 25,
          what: "\"Non-Channelling Skills have -# to Total Mana Cost while affected by Clarity\"", find: "watcher's eye clarity",
          buy: [{ label: "Watcher's Eye, Clarity mana cost", q: uq("Watcher's Eye", "Prismatic Jewel", st("explicit.stat_1853636813")) }] },
        { id: "ui", icon: "Unnatural Instinct", name: "Unnatural Instinct", kind: "unique", cost: "~6d", div: 6, what: "", find: "unnatural instinct" },
        { id: "lom", icon: "The Light of Meaning", name: "The Light of Meaning (chaos damage)", kind: "unique", cost: "~10c", div: 0.1, what: "The 6% increased Chaos Damage version", find: "light of meaning chaos" },
        { id: "medcl2", icon: "Medium Cluster Jewel", name: "More herald clusters (Envoy + Endbringer)", kind: "rare", n: 2, cost: "~1d each", div: 1, what: "His mid tree has four, with resistances on the small passives",
          buy: [{ label: "Envoy + Endbringer", q: { type: "Medium Cluster Jewel", stats: [{ type: "and", filters: [st("explicit.stat_2032453153"), st("explicit.stat_2150878631")] }] } }] },
        { id: "hubris-mid", icon: "Elegant Hubris", name: "Elegant Hubris, Caspiro, 89500 (optional)", kind: "unique", cost: "none listed 30 Nov", div: 0,
          what: "His mid tree uses a different seed. None for sale: keep 26220 and follow his tree around it.", buy: [{ label: "Elegant Hubris 89500", q: hubris(89500) }] },
      ] }] },
    { id: "midhigh", title: "Phase 3", sub: "Mid-high: 550% rarity (his 700d+)",
      note: "His order: Progenesis, then the Focused amulet craft, then Aurseize with a Despair implicit, then the explode pieces, then herald tattoos.",
      groups: [
        { name: "In his order", items: [
          { id: "progenesis", icon: "Progenesis", name: "Progenesis", kind: "unique", cost: "~163d", div: 163, what: "Flask: a quarter of every hit's damage comes in slowly. Big tankiness.", find: "progenesis" },
          { id: "amulet", icon: "Focused Amulet", name: "Focused Amulet: cast speed + item rarity, Last Rites", kind: "rare", cost: "craft (or buy)", div: 10,
            how: [["Focused Amulet", "No recipe from Redvile for this one: buy one with cast speed + item rarity, or ask in his Discord. Anoint Last Rites."]],
            what: "His: 36% cast speed, +61% rarity, -15 mana cost, \"100% increased explicit modifier magnitudes\", anointed Last Rites. Replaces Marylene's." },
          { id: "aurseize", icon: "Aurseize", name: "Aurseize with a Despair-on-hit implicit", kind: "unique", cost: "~50d", div: 50,
            what: "Gloves: rarity + all res, curses with Despair. Replaces Asenath's.", find: "aurseize despair",
            buy: [{ label: "Aurseize, Despair implicit", q: uq("Aurseize", "Steelscale Gauntlets", st("implicit.stat_2764915899")) }] },
          { id: "oriath", icon: "Oriath's End", name: "Oriath's End", kind: "unique", cost: "~12d", div: 12, what: "Flask: kills explode", find: "oriath's end" },
        ] },
        { name: "Also in his mid-high PoB", items: [
          { id: "wine", icon: "Wine of the Prophet", name: "Wine of the Prophet", kind: "unique", cost: "~116d", div: 116, what: "Flask: a random divination buff", find: "wine of the prophet" },
          { id: "leheup", icon: "Le Heup of All", name: "Le Heup of All, corrupted with item rarity", kind: "unique", cost: "~1-5d", div: 3,
            what: "Ring: replaces the rare ring. His has a +27% rarity corruption on top.", find: "le heup of all" },
          { id: "forbidden", icon: "Forbidden Flame", name: "Forbidden Flame + Flesh: Void Beacon", kind: "unique", cost: "~111d + ~25d", div: 136,
            what: "A pair: both must say Void Beacon. The Flame half is rare (8 listed).", find: "forbidden void beacon",
            buy: [{ label: "Flame, Void Beacon", q: uq("Forbidden Flame", "Crimson Jewel", st("explicit.stat_1190333629", { option: 27096 })) },
              { label: "Flesh, Void Beacon", q: uq("Forbidden Flesh", "Cobalt Jewel", st("explicit.stat_2460506030", { option: 27096 })) }] },
          { id: "ie-gd", icon: "Impossible Escape", name: "Impossible Escape: Ghost Dance", kind: "unique", cost: "~5d", div: 5, what: "", find: "impossible escape ghost dance",
            buy: [{ label: "Impossible Escape, Ghost Dance", q: uq("Impossible Escape", "Viridian Jewel", st("explicit.stat_2422708892", { option: 35255 })) }] },
          { id: "hubris-mh", icon: "Elegant Hubris", name: "Elegant Hubris, Caspiro, 121020", kind: "unique", cost: "~180d (5 listed)", div: 180,
            what: "His mid-high seed. Only for his exact tree.", buy: [{ label: "Elegant Hubris 121020", q: hubris(121020) }] },
          { id: "maloney", icon: "Maloney's Mechanism", name: "Weapon swap: Maloney's Mechanism + Short Bow", kind: "unique", cost: "~12c", div: 0.1, what: "On weapon swap", find: "maloney's mechanism" },
          { id: "clusters-mh", icon: "Medium Cluster Jewel", name: "Herald clusters with res / regen / speed on the small passives", kind: "rare", n: 4, cost: "~1-3d each", div: 2,
            what: "Same notables, better small passives (res, life regen, attack and cast speed while affected by a Herald).",
            buy: [{"label":"Herald cluster","q":{"type":"Medium Cluster Jewel","stats":[{"type":"and","filters":[{"id":"enchant.stat_3948993189","value":{"option":26}},{"id":"explicit.stat_2032453153"},{"id":"explicit.stat_2150878631"}]},{"type":"count","value":{"min":2},"filters":[{"id":"explicit.stat_2669029667"},{"id":"explicit.stat_1790411851"},{"id":"explicit.stat_2709692542"},{"id":"explicit.stat_2250780084"},{"id":"explicit.stat_3721672021"},{"id":"explicit.stat_3262895685"}]}]}}] },
        ] },
      ] },
    { id: "high", title: "Phase 4", sub: "High budget: 600%+ rarity (his 1500d+)",
      note: "\"Changed quite a bit\": new Aurseize, rare ring + amulet for more rarity and Despair on hit, mana on kill in the tree so Fragility can go (use Vaal Clarity at 0 mana).",
      groups: [{ items: [
        { id: "amulet-h", icon: "Simplex Amulet", name: "Amulet craft: Simplex, cast speed + 100%+ rarity", kind: "rare", cost: "craft", div: 30,
          how: [["Simplex Amulet", "Follow his recipe: pastebin.com/NQjP9EWN"]],
          what: "His recipe: pastebin.com/NQjP9EWN. His: 44% cast speed, +109% rarity, Last Rites." },
        { id: "ring-h", icon: "Helical Ring", name: "Ring craft: Hunter Helical, rarity + Despair on hit", kind: "rare", cost: "craft", div: 30,
          how: [["Helical Ring", "Follow his recipe: pastebin.com/aKKeNWdA"]],
          what: "His recipe: pastebin.com/aKKeNWdA. His: 25% cast speed, +72% rarity, Despair on hit, 27% physical and chaos damage." },
        { id: "fhh", icon: "Headhunter", name: "Foulborn Headhunter (minimap icons)", kind: "unique", cost: "~800d", div: 800,
          what: "\"Rare and Unique Enemies within 120 metres have Minimap Icons\". Replaces your Headhunter (sell it back for ~190d)." },
        { id: "aurseize-r", icon: "Aurseize", name: "Aurseize with Rampage", kind: "unique", cost: "not priced", div: 10, what: "His high version: Rampage instead of the Despair implicit (the ring curses now)." },
        { id: "ie-pa", icon: "Impossible Escape", name: "Impossible Escape: Pain Attunement", kind: "unique", cost: "~60d", div: 60, what: "Replaces the Ghost Dance one", find: "impossible escape pain attunement",
          buy: [{ label: "Impossible Escape, Pain Attunement", q: uq("Impossible Escape", "Viridian Jewel", st("explicit.stat_2422708892", { option: 31703 })) }] },
        { id: "we-h", icon: "Watcher's Eye", name: "Watcher's Eye: + life per hit with Vitality", kind: "unique", cost: "not priced", div: 30, what: "Adds \"Gain 25 Life per Enemy Hit while affected by Vitality\". Vitality gem joins." },
        { id: "cobalt-h", icon: "Cobalt Jewel", name: "Cobalt jewels: life, ES, cast speed, mana cost", kind: "rare", n: 3, cost: "~1-3d each", div: 2,
          what: "7% life, 7% ES, 2% cast speed, 14% mana cost efficiency. Replace Fragility and the Forbidden pair.",
          buy: [{"label":"Cobalt jewel","q":{"type":"Cobalt Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_983749596","value":{"min":6}},{"id":"explicit.stat_2482852589","value":{"min":6}},{"id":"explicit.stat_2891184298","value":{"min":2}},{"id":"explicit.stat_4101445926","value":{"min":12}}]}]}}] },
        { id: "hubris-h", icon: "Elegant Hubris", name: "Elegant Hubris, Caspiro, 56340", kind: "unique", cost: "800d+ (2 listed)", div: 0,
          what: "His high seed. Not counted: only two for sale, very dear.", buy: [{ label: "Elegant Hubris 56340", q: hubris(56340) }] },
        { id: "w-arm-h", icon: "Skeletal Archer's Arm", name: "Greater Skeletal Archer's Arm", kind: "normal", cost: "~110c", div: 0.8, what: "Wickerman arm: projectiles pierce 2-3 more",
          buy: [{ label: "Greater Skeletal Archer's Arm", q: { term: "Greater Skeletal Archer's Arm" } }] },
      ] }] },
  ],
};

/** Trade searches for gear with an energy shield floor (the trade site's ES filter). */
const esQ = (category: string, es: number, ...filters: ReturnType<typeof st>[]) =>
  ({ filters: { type_filters: { filters: { rarity: { option: "nonunique" }, category: { option: category } } }, armour_filters: { filters: { es: { min: es } } } },
    stats: [{ type: "and", filters }] });
const dualCluster = (notable: string) => ({ type: "Large Cluster Jewel", stats: [{ type: "and", filters: [
  st("enchant.stat_3948993189", { option: 7 }), st(notable), st("explicit.stat_1152182658"), st("explicit.stat_2169345147")] }] });
const FEED_THE_FURY = "explicit.stat_3944525413", HIT_AND_RUN = "explicit.stat_2665170385";
const WE_WRATH = st("explicit.stat_1077131949"), WE_PRECISION = st("explicit.stat_2048747572");

/** Ruetoo's Dual Strike of Ambidexterity Gladiator (his 3.30 sheet, 30 Nov 2026): his Cheap PoB piece by piece, then
 *  what his "Swap with new Claw" and "Crit Dual Strike" PoBs change. Numbers from Path of Building 2.69 with his settings;
 *  prices from poe.ninja and live trade searches 30 Nov (Covens). The three PoBs as one build: tools/ruetoo_dualstrike. */
const RUETOO_DS: Guide = {
  id: "ruetoo-dualstrike",
  name: "Dual Strike Gladiator",
  intro: "Ruetoo's Dual Strike of Ambidexterity Gladiator: a sword and the shrine claw, energy shield only (Chaos Inoculation), 65% block. " +
    "Path of Building with his settings: Cheap 19m DPS and 10.4k energy shield (about 42 divines), new claw swap 33m and 12.4k (about 85d more), " +
    "Crit 740m and 15.3k (about 675d more, most of it one belt). Needs a Duelist: your Cyclone Slayer could become a Gladiator.",
  source: "Ruetoo's build sheet, 30 Nov: Cheap pobb.in/RXcK5z_zh9KP, Swap with new Claw /usfhUCWV69G2, Crit /FPbj0xSoNpgI. " +
    "All three in one build: \"Ruetoo Dual Strike Gladiator (PoB code).txt\". Prices from poe.ninja and live trade searches, Covens, 30 Nov.",
  phases: [
    { id: "setup", title: "Setup", sub: "Before you buy",
      groups: [{ items: [
        { id: "duelist", icon: "", md: true, name: "A Duelist, changed to Gladiator", kind: "normal", cost: "", div: 0,
          what: "Your Cyclone Slayer is a Duelist. Refund the ascendancy points and redo a Lab to pick Gladiator (check how it works in 3.30 first). His tree also takes a second (Bloodline) ascendancy." },
        { id: "pob", icon: "", md: true, name: "Add his build to My build", kind: "normal", cost: "", div: 0,
          what: "My build > Add build, paste \"Ruetoo Dual Strike Gladiator (PoB code).txt\". Pick the \"Dual Strike Cheap\" stage and respec to its tree." },
        { id: "ci", icon: "", md: true, name: "Energy shield before Chaos Inoculation", kind: "normal", cost: "", div: 0,
          what: "His tree takes Chaos Inoculation (life is 1). Have the energy shield gear on before you take it." },
      ] }] },
    { id: "cheap", title: "Phase 1", sub: "Dual Strike Cheap: 19m DPS (about 42d)", base: true,
      after: "Baseline done: 19m DPS, 10.4k energy shield. Next is his new claw swap, which is mostly three expensive clusters.",
      groups: [
        { name: "Weapons and armour", items: [
          { id: "claw", icon: "The Covetous Dark", name: "The Covetous Dark, shrine version", kind: "unique", cost: "~18d", div: 18,
            what: "The claw: blinding a rare or unique gives you a random shrine for 15 seconds. His has 120% physical damage; a 120%+ one is ~19d.",
            find: "covetous dark shrine",
            buy: [{ label: "Claw: shrine", q: uq("The Covetous Dark", "Eye Gouger", st("explicit.stat_3653779134")) },
              { label: "Claw: shrine, 120%+ physical", q: uq("The Covetous Dark", "Eye Gouger", st("explicit.stat_3653779134"), st("explicit.stat_1509134228", { min: 120 })) }] },
          { id: "edge", icon: "Ephemeral Edge", name: "Ephemeral Edge", kind: "unique", cost: "~1d", div: 1,
            what: "The sword: adds lightning damage equal to 15% of your energy shield. Get the 15% roll.", find: "ephemeral edge" },
          { id: "gull", icon: "The Gull", name: "The Gull", kind: "unique", cost: "~120c", div: 0.8, what: "Helmet: makes shrines when you kill, stronger shrine buffs", find: "the gull" },
          { id: "chest", icon: "Twilight Regalia", name: "Rare chest: +1% all max res implicit, lots of ES", kind: "rare", cost: "~2d", div: 2,
            what: "His: Twilight Regalia with \"+1% to all maximum Resistances\" (Eater implicit), +95 ES, 137% ES, fire and cold res. 900+ ES ones start at ~2d.",
            buy: [{ label: "Chest: max res implicit, 900+ ES", q: esQ("armour.chest", 900, st("implicit.stat_569299859")) }] },
          { id: "gloves", icon: "Warlock Gloves", name: "Rare gloves: strike targets + Lightning Exposure", kind: "rare", cost: "~2d", div: 2,
            what: "Must have both implicits: \"Non-Vaal Strike Skills target 2 additional nearby Enemies\" and \"Inflict Lightning Exposure on Hit\". His: 15% attack speed, ES, lightning and fire res.",
            buy: [{ label: "Gloves: both implicits, 250+ ES, res", q: esQ("armour.gloves", 250, st("implicit.stat_1661253443"), st("implicit.stat_981753179"), st("pseudo.pseudo_total_elemental_resistance", { min: 40 })) }] },
          { id: "boots", icon: "Warlock Boots", name: "Rare boots: energy shield, movement speed, res", kind: "rare", cost: "~1d", div: 1,
            what: "His: Warlock Boots, 19% movement, +49 ES, 100% ES, cold and lightning res, Onslaught on kill.",
            buy: [{ label: "Boots: 250+ ES, 15% MS, res", q: esQ("armour.boots", 250, st("explicit.stat_2250533757", { min: 15 }), st("pseudo.pseudo_total_elemental_resistance", { min: 60 })) }] },
          { id: "amulet", icon: "Voice of the Storm", name: "Foulborn Voice of the Storm (+3% max lightning res), anointed Sione's Ambition", kind: "unique", cost: "~30c + anoint", div: 0.3,
            what: "Lightning damage is lucky. The Foulborn \"Max Lightning\" version. Anoint Sione's Ambition.", find: "voice of the storm",
            buy: [{ label: "Foulborn Voice of the Storm", q: { term: "Foulborn Voice of the Storm" } }] },
          { id: "shav", icon: "Shavronne's Revelation", name: "Shavronne's Revelation", kind: "unique", cost: "~40c", div: 0.3, what: "Ring: left ring slot (+300 ES, mana regen)", find: "shavronne's revelation" },
          { id: "rings", icon: "Topaz Ring", name: "Rare rings: lightning to attacks, elemental attack damage, res", kind: "rare", n: 2, cost: "~10-30c each", div: 0.2,
            what: "His: Topaz Ring, adds 5-57 lightning to attacks, 42% elemental damage with attacks, +15% all res, -5 mana cost. Use them to fix your resistances.",
            buy: [{ label: "Ring: lightning to attacks + res", q: rareQ("accessory.ring", st("explicit.stat_1754445556"), st("pseudo.pseudo_total_elemental_resistance", { min: 50 })) }] },
          { id: "belt", icon: "Screams of the Desiccated", name: "Screams of the Desiccated, Impenetrable shrine", kind: "unique", cost: "~50c", div: 0.35,
            what: "Belt: an Impenetrable shrine all the time while no flask is active. The tincture isn't a flask, so don't use flasks.", find: "screams of the desiccated",
            buy: [{ label: "Screams: Impenetrable", q: uq("Screams of the Desiccated", "Leather Belt", st("explicit.stat_1451444229")) }] },
          { id: "tincture", icon: "Prismatic Tincture", name: "Prismatic Tincture: elemental damage + penetration", kind: "magic", cost: "a few c", div: 0.05,
            what: "His: \"of Overpowering\" (melee weapon damage penetrates 22% elemental res), 120% elemental damage with melee weapons.",
            buy: [{"label":"Prismatic Tincture","q":{"type":"Prismatic Tincture","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2499808413","value":{"min":20}}]}]}}] },
        ] },
        { name: "Jewels", items: [
          { id: "stormshroud", icon: "Stormshroud", name: "Stormshroud", kind: "unique", cost: "~5d", div: 4.8, what: "Avoid shock counts for all elemental ailments", find: "stormshroud" },
          { id: "we", icon: "Watcher's Eye", name: "Watcher's Eye: Wrath lightning penetration", kind: "unique", cost: "~4d", div: 4,
            what: "\"Damage Penetrates 15% Lightning Resistance while affected by Wrath\". His also has life/ES/mana.", find: "watcher's eye wrath",
            buy: [{ label: "Watcher's Eye, Wrath penetration", q: uq("Watcher's Eye", "Prismatic Jewel", WE_WRATH) }] },
          { id: "lethal", icon: "Lethal Pride", name: "Lethal Pride (Kaom)", kind: "unique", cost: "~55c", div: 0.4,
            what: "His is 12037 (none for sale 30 Nov): any Kaom one, then pick the notables it gives you.", find: "lethal pride",
            buy: [{ label: "Lethal Pride", q: { name: "Lethal Pride", type: "Timeless Jewel" } }] },
          { id: "clusters", icon: "Large Cluster Jewel", name: "Large clusters: dual wield, Hit and Run + Martial Prowess + Quick and Deadly", kind: "rare", n: 3, cost: "~90c each", div: 0.65,
            what: "8 passives, \"12% increased Attack Damage while Dual Wielding\".",
            buy: [{ label: "Dual wield cluster, Hit and Run", q: dualCluster(HIT_AND_RUN) }] },
          { id: "split", icon: "Split Personality", name: "Split Personality: + Strength / energy shield", kind: "unique", n: 2, cost: "a few c", div: 0.05, what: "", find: "split personality" },
          { id: "abyss", icon: "Murderous Eye Jewel", name: "Abyss jewels: avoid shock + ES / attributes", kind: "rare", n: 4, cost: "a few c each", div: 0.05,
            what: "His: two Murderous Eye (fire to attacks, +33 ES, 50% avoid shock), two Ghastly Eye (+8 all attributes, 50% avoid shock).",
            buy: [{"label":"Murderous Eye: ES + avoid shock","q":{"type":"Murderous Eye Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_1871765599","value":{"min":45}},{"id":"explicit.stat_3489782002","value":{"min":30}}]}]}},{"label":"Ghastly Eye: attributes + avoid shock","q":{"type":"Ghastly Eye Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_1871765599","value":{"min":45}},{"id":"explicit.stat_1379411836","value":{"min":6}}]}]}}] },
          { id: "cobalt", icon: "Cobalt Jewel", name: "Cobalt jewels: dual wield attack speed + % energy shield", kind: "rare", n: 2, cost: "~10c each", div: 0.07,
            buy: [{ label: "Cobalt: dual wield speed + ES", q: { type: "Cobalt Jewel", stats: [{ type: "and", filters: [st("explicit.stat_4249220643"), st("explicit.stat_2482852589")] }] } }], what: "" },
        ] },
        { name: "Gems", items: [
          { id: "ds", icon: "Dual Strike of Ambidexterity", name: "Dual Strike of Ambidexterity, level 21", kind: "gem", cost: "~90c", div: 0.6, level: 21, what: "The skill", find: "dual strike of ambidexterity" },
          { id: "gms", icon: "Greater Multistrike Support", name: "Greater Multistrike", kind: "gem", cost: "~1.4d", div: 1.4, what: "", find: "greater multistrike support" },
          { id: "gems", icon: "Wrath", name: "The other gems", kind: "gem", cost: "cheap", div: 0.3, buy: [],
            what: "Hover a gem to see what it does.", gems: [{ skill: "Dual Strike of Ambidexterity", sups: ["Ruthless", "Damage on Full Life", "Elemental Damage with Attacks", "Volatility"], note: "with Greater Multistrike" }, { skill: "Blade Flurry", sups: ["General's Cry", "Volatility", "Autoexertion"] }, { skill: "Wrath", sups: ["Discipline", "Precision", "Conductivity", "Enlighten"] }, { skill: "Whirling Blades", sups: ["Faster Attacks", "Momentum"] }, { skill: "Steelskin", sups: ["Automation"] }, { skill: "Desecrate", sups: [] }, { skill: "Sigil of Power", sups: [] }, { skill: "Frostblink", sups: [] }] },
        ] },
      ] },
    { id: "swap", title: "Phase 2", sub: "New claw swap: 33m DPS (about 85d more)",
      note: "The same gear with his updated jewels and rings. Path of Building: the Feed the Fury clusters are the whole gain (+50% DPS, much faster attacks).",
      groups: [{ items: [
        { id: "ftf", icon: "Large Cluster Jewel", name: "Large clusters: dual wield, Feed the Fury + Martial Prowess + Quick and Deadly", kind: "rare", n: 3, cost: "~28d each", div: 28,
          what: "Replace the Hit and Run ones one at a time. Only ~19 for sale on 30 Nov.",
          buy: [{ label: "Dual wield cluster, Feed the Fury", q: dualCluster(FEED_THE_FURY) }] },
        { id: "zana", icon: "Zana's Ingenuity", name: "Zana's Ingenuity", kind: "unique", cost: "~40c", div: 0.3, what: "Ring: replaces one rare ring (no extra crit damage taken, attack speed, res)", find: "zana's ingenuity" },
        { id: "manifold", icon: "Manifold Ring", name: "Manifold Ring: ES + lightning to attacks + elemental attack damage", kind: "rare", cost: "~1d", div: 0.8,
          what: "Replaces the other rare ring. His: +47 ES, 4-8 to 71-76 lightning to attacks, 42% elemental damage with attacks, +1 minimum endurance charge.",
          buy: [{ label: "Manifold Ring, lightning to attacks", q: { type: "Manifold Ring", stats: [{ type: "and", filters: [st("explicit.stat_1754445556")] }] } }] },
        { id: "lom", icon: "The Light of Meaning", name: "The Light of Meaning (energy shield)", kind: "unique", n: 2, cost: "~10c each", div: 0.07, what: "The 3% increased Energy Shield version", find: "light of meaning energy shield" },
        { id: "forbidden", icon: "Forbidden Flame", name: "Forbidden Flame + Flesh: Impact", kind: "unique", cost: "none for sale 30 Nov", div: 0,
          what: "His pair. Not counted: nobody was selling either half.", find: "forbidden impact",
          buy: [{ label: "Flame, Impact", q: uq("Forbidden Flame", "Crimson Jewel", st("explicit.stat_2460506030", { option: 38180 })) },
            { label: "Flesh, Impact", q: uq("Forbidden Flesh", "Cobalt Jewel", st("explicit.stat_1190333629", { option: 38180 })) }] },
        { id: "we-prec", icon: "Watcher's Eye", name: "Watcher's Eye: + Precision attack damage (skip)", kind: "unique", cost: "~85d", div: 0,
          what: "His has \"increased Attack Damage while affected by Precision\" too. Path of Building: only +4% DPS for ~80d more. Not counted.",
          buy: [{ label: "Watcher's Eye, Wrath + Precision", q: uq("Watcher's Eye", "Prismatic Jewel", WE_WRATH, WE_PRECISION) }] },
      ] }] },
    { id: "crit", title: "Phase 3", sub: "Crit Dual Strike: 740m DPS (about 675d more)",
      note: "A different build on the same gear: crit instead of lucky lightning. His sheet: \"800 mil dps in maps with shrines\". The Diamond shrine belt is most of the cost.",
      groups: [
        { name: "You", items: [
          { id: "diamond", icon: "Screams of the Desiccated", name: "Screams of the Desiccated, Diamond shrine", kind: "unique", cost: "~600d", div: 600,
            what: "Diamond shrine: your crits are lucky. Only ~20 for sale for divines; many are listed at a mirror.", find: "screams of the desiccated diamond",
            buy: [{ label: "Screams: Diamond", q: uq("Screams of the Desiccated", "Leather Belt", st("explicit.stat_1962944794")) }] },
          { id: "lethal2", icon: "Lethal Pride", name: "Lethal Pride, Kaom, 14812", kind: "unique", cost: "~28d (3 listed)", div: 28, what: "His crit seed",
            buy: [{ label: "Lethal Pride 14812", q: uq("Lethal Pride", "Timeless Jewel", st("explicit.pseudo_timeless_jewel_kaom", { min: 14812, max: 14812 })) }] },
          { id: "marylene", icon: "Marylene's Fallacy", name: "Marylene's Fallacy, anointed Sione's Ambition", kind: "unique", cost: "~10c + anoint", div: 0.1, what: "Amulet: replaces Voice of the Storm", find: "marylene's fallacy" },
          { id: "morbid", icon: "Twilight Regalia", name: "Rare chest: aura effect + ES (fractured)", kind: "rare", cost: "not priced", div: 5,
            what: "His: Twilight Regalia, fractured \"increased effect of Non-Curse Auras\", 11% physical taken as chaos, ES, res.",
            buy: [{"label":"Chest: aura implicit, 900+ ES","q":{"type":"Twilight Regalia","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}},"armour_filters":{"filters":{"es":{"min":900}}}},"stats":[{"type":"and","filters":[{"id":"implicit.stat_1880071428","value":{"min":16}}]}]}}] },
          { id: "jar", icon: "The Writhing Jar", name: "The Writhing Jar", kind: "unique", n: 3, cost: "~6c each", div: 0.04, what: "Flasks: worms to hit (blind) for shrines", find: "the writhing jar" },
          { id: "critjewels", icon: "Cobalt Jewel", name: "Cobalt jewels: crit multiplier + ES + lightning / res", kind: "rare", n: 3, cost: "not priced", div: 1, what: "His: +12% crit multiplier, 7% ES, attack speed or lightning damage or res",
            buy: [{"label":"Cobalt: crit multi + ES","q":{"type":"Cobalt Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_3556824919","value":{"min":10}},{"id":"explicit.stat_2482852589","value":{"min":6}}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_2231156303"},{"id":"explicit.stat_2901986750"},{"id":"explicit.stat_681332047"},{"id":"explicit.stat_4249220643"}]}]}}] },
        ] },
        { name: "Animate Guardian (his \"AG\" gear)", items: [
          { id: "kingmaker", icon: "Kingmaker", name: "Kingmaker", kind: "unique", cost: "~31d", div: 31, what: "Allies near it: rarity, culling strike, +50% crit multiplier, fortification", find: "kingmaker" },
          { id: "doppel", icon: "Doppelgänger Guise", name: "Doppelgänger Guise", kind: "unique", cost: "~4.5d", div: 4.5, what: "", find: "guise" },
          { id: "legacy", icon: "Legacy of Fury", name: "Legacy of Fury", kind: "unique", cost: "~15c", div: 0.1, what: "", find: "legacy of fury" },
          { id: "aghg", icon: "Leviathan Gauntlets", name: "Rare helmet + gloves: life, res (gloves with Lightning Exposure)", kind: "rare", n: 2, cost: "cheap", div: 0.5, what: "",
            buy: [{"label":"Helmet","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.helmet"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":80}},{"id":"pseudo.pseudo_total_resistance","value":{"min":40}}]}]}},{"label":"Gloves","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.gloves"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"implicit.stat_981753179"},{"id":"pseudo.pseudo_total_life","value":{"min":80}},{"id":"pseudo.pseudo_total_resistance","value":{"min":40}}]}]}}] },
        ] },
        { name: "Wickerman parts", items: [
          { id: "w-head", icon: "Shaper's Head", name: "Shaper's Head (Shaper's Presence)", kind: "normal", cost: "~45c", div: 0.3, what: "",
            buy: [{ label: "Shaper's Head", q: { type: "Shaper's Head", stats: [{ type: "and", filters: [st("implicit.stat_1091613629", { min: 1, max: 1 })] }] } }] },
          { id: "w-body", icon: "Gladiator's Heart", name: "Gladiator's Heart", kind: "normal", cost: "~30c", div: 0.2, what: "2 Rage on melee hit", buy: [{ label: "Gladiator's Heart", q: { term: "Gladiator's Heart" } }] },
          { id: "w-arm", icon: "Ancestor's Club", name: "Ancestor's Club", kind: "normal", cost: "~15c", div: 0.1, what: "Strike skills reach extra targets from further away", buy: [{ label: "Ancestor's Club", q: { term: "Ancestor's Club" } }] },
          { id: "w-leg", icon: "Galvanic Tentacle", name: "Greater Galvanic Tentacle", kind: "normal", cost: "~40c", div: 0.28, what: "+3% max lightning res", buy: [{ label: "Greater Galvanic Tentacle", q: { term: "Greater Galvanic Tentacle" } }] },
        ] },
      ] },
  ],
};

/** Ruetoo's Luminary Merc Bot (Destructive Link), his 3.30 sheet (2 Dec 2026): the swap and budget gear from his
 *  levelling-to-budget PoB, then his "Luminary Endgame" pair (you + Mercenary). Prices from poe.ninja (1 Dec) and live
 *  trade searches 2 Dec (Covens). All three PoBs as one build: tools/ruetoo_destructive. */
const hubrisAny = (seed: number) => ({ name: "Elegant Hubris", type: "Timeless Jewel", stats: [{ type: "count", value: { min: 1 }, filters:
  ["caspiro", "cadiro", "victario"].map((n) => st(`explicit.pseudo_timeless_jewel_${n}`, { min: seed, max: seed })) }] });
const SHIELD_CLUSTER = st("enchant.stat_3948993189", { option: 8 }), PRODIGIOUS = st("explicit.stat_1705633890"), RIOT = st("explicit.stat_254194892");
const WE_PHASING = st("explicit.stat_1346311588"), WE_DET_CRIT = st("explicit.stat_68410701");
const RESERVE = "explicit.stat_4237190083";
const RUETOO_DL: Guide = {
  id: "ruetoo-destructive",
  name: "Destructive Link Merc",
  intro: "Ruetoo's Luminary Merc Bot: you are a Scion Luminary aura bot, your Mercenary kills with Frost Blades. " +
    "Destructive Link gives him your crit chance, and The Hand of Phrecia makes your auras go only to you and him, much stronger. " +
    "Ruetoo: the class \"does not feel the best early\", but at the budget setup \"your build should feel really good already\". " +
    "Baseline = his swap gear + his budget gear (phases 1-2). Your Luminary can skip his levelling stages.",
  source: "Ruetoo's 3.30 build sheet (from his \"My 3.30 Starters\" video): \"Luminary Merc Bot Destructive\" pobb.in/Sxucs8oJswYU, " +
    "\"Luminary Endgame\" you /ksYiAMLU4UsB, Mercenary /Jjla3u6P_sQm. All in one build in My build: \"Ruetoo Destructive Link Merc (3.30)\". " +
    "Prices from poe.ninja (1 Dec) and live trade searches, Covens, 2 Dec.",
  phases: [
    { id: "setup", title: "Setup", sub: "Before you buy",
      groups: [{ items: [
        { id: "pob", icon: "", md: true, name: "Pick \"Ruetoo Destructive Link Merc (3.30)\" in My build", kind: "normal", cost: "", div: 0,
          what: "It's already in your list: 9 stages for you (levelling to Endgame) and 3 for the Mercenary. Already in maps? Pick \"Aura Bot Swap\"." },
        { id: "labs", icon: "", md: true, name: "Labs: Noble Blood, Oath of Fealty", kind: "normal", cost: "", div: 0,
          what: "Normal Lab Noble Blood (keep a Mercenary for good), Cruel Lab Oath of Fealty (link skills cheaper, you don't die when he dies). Check your Luminary already has them." },
        { id: "merc", icon: "", md: true, name: "A Frost Blades Mercenary", kind: "normal", cost: "~10c", div: 0.05,
          what: "Elemental Damage with Attacks + Hypothermia (Tier 3 best), then Greater Faster Attacks. Static Strike + More Duration. One movement skill. " +
            "Never Pierce on Frost Blades (breaks Chain), never Wild Strike. My build > a Mercenary stage > \"A Mercenary like this\" > Buy." },
        { id: "respec", icon: "", md: true, name: "Respec to the \"Aura Bot Swap\" tree", kind: "normal", cost: "", div: 0,
          what: "Once the gems and the swap gear below are ready." },
      ] }] },
    { id: "swap", title: "Phase 1", sub: "Aura Bot Swap: the minimum to switch", base: true,
      note: "Ruetoo: \"The swap has key pieces for the transition, this is the minimum.\" Almost everything here is a few chaos.",
      groups: [
        { name: "You", items: [
          { id: "augyre", icon: "Augyre", name: "Augyre", kind: "unique", cost: "~3c", div: 0.02, what: "Sceptre: Destructive Link goes in it", find: "augyre",
            rolls: ["Crit chance 80-100%: the one that matters, your Mercenary uses your crit chance. His: 98% (swap), 100% (budget)",
              "Physical damage and attack speed don't matter (you don't hit with it)"] },
          { id: "ungil", icon: "Ungil's Harmony", name: "Ungil's Harmony, 300%+ crit chance", kind: "unique", cost: "~1c + anoint", div: 0.01,
            what: "Amulet. His swap one is anointed Pain Forger, his budget one Champion of the Cause.", find: "ungil's harmony",
            rolls: ["Global crit chance 250-350%: higher = more crit for your Mercenary. His: 326% (swap), 350% (budget). 300%+ costs the same 1c",
              "Old ones with only 100% crit chance: skip", "Life and mana +30-50 each: his budget one is max (50 / 50)"],
            buy: [{ label: "Ungil's Harmony, 300%+ crit", q: uq("Ungil's Harmony", "Turquoise Amulet", st("explicit.stat_587431675", { min: 300 })) }] },
          { id: "ventor", icon: "Ventor's Gamble", name: "Ventor's Gamble, 13%+ mana reservation", kind: "unique", n: 2, cost: "~2c each (15% ~10c)", div: 0.01,
            what: "Rings: the reservation efficiency roll is what matters, it's what lets all your auras fit. Then resistances.", find: "ventor's gamble",
            rolls: ["Mana reservation efficiency: rolls from -15% (bad) to +15%. His swap pair: 11%. His budget pair: 15%, the max",
              "Fire / cold / lightning res: each rolls -25% to +50%. Pick ones that fill your res gaps",
              "Life (0-60) and item rarity don't matter much"],
            buy: [{ label: "13%+ reservation", q: uq("Ventor's Gamble", "Gold Ring", st(RESERVE, { min: 13 })) },
              { label: "15% (max)", q: uq("Ventor's Gamble", "Gold Ring", st(RESERVE, { min: 15 })) }] },
          { id: "es-rares", icon: "Nightweave Robe", name: "Energy shield rares: helmet, body, gloves, boots, shield, belt", kind: "rare", n: 6, cost: "a few c each", div: 0.05,
            what: "Cheap stand-ins: nothing special, just energy shield and life regen.",
            rolls: ["Helmet, body, gloves: 75-95% increased energy shield + 30-45 flat energy shield",
              "Life regen 40-80 per second (helmet, body, boots, belt)",
              "Bench craft +16-20 Strength and Intelligence on helmet, body, gloves, boots",
              "Boots: 30% movement speed. Shield: Titanium Spirit Shield, bench craft 41-50% increased chance to block",
              "Belt: Crystal Belt (+60-80 energy shield implicit), +45 energy shield, Strength"],
            buy: [{"label":"Helmet","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.helmet"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_4015621042","value":{"min":75}},{"id":"explicit.stat_4052037485","value":{"min":30}},{"id":"pseudo.pseudo_total_life_regen","value":{"min":40}}]}]}},{"label":"Body","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.chest"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_4015621042","value":{"min":75}},{"id":"explicit.stat_4052037485","value":{"min":30}},{"id":"pseudo.pseudo_total_life_regen","value":{"min":40}}]}]}},{"label":"Gloves","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.gloves"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_4015621042","value":{"min":75}},{"id":"explicit.stat_4052037485","value":{"min":30}}]}]}},{"label":"Boots","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.boots"},"rarity":{"option":"nonunique"}}},"armour_filters":{"filters":{"es":{"min":100}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2250533757","value":{"min":30}},{"id":"pseudo.pseudo_total_life_regen","value":{"min":40}}]}]}},{"label":"Shield","q":{"type":"Titanium Spirit Shield","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}},"armour_filters":{"filters":{"es":{"min":200}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_4015621042"},{"id":"explicit.stat_4052037485"}]}]}},{"label":"Belt","q":{"type":"Crystal Belt","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_3489782002","value":{"min":40}},{"id":"pseudo.pseudo_total_strength","value":{"min":30}},{"id":"pseudo.pseudo_total_life_regen","value":{"min":40}}]}]}}] },
          { id: "rumi", icon: "Rumi's Concoction", name: "Rumi's Concoction", kind: "unique", cost: "~4c", div: 0.02, what: "Flask: block", find: "rumi's concoction",
            rolls: ["+8-12% attack block and +4-6% spell block. His budget one: 12% and 5%"] },
          { id: "flasks", icon: "Silver Flask", name: "Magic flasks: Silver, Topaz, Quicksilver, Ruby, all auto-use", kind: "magic", n: 4, cost: "a few c each", div: 0.02,
            what: "They use themselves, you never press them.",
            rolls: ["Enchant on all four: \"Used when Charges reach full\". Instilling Orb (the auto-use it gives is random: repeat until you get this one)",
              "Prefix on all four: Abundant, +30-31 to Maximum Charges",
              "Silver: of Tenaciousness (avoid stun during effect)",
              "Topaz: of the Curlew (less curse effect on you during effect)",
              "Quicksilver: of Penetrating (more crit chance during effect)",
              "Ruby: bench craft \"Regenerate 3% of Life per second during Effect\""],
            buy: [{"label":"Silver Flask","q":{"type":"Silver Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1437957544","value":{"min":30}},{"id":"explicit.stat_2312652600"}]}]}},{"label":"Topaz Flask","q":{"type":"Topaz Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1437957544","value":{"min":30}},{"id":"explicit.stat_4265534424"}]}]}},{"label":"Quicksilver Flask","q":{"type":"Quicksilver Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1437957544","value":{"min":30}},{"id":"explicit.stat_2008255263"}]}]}},{"label":"Ruby Flask","q":{"type":"Ruby Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1437957544","value":{"min":30}}]}]}}] },
          { id: "smallcl", icon: "Small Cluster Jewel", name: "Small clusters: 6% mana reservation efficiency", kind: "rare", n: 3, cost: "~5c each", div: 0.03,
            what: "His also have energy shield and resistances on the small passives.", find: "small cluster jewel reservation",
            buy: [{ label: "Small cluster, reservation", q: { type: "Small Cluster Jewel", stats: [{ type: "and", filters: [st("enchant.stat_3948993189", { option: 54 })] }] } }] },
          { id: "cobalt", icon: "Cobalt Jewel", name: "Cobalt jewels: % energy shield + all res", kind: "rare", n: 5, cost: "a few c each", div: 0.03, what: "His: 7% increased maximum energy shield, +9% all elemental res",
            buy: [{"label":"Cobalt: ES + all res","q":{"type":"Cobalt Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2482852589","value":{"min":6}},{"id":"explicit.stat_2901986750","value":{"min":8}}]}]}}] },        ] },
        { name: "Gems", items: [
          { id: "dlink", icon: "Destructive Link", name: "Destructive Link", kind: "gem", cost: "~1c", div: 0.01, what: "Links you to the Mercenary: he uses your crit chance", find: "destructive link" },
          { id: "enlighten", icon: "Enlighten Support", name: "Enlighten, level 4", kind: "gem", cost: "~7d", div: 7, level: 4,
            what: "With Determination, Purity of Elements, Haste and Discipline in the body. The budget stage wants a second one (helmet).", find: "enlighten support" },
          { id: "auras", icon: "Wrath", name: "The aura gems", kind: "gem", cost: "~1c each", div: 0.1, buy: [],
            what: "Hover a gem to see what it does.", gems: [{ skill: "Anger", sups: ["Generosity", "Wrath"], note: "helmet" }, { skill: "Determination", sups: ["Purity of Elements", "Haste", "Discipline"], note: "body" }, { skill: "Vitality", sups: ["Precision"], note: "boots" }, { skill: "Tempest Shield", sups: ["Vaal Smite"] }, { skill: "Shield Charge", sups: ["Faster Attacks"] }, { skill: "Clarity", sups: [] }, { skill: "Frostblink", sups: [] }] },
        ] },
        { name: "The Mercenary", items: [
          { id: "rebuke", rolls: ["Attack speed 10-20%: the roll that matters for him. Any version works this early"],
            icon: "Rebuke of the Vaal", name: "Rebuke of the Vaal", kind: "unique", cost: "~2c", div: 0.01, what: "His weapon until the budget stage", find: "rebuke of the vaal" },
          { id: "flamesight", icon: "Flamesight", name: "Flamesight", kind: "unique", cost: "~2c", div: 0.01, what: "Helmet", find: "flamesight" },
          { id: "marylene", rolls: ["Pick the +210-240% crit multiplier version (the 140-160% one is old). His budget one: 240%, his endgame one corrupted to 267%","Ruetoo's anoint: Divine Judgement (swap), Veteran's Wrath (endgame)"],
            icon: "Marylene's Fallacy", name: "Marylene's Fallacy", kind: "unique", cost: "~14c", div: 0.08, what: "Amulet (he keeps it to the end). Ruetoo's is anointed Divine Judgement.", find: "marylene's fallacy" },
          { id: "leheup", rolls: ["The +10-30 version (newer) beats +10-20: all attributes, damage, all res. Any roll is fine at this stage"],
            icon: "Le Heup of All", name: "Le Heup of All", kind: "unique", n: 2, cost: "~10c each", div: 0.06, what: "Rings", find: "le heup of all" },
        ] },
      ] },
    { id: "budget", title: "Phase 2", sub: "Aura Bot Budget 95", base: true,
      note: "Ruetoo: \"When you hit the budget setup your build should feel really good already.\"",
      after: "Baseline reached. Next is his endgame: a few big pieces, one at a time.",
      groups: [
        { name: "You", items: [
          { id: "aegis", icon: "Aegis Aurora", name: "Aegis Aurora", kind: "unique", cost: "~50c", div: 0.3, what: "Shield: energy shield back when you block", find: "aegis aurora",
            rolls: ["Armour and energy shield 300-400%: higher is better, his is 395%",
              "Old ones with only 80-100% are a different version: skip",
              "Rare bonus: his endgame one has an extra \"10% increased effect of Non-Curse Auras\" (none for sale 2 Dec)"] },
          { id: "phrecia", icon: "The Hand of Phrecia", name: "The Hand of Phrecia, 38%+ aura effect", kind: "unique", cost: "38-39% ~1c, 40% ~10d", div: 0.05,
            what: "Gloves: much stronger auras on you and your linked Mercenary (and only on you two)", find: "hand of phrecia",
            rolls: ["Aura effect while you have a Linked Target 20-40%: THE roll. Every aura (and so his damage) scales with it. Ruetoo's: 40%",
              "38-39% costs about 1c, a perfect 40% about 10d: start with 38%+, the last 2% is a late upgrade",
              "Energy shield 50-70% and res 10-15%: minor. His endgame one is corrupted with \"Attacks have +0.56% crit chance\""],
            buy: [{ label: "38%+ aura effect", q: uq("The Hand of Phrecia", "Mesh Gloves", st("explicit.stat_3995650818", { min: 38 })) },
              { label: "40% (perfect)", q: uq("The Hand of Phrecia", "Mesh Gloves", st("explicit.stat_3995650818", { min: 40 })) }] },
          { id: "bubonic", icon: "Bubonic Trail", name: "Bubonic Trail: 2 sockets, 22%+ reservation", kind: "unique", cost: "~5d (24% ~16d)", div: 5,
            what: "Boots: reservation efficiency while a unique abyss jewel is in, triggers Death Walk", find: "bubonic trail",
            rolls: ["2 abyssal sockets (the 1-socket ones are cheaper: skip)",
              "Reservation efficiency while a unique abyss jewel is in 16-24%: this is what fits your auras. Ruetoo's: 24%, the max",
              "22-23% ~5d, a perfect 24% ~16d (2 Dec). If your mana runs short with all auras on, it's the 24% or a better Ventor's",
              "Movement speed with a magic abyss jewel 24-32%: nice, not needed (his is 25%)"],
            buy: [{ label: "2 sockets, 22%+", q: uq("Bubonic Trail", "Murder Boots", st("explicit.stat_3527617737", { min: 2 }), st("explicit.stat_2811179011", { min: 22 })) },
              { label: "2 sockets, 24%", q: uq("Bubonic Trail", "Murder Boots", st("explicit.stat_3527617737", { min: 2 }), st("explicit.stat_2811179011", { min: 24 })) }] },
          { id: "tecrod", icon: "Tecrod's Gaze", name: "Tecrod's Gaze", kind: "unique", cost: "~40c", div: 0.25, what: "The unique abyss jewel for the boots", find: "tecrod's gaze",
            rolls: ["Only there to switch on the boots' reservation: any roll works. His is the current version (40% main hand crit per jewel)"] },
          { id: "abyss-es", icon: "Murderous Eye Jewel", name: "Abyss jewel: flat energy shield", kind: "magic", cost: "a few c", div: 0.02,
            what: "Boots' second socket. It must be MAGIC (blue): that's what turns on the boots' movement speed.",
            rolls: ["+30-40 energy shield (his: 34, endgame 39)", "Armour if you haven't killed recently: bonus"],
            buy: [{"label":"Magic abyss jewel, 30+ ES","q":{"filters":{"type_filters":{"filters":{"category":{"option":"jewel.abyss"},"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_3489782002","value":{"min":30}}]}]}}] },
          { id: "bated", icon: "Bated Breath", name: "Bated Breath", kind: "unique", cost: "~1c", div: 0.01, what: "Belt", find: "bated breath",
            rolls: ["8-10% increased max energy shield, 8-12% movement speed during flasks: any roll is fine at 1c"] },
          { id: "flasks-b", icon: "Topaz Flask", name: "Change the flask suffixes", kind: "magic", n: 4, cost: "a few c each", div: 0.02,
            what: "Same four auto-use flasks, better suffixes. Keep the enchant and the Abundant prefix.",
            rolls: ["Enchant on all four: \"Used when Charges reach full\" (Instilling Orb). Prefix: Abundant, +30-31 to Maximum Charges",
              "Topaz: of the Armadillo (increased armour during effect)",
              "Silver: of Tenaciousness (avoid stun)",
              "Quicksilver: of the Owl (less curse effect on you)",
              "Ruby: of the Cheetah (movement speed during effect)"],
            buy: [{"label":"Topaz Flask","q":{"type":"Topaz Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1437957544","value":{"min":30}},{"id":"explicit.stat_1693613464"}]}]}},{"label":"Silver Flask","q":{"type":"Silver Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1437957544","value":{"min":30}},{"id":"explicit.stat_2312652600"}]}]}},{"label":"Quicksilver Flask","q":{"type":"Quicksilver Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1437957544","value":{"min":30}},{"id":"explicit.stat_4265534424"}]}]}},{"label":"Ruby Flask","q":{"type":"Ruby Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_1437957544","value":{"min":30}},{"id":"explicit.stat_3182498570"}]}]}}] },
          { id: "helm", rolls: ["Implicit: 8%+ increased Mana Reservation Efficiency (Eater of Worlds). His: 9%","300+ energy shield, life regen"],
            icon: "Lich's Circlet", name: "Lich's Circlet: mana reservation implicit, lots of ES", kind: "rare", cost: "~40c", div: 0.25,
            what: "His: 9% mana reservation efficiency (Eater implicit), 133% ES, +56 ES, life regen. The endgame one adds +2 aura gems (see Phase 3).",
            buy: [{ label: "Helmet: reservation implicit, 300+ ES", q: esQ("armour.helmet", 300, st("implicit.stat_4237190083", { min: 8 })) }] },
          { id: "body", rolls: ["Implicit: 12%+ increased effect of Non-Curse Auras (Searing Exarch). His: 13-14%","Second implicit (Eater): physical damage taken as chaos, his 10%. Then energy shield"],
            icon: "Twilight Regalia", name: "Twilight Regalia: aura effect implicit", kind: "rare", cost: "~1d", div: 1,
            what: "His: 13-14% increased effect of Non-Curse Auras (Exarch implicit), 10% physical taken as chaos (Eater), 135% ES, +97 ES",
            buy: [{ label: "Body: 12%+ aura implicit, 600+ ES", q: esQ("armour.chest", 600, st("implicit.stat_1880071428", { min: 12 })) }] },
          { id: "enlighten2", icon: "Enlighten Support", name: "Second Enlighten, level 4", kind: "gem", cost: "~7d", div: 7, level: 4, what: "In the helmet with Anger, Generosity and Wrath", find: "enlighten support" },
        ] },
        { name: "Jewels", items: [
          { id: "hubris-b", icon: "Elegant Hubris", name: "Elegant Hubris 104680 (any of the 3 names)", kind: "unique", cost: "~1d (15 listed)", div: 1,
            what: "His budget tree's timeless jewel (Elemental Equilibrium version). Any of Cadiro / Victario / Caspiro with 104680.",
            buy: [{ label: "Elegant Hubris 104680", q: hubrisAny(104680) }] },
          { id: "instinct", icon: "Unnatural Instinct", name: "Unnatural Instinct", kind: "unique", cost: "~4d", div: 4, what: "", find: "unnatural instinct" },
          { id: "leap", icon: "Intuitive Leap", name: "Intuitive Leap", kind: "unique", cost: "~25c", div: 0.15, what: "", find: "intuitive leap" },
          { id: "meek", icon: "Might of the Meek", name: "Might of the Meek", kind: "unique", cost: "~17c", div: 0.1, what: "", find: "might of the meek" },
          { id: "lom", icon: "The Light of Meaning", name: "The Light of Meaning (energy shield)", kind: "unique", cost: "~10c", div: 0.06, what: "The 3% increased Energy Shield version", find: "light of meaning energy shield" },
          { id: "block", icon: "Cobalt Jewel", name: "Cobalt jewels: attack block with a shield + % energy shield", kind: "rare", n: 3, cost: "a few c each", div: 0.05, what: "Replace three of the swap's res jewels",
            buy: [{"label":"Cobalt: shield block + ES","q":{"type":"Cobalt Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_4061558269"},{"id":"explicit.stat_2482852589"}]}]}}] },
        ] },
        { name: "The Mercenary", items: [
          { id: "paradoxica", rolls: ["Elemental penetration 8-10%, crit chance 14-18%: any roll","Ruetoo's has extra crafted mods: attacks penetrate 14-16% elemental res, 18-22% attack speed. A plain one works to start"],
            icon: "Paradoxica", name: "Paradoxica", kind: "unique", cost: "~1d", div: 1, what: "His weapon: double damage. Ruetoo's has penetration and attack speed crafted on.", find: "paradoxica" },
          { id: "abyssus", rolls: ["Pick the +100-125% melee crit multiplier version (current). His: 125%, the max","It makes him take 40-50% more physical damage: lowest roll is best"],
            icon: "Abyssus", name: "Abyssus", kind: "unique", cost: "~4c", div: 0.02, what: "Helmet: melee crit multiplier", find: "abyssus" },
          { id: "taming", rolls: ["Pick the +20-30% all res version. His budget pair: max rolls","His endgame pair also have cold damage to attacks and 9% attack speed, a later upgrade"],
            icon: "The Taming", name: "The Taming", kind: "unique", n: 2, cost: "~25c each", div: 0.15, what: "Rings", find: "the taming" },
        ] },
      ] },
    { id: "endgame", title: "Phase 3", sub: "Endgame: you (level 100)",
      note: "His \"Luminary Endgame\" PoB. Buy in any order; the Mageblood, Voices and the Hubris are the big three.",
      groups: [
        { name: "Gear", items: [
          { id: "e-helm", rolls: ["Fractured +2 to Level of Socketed Aura Gems (the base to buy)","Implicit 12% mana reservation efficiency + 10% more as a mod","+2 to Level of Socketed AoE Gems, 100% increased energy shield, lightning res"],
            icon: "Lich's Circlet", name: "Lich's Circlet: +2 aura gems, +2 AoE gems, reservation", kind: "rare", cost: "~7d", div: 7,
            what: "His craft: fracture +2 auras, Essence of Loathing for a top res, Eldritch currency for top % ES, then +2 AoE gems. Full steps are in the build's notes (My build > Notes).",
            buy: [{ label: "Helmet: +2 aura, reservation implicit", q: esQ("armour.helmet", 250, st("explicit.stat_2452998583", { min: 2 }), st("implicit.stat_4237190083", { min: 8 })) }] },
          { id: "e-body", rolls: ["20% increased effect of Non-Curse Auras, 10% mana reservation efficiency","11% physical taken as chaos (Eater implicit), +136 and 116% energy shield","His is fractured \"crit chance is increased by overcapped lightning res\""],
            icon: "Twilight Regalia", name: "Twilight Regalia: 20% aura effect, 10% reservation", kind: "rare", cost: "not priced", div: 10,
            what: "His: fractured 10% mana reservation, two top ES prefixes, phys taken as chaos. Craft steps in the notes.",
            buy: [{"label":"Body: 18%+ aura, reservation","q":{"type":"Twilight Regalia","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}},"armour_filters":{"filters":{"es":{"min":700}}}},"stats":[{"type":"and","filters":[{"id":"implicit.stat_1880071428","value":{"min":18}}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_4237190083","value":{"min":8}},{"id":"explicit.stat_1269219558","value":{"min":8}}]}]}}] },
          { id: "e-amulet", rolls: ["It shows +2 because the Focused Amulet doubles its mods: +2 all gems and +2 lightning gems","Bench craft +2 to Minimum Power Charges. Anoint Champion of the Cause"],
            icon: "Focused Amulet", name: "Focused Amulet: +2 all gems, +2 lightning gems", kind: "rare", cost: "~28d+", div: 28,
            what: "His craft: Chaos until +1 all gems, annul to it alone, then the league mechanic. Anointed Champion of the Cause.",
            buy: [{ label: "Focused Amulet +2 gems", q: { type: "Focused Amulet", stats: [{ type: "and", filters: [st("explicit.stat_4283407333", { min: 2 })] }] } }] },
          { id: "e-sceptre", rolls: ["Wrath has 30%+ increased aura effect (his 39%), +1 spell gems, +1 lightning spell gems","Bench craft \"Trigger a Socketed Spell when you Use a Skill\""],
            icon: "Opal Sceptre", name: "Rare sceptre: Wrath aura effect, +1 spell gems", kind: "rare", cost: "~1-3d", div: 2,
            what: "His: Opal Sceptre (Crusader), Wrath has 39% increased aura effect, +1 spell and +1 lightning spell gems, 40% elemental damage",
            buy: [{ label: "Sceptre: Wrath 30%+", q: { filters: { type_filters: { filters: { category: { option: "weapon.sceptre" } } } }, stats: [{ type: "and", filters: [st("explicit.stat_2181791238", { min: 30 })] }] } }] },
          { id: "mageblood", rolls: ["Any roll works: the 4 magic flasks matter more (see the next row). His: 43% crit chance during flask effect"],
            icon: "Mageblood", name: "Mageblood (4 flasks)", kind: "unique", cost: "~270d", div: 270, what: "Replaces Bated Breath", find: "mageblood" },
          { id: "mb-flasks", icon: "Granite Flask", name: "Mageblood flasks: Quicksilver, Basalt, Granite, Topaz", kind: "magic", n: 4, cost: "a few c each + crafts", div: 0.1,
            what: "With Mageblood these 4 are always on, so effect is everything and duration doesn't matter. They go leftmost, Cinderswallow last.",
            rolls: ["Prefix: \"increased effect\" (Dabbler's or Alchemist's, 25%), the reduced duration that comes with it doesn't matter",
              "His also have a crafted \"70% increased effect, Gains no Charges during Effect\"",
              "Quicksilver: of the Owl (less curse effect on you)",
              "Basalt: of the Cheetah (movement speed)",
              "Granite: of Incision (crit chance during effect)",
              "Topaz: of the Armadillo (armour during effect)"],
            buy: [{"label":"Quicksilver Flask","q":{"type":"Quicksilver Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_2448920197","value":{"min":25}},{"id":"explicit.stat_3529940209","value":{"min":25}}]},{"type":"and","filters":[{"id":"explicit.stat_4265534424"}]}]}},{"label":"Basalt Flask","q":{"type":"Basalt Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_2448920197","value":{"min":25}},{"id":"explicit.stat_3529940209","value":{"min":25}}]},{"type":"and","filters":[{"id":"explicit.stat_3182498570"}]}]}},{"label":"Granite Flask","q":{"type":"Granite Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_2448920197","value":{"min":25}},{"id":"explicit.stat_3529940209","value":{"min":25}}]},{"type":"and","filters":[{"id":"explicit.stat_2008255263"}]}]}},{"label":"Topaz Flask","q":{"type":"Topaz Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_2448920197","value":{"min":25}},{"id":"explicit.stat_3529940209","value":{"min":25}}]},{"type":"and","filters":[{"id":"explicit.stat_1693613464"}]}]}}] },
          { id: "kalandra", rolls: ["Foulborn Ventor's Gamble: 15%+ mana reservation (his 18%), +61 energy shield and +60 mana (Foulborn mods)","Kalandra's Touch copies it, so every roll counts twice: res too (his 38 / 9 / 49)"],
            icon: "Kalandra's Touch", name: "Kalandra's Touch + Foulborn Ventor's Gamble", kind: "unique", cost: "~14d + ~3d", div: 17,
            what: "Kalandra copies the other ring. His Foulborn Ventor's has +61 energy shield, +60 mana, 18% reservation.", find: "kalandra's touch",
            buy: [{ label: "Kalandra's Touch", q: { name: "Kalandra's Touch", type: "Ring" } },
              { label: "Foulborn Ventor's, 15%+ reservation", q: { term: "Foulborn Ventor's Gamble", stats: [{ type: "and", filters: [st(RESERVE, { min: 15 })] }] } }] },
          { id: "cinder", rolls: ["Enchant: \"Used when Charges reach full\" (Instilling Orb)"],
            icon: "Cinderswallow Urn", name: "Cinderswallow Urn", kind: "unique", cost: "~2d", div: 2, what: "Flask", find: "cinderswallow urn" },
          { id: "eclipse", icon: "Eclipse Support", name: "Eclipse Support", kind: "gem", cost: "~29d", div: 29, what: "With Wrath and Vaal Smite in the helmet", find: "eclipse support" },
        ] },
        { name: "Jewels", items: [
          { id: "voices", icon: "Voices", name: "Voices (3 sockets, 3 small passives)", kind: "unique", cost: "~255d", div: 255,
            what: "The 3-socket Voices holds the three shield clusters. Only the \"3 small passives\" one: the cheap ones have more passives.", find: "voices",
            buy: [{ label: "Voices, 3 sockets", q: uq("Voices", "Large Cluster Jewel", st("explicit.stat_1085446536", { min: 3, max: 3 })) }] },
          { id: "shieldcl", icon: "Large Cluster Jewel", name: "Large clusters: shield attack damage, Prodigious Defence + Riot Queller", kind: "rare", n: 3, cost: "~6-11d each", div: 9,
            what: "His third notable: Heavy Hitter (two) or Smite the Weak. Ruetoo: \"fracture Riot Queller and chaos til Prodigious Defence\".",
            buy: [{ label: "Shield cluster, Prodigious + Riot", q: { type: "Large Cluster Jewel", stats: [{ type: "and", filters: [SHIELD_CLUSTER, PRODIGIOUS, RIOT] }] } }] },
          { id: "hubris-e", icon: "Elegant Hubris", name: "Elegant Hubris, Caspiro, 130400", kind: "unique", cost: "~470d (5 listed)", div: 0,
            what: "His endgame seed. Very expensive: not counted in the totals.",
            buy: [{ label: "Elegant Hubris 130400", q: hubris(130400) }] },
          { id: "we", icon: "Watcher's Eye", name: "Watcher's Eye: Haste phasing + Determination crit", kind: "unique", cost: "~25d (phasing alone ~0.6d)", div: 25,
            what: "His also has Discipline energy shield regen: none of the three-mod ones for sale 2 Dec.", find: "watcher's eye",
            buy: [{ label: "Watcher's Eye, phasing + Determination", q: uq("Watcher's Eye", "Prismatic Jewel", WE_PHASING, WE_DET_CRIT) },
              { label: "Phasing only", q: uq("Watcher's Eye", "Prismatic Jewel", WE_PHASING) }] },
          { id: "forbidden", icon: "Forbidden Flame", name: "Forbidden Flame + Flesh: Necromancer", kind: "unique", cost: "none for sale 2 Dec", div: 0,
            what: "Gives your Scion the whole Necromancer ascendancy. Nobody was selling either half: not counted.",
            buy: [{ label: "Flame, Necromancer", q: uq("Forbidden Flame", "Crimson Jewel", st("explicit.stat_2460506030", { option: 10099 })) },
              { label: "Flesh, Necromancer", q: uq("Forbidden Flesh", "Cobalt Jewel", st("explicit.stat_1190333629", { option: 10099 })) }] },
          { id: "melding", icon: "Melding of the Flesh", name: "Melding of the Flesh", kind: "unique", cost: "~12d", div: 12, what: "All max res up to your highest (Aegis gives +5% max cold)", find: "melding of the flesh" },
          { id: "ie", icon: "Impossible Escape", name: "Impossible Escape: Pain Attunement", kind: "unique", cost: "~56d", div: 56,
            what: "Lets the tree take nodes around Pain Attunement", find: "impossible escape pain attunement",
            buy: [{ label: "Impossible Escape, Pain Attunement", q: uq("Impossible Escape", "Viridian Jewel", st("explicit.stat_2422708892", { option: 31703 })) }] },
        ] },
      ] },
    { id: "merc-end", title: "Phase 4", sub: "Endgame: the Mercenary",
      note: "His Mercenary PoB. Ruetoo's crafting steps for the gloves, boots, chest, belt and jewels are in the build's notes.",
      groups: [{ items: [
        { id: "warrant", icon: "Mercenary Warrant", name: "The long-term Mercenary: Combatant warrant", kind: "normal", cost: "~30-65d (3 Dec)", div: 30,
          what: "His gems can never be changed, so this is a one-time buy. Ruetoo's endgame Mercenary has exactly these two on Frost Blades.",
          rolls: ["Greater Elemental Damage with Attacks (Tier 3) AND Greater Hypothermia (Tier 3), both ON Frost Blades",
            "The trade site can't see which skill a support is on: most cheap \"matches\" have them on Static Strike. " +
              "My build > a Mercenary stage > \"A Mercenary like this\" > Buy checks that for you",
            "Bonus: Greater Faster Attacks on Frost Blades too (none for sale 3 Dec), Greater More Duration on Static Strike, Dash or Frostblink",
            "Never: Pierce on Frost Blades, Wild Strike, Spectral Helix",
            "Stepping stone ~20c-1d: Greater Hypothermia 3 + Elemental Damage with Attacks 2, both on Frost Blades",
            "\"Infamous\" Combatants play the same, they just roll better supports more often"],
          buy: [{ label: "Combatant warrant, both supports", q: { type: "Mercenary Warrant", stats: [
            { type: "and", filters: [st("mercenary.skill_22105"), st("mercenary.support_28416"), st("mercenary.support_53145")] },
            { type: "not", filters: [st("mercenary.skill_40957"), st("mercenary.skill_37916"), st("mercenary.skill_28988"), st("mercenary.support_56267"), st("mercenary.support_27970")] }] } }] },
        { id: "covetous", icon: "The Covetous Dark", name: "The Covetous Dark (shrine)", kind: "unique", cost: "~14d", div: 14,
          what: "Claw: blinding a rare or unique gives a random shrine; 30% chance of triple damage", find: "covetous dark",
          buy: [{ label: "Covetous Dark, shrine", q: uq("The Covetous Dark", "Eye Gouger", st("explicit.stat_3653779134")) }] },
        { id: "m-gloves", rolls: ["Ruetoo: 50% increased damage when chilled (fractured), 14-16% attack speed, abyss socket","Implicits: \"Strike skills target 2 more enemies\" (Exarch) + Lightning Exposure (Eater)"],
            icon: "Leviathan Gauntlets", name: "Gloves: 50% damage vs chilled, attack speed, abyss socket", kind: "rare", cost: "~23d with a fractured abyss socket (30 Nov)", div: 23,
          what: "His: strike targets + Lightning Exposure implicits, cold to attacks, 16% attack speed, life, res. Ruetoo: any temple-mod gloves, harvest bench until 50% damage when chilled, then fracture.",
          buy: [{ label: "Gloves, fractured abyss socket", q: { filters: { type_filters: { filters: { category: { option: "armour.gloves" } } } }, stats: [{ type: "and", filters: [st("fractured.stat_3527617737")] }] } }] },
        { id: "m-chest", icon: "Conquest Lamellar", name: "Chest: fractured abyss socket, spell suppression, life", kind: "rare", cost: "~24d", div: 24,
          what: "Ruetoo: fracture the abyss socket, Essence of Envy until suppress, Eldritch currency for top life or armour/evasion.",
          buy: [{ label: "Chest, fractured abyss socket", q: { filters: { type_filters: { filters: { category: { option: "armour.chest" } } } }, stats: [{ type: "and", filters: [st("fractured.stat_3527617737")] }] } }] },
        { id: "m-boots", icon: "Wyvernscale Boots", name: "Boots: fractured abyss socket, suppression", kind: "rare", cost: "~23d (30 Nov)", div: 23,
          what: "Ruetoo: Chaos until top suppress, annul to an open suffix, then Veiled Chaos for avoid ailments. Or just Replica Abyssus (he says) if you can't get one.",
          buy: [{ label: "Boots, fractured abyss socket", q: { filters: { type_filters: { filters: { category: { option: "armour.boots" } } } }, stats: [{ type: "and", filters: [st("fractured.stat_3527617737")] }] } }] },
        { id: "m-belt", rolls: ["Ruetoo: Cord Belt item level 86, 43%+ elemental damage with attacks, 120+ life","Then chaos res, cold res. Anoint Forces of Nature"],
            icon: "Cord Belt", name: "Cord Belt: life, elemental attack damage, chaos res", kind: "rare", cost: "not priced", div: 2,
          what: "His: +144 life, 50% elemental damage with attacks, 25% elemental damage, cold and chaos res. Anointed Forces of Nature.",
          buy: [{"label":"Cord Belt","q":{"type":"Cord Belt","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":120}},{"id":"explicit.stat_387439868","value":{"min":43}},{"id":"pseudo.pseudo_total_chaos_resistance","value":{"min":20}}]}]}}] },
        { id: "m-abyss", icon: "Murderous Eye Jewel", name: "Abyss jewels: fractured attack speed if crit recently", kind: "rare", n: 4, cost: "~1c each to start, then craft", div: 0.05,
          what: "Ruetoo: fractured ilvl 85 attack speed if you've crit recently, reforge crit for multi, then damage. One per socket (helmet Abyssus, gloves, chest, boots).",
          buy: [{ label: "Abyss jewel, fractured attack speed", q: { filters: { type_filters: { filters: { category: { option: "jewel.abyss" } } } }, stats: [{ type: "and", filters: [st("fractured.stat_1585344030")] }] } }] },
        { id: "m-cinder", rolls: ["Enchant: \"Used when Charges reach full\" (Instilling Orb)"],
            icon: "Cinderswallow Urn", name: "Cinderswallow Urn (his)", kind: "unique", cost: "~2d", div: 2, what: "", find: "cinderswallow urn" },
      ] }] },
  ],
};

/** MasterT's STARS ALIGNED Holy Fire Elementalist (3.30, posted 4 Dec 2026): his mobalytics guide + video youtu.be/tZZA733kaA8.
 *  Phase 1-2 = his "Stars NOT Aligned" PoB piece by piece (Headhunter on its own), then the skippable extras, then his
 *  hand-crafted "Stars ALIGNED" chase. Path of Building 2.69 with his settings: NOT Aligned 25.1M DPS, 6.4k ES, 232k EHP
 *  (matches his page); ALIGNED 31.0M. Prices from poe.ninja (3 Dec) and live trade searches 4 Dec (Covens). Build: tools/mastert_holyfire. */
const ES_TATTOO = "Tattoo of the Hinekora Warrior";
const MASTERT_HF: Guide = {
  id: "mastert-holyfire",
  name: "Holy Fire Elementalist",
  intro: "MasterT's Divine Ire of Holy Lightning Elementalist: press one button, like Discharge. Kills explode, explosions ignite and " +
    "spread, and whole screens chain off. Energy shield only (Chaos Inoculation), 66% block, spectres give your auras. " +
    "Path of Building with his settings: 25M DPS, 6.4k energy shield, 232k EHP (the explosion chains, the real clear, aren't counted). " +
    "MasterT: \"This guide is an ENDGAME Guide\": everything in phases 1-2 is needed or it \"will feel awkward\". " +
    "Same class as NerfDis (Witch Elementalist), so a respec, not a new character.",
  source: "MasterT's mobalytics guide (4 Dec) and video youtu.be/tZZA733kaA8. Both versions in one build in My build: " +
    "\"MasterT Holy Fire Elementalist (3.30)\". Prices from poe.ninja (3 Dec) and live trade searches, Covens, 4 Dec.",
  phases: [
    { id: "setup", title: "Setup", sub: "Before you buy",
      groups: [{ items: [
        { id: "pob", icon: "", md: true, name: "Pick \"MasterT Holy Fire Elementalist (3.30)\" in My build", kind: "normal", cost: "", div: 0,
          what: "It's already in your list. Stage \"Stars NOT Aligned\" is the one to play; \"Stars ALIGNED\" is the chase; the Guide tab has his notes." },
        { id: "respec", icon: "", md: true, name: "Respec NerfDis to the \"Stars NOT Aligned\" tree", kind: "normal", cost: "", div: 0,
          what: "Chaos Inoculation (life becomes 1), Mind Over Matter, Zealot's Oath, Elemental Overload. Have the energy shield gear on first." },
        { id: "spectres", icon: "", md: true, name: "Four perfect spectres", kind: "normal", cost: "", div: 0,
          what: "Raise Spectre + Congregation gives 4: Perfect Warlord (Vitality, endurance charges), Perfect Conjurer of Rot (Malevolence), " +
            "Perfect Spirit of Fortune (Wrath; you already have one), Perfect Hydra (Hatred). The Hydra dies a lot: a Discipline spectre (Perfect Spirit of Judgement) is fine instead." },
        { id: "lycia", icon: "", md: true, name: "Pact of Lycia for standing fights", kind: "normal", cost: "", div: 0,
          what: "Swap it in for Frostblink in fortresses, blight, simulacrum, ultimatum." },
        { id: "regex", icon: "", md: true, name: "Map mods: very few it can't run", kind: "normal", cost: "", div: 0,
          what: "His map regex blocks only reflect-style mods; with recover mana/energy shield on kill on your gear it can even run no regen." },
      ] }] },
    { id: "core", title: "Phase 1", sub: "Stars NOT Aligned, everything but Headhunter (about 37d)", base: true,
      note: "MasterT: everything in this setup is needed. The rares are simple single-influence crafts (or cheap on trade).",
      groups: [
        { name: "Weapon, armour, jewellery", items: [
          { id: "wand", icon: "Grace of the Goddess", name: "Grace of the Goddess", kind: "unique", cost: "~26c", div: 0.15, find: "grace of the goddess",
            what: "Wand: lots of physical as extra fire, cold and lightning. Divine Ire's base damage is physical, so this scales it all.",
            rolls: ["Physical as extra fire / cold / lightning: higher is better. His: 52% / 45% / 45%"] },
          { id: "dragonfang", icon: "Replica Dragonfang's Flight", name: "Replica Dragonfang's Flight, +3 Divine Ire", kind: "unique", cost: "~3-5c (148 listed)", div: 0.03,
            what: "Amulet: +3 to Divine Ire gems (the Stars Aligned version swaps it for Venarius' Astrolabe).", find: "replica dragonfang's flight divine ire",
            buy: [{ label: "Dragonfang +3 Divine Ire", q: uq("Replica Dragonfang's Flight", "Onyx Amulet", st("explicit.indexable_skill_191", { min: 3 })) }] },
          { id: "helmet", icon: "Archdemon Crown", name: "Helmet: \"Socketed Gems deal more Elemental Damage\" + Burning Damage support", kind: "rare", cost: "~0.5d (both mods); +2 AoE more", div: 0.5,
            what: "Archdemon Crown, Elder + any influence. Unveil +2 to socketed skill gems on the prefix: \"a very powerful like seven link helmet pretty easily\" (Divine Ire goes here).",
            rolls: ["His: Socketed Gems deal 30% more Elemental Damage, supported by level 20 Burning Damage, +2 AoE gems, +2 skill gems / -2 support gems",
              "Hypothermia support instead of Burning Damage also works, he says", "Item rarity and lightning res on his"],
            buy: [{ label: "Helmet: more elemental + Burning Damage", q: rareQ("armour.helmet", st("explicit.stat_3835899275"), st("explicit.effect_1200122555")) }] },
          { id: "shield", icon: "Titanium Spirit Shield", name: "Shield: Titanium Spirit Shield, recover energy shield on block", kind: "rare", cost: "~25c-1d (his roll level: 200d+)", div: 0.6,
            what: "Shaper. His cheap one: 80% chance to block, +75 ES, 102% ES, recover 5% ES when you block, avoid elemental ailments.",
            how: [["Titanium Spirit Shield", "High quality Titanium Spirit Shield, Shaper influence"],
              ["Deafening Essence of Loathing", "Essence of Loathing for increased chance to block until the energy shield is good (~10c each)"],
              ["Orb of Scouring", "Bench: \"prefixes cannot be changed\", then reforge defence until \"Recover energy shield when you block\""],
              ["Titanium Spirit Shield", "Bench craft avoid elemental ailments in the open suffix"]],
            buy: [{ label: "Shield: recover ES on block", q: { type: "Titanium Spirit Shield", stats: [{ type: "and", filters: [st("explicit.stat_1606263610")] }] } }] },
          { id: "chest", icon: "Twilight Regalia", name: "Chest: \"Enemies you Kill have a 30% chance to Explode\"", kind: "rare", cost: "~2-3d (with recover ES on kill ~30d+)", div: 2.5,
            what: "Twilight Regalia, Crusader. The explode mod is the must-have; recover energy shield or mana on kill is the nice-to-have (only 10 for sale, 30d and up).",
            rolls: ["Must: \"Enemies you Kill have a 25-30% chance to Explode, dealing a tenth of their maximum Life as Physical Damage\"",
              "Nice: \"Recover 6% of Energy Shield on Kill\" or \"Recover % of Mana on Kill\". Whichever the chest lacks, get on the Cinderswallow Urn",
              "His: +90 ES, 107% ES (about 950 energy shield)"],
            buy: [{ label: "Chest: explode, 500+ ES", q: esQ("armour.chest", 500, st("explicit.stat_3295179224")) },
              { label: "Chest: explode + recover ES on kill", q: esQ("armour.chest", 500, st("explicit.stat_3295179224"), st("explicit.stat_2406605753")) }] },
          { id: "gloves", icon: "Warlock Gloves", name: "Gloves: Fire Exposure + fire damage over time multiplier", kind: "rare", cost: "~2-8d with good ES (any ~10c)", div: 4,
            what: "Exarch/Eater implicits: \"Inflict Fire Exposure on Hit\" and \"+% to Fire Damage over Time Multiplier\". Then just high energy shield. \"This is the easiest thing.\"",
            rolls: ["His: -13% Fire Exposure, +13% fire damage over time multiplier, +46 ES, 141% ES, fire res, item rarity"],
            buy: [{ label: "Gloves: both implicits", q: { filters: { type_filters: { filters: { category: { option: "armour.gloves" } } } },
              stats: [{ type: "and", filters: [st("implicit.stat_1309840354"), st("implicit.stat_3382807662")] }] } }] },
          { id: "boots", icon: "Warlock Boots", name: "Boots: avoid shock + avoid ailments implicits", kind: "rare", cost: "~1-2d", div: 1.5,
            what: "Exarch/Eater implicits for chance to avoid shock and avoid elemental ailments, then bench craft 25% + 25%: 100% avoid shock, which Stormshroud turns into all ailments.",
            rolls: ["His: 33-35% avoid shock, 15-17% avoid ailments (implicits), +43 ES, 133% ES, lightning res, crafted 21-25% avoid ailments",
              "He skipped movement speed for energy shield: Headhunter gives plenty of speed"],
            buy: [{ label: "Boots: avoid shock implicit, 250+ ES", q: esQ("armour.boots", 250, st("implicit.stat_1871765599")) }] },
          { id: "cotv", icon: "Call of the Void", name: "Call of the Void", kind: "unique", cost: "~8c", div: 0.05, find: "call of the void",
            what: "Ring: all hits can chill (the cheap version doesn't shock everything, so this is how you chill)." },
          { id: "cogwork", icon: "Cogwork Ring", name: "Cogwork Ring: Warlord \"Curse Enemies with Flammability on Hit\"", kind: "rare", cost: "~1d", div: 1,
            what: "Flammability on hit is what makes Witchbane work. His: +16% all res, +47% cold res, dot multiplier.",
            rolls: ["Must: Curse Enemies with Flammability on Hit (Warlord)", "Then resistances; reduced effect of curses on you is the aligned one's bonus"],
            buy: [{ label: "Cogwork Ring: Flammability on Hit", q: { type: "Cogwork Ring", stats: [{ type: "and", filters: [st("explicit.stat_338121249")] }] } }] },
          { id: "voideye", icon: "Voideye", name: "Voideye", kind: "unique", cost: "~1c", div: 0.01, find: "voideye",
            what: "The third ring (Elementalist): +5 to the gem in it." },
        ] },
        { name: "Flasks", items: [
          { id: "oriath", icon: "Oriath's End", name: "Oriath's End", kind: "unique", cost: "~5d", div: 5, find: "oriath's end",
            what: "Kills explode for a random element, and it gives overcapped resistances. MasterT: this is why he isn't res-capped.",
            rolls: ["Enchant: \"Used when Charges reach full\" (Instilling Orb)", "Explode chance 25-30%: his 29%"] },
          { id: "cinder", icon: "Cinderswallow Urn", name: "Cinderswallow Urn: recover mana on kill", kind: "unique", cost: "~1.3d", div: 1.3, find: "cinderswallow urn",
            what: "Recover mana (or energy shield) on kill, whichever your chest doesn't have. Lets you run no-regen maps.",
            rolls: ["Suffix: recover mana on kill (if your chest has recover energy shield)"] },
          { id: "atziri", icon: "Atziri's Promise", name: "Atziri's Promise", kind: "unique", cost: "~3c", div: 0.02, find: "atziri's promise",
            what: "Elemental damage as extra chaos: a few million more DPS. Or Rumi's Concoction for capped spell block." },
          { id: "flasks", icon: "Quicksilver Flask", name: "Quicksilver and gold flask with item rarity", kind: "magic", n: 2, cost: "a few c", div: 0.05,
            what: "His: a quicksilver with rarity crafted, a gold flask for rarity (Wine of the Prophet was \"extra flex\").",
            buy: [{"label":"Quicksilver Flask","q":{"type":"Quicksilver Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"count","value":{"min":1},"filters":[{"id":"crafted.stat_3251705960"},{"id":"explicit.stat_3251705960"},{"id":"explicit.stat_1740200922"}]}]}},{"label":"Gold Flask","q":{"type":"Gold Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}}}}] },
        ] },
        { name: "Jewels and tree", items: [
          { id: "hubris", icon: "Elegant Hubris", name: "Elegant Hubris (Caspiro), Supreme Ostentation", kind: "unique", cost: "~1d (10,000 listed)", div: 1,
            what: "Removes attribute needs so you can tattoo everything. Try for one of \"Minions deal increased damage\" (better, all explosions) or \"increased Physical Damage\". " +
              "His is 79620; don't overspend on the seed.",
            buy: [{ label: "Elegant Hubris (Caspiro)", q: uq("Elegant Hubris", "Timeless Jewel", st("explicit.pseudo_timeless_jewel_caspiro")) }] },
          { id: "tattoos", icon: ES_TATTOO, name: "Tattoos: 23 Hinekora Warrior (3% energy shield), 3 Ngamahu Warrior (fire), 1 Deathwarden", kind: "currency", cost: "~16c each", div: 2.2,
            what: "His tree: 23 energy shield tattoos took him from 4k to 5.7k ES. 3 fire damage, 1 reduced curse effect.", find: "tattoo of the hinekora warrior",
            buy: [{ label: "Hinekora Warrior tattoo", q: { term: ES_TATTOO } }] },
          { id: "runegraft", icon: "Runegraft of Treachery", name: "Runegraft of Treachery", kind: "currency", cost: "~38c", div: 0.22, find: "runegraft of treachery",
            what: "15% reservation efficiency, so the heralds and Tempest Shield fit.",
            buy: [{"label":"Runegraft of Treachery","ex":"runegraft-of-treachery"}] },
          { id: "large", icon: "Large Cluster Jewel", name: "Large clusters: minion damage with Primordial Bond", kind: "rare", n: 2, cost: "~10-20c each", div: 0.1,
            what: "8 passives, minion damage, Primordial Bond: generic damage per golem (you have four), which scales every explosion.",
            buy: [{ label: "Large cluster, minion damage, Primordial Bond", q: { type: "Large Cluster Jewel", stats: [{ type: "and", filters: [st("enchant.stat_3948993189", { option: 17 }), st("explicit.stat_622362787")] }] } }] },
          { id: "medium", icon: "Medium Cluster Jewel", name: "Medium cluster: area damage with Expansive Might", kind: "rare", cost: "a few c", div: 0.02,
            what: "Just more area for longer explosion chains (Expansive Might grows it while you stand still).",
            buy: [{ label: "Medium cluster, area, Expansive Might", q: { type: "Medium Cluster Jewel", stats: [{ type: "and", filters: [st("enchant.stat_3948993189", { option: 31 }), st("explicit.stat_394918362")] }] } }] },
          { id: "unnatural", icon: "Unnatural Instinct", name: "Unnatural Instinct", kind: "unique", cost: "~3d", div: 3, find: "unnatural instinct",
            what: "With The Light of Meaning beside it: \"a ton of fire damage\"." },
          { id: "lom", icon: "The Light of Meaning", name: "The Light of Meaning: fire damage", kind: "unique", cost: "~10c", div: 0.06, find: "light of meaning fire",
            what: "Passives in radius also grant increased fire damage. (Increased energy shield instead is the tankier choice.)" },
          { id: "storm", icon: "Stormshroud", name: "Stormshroud", kind: "unique", cost: "~2.7d", div: 2.7, find: "stormshroud",
            what: "Avoid shock counts for all elemental ailments: with 100% on the boots you're immune." },
          { id: "rarejewels", icon: "Cobalt Jewel", name: "Rare jewels: damage, corrupted blood immunity", kind: "rare", n: 3, cost: "a few c each", div: 0.05,
            what: "His: generic damage, minion damage, area; one with \"Corrupted Blood cannot be inflicted on you\".",
            buy: [{"label":"Jewel: damage, minion, area","q":{"filters":{"type_filters":{"filters":{"category":{"option":"jewel.base"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2154246560"},{"id":"explicit.stat_1589917703"},{"id":"explicit.stat_4251717817"}]}]}},{"label":"Jewel: Corrupted Blood immunity","q":{"filters":{"type_filters":{"filters":{"category":{"option":"jewel.base"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"implicit.stat_1658498488"}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_2154246560"},{"id":"explicit.stat_1589917703"},{"id":"explicit.stat_4251717817"}]}]}}] },
        ] },
        { name: "Gems", items: [
          { id: "divineire", icon: "Divine Ire of Holy Lightning", name: "Divine Ire of Holy Lightning, level 21", kind: "gem", cost: "~1c (21 corrupt yourself)", div: 0.05, find: "divine ire of holy lightning",
            what: "In the helmet.", gems: [{ skill: "Divine Ire of Holy Lightning", sups: ["Annihilation", "Inspiration", "Cruelty"] }] },
          { id: "congregation", icon: "Congregation Support", name: "Congregation Support", kind: "gem", cost: "~4.3d", div: 4.3, find: "congregation support",
            what: "One more spectre. The chest 6-link:", gems: [{ skill: "Raise Spectre", sups: ["Minion Life", "Elemental Army", "Congregation", "Animate Guardian", "Meat Shield"] }] },
          { id: "gems", icon: "Herald of Ash", name: "The rest of the gems", kind: "gem", cost: "~1c each", div: 0.2,
            what: "Flammability goes in the ring. Hover a gem to see what it does.", gemList: ["Herald of Ash", "Herald of Purity", "Herald of Ice", "Tempest Shield", "Arctic Armour", "Steelskin", "Annihilation", "Summon Stone Golem", "Summon Flame Golem", "Summon Lightning Golem", "Summon Chaos Golem", "Automation", "Convocation", "Frostblink", "Flammability"] },
        ] },
        { name: "Animate Guardian (cheap)", items: [
          { id: "ag-cheap", icon: "Dying Breath", name: "Dying Breath, Garb of the Ephemeral, Southbound, Legacy of Fury, Leer Cast", kind: "unique", cost: "~2.5d", div: 2.5,
            what: "Kingmaker is the endgame weapon (Phase 3). Garb's implicits don't matter (chaos res or life if you can). Legacy of Fury scorches: with shock, chill and ignite that's every ailment, 12% more damage taken.",
            buy: [{ label: "Garb of the Ephemeral", q: { name: "Garb of the Ephemeral", type: "Savant's Robe" } }] },
        ] },
        { name: "Wickerman", items: [
          { id: "w-head", icon: "Sirus' Head", name: "Greater Sirus' Head", kind: "normal", cost: "a few c", div: 0.02, what: "10% chance to explode for a random element",
            buy: [{ label: "Greater Sirus' Head", q: { term: "Greater Sirus' Head" } }] },
          { id: "w-body", icon: "Nightmarish Core of the Unbreakable", name: "Nightmarish Core of the Unbreakable", kind: "normal", cost: "a few c", div: 0.02, what: "Enemies take 3% more damage per ailment you inflicted (you inflict four)",
            buy: [{ label: "Nightmarish Core of the Unbreakable", q: { term: "Nightmarish Core of the Unbreakable" } }] },
          { id: "w-arm", icon: "Nightmarish Book of Depravity", name: "Nightmarish Book of Depravity", kind: "normal", cost: "a few c", div: 0.02, what: "Chance to gain a frenzy charge on hit",
            buy: [{ label: "Nightmarish Book of Depravity", q: { term: "Nightmarish Book of Depravity" } }] },
          { id: "w-leg", icon: "Prosthetic Leg", name: "Greater Prosthetic Leg", kind: "normal", cost: "~3d", div: 3.1, what: "Ignites spread to enemies nearby",
            buy: [{ label: "Greater Prosthetic Leg", q: { term: "Greater Prosthetic Leg" } }] },
        ] },
      ] },
    { id: "hh", title: "Phase 2", sub: "Headhunter (about 115d)", base: true,
      note: "MasterT: a very strong Headhunter character, because Divine Ire's damage is base physical and Headhunter's buffs scale it massively.",
      after: "Baseline done: his Stars NOT Aligned setup. Everything after this is extra.",
      groups: [{ items: [
        { id: "headhunter", icon: "Headhunter", name: "Headhunter", kind: "unique", cost: "~115d", div: 115, find: "headhunter",
          what: "Belt: gain a rare monster's mods when you kill it. Plain one is fine (Foulborn ones are 360d+)." },
      ] }] },
    { id: "extras", title: "Phase 3", sub: "Skippable but strong (about 103d)",
      groups: [{ items: [
        { id: "witchbane", icon: "Witchbane", name: "Foulborn Witchbane (Curse Explosion)", kind: "unique", cost: "~70d (16 listed)", div: 70, find: "witchbane explode",
          what: "Cursed enemies explode for a quarter of their life as chaos. MasterT: skippable \"but it will hurt the explode chains drastically\". The Flammability ring curses them.",
          buy: [{ label: "Foulborn Witchbane, curse explosion", q: { term: "Foulborn Witchbane", stats: [{ type: "and", filters: [st("explicit.stat_1763939859")] }] } }] },
        { id: "kingmaker", icon: "Kingmaker", name: "Kingmaker (Animate Guardian)", kind: "unique", cost: "~32d", div: 32, find: "kingmaker",
          what: "Animate Guardian's weapon: allies near it get culling strike, crit multiplier and fortification. Dying Breath until then." },
        { id: "we", icon: "Watcher's Eye", name: "Watcher's Eye: Malevolence (ailments faster)", kind: "unique", cost: "~25-40c", div: 0.2,
          what: "MasterT: Hatred mods die with the Hydra, \"try to get malevolence modifiers on it instead\". His has Hatred phys-to-cold, Hatred cold damage, Malevolence ailments faster.",
          buy: [{ label: "Watcher's Eye: Malevolence ailments faster", q: uq("Watcher's Eye", "Prismatic Jewel", st("explicit.stat_3468843137")) }] },
        { id: "sublime", icon: "Sublime Vision", name: "Sublime Vision (Vitality: regenerate when hit)", kind: "unique", cost: "~50-80c", div: 0.4,
          what: "Extra recovery, \"not needed\". The Warlord spectre's Vitality turns it on.",
          buy: [{ label: "Sublime Vision, Vitality", q: uq("Sublime Vision", "Prismatic Jewel", st("explicit.stat_1366273824")) }] },
      ] }] },
    { id: "aligned", title: "Phase 4", sub: "Stars ALIGNED: the chase (31M DPS)",
      note: "MasterT: keep this \"as a fun chase option\": the gear is hand-crafted (beast locking) and \"you will most likely not find that gear on trade\". His chest alone took 40-50d of beasts.",
      groups: [{ items: [
        { id: "astrolabe", icon: "Venarius' Astrolabe", name: "Venarius' Astrolabe", kind: "unique", cost: "~40c", div: 0.23, find: "venarius' astrolabe",
          what: "With six influence types on your other gear: Elemental Conflux and +3 to elemental skill and support gems. Replaces the Dragonfang." },
        { id: "berek", icon: "Berek's Respite", name: "Foulborn Berek's Respite (Shock Explosion)", kind: "unique", cost: "~2d", div: 2, find: "berek's respite",
          what: "Replaces Call of the Void: shocked enemies explode, and ignites jump on kill. The Astrolabe's Conflux shocks everything." },
        { id: "influence", icon: "Awakener's Orb", name: "Six influences across the gear (all crafted)", kind: "rare", cost: "~50-100d of crafting", div: 0,
          what: "Helmet Shaper+Elder, shield Shaper+Redeemer (Awakener's Orb), chest Shaper+Crusader (recover ES on kill + explode, beast locking), " +
            "boots Shaper+Hunter (Essence of Torment for avoid shock), Cogwork ring Shaper+Warlord (Flammability + 45% reduced curse effect). Gloves stay Exarch/Eater.",
          buy: [] },
        { id: "bbd", icon: "Bound By Destiny", name: "Bound By Destiny", kind: "unique", cost: "~10c", div: 0.06, find: "bound by destiny",
          what: "With 6 Shaper items: 15% of physical as extra of each element. Consecrated ground while still (2 Crusader items): curse immunity with the ring and one tattoo." },
        { id: "w-elder", icon: "Elder's Head", name: "Greater Elder's Head (Wickerman)", kind: "normal", cost: "a few c", div: 0.02,
          what: "Chilled enemies can be shattered: Herald of Ice pops. Swaps for the Sirus head.",
          buy: [{ label: "Greater Elder's Head", q: { term: "Greater Elder's Head" } }] },
      ] }] },
  ],
};

/** Shayd's Wretched Defiler Spectre Necromancer (maxroll, 3.30, updated 3 Dec 2026). PoB: maxroll.gg/poe/pob/w41lw40g
 *  (gear sets DefilerSwap, DoryaniSwap, Endgame, Aspirational). Prices: poe.ninja 3 Dec; rares and rolled uniques are
 *  estimates (the trade site showed a human check from this session, so nothing was searched live). */
const SHAYD_WD: Guide = {
  id: "shayd-defiler",
  name: "Wretched Defiler Spectres",
  intro: "Shayd's Wretched Defiler Spectre Necromancer: you walk, ten spiders fire nine lightning projectiles each that pierce and return, " +
    "and the screen empties. Almost no buttons (Bone Offering and Desecrate fire themselves from the wand). " +
    "Phase 1 is the Wretched Defiler swap (a great mapper); Phase 2 adds Doryani's Prototype, which Shayd says turns it into an all-rounder that " +
    "\"easily\" kills pinnacle bosses. Phases 1-2 are about 100d with clean reflected jewellery (about 65d if you craft it). Same base class as your Elementalist (Witch), so you keep level 95.",
  source: "Shayd's maxroll guide (updated 3 Dec) and its Path of Building (maxroll.gg/poe/pob/w41lw40g, paste it into My build). " +
    "Videos: youtube.com/@ShaydPoE. Prices from poe.ninja (3 Dec). Rares and items needing a certain roll are estimates (marked est.): press Buy to see live prices.",
  phases: [
    { id: "setup", title: "Setup", sub: "Before you buy",
      groups: [{ items: [
        { id: "pob", icon: "Raise Spectre", md: true, name: "Add the build to My build: paste **maxroll.gg/poe/pob/w41lw40g**", kind: "normal", cost: "", div: 0,
          what: "My build > Add build. Stages to follow: \"DefilerSwap\" (Phase 1), \"DoryaniSwap\" (Phase 2), \"Endgame\" (Phase 3). Ignore the levelling and Early Mapping stages: you're already 95." },
      ] }] },
    { id: "defiler", title: "Phase 1", sub: "Wretched Defiler swap (about 8d)", base: true,
      note: "Shayd: you can swap once you reach Raise Spectre level 25 (every +level mod below), have Wraithlord, Lioneye's Vision, a 25% 2% large cluster and a Perfect Spirit of Fortune.",
      groups: [
        { name: "Armour and weapons", items: [
          { id: "wraithlord", icon: "Wraithlord", name: "Wraithlord, +2 to minion skill gems", kind: "unique", cost: "~14c (+2 roll est. ~0.5d)", div: 0.5, find: "wraithlord",
            what: "\"Your biggest priority\": doubles your spectres from 4 to 8. Four abyss sockets for Ghastly Eye jewels.",
            rolls: ["\"+(1-2) to Level of all Minion Skill Gems\": get the +2 if you can afford it",
              "If +2 is too dear, a wand with both +1 spell and +1 minion gems makes up for it"] },
          { id: "lioneye", icon: "Lioneye's Vision", name: "Lioneye's Vision", kind: "unique", cost: "~3c", div: 0.02, find: "lioneye's vision",
            what: "Socketed gems get level 15 Pierce: a 7-link for the Defilers. Armour and life.",
            rolls: ["Nice corruption: \"+1 to Level of Socketed Gems\" or \"50% reduced Extra Damage taken from Critical Strikes\""] },
          { id: "wand", icon: "Convening Wand", name: "Wand: +1 minion gems, minion damage, minion attack and cast speed", kind: "rare", cost: "est. 1-2d", div: 1.5,
            what: "Convening Wand with an open suffix, then bench craft \"Trigger a Socketed Spell when you Use a Skill\": it fires Bone Offering for you.",
            rolls: ["His: +1 to Level of all Minion Skill Gems, Minions deal 62% increased Damage, Minions have 18% increased Attack and Cast Speed",
              "Crafted: Trigger a Socketed Spell when you Use a Skill (8 second cooldown)"],
            buy: [{"label":"Convening Wand","q":{"type":"Convening Wand","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2162097452","value":{"min":1}},{"id":"explicit.stat_1589917703","value":{"min":50}},{"id":"explicit.stat_3091578504","value":{"min":15}}]},{"type":"count","value":{"min":1},"filters":[{"id":"crafted.stat_3079007202"},{"id":"pseudo.pseudo_number_of_empty_suffix_mods","value":{"min":1}}]}]}}] },
          { id: "shield", icon: "Fossilised Spirit Shield", name: "Shield: +1 minion gems, block, life, resistances", kind: "rare", cost: "est. ~1d", div: 1,
            what: "Fossilised Spirit Shield.",
            rolls: ["His: +1 to Level of all Minion Skill Gems, 51% increased Chance to Block, +113 life, cold and fire/lightning res, minion damage"],
            buy: [{"label":"Fossilised Spirit Shield","q":{"type":"Fossilised Spirit Shield","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2162097452","value":{"min":1}},{"id":"explicit.stat_2481353198","value":{"min":40}},{"id":"pseudo.pseudo_total_life","value":{"min":90}},{"id":"pseudo.pseudo_total_elemental_resistance","value":{"min":40}}]}]}}] },
          { id: "gloves", icon: "Martyr Gloves", name: "Gloves: minion damage implicit, life, resistances, Dexterity", kind: "rare", cost: "est. ~0.3d", div: 0.3,
            what: "Eater of Worlds implicit \"Minions deal % increased Damage\". Dexterity helps reach 114 for level 21 Pierce later.",
            rolls: ["His: +48 Dexterity, +111 life, lightning and chaos res"],
            buy: [{"label":"Gloves","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.gloves"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"implicit.stat_1589917703"},{"id":"pseudo.pseudo_total_life","value":{"min":90}},{"id":"pseudo.pseudo_total_resistance","value":{"min":40}},{"id":"pseudo.pseudo_total_dexterity","value":{"min":40}}]}]}}] },
          { id: "boots", icon: "Paladin Boots", name: "Boots: +1 to Raise Spectre gems, movement speed, life", kind: "rare", cost: "est. ~1d", div: 1,
            what: "Elder influence for the +1 Raise Spectre mod. Needed to hit Raise Spectre level 25 (3 spectres instead of 2).",
            rolls: ["His: +1 to Level of all Raise Spectre Gems, 18-20% movement speed, +112 life, cold res, 100% avoid chill"],
            buy: [{"label":"Boots","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.boots"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_3235814433","value":{"min":1}},{"id":"pseudo.pseudo_increased_movement_speed","value":{"min":18}},{"id":"pseudo.pseudo_total_life","value":{"min":90}}]}]}}] },
          { id: "amulet", icon: "Carrion Queen Talisman", name: "Amulet: Carrion Queen Talisman, life and resistances", kind: "rare", cost: "est. ~0.5d", div: 0.5,
            what: "The talisman base itself gives +1 to maximum number of spectres. Can't be anointed, so no oils needed.",
            rolls: ["His: +109 life, cold and chaos res, lightning and chaos res"],
            buy: [{"label":"Carrion Queen Talisman","q":{"type":"Carrion Queen Talisman","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":90}},{"id":"pseudo.pseudo_total_resistance","value":{"min":50}}]}]}}] },
          { id: "ring1", icon: "Bone Ring", name: "Ring: Bone Ring, minion damage and speed, life, mana cost craft", kind: "rare", cost: "est. ~0.3d", div: 0.3,
            what: "The Bone Ring implicit gives minions elemental resistances.",
            rolls: ["His: Minions deal 35% increased Damage, Minions have 13% increased Attack and Cast Speed, +88 life, fire res, crafted -6 to -7 mana cost"],
            buy: [{"label":"Bone Ring","q":{"type":"Bone Ring","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_1589917703","value":{"min":30}},{"id":"explicit.stat_3091578504","value":{"min":11}},{"id":"pseudo.pseudo_total_life","value":{"min":75}}]},{"type":"count","value":{"min":1},"filters":[{"id":"crafted.stat_677564538"},{"id":"pseudo.pseudo_number_of_empty_prefix_mods","value":{"min":1}}]}]}}] },
          { id: "ring2", icon: "Amethyst Ring", name: "Ring: life, resistances, Dexterity", kind: "rare", cost: "est. ~0.2d", div: 0.2,
            what: "Plug resistance holes.", rolls: ["His: +50 Dexterity, +88 life, chaos res, fire and chaos res"],
            buy: [{"label":"Ring","q":{"filters":{"type_filters":{"filters":{"category":{"option":"accessory.ring"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":75}},{"id":"pseudo.pseudo_total_resistance","value":{"min":40}},{"id":"pseudo.pseudo_total_dexterity","value":{"min":40}}]}]}}] },
          { id: "darkness", icon: "Darkness Enthroned", name: "Darkness Enthroned, 80%+", kind: "unique", cost: "~2c", div: 0.02, find: "darkness enthroned",
            what: "Belt: two abyss sockets, and the jewels in it are much stronger.", rolls: ["Effect of socketed abyss jewels 80%+ (his 100%)"] },
        ] },
        { name: "Jewels", items: [
          { id: "ghastly", icon: "Ghastly Eye Jewel", name: "Ghastly Eye jewels: life + minion cast speed", kind: "rare", n: 6, cost: "est. 10-20c each", div: 0.1,
            what: "4 in Wraithlord, 2 in the belt. All need life. Spread one of each over them: avoid shock, avoid freeze, minions taunt on hit, minions add lightning damage.",
            rolls: ["Each: +30 life or more and \"Minions have % increased Cast Speed\"", "Once each across the set: avoid shock, avoid freeze, taunt on hit, adds lightning damage"],
            buy: [{"label":"Ghastly Eye","q":{"type":"Ghastly Eye Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":30}},{"id":"explicit.stat_4000101551"}]}]}},{"label":"With avoid shock","q":{"type":"Ghastly Eye Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":30}},{"id":"explicit.stat_4000101551"},{"id":"explicit.stat_1871765599"}]}]}},{"label":"With avoid freeze","q":{"type":"Ghastly Eye Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":30}},{"id":"explicit.stat_4000101551"},{"id":"explicit.stat_1514829491"}]}]}},{"label":"With minion taunt","q":{"type":"Ghastly Eye Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":30}},{"id":"explicit.stat_4000101551"},{"id":"explicit.stat_2911442053"}]}]}},{"label":"With minion lightning","q":{"type":"Ghastly Eye Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":30}},{"id":"explicit.stat_4000101551"},{"id":"explicit.stat_2930653471"}]}]}}] },
          { id: "cluster", icon: "Large Cluster Jewel", name: "Large cluster: 12 passives, minion damage, 25% effect, 2% attack and cast speed", kind: "rare", cost: "est. ~1d", div: 1,
            what: "Shayd: \"crucial\". A resistance roll on it helps cap resistances if it isn't much dearer.",
            rolls: ["Adds 12 Passive Skills, 2 Jewel Sockets", "Added Small Passive Skills have 25% increased Effect", "Minions have 2% increased Attack and Cast Speed"],
            buy: [{"label":"Large Cluster Jewel","q":{"type":"Large Cluster Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3948993189","value":{"option":17}},{"id":"enchant.stat_3086156145","value":{"min":12}},{"id":"enchant.stat_4079888060","value":{"min":2}},{"id":"explicit.stat_2618549697","value":{"min":25}},{"id":"explicit.stat_2310019673","value":{"min":2}}]}]}}] },
          { id: "hunger", icon: "Unending Hunger", name: "Unending Hunger", kind: "unique", cost: "~15c", div: 0.09, find: "unending hunger",
            what: "Spectres gain Soul Eater on kill: up to 225% more cast speed while mapping." },
          { id: "smalls", icon: "Small Cluster Jewel", name: "Small cluster: Enduring Composure (armour, 2 passives)", kind: "rare", cost: "est. a few c", div: 0.03,
            what: "Endurance charges after being hit.",
            buy: [{"label":"Enduring Composure","q":{"type":"Small Cluster Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2043284086"},{"id":"enchant.stat_3086156145","value":{"max":2}}]}]}}] },
          { id: "rarejewels", icon: "Cobalt Jewel", name: "Rare jewels: life, minion damage, resistances", kind: "rare", n: 2, cost: "est. a few c each", div: 0.03,
            what: "Fill with attributes and resistances you're short of.",
            buy: [{"label":"Jewel","q":{"filters":{"type_filters":{"filters":{"category":{"option":"jewel"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_983749596","value":{"min":5}},{"id":"explicit.stat_1589917703"},{"id":"pseudo.pseudo_total_elemental_resistance","value":{"min":10}}]}]}}] },
        ] },
        { name: "Spectres, gems and flasks", items: [
          { id: "fortune", icon: "Perfect Spirit of Fortune", name: "Perfect Spirit of Fortune", kind: "normal", cost: "~20c", div: 0.12, find: "perfect spirit of fortune",
            what: "Corpse item: Wrath and \"Lightning Damage is Lucky\", about 33% more damage." },
          { id: "warrior", icon: "Perfect Forest Warrior", name: "Perfect Forest Warrior", kind: "normal", cost: "~8c", div: 0.05, find: "perfect forest warrior",
            what: "Corpse item: Onslaught for you and minions, and culling." },
          { id: "gems6", icon: "Raise Spectre", name: "The 6-link: Raise Spectre 20/20", kind: "gem", gems: [{ skill: "Raise Spectre", sups: ["Spell Echo", "Minion Damage", "Controlled Destruction", "Lightning Penetration", "Returning Projectiles"] }], cost: "a few c", div: 0.05,
            what: "In Lioneye's Vision (it adds Pierce). Returning Projectiles can lag some PCs: if so, leave it out.", buy: [{ label: "Raise Spectre", q: { term: "Raise Spectre" } }] },
          { id: "gemsup", icon: "Feeding Frenzy Support", name: "Support spectre link (Raise Spectre 20/20)", kind: "gem", gems: [{ skill: "Raise Spectre", sups: ["Feeding Frenzy", "Elemental Army", "Conductivity"] }], cost: "a few c", div: 0.02,
            what: "In the boots: this Raise Spectre is only for the Perfect corpses." },
          { id: "gemsrest", icon: "Automation", name: "Other gems", kind: "gem", gems: [{ skill: "Desecrate", sups: ["Bone Offering", "Flesh and Stone"], note: "wand" }, { skill: "Convocation", sups: ["Automation"], note: "gloves" }, { skill: "Zealotry", sups: ["Generosity"], note: "gloves" }, { skill: "Haste", sups: [] }, { skill: "Shield Charge", sups: [] }, { skill: "Frostblink", sups: [] }], cost: "a few c", div: 0.05,
            what: "Hover a gem to see what it does." },
          { id: "flasks", icon: "Quicksilver Flask", name: "Flasks: instant life flask + four \"Used when Charges reach full\" flasks", kind: "magic", n: 5, cost: "a few c each", div: 0.03,
            what: "Divine Life Flask (instant, removes bleed). Quicksilver, Granite, Quartz (reduced curse effect), Gold (rarity).",
            rolls: ["Prefix: Flagellant's (gain 3 charges when hit)", "Enchant: Used when Charges reach full (Instilling Orb)"],
            buy: [{"label":"Divine Life","q":{"type":"Divine Life Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_1526933524"},{"id":"explicit.stat_182714578"}]}]}},{"label":"Quicksilver","q":{"type":"Quicksilver Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_1582728645","value":{"min":3}},{"id":"enchant.stat_3287581721"}]}]}},{"label":"Granite","q":{"type":"Granite Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_1582728645","value":{"min":3}},{"id":"enchant.stat_3287581721"}]}]}},{"label":"Quartz","q":{"type":"Quartz Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_1582728645","value":{"min":3}},{"id":"enchant.stat_3287581721"},{"id":"explicit.stat_4265534424"}]}]}},{"label":"Gold","q":{"type":"Gold Flask","filters":{"type_filters":{"filters":{"rarity":{"option":"magic"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_1582728645","value":{"min":3}},{"id":"enchant.stat_3287581721"}]}]}}] },
          { id: "wicker1", icon: "", md: true, name: "Wickerman: Flayed Visage, Ornate Torso, Solar Shield, Sea Witch's Tentacle", kind: "normal", cost: "cheap", div: 0.1,
            what: "Recoup as energy shield, damage taken from minions first, physical taken as fire, minion damage." },
        ] },
      ] },
    { id: "doryani", title: "Phase 2", sub: "Doryani's Prototype: kills pinnacle bosses (about 94d with clean reflected jewellery)", base: true,
      note: "Shayd: \"do not cut corners\". Doryani's makes nearby enemies' lightning resistance equal to yours (about -100%), so your own lightning resistance goes deep negative and incoming lightning must be shifted to fire and chaos. Without Lethal Pride (Rakiata) you die.",
      after: "Baseline done: everything you need for maps and pinnacle bosses. Phase 3 is the 8k energy shield version.",
      groups: [
        { name: "The core", items: [
          { id: "doryani", icon: "Doryani's Prototype", name: "Doryani's Prototype", kind: "unique", cost: "~1.5d", div: 1.54, find: "doryani's prototype",
            what: "Chest. A low energy shield roll is fine (even better: it helps Everlasting Sacrifice).", rolls: ["Best corruption: +2 to Level of Socketed Minion Gems (dear); +1 to Level of Socketed Gems is the cheaper one"] },
          { id: "monarch", icon: "The Dark Monarch", name: "The Dark Monarch: the RAISED SPECTRES version", kind: "unique", cost: "~4-6d (4 Dec)", div: 5,
            what: "Replaces Wraithlord: doubles your spectres. It comes in 16 versions and only \"Maximum number of Raised Spectres is Doubled\" works: the 10c ones are other " +
              "minions (Phantasms, Reapers...) and \"Cannot have Minions other than\" those kills your spectres. Low energy shield roll is fine.",
            buy: [{ label: "Raised Spectres version", q: { name: "The Dark Monarch", type: "Lich's Circlet", stats: [{ type: "and", filters: [{ id: "explicit.stat_56473917|4" }] }] } }],
            rolls: ["Later (needed for 90% fire res in Phase 3): corrupted +2 to Level of Socketed AoE, Aura or Fire Gems"] },
          { id: "mahux", icon: "Mahuxotl's Machination", name: "Mahuxotl's Machination", kind: "unique", cost: "~4d (67 listed)", div: 4, find: "mahuxotl's machination",
            what: "Shield: 50% of elemental damage taken as chaos, overleech, +5% max resistances when you hit full ES. Only leech recovers life (your Defilers' hits do that)." },
          { id: "jar", icon: "The Writhing Jar", name: "The Writhing Jar", kind: "unique", cost: "~6c", div: 0.03, find: "the writhing jar",
            what: "Worms to leech from when there's nothing else to hit. Swap the belt to Wurm's Molt for long boss phases." },
          { id: "pride", icon: "Lethal Pride", name: "Lethal Pride, Rakiata (Tempered by War)", kind: "unique", cost: "est. ~0.5d", div: 0.5, find: "lethal pride rakiata",
            what: "MANDATORY: 50% of cold and lightning taken as fire. Any seed works; \"reduced extra damage from critical strikes\" notables are the best extra.",
            rolls: ["\"Commanded leadership over # warriors under Rakiata\" (that's the Tempered by War one)"] },
          { id: "thread", icon: "Thread of Hope", name: "Thread of Hope, Massive ring", kind: "unique", cost: "est. ~0.5d", div: 0.5, find: "thread of hope massive",
            what: "Picks up Sanctuary, Tireless and others, and lowers your lightning resistance (more Doryani damage).", rolls: ["Only affects Passives in Massive Ring"] },
          { id: "we", icon: "Watcher's Eye", name: "Watcher's Eye: reduced extra damage from crits while affected by Determination", kind: "unique", cost: "est. ~1d", div: 1, find: "watcher's eye determination",
            what: "The Perfect Guardian Turtle gives you Determination.", rolls: ["You take 40-60% reduced Extra Damage from Critical Strikes while affected by Determination"] },
        ] },
        { name: "Reflected jewellery (the big cost)", items: [
          { id: "rings", icon: "Bone Ring", name: "Reflected Bone Rings: minion damage + -86% lightning resistance", kind: "rare", n: 2, cost: "~20d each clean (crafting ~12d)", div: 20,
            what: "Buy only CLEAN ones: just the two lines. The 4-6d ones carry reflected downsides (minions' attack and cast speed reduced, minus energy shield, minus Strength). " +
              "The button finds rings with nothing else on them (4 Dec: 27 listed, from 20d). Crafting costs about 12d each (the Reflecting Mist is ~10d of it and its price doubled this week).",
            buy: [{ label: "Clean ring: only these two lines", q: { type: "Bone Ring", filters: { type_filters: { filters: { rarity: { option: "rare" } } } },
              stats: [{ type: "and", filters: [{ id: "explicit.stat_1671376347", value: { max: -60 } }, { id: "explicit.stat_1589917703", value: { min: 50 } },
                { id: "pseudo.pseudo_number_of_empty_prefix_mods", value: { min: 2 } }, { id: "pseudo.pseudo_number_of_empty_suffix_mods", value: { min: 2 } }] }] } }],
            how: [["Bone Ring", "Item level 84+ Bone Rings. Predictable Recombinator: one with top-tier \"Minions deal increased Damage\" and any top-tier elemental resistance"],
              ["Bone Ring", "If the resistance is fire or cold, Horticrafting: change it into lightning resistance (same tier)"],
              ["Prismatic Catalyst", "Prismatic Catalyst to 20% quality, then Blessed Orbs for a perfect implicit"],
              ["Reflecting Mist", "Reflecting Mist: the resistance flips to about -86% lightning resistance (that's what you want)"]],
            rolls: ["Minions deal 63% increased Damage", "-86% to Lightning Resistance", "Minions have +10-15% to all elemental resistances (implicit)"] },
          { id: "amulet2", icon: "Carrion Queen Talisman", name: "Reflected amulet: Carrion Queen Talisman, +193 life, -86% lightning resistance", kind: "rare", cost: "~33d clean with life (budget ~1-15d)", div: 33,
            what: "Same craft on a talisman (Phase 2 version: life + lightning res). Replaces your Phase 1 amulet. 4 Dec on trade: clean ones with life from 33d. " +
              "Budget: one whose only downside is reduced energy shield is fine in Phase 2 (your ES does nothing there): from 1-15d, you just lose the life line. Avoid \"-1 to Level of all Skill Gems\" (it drops Raise Spectre's level).",
            buy: [{ label: "Clean: life + negative lightning only", q: { type: "Carrion Queen Talisman", filters: { type_filters: { filters: { rarity: { option: "rare" } } } },
              stats: [{ type: "and", filters: [{ id: "explicit.stat_1671376347", value: { max: -60 } }, { id: "explicit.stat_3299347043" },
                { id: "pseudo.pseudo_number_of_empty_prefix_mods", value: { min: 2 } }, { id: "pseudo.pseudo_number_of_empty_suffix_mods", value: { min: 2 } }] }] } },
              { label: "Any with negative lightning (check the downsides)", q: { type: "Carrion Queen Talisman", filters: { type_filters: { filters: { rarity: { option: "rare" } } } },
              stats: [{ type: "and", filters: [{ id: "explicit.stat_1671376347", value: { max: -60 } }] }] } }],
            rolls: ["+1 to maximum number of Spectres (base)", "His Phase 2: +193 to maximum Life, -86% to Lightning Resistance"] },
        ] },
        { name: "Rest of the gear", items: [
          { id: "gloves2", icon: "Titan Gauntlets", name: "Gloves: minion damage implicit, life, fire and chaos res, Dexterity", kind: "rare", cost: "est. ~0.3d", div: 0.3,
            what: "Life-based now (Doryani's version isn't Chaos Inoculation).", rolls: ["His: +47 Dexterity, +129 life, fire and chaos res"],
            buy: [{"label":"Gloves","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.gloves"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"implicit.stat_1589917703"},{"id":"pseudo.pseudo_total_life","value":{"min":110}},{"id":"pseudo.pseudo_total_fire_resistance","value":{"min":30}},{"id":"pseudo.pseudo_total_chaos_resistance","value":{"min":20}},{"id":"pseudo.pseudo_total_dexterity","value":{"min":40}}]}]}}] },
          { id: "boots2", icon: "Titan Greaves", name: "Boots: +1 Raise Spectre, movement speed, life, fire res", kind: "rare", cost: "est. ~1d", div: 1,
            what: "Elder, like Phase 1 (no cold res needed any more).", rolls: ["His: +1 to Level of all Raise Spectre Gems, 18-20% movement speed, +111 life, fire res, +35 Strength, avoid chill"],
            buy: [{"label":"Boots","q":{"filters":{"type_filters":{"filters":{"category":{"option":"armour.boots"},"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_3235814433","value":{"min":1}},{"id":"pseudo.pseudo_increased_movement_speed","value":{"min":18}},{"id":"pseudo.pseudo_total_life","value":{"min":90}},{"id":"pseudo.pseudo_total_fire_resistance","value":{"min":20}}]}]}}] },
          { id: "belt2", icon: "Stygian Vise", name: "Belt: Hunter Stygian Vise, life, fire and chaos res", kind: "rare", cost: "est. ~0.5d", div: 0.5,
            what: "Hunter influence counts toward later Bound by Destiny.", rolls: ["His: +125 life, 6% increased maximum life, fire and chaos res, crafted Dexterity and Intelligence"],
            buy: [{"label":"Hunter Stygian Vise","q":{"type":"Stygian Vise","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_has_hunter_influence"},{"id":"pseudo.pseudo_total_life","value":{"min":100}},{"id":"pseudo.pseudo_total_fire_resistance","value":{"min":30}},{"id":"pseudo.pseudo_total_chaos_resistance","value":{"min":20}}]}]}}] },
          { id: "taunt", icon: "Ghastly Eye Jewel", name: "Ghastly Eye in the belt: life, minion taunt, minion leech", kind: "rare", cost: "est. ~15c", div: 0.1,
            what: "Needs life and minion cast speed; one taunt jewel; minion chaos res is the best third mod.",
            buy: [{"label":"Ghastly Eye","q":{"type":"Ghastly Eye Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_life","value":{"min":30}},{"id":"explicit.stat_2911442053"}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_2770782267"},{"id":"explicit.stat_4000101551"}]}]}}] },
          { id: "lifefire", icon: "Viridian Jewel", name: "Rare jewels: +2% maximum fire resistance + life", kind: "rare", n: 2, cost: "~1d each (5 Dec)", div: 1,
            what: "Both need maximum fire resistance. Cheaper trick: buy one with +2% maximum COLD or LIGHTNING resistance and life (160c-1d on 5 Dec, " +
              "against 300c-2d for fire), then Harvest at your Horticrafting Station: change the resistance into fire. It works on the maximum line too. " +
              "The Buy button finds all three (not corrupted, or Harvest can't touch it).",
            buy: [{ label: "+2% max fire, cold or lightning + life (swap with Harvest)", q: {
              filters: { type_filters: { filters: { category: { option: "jewel" }, rarity: { option: "nonunique" } } }, misc_filters: { filters: { corrupted: { option: "false" } } } },
              stats: [{ type: "and", filters: [{ id: "explicit.stat_983749596", value: { min: 5 } }] },
                { type: "count", value: { min: 1 }, filters: [{ id: "explicit.stat_4095671657", value: { min: 2 } }, { id: "explicit.stat_3676141501", value: { min: 2 } }, { id: "explicit.stat_1011760251", value: { min: 2 } }] }] } }],
            rolls: ["5%+ increased maximum Life", "+2% to maximum Fire Resistance (or Cold/Lightning, then Harvest it into Fire)"] },
          { id: "boc", icon: "Small Cluster Jewel", name: "Small clusters: Born of Chaos (chaos res, 2 passives)", kind: "rare", n: 2, cost: "est. ~10c each", div: 0.06,
            what: "Needed to reach 90% maximum chaos resistance (one can go if your Wickerman head is Spectral Hood).",
            buy: [{"label":"Born of Chaos","q":{"type":"Small Cluster Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2449392400"},{"id":"enchant.stat_3086156145","value":{"max":2}}]}]}}] },
          { id: "cb", icon: "Cobalt Jewel", name: "Corrupted jewel: \"Corrupted Blood cannot be inflicted on you\" + life", kind: "rare", cost: "est. ~10c", div: 0.06,
            what: "Plus Kitava Rebel tattoos: you don't run a bleed flask now.",
            buy: [{"label":"Corrupted Blood jewel","q":{"filters":{"type_filters":{"filters":{"category":{"option":"jewel"},"rarity":{"option":"nonunique"}}},"misc_filters":{"filters":{"corrupted":{"option":"true"}}}},"stats":[{"type":"and","filters":[{"id":"implicit.stat_1658498488"},{"id":"explicit.stat_983749596","value":{"min":5}}]}]}}] },
          { id: "clusters2", icon: "Large Cluster Jewel", name: "Second large cluster (25% 2%) with a fire or chaos resistance roll", kind: "rare", cost: "est. ~1d", div: 1,
            what: "His two: one with fire res, one with chaos res.",
            buy: [{"label":"Large cluster, fire or chaos res","q":{"type":"Large Cluster Jewel","filters":{"type_filters":{"filters":{"rarity":{"option":"nonunique"}}}},"stats":[{"type":"and","filters":[{"id":"enchant.stat_3948993189","value":{"option":17}},{"id":"enchant.stat_3086156145","value":{"min":12}},{"id":"enchant.stat_4079888060","value":{"min":2}},{"id":"explicit.stat_2618549697","value":{"min":25}},{"id":"explicit.stat_2310019673","value":{"min":2}}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_1790411851"},{"id":"explicit.stat_1811604576"}]}]}}] },
        ] },
        { name: "Spectres and gems", items: [
          { id: "congregation", icon: "Congregation Support", name: "Congregation Support", kind: "gem", cost: "~4.3d (357 listed)", div: 4.3, find: "congregation support",
            what: "\"A massive power spike\": 8 Defilers AND 3 support spectres. Goes in the support Raise Spectre's link (in The Dark Monarch)." },
          { id: "turtle", icon: "Perfect Guardian Turtle", name: "Perfect Guardian Turtle", kind: "normal", cost: "~60c", div: 0.35, find: "perfect guardian turtle",
            what: "Corpse item: Determination aura and 5% physical damage reduction." },
          { id: "empower", icon: "Empower Support", name: "Empower Support level 4 (Defilers) + level 3 (supports)", kind: "gem", cost: "est. ~2d for level 4", div: 2, level: 3,
            what: "Both Raise Spectre gems must reach level 21." },
          { id: "spectre21", icon: "Raise Spectre", name: "Raise Spectre level 21 (two)", kind: "gem", n: 2, cost: "est. ~10c each", div: 0.06, level: 21,
            what: "Both at 21 for Congregation's limit to work." },
          { id: "gems2", icon: "Arctic Armour", name: "New gems", kind: "gem", gemList: ["Arctic Armour", "Purity of Fire", "Tempest Shield", "Sniper's Mark", "Cooldown Recovery", "Pierce", "Lifetap"], cost: "~0.5d", div: 0.5,
            what: "Sniper's Mark replaces Conductivity (Doryani's overrides curses on resistances). Pierce replaces Lightning Penetration in the 6-link. Sniper's Mark doesn't need to be level 20 if Dexterity is short." },
          { id: "tattoos", icon: "Tattoo of the Kitava Rebel", name: "Tattoos: Kitava Rebel", kind: "currency", cost: "~1-2c each", div: 0.05,
            what: "Bleed protection, with the corrupted jewel.",
            buy: [{"label":"Kitava Rebel","ex":"tattoo-of-the-kitava-rebel"}] },
          { id: "wicker2", icon: "", md: true, name: "Wickerman: Nightmarish Wings of Catarina (+1 spectre), Greater Sea Witch's Tentacle, Spectral Hood, Warden's Arm", kind: "normal", cost: "est. ~2d", div: 2,
            what: "Catarina's wings are \"the clear winner\". Spectral Hood: +3% max chaos res (drop one Born of Chaos). Lion's Claws instead of Warden's Arm makes overleech last longer." },
        ] },
      ] },
    { id: "endgame", title: "Phase 3", sub: "Endgame: Chaos Inoculation. About 260d from Phase 2 (6 Dec prices): buy step 1, then step 2, then switch",
      stepsAt: 2, stepsName: "Step 3: after the switch, set it up like this",
      note: "Buy in the order shown. Step 1 makes you stronger NOW and every piece stays in Phase 3, so nothing is wasted while you farm maps. " +
        "Step 2 does nothing until the switch: buy it all last, then switch in one go (Chaos Inoculation: life becomes 1, about 60 passives move, so ~60 Orbs of Regret). " +
        "Damage numbers are Path of Building on NerfDis himself (6 Dec). Don't buy Phase 2-only upgrades now (Spell Echo, Feeding Frenzy, armour boots, a cheaper wand).",
      groups: [
        { name: "Step 1: buy while you farm (stronger now, kept in Phase 3)", notes: ["In this order: best damage per divine first. Total about 215d."], items: [
          { id: "gse", icon: "Greater Spell Echo Support", name: "1. Greater Spell Echo, level 3", kind: "gem", cost: "~75d (6 Dec; level 1 ~66d)", div: 75, level: 3, find: "greater spell echo",
            what: "Now: +23% damage (level 1 only +14%, so level 3 is worth the extra ~9d). Phase 3: replaces Spell Echo in the main 6-link." },
          { id: "hboots", icon: "Warlock Boots", name: "2. Boots: +2 Raise Spectre, movement speed, ENERGY SHIELD base", kind: "rare", cost: "~23d (6 Dec, 217 listed)", div: 23,
            what: "Now: +6% damage. Phase 3: these are the Phase 3 boots, so buy an energy shield base (Sorcerer Boots, Warlock Boots, Sage Slippers), not armour. " +
              "Fire res helps. Your current boots give 13% cold res and avoid chill: check your resistances after the swap.",
            buy: [{ label: "+2 Raise Spectre, 15%+ movement speed, energy shield", q: { filters: { type_filters: { filters: { category: { option: "armour.boots" } } }, armour_filters: { filters: { es: { min: 80 } } } },
              stats: [{ type: "and", filters: [{ id: "explicit.stat_3235814433", value: { min: 2 } }, { id: "explicit.stat_2250533757", value: { min: 15 } }] }] } }],
            rolls: ["+2 to Level of all Raise Spectre Gems", "18-20% increased Movement Speed", "His: 317 energy shield, fire res"] },
          { id: "tiger", icon: "Perfect Forest Tiger", name: "3. Perfect Forest Tiger", kind: "normal", cost: "~45d (6 Dec)", div: 45, find: "perfect forest tiger",
            what: "Now: +10% damage, with Congregation level 3 (next row). Without it there's no room: you'd drop a Defiler and gain nothing. Phase 3: one of the support spectres (Haste aura, frenzy charges)." },
          { id: "congregation3", icon: "Congregation Support", name: "3. Congregation, level 3 (with the Tiger)", kind: "gem", cost: "~5d (6 Dec)", div: 5, level: 3, find: "congregation support",
            what: "Raises the spectre limit so 12 Defilers + 4 support spectres fit. Phase 3 wants level 4: only a Vaal Orb on a level 3 gets there (a gamble, keep the level 3 if it fails)." },
          { id: "hwand", icon: "Convening Wand", name: "4. Wand: +1 spell gems, +1 minion gems, minion damage, trigger craft", kind: "rare", cost: "~65d (5 Dec)", div: 65,
            what: "Now: +9% damage and a little tankier. Phase 3: the Phase 3 wand. Must have the crafted \"Trigger a Socketed Spell when you Use a Skill\": it casts Desecrate and Bone Offering for you. " +
              "Corrupted wands and wands with 3 suffixes can't get it, so the cheap 30d one is a trap (it was worse than your current wand in Path of Building).",
            buy: [{ label: "+1 spell, +1 minion, 60%+ minion damage, trigger craft", q: { filters: { type_filters: { filters: { category: { option: "weapon.wand" } } } },
              stats: [{ type: "and", filters: [{ id: "explicit.stat_124131830", value: { min: 1 } }, { id: "explicit.stat_2162097452", value: { min: 1 } }, { id: "explicit.stat_1589917703", value: { min: 60 } }, { id: "crafted.stat_3079007202" }] }] } },
              { label: "Same, with 80%+ minion damage", q: { filters: { type_filters: { filters: { category: { option: "weapon.wand" } } } },
              stats: [{ type: "and", filters: [{ id: "explicit.stat_124131830", value: { min: 1 } }, { id: "explicit.stat_2162097452", value: { min: 1 } }, { id: "explicit.stat_1589917703", value: { min: 80 } }, { id: "crafted.stat_3079007202" }] }] } }],
            rolls: ["+1 to Level of all Spell Skill Gems", "+1 to Level of all Minion Skill Gems", "Minions deal 68-91% increased Damage", "Minions have 14-16% increased Attack and Cast Speed"] },
          { id: "mdpierce", icon: "Minion Damage Support", name: "5. Minion Damage and Pierce, level 20 / 20% quality", kind: "gem", cost: "5c + 28c (6 Dec)", div: 0.17,
            what: "Small but cheap, and both stay in the Phase 3 main link. Yours are 19/0% and 18/0%. (Spell Echo and Feeding Frenzy would help now too, but Phase 3 drops them: skip.)",
            buy: [{ label: "Minion Damage 20/20", q: { type: "Minion Damage Support", filters: { misc_filters: { filters: { gem_level: { min: 20 }, quality: { min: 20 } } } } } },
              { label: "Pierce 20/20", q: { type: "Pierce Support", filters: { misc_filters: { filters: { gem_level: { min: 20 }, quality: { min: 20 } } } } } }] },
        ] },
        { name: "Step 2: the switch kit (does nothing until you switch)", notes: ["Buy all of these last, together, then switch in one go. About 50d."], items: [
          { id: "dawn", icon: "Dawnbreaker", name: "Dawnbreaker (19% to start)", kind: "unique", cost: "~3c at 19% (20% is ~20d: later)", div: 0.02,
            what: "Replaces Mahuxotl's. Overcap attack block by 15%+ for its block penalty. Shayd wants 20% cold and 20% lightning; 19% is 3c, so start there and upgrade after the switch.",
            buy: [{ label: "19%+ cold and lightning (3c)", q: { name: "Dawnbreaker", type: "Colossal Tower Shield", stats: [{ type: "and", filters: [
                { id: "explicit.stat_1642347505", value: { min: 19 } }, { id: "explicit.stat_1244494473", value: { min: 19 } }] }] } },
              { label: "Perfect: 20% cold and lightning (20d)", q: { name: "Dawnbreaker", type: "Colossal Tower Shield", stats: [{ type: "and", filters: [
                { id: "explicit.stat_1642347505", value: { min: 20 } }, { id: "explicit.stat_1244494473", value: { min: 20 } }] }] } }], rolls: ["10-20% of Cold Damage taken as Fire Damage", "10-20% of Lightning Damage taken as Fire Damage", "10-20% of Physical Damage taken as Fire Damage"] },
          { id: "we2", icon: "Watcher's Eye", name: "Watcher's Eye: Purity of Fire 20% roll", kind: "unique", cost: "~18d (5 Dec)", div: 18,
            what: "The Purity of Fire line must be the 20% roll (lower rolls are ~1d, but unconverted lightning hits harder than everything else). Shayd's also has Discipline energy shield regen: nice, not needed.",
            buy: [{ label: "20% Purity of Fire line", q: { name: "Watcher's Eye", type: "Prismatic Jewel", stats: [{ type: "and", filters: [{ id: "explicit.stat_1723738042", value: { min: 20 } }] }] } },
              { label: "His: 20% + Discipline regen", q: { name: "Watcher's Eye", type: "Prismatic Jewel", stats: [{ type: "and", filters: [{ id: "explicit.stat_991194404" }, { id: "explicit.stat_1723738042", value: { min: 20 } }] }] } }],
            rolls: ["Regenerate 1.5-2.5% of Energy Shield per Second while affected by Discipline", "10-20% of Cold and Lightning Damage taken as Fire Damage while affected by Purity of Fire"] },
          { id: "hamulet", icon: "Carrion Queen Talisman", name: "Reflected talisman: +1 spectre, % energy shield, negative lightning resistance", kind: "rare", cost: "~8d (5 Dec)", div: 8,
            what: "Read the downsides: the 2d one has -51% fire res, others -1 to all skill gems (weaker spectres) or minus all attributes (lose The Dark Monarch). " +
              "The 8d one (32% ES, -58% lightning, -25 ES, +11 mana cost) was the clean pick on 5 Dec.",
            buy: [{ label: "+1 spectre, 20%+ energy shield, -40% lightning or lower", q: { stats: [{ type: "and", filters: [{ id: "enchant.stat_125218179" },
              { id: "explicit.stat_2482852589", value: { min: 20 } }, { id: "explicit.stat_1671376347", value: { max: -40 } }] }] } }],
            rolls: ["+1 to maximum number of Spectres", "33% increased maximum Energy Shield", "-86% to Lightning Resistance", "Non-Channelling Skills have -10 to Total Mana Cost"] },
          { id: "hgloves", icon: "Warlock Gloves", name: "Gloves: energy shield + fire res", kind: "rare", cost: "2c-20c (250+ ES), ~2d (300+ ES)", div: 0.1,
            what: "His: 383 energy shield, fire res, Strength and Dexterity.",
            buy: [{ label: "250+ energy shield, 25%+ fire res", q: { filters: { type_filters: { filters: { category: { option: "armour.gloves" } } }, armour_filters: { filters: { es: { min: 250 } } } },
              stats: [{ type: "and", filters: [{ id: "explicit.stat_3372524247", value: { min: 25 } }] }] } }] },
          { id: "hbelt", icon: "Cord Belt", name: "Belt: % energy shield, flat energy shield, fire res", kind: "rare", cost: "1c-10c (5 Dec)", div: 0.05,
            what: "% energy shield on belts is an influence line. His also has +60 Strength and Decay Ward anointed.",
            buy: [{ label: "10%+ energy shield, flat ES, 30%+ fire res", q: { filters: { type_filters: { filters: { category: { option: "accessory.belt" } } } },
              stats: [{ type: "and", filters: [{ id: "explicit.stat_2482852589", value: { min: 10 } }, { id: "explicit.stat_3489782002" }, { id: "explicit.stat_3372524247", value: { min: 30 } }] }] } }] },
          { id: "esclusters", icon: "Large Cluster Jewel", name: "Large clusters: minion damage, 12 passives, energy shield + minion attack and cast speed", kind: "rare", n: 2, cost: "5-25c with 2% (5 Dec)", div: 0.1,
            what: "The 2% ones cost almost nothing: start there. His have 35% effect and 3% speed (~20d each): a later upgrade.",
            buy: [{ label: "Cheap: 2%+ speed + energy shield", q: { type: "Large Cluster Jewel", stats: [{ type: "and", filters: [{ id: "enchant.stat_3948993189", value: { option: 17 } },
                { id: "enchant.stat_3086156145", value: { min: 12, max: 12 } }, { id: "explicit.stat_2643685329" }, { id: "explicit.stat_2310019673", value: { min: 2 } }] }] } },
              { label: "His: 35% effect, 3% speed, energy shield", q: { type: "Large Cluster Jewel", stats: [{ type: "and", filters: [{ id: "enchant.stat_3948993189", value: { option: 17 } },
                { id: "enchant.stat_3086156145", value: { min: 12, max: 12 } }, { id: "explicit.stat_2618549697", value: { min: 35 } }, { id: "explicit.stat_2643685329" }, { id: "explicit.stat_2310019673", value: { min: 3 } }] }] } }],
            rolls: ["Added Small Passive Skills have 35% increased Effect", "Added Small Passive Skills also grant: +8 to Maximum Energy Shield", "Added Small Passive Skills also grant: Minions have 3% increased Attack and Cast Speed"] },
          { id: "feast", icon: "Large Cluster Jewel", name: "Large cluster, 8 passives: Feasting Fiends + Renewal + Vicious Bite", kind: "rare", cost: "~80c (5 Dec)", div: 0.45,
            what: "A LARGE cluster (8 passives, 2 jewel sockets), not a medium one.",
            buy: [{ label: "Feasting Fiends + Renewal + Vicious Bite", q: { type: "Large Cluster Jewel", stats: [{ type: "and", filters: [{ id: "enchant.stat_3948993189", value: { option: 17 } },
              { id: "explicit.stat_383245807" }, { id: "explicit.stat_3607300552" }, { id: "explicit.stat_882876854" }] }] } }] },
          { id: "blockjewels", icon: "Cobalt Jewel", name: "Rare jewels: shield block + max fire res", kind: "rare", n: 4, cost: "~1d each with +2% max fire (5 Dec)", div: 1,
            what: "Two with attack block, two with spell block. The 1c ones are +1% max fire: not enough. His also have 8% energy shield (45-90d with all three): skip that line.",
            buy: [{ label: "Attack block + max fire", q: { filters: { type_filters: { filters: { category: { option: "jewel" } } } },
                stats: [{ type: "and", filters: [{ id: "explicit.stat_4061558269" }, { id: "explicit.stat_4095671657", value: { min: 2 } }] }] } },
              { label: "Spell block + max fire", q: { filters: { type_filters: { filters: { category: { option: "jewel" } } } },
                stats: [{ type: "and", filters: [{ id: "explicit.stat_938645499" }, { id: "explicit.stat_4095671657", value: { min: 2 } }] }] } }],
            rolls: ["+3% Chance to Block Attack (or Spell) Damage while holding a Shield", "+2% to maximum Fire Resistance", "8% increased maximum Energy Shield"] },
          { id: "enlighten", icon: "Enlighten Support", name: "Enlighten level 4", kind: "gem", cost: "~6d (5 Dec, instant buyout; the 1c listings are whisper-only fakes)", div: 6, level: 4, find: "enlighten support",
            what: "With Purity of Fire and Discipline in the helmet. Yours in the stash are below level 4." },
          { id: "gems3", icon: "Discipline", name: "New gems", kind: "gem", gemList: ["Discipline", "Elemental Focus", "Overcharge", "Meat Shield"], cost: "est. ~0.5d", div: 0.5,
            what: "Elemental Focus replaces Empower in the 6-link; Overcharge and Meat Shield go with the support spectres. You already have Discipline, Elemental Focus and Meat Shield." },
          { id: "valako", icon: "Tattoo of the Valako Shieldbearer", name: "Tattoos: Valako Shieldbearer + Rongokurai Turtle", kind: "currency", cost: "~4.2d + ~0.13d each", div: 5,
            what: "Cap block and become crit immune.",
            buy: [{"label":"Valako Shieldbearer","ex":"tattoo-of-the-valako-shieldbearer"},{"label":"Rongokurai Turtle","ex":"tattoo-of-the-rongokurai-turtle"}] },
          { id: "regrets", icon: "Orb of Regret", name: "About 60 Orbs of Regret", kind: "currency", cost: "~1c each (6 Dec)", div: 0.35,
            what: "For the passive tree rebuild. Use Shayd's \"Endgame\" tree in Path of Building as the target.",
            buy: [{"label":"Orb of Regret","ex":"regret"}] },
        ] },
        { name: "Later: perfect rolls", notes: ["Only once everything above is done."], items: [
          { id: "bbd", icon: "Bound By Destiny", name: "Bound By Destiny: elemental taken as chaos (only with 4 Hunter items)", kind: "unique", cost: "~10d for 10% (5 Dec)", div: 10,
            what: "Its only useful line needs FOUR Hunter-influenced items (wand, gloves, boots and belt), and Hunter versions cost far more. Until then put another % energy shield + 2% max fire jewel in its socket (~3d).",
            buy: [{ label: "10% elemental taken as chaos", q: { name: "Bound By Destiny", type: "Prismatic Jewel", stats: [{ type: "and", filters: [{ id: "explicit.stat_2251969898", value: { min: 10 } }] }] } },
              { label: "Instead: % energy shield + max fire jewel", q: { filters: { type_filters: { filters: { category: { option: "jewel" } } } },
                stats: [{ type: "and", filters: [{ id: "explicit.stat_2482852589" }, { id: "explicit.stat_4095671657", value: { min: 2 } }] }] } }],
            rolls: ["10% of Elemental Damage taken as Chaos Damage if 4 Hunter Items are Equipped"] },
        ] },
      ] },
    { id: "aspire", title: "Phase 4", sub: "Aspirational (skip)",
      note: "Shayd's chase setup with a crafted Shaper/Hunter shield, and a Sublime Vision version that costs about a Mirror. \"A tad out of scope\": not counted.",
      groups: [] },
  ],
};

/** A crafting guide written as markdown: "## " a section in order, "### " a group, "- [ ]" a tick box, anything else a note.
 *  Tick ids come from the line's own words, so editing one line doesn't move the other ticks. */
function fromMarkdown(id: string, name: string, source: string, md: string): Guide {
  const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
  const phases: WishPhase[] = [];
  const intro: string[] = [];
  let phase: WishPhase | null = null;
  let group: WishGroup | null = null;
  const used = new Set<string>();
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line.trim() || line.startsWith("# ")) continue;
    if (line.startsWith("## ")) {
      // "## 2-5. Armour pieces: helmet, body (video X)" -> title "Armour pieces", sub "helmet, body (video X)"
      const t = line.slice(3).trim().replace(/^[\d-]+\.\s*/, "");
      const cut = t.search(/[:(]/);
      phase = { id: slug(t), title: cut > 0 ? t.slice(0, cut).trim() : t, sub: cut > 0 ? t.slice(t[cut] === ":" ? cut + 1 : cut).trim() : "", groups: [] };
      phases.push(phase); group = null;
      continue;
    }
    if (!phase) { intro.push(line); continue; }
    if (line.startsWith("### ")) { group = { name: line.slice(4).trim(), items: [] }; phase.groups.push(group); continue; }
    const tick = line.match(/^\s*-\s*\[[ xX]\]\s*(.*)$/);
    if (tick) {
      if (!group) { group = { items: [] }; phase.groups.push(group); }
      // "- [ ] {Raise Spectre} text": the step's picture, named. Without one the list guesses from the words.
      const pic = tick[1].match(/^\{([^}]+)\}\s*/);
      const { text, buys } = parseBuys(pic ? tick[1].slice(pic[0].length) : tick[1]);
      let iid = `${phase.id}/${slug(text.replace(/\*\*/g, ""))}`;
      while (used.has(iid)) iid += "+";
      used.add(iid);
      group.items.push({ id: iid, icon: pic ? pic[1].trim() : "", name: text, kind: "normal", cost: "", div: 0, what: "", md: true, ...(buys.length ? { buy: buys } : {}) });
    } else if (group) (group.notes ??= []).push(line);
    else (phase.notes ??= []).push(line);
  }
  return { id, name, intro: "", introLines: intro, source, phases };
}

/** One list per build (4 Dec: two Wretched Defiler lists were "confusing AF"): a step-by-step markdown guide folded
 *  into the priced list. `into` maps each markdown section, in order, to the phase it belongs to (a new phase if that
 *  id doesn't exist yet, placed before `before`); its steps go first in that phase, as one group named after the section. */
function withSteps(g: Guide, md: string, into: string[], extra: { id: string; title: string; sub?: string; before?: string }[] = []): Guide {
  const steps = fromMarkdown(g.id + "-steps", "", "", md);
  const phases = g.phases.map((p) => ({ ...p, groups: [...p.groups] }));
  for (const x of extra) {
    const at = x.before ? phases.findIndex((p) => p.id === x.before) : -1;
    phases.splice(at < 0 ? phases.length : at, 0, { id: x.id, title: x.title, sub: x.sub ?? "", groups: [] });
  }
  const added: Record<string, number> = {};
  steps.phases.forEach((s, i) => {
    const p = phases.find((q) => q.id === into[i]);
    if (!p) return;
    const group: WishGroup = {
      // A section that is the phase ("Phase 2: Doryani's...") or a whole new phase needs no repeat of its name.
      name: extra.some((x) => x.id === p.id) ? undefined : p.stepsName ?? (/phase/i.test(s.title) ? "How to set it up and play it" : s.title),
      notes: [...(s.notes ?? []), ...s.groups.flatMap((x) => x.notes ?? [])],
      items: s.groups.flatMap((x) => x.items),
    };
    // Setup keeps its own first step ("add the build"); elsewhere the how-to goes before the shopping.
    const pos = p.stepsAt ?? (added[p.id] ?? 0) + (p.id === "setup" ? 1 : 0);
    p.groups.splice(pos, 0, group);
    added[p.id] = (added[p.id] ?? 0) + 1;
  });
  const lines = steps.introLines ?? [];
  return { ...g, introLines: lines.filter((l) => /^\*\*(How it plays|Why it's tanky)/.test(l)), phases };
}

const SHAYD_ONE = withSteps(SHAYD_WD, SHAYD_MD, ["setup", "setup", "defiler", "doryani", "endgame", "maps"],
  [{ id: "maps", title: "Maps and bosses", sub: "What to run and what to skip", before: "aspire" }]);

/** PoE 2: his Spirit Walker zoo (ZooRUs, level 92, Runes of Aldur), 7 Dec 2026. Read from Path of Building 2's last import
 *  (poe_api_response.json), compared with Zizaran's Maxroll "Companion Spirit Walker" (0.5.5, updated 17 Sep 2026), stage
 *  "Sylvan Effigy (Expensive)" from its planner data (planners.maxroll.gg/profiles/load/poe2/7c456i0y). Trade prices: live
 *  PoE 2 trade searches, Runes of Aldur, 7 Dec (1 divine = about 500 exalted, 1 chaos = about 83 exalted, poe.ninja).
 *  Not checked in Path of Building: PoB doesn't count the Silverfist's damage (the guides say so). */
const P2ART = "https://web.poecdn.com/gen/image/";
const ZOO_ART = {
  primate: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQ3VycmVuY3kvVG9ybWVudGVkU3Bpcml0U29ja2V0YWJsZXMvQXptZXJpU29ja2V0YWJsZU1vbmtleSIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/08d8cb452b/AzmeriSocketableMonkey.png",
  rage: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvTmV3U3VwcG9ydC9SYWdlU3VwcG9ydEdlbSIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/a83c346043/RageSupportGem.png",
  hulking: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvTmV3U3VwcG9ydC9Fbm9ybWl0eVN1cHBvcnRHZW0iLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/c70a884f65/EnormitySupportGem.png",
  loyalty: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvTmV3U3VwcG9ydC9UcnVzdHlDb21wYW5pb25TdXBwb3J0R2VtIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/d9e3539e23/TrustyCompanionSupportGem.png",
  sniper: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvU25pcGVyc01hcmtTa2lsbEdlbSIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/5050c00a7b/SnipersMarkSkillGem.png",
  gloves: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvQmFzZXR5cGVzL0dsb3Zlc0RleDA0IiwidyI6MiwiaCI6Miwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/d8dac34445/GlovesDex04.png",
  boots: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9CYXNldHlwZXMvQm9vdHNEZXgwNSIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/316987efab/BootsDex05.png",
  ring: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvQmFzZXR5cGVzL1RvcGF6UmluZyIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/83315d9397/TopazRing.png",
  amulet: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQW11bGV0cy9CYXNldHlwZXMvUGVhcmxlc2NlbnRBbXVsZXQiLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/faa99c5286/PearlescentAmulet.png",
  emerald: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL0VtZXJhbGRKZXdlbCIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/0df7b1d23b/EmeraldJewel.png",
};
/** PoE 2 trade stat ids (api/trade2/data/stats, 7 Dec). */
const P2 = {
  life: "explicit.stat_3299347043", ms: "explicit.stat_2250533757", minionLvl: "explicit.stat_2162097452",
  eleRes: "pseudo.pseudo_total_elemental_resistance", minionCritDmg: "explicit.stat_1854213750", companionDmg: "explicit.stat_234296660",
};
const ZOO: Guide = {
  id: "zoo-spirit-walker",
  poe2: true,
  league: "Runes of Aldur",
  name: "ZooRUs upgrades",
  intro: "Your level 92 Spirit Walker zoo, gear read from Path of Building 2's last import and compared with Zizaran's Maxroll " +
    "\"Companion Spirit Walker\" at its \"Sylvan Effigy (Expensive)\" stage. You already have the hard parts: Sylvan's Effigy, " +
    "Forgotten Warden, Tyranny's Grip, Idol of Ralakesh, Fox Idol. What's left is cheap: gem swaps for the Silverfist, life on " +
    "gloves, boots and a ring (yours have little), then jewels for damage. Rare gear is only 1-3 exalted on trade right now.",
  source: "Zizaran's Maxroll guide (0.5.5, updated 17 Sep 2026) and its planner, your character from Path of Building 2 (7 Dec). " +
    "Prices: live PoE 2 trade, Runes of Aldur, 7 Dec (1 divine = about 500 exalted, 1 chaos = about 83 exalted). " +
    "Not checked in Path of Building: it doesn't count the Silverfist's damage.",
  phases: [
    { id: "gems", title: "Phase 1", sub: "Gem swaps and the Primate Idol (about 1 divine)", base: true,
      note: "Biggest damage for the least: your Silverfist is the main hitter and its gems aren't the guide's yet.",
      groups: [{ items: [
        { id: "silverfist", icon: "", art: ZOO_ART.hulking, name: "Silverfist gems: Hulking Minions, Rage III, Loyalty", kind: "gem", cost: "~1 ex + Rage III", div: 0.01,
          what: "Ziz: Rapid Attacks II, Rage III, Hulking Minions, Muster, Loyalty. Yours has Feeding Frenzy II, Rage II and Minion Splash II instead.",
          rolls: ["Minion Splash II → Hulking Minions (a bigger, harder-hitting Silverfist)", "Rage II → Rage III", "Feeding Frenzy II → Loyalty (you have spares)"],
          buy: [{ label: "Hulking Minions", q: { type: "Hulking Minions" } }] },
        { id: "rage3", icon: "", art: ZOO_ART.rage, name: "Rage III", kind: "gem", n: 2, cost: "~1-3 chaos each", div: 0.3,
          what: "One for the Silverfist, one for Wild Protector. Ziz also runs it on the Azmerian Wolf, Wolf Pack and Spirit Vessel.",
          buy: [{ label: "Rage III", q: { type: "Rage III" } }] },
        { id: "primate", icon: "", art: ZOO_ART.primate, name: "Primate Idol in Sylvan's Effigy", kind: "currency", cost: "~5 ex", div: 0.01,
          what: "Swap out the Snake Idol. Ziz's sceptre idol; with your Idol of Ralakesh and Fox Idol it's the third reservation idol.",
          buy: [{ label: "Primate Idol", ex: "primate-idol" }] },
        { id: "sniper", icon: "", art: ZOO_ART.sniper, name: "Try Sniper's Mark instead of Freezing Mark", kind: "gem", cost: "cheap", div: 0,
          what: "Sylvan's Effigy gives companions 70% more damage on your marked target, any mark. Ziz uses Sniper's Mark (with Eternal Mark, Charged Mark, Single Out) because the Silverfist crits a lot.",
          buy: [{ label: "Sniper's Mark", q: { type: "Sniper's Mark" } }] },
      ] }] },
    { id: "life", title: "Phase 2", sub: "Life on gloves, boots and a ring (about 10 exalted)", base: true,
      note: "Your gloves have 18 life, your boots and second ring none. Ziz's have 105-138 each. Keep your resistances capped: each search asks for plenty.",
      groups: [{ items: [
        { id: "gloves", icon: "", art: ZOO_ART.gloves, name: "Gloves: 100+ life, 60%+ resistances", kind: "rare", cost: "~1-3 ex", div: 0.005,
          what: "Yours give +38% cold, +29 Dexterity and hold the Boar Idol.",
          rolls: ["Check your Dexterity still covers your gear and gems", "It needs a socket for the Boar Idol (an Artificer's Orb adds one)"],
          buy: [{ label: "Gloves", q: rareQ("armour.gloves", st(P2.life, { min: 100 }), st(P2.eleRes, { min: 60 })) }] },
        { id: "boots", icon: "", art: ZOO_ART.boots, name: "Boots: 30%+ movement speed, 100+ life, 60%+ resistances", kind: "rare", cost: "~1-3 ex", div: 0.005,
          what: "Yours: 30% speed, +33% cold, and the Idol of Grold. 35% speed ones are about 1-2 ex too.",
          rolls: ["Needs a socket for the Idol of Grold", "Ziz's: 35% speed, 138 life, fire/cold/chaos resistance"],
          buy: [{ label: "Boots", q: rareQ("armour.boots", st(P2.ms, { min: 30 }), st(P2.life, { min: 100 }), st(P2.eleRes, { min: 60 })) }] },
        { id: "ring", icon: "", art: ZOO_ART.ring, name: "Ring: 90+ life, 80%+ resistances", kind: "rare", cost: "~1-3 ex", div: 0.005,
          what: "Replaces the Topaz Ring (no life). It gives you +30 Intelligence and 135 mana: check you don't need them first.",
          buy: [{ label: "Ring", q: rareQ("accessory.ring", st(P2.life, { min: 90 }), st(P2.eleRes, { min: 80 })) }] },
      ] }] },
    { id: "damage", title: "Phase 3", sub: "Damage jewels (about 4-5 divines each)",
      note: "Ziz: jewels want minion crit damage and minion/companion damage first, then minion attack speed.",
      groups: [{ items: [
        { id: "jewels", icon: "", art: ZOO_ART.emerald, name: "Jewel: companion damage + minion crit damage", kind: "rare", n: 3, cost: "~3-6 div each", div: 4.5,
          what: "Replace your three jewels, the Sapphire first (only crit chance and presence on it).",
          buy: [{ label: "Jewel", q: rareQ("jewel", st(P2.minionCritDmg), st(P2.companionDmg)) }] },
        { id: "amulet", icon: "", art: ZOO_ART.amulet, name: "Amulet: +3 minion skills, only if it keeps your Spirit", kind: "rare", cost: "none listed today", div: 0,
          what: "Yours is +2 with 45 Spirit and Gigantic Following. Losing the Spirit would drop a companion, so don't swap for +3 alone. Watch for one with both.",
          buy: [{ label: "+3 minion amulets", q: rareQ("accessory.amulet", st(P2.minionLvl, { min: 3 })) }] },
        { id: "majesty", icon: "", name: "Carved Majesty (glove idol)", kind: "currency", cost: "none listed today", div: 0,
          what: "Ziz's expensive glove idol: companions gain Onslaught on hitting your marked target. Only when rich.",
          buy: [{ label: "Carved Majesty", ex: "carved-majesty" }] },
      ] }] },
  ],
};

/** PoE 2: his Twister Gemling (EchOmegalul, level 72, Forbidden Rites), 7 Dec 2026, following AnimePrincess's
 *  "[1.0] TWISTER GEMLING Legionnaire – Comprehensive League Starter Guide" (Mobalytics, 0.5.5 Forbidden Rites, Verified,
 *  updated 2 Dec 2026, her level 97 Forbidden Rites character), variant "Budget Endgame". His side read from his Path of
 *  Building 2 save "GROBBS TWISTER" (life 1,704; resistances 57% fire / 75% cold / 41% lightning / 0% chaos). Her gear Buy
 *  buttons are her own trade searches from the page (same stats and minimums). Live PoE 2 trade, Forbidden Rites, 7 Dec:
 *  rings with life + fire + lightning resistance about 1 exalted, The Taming about 14 divines. He has no divines. */
const P2RES = { fire: "pseudo.pseudo_total_fire_resistance", lightning: "pseudo.pseudo_total_lightning_resistance", chaos: "pseudo.pseudo_total_chaos_resistance" };
const AP_Q: Record<string, Record<string, unknown>> = {
  spear: {"filters": {"type_filters": {"filters": {"category": {"option": "weapon.spear"}}}}, "stats": [{"type": "and", "filters": [{"id": "explicit.stat_2694482655", "value": {"min": 17}}, {"id": "explicit.stat_210067635", "value": {"min": 21}}, {"id": "explicit.stat_691932474", "value": {"min": 61}}]}]},
  ring: {"filters": {"type_filters": {"filters": {"category": {"option": "accessory.ring"}}}}, "stats": [{"type": "and", "filters": [{"id": "pseudo.pseudo_total_elemental_resistance", "value": {"min": 31}}, {"id": "explicit.stat_1573130764", "value": {"min": 11}}, {"id": "explicit.stat_4080418644", "value": {"min": 21}}, {"id": "explicit.stat_2891184298", "value": {"min": 20}}, {"id": "explicit.stat_1754445556", "value": {"min": 1}}, {"id": "explicit.stat_4067062424", "value": {"min": 14}}]}]},
  helmet: {"filters": {"type_filters": {"filters": {"category": {"option": "armour.helmet"}}}}, "stats": [{"type": "and", "filters": [{"id": "explicit.stat_3299347043", "value": {"min": 60}}, {"id": "pseudo.pseudo_total_elemental_resistance", "value": {"min": 57}}, {"id": "explicit.stat_328541901", "value": {"min": 21}}, {"id": "explicit.stat_53045048", "value": {"min": 108}}]}]},
  body: {"filters": {"type_filters": {"filters": {"category": {"option": "armour.chest"}}}}, "stats": [{"type": "and", "filters": [{"id": "explicit.stat_2923486259", "value": {"min": 12}}, {"id": "explicit.stat_3299347043", "value": {"min": 200}}, {"id": "pseudo.pseudo_total_elemental_resistance", "value": {"min": 31}}, {"id": "explicit.stat_915769802", "value": {"min": 228}}, {"id": "explicit.stat_124859000", "value": {"min": 134}}]}]},
  amulet: {"filters": {"type_filters": {"filters": {"category": {"option": "accessory.amulet"}}}}, "stats": [{"type": "and", "filters": [{"id": "explicit.stat_2897413282", "value": {"min": 17}}, {"id": "explicit.stat_3917489142", "value": {"min": 12}}, {"id": "explicit.stat_2923486259", "value": {"min": 16}}, {"id": "pseudo.pseudo_total_all_elemental_resistances", "value": {"min": 15}}, {"id": "explicit.stat_3299347043", "value": {"min": 40}}, {"id": "explicit.stat_2106365538", "value": {"min": 33}}]}]},
  gloves: {"filters": {"type_filters": {"filters": {"category": {"option": "armour.gloves"}}}}, "stats": [{"type": "and", "filters": [{"id": "pseudo.pseudo_total_elemental_resistance", "value": {"min": 47}}, {"id": "explicit.stat_3032590688", "value": {"min": 5}}, {"id": "explicit.stat_1573130764", "value": {"min": 13}}, {"id": "explicit.stat_1754445556", "value": {"min": 1}}, {"id": "explicit.stat_707457662", "value": {"min": 8}}]}]},
  belt: {"filters": {"type_filters": {"filters": {"category": {"option": "accessory.belt"}}}}, "stats": [{"type": "and", "filters": [{"id": "explicit.stat_2923486259", "value": {"min": 20}}, {"id": "pseudo.pseudo_total_elemental_resistance", "value": {"min": 21}}, {"id": "explicit.stat_4080418644", "value": {"min": 31}}, {"id": "explicit.stat_1389754388", "value": {"min": 4}}, {"id": "explicit.stat_809229260", "value": {"min": 187}}]}]},
  boots: {"filters": {"type_filters": {"filters": {"category": {"option": "armour.boots"}}}}, "stats": [{"type": "and", "filters": [{"id": "explicit.stat_3299347043", "value": {"min": 20}}, {"id": "pseudo.pseudo_total_elemental_resistance", "value": {"min": 67}}, {"id": "explicit.stat_2250533757", "value": {"min": 20}}, {"id": "explicit.stat_3325883026", "value": {"min": 6}}, {"id": "explicit.stat_1050105434", "value": {"min": 20}}]}]}
};
/** Only items a level 72 character can wear. */
const lvl72 = (q: ReturnType<typeof rareQ>) =>
  ({ ...q, filters: { ...q.filters, req_filters: { filters: { lvl: { max: 72 } } } } });
const AP_URL ="mobalytics.gg/poe-2/profile/animeprincess/builds/0-5-5-twister-gemling-comprehensive-leveling-guide";
const TWISTER: Guide = {
  id: "twister-gemling",
  poe2: true,
  league: "Forbidden Rites",
  name: "Twister Gemling (Forbidden Rites)",
  intro: "DO THESE IN ORDER. 1) Belt, ring and boots (about 8 exalted for all three): fixes your fire (57%), lightning (41%) and " +
    "chaos (0%) resistance, the reason you die. 2) Free gem changes. 3) Last two ascendancy trials. 4) Her rare gear as currency " +
    "comes in. 5) The Taming. Guide: AnimePrincess's Twister Gemling (0.5.5, updated 2 Dec, her character is level 97), \"Budget Endgame\". " +
    "Checked 7 Dec against your level 72 \"GROBBS TWISTER\" save. The league may end before 6 pm Tue 8 Dec your time, so do 1 and 2 first.",
  source: "AnimePrincess, " + AP_URL + " (Budget Endgame, updated 2 Dec 2026): her gems, ascendancy order, anoint, Atlas tip and trade searches. " +
    "Your character from Path of Building 2 (7 Dec). Prices: live PoE 2 trade, Forbidden Rites, 7 Dec. Not checked in Path of Building.",
  phases: [
    { id: "res", title: "Do first", sub: "1) Belt, ring, boots: cap your resistances (about 8 exalted for all three)", base: true,
      note: "Your fire is 57%, lightning 41% and chaos 0%. Fire and lightning should be 75%. These three get fire and lightning to 75% and chaos to about 27%. Buy all three, then check your resistances in game (press C). Prices from live trade 7 Dec, 8 pm.",
      groups: [{ items: [
        { id: "belt", icon: "", name: "Belt: life, 40%+ fire, 20%+ lightning (e.g. \"Phoenix Clasp\" Heavy Belt: 146 life, 44% fire, 24% lightning)", kind: "rare", cost: "~5 ex", div: 0.01,
          what: "Replaces Corpse Snare (42 life, 11% fire). About +100 life, +33% fire and +24% lightning.",
          warn: "Keep 2 charm slots: your Topaz Charm and Sanguis Heroum need them. Hover it and check it says \"Has 2 Charm Slots\" before you buy.",
          buy: [{ label: "Belt", q: lvl72(rareQ("accessory.belt", st(P2.life, { min: 60 }), st(P2RES.fire, { min: 40 }), st(P2RES.lightning, { min: 20 }))) }] },
        { id: "ring", icon: "", art: ZOO_ART.ring, name: "Ring: 40%+ lightning, some fire, Dexterity if you can (e.g. \"Storm Spiral\" Ruby Ring: 43% lightning, +33 Dexterity)", kind: "rare", cost: "~2 ex", div: 0.004,
          what: "Replaces Corruption Whorl, your Ruby Ring (28% fire, 16% lightning). Keep your other ring (Glyph Grasp): it has your Strength.",
          warn: "Pick one with Dexterity if you also buy the boots below: they don't give the +12 Dexterity your boots do now.",
          buy: [{ label: "Ring", q: lvl72(rareQ("accessory.ring", st(P2RES.lightning, { min: 40 }), st(P2RES.fire, { min: 15 }))) }] },
        { id: "chaos-boots", icon: "", art: ZOO_ART.boots, name: "Boots: 30%+ movement speed, 100+ life, 20%+ chaos, 25%+ cold (e.g. \"Kraken Slippers\": 35% speed, 27% chaos)", kind: "rare", cost: "~1 ex", div: 0.002,
          what: "Replaces Cataclysm Goad. Same kind of boots, same cold resistance, plus 27% chaos resistance and 10% more speed. About 47 less life (the belt more than makes up for it).",
          buy: [{ label: "Boots", q: lvl72(rareQ("armour.boots", st(P2.ms, { min: 30 }), st(P2.life, { min: 100 }), st(P2RES.chaos, { min: 20 }), st("pseudo.pseudo_total_cold_resistance", { min: 25 }))) }] },
      ] }] },
    { id: "gems", title: "Do second", sub: "2) Her gem setup (free or cheap: supports and spirit gems)", base: true,
      note: "Your Twister and Whirling Slash are close already. After your 3rd ascendancy you need an equal number of red, blue and green supports (Gem Studded): she puts Cold Attunement on two Spear Stabs you never use just to balance the colours.",
      groups: [{ items: [
        { id: "g-twister", icon: "", art: gemArt("Twister"), name: "Twister links", gems: [{ skill: "Twister", sups: ["Retreat II", "Elemental Armament II", "Projectile Acceleration III", "Salvo", "Prolonged Duration II"] }], kind: "gem", cost: "cheap", div: 0,
          what: "Yours: Retreat III, Projectile Acceleration III, Salvo, Prolonged Duration II. Add Elemental Armament II (move it off Ice-Tipped Arrows)." },
        { id: "g-barrage", icon: "", art: gemArt("Barrage"), name: "Barrage links", gems: [{ skill: "Barrage", sups: ["Rapid Casting II", "Prolonged Duration II", "Heightened Charges"] }], kind: "gem", cost: "cheap", div: 0,
          what: "Yours has only Rapid Casting I." },
        { id: "g-ita", icon: "", art: gemArt("Ice-Tipped Arrows"), name: "Ice-Tipped Arrows links", gems: [{ skill: "Ice-Tipped Arrows", sups: ["Rapid Casting II", "Cold Attunement", "Culling Strike II"] }], kind: "gem", cost: "cheap", div: 0,
          what: "Yours: Cold Attunement, Elemental Armament II, Short Fuse I." },
        { id: "g-mark", icon: "", art: gemArt("Freezing Mark"), name: "Freezing Mark links", gems: [{ skill: "Freezing Mark", sups: ["Prolonged Duration II", "Mark of Siphoning II"] }], kind: "gem", cost: "cheap", div: 0,
          what: "Yours: Prolonged Duration I." },
        { id: "g-ws", icon: "", art: gemArt("Whirling Slash"), name: "Whirling Slash links (keep it level 1)", gems: [{ skill: "Whirling Slash", sups: ["Rage III", "Rapid Attacks III", "Punch Through", "Blind II"] }], kind: "gem", cost: "cheap", div: 0,
          what: "Yours has the first three. Add Blind II." },
        { id: "g-frenzy", icon: "", art: gemArt("Combat Frenzy"), name: "Combat Frenzy links", gems: [{ skill: "Combat Frenzy", sups: ["Charge Profusion I", "Cool Headed"] }], kind: "gem", cost: "cheap", div: 0,
          what: "Yours has no supports on it." },
        { id: "g-banner", icon: "", art: gemArt("War Banner"), name: "War Banner and Wind Dancer", gems: [{ skill: "War Banner", sups: ["Prolonged Duration II", "Magnified Area II"] }, { skill: "Wind Dancer", sups: ["Magnified Area I", "Rage II"] }], kind: "gem", cost: "cheap", div: 0,
          what: "You have neither. She places War Banner before every boss: Freezing Mark, Ice-Tipped Arrows, Barrage, Whirling Slash x3, War Banner, Twister at the boss and a wall." },
        { id: "g-spirit", icon: "", art: gemArt("Tame Beast"), name: "Spirit: Purity of Lightning and a Trail beast companion", gems: [{ skill: "Purity of Lightning", sups: [] }, { skill: "Tame Beast", sups: ["Last Gasp", "Elemental Army"], note: "a Trail beast" }], kind: "gem", cost: "cheap", div: 0,
          what: "Her spirit goes to Purity of Lightning, Wind Dancer, Combat Frenzy and the companion, not Malice and the Heralds like yours. Your companion is a Diretusk Boar: she uses a rare beast with a Trail modifier (lightning best) for elemental ground. Tame one in Act 3 Infested Barrens: refresh the camp waypoint until a Trail beast shows." },
        { id: "anoint", icon: "", name: "Anoint: Precision Salvo", kind: "currency", cost: "~14 ex", div: 0.03,
          what: "Her budget anoint, about 14 exalted and dropping. Anoint your amulet with it." },
      ] }] },
    { id: "asc", title: "Do third", sub: "3) Last 2 Ascendancy trials (also the Ascendant challenge)", base: true,
      note: "You're on 2 of 4. Her order: Essence of Virtue, Advanced Thaumaturgy (swap out Motoric Implants once your gems have quality), Gem Studded, Integrated Efficiency.",
      groups: [{ items: [
        { id: "trial3", icon: "", name: "**Third trial:** 3-floor Trial of the Sekhemas, or a 10-round Trial of Chaos", kind: "normal", md: true, cost: "trial key", div: 0,
          what: "Buy the key on trade rather than farming it. Points go to Gem Studded.",
          buy: [{ label: "Trial keys", q: { term: "Djinn Barya" } }, { label: "Ultimatum", q: { term: "Inscribed Ultimatum" } }] },
        { id: "trial4", icon: "", name: "**Fourth trial:** 4-floor Sekhemas, or Trial of Chaos up to the Trialmaster", kind: "normal", md: true, cost: "trial key", div: 0,
          what: "Points go to Integrated Efficiency." },
      ] }] },
    { id: "gear", title: "Later", sub: "4) Her Budget Endgame rare gear (her own trade searches)",
      note: "From her page: \"click the 'sum' button underneath the first item's stats\" to sort best first. Damage comes from the spear first, then glove and ring prefixes, then the amulet. Evasion mainly from body armour and helmet. Buy these as currency comes in, weakest slot first.",
      groups: [{ items: [
        { id: "ap-spear", icon: "", name: "Spear (damage, weapon set 2)", kind: "rare", cost: "varies", div: 0.5, what: "Her DPS spear search.", buy: [{ label: "Spear", q: AP_Q.spear }] },
        { id: "ap-body", icon: "", name: "Body armour: high evasion, life, chaos and elemental resistance", kind: "rare", cost: "varies", div: 0.2, what: "Her body armour search.", buy: [{ label: "Body armour", q: AP_Q.body }] },
        { id: "ap-helmet", icon: "", name: "Helmet", kind: "rare", cost: "varies", div: 0.1, what: "Her helmet search.", buy: [{ label: "Helmet", q: AP_Q.helmet }] },
        { id: "ap-gloves", icon: "", art: ZOO_ART.gloves, name: "Gloves (flat damage to attacks + resistances)", kind: "rare", cost: "varies", div: 0.1, what: "Her gloves search.", buy: [{ label: "Gloves", q: AP_Q.gloves }] },
        { id: "ap-ring", icon: "", art: ZOO_ART.ring, name: "Ring (flat damage + resistances)", kind: "rare", cost: "varies", div: 0.1, what: "Her ring search. Two of these until The Taming takes one slot.", buy: [{ label: "Ring", q: AP_Q.ring }] },
        { id: "ap-amulet", icon: "", art: ZOO_ART.amulet, name: "Amulet (defence: chaos + elemental resistance, life)", kind: "rare", cost: "varies", div: 0.1, what: "Her budget amulet fixes defence and gives no damage.", buy: [{ label: "Amulet", q: AP_Q.amulet }] },
        { id: "ap-belt", icon: "", name: "Belt", kind: "rare", cost: "varies", div: 0.05, what: "Her belt search (chaos resistance first).", buy: [{ label: "Belt", q: AP_Q.belt }] },
        { id: "ap-boots", icon: "", art: ZOO_ART.boots, name: "Boots", kind: "rare", cost: "varies", div: 0.05, what: "Her boots search.", buy: [{ label: "Boots", q: AP_Q.boots }] },
        { id: "ap-uniques", icon: "", name: "Her uniques: Nascent Hope, Beira's Anguish (you have Sanguis Heroum and Lavianga's Spirits)", kind: "unique", cost: "varies", div: 0.1, what: "On her Budget Endgame page.",
          buy: [{ label: "Nascent Hope", q: { term: "Nascent Hope" } }, { label: "Beira's Anguish", q: { term: "Beira's Anguish" } }] },
      ] }] },
    { id: "taming", title: "Big goal", sub: "5) The Taming (about 14 divines)",
      note: "Her first big upgrade: Twister gets all three elemental grounds. She rushed Ritual on the Atlas first (the build is great at Ritual) to farm currency and the three Berek's rings that The Taming is made from. That also feeds your Reliquarian, Master and Cartographer challenges.",
      groups: [{ items: [
        { id: "the-taming", icon: "", art: ZOO_ART.ring, name: "The Taming", kind: "unique", cost: "~14 div", div: 14,
          what: "Prismatic Ring. Also has 7-8% to all elemental resistances. Or put it together from Berek's Grip, Berek's Pass and Berek's Respite.",
          warn: "It takes a ring slot: check your resistances and Strength still work after the swap.",
          buy: [{ label: "The Taming", q: { name: "The Taming", type: "Prismatic Ring" } }, { label: "Berek's Grip", q: { term: "Berek's Grip" } }, { label: "Berek's Pass", q: { term: "Berek's Pass" } }, { label: "Berek's Respite", q: { term: "Berek's Respite" } }] },
        { id: "ordained", icon: "", name: "Then The Ordained", kind: "unique", cost: "~15-20 div", div: 17,
          what: "Her next chase item after The Taming. Not needed for the challenges.",
          buy: [{ label: "The Ordained", q: { term: "The Ordained" } }] },
      ] }] },
    { id: "setup", title: "Extras", sub: "Optional: load her build into the game and Path of Building", base: true,
      groups: [{ items: [
        { id: "planner", icon: "", name: "**In-game Build Planner:** her guide page → Build Planner Export → Download Build File", kind: "normal", md: true, cost: "", div: 0,
          what: "Put the .build file in Documents\\My Games\\Path of Exile 2\\BuildPlanner, restart the game if it doesn't show, then press P → the blue Build Planner icon (top left) → pick it. It marks her passives, gems and gear in game. All her stages are in the one file: pick Budget Endgame." },
        { id: "pob", icon: "", name: "**Path of Building 2:** her page → Path of Building Code → Copy Code, then Import in PoB 2", kind: "normal", md: true, cost: "", div: 0,
          what: "Compare her Budget Endgame tree and gear against your GROBBS TWISTER save." },
        { id: "weapon-sets", icon: "", name: "**Weapon sets:** Set 1 = fastest spear, empty off-hand (Whirling Slash, Barrage). Set 2 = damage spear + sceptre (Twister, Ice-Tipped Arrows, companion)", kind: "normal", md: true, cost: "", div: 0,
          what: "Her words: \"The build will not function as intended if the skills are on the wrong weapon set.\" Attack speed passives on Set 1, Twister damage/projectile/duration passives on Set 2." },
      ] }] },
  ],
};

/** PoE 2: Rage-stacking poison Assassin (Viper Strike + Viper's Bite), 14 Dec 2026, Conquerors of Wraeclast. Built from
 *  Blakeu_Assa (level 94, poe.ninja: Inner Rage on Viper Strike, Tacati's Ire on Viper's Bite), Spud the King (Mobalytics:
 *  poison stacking, Soul Core of Tacati, coins) and Uncovering (Rage coins). Rules and numbers from poe2db (1.0): Rage max 30
 *  by default, 1.0 made poison last 4 s (was 2 s), so "deal damage faster" counts double. Prices: live PoE 2 trade and
 *  poe.ninja, 14 Dec (1 divine = about 139 exalted = about 22.6 chaos; an Orb of Chance is about 1/6 divine).
 *  Not checked in Path of Building. */
const RAGE_ART = {
  ire: "https://assets.poe.ninja/poe2/items/supportskillgem/lineagetacati.webp",
  inner: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvTmV3U3VwcG9ydC9EZWF0aHNGdXJ5U3VwcG9ydEdlbSIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/2986428036/DeathsFurySupportGem.png",
  escalating: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvTmV3U3VwcG9ydC9NdWx0aXBsZVBvaXNvblN1cHBvcnRHZW0iLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/64ad1a6bfc/MultiplePoisonSupportGem.png",
  bristleboar: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL0JyaXN0bGVib2FyIiwidyI6MiwiaCI6Mywic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/a990c318c3/Bristleboar.png",
  ngamahu: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQ2hhcm1zL1VuaXF1ZXMvUnVieVVuaXF1ZUNoYXJtIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/f88d02b00c/RubyUniqueCharm.png",
  coin: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL1NoYWRvd1Byb3NwZXJvc0NvaW4xIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/aad9af24e0/ShadowProsperosCoin1.png",
  dagger: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9EYWdnZXJzL0Jhc2V0eXBlcy9EYWdnZXIwNSIsInciOjEsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/f2d74e0d5f/Dagger05.png",
  tacati: "https://assets.poe.ninja/poe2/items/soulcore/greatersoulcorechaos.webp",
  ferocity: "https://assets.poe.ninja/poe2/items/soulcore/newsoulcorerage.webp",
};
/** PoE 2 trade stat ids for the Rage list (api/trade2/data/stats, 14 Dec). */
const P2R = {
  maxRage: "explicit.stat_1181501418", poisons: "explicit.stat_1755296234", faster: "explicit.stat_538241406",
  flatPhys: "explicit.stat_3032590688", melee: "explicit.stat_9187492", attack: "explicit.stat_3035140377",
  engulf: "fractured.stat_4097332380", ailments: "explicit.stat_1381474422",
};
const coinQ = (id: string, min: number) => ({ type: "Prospero's Coin", stats: [{ type: "and", filters: [st(id, { min })] }] });
const daggerQ = (pdps: number, ...filters: ReturnType<typeof st>[]) =>
  ({ filters: { type_filters: { filters: { category: { option: "weapon.dagger" } } }, equipment_filters: { filters: { pdps: { min: pdps } } } },
     ...(filters.length ? { stats: [{ type: "and", filters }] } : {}) });
/** PoE 2 "Adds # to # Physical / Fire / Cold / Lightning Damage": on a weapon (its own damage), and "... to Attacks" (quivers, rings). */
const P2FLAT_WEAPON = ["explicit.stat_1940865751", "explicit.stat_709508406", "explicit.stat_1037193709", "explicit.stat_3336890334"];
const P2FLAT_ATTACKS = ["explicit.stat_3032590688", "explicit.stat_1573130764", "explicit.stat_4067062424", "explicit.stat_1754445556"];
/** Twink gear (17 Dec 2026, "Buy link doesn't work on bow"): at least `min` of these mods, worn by level 11 (the phase's "level 1-11"). */
const twinkQ = (category: string, ids: string[], min: number, ...and: ReturnType<typeof st>[]) => ({
  filters: { type_filters: { filters: { category: { option: category }, rarity: { option: "nonunique" } } }, req_filters: { filters: { lvl: { max: 11 } } } },
  stats: [{ type: "count", value: { min }, filters: ids.map((id) => st(id)) }, ...(and.length ? [{ type: "and", filters: and }] : [])],
});
/** Ky's Blade Vortex build played as an Assassin (17 Dec 2026, his plan): in the Rage Assassin's Blade Vortex option and in Ky's wishlist. */
const BV_ASSASSIN_PLAN: WishItem[] = [
        { id: "bv-verdict", icon: "", name: "**The plan (17 Dec): play Ky's build as an Assassin, take Lethal Venom later**", kind: "normal", md: true, cost: "", div: 0,
          what: "Same skills and gear as Ky's guide, but on Assassin. Your poison count matches his: Ky gets about 4 at once (1 base + 1 from the tree, doubled by Pathfinder), and you get 4 from the +1 poison tree node and two +1 poison coins (5 with Escalating Poison on Blade Vortex instead of Magnified Area II). His double also makes poisons last half as long, while your two coins only make them about a third shorter, so on bosses you keep as many Necrotic stacks or more. Pathfinder just builds them up a little quicker. On poe.ninja (17 Dec) 401 players run Blade Vortex with Viper's Bite, and about 1 in 6 of them are Assassins.",
          rolls: ["What you give up: Ky's never-ending life flask (Enduring Elixirs). So skip his Shavronne's Satchel belt and lean on life gained on hit (Rune of Accumulation in the gloves).","Moving while channelling, on bosses: the blades keep spinning when you stop, but they only last 6 to 8 hits (3 more with Durability II) and only last longer against white and blue monsters. On rares and bosses you channel again often, usually while dodging.","Slows: the only full-time fixes are clumsy boots (Wanderlust, Kaom's Roots). A Silver Charm (below) covers most of it.","Both coin slots go on +1 poison, so there's no +10 Rage coin for Tacati's Ire until you switch to Lethal Venom.","What you get that Ky doesn't: Reaper's Touch (15% more damage on rares and bosses), Into the Shadows, 12% poison magnitude, and two coin slots."],
          warn: "GGG said big Assassin changes are coming, especially to the coins (about 16 Dec). Check the coin lines after that patch before buying expensive coins." },
        { id: "bv-asc", icon: "", name: "**Ascendancy for now:** Prospero's Blade, Reaper's Touch, Into the Shadows, then a stand-in", kind: "normal", md: true, cost: "", div: 0,
          what: "Prospero's Blade first: its two coin slots carry your poison count. Reaper's Touch: 15% more damage on rares and bosses. Into the Shadows: you deflect every hit while in Stealth. The fourth pick only fills the gap: swap it for Lethal Venom once you have the jewel.",
          warn: "Not Lethal Venom yet: until your poisons are very short it only lets one normal poison sit on a target, which wipes out the poison count. Skip Dark Fortune too: its Darkness pushes your Rage out, and Tacati's Ire needs that Rage." },
        { id: "bv-coins", icon: "", art: RAGE_ART.coin, name: "Two Prospero's Coins: targets can have +1 of your poisons at once", kind: "magic", n: 2, cost: "see trade", div: 0,
          what: "Each coin's line also makes poisons 20% shorter. With the +1 poison tree node that's 4 poisons at once, the same as Ky's Pathfinder. Keep them when you move to Lethal Venom: the +1 stops mattering, but the shorter poisons are exactly what Lethal Venom wants.",
          buy: [{ label: "+1 poison coin", q: coinQ(P2R.poisons, 1) }] },
        { id: "bv-silver", icon: "Silver Charm", name: "Silver Charm: 3 seconds unaffected by slows, used by itself when you're slowed", kind: "normal", cost: "cheap", div: 0,
          what: "Your stand-in for Pathfinder's Relentless Pursuit: it fires on its own when chill, slowing ground or a slowing curse hits you. It uses 20 of its 40 charges each time." },
        { id: "bv-venom", icon: "", name: "**Later: Lethal Venom, once an Undying Hate rolls Fast Rot**", kind: "unique", md: true, cost: "~20 chaos a jewel", div: 0.1,
          what: "Lethal Venom allows only one normal poison on a target at a time, but each one that runs out has a 50% chance to come back as a Necrotic poison lasting 16 seconds. So the shorter your poisons, the more you stack: about 16 Necrotic stacks if they last half a second, about 32 at a quarter of a second. Fast Rot (an Undying Hate notable: stronger and shorter ailments), your coins, Escalating Poison, Tacati's Ire and Lethal Venom's own 30% faster poisons all shorten them. Uncovering's work-in-progress Rage Assassin aims for the same half-second poisons.",
          warn: "Nobody we trust has shown it working yet (Moxsy's theory video, about 9 Dec). Count the Necrotic stacks on a boss before you spend big on it." },
];
const RAGE_ASSASSIN: Guide = {
  id: "rage-poison-assassin",
  poe2: true,
  league: "Conquerors of Wraeclast",
  name: "Rage poison Assassin",
  intro: "Rage makes your poisons tick faster: Tacati's Ire on Viper's Bite gives 2% faster poison damage per Rage, so 60 Rage is " +
    "120% faster, more than double the damage per second. In 1.0 poison lasts 4 seconds (it was 2), which is why speeding it up " +
    "pays so well. Rage also gives 1% more attack damage each. Inner Rage on Viper Strike turns the Darkness you spend into Rage, " +
    "so keep Shroud and Conceal (they make the Darkness) but drop Eclipse and the Shade nodes for Rage and poison-speed nodes. " +
    "Most Rage gear is dirt cheap right now. DO THESE IN ORDER.",
  source: "Blakeu_Assa (level 94 Assassin, poe.ninja, 15 Dec: Inner Rage on Viper Strike, Tacati's Ire on Viper's Bite; by 16 Dec he " +
    "had dropped both for Arakaali's Lust), Uncovering's Rage Stack Assassin guide (Mobalytics, 16 Dec, unfinished) and live character, " +
    "Spud the King's Viper Strike guide (Mobalytics). Mod and node numbers from poe2db (1.0). Prices: live PoE 2 trade " +
    "and poe.ninja, Conquerors of Wraeclast, 14 Dec (1 divine = about 139 exalted = about 22.6 chaos). Not checked in Path of Building: " +
    "try each change on your character and keep what hits harder.",
  phases: [
    { id: "gems", title: "Phase 1", sub: "Gems and passive tree (almost free)", base: true,
      note: "The engine. Viper Strike spends Darkness → Inner Rage turns it into Rage → Tacati's Ire makes Viper's Bite's poisons tick faster per Rage. Weapon set 1 keeps Viper Strike and Viper's Bite; Ethereal Knives stays on set 2 for clearing.",
      groups: [{ items: [
        { id: "ire", icon: "", art: RAGE_ART.ire, name: "Tacati's Ire on Viper's Bite", kind: "gem", cost: "~2 ex", div: 0.015,
          what: "Level 65 support: poisons from the skill deal damage 2% faster per Rage. This is the whole point of the build. Blakeu's links:", gems: [{ skill: "Viper's Bite", sups: ["Tacati's Ire", "Corrosion", "Deadly Poison II", "Brutality II", "Swift Affliction II"] }],
          rolls: ["About 2 exalted on poe.ninja (15 Dec)", "Steak_puree and Shadowonehit (top poe.ninja Assassins, 15 Dec) put it on Viper Strike with Inner Rage-style Rage: that's the setup in your My build tree. Blakeu kept it on Viper's Bite until 16 Dec, then dropped Rage.", "Uncovering (17 Dec, poe.ninja): Tacati's Ire on Viper Strike with Execute III, Deadly Poison, Close Combat and Bursting Plague; Inner Rage on Viper's Bite instead; Rage III on Shroud. His guide aims for poisons that last about half a second (Rage + faster-poison nodes + coins)."],
          buy: [{ label: "Tacati's Ire", q: { type: "Tacati's Ire" } }] },
        { id: "corrosion", icon: "", art: gemArt("Corrosion"), name: "Corrosion on Viper's Bite (Blakeu, 15 Dec)", kind: "gem", cost: "cheap", div: 0,
          what: "The top Rage Assassin on the ladder (Blakeu, 291k poison DPS) links it with Tacati's Ire. Note: since 14 Dec Viper's Bite costs mana (it was free by mistake).",
          buy: [{ label: "Corrosion", q: { type: "Corrosion" } }] },
        { id: "arakaali", icon: "", art: gemArt("Arakaali's Lust"), name: "Arakaali's Lust on Viper's Bite (new on the ladder, 17 Dec)", kind: "gem", cost: "~1-2 ex", div: 0.01,
          what: "Level 65 lineage support: 8% more hit damage for each poison on the enemy, up to 40%. Poison is worked out from the hit, so a bigger hit means a bigger poison. 15 of the top 36 Viper Strike Assassins run it (poe.ninja, 17 Dec), mostly on Viper's Bite, including Blakeu and Uncovering.",
          rolls: ["Try it in place of Corrosion (Corrosion fell to 9% of Viper Strike players). Viper Strike puts 5+ poisons on a boss, so it should sit at the full 40%.", "Trade 17 Dec: cheapest about 1-2 exalted, 676 listed."],
          buy: [{ label: "Arakaali's Lust", q: { type: "Arakaali's Lust" } }] },
        { id: "inner", icon: "", art: RAGE_ART.inner, name: "Inner Rage on Viper Strike", kind: "gem", cost: "~3 chaos", div: 0.13,
          what: "Gain Rage equal to the Darkness the skill spends. Tested 15 Dec: one ambush turned 46 Darkness into a full 30 Rage in a second. Blakeu's links:", gems: [{ skill: "Viper Strike", sups: ["Inner Rage", "Deadly Poison II", "Swift Affliction II", "Brutality II", "Escalating Poison"] }],
          buy: [{ label: "Inner Rage", q: { type: "Inner Rage" } }] },
        { id: "escalating", icon: "", art: RAGE_ART.escalating, name: "Escalating Poison on Viper Strike", kind: "gem", cost: "~1 chaos", div: 0.04,
          what: "More poisons on the target before Viper's Bite turns them Necrotic (Spud: 5 poisons become 10 Necrotic).",
          buy: [{ label: "Escalating Poison", q: { type: "Escalating Poison" } }] },
        { id: "drop-eclipse", icon: "", name: "**Drop Eclipse (decided 15 Dec, being re-checked 16 Dec: see the \"Pure Eclipse\" test)**", kind: "normal", md: true, cost: "free", div: 0,
          what: "Tested in game, 15 Dec: Inner Rage turned 46 Darkness into 30 Rage in one second, and Eclipse ended because it runs on Darkness. The poe.ninja ladder agrees: 341 Assassins run Eclipse with Viper Strike and none of them use Inner Rage. You also often lacked the Glory to start Eclipse at the start of a fight. Rage needs no waiting, so take Eclipse out.",
          warn: "Your 'No Mercy' coins (10% poison magnitude per Shade) lose most of their value without Eclipse. Swap them for Rage or extra-poison coins when you can.",
          rolls: ["Re-check (16 Dec): 352 poison Assassins on the ladder run Eclipse with Viper Strike. They keep it going with Glorious Carnage on Eclipse (Glory on kill), Grim Bargain (60 Spirit, 3 Darkness/s after a crit), Dark Fortune (3 Darkness/s), Blade of Night remnants (3 Darkness each) and Conceal on Shroud. Rage and Darkness fight for the same space, so it's one or the other: don't sell the Eclipse gem until the Pure Eclipse test is done."] },

        { id: "no-venom", icon: "", name: "**Don't take Lethal Venom**", kind: "normal", md: true, cost: "free", div: 0,
          what: "Its 30% faster poison looks great, but it stops more than one normal poison on a target, which breaks Spud's 5 → 10 Necrotic stacking.",
          rolls: ["Uncovering's 16 Dec Rage guide likes Lethal Venom once poisons are very fast, but only 2% of Viper Strike players run it (poe.ninja, 17 Dec). Stay without it."] },
        { id: "tree", icon: "", name: "**Rage and poison-speed notables:** Battle Trance (+8 max Rage), Unforgiving (+4, Rage lasts longer), Prolonged Fury (Rage lasts longer), Fast Acting Toxins (12% faster)", kind: "normal", md: true, cost: "respec", div: 0,
          what: "Spend the points you take out of Shade nodes here, closest first.",
          rolls: ["Anger Management gives +15 max Rage but Rage starts draining 3 times sooner: try it only if you hit nonstop", "Grace of the Ancestors (10% attack speed, evasion per Rage) is an anoint for later"] },
        { id: "set2", icon: "", name: "**Weapon set 2: Ethereal Knives from Stealth** (same two daggers on both sets)", kind: "normal", md: true, cost: "free", div: 0,
          what: "Spud (14 Dec): put impale-size and max-impale points on set 2 and throw Ethereal Knives from Stealth to stack impales without breaking it. Pulling the impales out of a poisoned enemy gives Festering Wounds, which lasts 8 s since the 14 Dec patch (was 4)." },
        { id: "impale-bank", icon: "", name: "**The impale bank (Screamheart, 16 Dec):** stack impales, then pull them all out with Viper Strike", kind: "normal", md: true, cost: "~1 ex", div: 0.01,
          what: "Viper Strike's poison is worked out from the WHOLE hit, and that includes the damage of every impale it pulls out. So: stack impales with set 1 (he uses Whirling Blades, Spud uses Ethereal Knives), swap, and Viper Strike on set 2 pulls them out as one huge poison. Your normal damage boosts don't make impales bigger, but poison magnitude does. Viper Strike lands 5 hits per use (dagger, two Virulent Bursts, other dagger, one more burst), and each hit pulls out impales.",
          rolls: ["Excision on Viper Strike: each hit pulls out one more impale. He swapped Brutality out of Viper Strike for this; his links are Deadly Poison II, Excision, Escalating Poison and Swift Affliction (Magnified Area II if there's room).", "Points that give 'chance to extract an additional impale' go on the set 2 tree; impale-size points go on set 1.", "Dagger implicit 'extracts an additional impale on hit' is worth having on the set 2 daggers."],
          warn: "Shroud's Shade copies your attack at half damage and can waste the impales. His fix: put the Impale support on Shroud. A skill with Impale on it can't pull impales out. Same for Wind Dancer if you run it.",
          buy: [{ label: "Excision", q: { type: "Excision" } }, { label: "Impale", q: { type: "Impale" } }] },
      ] }] },
    { id: "rage", title: "Phase 2", sub: "Cheap Rage gear (under 1 divine for all of it)", base: true,
      note: "Daggers can't roll max Rage, so it comes from coins, the body armour and the tree. Every extra Rage is another 2% faster poison.",
      groups: [{ items: [
        { id: "rage-coins", icon: "", art: RAGE_ART.coin, name: "Prospero's Coins: +8-10 to Maximum Rage", kind: "magic", n: 2, cost: "~1 chaos each", div: 0.05,
          warn: "GGG said on 16 Dec that big Assassin changes are coming, 'especially to the bonuses on coins'. Not out yet. Buy only cheap coins until the changes land.",
          what: "Uncovering's plan: two Rage coins for about +20. Fill your other coin slots with the poison coin below and the ailment coins in Phase 4.",
          buy: [{ label: "Rage coin", q: coinQ(P2R.maxRage, 8) }] },
        { id: "poison-coin", icon: "", art: RAGE_ART.coin, name: "Prospero's Coin: +1 poison at the same time", kind: "magic", cost: "~1 chaos", div: 0.05,
          what: "One more poison on the target for Viper's Bite to turn Necrotic. It also has 20% less poison duration, which with Tacati's Ire is fine: the same damage lands sooner.",
          buy: [{ label: "Poison coin", q: coinQ(P2R.poisons, 1) }] },
        { id: "bristleboar", icon: "", art: RAGE_ART.bristleboar, name: "Bristleboar (body armour): +15-20 Maximum Rage", kind: "unique", cost: "~1 alchemy", div: 0.012,
          what: "Leather Vest with life, +15-20 max Rage, Rage when hit and 30 Rage when crit. The biggest single Rage item.",
          warn: "It has 50% reduced evasion, and none of the top 100 Assassins wears it yet (15 Dec): untested. Check your evasion and resistances after the swap; if you die more, keep your old chest.",
          buy: [{ label: "Bristleboar", q: { name: "Bristleboar", type: "Leather Vest" } }] },
        { id: "ngamahu", icon: "", art: RAGE_ART.ngamahu, name: "Ngamahu's Chosen (charm): full Rage on use", kind: "unique", cost: "~1 Orb of Chance", div: 0.17,
          what: "Ruby Charm that fills your Rage when it goes off: full poison speed from the first hit of a boss fight.",
          buy: [{ label: "Ngamahu's Chosen", q: { name: "Ngamahu's Chosen", type: "Ruby Charm" } }] },
      ] }] },
    { id: "damage", title: "Phase 3", sub: "Damage gear (about 3-6 divines)", base: true,
      note: "Poison is built on the hit, so physical damage on the daggers is the base of everything. Spud runs two daggers around 300 physical DPS.",
      groups: [{ items: [
        { id: "daggers", icon: "", art: RAGE_ART.dagger, name: "Daggers: 300+ physical DPS", kind: "rare", n: 2, cost: "~50-75 chaos each", div: 2.5,
          what: "Spud's are around 300 pDPS with + levels to attack skills. 250+ pDPS ones are 10-20 chaos if money's tight.",
          rolls: ["+2 to attack skills on top: about 3-5 divines each", "Fractured 'Trigger Engulf in Darkness on Hit with Chaos Skills': the most used dagger mod on the ladder (10 of 36 top poison Assassins, 15 Dec), explosions for clear", "Fractured 'Trigger Toxic Pustule when you Poison an enemy' is the other clear favourite (6 of 36)"],
          buy: [{ label: "300 pDPS", q: daggerQ(300) }, { label: "+2 attack skills", q: daggerQ(280, st(P2R.attack, { min: 2 })) },
                { label: "+2 melee skills", q: daggerQ(280, st(P2R.melee, { min: 2 })) }, { label: "Ailment magnitude", q: daggerQ(250, st(P2R.ailments, { min: 25 })) },
                { label: "Engulf in Darkness", q: daggerQ(200, st(P2R.engulf)) }] },
        { id: "dagger-mods", icon: "", name: "**What top players' daggers have (15 Dec)**", kind: "normal", md: true, cost: "", div: 0,
          what: "Steak_puree, Shadowonehit and poopygigas (poe.ninja): huge % increased physical damage (two of them add a desecrated 136-175% on top), crafted flat physical, +2 to +4 melee skills, accuracy. Runes: 25-50% poison magnitude, or 8% extra physical + 13% extra chaos. Shadowonehit has 38% Magnitude of Damaging Ailments. None of them has attack speed on the daggers. Spud: Storm Dagger best, Ritual Dagger next, from about level 77." },
        { id: "essence-battle", icon: "Perfect Essence of Battle", name: "Perfect Essence of Battle: guaranteed +2 attack skills", kind: "currency", n: 2, cost: "~37 ex each", div: 0.26,
          what: "Spud's cheap craft: find a dagger with good physical prefixes, finish it, then use this. It swaps one mod for +2 to all attack skills (+4 over two daggers).",
          buy: [{ label: "Perfect Essence of Battle", ex: "perfect-essence-of-battle" }] },
        { id: "komaki", icon: "Bloodvial of Komaki", name: "Bloodvial of Komaki: a chance at Engulf in Darkness on hit", kind: "currency", cost: "~64 ex", div: 0.45,
          what: "Use it on a good dagger's weakest suffix, then reforge at Varric's Reforging Bench. It becomes a locked (fractured) dagger mod: one of Engulf in Darkness on hit with Chaos skills (Viper Strike counts), Toxic Pustule on poison, Ambush Corrupted Blood, or Impaling Blade on Heavy Stun. About 1 in 4 for Engulf, one try per item.",
          warn: "Once a dagger has Engulf in Darkness, you can drop Blade of Night: the dagger puts the same mark on every Viper Strike hit. But Ky (17 Dec) says Engulf in Darkness makes a Rage build lose its Rage and wrecks its damage: if you go the Rage route, test it before you keep it.",
          buy: [{ label: "Bloodvial of Komaki", ex: "bloodvial-of-komaki" }] },
        { id: "tacati-core", icon: "", art: RAGE_ART.tacati, name: "Soul Core of Tacati in each dagger", kind: "currency", n: 2, cost: "~22 ex each", div: 0.16,
          what: "25% increased magnitude of poison in a weapon (Spud's pick). In armour it gives 13% chaos resistance instead.",
          buy: [{ label: "Soul Core of Tacati", ex: "soul-core-of-tacati" }] },
        { id: "gloves", icon: "", art: ZOO_ART.gloves, name: "Gloves: flat physical to attacks, 60+ life, 40%+ resistances", kind: "rare", cost: "~1 chaos", div: 0.05,
          what: "Flat physical adds to every hit and so to every poison. Fractured +2 melee skill gloves are also about 1 chaos.",
          buy: [{ label: "Gloves", q: rareQ("armour.gloves", st(P2R.flatPhys), st(P2.life, { min: 60 }), st(P2.eleRes, { min: 40 })) }] },
        { id: "rings", icon: "", art: ZOO_ART.ring, name: "Rings: flat physical to attacks, 60+ life, 40%+ resistances", kind: "rare", n: 2, cost: "~1 chaos each", div: 0.05,
          what: "Same idea as the gloves (Uncovering runs flat physical rings).",
          buy: [{ label: "Ring", q: rareQ("accessory.ring", st(P2R.flatPhys), st(P2.life, { min: 60 }), st(P2.eleRes, { min: 40 })) }] },
        { id: "amulet", icon: "", art: ZOO_ART.amulet, name: "Amulet: +2 melee skills and life", kind: "rare", cost: "~15-25 chaos", div: 1,
          what: "Viper Strike and Viper's Bite are melee: +2 levels is a big damage jump. +3 ones are about 60-120 chaos (3-5 divines).",
          buy: [{ label: "+2 amulet", q: rareQ("accessory.amulet", st(P2R.melee, { min: 2 }), st(P2.life, { min: 50 })) }, { label: "+3 amulet", q: rareQ("accessory.amulet", st(P2R.melee, { min: 3 })) }] },
      ] }] },
    { id: "crafting", title: "Dagger crafting", sub: "CaptainLance9's two dagger crafts and Screamheart's almost free one (videos, 16 Dec), step by step",
      note: "Two recipes that use the new league currencies (Forgemarks, on Varric's Reforging Bench). The cheap one makes a strong level 33 dagger for a few exalts. The mid one makes an endgame dagger for about 5 divines (a 3 divine base plus about 2 divines of currency). You do all the Forgemark steps first, then one trip to the Reforging Bench: after that you can't add any more Forgemarks.",
      groups: [{ items: [
        { id: "craft-level", icon: "Obsidian Dagger", name: "**Cheap craft:** a level 33 dagger that beats most campaign daggers", kind: "normal", md: true, cost: "~10-30 ex", div: 0.15,
          what: "His came out at about 100-190 physical damage, 2 attacks a second, with crit chance. He says they're close to the dagger he kills Arbiter with. Good for a new character or a spare.",
          how: [
            ["Obsidian Dagger", "Get a magic dagger of item level 33-35 (Obsidian Dagger is level 33) with one useful mod: attack speed, flat or hybrid physical, crit chance. It must be item level 35 or lower for Crimson Copper, and 33 or higher to roll the best % physical later."],
            ["Greater Essence of Abrasion", "Use a Greater Essence of Abrasion (about 3 ex): it makes it rare with flat physical. The level needed jumps to 48 for now; that goes away later."],
            ["Exalted Orb", "Exalted Orbs until it has 5 mods, then a Gnawed Jawbone for the 6th. When you reveal the Jawbone mod, pick a useful one: attack speed, flat or % physical, + levels, crit chance or crit damage."],
            ["Crimson Copper", "Crimson Copper (an Upgrading Forgemark) on each GOOD mod: the flat physical from the essence, plus attack speed, crit, hybrid. Upgraded flat physical goes to tier 2 and stops needing level 48."],
            ["Crimson Iron", "Crimson Iron (a Forgemark that rerolls the mod) on each BAD mod, but leave one prefix with no Forgemark at all. That gap is where % physical goes at the end. You only get one go at Forgemarks."],
            ["Blacksmith's Whetstone", "Now the Reforging Bench: upgrades happen, Iron marks reroll, everything becomes fractured (locked). Then Chaos Orb the one open prefix until you hit % increased physical (you want the level 33 'Vicious' tier). The old desecrated mods now count as Conqueror mods, so Gnawed Jawbones work again for more tries."],
            ["Iron Rune", "Finish: Blacksmith's Whetstones to 20% quality and an Iron Rune in the socket."],
          ] },
        { id: "craft-mid", icon: "Honed Dagger", name: "**Mid craft:** an endgame dagger for about 5 divines", kind: "normal", md: true, cost: "~5 div", div: 5,
          what: "Start from a base that already has good % physical. Any dagger that needs level 72 or more is fine, so don't overpay for one name. Honed Dagger attacks fastest, Spectral Kris adds max Darkness, Storm Dagger is Spud's pick. The last step gives a 1 in 4 shot at a Bloodforged mod: Toxic Pustule (great for you), Engulf in Darkness (great), Ambush Corrupted Blood (good) or Impaling Blade.",
          how: [
            ["Honed Dagger", "Buy a level 72+ dagger with tier 3 or better % physical (135%+) and room for more mods (about 3 divines)."],
            ["Perfect Orb of Augmentation", "If it has an open suffix, use a Perfect Orb of Augmentation (about 18 ex)."],
            ["Greater Essence of Abrasion", "Greater Essence of Abrasion for flat physical (about 3 ex)."],
            ["Omen of Dextral Necromancy", "Turn on Omen of Dextral Necromancy (suffix only, about 20 ex) and Omen of the Blackblooded (Kurgal mods, about 5 ex), then a Gnawed Jawbone. Kurgal has '+1 Shade Limit' in his pool, but on his daggers it gave mana cost or a normal mod like crit chance, so it's not guaranteed on weapons."],
            ["Perfect Exalted Orb", "Turn on Omen of Greater Exaltation (2 mods, about 8 ex) and use a Perfect Exalted Orb (about 1 divine). Greater Exalts are cheaper but roll lower. You want hybrid physical, attack speed, + melee levels, crit."],
            ["Bloodvial of Komaki", "Bloodvial of Komaki on the worst suffix: the 1 in 4 Bloodforged mod. In the same go, Sanguine Iron (a Greater Forgemark) on the worst prefix. Then the Reforging Bench, all at once."],
            ["Iron Rune", "Finish with Whetstones and a rune. For you, a poison magnitude rune or a Soul Core of Tacati."],
          ] },
        { id: "craft-free", icon: "Obsidian Dagger", name: "**Almost free craft (Screamheart, 16 Dec):** gamble daggers, then finish the best one", kind: "normal", md: true, cost: "a few ex", div: 0.05,
          what: "How he made both his daggers with very little money, playing solo self-found. His first try went from 57-133 to 147-284 physical damage.",
          how: [
            ["Obsidian Dagger", "Buy an inventory full of unidentified daggers from the vendor that sells them. Look for one with attack speed or % increased physical. Three unwanted daggers of the same base can be combined into one new one at the Reforging Bench."],
            ["Orb of Augmentation", "Orb of Augmentation to add a second mod. You want both % physical and attack speed before the next step."],
            ["Greater Essence of Abrasion", "Greater Essence of Abrasion: makes it rare with flat physical (his jumped from 57-133 to 114-221)."],
            ["Blacksmith's Whetstone", "Add a socket and put a Greater Iron Rune in it, then Whetstones to 20% quality (147-284)."],
            ["Exalted Orb", "Exalted Orbs for the rest. A really good one is worth a Perfect or Greater Exalt instead."],
          ] },
      ] }] },
    { id: "spirit", title: "Spirit", sub: "Your 40 spare Spirit, and what to add as gear gives more",
      note: "Spirit gems come from Uncut Spirit Gems: buy one of a level you can use, then engrave the gem you want. Top players (15 Dec) all run Herald of Plague; two add Blasphemy + Despair.",
      groups: [{ items: [
        { id: "withering-presence", icon: "", art: gemArt("Withering Presence"), name: "Withering Presence (30 Spirit): take now", kind: "gem", cost: "~6-12 ex", div: 0.06,
          what: "Withers enemies near you about every 1.4 s, so bosses stay Withered (more damage over time taken, poison included), not only after an Ambush. Shadowonehit runs it.",
          buy: [{ label: "Uncut Spirit Gem (Level 16)", ex: "uncut-spirit-gem-16" }, { label: "Withering Presence gem", q: { type: "Withering Presence" } }] },
        { id: "despair", icon: "", art: gemArt("Despair"), name: "Blasphemy + Despair (60 Spirit): when you have 60 spare", kind: "gem", cost: "~10-20 ex", div: 0.1,
          what: "Despair as an aura: about -49% chaos resistance on everything near you (a bit weaker as an aura). Poison is chaos damage. Blakeu and poopygigas run it.",
          buy: [{ label: "Blasphemy", q: { type: "Blasphemy" } }, { label: "Despair", q: { type: "Despair" } }] },
        { id: "eternal-rage", icon: "", art: gemArt("Eternal Rage"), name: "Eternal Rage (100 Spirit, 103 Strength): much later", kind: "gem", cost: "Uncut level 14+", div: 0.12,
          what: "Regenerates 3.5 Rage a second, so Rage stays up while you dodge or run. You're 56 Strength and 60 Spirit short; take the two above first.",
          buy: [{ label: "Eternal Rage", q: { type: "Eternal Rage" } }] },
      ] }] },
    { id: "tanky", title: "Tanky: Energy Shield that never stays down", sub: "UncoveringExile's Assassin trick (video, 16 Dec): free, it's all tree and gem setup",
      note: "Energy Shield normally waits 4 seconds after a hit before it refills. On the Assassin you can enter Stealth over and over (every hit and every Shroud), and one notable cuts that wait by 1 second each time. So your Energy Shield starts refilling almost the moment you get hit. Only worth it if you have a good chunk of Energy Shield.",
      groups: [{ items: [
        { id: "teachings", icon: "", name: "**Tree: Oath of the Brotherhood, then Teachings of the Brotherhood**", kind: "normal", md: true, cost: "passive points", div: 0,
          what: "Teachings of the Brotherhood: '-1 second to Energy Shield Recharge Delay when you enter Stealth' and 40% more mana regen in Stealth. It sits in a hidden group that Oath of the Brotherhood opens up. Oath itself picks up every remnant near you when Stealth breaks, and remnants are 20% stronger. That's more Darkness from Dark Fortune and Blade of Night remnants, so more Glory for Eclipse too." },
        { id: "into-shadows", icon: "", name: "**Ascendancy: Into the Shadows** (if you don't have it yet)", kind: "normal", md: true, cost: "ascendancy points", div: 0,
          what: "Every time you're hit you drop into Stealth (8 second cooldown) and make a Shade. Hits you dodge (Deflect) don't break the Stealth, and you Deflect every hit while in Stealth. Each Stealth = 1 second off the Energy Shield wait, plus a free Shade toward your 7." },
        { id: "shroud-set", icon: "", name: "**Shroud with two uses, and keep it at gem level 1**", kind: "normal", md: true, cost: "free", div: 0,
          what: "Shroud puts you in Stealth every press, and a kill gives it back when it has no uses left. Two uses = two more seconds off the wait whenever you want. Level 1 Shroud costs 12 mana instead of up to 81, and its own damage doesn't matter. That fixes the mana problems. He keeps it on weapon set 2." },
        { id: "shroud-links", icon: "", name: "**Shroud and Eclipse links (Screamheart, 16 Dec)**", kind: "normal", md: true, cost: "cheap", div: 0,
          what: "Shroud: Beguiling Shades (a Shade is used up to keep you hidden for 1 second, so your ambushes land), Conceal (more Darkness), Second Wind III (twice the uses, 40% slower cooldown, gives life back), and Impale if you use the impale bank. Eclipse, if you keep it: Glorious Carnage (1 Glory per kill) and Reprieve (slows everything near you by 40%). Use Eclipse as a burst button just before you pull impales on a boss.",
          rolls: ["He tested the passive that gives Shroud 4 uses: not worth it, because a kill only gives back one use.", "Grim Bargain (60 Spirit) makes Darkness hit harder as well as giving 3 Darkness a second after a crit."] },
        { id: "blood-price", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvQmxvb2RQcmljZSIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/3bd93f440f/BloodPrice.png", name: "Blood Price (helmet): skills cost life, never mana", kind: "unique", cost: "~5 div", div: 5,
          what: "Screamheart's mana fix: Blood Magic, so nothing costs mana. Attacks also gain physical damage equal to 15-20% of their life cost (bigger hits, bigger poisons), plus 180-220 life. Cheaper fixes until then: mana leech on gear or a weapon rune, Clarity if you have spare Spirit, and the mana cost nodes near the start of the tree.",
          warn: "It's a Strength helmet: you need 73 Strength, which a Dex/Int Assassin doesn't have. Check before you buy. Life spent on skills also isn't Energy Shield, so try it with the Stealth Energy Shield trick.",
          buy: [{ label: "Blood Price", q: { name: "Blood Price", type: "Fierce Greathelm" } }] },
        { id: "ghost-dance", icon: "", name: "**Ghost Dance (30 Spirit)**", kind: "normal", md: true, cost: "uncut Spirit gem", div: 0,
          what: "Every 10-12 seconds you gain a Ghost Shroud (up to 3). When you're hit, one is used to instantly give back Energy Shield based on your Evasion, then you regenerate 2% of your Evasion as Energy Shield a second for a while. Two of the top poison Assassins run it." },
        { id: "clerics-skip", icon: "", name: "Skip: Skeletal Clerics + Death's Hand (his Unholy Might trick)", kind: "normal", cost: "-", div: 0,
          what: "Unholy Might is 30% of all damage added as chaos, which would poison. But it needs the Death's Hand sceptre in your hand, so you'd lose a dagger (and a Shade), plus 92+ Intelligence for the Clerics. Not worth it for dual daggers." },
      ] }] },
    { id: "clear", title: "Map clear", sub: "DarthMicrotransaction's poison Assassin (video, 16 Dec): tier 15s, Arbiter and Kulemak down",
      note: "Viper Strike and Viper's Bite kill bosses but clear slowly. His fix is lots of explosions and splash. Pick the cheap ones first.",
      groups: [{ items: [
        { id: "meginord", icon: "Meginord's Girdle", name: "Meginord's Girdle (belt): the perma-Eclipse engine, if you go Eclipse", kind: "unique", cost: "~1-2 ex", div: 0.01,
          what: "Skills that need Glory (Eclipse) generate 10-12 Glory a second while you've used a life flask in the last 4 seconds. Eclipse needs 100. With Dark Fortune that's about 7 seconds to refill, and an Eclipse lasts about 6, so you're in Eclipse about half the time or more. Also +Strength, cold res, 100% more flask charges gained.",
          warn: "Only for the Eclipse route (do the Pure Eclipse test first). Its Rage line needs 200 Strength, so ignore that.",
          buy: [{ label: "Meginord's Girdle", q: { name: "Meginord's Girdle" } }] },
        { id: "cospri", icon: "Cospri's Will", name: "Cospri's Will (body armour): Wither never runs out", kind: "unique", cost: "~1 chaos", div: 0.01,
          what: "Withered you inflict lasts forever, and curses too (they also hit Hexproof enemies). With Withering Presence the Wither just keeps stacking: 10 stacks = 50% more damage over time taken, poison included. Doesn't give Withering Presence itself, so keep the gem. Evasion/ES and chaos res.",
          buy: [{ label: "Cospri's Will", q: { name: "Cospri's Will" } }] },
        { id: "original-sin", icon: "Original Sin", name: "Original Sin (ring): elemental becomes chaos, enemy chaos res 0", kind: "unique", cost: "~36 chaos", div: 0.25,
          what: "100% of elemental damage turns into chaos, so it poisons. You can then use cheaper fire/cold/lightning daggers. Also sets the chaos resistance of enemies near you to 0.",
          warn: "With this ring, Despair adds nothing (chaos res is already 0), so skip Blasphemy + Despair. It would mean new daggers: only buy it if you switch to elemental daggers." },
        { id: "clear-gems", icon: "", name: "**Clear gems:** Ancestral Call II + Bursting Plague on Viper Strike and Viper's Bite", kind: "normal", md: true, cost: "~1-5 ex", div: 0.03,
          what: "Ancestral Call makes copies that hit nearby packs. Bursting Plague makes poisoned enemies explode when they die (up to 20% of their life as stored poison). He calls Ancestral Call 'mandatory for clear'.",
          warn: "Spud the King (16 Dec) disagrees on Viper Strike: the copies hit at half power, so their poisons are weak and bosses take longer. He uses Heavy Swing instead (35% more physical, 10% slower): his off-hand poison went from 33k to 42k. Try both on the same boss.",
          buy: [{ label: "Ancestral Call II", q: { type: "Ancestral Call II" } }, { label: "Bursting Plague", q: { type: "Bursting Plague" } }] },
        { id: "splash-coin", icon: "", art: RAGE_ART.coin, name: "Prospero's Coin: Strikes deal Splash Damage", kind: "magic", cost: "cheap", div: 0.05,
          what: "Viper Strike is a Strike, so each hit splashes onto enemies around the target. He calls it 'pretty mandatory'.",
          buy: [{ label: "Splash coin", q: coinQ("explicit.stat_3675300253", 1) }] },
        { id: "pustule-chain", icon: "", name: "**Toxic Pustule chain** (the Komaki dagger mod): Magnified Area + Accelerated Growth + Bursting Plague on it", kind: "normal", md: true, cost: "with the Komaki reforge", div: 0,
          what: "Every poison you inflict makes a Toxic Pustule that bursts. With these supports the bursts poison the next pack, which bursts again, so it chains through the map. He'd rather have one dagger with Pustule and the other with Engulf." },
        { id: "whispers", icon: "", name: "**Whispers of the Damned + Echoing Cry** (instead of a spare skill)", kind: "normal", md: true, cost: "~1 ex", div: 0.01,
          what: "Links enemies so about 25% of the chaos damage one takes hits the others. Warcry first, then hit a pack and they all die together. Poison counts as chaos.",
          buy: [{ label: "Whispers of the Damned", q: { type: "Whispers of the Damned" } }] },
        { id: "spud-clear", icon: "", name: "**Spud the King's clear tips (16 Dec video)**", kind: "normal", md: true, cost: "free", div: 0,
          what: "1) Don't chase packs: run past, let them bunch up behind you, then hit. Herald of Plague spreads the poison through a tight pack. 2) Whispers of the Damned is his main clear skill, not a boss skill. Put Echoing Cry on it (it goes off 3 times, bigger each time, so the 6 second cooldown stops mattering) and Magnified Area (links almost the whole screen). Warcry, Shroud in, hit one, move on. Whispers doesn't break Stealth. 3) Volatile Shades on Shroud and Into the Shadows: Shades explode and finish off leftovers. 4) Use Viper's Bite only on rares; normal packs just need Viper Strike. 5) Sprint and use Shroud to move." },
        { id: "spud-options", icon: "", name: "Spud's optional extras", kind: "normal", cost: "-", div: 0,
          what: "Raging Cry on Whispers gives Rage near monsters (Rage route only). Reprieve on Whispers slows monsters around you. The Bloodstalker ascendancy skill marks one enemy; killing it fires a chaining dagger through the pack (clear only, nothing for bosses). A Prospero's Coin that explodes corpses on warcry is fun with Echoing Cry, but he keeps his levels and ailment-magnitude coins." },
      ] }] },
    { id: "bv", title: "Option: Blade Vortex version", sub: "Ky's poison Blade Vortex build, played as an Assassin (plan, 17 Dec)",
      note: "A different main skill instead of Viper Strike. Blade Vortex is a channelled dagger skill: it pulls impales out of everything around you and turns each one into a spinning blade. Blades pulled from a POISONED enemy poison on hit with 500% more magnitude, so once one enemy is poisoned the loop feeds itself. Viper's Bite then turns all those poisons Necrotic so they stack without a limit on bosses (Ky gets about 130). Nothing here needs Pathfinder: it's all gems and daggers, and 114 Assassins on the poe.ninja ladder already run Blade Vortex (17 Dec).",
      groups: [{ items: [
        ...BV_ASSASSIN_PLAN,
        { id: "bv-links", icon: "", art: gemArt("Blade Vortex"), name: "**Blade Vortex links**", kind: "gem", gems: [{ skill: "Blade Vortex", sups: ["Excision", "Durability II", "Deadly Poison II", "Tacati's Ire", "Magnified Area II"] }], md: true, cost: "~5-10 ex", div: 0.05,
          what: "Excision: each blade pulls one more impale, and Blade Vortex's blades deal 100% more damage for each extra impale. Durability II: blades last 3 more hits. Tacati's Ire goes on Blade Vortex here. Hit and Run or Rapid Attacks II can replace Magnified Area II. On the ladder the Assassins use Durability II (68%), Excision (55%), Rapid Attacks II (42%) and Magnified Area II (37%).",
          buy: [{ label: "Excision", q: { type: "Excision" } }, { label: "Durability II", q: { type: "Durability II" } }] },
        { id: "bv-bite", icon: "", art: gemArt("Viper's Bite"), name: "**Viper's Bite on weapon set 2**", kind: "gem", gems: [{ skill: "Viper's Bite", sups: ["Rage III", "Impale", "Rapid Attacks II", "Deadly Poison II"] }], md: true, cost: "cheap", div: 0,
          what: "Hold it on bosses and rares: it turns every poison on them Necrotic, so they keep stacking. It also builds the Rage for Tacati's Ire, so use it to dash around the map as well. Blade Vortex goes on set 1, Viper's Bite on set 2." },
        { id: "bv-auto", icon: "", name: "**Impales without pressing buttons:** Spirit skills with the Impale support", kind: "normal", md: true, cost: "cheap", div: 0,
          what: "Ky's way: Ravenous Swarm + Impale (its insects poison AND impale, which starts the loop on every pack), Blasphemy with Repulsion + Spell Cascade + Impale (physical explosions on everything you hit), and a minion skill that shoots physical projectiles + Impale + Chain II + Multishot II. Repulsion runs on Runic Ward, so he wears a Ward helmet (Grinning Mask) and runs Remnants of Kalguur.",
          rolls: ["The ladder's simpler way: impale with Ethereal Knives or Whirling Blades on the other set (56% and 51% of Assassin Blade Vortex players). You already use Ethereal Knives.", "Jagged Edge (30 Spirit, 59% of them): pulling impales out coats your daggers in shards that add physical damage to melee hits."] },
        { id: "bv-daggers", icon: "Cinquedea", name: "Two Cinquedea daggers: extracts 1 more impale on hit", kind: "rare", n: 2, cost: "cheap base", div: 0.5,
          what: "Level 61 dagger whose built-in mod pulls one more impale per hit. Two of them = 200% more Blade Vortex damage before any other mod. Then look for flat and % physical and attack speed (faster attacks = faster blades), then crit. Ky's best one is 230 physical DPS. Toxic Pustule from the Komaki vial is a nice extra for clear.",
          warn: "Ky says NeverSink's default filter puts Cinquedea in its lowest tier, so many people hide it. Check your strict filters show it before you farm for one.",
          buy: [{ label: "Cinquedea 200+ pDPS", q: { type: "Cinquedea" } }] },
        { id: "bv-gear", icon: "", name: "Ky's other gear tips", kind: "normal", cost: "-", div: 0,
          what: "Rune of Accumulation in the gloves: 3 life and 1 mana gained per enemy hit, which alone fixes his mana because the blades hit so often. Defiance of Destiny amulet: recover 33% of missing life before an enemy's hit. Flat physical rings. Body armour with Spirit on a Sleek Jacket. Whispers of the Damned with Echoing Cry, Magnified Area II and Raging Cry for clear. Shroud with Beguiling Shades and Second Wind." },
      ] }] },
    { id: "chase", title: "Phase 4", sub: "Min-max (1-2 divines each)",
      note: "Once the build works: more speed for the poisons and more Rage.",
      groups: [{ items: [
        { id: "faster-coin", icon: "", art: RAGE_ART.coin, name: "Prospero's Coin: damaging ailments deal damage 12%+ faster", kind: "magic", n: 2, cost: "~1-2 div each", div: 1.5,
          what: "Stacks with Tacati's Ire. The 5-10% ones cost about 1 alchemy: use those until you can afford these.",
          buy: [{ label: "12%+ faster coin", q: coinQ(P2R.faster, 12) }, { label: "Cheap faster coin", q: coinQ(P2R.faster, 5) }] },
        { id: "ferocity", icon: "", art: RAGE_ART.ferocity, name: "Tzamoto's Soul Core of Ferocity in your helmet: +4 Maximum Rage", kind: "currency", cost: "~0.8 div", div: 0.8,
          what: "Helmet only. Four more Rage is 8% faster poison.",
          buy: [{ label: "Tzamoto's Soul Core of Ferocity", ex: "tzamotos-soul-core-of-ferocity" }] },
        { id: "grace", icon: "", name: "**Anoint: Grace of the Ancestors**", kind: "currency", md: true, cost: "delirium oils", div: 0.5,
          what: "10% attack speed and 1% increased evasion per Rage: at 60 Rage that's 60% more evasion. Anoint the amulet." },
      ] }] },
  ],
};

/** PoE 2: Ky's poison Blade Vortex Pathfinder (Mobalytics "acidic-concoction-pathfinder", video p9WM7maHHlo), 17 Dec 2026,
 *  Conquerors of Wraeclast. Gear and gems from his guide's build variants; item text from poe2db; prices poe.ninja 17 Dec
 *  (1 divine = about 214 exalted). Not checked in Path of Building. Twink group 4 (17 Dec evening, his pick from a shortlist):
 *  cheap uniques from Redvile's 1.0 twink guide, Maxroll's bow twink guide and poe-vault's 1.0 poison Pathfinder levelling. */
/** Levelling upgrades for Ky's twink, one row per slot that follows your level (19 Dec 2026, he asked by voice: the rows
 *  for every two levels are clutter, so one line per item that searches for your level from the game's log). First made
 *  18 Dec as a row for each of levels 16-30 ("put this in the app with tick boxes for every couple of levels"); same
 *  searches: wearable by your level, instant buyout, at most 5 exalted (10 from level 24). Plaguefinger makes all hit
 *  damage count for poison, so bows sort by total DPS (a physical-only button for when the gloves come off); rings want
 *  two flat attack damage mods, quivers one, cheapest first, and "most damage" adds the four flat attack damage mods up
 *  (the trade site runs weighted sums only when you're logged in there). Searches tested on trade2 18 Dec. */
const lvlQ = (category: string, lvl: number, ex: number, stats?: unknown[]) => ({
  filters: { type_filters: { filters: { category: { option: category }, rarity: { option: "nonunique" } } },
    req_filters: { filters: { lvl: { max: lvl } } }, trade_filters: { filters: { price: { max: ex, option: "exalted" } } } },
  ...(stats ? { stats } : {}),
});
const flatCount = (min: number) => [{ type: "count", value: { min }, filters: P2FLAT_ATTACKS.map((id) => ({ id })) }];
/** All four flat attack damage mods added up, biggest total first (18 Dec: PoE 2's trade site has no damage pseudo stat).
 *  The trade site only runs weighted sums when you're logged in there. */
const flatSum = [{ type: "weight", value: { min: 1 }, filters: P2FLAT_ATTACKS.map((id) => ({ id, value: { weight: 1 } })) }];
/** The most a levelling piece is worth paying, in exalted. */
const lvlEx = (lvl: number) => (lvl < 24 ? 5 : 10);
const LEVEL_UPS: WishItem[] = [
  { id: "lvl-bow", icon: "Recurve Bow", name: "Bow for your level", kind: "rare", cost: "up to 5 ex", div: 0,
    what: "Most damage first: with Plaguefinger on, every kind of hit damage poisons. Gloves off? \"Physical only\" (then only physical and chaos poison).",
    forLevel: (lvl): Partial<WishItem> => ({ name: `Bow for level ${lvl}`, cost: `up to ${lvlEx(lvl)} ex`, buy: [
      { label: `for your level (${lvl})`, q: lvlQ("weapon.bow", lvl, lvlEx(lvl)), sort: { dps: "desc" } },
      { label: "physical only", q: lvlQ("weapon.bow", lvl, lvlEx(lvl)), sort: { pdps: "desc" } },
    ] }) },
  { id: "lvl-rings", icon: "Ruby Ring", name: "Rings for your level", kind: "rare", cost: "up to 5 ex", div: 0,
    what: "Two or more flat damage to attacks mods, cheapest first. \"Most damage\" adds them up, biggest first (logged in on the trade site).",
    forLevel: (lvl): Partial<WishItem> => ({ name: `Rings for level ${lvl}`, cost: `up to ${lvlEx(lvl)} ex each`, buy: [
      { label: `for your level (${lvl})`, q: lvlQ("accessory.ring", lvl, lvlEx(lvl), flatCount(2)) },
      { label: "most damage", q: lvlQ("accessory.ring", lvl, lvlEx(lvl), flatSum), sort: { "statgroup.0": "desc" } },
    ] }) },
  { id: "lvl-quiver", icon: "Primed Quiver", name: "Quiver for your level", kind: "rare", cost: "up to 5 ex", div: 0,
    what: "One or more flat damage to attacks mods, cheapest first. \"Most damage\" adds them up, biggest first (logged in on the trade site).",
    forLevel: (lvl): Partial<WishItem> => ({ name: `Quiver for level ${lvl}`, cost: `up to ${lvlEx(lvl)} ex`, buy: [
      { label: `for your level (${lvl})`, q: lvlQ("armour.quiver", lvl, lvlEx(lvl), flatCount(1)) },
      { label: "most damage", q: lvlQ("armour.quiver", lvl, lvlEx(lvl), flatSum), sort: { "statgroup.0": "desc" } },
    ] }) },
];
const KY_PF: Guide = {
  id: "ky-bv-pathfinder",
  poe2: true,
  classes: ["Ranger", "Pathfinder"],
  league: "Conquerors of Wraeclast",
  name: "Ky's poison Blade Vortex Pathfinder",
  intro: "Ranger → Pathfinder. Campaign with Viper Strike (or Poisonburst Arrow on a twink), then early in maps swap to Blade Vortex: it " +
    "channels to pull impales out of everything near you and turns them into spinning blades. Blades pulled from a poisoned enemy poison " +
    "with 500% more magnitude, so the loop feeds itself, and Viper's Bite turns all the poisons Necrotic so they stack without a limit on " +
    "bosses. Spirit skills (Ravenous Swarm, Blasphemy with Repulsion, Verisium Manifestations) put the impales on for you. Pathfinder doubles " +
    "how many poisons a target can hold and keeps your life flask running. For the step-by-step levelling (acts, quests, trees), paste the " +
    "guide link into My build → Build guides.",
  source: "Ky (Path of Exile 2 streamer): Mobalytics guide 'Ky's Poison Blade Vortex Pathfinder Level 1 to Endgame' (17 Dec) and his build " +
    "video. Item and skill text from poe2db (1.0). Prices: poe.ninja, Conquerors of Wraeclast, 17 Dec (1 divine = about 214 exalted). " +
    "The twink's extra uniques (group 4, not in Ky's guide) come from Redvile's 1.0 twink guide, Maxroll's bow twink guide and poe-vault's " +
    "1.0 poison Pathfinder levelling guide, priced on poe.ninja on the evening of 17 Dec (1 divine = about 204 exalted). " +
    "Not checked in Path of Building.",
  phases: [
    { id: "twink", title: "Twink levelling checklist", sub: "Tick down the list: buy on your main, then level the Ranger fast",
      note: "Ky's twink plays Poisonburst Arrow with a bow, not daggers: it's only for speed-levelling a second character. Ky's gear has a low or no level requirement, so it goes on at level 1-11 and lasts the whole campaign. Group 4 adds cheap uniques from other levelling guides, some of them for later (level 26-39).",
      groups: [{ name: "1. Order of play", items: [
        { id: "tw-buy", icon: "", name: "**Buy everything below on your main and put it in your stash**", kind: "normal", md: true, cost: "~2 div (without the charm)", div: 0,
          what: "Your Ranger is in the same league, so it can take it all from the stash at level 1. Budget version (Wanderlust, Foxshade, no charm): well under 1 divine." },
        { id: "tw-make", icon: "", name: "**Make the Ranger and gear up at level 1**", kind: "normal", md: true, cost: "free", div: 0,
          what: "Tabula Rasa with its 6 jewels, Seven-League Step or Wanderlust, Plaguefinger, the amulet, bow, quiver and rings. Goldrim goes on at level 10, Wanderlust at 11." },
        { id: "tw-gems", icon: "", name: "**Poisonburst Arrow from the start, then add gems as you level**", kind: "normal", md: true, cost: "uncut gems", div: 0,
          what: "Cut Poisonburst Arrow first. Add Toxic Growth and Vine Arrow when you can, and Plague Bearer plus Herald of Plague when you have Spirit (Act 3). Supports in the order listed under Twink gems." },
        { id: "tw-asc", icon: "", name: "**First trial (Act 2): Overwhelming Toxicity**", kind: "normal", md: true, cost: "trial", div: 0,
          what: "Double the poisons on each enemy. Pathfinder also gives you Acidic Concoction: use it on bosses to turn the poisons Necrotic. Then Relentless Pursuit, Running Assault, Enduring Elixirs." },
        { id: "tw-carry", icon: "", name: "**Optional: pay for an ascendancy carry (about 2 divines)**", kind: "currency", md: true, cost: "~2 div (trade chat)", div: 2,
          what: "For a second character when you have a few spare divines: someone runs you through the fourth ascendancy trial, so you get all 8 points at once instead of doing the trials yourself. About 2 divines is the usual price in trade chat (your figure, 18 Dec): ask in trade chat." },
        { id: "tw-res", icon: "", name: "**Keep fire, cold and lightning resistance up as you go**", kind: "normal", md: true, cost: "vendors", div: 0,
          what: "Goldrim covers most of it. Top up with rings and charms. Check vendors for upgrades to the bow and rings every act." },
        { id: "tw-maps", icon: "", name: "**In maps: switch to the Blade Vortex plan**", kind: "normal", md: true, cost: "", div: 0,
          what: "The twink setup is for the campaign. Swap the Tabula and bow out for daggers and the 'Swap to Blade Vortex' list below." },
      ] }, { name: "2. Speed", items: [
        { id: "seven-league", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL1NldmVuTGVhZ3VlU3RlcCIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/e9b4c7a81a/SevenLeagueStep.png", name: "Seven-League Step (boots): 40% movement speed from level 1", kind: "unique", cost: "~1 div", div: 0.97,
          what: "The biggest speed item for levelling: Ky's twink wears these. 40% faster everywhere from the start.",
          buy: [{ label: "Seven-League Step", q: { name: "Seven-League Step", type: "Featherweight Boots" } }] },
        { id: "wanderlust", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL1dhbmRlcmx1c3QiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/3a2a185e0f/Wanderlust.png", name: "Wanderlust (boots): 20% movement speed, slows don't affect you", kind: "unique", cost: "~3 ex", div: 0.014,
          what: "The budget pick if Seven-League Step is too much: half the speed for about 3 exalted. Level 11.",
          buy: [{ label: "Wanderlust", q: { name: "Wanderlust", type: "Wrapped Sandals" } }] },
        { id: "fall-axe", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQ2hhcm1zL1VuaXF1ZXMvU2lsdmVyVW5pcXVlQ2hhcm0iLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/b1ede8589d/SilverUniqueCharm.png", name: "The Fall of the Axe (charm): Onslaught while it's active", kind: "unique", cost: "~5 div", div: 4.95,
          what: "In Ky's twink setup. Onslaught means faster attacks and movement. It's expensive right now: a luxury, not needed.",
          buy: [{ label: "The Fall of the Axe", q: { name: "The Fall of the Axe", type: "Silver Charm" } }] },
      ] }, { name: "3. Damage and defence", items: [
        { id: "tabula", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL1RhYnVsYVJhc2EiLCJ3IjoyLCJoIjozLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/8b21a046ec/TabulaRasa.png", name: "Tabula Rasa (body armour): 6 jewel sockets at level 1", kind: "unique", cost: "~22 chaos (~150 ex)", div: 0.68,
          what: "Ky: best for damage. Fill it with jewels that have projectile or attack damage, poison or ailment magnitude, or movement speed.",
          rolls: ["Foxshade instead (about 1 exalted): 20% movement speed and double evasion while on full life."],
          buy: [{ label: "Tabula Rasa", q: { name: "Tabula Rasa", type: "Garment" } }, { label: "Foxshade", q: { name: "Foxshade", type: "Quilted Vest" } }] },
        { id: "goldrim", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvR29sZHJpbSIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/0e0b09916b/Goldrim.png", name: "Goldrim (helmet): +25-35% to all elemental resistances", kind: "unique", cost: "~60 ex", div: 0.28,
          what: "Level 10. Covers most of your resistances for the whole campaign, plus 10% rarity.",
          buy: [{ label: "Goldrim", q: { name: "Goldrim", type: "Felt Cap" } }] },
        { id: "plaguefinger", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9QbGFndWVmaW5nZXIiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/f88ef1cca5/Plaguefinger.png", name: "Plaguefinger (gloves): 20-30% chance to poison, all hit damage counts for poison", kind: "unique", cost: "~7 ex", div: 0.033,
          what: "Turns the fire, cold and lightning damage on your bow, quiver and rings into poison damage too, plus 4-6% attack speed. Level 1.",
          buy: [{ label: "Plaguefinger", q: { name: "Plaguefinger", type: "Gauze Wraps" } }] },
        { id: "twink-amulet", icon: "Bloodstone Amulet", name: "Amulet: +2 to Level of all Projectile Skills", kind: "rare", cost: "check trade", div: 0.1,
          what: "Ky's twink uses a Bloodstone Amulet with +2 projectile skills: Poisonburst Arrow and Vine Arrow both get 2 levels.",
          buy: [{ label: "Bloodstone Amulet", q: { type: "Bloodstone Amulet", stats: [{ type: "and", filters: [st("explicit.stat_1202301673", { min: 2 })] }] } }] },
        { id: "twink-weapon", icon: "Shortbow", name: "Bow, quiver and rings with flat added damage and attack speed", kind: "magic", cost: "~1 ex each", div: 0.01,
          what: "Low-level magic items with 'Adds # to # Fire/Cold/Lightning/Physical Damage' and attack speed. With Plaguefinger all of it feeds your poison. Upgrade them every few levels from vendors.",
          rolls: ["Ky's: Shortbow (5% attack speed + three flat damage mods), Primed Quiver, Sapphire and Ruby rings with flat damage and resistances."],
          note: "The Buy searches look for level 11 or lower. Later on, \"Levelling upgrades for your level\" below searches for the level you are.",
          buy: [
            { label: "Bow", q: twinkQ("weapon.bow", [...P2FLAT_WEAPON, "explicit.stat_210067635"], 2) },
            { label: "Quiver", q: twinkQ("armour.quiver", [...P2FLAT_ATTACKS, "explicit.stat_681332047"], 2) },
            { label: "Ring", q: twinkQ("accessory.ring", P2FLAT_ATTACKS, 1, st("pseudo.pseudo_total_elemental_resistance", { min: 15 })) },
          ] },
      ] }, { name: "4. Cheap uniques (not in Ky's guide)", items: [
        { id: "tw-widowhail", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9Cb3dzL1VuaXF1ZXMvV2lkb3doYWlsIiwidyI6MiwiaCI6NCwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/2003f478c3/Widowhail.png", name: "Widowhail (bow): your quiver's bonuses 150-250% stronger", kind: "unique", cost: "~1 ex", div: 0.005,
          what: "Level 1. Its own damage is tiny, but everything on your quiver counts 2.5 to 3.5 times. Skip it if you can buy a good rare bow: worked out on 17 Dec, his level 8 rare shortbow (physical plus all three elements, 10% attack speed) with his rare quiver does about 96 damage a second, against 52-60 for Widowhail with that quiver and 64-78 with Asphyxia's Wrath. A weapon's own flat damage is bigger than a quiver's, so the rare bow stays ahead as you level. Only worth it with an outstanding quiver.",
          rolls: ["200% or more (the Buy search asks for it). Maxroll's bow twink guide uses a 200%+ one."],
          buy: [{ label: "Widowhail 200%+", q: { name: "Widowhail", type: "Crude Bow", stats: [{ type: "and", filters: [st("explicit.stat_1200678966", { min: 200 })] }] } }] },
        { id: "tw-asphyxia", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUXVpdmVycy9VbmlxdWVzL0FzcGh5eGlhc1dyYXRoIiwidyI6MiwiaCI6Mywic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/e2de62ad69/AsphyxiasWrath.png", name: "Asphyxia's Wrath (quiver): cold damage, attack speed and extra cold", kind: "unique", cost: "~7 ex", div: 0.033,
          what: "Level 1. Adds cold damage and 5-10% attack speed, and your attacks gain 5-10% extra cold. With Widowhail each of those counts 2.5 to 3.5 times, and Plaguefinger turns all the cold into poison. Its chill bonus does nothing with Plaguefinger on (Plaguefinger stops you chilling). Good on a rare bow too: about 107 damage a second on his level 8 rare bow (17 Dec).",
          buy: [{ label: "Asphyxia's Wrath", q: { name: "Asphyxia's Wrath", type: "Broadhead Quiver" } }] },
        { id: "tw-blackheart", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9CbGFja2hlYXJ0IiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/d6d4fda0c5/Blackheart.png", name: "Blackheart (rings): chaos and physical damage on every attack", kind: "unique", n: 2, cost: "~4 ex each", div: 0.019,
          what: "Level 1. Adds 4-6 to 8-10 chaos and 1-4 physical damage to attacks (both poison even without Plaguefinger), plus 3-6 life regeneration. Redvile's 1.0 twink guide wears two. No resistances on them: Goldrim and Midnight Braid cover that.",
          rolls: ["Level 26: swap one for Death Rush. Level 36: swap the other for Icefang Orbit (in Endgame below)."],
          buy: [{ label: "Blackheart", q: { name: "Blackheart", type: "Iron Ring" } }] },
        { id: "tw-midnight", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQmVsdHMvVW5pcXVlcy9NaWRuaWdodEJyYWlkIiwidyI6MiwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/191c4a3640/MidnightBraid.png", name: "Midnight Braid (belt): resistances, mana and charm slots", kind: "unique", cost: "~1 ex", div: 0.005,
          what: "Level 1. 10-15% to all elemental resistances, extra mana, and half the damage you take comes back as mana, which stops you running dry early on. Has 1-3 charm slots for The Fall of the Axe or other charms. Redvile's 1.0 twink belt.",
          buy: [{ label: "Midnight Braid", q: { name: "Midnight Braid", type: "Linen Belt" } }] },
        { id: "tw-death-rush", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9EZWF0aFJ1c2giLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/85c32a7b7b/DeathRush.png", name: "Death Rush (ring): Onslaught for 4 seconds on every kill", kind: "unique", cost: "~2 ex", div: 0.009,
          what: "Level 26. Onslaught is 20% faster attacks and skills and 10% faster movement, and while you clear you kill often enough to keep it up almost all the time. The same buff as The Fall of the Axe, for about 2 exalted instead of 5 divines. Also leeches life. Replaces one Blackheart.",
          buy: [{ label: "Death Rush", q: { name: "Death Rush", type: "Emerald Ring" } }] },
        { id: "tw-snakebite", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9TbmFrZWJpdGUiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/363ad81979/Snakebite.png", name: "Snakebite (gloves): one more poison on each enemy", kind: "unique", cost: "~7 ex", div: 0.033,
          what: "Level 33 (42 Dex). Enemies can hold one more of your poisons at once, and Pathfinder's Overwhelming Toxicity doubles that to two more. Also 20-30% chance to poison, chaos resistance and life regeneration. poe-vault's 1.0 poison Pathfinder guide picks it for the second half of the campaign.",
          rolls: ["Keep Plaguefinger while your bow and quiver add elemental damage (it only poisons through Plaguefinger). Swap to Snakebite with Slivertongue at 39: that bow's damage is physical, which poisons anyway."],
          buy: [{ label: "Snakebite", q: { name: "Snakebite", type: "Spined Bracers" } }] },
        { id: "tw-slivertongue", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9Cb3dzL1VuaXF1ZXMvU2xpdmVydG9uZ3VlIiwidyI6MiwiaCI6NCwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/d3e0a63593/Slivertongue.png", name: "Slivertongue (bow): big physical damage, arrows fork and pierce", kind: "unique", cost: "~1 ex", div: 0.005,
          what: "Level 39 (70 Dex). 85-95 to 134-143 physical damage, huge for its level. Arrows split in two, then pierce everything, so one shot covers a pack. Leeches life and mana. poe-vault's 1.0 poison Pathfinder guide uses it from Act 3 into tier 15 maps. Replaces Widowhail.",
          buy: [{ label: "Slivertongue", q: { name: "Slivertongue", type: "Zealot Bow" } }] },
        { id: "tw-murkshaft", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUXVpdmVycy9VbmlxdWVzL011cmtzaGFmdCIsInciOjIsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/5ce208bdcf/Murkshaft.png", name: "Murkshaft (quiver): stronger, longer poisons", kind: "unique", cost: "~3 ex", div: 0.014,
          what: "Level 39. 15-25% stronger poisons, 20-30% chance to poison with attacks, 10-20% longer poisons, physical damage, mana on kill, and toads that burst when you kill. Goes with Slivertongue, in place of Asphyxia's Wrath.",
          buy: [{ label: "Murkshaft", q: { name: "Murkshaft", type: "Toxic Quiver" } }] },
      ] }, { name: "5. Six jewels for Tabula Rasa", items: [
        { id: "tw-jewel-speed", icon: "Emerald", name: "Speed jewel (Emerald): movement speed + two damage mods", kind: "rare", n: 3, cost: "check trade", div: 0.02,
          what: "Emeralds (the green Dexterity jewels) have every mod a poison bow needs. Movement speed on a jewel is only 1-2%, but six of them add up to as much as 12% on top of your boots.",
          rolls: ["Must have: (1-2)% increased Movement Speed", "Plus two of: (8-12)% Magnitude of Poison, (8-12)% Magnitude of Ailments, (8-12)% Projectile Damage, (9-12)% Damage with Bows, (2-4)% Attack Speed"],
          buy: [{ label: "Speed jewel", q: { type: "Emerald", stats: [{ type: "and", filters: [{ id: "explicit.stat_2250533757" }] }, { type: "count", value: { min: 2 }, filters: [{ id: "explicit.stat_2487305362" }, { id: "explicit.stat_1303248024" }, { id: "explicit.stat_1839076647" }, { id: "explicit.stat_4188894176" }, { id: "explicit.stat_681332047" }] }] } }] },
        { id: "tw-jewel-dmg", icon: "Emerald", name: "Damage jewel (Emerald): three poison or bow damage mods", kind: "rare", n: 3, cost: "check trade", div: 0.02,
          what: "Best first: poison magnitude and ailment magnitude (they make every poison bigger), then projectile or bow damage, then attack speed or 'damaging ailments deal damage faster'.",
          rolls: ["Prefixes (damage): Magnitude of Poison, Magnitude of Ailments, Projectile Damage, Damage with Bows, Attack Damage", "Suffixes: Attack Speed, Damaging Ailments deal damage (4-6)% faster, Poison Duration (6-9)%", "Jewel mods have no level requirement, so even the best rolls work at level 1."],
          buy: [{ label: "3 damage mods", q: {"type":"Emerald","stats":[{"type":"count","value":{"min":3},"filters":[{"id":"explicit.stat_2487305362"},{"id":"explicit.stat_1303248024"},{"id":"explicit.stat_1839076647"},{"id":"explicit.stat_4188894176"},{"id":"explicit.stat_2843214518"},{"id":"explicit.stat_681332047"},{"id":"explicit.stat_538241406"},{"id":"explicit.stat_2011656677"}]}]} }, { label: "Poison + ailment", q: { type: "Emerald", stats: [{ type: "and", filters: [{ id: "explicit.stat_2487305362" }, { id: "explicit.stat_1303248024" }] }] } }] },
      ] }, { name: "6. Twink gems", items: [
        { id: "twink-gems", icon: "", art: gemArt("Poisonburst Arrow"), name: "**Twink gems, in order**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "Cut each one as you level, with the supports beside it. Hover a gem to see what it does.", gemsInOrder: true,
          gems: [
            { skill: "Poisonburst Arrow", sups: ["Pierce III", "Deadly Poison II", "Escalating Poison", "Swift Affliction II"] },
            { skill: "Toxic Growth", sups: ["Concentrated Area", "Deadly Poison II", "Escalating Poison", "Swift Affliction II"] },
            { skill: "Acidic Concoction", sups: ["Prolonged Duration III", "Magnified Area II", "Rapid Attacks II"], note: "turns poisons Necrotic" },
            { skill: "Vine Arrow", sups: ["Multishot II", "Swift Affliction II", "Prolonged Duration III"] },
            { skill: "Plague Bearer", sups: [], note: "uses Spirit (Act 3)" },
            { skill: "Herald of Plague", sups: [], note: "uses Spirit (Act 3)" },
          ] },
      ] }] },
    { id: "level-ups", title: "Levelling upgrades for your level", sub: "Wearable by your level, instant buyout, cheap",
      note: "Each search follows your level from the game's log: gear you can wear now, instant buyout, up to 5 exalted (10 from level 24). Tick a row once you've looked: the tick clears two levels later, time to look again. Check your Dexterity and Intelligence before buying.",
      groups: [{ items: LEVEL_UPS }] },
    { id: "campaign", title: "Campaign (league start, no twink gear)", sub: "Viper Strike to maps, Pathfinder points in order",
      note: "On a normal start Ky levels with daggers and Viper Strike. The full act-by-act steps are in his guide: add it in My build → Build guides.",
      groups: [{ items: [
        { id: "mule", icon: "", name: "**The mule trick (3 minutes, free)**", kind: "normal", md: true, cost: "free", div: 0,
          what: "Make a Shadow first. Open your inventory, then loot the first zombie's dagger without equipping it. Esc → Respawn at Checkpoint, loot the second dagger, equip both and walk to town. Cut Viper Strike (or what you don't have) with the quest gem, put everything in your stash, then make your Ranger: it starts with a bow, so this gives you two daggers and the dagger gems." },
        { id: "shroud-warn", icon: "", name: "**Don't Shroud into packs until Act 3**", kind: "normal", md: true, cost: "free", div: 0,
          what: "Without Beguiling Shades, dashing into monsters breaks Stealth straight away. In Act 3 cut Beguiling Shades with your first tier 3 uncut support and put it on Shroud: after that you can dash in freely." },
        { id: "asc", icon: "", name: "**Pathfinder points in order:** Overwhelming Toxicity → Relentless Pursuit → Running Assault → Enduring Elixirs", kind: "normal", md: true, cost: "trials", div: 0,
          what: "Overwhelming Toxicity: twice as many of your poisons on a target at once (50% shorter). Relentless Pursuit: slows don't affect you. Running Assault: 40% less slow-down from skills while moving, and no heavy stun while sprinting. Enduring Elixirs: your life flask keeps running even at full life (with Shavronne's Satchel later, that's the huge recovery)." },
        { id: "campaign-gems", icon: "", art: gemArt("Viper Strike"), name: "**Gems leaving the campaign**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "Each skill with the supports beside it. Hover a gem to see what it does.",
          gems: [
            { skill: "Viper Strike", sups: ["Escalating Poison", "Deadly Poison II", "Magnified Area II", "Chaos Attunement"] },
            { skill: "Acidic Concoction", sups: ["Multishot I", "Rapid Attacks II", "Bursting Plague"] },
            { skill: "Ethereal Knives", sups: ["Ricochet II", "Chain III", "Impale"] },
            { skill: "Shroud", sups: ["Beguiling Shades", "Second Wind I", "Deatheater", "Cooldown Recovery II"] },
            { skill: "Whispers of the Damned", sups: ["Echoing Cry", "Tireless", "Raging Cry", "Magnified Area II"] },
            { skill: "Herald of Plague", sups: [], note: "uses Spirit" },
            { skill: "Jagged Edge", sups: [], note: "uses Spirit" },
          ],
          rolls: ["Boss fights: Shroud, Ethereal Knives twice, Whispers of the Damned, then Viper Strike until full poison, Acidic Concoction to turn them Necrotic, repeat."] },
        { id: "campaign-gear", icon: "", name: "**Campaign gear:** high physical daggers, flat damage on rings and gloves, resistances", kind: "normal", md: true, cost: "vendors", div: 0,
          what: "Weapons matter most, then resistances (75% each; fire, cold, lightning before chaos). Sell items to vendors for gold instead of disenchanting, and check vendors often: they're the best source of gear in the campaign." },
      ] }] },
    { id: "bv-swap", title: "Swap to Blade Vortex", sub: "Early in maps: what you need before you switch",
      note: "Ky's checklist. Save a little currency after the campaign, then swap once you have all of it.",
      groups: [{ items: [
        { id: "bv-gem", icon: "", art: gemArt("Blade Vortex"), name: "**Blade Vortex gem with 4+ sockets and 20% quality**", kind: "gem", md: true, cost: "Greater Jeweller's Orbs", div: 0.3,
          gems: [{ skill: "Blade Vortex", sups: ["Excision", "Durability II", "Deadly Poison II", "Tacati's Ire", "Brutality II"] }],
          what: "Excision pulls one more impale per blade (each extra impale = 100% more blade damage); Durability II gives blades 3 more hits." },
        { id: "cinquedea", icon: "Cinquedea", name: "Two Cinquedea daggers, about 170-180 physical DPS", kind: "rare", n: 2, cost: "cheap", div: 0.1,
          what: "Level 61 base that extracts 1 more impale on hit: two of them = 200% more Blade Vortex damage. Then flat and % physical, attack speed, crit, life per enemy hit.",
          warn: "NeverSink's default filter puts Cinquedea in its lowest tier, so many filters hide it. Make sure yours shows it.",
          buy: [{ label: "Cinquedea 170+ pDPS", q: { type: "Cinquedea", ...daggerQ(170) } }] },
        { id: "life-on-hit", icon: "", name: "**Life gained on hit:** Rune of Accumulation in your gloves", kind: "currency", md: true, cost: "cheap", div: 0.01,
          what: "Gain 3 life and 1 mana per enemy hit with attacks. Blade Vortex hits so often that this alone fixes Ky's mana. Life per enemy hit on the gloves or daggers works too.",
          buy: [{ label: "Rune of Accumulation", ex: "rune-of-accumulation" }] },
        { id: "repulsion", icon: "", art: gemArt("Repulsion"), name: "**Repulsion in Blasphemy, with Impale**", kind: "gem", md: true, cost: "trade only", div: 0.2,
          gems: [{ skill: "Blasphemy", sups: ["Repulsion", "Magnified Area II", "Cooldown Recovery II", "Impale"] }],
          what: "Repulsion can't be cut from an uncut gem: buy it on trade (a lower-level one is much cheaper; one player paid about 20 chaos for level 16). Hitting cursed enemies triggers physical explosions that impale everything for Blade Vortex.",
          buy: [{ label: "Repulsion", q: { type: "Repulsion" } }] },
        { id: "ward", icon: "", name: "**About 600 Runic Ward:** runeforge your gear at the Verisium Anvil", kind: "normal", md: true, cost: "Verisium", div: 0,
          what: "Repulsion and Verisium Manifestations spend Runic Ward. Place the Verisium Anvil from your hideout decorations; if it isn't there, do the Act 4 treasure map island quest first." },
        { id: "swarm", icon: "", art: gemArt("Ravenous Swarm"), name: "**Ravenous Swarm with Impale** (and Verisium Manifestations)", kind: "gem", md: true, cost: "cheap", div: 0,
          what: "Ravenous Swarm's insects poison monsters as you walk in, which starts the Blade Vortex loop with no button.",
          gems: [
            { skill: "Ravenous Swarm", sups: ["Impale", "Escalating Poison", "Rapid Attacks II", "Corrosion"] },
            { skill: "Verisium Manifestations", sups: ["Impale", "Rapid Attacks II", "Chain II", "Multishot II", "Projectile Acceleration"] },
            { skill: "Remnants of Kalguur", sups: ["Abundant Remnants II", "Harmonic Remnants II", "Remnant Potency", "Precision I"] },
          ] },
        { id: "bite", icon: "", art: gemArt("Viper's Bite"), name: "**Viper's Bite on weapon set 2** (and Whispers, Shroud)", kind: "gem", md: true, cost: "cheap", div: 0,
          what: "Spam Viper's Bite on bosses while the blades spin: it turns every poison Necrotic. Also use it to dash between packs: Rage III builds the Rage that Tacati's Ire on Blade Vortex needs.",
          gems: [
            { skill: "Viper's Bite", sups: ["Deadly Poison II", "Rage III", "Rapid Attacks II", "Impale", "Arakaali's Lust"], note: "weapon set 2" },
            { skill: "Whispers of the Damned", sups: ["Echoing Cry", "Mobility", "Raging Cry", "Magnified Area II"] },
            { skill: "Shroud", sups: ["Beguiling Shades", "Second Wind II", "Cooldown Recovery II", "Deatheater"] },
          ],
          rolls: ["Play: walk into a map, Swarm poisons, channel Blade Vortex to start the loop, keep walking. On a boss, spam Viper's Bite; when blades run out and the boss has about 22 impales, channel Blade Vortex again."] },
      ] }] },
    { id: "as-assassin", title: "Playing it as an Assassin", sub: "Your plan (17 Dec): the same build on Assassin, Lethal Venom later",
      note: "Everything else on this list still applies: same skills, same daggers, same Spirit skills. These are the differences.",
      groups: [{ items: BV_ASSASSIN_PLAN }] },
    { id: "endgame", title: "Endgame upgrades", sub: "Ky's 'BV Step 2', in order",
      groups: [{ items: [
        { id: "body", icon: "Sleek Jacket", name: "Ward body armour on a Sleek Jacket: Spirit, life, resistances", kind: "rare", cost: "cheap craft", div: 0.2,
          what: "Sleek Jacket gives the most Runic Ward. Ky's has +180 life, +54 Spirit, 24% increased Runic Ward and resistances. His 'budget body' craft clip shows how.",
          rolls: ["Other ward bases: Grinning Mask (helmet), Secured Wraps (gloves), Daggerfoot Shoes (boots, 30% movement speed)."],
          // Life, Spirit and resistances, a bit under Ky's (two "+# to Spirit" stats on the trade site: either counts).
          buy: [{ label: "Sleek Jacket", q: { type: "Sleek Jacket", stats: [
            { type: "and", filters: [st("explicit.stat_3299347043", { min: 100 }), st("pseudo.pseudo_total_elemental_resistance", { min: 40 })] },
            { type: "count", value: { min: 1 }, filters: [st("explicit.stat_3981240776", { min: 30 }), st("explicit.stat_2704225257", { min: 30 })] }] } }] },
        { id: "defiance", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQW11bGV0cy9VbmlxdWVzL0RlZmlhbmNlT2ZEZXN0aW55IiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/713775c874/DefianceOfDestiny.png", name: "Defiance of Destiny (amulet): recover 20-29% of missing life before a hit", kind: "unique", cost: "~4 div", div: 4,
          what: "The first big buy. When your life is low, every hit refills a big chunk first. With Runic Ward soaking damage, it works on almost every hit.",
          buy: [{ label: "Defiance of Destiny", q: { name: "Defiance of Destiny", type: "Jade Amulet" } }] },
        { id: "satchel", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQmVsdHMvVW5pcXVlcy9TaGF2cm9ubmVzU2F0Y2hlbCIsInciOjIsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/03b20ba6b9/ShavronnesSatchel.png", name: "Shavronne's Satchel (belt): flask life recovery also refills Energy Shield", kind: "unique", cost: "~14 ex", div: 0.066,
          what: "With Enduring Elixirs your life flask never stops, so this doubles its recovery while you have some Energy Shield (Ky wants 300-400).",
          buy: [{ label: "Shavronne's Satchel", q: { name: "Shavronne's Satchel", type: "Fine Belt" } }] },
        { id: "flask", icon: "Ultimate Life Flask", name: "Ultimate Life Flask: increased amount recovered, charges per second", kind: "magic", cost: "~1 ex", div: 0.01,
          what: "The flask Enduring Elixirs keeps running.",
          buy: [{ label: "Ultimate Life Flask", q: { type: "Ultimate Life Flask", filters: { type_filters: { filters: { rarity: { option: "magic" } } } },
            stats: [{ type: "and", filters: [st("explicit.stat_700317374"), st("explicit.stat_1873752457")] }] } }] },
        { id: "icefang", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9JY2VmYW5nT3JiaXQiLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/9669553284/IcefangOrbit.png", name: "Icefang Orbit (ring): 25-34% poison magnitude, flat physical", kind: "unique", cost: "~1 ex", div: 0.005,
          what: "On Ky's campaign-end character. Cheap poison damage; the other ring is life, resistances and flat physical. On the twink, wear it from level 36 in place of the last Blackheart.",
          buy: [{ label: "Icefang Orbit", q: { name: "Icefang Orbit", type: "Iron Ring" } }] },
        { id: "bv-dagger", icon: "Bloodvial of Komaki", name: "Mid dagger craft with a Bloodvial of Komaki", kind: "currency", cost: "~5 div", div: 5,
          what: "Same idea as CaptainLance9's mid craft (in your Rage Assassin list). The vial's 1 in 4 roll you want is Toxic Pustule (nice for clear, not needed).",
          warn: "Ky: if it lands Engulf in Darkness, SELL the dagger (Assassins pay well for it) and craft again. He says it makes you lose your Rage and wrecks your damage.",
          buy: [{"label":"Bloodvial of Komaki","ex":"bloodvial-of-komaki"}] },
        { id: "heart", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL1VuaXF1ZXMvQXBvc3RhdGVzSGVhcnQiLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/cc73484d32/ApostatesHeart.png", name: "Heart of the Well (jewel): pick the right random mods", kind: "unique", cost: "~2 div", div: 2.08,
          what: "Each one rolls different mods. Ky's order: % of damage as extra Chaos > skill effect duration > ailment or poison duration > ailment or poison magnitude > life per poisoned enemy killed.",
          buy: [{ label: "extra chaos 7%+", q: heartQ("stat_3398787959", 7) }, { label: "skill effect duration", q: heartQ("stat_3377888098", 3) }, { label: "poison duration", q: heartQ("stat_2011656677", 1) },
            { label: "ailment magnitude", q: heartQ("stat_1303248024", 1) }, { label: "life per poisoned kill", q: heartQ("stat_1781372024", 1) }] },
      ] }] },
  ],
};

/** PoE 2: Acolyte of Chayula decay (18 Dec 2026, he asked for a wishlist, levelling guide and twink gear on a small budget,
 *  "cruise through maps, a combo on bosses is fine"). The tech is KKYU TUBE's (Korean; Jungroan credits him as the
 *  inventor, per kami-labs). KKYU's 17 Dec video FUpBnWlpNp0 (the one GROBBS sent; read from its Korean transcript in the
 *  browser pane) is the cheap ignite version: Benevolence, Solerai's Radiance + Grip of Kulemak (Blind) for faster
 *  ignites. Jungroan's Mobalytics "[1.0] Acolyte of Decay ENDGAME BUILD GUIDE" (17 Dec) is the expensive one (Belmund's
 *  Bane). Levelling from conquestcapped's 1.0 decay + campaign pages and sargetwo's 1.0 Monk levelling. Prices and item
 *  text: poe.ninja, Conquerors of Wraeclast, 18 Dec (1 divine = about 249 exalted). Trade stat ids from api/trade2/data/stats
 *  18 Dec. Not checked in Path of Building. */
const DIV_EX = 249;
const exd = (ex: number) => Math.round((ex / DIV_EX) * 1000) / 1000;
export const CHAYULA_ART = {
  winters: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9EYWdnZXJzL1VuaXF1ZXMvTmV2ZXJtZWx0IiwidyI6MSwiaCI6Mywic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/a5a4d70a8e/Nevermelt.png",
  belmund: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9EYWdnZXJzL1VuaXF1ZXMvQmVsbXVuZHNCYW5lIiwidyI6MSwiaCI6Mywic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/80d83e8296/BelmundsBane.png",
  benevolence: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9PbmVIYW5kU3dvcmRzL1VuaXF1ZXMvQ2hheXVsYXNTd29yZCIsInciOjIsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/ecf946f6a0/ChayulasSword.png",
  solerai: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQmVsdHMvVW5pcXVlcy9Tb2xlcmFpc1JhZGlhbmNlIiwidyI6MiwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/548d34f365/SoleraisRadiance.png",
  kulemak: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9Ub2tlbk9mUGFzc2FnZTA1IiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/ccd3997a06/TokenOfPassage05.png",
  coward: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQmVsdHMvVW5pcXVlcy9Db3dhcmRzTGVnYWN5IiwidyI6MiwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/8fbdb591b3/CowardsLegacy.png",
  nascent: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQ2hhcm1zL1VuaXF1ZXMvVGhhd2luZ1VuaXF1ZUNoYXJtIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/310b095659/ThawingUniqueCharm.png",
  seven: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL1NldmVuTGVhZ3VlU3RlcCIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/e9b4c7a81a/SevenLeagueStep.png",
  wanderlust: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL1dhbmRlcmx1c3QiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/3a2a185e0f/Wanderlust.png",
  nightwalker: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL1NoYWRvd3N0ZXAiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/4adfcbd807/Shadowstep.png",
  beetlebite: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL0NoYWluc09mRGVzaHJldCIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/e698c477b2/ChainsOfDeshret.png",
  goldrim: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvR29sZHJpbSIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/0e0b09916b/Goldrim.png",
  crown: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvQ3Jvd25PZlRoZVZpY3RvciIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/8397c94ec0/CrownOfTheVictor.png",
  lochtonial: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9Mb2NodG9uaWFsQ2FyZXNzIiwidyI6MiwiaCI6Miwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/3136a23eaa/LochtonialCaress.png",
  foxshade: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL0ZveGZvcm0iLCJ3IjoyLCJoIjozLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/f0823ddf72/Foxform.png",
  wanderer: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL1RoZVdhbmRlcmVyIiwidyI6MiwiaCI6Mywic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/eb6998ee41/TheWanderer.png",
  blackheart: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9CbGFja2hlYXJ0IiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/d6d4fda0c5/Blackheart.png",
  glowswarm: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9HbG93c3dhcm0iLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/a6ab61abaf/Glowswarm.png",
  midnight: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQmVsdHMvVW5pcXVlcy9NaWRuaWdodEJyYWlkIiwidyI6MiwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/191c4a3640/MidnightBraid.png",
  sigil: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQW11bGV0cy9VbmlxdWVzL1N1cmVmb290ZWRTaWdpbCIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/78449612a8/SurefootedSigil.png",
  pale: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL1VuaXF1ZXMvQ29ucXVlcm9yc0RlbWFuZCIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/3588dd97d7/ConquerorsDemand.png",
  rite: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQ2hhcm1zL1VuaXF1ZXMvR29sZGVuVW5pcXVlQ2hhcm0iLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/f76038bf1c/GoldenUniqueCharm.png",
};
const CH_BLIND = "explicit.stat_3963171183", CH_IGNITE = "explicit.stat_3791899485", CH_SPIRIT_EFF = "explicit.stat_53386210";

const CHAYULA_DECAY: Guide = {
  id: "chayula-decay",
  poe2: true,
  league: "Conquerors of Wraeclast",
  name: "Acolyte of Chayula decay (KKYU / Jungroan)",
  intro: "Monk → Acolyte of Chayula. Herald of Chayula makes every attack hit put Decay on enemies. Kill one and its Decay " +
    "explodes on the pack, so in maps you just keep moving. On a boss you stack Decay with Whirling Blades, then press " +
    "Dreamer's Wrath to set it all off. Winter's Bite and Belmund's Bane hit 5 times per hit (impale), so one swing stacks " +
    "loads of Decay. Benevolence (weapon set 2) turns your chaos damage into ignites as well. KKYU TUBE came up with the tech; " +
    "his version is the cheap one, Jungroan's is the min-max one. Work down the phases: twink, campaign, KKYU's budget " +
    "setup for maps, then Jungroan's upgrades.",
  source: "KKYU TUBE (Korean creator; Jungroan credits him as the inventor): video 17 Dec 'Herald of chayula Decay Build' " +
    "(youtu.be/FUpBnWlpNp0), read from its Korean transcript. Jungroan: Mobalytics '[1.0] Acolyte of Decay ENDGAME BUILD GUIDE' " +
    "(updated 17 Dec). Levelling: conquestcapped's 1.0 decay build and campaign guides, sargetwo's 1.0 Monk levelling. Prices and " +
    "item text: poe.ninja, Conquerors of Wraeclast, 18 Dec (1 divine = about 249 exalted). Not checked in Path of Building.",
  phases: [
    { id: "twink", title: "Twink levelling checklist", sub: "Cheap gear that makes the campaign fast. Buy on your main, take it from the stash at level 1",
      note: "Budget pick for each slot first. All of it together is about 1.5 divines with Seven-League Step, or well under 1 divine with Wanderlust. The two Winter's Bites are the big buy, and they're not wasted: they're the build's own mapping daggers later.",
      groups: [{ name: "1. Order of play", items: [
        { id: "ch-tw-buy", icon: "", name: "**Buy the gear below on your main and put it in your stash**", kind: "normal", md: true, cost: "~1-1.5 div", div: 0,
          what: "Same league, so your new Monk takes it all from the stash at level 1. The level 38 items (group 3) are for the second half of the campaign: keep them in the stash until then." },
        { id: "ch-tw-mule", icon: "", name: "**Start with two daggers**", kind: "normal", md: true, cost: "free", div: 0,
          what: "The Monk starts with a quarterstaff. Equip your two Winter's Bites at level 1 (dual-wield). No Winter's Bites yet? Make a Shadow first, take the first zombie's dagger, put it in your stash, then make your Monk." },
        { id: "ch-tw-trial", icon: "", name: "**First trial (Act 2): Herald of the Dreamer**", kind: "normal", md: true, cost: "trial", div: 0,
          what: "This unlocks Herald of Chayula and Dreamer's Wrath, and the Decay starts from here. Jungroan's guide says you can league start the build once you have it. Unlock the trial by killing Balbala (Traitor's Passage). With a carry (below), take Herald of the Dreamer, Waking Dream and Lucid Dreaming first; Archon of Chayula still needs the Breach quest line." },
        { id: "ch-tw-carry", icon: "", name: "**Optional: pay for an ascendancy carry (about 2 divines)**", kind: "currency", md: true, cost: "~2 div (trade chat)", div: 2,
          what: "For a second character when you have a few spare divines: someone runs you through the fourth ascendancy trial, so you get all 8 points at once instead of doing the trials yourself. About 2 divines is the usual price in trade chat (your figure, 18 Dec): ask in trade chat." },
        { id: "ch-tw-res", icon: "", name: "**Keep fire, cold and lightning resistance up**", kind: "normal", md: true, cost: "vendors", div: 0,
          what: "Goldrim covers most of it. Check vendors every town visit for better daggers and rings with flat damage." },
      ] }, { name: "2. Level 1 gear", items: [
        { id: "ch-winters", icon: "", art: CHAYULA_ART.winters, name: "Winter's Bite (dagger): impales frozen enemies 5 times", kind: "unique", n: 2, cost: `~${Math.round(0.51 * DIV_EX)} ex each`, div: 0.51,
          what: "Level 1 (no level needed). Adds 8-10 to 15-18 cold damage; Opening Blows freeze, and frozen enemies get impaled 5 times per hit, which is what stacks the Decay so fast. KKYU's and conquestcapped's cheap mapping dagger, so you keep it into maps.",
          warn: "Weak against bosses that can't be frozen, and in parties. That's what Belmund's Bane fixes later.",
          buy: [{ label: "Winter's Bite", q: uq("Winter's Bite", "Glass Shank") }] },
        { id: "ch-seven", icon: "", art: CHAYULA_ART.seven, name: "Seven-League Step (boots): 40% movement speed from level 1", kind: "unique", cost: `~${Math.round(0.68 * DIV_EX)} ex`, div: 0.68,
          what: "The biggest speed boost for levelling. Luxury: Wanderlust or Nightwalker below cost almost nothing.",
          buy: [{ label: "Seven-League Step", q: uq("Seven-League Step", "Featherweight Boots") }] },
        { id: "ch-nightwalker", icon: "", art: CHAYULA_ART.nightwalker, name: "Nightwalker (boots): 10% movement speed, 20% in Stealth", kind: "unique", cost: "~1 ex", div: exd(1),
          what: "Level 5. Budget boots until Wanderlust at 11. Also gives you Shadowstep.",
          buy: [{ label: "Nightwalker", q: uq("Nightwalker", "Frayed Shoes") }] },
        { id: "ch-wanderlust", icon: "", art: CHAYULA_ART.wanderlust, name: "Wanderlust (boots): 20% movement speed, can't be slowed", kind: "unique", cost: "~3.5 ex", div: exd(3.5),
          what: "Level 11. The budget speed boots for most of the campaign.",
          buy: [{ label: "Wanderlust", q: uq("Wanderlust", "Wrapped Sandals") }] },
        { id: "ch-goldrim", icon: "", art: CHAYULA_ART.goldrim, name: "Goldrim (helmet): +25-35% to all elemental resistances", kind: "unique", cost: "~34 ex", div: 0.137,
          what: "Level 10. Covers most of your resistances for the whole campaign.",
          buy: [{ label: "Goldrim", q: uq("Goldrim", "Felt Cap") }] },
        { id: "ch-tabula", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL1RhYnVsYVJhc2EiLCJ3IjoyLCJoIjozLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/8b21a046ec/TabulaRasa.png", name: "Tabula Rasa (body armour): 6 jewel sockets at level 1", kind: "unique", cost: "~0.7 div (17 Dec)", div: 0.68,
          what: "Not from a decay guide: Ky's twink uses it, and it works the same here. If you already bought one for the Pathfinder, use it. Fill it with Emeralds (Dexterity jewels) with movement speed, attack speed and attack or melee damage. Attack speed is extra good on this build: more Whirling Blades dashes a second means more ground covered and more Decay.",
          rolls: ["Speed jewel: (1-2)% movement speed + attack speed", "Jewel mods have no level requirement, so the best rolls work at level 1."],
          find: "Tabula Rasa",
          buy: [{ label: "Tabula Rasa", q: uq("Tabula Rasa", "Garment") },
            { label: "Speed jewel", q: { type: "Emerald", stats: [{ type: "and", filters: [{ id: "explicit.stat_2250533757" }, { id: "explicit.stat_681332047" }] }] } }] },
        { id: "ch-foxshade", icon: "", art: CHAYULA_ART.foxshade, name: "Foxshade (body armour): movement speed and evasion", kind: "unique", cost: "~1 ex", div: exd(1),
          what: "Cheap body armour for the early acts.",
          rolls: ["The Wanderer (about 1.8 divines) gives 20% more experience early on. A luxury, not needed."],
          buy: [{ label: "Foxshade", q: uq("Foxshade", "Quilted Vest") }, { label: "The Wanderer", q: uq("The Wanderer", "Leather Vest") }] },
        { id: "ch-blackheart", icon: "", art: CHAYULA_ART.blackheart, name: "Blackheart (ring): chaos and physical damage on attacks", kind: "unique", cost: "~3 ex", div: exd(3),
          what: "Level 1. Flat damage on every attack hit early on.",
          buy: [{ label: "Blackheart", q: uq("Blackheart", "Iron Ring") }] },
        { id: "ch-glowswarm", icon: "", art: CHAYULA_ART.glowswarm, name: "Glowswarm (ring): fixes mana", kind: "unique", cost: "~1 ex", div: exd(1),
          what: "Level 1. Extra mana, and your mana flask refills itself (0.3-0.5 charges a second). Stops you running dry spamming Whirling Blades.",
          buy: [{ label: "Glowswarm", q: uq("Glowswarm", "Lazuli Ring") }] },
        { id: "ch-midnight", icon: "", art: CHAYULA_ART.midnight, name: "Midnight Braid (belt): mana and charm slots", kind: "unique", cost: "~1 ex", div: exd(1),
          what: "Level 1. Keeps your mana up early.",
          buy: [{ label: "Midnight Braid", q: uq("Midnight Braid", "Linen Belt") }] },
        { id: "ch-sigil", icon: "", art: CHAYULA_ART.sigil, name: "Surefooted Sigil (amulet): life, Dexterity, longer dodge roll", kind: "unique", cost: "~2 ex", div: exd(2),
          what: "Level 8. +40-60 life, Dexterity for daggers, and evasion after a dodge roll.",
          buy: [{ label: "Surefooted Sigil", q: uq("Surefooted Sigil", "Jade Amulet") }] },
      ] }, { name: "3. Level 38 upgrades (second half of the campaign)", items: [
        { id: "ch-crown", icon: "", art: CHAYULA_ART.crown, name: "Crown of the Victor (helmet): +1 to all skills", kind: "unique", cost: "~10 ex", div: exd(10),
          what: "Level 38. +1 level to every skill, plus life and mana per kill. Swap Goldrim out once you can cap resistances without it.",
          buy: [{ label: "Crown of the Victor", q: uq("Crown of the Victor", "Iron Crown") }] },
        { id: "ch-beetlebite", icon: "", art: CHAYULA_ART.beetlebite, name: "Beetlebite (boots): 20-25% movement speed", kind: "unique", cost: "~1 ex", div: exd(1),
          what: "Level 38. Faster than Wanderlust, plus flat physical damage on attacks.",
          buy: [{ label: "Beetlebite", q: uq("Beetlebite", "Threaded Shoes") }] },
        { id: "ch-lochtonial", icon: "", art: CHAYULA_ART.lochtonial, name: "Lochtonial Caress (gloves): 10-15% faster skills, +40-60 life", kind: "unique", cost: "~1 ex", div: exd(1),
          what: "Level 38. Everything you do is faster, Whirling Blades included.",
          buy: [{ label: "Lochtonial Caress", q: uq("Lochtonial Caress", "Tempered Mitts") }] },
        { id: "ch-tw-daggers", icon: "Dagger", name: "Rare daggers when they beat Winter's Bite", kind: "rare", n: 2, cost: "a few ex", div: 0.02,
          what: "Flat physical or elemental damage on the dagger itself. +1 to Level of all Attack Skills is a big step if you find it cheap.",
          note: "The Buy search looks for level 11 or lower: raise the level on the trade site as you go.",
          buy: [{ label: "Twink dagger", q: twinkQ("weapon.dagger", P2FLAT_WEAPON, 2) }] },
      ] }] },
    { id: "campaign", title: "Campaign plan", sub: "Daggers all the way, Acolyte points in order",
      note: "No 1.0 guide covers levelling this exact build start to finish. This joins conquestcapped's 1.0 decay guide with the 1.0 campaign guides. 1.0 has six acts and no interludes.",
      groups: [{ items: [
        { id: "ch-c-skills", icon: "", name: "**Acts 1-3: dual daggers, Ethereal Knives for packs, Viper Strike on bosses, Shroud**", kind: "normal", md: true, cost: "uncut gems", div: 0,
          what: "conquestcapped's route. Once Herald of the Dreamer is in (Act 2), Herald of Chayula is on and your hits stack Decay." },
        { id: "ch-c-wb", icon: "", name: "**Swap to Whirling Blades as soon as you can cut it**", kind: "normal", md: true, cost: "uncut gem", div: 0,
          what: "Guides disagree on when: conquestcapped and a Mobalytics comment say around Act 4, a Shadow guide says near the end of Act 2. Early supports: Ricochet II and Chain III (the bounces = more hits = more Decay).",
          warn: "Not confirmed: check the gem's level when you open your uncut gems." },
        { id: "ch-c-asc", icon: "", name: "**Acolyte points:** Herald of the Dreamer → Waking Dream → Lucid Dreaming", kind: "normal", md: true, cost: "trials", div: 0,
          what: "Herald of the Dreamer first (Act 2 trial). Second trial (Act 3, kill Xyclucian in the Chimeral Wetlands): Waking Dream (gives Into the Breach). Archon of Chayula only unlocks after the Breach quest line, so not in the campaign. KKYU: you don't need it." },
        { id: "ch-c-spirit", icon: "", name: "**Don't skip the Spirit quests:** Act 1 King in the Mists, Act 3 Bog Witch, Act 5 side areas", kind: "normal", md: true, cost: "free", div: 0,
          what: "Herald of Chayula runs on Spirit. +30, +30, then +40 (100 total)." },
        { id: "ch-c-points", icon: "", name: "**Free passive points and buffs on the way**", kind: "normal", md: true, cost: "free", div: 0,
          what: "Act 1: Crowbell, Una's Lute, +20 life in Ogham Manor. Act 2: Kabala, Final Letter, +1 charm slot (Valley of the Titans). Act 3: Silverfist, Blood Sacrifice. Acts 5 and 6: 4 points each. Quest reward picks: Kaom's Lesson (armour, evasion and energy shield)." },
        { id: "ch-c-tree", icon: "", name: "**Passive tree:** the Decay and dagger area first, then Step Like Mist, Mindful Awareness, Flow Like Water, Flow State, Killer Instinct", kind: "normal", md: true, cost: "", div: 0,
          what: "Weapon set I points: Apostle of Decay, Tenfold Attacks, Deep Trance. KKYU: set I goes to Decay and daggers, set II to area and chaos damage. Chaos Inoculation only once your energy shield is solid (optional)." },
        { id: "ch-c-tips", icon: "", name: "**Speed tips**", kind: "normal", md: true, cost: "free", div: 0,
          what: "Carry a Thawing Charm for Count Geonor (Act 1). Keep gold for respecs, don't gamble it. Movement speed: about 15% by level 15, 20% soon after, 25% by 50." },
      ] }] },
    { id: "kkyu", title: "KKYU's budget setup for maps", sub: "The cheap version from the video you sent (17 Dec): about 5 divines all in", base: true,
      note: "KKYU: his build's total damage is already huge, so he made the ignites hit faster instead. Solerai's Radiance makes ignites on Blinded enemies deal damage 80-99% faster, and Grip of Kulemak Blinds them. On bosses he says a few Whirling Blades and they're dead.",
      groups: [{ name: "Gear", items: [
        { id: "ch-k-winters", icon: "", art: CHAYULA_ART.winters, name: "Two Winter's Bites (from the twink list)", kind: "unique", n: 2, cost: `~${Math.round(0.51 * DIV_EX)} ex each`, div: 0.51,
          what: "Weapon set I. The multi-impale that stacks Decay. Already bought if you did the twink list.",
          find: "Winter's Bite", buy: [{ label: "Winter's Bite", q: uq("Winter's Bite", "Glass Shank") }] },
        { id: "ch-benevolence", icon: "", art: CHAYULA_ART.benevolence, name: "Benevolence (sword): your chaos damage ignites", kind: "unique", cost: "~3.7 div", div: 3.67,
          what: "Level 54, weapon set II. Chaos Incarnate: ignites are based on your chaos damage instead of fire, and 200-298% stronger ignites. Also adds big chaos damage and Tear Through Reality. conquestcapped: roughly doubles boss damage. The biggest single buy here.",
          find: "Benevolence", buy: [{ label: "Benevolence", q: uq("Benevolence", "Commander Sword") }] },
        { id: "ch-solerai", icon: "", art: CHAYULA_ART.solerai, name: "Solerai's Radiance (belt): ignites on Blinded enemies 80-99% faster", kind: "unique", cost: "~22 ex", div: 0.087,
          what: "Level 45. KKYU's key item in this video. Blinded enemies also can't hit you with bleed, ignite or poison. Has 1-2 charm slots and fire resistance.",
          find: "Solerai's Radiance", buy: [{ label: "Solerai's Radiance", q: uq("Solerai's Radiance", "Plate Belt") }] },
        { id: "ch-kulemak", icon: "", art: CHAYULA_ART.kulemak, name: "Grip of Kulemak (ring) with 'Targets affected by Abyssal Wasting you inflict are Blinded'", kind: "unique", cost: "check trade", div: 0.05,
          what: "Every copy rolls different mods; the Blind one is a must (it's how the belt's ignite boost works). KKYU's other picks if you can get them: Onslaught on kill, increased Ignite Magnitude, Spirit Reservation Efficiency, Debilitate (Enfeeble), Withered, max mana, attack area of effect.",
          rolls: ["Must have: Targets affected by Abyssal Wasting you inflict are Blinded", "Nice: increased Ignite Magnitude, 8% Spirit Reservation Efficiency, Onslaught on kill, Attack area"],
          buy: [{ label: "Blind", q: uq("Grip of Kulemak", "Abyssal Signet", st(CH_BLIND)) },
            { label: "Blind + ignite", q: uq("Grip of Kulemak", "Abyssal Signet", st(CH_BLIND), st(CH_IGNITE)) },
            { label: "Blind + spirit", q: uq("Grip of Kulemak", "Abyssal Signet", st(CH_BLIND), st(CH_SPIRIT_EFF)) }] },
        { id: "ch-nascent", icon: "", art: CHAYULA_ART.nascent, name: "Nascent Hope (charm): energy shield recharge starts when you're frozen", kind: "unique", cost: "~54 ex", div: 0.218,
          what: "Level 12. On conquestcapped's league-start list. Energy shield is this build's main defence.",
          buy: [{ label: "Nascent Hope", q: uq("Nascent Hope", "Thawing Charm") }] },
        { id: "ch-k-rares", icon: "Iron Ring", name: "Rings, amulet and helmet with resistances; boots with 25%+ movement speed", kind: "rare", cost: "a few ex each", div: 0.03,
          what: "KKYU's belt and ring swap cost him resistances, so he took more on his helmet. Aim for 75% fire, cold and lightning. conquestcapped: rings with 60%+ total resistance, amulet 40%+.",
          buy: [{ label: "Ring 60% res", q: { filters: { type_filters: { filters: { category: { option: "accessory.ring" }, rarity: { option: "nonunique" } } } }, stats: [{ type: "and", filters: [st("pseudo.pseudo_total_elemental_resistance", { min: 60 })] }] } },
            { label: "Amulet 40% res", q: { filters: { type_filters: { filters: { category: { option: "accessory.amulet" }, rarity: { option: "nonunique" } } } }, stats: [{ type: "and", filters: [st("pseudo.pseudo_total_elemental_resistance", { min: 40 })] }] } },
            { label: "Boots 25% speed", q: { filters: { type_filters: { filters: { category: { option: "armour.boots" }, rarity: { option: "nonunique" } } } }, stats: [{ type: "and", filters: [st("explicit.stat_2250533757", { min: 25 })] }] } }] },
      ] }, { name: "Speed, slows and recovery (what Pathfinder gives you for free)", items: [
        { id: "ch-s-note", icon: "", name: "**How this build covers Pathfinder's strengths**", kind: "normal", md: true, cost: "", div: 0,
          what: "Whirling Blades is a dash: you travel while you attack, so attack speed is movement speed here and the slow-down while attacking mostly doesn't apply. Chilled ground: Sandsworn Sandals make you immune to chill (Jungroan's boots). Every slow: Wanderlust, the same 'unaffected by Slows' as Pathfinder. Stuns: the Unwavering Stance keystone (Jungroan takes it). Recovery is energy shield, not a life flask." },
        { id: "ch-s-wanderlust", icon: "", art: CHAYULA_ART.wanderlust, name: "Wanderlust (boots): 'Your speed is unaffected by Slows'", kind: "unique", cost: "~3.5 ex", div: exd(3.5),
          what: "Level 11. Chilled ground, Temporal Chains, slowing ground effects: none of them slow you. The trade-off is 20% movement speed against 25-30% on good rare boots. A Mobalytics 0.3 guide says it made chilled ground a non-issue in maps.",
          find: "Wanderlust", buy: [{ label: "Wanderlust", q: uq("Wanderlust", "Wrapped Sandals") }] },
        { id: "ch-s-sandsworn", icon: "Sandsworn Sandals", name: "Rare Sandsworn Sandals: Immune to Chill, 30% movement speed", kind: "rare", cost: "check trade", div: 0.2,
          what: "What Jungroan wears (35% movement speed, Immune to Chill, energy shield and resistances): the base itself makes you immune to chill, so chilled ground does nothing. Pick these or Wanderlust: faster boots that ignore chill, or slower boots that ignore every slow.",
          buy: [{ label: "Sandsworn 30%+ speed", q: { type: "Sandsworn Sandals", filters: { type_filters: { filters: { rarity: { option: "nonunique" } } } }, stats: [{ type: "and", filters: [st("explicit.stat_2250533757", { min: 30 })] }] } }] },
        { id: "ch-s-deathrush", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9EZWF0aFJ1c2giLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/85c32a7b7b/DeathRush.png", name: "Death Rush (ring): Onslaught for 4 seconds on every kill", kind: "unique", cost: "~2 ex", div: exd(2),
          what: "Onslaught is faster attacks and faster movement, and in maps you kill often enough to keep it up almost all the time. It competes with Grip of Kulemak for a ring slot. Grip of Kulemak can also roll 11-19% reduced slowing potency of debuffs on you.",
          buy: [{ label: "Death Rush", q: uq("Death Rush", "Emerald Ring") }] },
        { id: "ch-s-sanguis", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9Fc3NlbnRpYVNhbmd1aXMiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/b52adc9de8/EssentiaSanguis.png", name: "Essentia Sanguis (gloves): life leech becomes energy shield leech", kind: "unique", cost: "~34 ex", div: 0.137,
          what: "Level 52. The recovery half of the common Chaos Inoculation setup (conquestcapped). With Sap of Nightmares your chaos damage leeches too, so every hit refills energy shield. A cheap recovery option from conquestcapped's setup. Jungroan himself uses rare gloves (attack speed, Glory) and relies on his huge energy shield instead.",
          rolls: ["Sap of Nightmares (Acolyte of Chayula point): leech also works from chaos damage, not only physical.", "Lucid Dreaming: pick red (life) or blue (mana) Chayula flames for leech."],
          buy: [{ label: "Essentia Sanguis", q: uq("Essentia Sanguis", "Furtive Wraps") }] },
      ] }, { name: "Gems (KKYU 17 Dec + Jungroan)", items: [
        { id: "ch-k-gems", icon: "", name: "**Gems**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "Hover a gem to see what it does. Supports are from Jungroan's guide; KKYU's changes are in the notes.",
          gems: [
            { skill: "Whirling Blades", sups: ["Living Lightning II", "Ricochet II", "Dominus' Grasp", "Chain III", "Rapid Attacks II"], note: "KKYU swapped a chain/fork support for an attack damage one" },
            { skill: "Herald of Chayula", sups: ["Vorana's Siege", "Deliberation", "Wildfire", "Eternal Flame II", "Ignite III"], note: "KKYU added Eternal Flame (longer ignites)" },
            { skill: "Dreamer's Wrath", sups: [], note: "weapon set II: the boss button" },
            { skill: "Eclipse", sups: ["Glorious Carnage", "Mobility", "Rapid Casting II"], note: "bosses only (KKYU replaced Blade Vortex with it)" },
            { skill: "Shroud", sups: ["Conceal", "Cooldown Recovery II", "Reprieve", "Rapid Attacks II"] },
            { skill: "Blasphemy", sups: ["Temporal Chains"] },
            { skill: "Into the Breach", sups: [], note: "from Waking Dream" },
          ],
          rolls: ["Mapping: spam Whirling Blades and keep moving; kills set off the Decay. Tough rares: stack, then Dreamer's Wrath.",
            "Boss (KKYU): Eclipse, a few Whirling Blades, Dreamer's Wrath. Eclipse makes every Whirling Blades fire a projectile per Darkness spent.",
            "Herald of Chayula doesn't swap weapon sets by itself: cast it right after a set II skill (Jungroan)."] },
      ] }] },
    { id: "jungroan", title: "Jungroan's guide upgrades", sub: "His written guide's endgame pieces. One at a time, biggest first",
      note: "Jungroan's guide is high budget. Nothing here is needed to map comfortably: buy these once KKYU's setup feels slow.",
      groups: [{ items: [
        { id: "ch-belmund", icon: "", art: CHAYULA_ART.belmund, name: "Belmund's Bane (dagger): impales 5 times on every hit, no freeze needed", kind: "unique", cost: "~23 div", div: 23,
          what: "Level 61. 200-292% increased physical damage, crit, projectile attacks chain once more, and every hit impales 5 times (Winter's Bite only does it on frozen enemies). Grants Batwing Brume. Fixes bosses that can't be frozen.",
          find: "Belmund's Bane", buy: [{ label: "Belmund's Bane", q: uq("Belmund's Bane", "Winged Dagger") }] },
        { id: "ch-pale", icon: "", art: CHAYULA_ART.pale, name: "Pale Sovereign's Demand (jewel)", kind: "unique", cost: "~10.6 div", div: 10.62,
          what: "Jungroan calls it the strongest jewel for the build. Grants a long list of affinities.",
          buy: [{ label: "Pale Sovereign's Demand", q: uq("Pale Sovereign's Demand", "Diamond") }] },
        { id: "ch-kris", icon: "Spectral Kris", name: "Spectral Kris with +2 to Level of all Attack Skills", kind: "rare", cost: "~9 div (conquestcapped)", div: 9,
          what: "The second dagger next to Belmund's Bane in the endgame setups. Price from conquestcapped (15 Dec), not checked live.",
          buy: [{ label: "+2 attack skills dagger", q: daggerQ(150, st(P2R.attack, { min: 2 })) }] },
        { id: "ch-coward", icon: "", art: CHAYULA_ART.coward, name: "Coward's Legacy (belt): the other belt option", kind: "unique", cost: "~43 ex", div: 0.174,
          what: "On Jungroan's and conquestcapped's lists: you count as on Low Life and are cursed with Despair. KKYU swapped to Solerai's Radiance in the video you sent, so only pick this if you play Jungroan's version.",
          buy: [{ label: "Coward's Legacy", q: uq("Coward's Legacy", "Mail Belt") }] },
        { id: "ch-j-boss", icon: "", name: "**Jungroan's boss combo**", kind: "normal", md: true, cost: "", div: 0,
          what: "Despair → Batwing Brume twice → Ethereal Knives 3+ times (Glory) → Eclipse → Archon of Chayula → Whirling Blades on the Benevolence set until the boss is about 5% → Dreamer's Wrath." },
      ] }] },
    { id: "aspire", title: "Aspirational: Jungroan's live character", sub: "What he's wearing right now (poe.ninja, 18 Dec). Hundreds of divines: a goal, not a plan",
      note: "Level 98, 75% movement speed, 10.7k energy shield, Chaos Inoculation, capped resistances. This is his guide's 'Wildfire Crit' version: no Belmund's Bane and no Benevolence. Dropping Benevolence means the Weaving Fire ascendancy point instead of Archon of Chayula, and Blackflame for the ignite (his guide). Dreamer's Wrath stays on set II to use the bow's crit.",
      groups: [{ items: [
        { id: "ch-a-mageblood", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQmVsdHMvVW5pcXVlcy9NYWdlYmxvb2QiLCJ3IjoyLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/79ac3ce7d3/Mageblood.png", name: "Mageblood (belt): his with two Legacies of Quicksilver, Jade and Diamond", kind: "unique", cost: "~384 div", div: 383.9,
          what: "Where most of his extra movement speed comes from (two Quicksilver legacies, made stronger for each duplicate). The single most expensive piece.",
          buy: [{ label: "Mageblood", q: uq("Mageblood", "Utility Belt") }] },
        { id: "ch-a-daggers", icon: "Spectral Kris", name: "Two crafted daggers: Storm Dagger and Spectral Kris", kind: "rare", n: 2, cost: "check trade", div: 5,
          what: "His main hand: Storm Dagger with Electrified impales, fire and lightning damage, 23% attack speed, Spirit, and 'Trigger Engulf in Darkness on Hit with Chaos Skills'. Off hand: Spectral Kris with +7 maximum Darkness, fire and cold damage, 21% attack speed, +1 to Level of all Herald skill gems.",
          rolls: ["Look for: % physical damage, flat fire/cold/lightning, attack speed, +1 Herald gems (Kris), Engulf in Darkness trigger (Storm Dagger)."],
          buy: [{ label: "Spectral Kris", q: { type: "Spectral Kris" } }, { label: "Storm Dagger", q: { type: "Storm Dagger" } }] },
        { id: "ch-a-bow", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9Cb3dzL1VuaXF1ZXMvV2lkb3doYWlsIiwidyI6MiwiaCI6NCwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/2003f478c3/Widowhail.png", name: "Widowhail (bow) + a crit quiver on weapon set II", kind: "unique", cost: "~1 div for a high roll", div: 0.97,
          what: "His set II instead of Benevolence. Widowhail makes the quiver's bonuses 281% stronger; his quiver has two attack crit chance mods, crit damage, flat damage and accuracy. Dreamer's Wrath goes off from this set, so the blast crits. A cheap Widowhail is about 1.6 exalted; a 280%+ roll is about 1 divine.",
          buy: [{ label: "Widowhail 250%+", q: { name: "Widowhail", type: "Crude Bow", stats: [{ type: "and", filters: [st("explicit.stat_1200678966", { min: 250 })] }] } }] },
        { id: "ch-a-blackflame", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9CbGFja2ZsYW1lIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/8d695fb7b5/Blackflame.png", name: "Blackflame (ring): ignites deal chaos damage, 80-100% stronger", kind: "unique", cost: "~32 ex", div: 0.13,
          what: "Needed once Benevolence is gone (his guide). Cheap, so it's the one piece here anyone can buy.",
          buy: [{ label: "ignite magnitude 90%+", q: uq("Blackflame", "Amethyst Ring", st("explicit.stat_3791899485", { min: 90 })) }, { label: "any Blackflame", q: uq("Blackflame", "Amethyst Ring") }] },
        { id: "ch-a-amulet", icon: "Solar Amulet", name: "Solar Amulet: Spirit, energy shield, allocates Apocalypse", kind: "rare", cost: "~78 div (conquestcapped)", div: 78,
          what: "His has +12 Spirit, big energy shield, +21 all attributes, 'Gain 1 Darkness on Hit with Chaos Skills' and the Apocalypse notable. conquestcapped's price, not checked live.",
          buy: [{ label: "Solar Amulet", q: { type: "Solar Amulet" } }] },
        { id: "ch-rite", icon: "", art: CHAYULA_ART.rite, name: "Rite of Passage (charm): Spirit of the Wolf for 18 seconds", kind: "unique", cost: "~116 div", div: 115.9,
          what: "In his charm slots next to Nascent Hope and a Dousing Charm. Very expensive right now (18 Dec).",
          buy: [{ label: "Rite of Passage", q: uq("Rite of Passage", "Golden Charm") }] },
        { id: "ch-a-defence", icon: "", name: "**His defence:** Chaos Inoculation, Unwavering Stance, Whispers of Doom, Vile Robe + Ancestral Tiara (energy shield)", kind: "normal", md: true, cost: "", div: 0,
          what: "Life is 1 and chaos damage can't hurt him; light stuns can't stop him; two curses (Despair and Temporal Chains). Gems: Voltaic Barrier, Ghost Dance and War Banner on top of the main setup." },
      ] }] },
  ],
};

/** PoE 2: KallTorak's Radiant Grief Ritualist (Mobalytics, verified, updated 19 Dec 2026). Added 19 Dec as a build to
 *  maybe play next ("potential build"): read from the guide page, not checked in Path of Building. Prices from the app's poe.ninja file, 22 Dec. */
const t = (name: string): Buy[] => [{ label: name, q: { term: name } }];
/** Traded on the game's own Currency Exchange (each name checked in its hourly figures, 25 Dec). */
const inGame = (...names: string[]): Buy[] => names.map((n) => ({ label: n, ex: n.toLowerCase().replace(/['()]/g, "").replace(/level /, "").replace(/ /g, "-") }));
export const RG_ART = {
  blackbraid: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL0JsYWNrYnJhaWQiLCJ3IjoyLCJoIjozLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/1195c80b8d/Blackbraid.png",
  azis: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQW11bGV0cy9VbmlxdWVzL0JlYWNvbk9mQXppcyIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/2d0ad03930/BeaconOfAzis.png",
  painter: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9QYWludGVyc1NlcnZhbnQiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/b0ab8bb2b3/PaintersServant.png",
  surefooted: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQW11bGV0cy9VbmlxdWVzL1N1cmVmb290ZWRTaWdpbCIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/78449612a8/SurefootedSigil.png",
  blackheart: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9CbGFja2hlYXJ0IiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/d6d4fda0c5/Blackheart.png",
  dusk: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9TdGF2ZXMvVW5pcXVlcy9EdXNrVmlnaWwiLCJ3IjoxLCJoIjo0LCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/b954b60c30/DuskVigil.png",
  braid: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQmVsdHMvVW5pcXVlcy9NaWRuaWdodEJyYWlkIiwidyI6MiwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/191c4a3640/MidnightBraid.png",
  greymake: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvR3JleW1ha2UiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/ad331cc55d/Greymake.png",
  mist: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9Dcm9zc2Jvd3MvVW5pcXVlcy9NaXN0V2hpc3BlciIsInciOjIsImgiOjQsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/bc16946b14/MistWhisper.png",
  raptor: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9Dcm9zc2Jvd3MvVW5pcXVlcy9SYW1wYXJ0UmFwdG9yIiwidyI6MiwiaCI6NCwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/72f2d2f130/RampartRaptor.png",
  cloak: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL0Nsb2FrT2ZGbGFtZSIsInciOjIsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/c3f662adf6/CloakOfFlame.png",
  gifts: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9HaWZ0c0Zyb21BYm92ZSIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/4397e88f74/GiftsFromAbove.png",
  jeweller: "https://assets.poe.ninja/poe2/items/stackablecurrency/currencyrerollsocketnumbers02.webp",
  support: "https://assets.poe.ninja/poe2/items/uncutsupportgemstackable/uncutsupportgem.webp",
  morior: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL01vcmlvckludmljdHVzX00iLCJ3IjoyLCJoIjozLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/6674aa4ff6/MoriorInvictus_M.png",
  body: "https://assets.poe.ninja/poe2/items/soulcore/perfectrunelife.webp",
  ox: "https://assets.poe.ninja/poe2/items/soulcore/azmerisocketableox.webp",
  desert: "https://assets.poe.ninja/poe2/items/soulcore/firerunetier2.webp",
  aldur: "https://assets.poe.ninja/poe2/items/soulcore/elementalconversionrunefire.webp",
  heart: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL1VuaXF1ZXMvQXBvc3RhdGVzSGVhcnQiLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/cc73484d32/ApostatesHeart.png",
  katla: "https://assets.poe.ninja/poe2/items/soulcore/gamewarprunechaos.webp",
  helm: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvUmFkaWFudEdyaWVmIiwidyI6MiwiaCI6Miwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/6966d29a8e/RadiantGrief.png",
  candle: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9DYW5kbGVtYWtlciIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/c4ecb2c1cc/Candlemaker.png",
  crackle: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9DcmFja2xlY3JlZXAiLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/8d67f6a770/Cracklecreep.png",
  searing: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9TdGF2ZXMvVW5pcXVlcy9TZWFyaW5nVG91Y2giLCJ3IjoxLCJoIjo0LCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/5cbbb578a8/SearingTouch.png",
  igniferis: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQW11bGV0cy9VbmlxdWVzL0lnbmlmZXJpcyIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/5283d32ccb/Igniferis.png",
  beacon: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQW11bGV0cy9VbmlxdWVzL0JlYWNvbk9mQXppcyIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/2d0ad03930/BeaconOfAzis.png",
  fireflower: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQW11bGV0cy9VbmlxdWVzL0ZpcmVmbG93ZXIiLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/9430446301/Fireflower.png",
  solerai: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQmVsdHMvVW5pcXVlcy9Tb2xlcmFpc1JhZGlhbmNlIiwidyI6MiwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/548d34f365/SoleraisRadiance.png",
  chernobog: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvT2ZmaGFuZC9TaGllbGRzL1VuaXF1ZXMvQ2hlcm5vYm9nc1BpbGxhciIsInciOjIsImgiOjQsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/c63ec06c7d/ChernobogsPillar.png",
  blackflame: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9CbGFja2ZsYW1lIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/8d695fb7b5/Blackflame.png",
  ashcaller: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9XYW5kcy9VbmlxdWVzL0FzaGNhbGxlciIsInciOjEsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/925b0d09b6/Ashcaller.png",
  svalinn: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvT2ZmaGFuZC9TaGllbGRzL1VuaXF1ZXMvU3ZhbGlubiIsInciOjIsImgiOjQsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/9725b3d511/Svalinn.png",
  sovereign: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL1VuaXF1ZXMvQ29ucXVlcm9yc0RlbWFuZCIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/3588dd97d7/ConquerorsDemand.png",
  flux: "https://assets.poe.ninja/poe2/items/stackablecurrency/expeditiongemcurrencypowerful.webp",
  axe: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQ2hhcm1zL1VuaXF1ZXMvU2lsdmVyVW5pcXVlQ2hhcm0iLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/b1ede8589d/SilverUniqueCharm.png",
  maxarius: "https://assets.poe.ninja/poe2/items/soulcore/azmerisocketablestagspecial.webp",
  runeseeker: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9XYW5kcy9VbmlxdWVzL1J1bmljRGl2aW5lciIsInciOjIsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/df89e6455f/RunicDiviner.png",
  palm: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9TY2VwdGVycy9VbmlxdWVzL0d1aWRpbmdQYWxtRmlyZSIsInciOjIsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/b0f8b93adf/GuidingPalmFire.png",
};
/** A rare for levelling: `category`, wearable by level `lvl`, with these stats. */
const rgLow = (category: string, lvl: number, ...filters: ReturnType<typeof st>[]) => {
  const q = rareQ(category, ...filters);
  return { ...q, filters: { ...q.filters, req_filters: { filters: { lvl: { max: lvl } } } } };
};

const RADIANT_GRIEF: Guide = {
  id: "radiant-grief-ritualist",
  poe2: true,
  league: "Conquerors of Wraeclast",
  classes: ["Huntress", "Ritualist"],
  name: "Radiant Grief Ritualist (KallTorak)",
  intro: "Huntress → Ritualist, a Righteous Fire-style build. The Radiant Grief helmet gives you Radiance, which sets everything " +
    "around you on fire. A bigger light radius means a bigger area and stronger ignites. In maps you just walk into packs. On " +
    "bosses you fill Incinerate's fuel, hit once to blind, then channel Incinerate without stopping. Defence comes from blinding " +
    "attackers (Blazing Glare), 50% block (Chernobog's Pillar) and a big Guard buffer from the charm setup. Good: hands-off " +
    "clear, scales with gem levels, can AFK tier 16 Simulacrum. Bad: weak single target until Act 3, and Fireflower burns you " +
    "on every ignite, so you need high fire resistance and armour.",
  source: "KallTorak, Mobalytics '[1.0] Radiant Grief Ritualist, Leveling & End Game' (verified guide, updated 21 Dec 2026): " +
    "mobalytics.gg/poe-2/builds/radiant-grief-righteous-fire-ritualist. Prices are poe.ninja's for a typical copy on 22 Dec 2026 " +
    "(1 div = about 300 ex), or his own where it says so. Not checked in Path of Building. The full guide, with trees and gem stages, is in My build. Levelling: Mathil's video of 19 Dec, Redviles' and UncleJay's twink guides, item text from poe2db.",
  phases: [
    { id: "rg-level", title: "Levelling", sub: "Freeze crossbow to level 16, then the helmet takes over",
      note: "The crossbow is Redviles' setup (about 4 hours for his whole campaign, and he says 3 has been done). From 16 it's Radiant Grief, much as Mathil runs it. At 16, respec from the crossbow passives into fire and ignite. Buy it all on your main first and sell it after.",
      groups: [{ name: "Levels 1 to 15: the fastest way", items: [
        { id: "rg-o-step", icon: "", art: CHAYULA_ART.seven, name: "Seven-League Step (boots): 40% movement speed", kind: "unique", cost: "~1 div", div: 0.97,
          what: "The biggest speed boost there is while you level. Take yours off the Pathfinder if you still have it.", find: "Seven-League Step", buy: [{ label: "Seven-League Step", q: uq("Seven-League Step", "Featherweight Boots") }] },
        { id: "rg-o-tabula", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL1RhYnVsYVJhc2EiLCJ3IjoyLCJoIjozLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/8b21a046ec/TabulaRasa.png", name: "Tabula Rasa (body armour): 6 jewel sockets", kind: "unique", cost: "~0.7 div (17 Dec)", div: 0.68,
          what: "The most damage you can wear this early, once its six jewels are in. Blackbraid takes its place at 16.", warn: "Swap it for real armour before you put Fireflower on.", find: "Tabula Rasa", buy: [{ label: "Tabula Rasa", q: uq("Tabula Rasa", "Garment") }] },
        { id: "rg-mist", icon: "", art: RG_ART.mist, name: "Mist Whisper (crossbow): your first, until 5", kind: "unique", cost: "~1 ex", div: 0.003,
          what: "Cold damage, easier freezing, and mana back on every kill.",
          find: "Mist Whisper", buy: [{ label: "Mist Whisper", q: uq("Mist Whisper", "Makeshift Crossbow") }] },
        { id: "rg-raptor", icon: "", art: RG_ART.raptor, name: "Rampart Raptor (crossbow): until 16", kind: "unique", cost: "~1 ex", div: 0.003,
          what: "30-40% attack speed. Buy two, one for each weapon set. Get the plain Tense Crossbow one: the dear versions need higher levels.",
          find: "Rampart Raptor", buy: [{ label: "Rampart Raptor", q: uq("Rampart Raptor", "Tense Crossbow") }] },
        { id: "rg-freeze", icon: "", name: "**How to play it: freeze, then shatter**", kind: "gem", md: true, cost: "~2 ex + gems", div: 0.14,
          what: "Stand close and fire Permafrost Bolts until they freeze, then one Fragmentation Rounds blows them up. Put a crossbow in both weapon sets and tie one skill to each, so each has its own button. One Greater Jeweller's Orb per skill gives 4 supports. Buy a new mana flask from the vendor every act. Herald of Ice at 10.",
          gems: [{ skill: "Permafrost Bolts", sups: ["Elemental Armament II", "Rapid Attacks II", "Ice Bite II", "Ricochet II"] }, { skill: "Fragmentation Rounds", sups: ["Elemental Armament II", "Elemental Focus", "Close Combat II", "Concentrated Area"] }, { skill: "Herald of Ice", sups: ["Magnified Area II"] }] },
        { id: "rg-black", icon: "", art: RG_ART.blackheart, name: "Blackheart (rings): damage on every shot", kind: "unique", n: 2, cost: "~5 ex each", div: 0.033,
          what: "Adds chaos and physical damage to attacks.",
          find: "Blackheart", buy: [{ label: "Blackheart", q: uq("Blackheart", "Iron Ring") }] },
        { id: "rg-painter", icon: "", art: RG_ART.painter, name: "Painter's Servant (gloves): 15-30% extra elemental damage", kind: "unique", cost: "~1 ex", div: 0.003,
          what: "Wear it as soon as you have it.",
          find: "Painter's Servant", buy: [{ label: "Painter's Servant", q: uq("Painter's Servant", "Torn Gloves") }] },
        { id: "rg-braid", icon: "", art: RG_ART.braid, name: "Midnight Braid (belt): resistances and mana", kind: "unique", cost: "~1 ex", div: 0.003,
          what: "Half the damage you take comes back as mana, which the crossbow eats. Stays on until Solerai's Radiance at level 45.",
          find: "Midnight Braid", buy: [{ label: "Midnight Braid", q: uq("Midnight Braid", "Linen Belt") }] },
        { id: "rg-sure", icon: "", art: RG_ART.surefooted, name: "Surefooted Sigil (amulet): longer dodge roll and life", kind: "unique", cost: "~5 ex", div: 0.016,
          what: "Wear it as soon as you have it.",
          find: "Surefooted Sigil", buy: [{ label: "Surefooted Sigil", q: uq("Surefooted Sigil", "Jade Amulet") }] },
        { id: "rg-greymake", icon: "", art: RG_ART.greymake, name: "Greymake (helmet): 30-50 of every attribute", kind: "unique", cost: "~70 ex", div: 0.23,
          what: "Each support gem needs 5 of an attribute, and this is what lets you fit them all so early. Comes off at 16: sell it again. Skip it to save, and you'll run fewer supports.",
          find: "Greymake", buy: [{ label: "Greymake", q: uq("Greymake", "Brimmed Helm") }] },
        { id: "rg-s-flask1", icon: "", name: "**Flasks and charm, levels 1 to 15**", kind: "normal", md: true, cost: "", div: 0,
          what: "The best life and mana flask your vendor sells, replaced every act. Any charm you find; Staunching (stops bleeding) is the handy one early." },
      ] }, { name: "Level 16: the switch", items: [
        { id: "rg-helm", icon: "", art: RG_ART.helm, name: "Radiant Grief (helmet) with level 18 Radiance", kind: "unique", cost: "~2 ex", div: 0.007,
          what: "The whole build. Goes on at level 16: the skill scales down to you, then grows with you until level 78, so one helmet lasts the campaign.",
          rolls: ["Level 18 Radiance (the number on the helmet is the most the skill can reach)", "High light radius if you can"],
          warn: "Don't buy a low Radiance level: it stops growing early and your damage stalls.", find: "Radiant Grief",
          buy: [{ label: "level 18+", q: uq("Radiant Grief", "Lace Hood", st("skill.radiance", { min: 18 })) }] },
        { id: "rg-jeweller", icon: "", art: RG_ART.jeweller, name: "Jeweller's Orbs: 5 supports on Radiance and Incinerate", kind: "currency", cost: "Greater ~2 ex, Perfect ~145 ex", div: 0.007,
          what: "Greater gives 4 supports, Perfect gives 5 straight away. Use them on the helmet and on Candlemaker: their skills are in the item.", buy: inGame("Greater Jeweller's Orb", "Perfect Jeweller's Orb") },
        { id: "rg-supports", icon: "", art: RG_ART.support, name: "Uncut support gems: top versions from level 16", kind: "currency", cost: "~4-6 ex each", div: 0.07,
          what: "Support gems have no level requirement, only 5 of an attribute each, so the endgame ones go in straight away. Five supports is the most a skill can have.",
          gems: [{ skill: "Radiance", sups: ["Searing Flame III", "Ignite III", "Swift Affliction II", "Fire Mastery", "Eternal Flame II"], note: "all five from level 16. Magnified Area II instead of Eternal Flame II for a bigger circle" }, { skill: "Incinerate", sups: ["Searing Flame III", "Ignite III", "Burgeon II", "Considered Casting", "Fire Attunement"], note: "the Candlemaker one now, the real gem from Act 3" }],
          buy: inGame("Uncut Support Gem (Level 5)", "Uncut Support Gem (Level 4)", "Uncut Support Gem (Level 3)") },
        { id: "rg-blackbraid", icon: "", art: RG_ART.blackbraid, name: "Blackbraid (body armour): resistances and tougher against elements", kind: "unique", cost: "~22 ex", div: 0.073,
          what: "Wear it as soon as you have it. 10% to all elemental resistances, and your armour also works on elemental damage. KallTorak's levelling chest. It takes the Tabula's place.",
          rolls: ["The plain Fur Plate one: the Runeforged one needs level 38"],
          find: "Blackbraid", buy: [{ label: "Blackbraid", q: uq("Blackbraid", "Fur Plate") }] },
        { id: "rg-searing", icon: "", art: RG_ART.searing, name: "The Searing Touch (staff): stronger burns that spread", kind: "unique", cost: "~57 ex", div: 0.19,
          what: "Mathil: grab it as soon as you can. It replaces the crossbow.",
          find: "The Searing Touch", buy: [{ label: "The Searing Touch", q: uq("The Searing Touch", "Pyrophyte Staff") }] },
        { id: "rg-candle", icon: "", art: RG_ART.candle, name: "Candlemaker (gloves): your boss skill", kind: "unique", cost: "~51 ex", div: 0.17,
          what: "Its built-in Incinerate is what Mathil used on bosses until Flameblast. Get a high level one, like the helmet.",
          find: "Candlemaker", buy: [{ label: "Candlemaker", q: uq("Candlemaker", "Sombre Gloves") }] },
        { id: "rg-igniferis", icon: "", art: RG_ART.igniferis, name: "Igniferis (amulet): 25% light radius", kind: "unique", cost: "~2 ex", div: 0.007,
          what: "No level needed, so wear it from the start of the switch until Fireflower. Light radius makes Radiance bigger and stronger, and its Warmth aura heals you for free. KallTorak and Mathil both level with it.",
          find: "Igniferis", buy: [{ label: "Igniferis", q: uq("Igniferis", "Crimson Amulet") }] },
        { id: "rg-spirit", icon: "", name: "**First Spirit gem: Withering Presence**", kind: "gem", md: true, cost: "uncut Spirit gem", div: 0,
          what: "30 Spirit. It replaces Herald of Ice. It pays off most once Blackflame turns your burns into chaos damage at level 20.",
          gems: [{ skill: "Withering Presence", sups: ["Prolonged Duration II"] }] },
        { id: "rg-when", icon: "", name: "**The other skills, by the level you can use them**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "Supports need no level, but skills do. Until 31, Candlemaker's own Incinerate is your boss skill.",
          gems: [{ skill: "Contagion", sups: ["Magnified Area II"], note: "from Blackflame on: spreads your burns" }, { skill: "Elemental Weakness", sups: [], note: "fills Incinerate's fuel" }, { skill: "Incinerate", sups: ["Searing Flame III", "Ignite III", "Burgeon II", "Considered Casting", "Fire Attunement"], note: "the real gem" }, { skill: "Flameblast", sups: [], note: "Mathil's boss skill instead, if you like it better" }] },
        { id: "rg-crackle", icon: "", art: RG_ART.crackle, name: "Cracklecreep (ring): your burns spread by themselves", kind: "unique", cost: "~2 ex", div: 0.007,
          what: "Clear while levelling, in the third ring slot. Once Blackflame is on, swap this for a rare ring with resistances and life: Radiance burns normal packs by itself, and Contagion spreads the burn in really big ones like Breach.", find: "Cracklecreep", buy: [{ label: "Cracklecreep", q: uq("Cracklecreep", "Ruby Ring") }] },
        { id: "rg-s-ring16", icon: "Ruby Ring", name: "Rare ring: fire damage, light radius or resistances (16 to 25)", kind: "rare", cost: "~1-5 ex", div: 0.01,
          what: "The other ring slot until Blackflame at 20, then it moves over. Cracklecreep goes in one, this in the other.",
          buy: [{ label: "fire damage", q: rgLow("accessory.ring", 25, st("explicit.stat_3962278098", { min: 8 })) }, { label: "light radius", q: rgLow("accessory.ring", 30, st("explicit.stat_1263695895", { min: 5 })) }] },
        { id: "rg-s-boots16", icon: "", name: "Boots: your Seven-League Step, or a rare pair with 20%+ speed", kind: "rare", cost: "you own them", div: 0,
          what: "Nothing beats 40% speed for the campaign. The rare pair is for when you need the resistances more.",
          buy: [{ label: "rare: speed + life", q: rgLow("armour.boots", 30, st("explicit.stat_2250533757", { min: 20 }), st("explicit.stat_3299347043", { min: 20 })) }] },
        { id: "rg-s-belt16", icon: "", name: "Belt until 45: keep Midnight Braid, or a rare with life and fire resistance", kind: "rare", cost: "you own it", div: 0,
          what: "Solerai's Radiance takes over at level 45.",
          buy: [{ label: "rare: life + fire resistance", q: rgLow("accessory.belt", 35, st("explicit.stat_3299347043", { min: 40 }), st("explicit.stat_3372524247", { min: 15 })) }, { label: "Solerai's, for 45", q: uq("Solerai's Radiance", "Plate Belt") }] },
        { id: "rg-s-flask16", icon: "", name: "**Flasks and charms from 16**", kind: "normal", md: true, cost: "", div: 0,
          what: "Life flask from the vendor every act: Radiance costs no mana, so the mana flask is only for Incinerate's fuel. Staunching and Thawing charms are KallTorak's.",
          buy: [{ label: "Thawing Charm", q: { type: "Thawing Charm" } }, { label: "Staunching Charm", q: { type: "Staunching Charm" } }] },
      ] }, { name: "Level 16: your passive tree, in order", items: [
        { id: "rg-t-refund", icon: "", name: "**1. Put the helmet on, then refund the whole crossbow tree**", kind: "normal", md: true, cost: "", div: 0,
          what: "None of the early crossbow points are on the fire tree, so take them all back. KallTorak puts the switch at about 4k gold. Do it in town with the Radiance gem already set up.",
          rolls: ["To see it drawn: My build (or F6), KallTorak's guide, stage Act 2. Its picture has the same passives; follow the order here"],
          warn: "Bosses are the weak spot until Act 3. Keep a crossbow in your second weapon set for them, or beat Count Geonor before you refund." },
        { id: "rg-t-1", icon: "", name: "**2. Fast Acting Toxins** (16 points)", kind: "normal", md: true, cost: "", div: 0,
          what: "Straight down from your start: 1 evasion passive, 11 attributes, then 3 small ailment ones. You should have nearly all of this at level 16.",
          rolls: ["Together: burns deal damage 22% faster and are 10% stronger", "Attributes: pick what your helmet, staff and support gems are short of. Taking Greymake off costs you 30-50 of each"] },
        { id: "rg-t-2", icon: "", name: "**3. Wasting** (3 more, 19 in total)", kind: "normal", md: true, cost: "", div: 0,
          what: "Right beside it. Burns last 25% longer and are 10% stronger." },
        { id: "rg-t-3", icon: "", name: "**4. Stopping Power** (10 more, 29 in total)", kind: "normal", md: true, cost: "", div: 0,
          what: "Further down: 5 attributes, 1 fire damage, 3 faster ignites, then the big one. Your ignites deal damage 30% faster in all." },
        { id: "rg-t-4", icon: "", name: "**5. Smoke Inhalation** (4 more, 33 in total)", kind: "normal", md: true, cost: "", div: 0,
          what: "Next door. Another 12% faster ignites, and burns last 15% longer.",
          rolls: ["1 more point just past it gives 6% faster ignites. KallTorak takes it in Act 2 and refunds it later"] },
        { id: "rg-t-5", icon: "", name: "**6. Arsonist** (7 more, 40 in total)", kind: "normal", md: true, cost: "", div: 0,
          what: "4 attributes, 2 small ones, then 18% faster ignites. This finishes the Act 2 damage." },
        { id: "rg-t-6", icon: "", name: "**7. Searing Heat** (9 more, 49 in total)", kind: "normal", md: true, cost: "", div: 0,
          what: "Down and to the left. Doubles how fast things catch fire. Take it before Arsonist if packs are slow to start burning." },
        { id: "rg-t-7", icon: "", name: "**8. Fulmination, then Flamekeeper** (20 more, 69 in total)", kind: "normal", md: true, cost: "", div: 0,
          what: "A long walk left: 12 attributes on the way. Much faster to ignite, stronger burns, and enemy ignites hurt you 30% less." },
        { id: "rg-t-8", icon: "", name: "**9. Fill in the rest** (19 more, 88 in total)", kind: "normal", md: true, cost: "", div: 0,
          what: "Tempered Defences (armour works on elemental damage), One With Flame, Lasting Trauma, Swift Blocking once you have a shield, and Exposed to the Inferno.",
          rolls: ["KallTorak takes Exposed to the Inferno (3 points) right after Wasting. It's left until late here because penetration normally helps hits, not burns"] },
        { id: "rg-t-asc", icon: "", name: "**First trial: Unfurled Finger, then Mystic Attunement**", kind: "normal", md: true, cost: "", div: 0,
          what: "A third ring slot, then 25% more from rings and amulets." },
      ] }, { name: "Later in the campaign", items: [
        { id: "rg-rings", icon: "", art: RG_ART.blackflame, name: "Blackflame (ring): burns become chaos damage", kind: "unique", cost: "~78 ex", div: 0.25,
          what: "Stays on into maps. A big damage jump. Contagion then spreads the burn through a whole pack when one enemy dies.",
          rolls: ["High ignite magnitude", "The smallest reduced ignite duration"],
          find: "Blackflame", buy: [{ label: "ignite magnitude 90%+", q: uq("Blackflame", "Amethyst Ring", st("explicit.stat_3791899485", { min: 90 })) }, { label: "any Blackflame", q: uq("Blackflame", "Amethyst Ring") }] },
        { id: "rg-cloak", icon: "", art: RG_ART.cloak, name: "Cloak of Flame (body armour): instead of Blackbraid, if physical hits kill you", kind: "unique", cost: "~11 ex", div: 0.036,
          what: "Half the physical damage you take counts as fire, and it gives fire resistance.",
          find: "Cloak of Flame", buy: [{ label: "Cloak of Flame", q: uq("Cloak of Flame", "Silk Robe") }] },
        { id: "rg-azis", icon: "", art: RG_ART.azis, name: "Optional: Beacon of Azis (amulet), 30% light radius and Spirit", kind: "unique", cost: "~1 ex", div: 0.003,
          what: "Instead of Igniferis if you want the 40 or so Spirit for another aura.",
          find: "Beacon of Azis", buy: [{ label: "Beacon of Azis", q: uq("Beacon of Azis", "Solar Amulet") }] },
        { id: "rg-gifts", icon: "", art: RG_ART.gifts, name: "Gifts from Above (ring): light radius and resistances", kind: "unique", cost: "~1 ex", div: 0.003,
          what: "20-30% light radius.",
          find: "Gifts from Above", buy: [{ label: "Gifts from Above", q: uq("Gifts from Above", "Prismatic Ring") }] },
        { id: "rg-s-shield", icon: "", name: "Rare tower shield: life and resistances (45 to 60)", kind: "rare", cost: "~1-5 ex", div: 0.01,
          what: "Goes on with Ashcaller at 45, when the staff comes off, until Chernobog's Pillar at 61.",
          buy: [{ label: "life + 2 resistances", q: rgLow("armour.shield", 60, st("explicit.stat_3299347043", { min: 50 }), st("explicit.stat_3372524247", { min: 15 }), st("explicit.stat_4220027924", { min: 15 })) }] },
        { id: "rg-s-boots45", icon: "", name: "Rare boots from about 45: 25%+ speed, life, two resistances", kind: "rare", cost: "~5-20 ex", div: 0.03,
          what: "Only if your resistances are falling behind. Seven-League Step is still faster.",
          buy: [{ label: "speed + life + resistances", q: rgLow("armour.boots", 60, st("explicit.stat_2250533757", { min: 25 }), st("explicit.stat_3299347043", { min: 50 }), st("explicit.stat_1671376347", { min: 15 }), st("explicit.stat_4220027924", { min: 15 })) }] },
        { id: "rg-s-stay45", icon: "", name: "**Staying on through the campaign: Radiant Grief, Candlemaker, Blackbraid**", kind: "normal", md: true, cost: "", div: 0,
          what: "Helmet, gloves and body armour don't change until maps." },
        { id: "rg-boss", icon: "", name: "**Bosses (from level 31): one full Incinerate channel**", kind: "normal", md: true, cost: "", div: 0,
          what: "KallTorak: Radiance is for packs, Incinerate kills bosses. Cast Elemental Weakness 2 or 3 times first to fill its fuel, then hold it: every interruption starts the damage over.",
          rolls: ["Unwavering Stance on the tree as soon as you use Incinerate: light stuns can't interrupt you", "With Solerai's on, let the boss hit you once first: the blind makes your burns work about twice as fast", "No Oil Grenade: it can block Incinerate's burn"] },
        { id: "rg-tough", icon: "", name: "**Staying alive from 45**", kind: "normal", md: true, cost: "", div: 0,
          what: "Raise the shield for the big hits, get resistances to the cap (the third ring slot helps), and keep armour going up as you level.",
          rolls: ["Fireflower only with fire resistance at 76-77% and a lot of armour, or it kills you"] },
        { id: "rg-45", icon: "", name: "**Level 45: put on Solerai's Radiance**", kind: "normal", md: true, cost: "in Core gear below", div: 0,
          what: "Its blind makes your burns work about twice as fast. Buy it with the rest: it's a maps item too." },
        { id: "rg-52", icon: "", name: "**Level 52: Flameblast can take over on bosses**", kind: "normal", md: true, cost: "uncut gem", div: 0,
          what: "Mathil's swap from Incinerate. KallTorak stays on Incinerate, so do whichever feels better.", gems: [{ skill: "Flameblast", sups: [] }] },
      ] }, { name: "Instead of the crossbow", items: [
        { id: "rg-dusk", icon: "", art: RG_ART.dusk, name: "Dusk Vigil (staff): easier, the way Mathil did it", kind: "unique", cost: "~1 ex", div: 0.003,
          what: "One button instead of two. It comes with Firebolt, and every spell you cast also fires Ember Fusillade for free. Mathil: cosy up to about level 12.",
          rolls: ["The highest Ember Fusillade and Firebolt level you can find: his was 18"],
          find: "Dusk Vigil", buy: [{ label: "Firebolt level 15+", q: uq("Dusk Vigil", "Ashen Staff", st("skill.firebolt", { min: 15 })) }, { label: "any Dusk Vigil", q: uq("Dusk Vigil", "Ashen Staff") }] },
        { id: "rg-act1", icon: "", name: "**KallTorak's way with no twink gear: two-handed sword with Charged Slash, Earthrend and Sand Scour**", kind: "normal", md: true, cost: "vendors", div: 0,
          what: "Charged Slash is the main levelling and clear skill until the helmet.",
          gems: [{ skill: "Charged Slash", sups: ["Elemental Armament I", "Chain I"] }] },
      ] }] },
    { id: "rg-core", title: "Core gear", sub: "What takes it into tier 15 maps, in the order to buy", base: true,
      groups: [{ items: [
        { id: "rg-belt", icon: "", art: RG_ART.solerai, name: "Solerai's Radiance (belt): light radius and Blazing Glare", kind: "unique", cost: "~56 ex", div: 0.19,
          what: "Your burns work about twice as fast on blinded enemies, and its Blazing Glare blinds everything near you when you're hit.",
          warn: "Put the Elemental Focus support on Blazing Glare, or its own burn replaces your stronger one.",
          find: "Solerai's Radiance", buy: [{ label: "Solerai's Radiance", q: uq("Solerai's Radiance", "Plate Belt") }] },
        { id: "rg-weapons", icon: "", art: RG_ART.ashcaller, name: "Ashcaller (wand): your weapon until very late", kind: "unique", cost: "~45 ex", div: 0.15,
          what: "Lots of extra fire damage for Radiance. Level 45. It takes over from The Searing Touch, and stays until Runeseeker's Call.",
          find: "Ashcaller", buy: [{ label: "Ashcaller", q: uq("Ashcaller", "Searing Wand") }] },
        { id: "rg-runes", icon: "", art: RG_ART.desert, name: "2 Greater Desert Runes for Ashcaller", kind: "currency", cost: "~1 ex each", div: 0.007,
          what: "Each one gains 16% of your damage as extra fire, which feeds Radiance. One of the cheapest upgrades in the build.",
          rolls: ["Passion of Aldur (~4 ex) is the other rune the top wands use"], buy: inGame("Greater Desert Rune", "Passion of Aldur") },
        { id: "rg-s-body", icon: "", name: "Rare body armour: armour, life, resistances", kind: "rare", cost: "~20-60 ex", div: 0.13,
          what: "Blackbraid's place once you're in maps. KallTorak wears a high-armour one with armour that also works on elemental damage.",
          rolls: ["Armour base, so Fireflower hurts less"],
          buy: [{ label: "life + 2 resistances", q: rareQ("armour.chest", st("explicit.stat_3299347043", { min: 100 }), st("explicit.stat_3372524247", { min: 25 }), st("explicit.stat_4220027924", { min: 25 })) }] },
        { id: "rg-s-gloves", icon: "", name: "Gloves: keep Candlemaker, or a rare with life and two resistances", kind: "rare", cost: "~10-30 ex", div: 0.06,
          what: "Candlemaker makes packs catch fire faster, so only swap once they burn at once without it.",
          buy: [{ label: "life + 2 resistances", q: rareQ("armour.gloves", st("explicit.stat_3299347043", { min: 100 }), st("explicit.stat_4220027924", { min: 25 }), st("explicit.stat_1671376347", { min: 25 })) }] },
        { id: "rg-s-boots", icon: "", name: "Rare boots: 30% speed, life, two resistances", kind: "rare", cost: "~20-50 ex", div: 0.12,
          what: "Where the resistances you're missing go.",
          buy: [{ label: "speed + life + resistances", q: rareQ("armour.boots", st("explicit.stat_2250533757", { min: 30 }), st("explicit.stat_3299347043", { min: 80 }), st("explicit.stat_4220027924", { min: 20 }), st("explicit.stat_1671376347", { min: 20 })) }] },
        { id: "rg-s-rings", icon: "Gold Ring", name: "Rare rings: fire damage, life, resistances", kind: "rare", n: 2, cost: "~10-40 ex each", div: 0.08,
          what: "The two slots beside Blackflame (you have three as a Ritualist). Light radius is a bonus here and the big upgrade later.",
          buy: [{ label: "fire damage + life + cold", q: rareQ("accessory.ring", st("explicit.stat_3962278098", { min: 20 }), st("explicit.stat_3299347043", { min: 60 }), st("explicit.stat_4220027924", { min: 15 })) }] },
        { id: "rg-s-flask", icon: "", name: "**Flasks and charms in maps**", kind: "normal", md: true, cost: "", div: 0,
          what: "Ultimate Life Flask (level 60) with more recovery and charges gained, any Ultimate Mana Flask. Thawing Charm for freezes, and a Ruby Charm until you buy the Guard one below.",
          buy: [{ label: "Ultimate Life Flask", q: { type: "Ultimate Life Flask" } }, { label: "Ultimate Mana Flask", q: { type: "Ultimate Mana Flask" } }, { label: "Ruby Charm", q: { type: "Ruby Charm" } }] },
        { id: "rg-heart", icon: "", art: RG_ART.heart, name: "Heart of the Well (jewel) with extra fire damage", kind: "unique", cost: "~166 ex", div: 0.55,
          what: "Over half of all Radiant Grief players wear one.", rolls: ["Gain 9-15% of damage as extra fire damage. 13% or more is about 1.5-2 div"], find: "Heart of the Well",
          buy: [{ label: "extra fire 9%+", q: heartQ("stat_3015669065", 9) }, { label: "extra fire 13%+", q: heartQ("stat_3015669065", 13) }] },
        { id: "rg-shield", icon: "", art: RG_ART.chernobog, name: "Chernobog's Pillar (shield): 50% block", kind: "unique", cost: "~76 ex", div: 0.25,
          what: "Block, armour, resistances, and more fire damage from your block. He calls it your first investment piece.",
          rolls: ["2 sockets if you can, with a block idol in one"], find: "Chernobog's Pillar", buy: [{ label: "2 sockets", q: { ...uq("Chernobog's Pillar", "Blacksteel Tower Shield"), filters: { equipment_filters: { filters: { rune_sockets: { min: 2 } } } } } }, { label: "any Chernobog's", q: uq("Chernobog's Pillar", "Blacksteel Tower Shield") }] },
        { id: "rg-ammy", icon: "", art: RG_ART.fireflower, name: "Fireflower (amulet), +4 fire skills", kind: "unique", cost: "~45 ex any, ~85 chaos for +4", div: 3.1,
          what: "The biggest damage piece: gem levels matter more than anything else here. Corrupted +4 ones are about 50 chaos.",
          warn: "It burns you on every ignite. Only wear it with 76-77% maximum fire resistance and plenty of armour, or you'll kill yourself.",
          find: "Fireflower", buy: [{ label: "+4", q: uq("Fireflower", "Solar Amulet", st("explicit.stat_599749213", { min: 4 })) }, { label: "any", q: uq("Fireflower", "Solar Amulet") }] },
      ] }] },
    { id: "rg-later", title: "Big upgrades", sub: "Only once you like it in maps",
      groups: [{ name: "Permanent Guard", items: [
        { id: "rg-charm", icon: "", art: "https://cdn.poe2db.tw/image/Art/2DItems/Charms/Basetypes/RubyCharm.webp", name: "Ruby Charm with \"Also grants Guard\"", kind: "magic", cost: "~3 div", div: 3,
          what: "Fireflower keeps setting it off. With Magnum Opus and 4 empty charm slots, KallTorak's 495 Guard becomes 2,000+ almost all the time.",
          rolls: ["400 Guard or more: about 3 div on the trade site, 22 Dec"],
          buy: [{ label: "400+ Guard", q: { type: "Ruby Charm", stats: [{ type: "and", filters: [st("explicit.stat_2676834156", { min: 400 })] }] } }] },
        { id: "rg-magnum", icon: "", art: RG_ART.fireflower, name: "Fireflower +4 with Magnum Opus already on it", kind: "unique", cost: "~9 div", div: 9,
          what: "Magnum Opus gives charms 100% more effect for each empty charm slot. Going straight for this one saves buying a plain +4 first.",
          buy: [{ label: "+4 with Magnum Opus", q: uq("Fireflower", "Solar Amulet", st("explicit.stat_599749213", { min: 4 }), st("enchant.stat_2954116742|39568")) }] },
        { id: "rg-idol", icon: "", art: RG_ART.maxarius, name: "Idol of Maxarius: +1 charm slot in your body armour", kind: "currency", cost: "~47 ex", div: 0.16,
          what: "One of the 6 charm slots the Guard trick needs.", buy: inGame("Idol of Maxarius") },
      ] }, { name: "Damage and comfort", items: [
        { id: "rg-flux", icon: "", art: RG_ART.flux, name: "Perfect Flux: helmet to level 20 Radiance", kind: "currency", cost: "~19 div", div: 19.2,
          what: "Use it on the level 18 helmet from level 78. The price has climbed fast this week.", buy: inGame("Perfect Flux") },
        { id: "rg-sovereign", icon: "", art: RG_ART.sovereign, name: "Pale Sovereign's Demand (jewel) with Greater Molten Affinity", kind: "unique", cost: "~52 div", div: 52,
          what: "It's part of how he stops enemy ignites hurting him.", find: "Pale Sovereign's Demand", rolls: ["Any other roll is about 17 div, but doesn't do this job"], buy: [{ label: "Greater Molten", q: uq("Pale Sovereign's Demand", "Diamond", st("explicit.stat_2541588780|1")) }] },
        { id: "rg-axe", icon: "", art: RG_ART.axe, name: "The Fall of the Axe (charm): Onslaught when slowed", kind: "unique", cost: "~4 div", div: 4,
          what: "The second charm beside the Ruby Charm. A luxury.", find: "The Fall of the Axe", buy: [{ label: "The Fall of the Axe", q: uq("The Fall of the Axe", "Silver Charm") }] },
        { id: "rg-svalinn", icon: "", art: RG_ART.svalinn, name: "Svalinn (shield): for AFK Simulacrum", kind: "unique", cost: "~76 ex", div: 0.25,
          what: "77-78% block, and its Cast on Block throws Contagion for you.", rolls: ["Low damage taken from blocked hits (his is 1%)"], find: "Svalinn", buy: [{ label: "5% or less from blocked hits", q: uq("Svalinn", "Crucible Tower Shield", st("explicit.stat_2905515354", { max: 5 })) }, { label: "any Svalinn", q: uq("Svalinn", "Crucible Tower Shield") }] },
        { id: "rg-palm", icon: "", art: RG_ART.palm, name: "Optional: Guiding Palm of the Heart (sceptre)", kind: "unique", cost: "~200 ex", div: 0.66,
          what: "Instead of Ashcaller: no more damage, but extra spirit for another aura.", find: "Guiding Palm of the Heart", buy: [{ label: "Guiding Palm of the Heart", q: uq("Guiding Palm of the Heart", "Shrine Sceptre") }] },
      ] }] },
    { id: "rg-tank", title: "The tanky Ritualist's gear", sub: "SuchFireMuchWow: 30k effective health with Ashcaller (poe.ninja, 22 Dec)",
      groups: [{ name: "What he has on top of the lists above", items: [
        { id: "rg-k-same", icon: "", name: "**Same as Core gear and Big upgrades**", kind: "normal", md: true, cost: "", div: 0,
          what: "Not counted again here: Solerai's belt, Ashcaller with 2 Greater Desert Runes, Chernobog's Pillar, Blackflame, +4 Fireflower with Magnum Opus, a 482 Guard Ruby Charm and Idol of Maxarius.",
          rolls: ["His Pale Sovereign's Demand has Greater Molten and Moderate Scorching: about 100 div. Greater Molten alone is about 52"] },
        { id: "rg-k-chest", icon: "", art: RG_ART.morior, name: "Morior Invictus (body armour): resistances and Spirit", kind: "unique", cost: "~14 div", div: 14,
          what: "With 4 sockets filled, his gives +40% to all elemental resistances and 56 Spirit. That frees up the rest of his gear.",
          rolls: ["Must have: elemental resistances per socket, and Spirit per socket", "4 sockets", "The ~5 div ones have other lines"],
          buy: [{ label: "resistances + Spirit", q: uq("Morior Invictus", "Grand Regalia", st("explicit.stat_2593651571"), st("explicit.stat_4163415912")) }] },
        { id: "rg-k-runes", icon: "", art: RG_ART.body, name: "Perfect Body Runes: 2 in the chest, 1 in the boots", kind: "currency", n: 3, cost: "~375 ex each", div: 1.25,
          what: "90 life each. Greater Body Runes give less but cost about 4 ex, so start with those.", buy: inGame("Perfect Body Rune", "Greater Body Rune") },
        { id: "rg-k-ox", icon: "", art: RG_ART.ox, name: "Ox Idols for Chernobog's Pillar", kind: "currency", n: 2, cost: "~14 ex each", div: 0.05,
          what: "30% increased block chance for the pair. Cheap defence.", buy: inGame("Ox Idol") },
        { id: "rg-k-gloves", icon: "Massive Mitts", name: "Rare gloves: ignite magnitude and life", kind: "rare", cost: "~5-10 div", div: 5,
          what: "His have 48% ignite magnitude, 30% ailment magnitude and 141 life. The closest full match listed was 150 div, so buy ignite and life first.",
          rolls: ["40%+ ignite magnitude, 100+ life", "2 sockets"],
          buy: [{ label: "ignite + life", q: { stats: [{ type: "and", filters: [st("explicit.stat_3791899485", { min: 40 }), st("explicit.stat_3299347043", { min: 100 })] }], filters: { type_filters: { filters: { category: { option: "armour.gloves" } } } } } }] },
        { id: "rg-k-katla", icon: "", art: RG_ART.katla, name: "Katla's Gloom (glove rune)", kind: "currency", cost: "~95 ex", div: 0.31,
          what: "Lets the gloves roll Decay modifiers, which is where his big ignite and ailment lines come from.", buy: inGame("Katla's Gloom") },
        { id: "rg-k-legacy", icon: "", art: RG_ART.candle, name: "Legacy of Candlemaker (glove rune)", kind: "currency", cost: "check trade", div: 0,
          what: "40% increased fire damage and doubled Flammability, so packs catch fire sooner.", warn: "It can't be taken out again once socketed.", buy: t("Legacy of Candlemaker") },
        { id: "rg-k-boots", icon: "", art: "https://cdn.poe2db.tw/image/Art/2DItems/Armours/Boots/Basetypes/BootsStr02.webp", name: "Rare boots: 30% speed, 115+ life, two resistances", kind: "rare", cost: "~2-5 chaos", div: 0.15,
          what: "Cheap, and his are nothing special. His also trigger Decompose, which is a small extra.",
          buy: [{ label: "speed + life + resistances", q: { stats: [{ type: "and", filters: [st("explicit.stat_2250533757", { min: 30 }), st("explicit.stat_3299347043", { min: 115 }), st("explicit.stat_4220027924", { min: 25 }), st("explicit.stat_1671376347", { min: 25 })] }], filters: { type_filters: { filters: { category: { option: "armour.boots" } } } } } }] },
        { id: "rg-k-rings", icon: "Gold Ring", name: "Rare rings: light radius, fire damage, cold resistance", kind: "rare", n: 2, cost: "~1 div each", div: 1,
          what: "Light radius makes Radiance bigger and stronger, and the resistances fill what's missing.",
          rolls: ["14%+ light radius, 25%+ fire damage, 20%+ cold resistance"],
          buy: [{ label: "light radius ring", q: { stats: [{ type: "and", filters: [st("explicit.stat_1263695895", { min: 14 }), st("explicit.stat_3962278098", { min: 25 }), st("explicit.stat_4220027924", { min: 20 })] }], filters: { type_filters: { filters: { category: { option: "accessory.ring" } } } } } }] },
        { id: "rg-k-golden", icon: "", art: "https://cdn.poe2db.tw/image/Art/2DItems/Charms/Basetypes/GoldenCharm.webp", name: "Golden Charm that recovers 300+ life", kind: "magic", cost: "~5-15 chaos", div: 0.35,
          what: "Heals him whenever a rare or unique enemy dies.", buy: [{ label: "300+ life", q: { type: "Golden Charm", stats: [{ type: "and", filters: [st("explicit.stat_2365392475", { min: 300 })] }] } }] },
        { id: "rg-k-helm", icon: "", art: RG_ART.helm, name: "Optional: Runemastered Radiant Grief", kind: "unique", cost: "~100 ex", div: 0.33,
          what: "The same helmet with Runic Ward, which helps pay for the Scouring Flame support. His is level 19 Radiance.", buy: [{ label: "Runemastered", q: uq("Radiant Grief", "Runemastered Lace Hood") }] },
      ] }] },
    { id: "rg-dream", title: "Dream item", sub: "Not needed until juiced tier 16s",
      groups: [{ items: [
        { id: "rg-runeseeker", icon: "", art: RG_ART.runeseeker, name: "Runeseeker's Call (wand)", kind: "unique", cost: "~335 div", div: 335,
          what: "KallTorak says it's worth about 15k damage over Ashcaller, so it's a lot of money for what it adds.", find: "Runeseeker's Call", buy: [{ label: "Runeseeker's Call", q: uq("Runeseeker's Call", "Runic Fork") }] },
      ] }] },
    { id: "rg-gems", title: "Gems", sub: "Clear, bosses and utility",
      groups: [{ items: [
        { id: "rg-g-main", icon: "", name: "**Radiance (clear) and Incinerate (bosses)**", kind: "gem", md: true, cost: "", div: 0,
          what: "Walk into packs with Radiance. On bosses: fill Incinerate's fuel, hit once to blind, then one long Incinerate channel.",
          gems: [{ skill: "Radiance", sups: ["Searing Flame III", "Ignite III", "Swift Affliction II", "Fire Mastery", "Eternal Flame II"] }, { skill: "Incinerate", sups: ["Searing Flame III", "Ignite III", "Burgeon II", "Considered Casting", "Fire Attunement"] }, { skill: "Contagion", sups: [], note: "spreads ignites; bosses and Blackflame" }, { skill: "Elemental Weakness", sups: [], note: "fuels Incinerate" }] },
        { id: "rg-g-other", icon: "", name: "The other gems", kind: "gem", cost: "", div: 0, what: "From the guide's gem list.",
          gemList: ["Charged Slash", "Earthrend", "Sand Scour", "Frost Bomb", "Intimidate", "Withering Presence", "Incinerate"] },
      ] }] },
    { id: "rg-tech", title: "Boss damage and burn spread", sub: "What the top players do (poe.ninja, 22 Dec)",
      groups: [{ name: "Single target", items: [
        { id: "rg-t-links", icon: "", name: "**The Radiance links the top characters use**", kind: "gem", md: true, cost: "", div: 0,
          what: "Four of the five are the same on nearly all of them. Scouring Flame is 50% more ignite and Swift Affliction II is 30% more. The fifth is your choice: Eternal Flame II for longer burns, Wildfire for spread.",
          gems: [{ skill: "Radiance", sups: ["Scouring Flame", "Ignite III", "Swift Affliction II", "Fire Mastery", "Eternal Flame II"] }] },
        { id: "rg-t-glare", icon: "", name: "**Blazing Glare: blind first, then burn**", kind: "gem", md: true, cost: "", div: 0,
          what: "Burns on blinded enemies tick 80-100% faster, so make the boss hit you once. Elemental Focus stops the belt's own burn replacing yours.",
          gems: [{ skill: "Blazing Glare", sups: ["Elemental Focus", "Magnified Area II", "Cooldown Recovery II"] }] },
        { id: "rg-t-inc", icon: "", name: "**Incinerate for one-shots**", kind: "gem", md: true, cost: "", div: 0,
          what: "The longer one unbroken channel runs, the harder it burns. KallTorak says Xesht dies in about 5 seconds.",
          gems: [{ skill: "Incinerate", sups: ["Searing Flame III", "Ignite III", "Burgeon II", "Considered Casting"] }] },
      ] }, { name: "Spread", items: [
        { id: "rg-t-wild", icon: "", name: "**Easy: Wildfire on Radiance**", kind: "gem", md: true, cost: "", div: 0,
          what: "Burns jump to enemies within 1.5 metres every half second (patch 1.0 doubled the speed). Nothing to press.",
          warn: "Every new burn sets off Fireflower's damage to you, so Wildfire hurts more than Contagion in huge packs.",
          gems: [{ skill: "Radiance", sups: ["Wildfire"] }] },
        { id: "rg-t-cont", icon: "", name: "**Stronger: Blackflame ring + Contagion**", kind: "gem", md: true, cost: "", div: 0,
          what: "Blackflame makes your burns chaos damage, so when an enemy with Contagion dies its burn goes to the whole pack. It skips most of Fireflower's damage to you. Svalinn can cast it for you.",
          gems: [{ skill: "Contagion", sups: ["Magnified Area II"] }] },
      ] }] },
    { id: "rg-tree", title: "Key passives and ascendancy", sub: "What makes it work",
      groups: [{ items: [
        { id: "rg-asc", icon: "", name: "**Ritualist: Unfurled Finger and Mystic Attunement**", kind: "normal", md: true, cost: "", div: 0,
          what: "A third ring slot, and 25% more from rings and amulets." },
        { id: "rg-nodes", icon: "", name: "**Unwavering Stance, Self-Immolation, Molten Carapace, Devotion to the King, Intricate Sigils**", kind: "normal", md: true, cost: "", div: 0,
          what: "No light stuns while channelling Incinerate; ignite immunity (Self-Immolation + Molten Carapace); an extra charm slot." },
      ] }] },
    { id: "rg-watch", title: "If something goes wrong", sub: "KallTorak's answers (his guide, 21 Dec)",
      groups: [{ items: [
        { id: "rg-q", icon: "", name: "**Common problems and fixes**", kind: "normal", md: true, cost: "", div: 0,
          what: "The two open questions about the belt now have answers in the guide.",
          rolls: ["Radiance only burns after you get hit: a bug. Take off the belt, helmet and Fireflower, then put all three back on. It can take a couple of tries.",
            "Damage dropped with the belt on: put Elemental Focus on Blazing Glare.", "Packs are slow to catch fire: get more flammability, or swap Withering Presence for Overwhelming Presence.",
            "Avoid maps with raised ailment threshold; high monster resistance hurts too."] },
      ] }] },
  ],
};

/** PoE 2: Dreamcore's Gloomswarm Ritualist (Mobalytics, verified, work in progress, updated 18 Dec 2026). Added 19 Dec as a
 *  potential build: read from the guide page only, not checked in Path of Building, no prices yet. Endgame only. */
const GLOOMSWARM: Guide = {
  id: "gloomswarm-ritualist",
  poe2: true,
  league: "Conquerors of Wraeclast",
  classes: ["Huntress", "Ritualist"],
  name: "Potential build: Gloomswarm Ritualist (Dreamcore)",
  intro: "Huntress → Ritualist, endgame only. Queen's Procession turns Sprint into a lasting skill that hits everything near " +
    "you and hurts you a little. Each self-hit sets off Gloomform's Shadow Illusion for area damage, so you mostly just sprint. " +
    "With Devotion to the King, heavy stuns can't stop you and monster hits don't break the sprint. Pounce high-life enemies to " +
    "freeze them and get both buffs. Good: huge clear, strong single target with buffs up. Bad: running into walls stops the " +
    "sprint, and you're squishy when you're not sprinting.",
  source: "Dreamcore, Mobalytics '[1.0] Gloomswarm Ritualist' (verified, marked work in progress, updated 18 Dec 2026): " +
    "mobalytics.gg/poe-2/builds/gloomswarm-ritualist. Saved as a potential build; not checked in Path of Building and no " +
    "prices yet. Open it on My build (Add guide) for the tree once the writer finishes it.",
  phases: [
    { id: "gs-unlock", title: "Unlock Devotion to the King", sub: "The build doesn't work without it",
      groups: [{ name: "In order", items: [
        { id: "gs-ritual", icon: "", name: "**Finish the endgame Ritual quest line and kill the quest Bodach**", kind: "normal", md: true, cost: "", div: 0,
          what: "Levelling has nothing special: just take the Two Weapon Set passive points from quests." },
        { id: "gs-rites", icon: "", name: "**Take Mysterious Rites on the Ritual atlas tree**", kind: "normal", md: true, cost: "", div: 0,
          what: "8% chance of a Queen's Ritual in your maps." },
        { id: "gs-queen", icon: "", name: "**Kill the Queen of the Mists, then Ritual Sacrifice her corpse**", kind: "normal", md: true, cost: "", div: 0,
          what: "That gives Devotion to the King: no heavy stuns while sprinting, and hits don't stop the sprint." },
      ] }] },
    { id: "gs-gear", title: "Core gear", sub: "From the guide's gear list", base: true,
      groups: [{ items: [
        { id: "gs-fell", icon: "", name: "Fellflight (amulet): Feral, and Power Charges while sprinting", kind: "unique", cost: "see trade", div: 0,
          what: "Feral lets Primal skills work with martial melee weapons.", find: "Fellflight", buy: t("Fellflight") },
        { id: "gs-winters", icon: "", art: CHAYULA_ART.winters, name: "Winter's Bite (dagger): Opening Blows always freeze", kind: "unique", cost: "see trade", div: 0,
          what: "The freeze sets off Freezing Mark.", find: "Winter's Bite", buy: [{ label: "Winter's Bite", q: uq("Winter's Bite", "Glass Shank") }] },
        { id: "gs-arvil", icon: "", name: "Arvil's Wheel: long skill effect duration on weapon set 2", kind: "unique", cost: "see trade", div: 0,
          what: "For the second weapon set.", find: "Arvil's Wheel", buy: t("Arvil's Wheel") },
        { id: "gs-block", icon: "", name: "Chernobog's Pillar (shield) + Legionstride (boots): block cap while sprinting", kind: "unique", cost: "see trade", div: 0,
          what: "Plus extra fire damage.", buy: [...t("Chernobog's Pillar"), ...t("Legionstride")] },
        { id: "gs-armour", icon: "", name: "Gathering Gloom (body), Nightscale (gloves), The Vertex (helmet)", kind: "unique", cost: "see trade", div: 0,
          what: "The rest of the guide's uniques.", buy: [...t("Gathering Gloom"), ...t("Nightscale"), ...t("The Vertex")] },
        { id: "gs-speed", icon: "", name: "**Speed: Carved Tenacity and Rune of the Hunt**", kind: "normal", md: true, cost: "see trade", div: 0,
          what: "Listed in the guide for speed.", buy: inGame("Carved Tenacity", "Rune of the Hunt") },
      ] }] },
    { id: "gs-gems", title: "Gems", sub: "Sprint does the work",
      groups: [{ items: [
        { id: "gs-g-main", icon: "", name: "**Queen's Procession (the sprint)**", kind: "gem", md: true, cost: "", div: 0,
          what: "The guide links it with Cooldown Recovery, Area, Culling Strike, Life on Cull and more (see the guide for the full list).",
          gems: [{ skill: "Queen's Procession", sups: [] }, { skill: "Shadow Illusion", sups: [], note: "fires off your self-hits" }, { skill: "Pounce", sups: [], note: "high-life enemies: freeze + both buffs" }] },
        { id: "gs-g-other", icon: "", name: "The other gems", kind: "gem", cost: "", div: 0, what: "From the guide's gem list.",
          gemList: ["Ritual Sacrifice", "Siren's Scales", "Rend", "Freezing Mark", "Remnants of Kalguur", "Whispers of the Damned", "Herald of Ice", "Parry", "Raise Shield", "Overwhelming Presence"] },
      ] }] },
    { id: "gs-watch", title: "Before you commit", sub: "Things to know (19 Dec)",
      groups: [{ items: [
        { id: "gs-q", icon: "", name: "**Check these first**", kind: "normal", md: true, cost: "", div: 0,
          what: "The guide is unfinished: no readable passive tree yet.",
          rolls: ["Endgame only: you need the Ritual quest line and a Queen's Ritual drop (8% per map) before it works.", "A commenter hopes the trick isn't removed as an unintended interaction, so a patch could kill it."],
          warn: "Don't buy the expensive pieces until you have Devotion to the King and the writer has finished the tree." },
      ] }] },
  ],
};

/** PoE 2: BigWingz's Immortal Squire Knight (video VR8RbBdIR9c, 24 Dec 2026). Added 25 Dec from his video transcript, his live
 *  character (poe.ninja, slayk0r-2714 / Slay_nerfed), the levelling comment under the video, and Ruetoo's and Jorgen's Squire
 *  guides (Mobalytics stages). Prices: poe.ninja 25 Dec 2026 (1 div = 311 ex = 24.7 chaos). Not checked in Path of Building. */
export const SQ_ART = {
  caelyn: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvV2luZ3NPZkNhZWx5biIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/287705f3ec/WingsOfCaelyn.png",
  northpaw: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9Ob3J0aHBhdyIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/14ac29a0a2/Northpaw.png",
  loch: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9Mb2NodG9uaWFsQ2FyZXNzIiwidyI6MiwiaCI6Miwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/3136a23eaa/LochtonialCaress.png",
  rondel: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQW11bGV0cy9VbmlxdWVzL1JvbmRlbE9mRnJhZ2lsaXR5IiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/156889f601/RondelOfFragility.png",
  thunder: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL1RodW5kZXJvdXNTaWxlbmNlIiwidyI6MiwiaCI6Miwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/3b1b1d732d/ThunderousSilence.png",
  polcirkeln: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvVW5pcXVlcy9Qb2xjaXJrZWxuIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/dc74bcffd7/Polcirkeln.png",
  hymn: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9Ud29IYW5kTWFjZXMvVW5pcXVlcy9Icmltbm9yc0h5bW4iLCJ3IjoyLCJoIjo0LCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/d37a6c8bd3/HrimnorsHymn.png",
  thrill: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvVGhyaWxsc3RlZWwiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/5356ecced3/Thrillsteel.png",
  jarn: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9KYXJuZ3JlaXByIiwidyI6MiwiaCI6Miwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/17f7200860/Jarngreipr.png",
  wanderer: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL1RoZVdhbmRlcmVyIiwidyI6MiwiaCI6Mywic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/eb6998ee41/TheWanderer.png",
  bluetongue: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9PbmVIYW5kU3dvcmRzL1VuaXF1ZXMvQmx1ZXRvbmd1ZSIsInciOjIsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/3fdac0787b/Bluetongue.png",
  saitha: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9PbmVIYW5kU3BlYXJzL1VuaXF1ZXMvU2FpdGhhc1NwZWFyIiwidyI6MSwiaCI6NCwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/6f2b36d0bc/SaithasSpear.png",
  agnar: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9Ud29IYW5kU3dvcmRzL1VuaXF1ZS9BZ25hciIsInciOjIsImgiOjQsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/3fc3ec385a/Agnar.png",
  brutus: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9PbmVIYW5kTWFjZXMvVW5pcXVlcy9CcnV0dXNMZWFkU3ByaW5rbGVyIiwidyI6MiwiaCI6Mywic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/ed0bbac0eb/BrutusLeadSprinkler.png",
  greentusk: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9PbmVIYW5kU3dvcmRzL1VuaXF1ZXMvR3JlZW50dXNrIiwidyI6MiwiaCI6Mywic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/05c75a3f37/Greentusk.png",
  redbeak: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9PbmVIYW5kV2VhcG9ucy9PbmVIYW5kU3dvcmRzL1VuaXF1ZXMvUmVkYmVhayIsInciOjIsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/33c430b8b4/Redbeak.png",
  duality: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9XYXJTdGF2ZXMvVW5pcXVlcy9TdGpvcnZhciIsInciOjIsImgiOjQsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/7c25a683fd/Stjorvar.png",
  shyaba: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9Ud29IYW5kTWFjZXMvVW5pcXVlcy9TaHlhYmEiLCJ3IjoyLCJoIjo0LCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/1404d3a5d3/Shyaba.png",
  quecholli: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9Ud29IYW5kTWFjZXMvVW5pcXVlcy9RdWVjaG9sbGkiLCJ3IjoyLCJoIjo0LCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/c44eb52be2/Quecholli.png",
  trephina: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvV2VhcG9ucy9Ud29IYW5kV2VhcG9ucy9Ud29IYW5kTWFjZXMvVW5pcXVlcy9UcmVwaGluYSIsInciOjIsImgiOjQsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/9dacdb0705/Trephina.png",
  reach: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9EYXJrcmVhY2giLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/417d2f3127/Darkreach.png",
  fallen: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL0ZhbGxlbkZvcm1hdGlvbiIsInciOjIsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/4931f395c5/FallenFormation.png",
  monarch: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvVGhlSGFsbG93ZWRNb25hcmNoIiwidyI6MiwiaCI6Miwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/46c9baf4db/TheHallowedMonarch.png",
  irongrasp: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL0lyb25ncmFzcCIsInciOjIsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/5663299fb2/Irongrasp.png",
  crown: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvQ3Jvd25PZkV5ZXMiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/27fa23fd11/CrownOfEyes.png",
  trample: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL1RyYW1wbGV0b2UiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/eed7a02130/Trampletoe.png",
  aegis: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvT2ZmaGFuZC9TaGllbGRzL1VuaXF1ZXMvQWVnaXNBdXJvcmEiLCJ3IjoyLCJoIjozLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/77669e466b/AegisAurora.png",
  goldrim: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvR29sZHJpbSIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/0e0b09916b/Goldrim.png",
  roots: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL0thb21zUm9vdHMiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/f6ec930151/KaomsRoots.png",
  leer: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvTGVlcmNhc3QiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/7bddf9699d/Leercast.png",
  titanrot: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL1RpdGFucm90Q2F0YXBocmFjdCIsInciOjIsImgiOjMsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/488faa86b6/TitanrotCataphract.png",
  geofri: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL0dlb2ZyaXNTYW5jdHVhcnkiLCJ3IjoyLCJoIjozLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/a6b93c135c/GeofrisSanctuary.png",
  wulf: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvT2ZmaGFuZC9TaGllbGRzL1VuaXF1ZXMvV3VsZnNiYW5lIiwidyI6MiwiaCI6NCwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/651230662e/Wulfsbane.png",
  mageblood: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQmVsdHMvVW5pcXVlcy9NYWdlYmxvb2QiLCJ3IjoyLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/79ac3ce7d3/Mageblood.png",
  kalandra: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvUmluZ3MvTWlycm9yUmluZyIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIiLCJkdXBsaWNhdGVkIjp0cnVlfV0/ec1c789fca/MirrorRing.png",
  astra: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQW11bGV0cy9VbmlxdWVzL0FzdHJhbWVudGlzIiwidyI6MSwiaCI6MSwic2NhbGUiOjEsInJlYWxtIjoicG9lMiJ9XQ/541d1c98f9/Astramentis.png",
  meginord: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQmVsdHMvVW5pcXVlcy9NZWdpbm9yZHNHaXJkbGUiLCJ3IjoyLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/2feba3dafb/MeginordsGirdle.png",
  utopia: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQ2hhcm1zL1VuaXF1ZXMvU3RvbmVVbmlxdWVDaGFybSIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/6624d23611/StoneUniqueCharm.png",
  rite: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQ2hhcm1zL1VuaXF1ZXMvR29sZGVuVW5pcXVlQ2hhcm0iLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/f76038bf1c/GoldenUniqueCharm.png",
  pale: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL1VuaXF1ZXMvQ29ucXVlcm9yc0RlbWFuZCIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/3588dd97d7/ConquerorsDemand.png",
  dark: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL1NhbmN0dW1KZXdlbCIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/95cd807e91/SanctumJewel.png",
  megalo: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL0RlbGlyaXVtSmV3ZWwiLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/d1d171dc8b/DeliriumJewel.png",
  tragedy: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL0V4cGVkaXRpb25KZXdlbCIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/8356e82d27/ExpeditionJewel.png",
  crucible: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvSmV3ZWxzL1VuaXF1ZXMvVml2aXNlY3Rpb24iLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/a97d64a80f/Vivisection.png",
  lavianga: P2ART + "WzksMTQseyJmIjoiMkRJdGVtcy9GbGFza3MvVW5pcXVlcy9MYXZpYW5nYXNTcGlyaXQiLCJ3IjoxLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIiwibGV2ZWwiOjF9XQ/ef79cd6b0d/LaviangasSpirit.png",
};
/** Trade codes: Strength, life, movement speed, fire, cold and lightning resistance, "Allies in your Presence" damage and attack speed. */
const SQ = { str: "explicit.stat_4080418644", life: "explicit.stat_3299347043", speed: "explicit.stat_2250533757", fire: "explicit.stat_3372524247",
  cold: "explicit.stat_4220027924", light: "explicit.stat_1671376347", allyDmg: "explicit.stat_1798257884", allySpeed: "explicit.stat_1998951374", chill: "explicit.stat_3510243006" };
/** The Squire Knight's gems by stage, for the Gems view. His sockets: three until 64, a fourth then, a fifth at 90. */
const SQ_STAFF: GemLink = { skill: "Summon Squire", on: "Your Squire, holding a quarterstaff", sups: ["Whirling Assault", "Tempest Bell", "Feeding Frenzy II", "Ancestral Call II", "Vorana's Siege"], from: { "Ancestral Call II": 64, "Vorana's Siege": 90 },
  note: "If the game crashes, take Ancestral Call II out: another player had that." };
const SQ_MACES: GemLink = { skill: "Summon Squire", on: "Your Squire, holding two Brutus' Lead Sprinklers", sups: ["Sunder", "Molten Forge", "Rage III", "Rapid Attacks II", "Fire Attunement"], from: { "Rapid Attacks II": 64, "Fire Attunement": 90 } };
const SQ_LINK: GemLink = { skill: "Holyflame Link", on: "You, from The Hallowed Monarch", sups: ["Efficiency II", "Rapid Casting II", "Fire Mastery"], note: "Cast it on the Squire at the start of every map. If he stops doing damage, cast it again." };
const SQ_LEGACY: GemLink = { skill: "Enduring Legacy", on: "You, from The Fallen Formation", sups: ["Dread Banner", "Defiance Banner", "War Banner", "Expanse"], note: "Keeps all three banners up by itself." };
const SQ_YOU: GemLink[] = [{ skill: "War Banner", on: "You, on tougher packs", sups: ["Prolonged Duration II", "Magnified Area II"] }, { skill: "Resonating Shield", on: "You, in trouble or on bosses", sups: ["Rapid Attacks II", "Rage III", "Steadfast II"] },
  { skill: "Blasphemy", on: "You, always on", sups: ["Elemental Weakness", "Magnified Area II"] }];
const SQ_BLADE: GemLink = { skill: "Honourbound Blade", on: "You, by itself", sups: ["Magnified Area II", "Armour Implosion", "Maim"] };
const SQ_SAFE: GemLink[] = [{ skill: "Barkskin", sups: ["Prolonged Duration II"] }, { skill: "Magma Barrier", sups: ["Charge Profusion II"] }, { skill: "Charge Regulation", sups: [] }];
const SQ_AGNAR: GemLink[] = [{ skill: "Summon Squire", on: "Your Squire, with Quecholli", sups: ["Earthshatter", "Infernal Cry", "Skittering Stone II"] },
  { skill: "Engage", on: "You, weapon set 2", sups: ["Rapid Attacks II", "Ancestral Advantage", "Ancestral Call II", "Charge Profusion II"] }, { skill: "Eviscerate", on: "You, weapon set 1", sups: ["Elemental Armament II", "Ice Bite II", "Close Combat II", "Heightened Charges"] },
  { skill: "Herald of Ice", sups: ["Cold Mastery", "Embitter", "Elemental Armament II", "Magnified Area II"] }, { skill: "Freezing Mark", sups: ["Charged Mark", "Mark of Siphoning II", "Eternal Mark", "Prolonged Duration II"] },
  { skill: "Infernal Cry", sups: ["Tireless", "Raging Cry"] }, { skill: "Honourbound Blade", sups: ["Magnified Area II", "Elemental Armament II"] }];

const SQUIRE_KNIGHT: Guide = {
  id: "immortal-squire-knight",
  poe2: true,
  league: "Conquerors of Wraeclast",
  classes: ["Duelist", "Knight"],
  name: "Immortal Squire Knight (BigWingz): twink to endgame",
  intro: "Duelist → Knight. Your Squire does the killing and you just walk around: no buttons in maps. You stack Strength, because he " +
    "gets yours on top of his own. BigWingz's finished version blocks its way to near-immortal, wears both Mageblood and the Headhunter effect, " +
    "and carries 200+ item rarity. Good: truly hands-off, very tanky, cheap from about level 46. Bad: the finished version is hundreds of " +
    "divines, the Squire can be slow to pick targets, and until about 46 you do most of the fighting yourself.",
  source: "BigWingz, 'The Immortal Squire Knight, 0 Button Rarity stacking Build in 1.0' (24 Dec 2026, youtu.be/VR8RbBdIR9c), his live character " +
    "Slay_nerfed (poe.ninja, 25 Dec), and the levelling comment under the video. Levelling gems and passives: Jorgen's Strength Stacking Squire Knight and " +
    "Ruetoo's Whirling Assault Squire (Mobalytics). Levelling: Lazy Exile, youtube tArQYkF1HcE and mobalytics.gg/poe-2/builds/lazy-exile-duelist-alt-leveling; Cscoleslaw, youtube zq2U8Cy3Dp4; Thunderstep: ExileAtlas, youtube UcBfWHlxtgU; Redviles, mobalytics.gg/poe-2/builds/redviles-twink-campaign-setup; Palsteron, maxroll.gg/poe2/planner/s12e2402 (video JGaysvDCncw, 15 Dec); UncleJay, mobalytics.gg/poe-2/profile/unclejay/builds/best-twink-leveling-build-to-beat-campaign-in-patch-1-0-0-button-facebreaker-into-radiant-grief-duelist. Prices are poe.ninja's on 25 Dec 2026 (1 div = 311 ex = 24.7 chaos). Not checked in Path of Building.",
  introLines: ["- Nothing here has been run through Path of Building.","- It isn't zero buttons until about level 46: before that you fight with Charged Slash","- The video shows a character with 700+ divines of gear on. The Brutus version is the one you'd actually be playing","- The Squire sometimes lags behind or picks odd targets","- Cutedog plays a life version of the same thing (Megatron, level 97): faster, but far squishier"],
  // The same eight stages as the guide in My build (squireGuide.ts), so they match (25 Dec 2026, pick A of mockups/my-build-looks-2).
  // Passives are only in My build: "we have a full passive tree".
  numbered: true,
  phases: [
    { id: "sq-plan", title: "The plan", sub: "Read this first, then buy the twink gear in one go",
      groups: [{ items: [
        { id: "sq-p-1", icon: "", name: "**1. Before you start: buy stages 1 to 3 in one go** (~6 div)", kind: "normal", md: true, cost: "", div: 0,
          what: "Do it on your main and hand it over through the stash.", rolls: ["That's about 3 for Agnar (you can sell it after), 2 for the trial carry, and under 1 for the rest", "The Squire's set for after the campaign is about 4 more, and can wait"] },
        { id: "sq-p-2", icon: "", name: "**2. Levels 1 to 40: you fight, with Agnar**", kind: "normal", md: true, cost: "", div: 0, what: "Two Redbeaks until 9, then Agnar: all in stage 1. The trees and gems for every step are in My build, on the Immortal Squire card." },
        { id: "sq-p-3", icon: "", name: "**3. Level 20: buy the carry and get the Squire**", kind: "normal", md: true, cost: "", div: 0, what: "All 8 points at once. Hand him a big two-handed mace. At 41 you change to Engage and Eviscerate, with two Greentusks in weapon set 2." },
        { id: "sq-p-4", icon: "", name: "**4. Campaign done: give him two Brutus' Lead Sprinklers**", kind: "normal", md: true, cost: "", div: 0, what: "Swords off, sceptre and shield on, Strength everywhere. From here he does the killing. You can do this from 46 or 47 if Agnar slows down." },
        { id: "sq-p-5", icon: "", name: "**5. Early maps: Hallowed Monarch, Aegis Aurora, Geofri's Sanctuary**", kind: "normal", md: true, cost: "", div: 0, what: "Cheap, very tanky, and good for normal maps." },
        { id: "sq-p-6", icon: "", name: "**6. Save for The Fallen Formation, then BigWingz's immortal version**", kind: "normal", md: true, cost: "", div: 0, what: "The end goal. Buy it one piece at a time, in the order listed." },
      ] }] },
    { id: "sq-early", title: "Levels 1 to 19", sub: "You do the fighting, with Agnar",
      note: "Lazy Exile did the whole campaign this way on a Sorceress on 22 Dec, and has a Duelist version. Everything here is in the order you put it on. The tree for each step is in My build, on the Immortal Squire card.",
      groups: [{ name: "Buy before you make the character", items: [
        { id: "sq-f-sup", icon: "Uncut Support Gem (Level 5)", name: "Uncut Support Gems, level 5: about 16", kind: "gem", cost: "~6 ex each", div: 0.28,
          what: "Support gems need no level, only attributes, so your skills have their best supports from Act 1. You need about 10 more at 41.", buy: inGame("Uncut Support Gem (Level 5)") },
        { id: "sq-e-orb", icon: "Greater Jeweller's Orb", name: "Greater Jeweller's Orbs: four supports on a skill", kind: "currency", n: 2, cost: "~2 ex each", div: 0.007,
          what: "One each for Bloodied Blade and Charged Slash. Two more at 41, for Engage and Eviscerate. He never needed Perfect ones.", buy: inGame("Greater Jeweller's Orb") },
        { id: "sq-e-honed", icon: "Surefooted Sigil", name: "Honed Blade on your Surefooted Sigil: 50% increased damage to rares and bosses", kind: "currency", cost: "check trade", div: 0,
          what: "Cheap, and three different guides use it. Put it on with emotions, or buy a Sigil that has it.", buy: [{ label: "Sigil with Honed Blade on it", q: uq("Surefooted Sigil", "Jade Amulet", st("enchant.stat_2954116742|53150")) }] },
        { id: "sq-e-spirit", icon: "Uncut Spirit Gem (Level 4)", name: "Uncut Spirit Gem, level 4 or higher, for Herald of Ice", kind: "gem", cost: "~30 ex", div: 0.1,
          what: "Goes in with your first 30 spirit, at about level 10.", buy: inGame("Uncut Spirit Gem (Level 4)") },
      ] }, { name: "Your gear for levels 1 to 19, in the order you put it on", items: [
        { id: "sq-e-step", icon: "", art: CHAYULA_ART.seven, name: "Seven-League Step (boots): 40% movement speed", kind: "unique", cost: "~1 div", div: 0.97,
          what: "The biggest speed boost there is while you level.", find: "Seven-League Step", buy: [{ label: "Seven-League Step", q: uq("Seven-League Step", "Featherweight Boots") }] },
        { id: "sq-e-tabula", icon: "", art: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL1RhYnVsYVJhc2EiLCJ3IjoyLCJoIjozLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/8b21a046ec/TabulaRasa.png", name: "Tabula Rasa (body armour): 6 jewel sockets", kind: "unique", cost: "~0.7 div (17 Dec)", div: 0.68,
          what: "The most damage you can wear this early, once its six jewels are in.", find: "Tabula Rasa", buy: [{ label: "Tabula Rasa", q: uq("Tabula Rasa", "Garment") }] },
        { id: "sq-e-jewel", icon: "Emerald", name: "Emeralds for the Tabula: attack speed and movement speed", kind: "rare", n: 6, cost: "check trade", div: 0.02,
          what: "The green jewels, one for each socket. The best rolls work from level 1.",
          rolls: ["Must have: (2-4)% attack speed and (1-2)% movement speed", "Best extra: (8-12)% attack damage"],
          buy: [{ label: "Speed jewel", q: { type: "Emerald", stats: [{ type: "and", filters: [{ id: "explicit.stat_681332047" }, { id: "explicit.stat_2250533757" }] }] } },
            { label: "Plus attack damage", q: { type: "Emerald", stats: [{ type: "and", filters: [{ id: "explicit.stat_681332047" }, { id: "explicit.stat_2250533757" }, { id: "explicit.stat_2843214518" }] }] } }] },
        { id: "sq-e-fox", icon: "", art: CHAYULA_ART.foxshade, name: "Foxshade (body armour, optional): 20% faster while your life is full", kind: "unique", cost: "~1 ex", div: 0,
          what: "In place of Tabula Rasa. Agnar's leech keeps you full. The Tabula gives more damage.", find: "Foxshade", buy: [{ label: "Foxshade", q: uq("Foxshade", "Quilted Vest") }] },
        { id: "sq-e-red", icon: "", art: SQ_ART.redbeak, name: "Redbeak (sword): one in each hand until 9", kind: "unique", n: 2, cost: "~1 ex each", div: 0.0034,
          what: "No level needed, and it adds 13-24 damage to a sword you wear at level 1.", find: "Redbeak", buy: [{ label: "Redbeak", q: uq("Redbeak", "Shortsword") }] },
        { id: "sq-g-caelyn", icon: "", art: SQ_ART.caelyn, name: "Wings of Caelyn (helmet), from 1 until Greymake at 5", kind: "unique", cost: "~1 ex", div: 0.0033,
          what: "Rage on every hit, and 20-30 Dexterity.", find: "Wings of Caelyn", buy: [{ label: "Wings of Caelyn", q: uq("Wings of Caelyn", "Rusted Greathelm") }] },
        { id: "sq-g-north", icon: "", art: SQ_ART.northpaw, name: "Northpaw (gloves), from 1 to 6", kind: "unique", cost: "~1 ex", div: 0.0033,
          what: "Extra damage on every hit.", find: "Northpaw", buy: [{ label: "Northpaw", q: uq("Northpaw", "Suede Bracers") }] },
        { id: "sq-e-black", icon: "", art: RG_ART.blackheart, name: "Blackheart (rings): one comes off at 12, the other at 40", kind: "unique", n: 2, cost: "~5 ex each", div: 0.017,
          what: "No level needed.", find: "Blackheart", buy: [{ label: "Blackheart", q: uq("Blackheart", "Iron Ring") }] },
        { id: "sq-e-braid", icon: "", art: RG_ART.braid, name: "Midnight Braid (belt): resistances and mana", kind: "unique", cost: "~1 ex", div: 0.0034,
          what: "Half the damage you take comes back as mana. On for the whole campaign.", find: "Midnight Braid", buy: [{ label: "Midnight Braid", q: uq("Midnight Braid", "Linen Belt") }] },
        { id: "sq-e-grey", icon: "", art: RG_ART.greymake, name: "Greymake (helmet): 30-50 of every attribute, from 5 to 26", kind: "unique", cost: "~100 ex", div: 0.33,
          what: "Lets you fit the good support gems early. It shrinks by 1 per level, so Thrillsteel takes over at 27. Sell it then.", rolls: ["To save money: Goldrim from level 10 instead (~13 ex)"], find: "Greymake",
          buy: [{ label: "Greymake", q: uq("Greymake", "Brimmed Helm") }, { label: "Goldrim", q: uq("Goldrim", "Felt Cap") }] },
        { id: "sq-g-jarn", icon: "", art: SQ_ART.jarn, name: "Jarngreipr (gloves), from 6 to 16", kind: "unique", cost: "~1 ex", div: 0.0032,
          what: "Life, attack speed, and Strength covers what your swords and skills need.", find: "Jarngreipr", buy: [{ label: "Jarngreipr", q: uq("Jarngreipr", "Ringmail Gauntlets") }] },
        { id: "sq-e-sure", icon: "", art: RG_ART.surefooted, name: "Surefooted Sigil (amulet): life and a longer dodge roll, from 8", kind: "unique", cost: "~13 ex", div: 0.042,
          what: "On for the whole campaign, with Honed Blade on it (next row).", find: "Surefooted Sigil", buy: [{ label: "Surefooted Sigil", q: uq("Surefooted Sigil", "Jade Amulet") }] },
        { id: "sq-e-agnar", icon: "", art: SQ_ART.agnar, name: "Agnar (two-handed sword), from 9 to the end", kind: "unique", cost: "~3 div", div: 3,
          what: "2-4 to 5-7 cold damage per level. Ruetoo levelled with it too. Sell it afterwards.", rolls: ["Dearer ones roll 4 to 7 per level. Any roll is plenty for the campaign"], find: "Agnar", buy: [{ label: "Agnar", q: uq("Agnar", "Vampiric Longsword") }] },
        { id: "sq-g-pol", icon: "", art: SQ_ART.polcirkeln, name: "Polcirkeln (ring), from 12: in place of one Blackheart", kind: "unique", cost: "~1 ex", div: 0.0032,
          what: "Chilled enemies shatter, so with Herald of Ice whole packs chain-explode.", find: "Polcirkeln", buy: [{ label: "Polcirkeln", q: uq("Polcirkeln", "Sapphire Ring") }] },
        { id: "sq-g-loch", icon: "", art: SQ_ART.loch, name: "Lochtonial Caress (gloves), from 16 to the end", kind: "unique", cost: "~1 ex", div: 0.003,
          what: "10-15% faster skills. Attack speed is what makes this feel good.", find: "Lochtonial Caress", buy: [{ label: "Lochtonial Caress", q: uq("Lochtonial Caress", "Tempered Mitts") }] },
        { id: "sq-g-rondel", icon: "", art: SQ_ART.rondel, name: "Rondel of Fragility (amulet, optional), from 14", kind: "unique", cost: "~1 ex", div: 0,
          what: "10% faster skills and 20-30% increased damage, in place of Surefooted Sigil. It costs 10% of each elemental resistance.", find: "Rondel of Fragility", buy: [{ label: "Rondel of Fragility", q: uq("Rondel of Fragility", "Lunar Amulet") }] },
        { id: "sq-f-wander", icon: "", art: SQ_ART.wanderer, name: "The Wanderer (body armour, optional)", kind: "unique", cost: "~8 div", div: 0,
          what: "20% more experience early, and resistances and armour for every waypoint. You can sell it afterwards. Your Tabula Rasa does more damage.", rolls: ["One commenter says the experience made no difference after early Act 1"], find: "The Wanderer", buy: [{ label: "The Wanderer", q: uq("The Wanderer", "Leather Vest") }] },
        { id: "sq-e-stone", icon: "Stone Charm", name: "Stone Charm, from 8", kind: "magic", cost: "~1 ex", div: 0.003,
          what: "Stops you getting stunned.", buy: [{ label: "Stone Charm", q: { type: "Stone Charm" } }] },
      ] }, { name: "Gems", items: [
        { id: "sq-e-gems", icon: "", name: "**Bloodied Blade, Charged Slash, Herald of Ice**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "The two skills from the start, the herald at about 10.",
          gems: [{ skill: "Bloodied Blade", sups: ["Elemental Armament II", "Rapid Attacks II", "Cadence", "Rage III"] }, { skill: "Charged Slash", sups: ["Rapid Attacks II", "Elemental Armament II", "Cadence", "Concentrated Area"] }, { skill: "Herald of Ice", sups: ["Cold Mastery", "Embitter", "Elemental Armament II", "Magnified Area II"] }] },
      ] }, { name: "How to play", items: [
        { id: "sq-g-how", icon: "", name: "**Dash with Bloodied Blade, and hold Charged Slash while you're still dashing**", kind: "normal", md: true, cost: "", div: 0,
          what: "That hides Charged Slash's slow start.",
          rolls: ["He has Bloodied Blade on left click and Charged Slash on right click", "Bloodied Blade doesn't have to hit anything: dash into thin air and Charged Slash is ready", "Keep alternating the two. Cadence has a limit on repeating the same skill, and this way you never reach it"] },
        { id: "sq-e-12", icon: "", name: "**From 12, packs chain-explode**", kind: "normal", md: true, cost: "", div: 0,
          what: "Polcirkeln lets chilled enemies shatter, and Herald of Ice sets off the next ones." },
        { id: "sq-e-flask", icon: "", name: "**New life and mana flasks from the vendor every act**", kind: "normal", md: true, cost: "", div: 0,
          what: "Midnight Braid brings mana back when you're hit." },
      ] }] },
    { id: "sq-lab", title: "Levels 20 to 40", sub: "The Squire joins you",
      note: "He is always ONE level below you, so he can wear a level 28 mace when you're 29. For now he only helps: Agnar still does the killing.",
      groups: [{ name: "At level 20", items: [
        { id: "sq-f-carry", icon: "", name: "**Buy a fourth trial carry: all 8 points at once**", kind: "normal", md: true, cost: "~2 div", div: 2,
          what: "You skip the trials and get the Squire straight away. Take Esteemed Mentor first. Trade channel 820 (type /trade 820). You don't get this money back.", rolls: ["Palsteron saw 3 to 5 divines around 15 Dec, so check the going rate"] },
        { id: "sq-l-asc", icon: "", name: "**Esteemed Mentor gives you the Squire**", kind: "normal", md: true, cost: "", div: 0,
          what: "This is what gives you Summon Squire. Open the arrow beside the skill to see his gear slots.",
          rolls: ["He has his own attributes. Each gem in Summon Squire adds 25 of what it needs, or 50 if it needs only one: swap gems if he can't hold a weapon", "He only takes melee weapons, and only uses melee attacks, warcries and marks"] },
      ] }, { name: "Your gear for levels 20 to 40", items: [
        { id: "sq-f-thrill", icon: "", art: SQ_ART.thrill, name: "Thrillsteel (helmet), from 27: Onslaught all the time", kind: "unique", cost: "~39 ex", div: 0.125,
          what: "Faster attacks and movement. Takes over from Greymake. It needs 40 Strength.", find: "Thrillsteel", buy: [{ label: "Thrillsteel", q: uq("Thrillsteel", "Spired Greathelm") }] },
        { id: "sq-l-anti", icon: "Antidote Charm", name: "Antidote Charm, from 24", kind: "magic", cost: "~1 ex", div: 0.003,
          what: "Stops poison. It goes beside the Stone Charm once your belt has room.", buy: [{ label: "Antidote Charm", q: { type: "Antidote Charm" } }] },
        { id: "sq-l-same", icon: "", name: "**Everything else stays on**", kind: "normal", md: true, cost: "", div: 0,
          what: "Agnar, Seven-League Step, Tabula Rasa, Lochtonial Caress, Midnight Braid, Surefooted Sigil, Polcirkeln and one Blackheart." },
      ] }, { name: "The Squire's gear for levels 20 to 40", items: [
        { id: "sq-l-w1", icon: "", art: SQ_ART.trephina, name: "Trephina (two-handed mace): his first weapon", kind: "unique", cost: "~1 ex", div: 0.0033,
          what: "Big flat damage and faster attacks. Level 11.", find: "Trephina", buy: [{ label: "Trephina", q: uq("Trephina", "Forge Maul") }] },
        { id: "sq-l-s-helm", icon: "", art: SQ_ART.caelyn, name: "Wings of Caelyn (his helmet): your old one", kind: "unique", cost: "~1 ex", div: 0.0033,
          what: "Rage on every hit, so he does more damage. Only buy one if yours is gone.", find: "Wings of Caelyn", buy: [{ label: "Wings of Caelyn", q: uq("Wings of Caelyn", "Rusted Greathelm") }] },
        { id: "sq-l-s-gl", icon: "", art: SQ_ART.jarn, name: "Jarngreipr (his gloves): your old ones", kind: "unique", cost: "~1 ex", div: 0.0032,
          what: "Added damage and faster attacks. His Strength then covers the Dexterity a mace needs, which helps with Shyaba.", find: "Jarngreipr", buy: [{ label: "Jarngreipr", q: uq("Jarngreipr", "Ringmail Gauntlets") }] },
        { id: "sq-l-s-body", icon: "", art: CHAYULA_ART.foxshade, name: "Foxshade (his body armour)", kind: "unique", cost: "~1 ex", div: 0.0033,
          what: "He moves 20% faster while his life is full.", find: "Foxshade", buy: [{ label: "Foxshade", q: uq("Foxshade", "Quilted Vest") }] },
        { id: "sq-l-s-boots", icon: "Trimmed Greaves", name: "Any boots with movement speed, until Trampletoe", kind: "rare", cost: "~1 ex", div: 0.0033,
          what: "Your old pair or one off the ground will do.", buy: [{ label: "Movement speed, level 19 or lower", q: rgLow("armour.boots", 19, st("explicit.stat_2250533757", { min: 15 })) }] },
        { id: "sq-l-w2", icon: "", art: SQ_ART.shyaba, name: "Shyaba (two-handed mace): when you're 29", kind: "unique", cost: "~1 ex", div: 0.0034,
          what: "50% faster attacks and it never misses. It needs extra Dexterity, so check he can hold it.", find: "Shyaba", buy: [{ label: "Shyaba", q: uq("Shyaba", "Temple Maul") }] },
        { id: "sq-l-w3", icon: "", art: SQ_ART.quecholli, name: "Quecholli (two-handed mace): when you're 39", kind: "unique", cost: "~1 ex", div: 0.0034,
          what: "Every hit is a critical, and enemies it kills explode.", find: "Quecholli", buy: [{ label: "Quecholli", q: uq("Quecholli", "Crumbling Maul") }] },
        { id: "sq-l-tramp", icon: "", art: SQ_ART.trample, name: "Trampletoe (his boots): when you're 28", kind: "unique", cost: "~26 ex", div: 0.082,
          what: "His overkill damage hits everything nearby. He keeps these into maps.", find: "Trampletoe", buy: [{ label: "Trampletoe", q: uq("Trampletoe", "Trimmed Greaves") }] },
        { id: "sq-l-s-thrill", icon: "", art: SQ_ART.thrill, name: "A second Thrillsteel (his helmet), when you're 28: optional", kind: "unique", cost: "~39 ex", div: 0,
          what: "Onslaught all the time: he attacks and moves faster. Wings of Caelyn is fine if you'd rather save.", find: "Thrillsteel", buy: [{ label: "Thrillsteel", q: uq("Thrillsteel", "Spired Greathelm") }] },
        { id: "sq-l-rest", icon: "", name: "**That's all his slots: don't spend much here**", kind: "normal", md: true, cost: "", div: 0,
          what: "He takes 80% less damage as it is, and his real set starts when you're 46. The helmet, gloves and body armour are our own picks: BigWingz only shows his endgame gear." },
      ] }, { name: "The Squire's gems: what goes in Summon Squire", items: [
        { id: "sq-l-gems20", icon: "", name: "**Levels 20 and 21: Boneshatter and Infernal Cry**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "He uses these himself, so he needs his mace on. Both only need Strength, which helps him hold it.",
          gems: [{ skill: "Summon Squire", sups: ["Boneshatter", "Infernal Cry"] }] },
        { id: "sq-l-gems", icon: "", name: "**From 22: Earthshatter and Infernal Cry**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "Earthshatter raises a pillar and his cry shatters it. He does 20% more damage for each different skill he has used lately, so always give him two.",
          gems: [{ skill: "Summon Squire", sups: ["Earthshatter", "Infernal Cry", "Skittering Stone II"], from: { "Skittering Stone II": 36 } }],
          rolls: ["Jorgen's gems. Keep them until the campaign's done"] },
        { id: "sq-l-sock", icon: "", name: "**His sockets come with your level**", kind: "normal", md: true, cost: "", div: 0,
          what: "2 now, a third at 36, a fourth at 64 and a fifth at 90. Jeweller's Orbs don't work on it, because it comes from your ascendancy. Honourbound Blade is the same." },
      ] }, { name: "Your gems", items: [
        { id: "sq-l-mark", icon: "", name: "**Freezing Mark, from 22**", kind: "gem", md: true, cost: "uncut gem", div: 0,
          what: "Your other gems stay the same.",
          gems: [{ skill: "Freezing Mark", sups: ["Charged Mark", "Mark of Siphoning II", "Eternal Mark", "Prolonged Duration II"] }] },
        { id: "sq-l-honour", icon: "", name: "**Honourbound Blade: two supports, no button**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "Near rares and bosses it fills up, then your sword hits send out waves until it runs out. BigWingz calls this side of the ascendancy weak, so don't spend much. The supports are our own picks.",
          gems: [{ skill: "Honourbound Blade", sups: ["Magnified Area II", "Elemental Armament II"] }], warn: "Not Brutality: it halves your elemental damage, and Agnar hits with cold." },
      ] }, { name: "How to play", items: [
        { id: "sq-l-play", icon: "", name: "**Freezing Mark on bosses, then the same two buttons**", kind: "normal", md: true, cost: "", div: 0,
          what: "Agnar goes through half of a frozen enemy's cold resistance." },
        { id: "sq-l-hold", icon: "", name: "**He can't hold a weapon?**", kind: "normal", md: true, cost: "", div: 0,
          what: "Swap a gem in Summon Squire: each one adds 25 of the attribute it needs, or 50 if it needs only one." },
      ] }] },
    { id: "sq-41", title: "Levels 41 to 47", sub: "Swap to Engage and Eviscerate: bosses melt",
      note: "Still two buttons. Agnar goes in weapon set 1 and the two Greentusks in set 2, and the game swaps for you.",
      groups: [{ name: "Your gear for levels 41 to 47: have it ready by 41", items: [
        { id: "sq-e-green", icon: "", art: SQ_ART.greentusk, name: "Greentusk (sword): one in each hand of weapon set 2", kind: "unique", n: 2, cost: "~4 ex each", div: 0.013,
          what: "For Engage: they give you the frenzy charges Eviscerate spends. Keep both: Ruetoo and Cutedog still use them on bosses in the endgame.", find: "Greentusk",
          buy: [{ label: "Greentusk", q: uq("Greentusk", "Sanctuary Sword") }] },
        { id: "sq-g-gem", icon: "Uncut Skill Gem (Level 11)", name: "An uncut skill gem, level 11 or higher, for 41", kind: "gem", cost: "~2 ex", div: 0.007,
          what: "For Eviscerate. You'll likely find one near the end of Act 3.", buy: inGame("Uncut Skill Gem (Level 11)") },
        { id: "sq-g-ring", icon: "Sapphire Ring", name: "Rare ring with added damage, from 40", kind: "rare", cost: "a few chaos", div: 0.02,
          what: "In place of the last Blackheart. Fire, cold and lightning damage to attacks all count: his has about 27 in total, plus resistances.", buy: [{ label: "cold + lightning damage, level 41 or lower", q: rgLow("accessory.ring", 41, st("explicit.stat_4067062424", { min: 8 }), st("explicit.stat_1754445556", { min: 5 })) }, { label: "cold + fire damage", q: rgLow("accessory.ring", 41, st("explicit.stat_4067062424", { min: 8 }), st("explicit.stat_1573130764", { min: 5 })) }] },
      ] }, { name: "Gems", items: [
        { id: "sq-g-41", icon: "", name: "**Engage, Eviscerate and Infernal Cry**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "Herald of Ice, Freezing Mark, Honourbound Blade and the Squire's gems stay as they are.",
          gems: [{ skill: "Engage", sups: ["Rapid Attacks II", "Ancestral Advantage", "Ancestral Call II", "Charge Profusion II"] }, { skill: "Eviscerate", sups: ["Elemental Armament II", "Ice Bite II", "Close Combat II", "Heightened Charges"] }, { skill: "Infernal Cry", sups: ["Tireless", "Raging Cry"] }] },
      ] }, { name: "How to play", items: [
        { id: "sq-g-set", icon: "", name: "**Set it up once**", kind: "normal", md: true, cost: "", div: 0,
          what: "First the swords: in your inventory, click II above your weapons and put a Greentusk in each hand. Agnar stays on I. Then press G and open each skill with its arrow.",
          rolls: ["Engage: untick weapon set 1", "Eviscerate: untick weapon set 2", "Herald of Ice: leave both ticked, or it switches off when you swap", "Freezing Mark and Infernal Cry: leave both ticked"] },
        { id: "sq-g-play", icon: "", name: "**Tap Engage, then Eviscerate**", kind: "normal", md: true, cost: "", div: 0,
          what: "Engage gives you frenzy charges, Eviscerate spends them on the big hit. On bosses, use Freezing Mark and Infernal Cry first." },
        { id: "sq-g-mana", icon: "", name: "**Running out of mana?**", kind: "normal", md: true, cost: "", div: 0,
          what: "Upgrade your mana flask, and add Mana Remnants once you have 60 spirit (30 for it, 30 for Herald of Ice)." },
      ] }] },
    { id: "sq-48", title: "Level 48 to the end of the campaign", sub: "Same buttons, nothing new to wear", gems: SQ_AGNAR,
      groups: [{ name: "How to play", items: [
        { id: "sq-g-squish", icon: "", name: "**Dying near the end?**", kind: "normal", md: true, cost: "", div: 0,
          what: "It gets squishy. Swap Tabula Rasa and a unique or two for rares with life and resistances." },
        { id: "sq-48-next", icon: "", name: "**Buy the next stage's gear now**", kind: "normal", md: true, cost: "", div: 0,
          what: "It can wait in your stash. If Agnar slows down, you can switch from 46 or 47." },
      ] }] },
    { id: "sq-brutus", title: "Campaign done: the Brutus switch", sub: "He takes over the killing", gems: [SQ_MACES, ...SQ_YOU],
      note: "This is the comment's big moment: two Brutus' Lead Sprinklers, then Strength on everything. Do it when the campaign's done, or from 46 or 47 if Agnar slows down (the maces need 45 or 46, and he's one level behind you). It takes back about 61 passives, so save some gold. \"This will be sufficient until the most juiced content.\"",
      groups: [{ name: "The Squire's gear for the switch", items: [
        { id: "sq-b-brutus", icon: "", art: SQ_ART.brutus, name: "Brutus' Lead Sprinkler (mace): one in each of his hands", kind: "unique", n: 2, cost: "~200 ex each", div: 0.65,
          what: "5 to 10 extra fire damage for every 25 Strength, on each one. With 500 Strength that's 100 to 200 added damage a hit, per mace.",
          warn: "Jorgen says the Molten Shower part does not work for the Squire. The added fire damage is what you buy it for.", find: "Brutus' Lead Sprinkler",
          buy: [{ label: "Brutus' Lead Sprinkler", q: uq("Brutus' Lead Sprinkler", "Morning Star") }] },
        { id: "sq-b-iron", icon: "", art: SQ_ART.irongrasp, name: "Irongrasp (his body armour): +100 Strength", kind: "unique", cost: "~4 chaos", div: 0.16,
          what: "Its Iron Will turns Strength into spell damage, and Crown of Eyes turns that into attack damage. They only work together.", rolls: ["100 Strength is the normal amount. Corrupted ones run from about 78 to 119, so check that line", "100 is fine: about 4 chaos. 112 costs about 25 chaos, 118 about 90", "Level 45: he can wear it when you're 46"], find: "Irongrasp",
          buy: [{ label: "100+ Strength", q: uq("Irongrasp", "Knight Armour", st(SQ.str, { min: 100 })) }, { label: "112+ Strength", q: uq("Irongrasp", "Knight Armour", st(SQ.str, { min: 112 })) }] },
        { id: "sq-b-crown", icon: "", art: SQ_ART.crown, name: "Crown of Eyes (his helmet)", kind: "unique", cost: "~64 ex", div: 0.205,
          what: "The other half of the Irongrasp trick. He keeps both forever: every Squire player I checked uses them.", find: "Crown of Eyes", buy: [{ label: "Crown of Eyes", q: uq("Crown of Eyes", "Vermeil Circlet") }] },
        { id: "sq-b-gloves", icon: "Titan Mitts", name: "Rare gloves for him: +2 to melee skills", kind: "rare", cost: "~5-20 ex", div: 0.04,
          what: "Strength or attack speed on top if you can. Trampletoe stays on his feet.", buy: [{ label: "+2 melee skills", q: rareQ("armour.gloves", st("explicit.stat_9187492", { min: 2 })) }] },
        { id: "sq-b-rune", icon: "Greater Robust Rune", name: "Greater Robust Runes: Strength in every socket he has", kind: "currency", n: 3, cost: "~6 ex each", div: 0.021,
          what: "In Irongrasp, Crown of Eyes and Trampletoe. Do your own gear too.", buy: inGame("Greater Robust Rune") },
      ] }, { name: "Your gear for the switch: Strength on everything", items: [
        { id: "sq-b-scept", icon: "Shrine Sceptre", name: "Rare sceptre: allies in your Presence deal increased damage", kind: "rare", cost: "~5-30 ex", div: 0.05,
          what: "Your swords come off now. Your weapon's only job is to buff him.", rolls: ["Attack speed for allies, then Spirit, are the next best lines"],
          buy: [{ label: "ally damage 60%+", q: rareQ("weapon.sceptre", st(SQ.allyDmg, { min: 60 })) }, { label: "ally damage + attack speed", q: rareQ("weapon.sceptre", st(SQ.allyDmg, { min: 50 }), st(SQ.allySpeed, { min: 8 })) }] },
        { id: "sq-b-shield", icon: "Bulwark Tower Shield", name: "Rare shield: Strength, life, a resistance (until 61)", kind: "rare", cost: "~2-10 ex", div: 0.02,
          what: "", buy: [{ label: "Strength + life, level 60 or lower", q: rgLow("armour.shield", 60, st(SQ.str, { min: 15 }), st(SQ.life, { min: 60 })) }] },
        { id: "sq-l-titan", icon: "", art: SQ_ART.titanrot, name: "Titanrot Cataphract (body armour): 15-30% more Strength", kind: "unique", cost: "~1 ex", div: 0.003,
          what: "Huge armour, and it makes all your other Strength bigger.", warn: "You get no life regeneration with it on, so lean on your life flask.", find: "Titanrot Cataphract", buy: [{ label: "Titanrot", q: uq("Titanrot Cataphract", "Maraketh Cuirass") }] },
        { id: "sq-l-astra", icon: "", art: SQ_ART.astra, name: "Astramentis (amulet): 55-100 of every attribute", kind: "unique", cost: "~1.3 div", div: 1.3,
          what: "Buy it once: Ruetoo, Jorgen and Cutedog all still wear it in the endgame.", find: "Astramentis", buy: [{ label: "Astramentis", q: uq("Astramentis", "Stellar Amulet") }] },
        { id: "sq-l-helm", icon: "", art: SQ_ART.leer, name: "Leer Cast (helmet): 50% increased damage for the Squire, until your resistances need a rare", kind: "unique", cost: "~1 ex", div: 0.0033,
          what: "It cuts your own damage by 25%, which doesn't matter once he does the killing.", rolls: ["It adds to his other increased damage, so it's worth most early on"], find: "Leer Cast",
          buy: [{ label: "Leer Cast", q: uq("Leer Cast", "Hooded Mask") }, { label: "Goldrim", q: uq("Goldrim", "Felt Cap") }] },
        { id: "sq-l-megi", icon: "", art: SQ_ART.meginord, name: "Meginord's Girdle (belt): 40-50 Strength", kind: "unique", cost: "~1 ex", div: 0.0034,
          what: "Swaps in for Midnight Braid.", find: "Meginord's Girdle", buy: [{ label: "Meginord's Girdle", q: uq("Meginord's Girdle", "Rawhide Belt") }] },
        { id: "sq-b-helm", icon: "Warrior Greathelm", name: "Or a rare helmet: Strength, life, resistances (until 54)", kind: "rare", cost: "~2-10 ex", div: 0,
          what: "Swap to it if you're dying. Leer Cast is fine if you aren't.", buy: [{ label: "Strength + life, level 54 or lower", q: rgLow("armour.helmet", 54, st(SQ.str, { min: 15 }), st(SQ.life, { min: 50 })) }] },
        { id: "sq-b-gl", icon: "Plate Gauntlets", name: "Rare gloves: Strength, life, a resistance", kind: "rare", cost: "~2-10 ex", div: 0.02,
          what: "", buy: [{ label: "Strength + life", q: rgLow("armour.gloves", 60, st(SQ.str, { min: 20 }), st(SQ.life, { min: 60 })) }] },
        { id: "sq-b-belt", icon: "Heavy Belt", name: "Belt: keep Meginord's, or a rare with 30+ Strength, life and a resistance", kind: "rare", cost: "~5-20 ex", div: 0.04,
          what: "", buy: [{ label: "Strength + life", q: rareQ("accessory.belt", st(SQ.str, { min: 28 }), st(SQ.life, { min: 80 })) }] },
        { id: "sq-b-rings", icon: "Ruby Ring", name: "Rare rings: 25+ Strength, life, resistances", kind: "rare", n: 2, cost: "~5-20 ex each", div: 0.04,
          what: "", buy: [{ label: "Strength + life", q: rareQ("accessory.ring", st(SQ.str, { min: 25 }), st(SQ.life, { min: 60 })) }] },
        { id: "sq-b-boots", icon: "Reefsteel Greaves", name: "Boots: keep Seven-League Step, or a rare with 25%+ speed, Strength and life", kind: "rare", cost: "~5-20 ex", div: 0.04,
          what: "Swap when you need the resistances.", buy: [{ label: "speed + Strength + life", q: rareQ("armour.boots", st(SQ.speed, { min: 25 }), st(SQ.str, { min: 20 }), st(SQ.life, { min: 60 })) }] },
        { id: "sq-b-flask", icon: "", name: "**Flasks and charms**", kind: "normal", md: true, cost: "", div: 0, what: "Best vendor life and mana flask. Thawing and Staunching charms." },
      ] }, { name: "Gems", items: [
        { id: "sq-b-gems", icon: "", name: "**Summon Squire with maces: Sunder**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "You have three sockets until 64, so start with Sunder, Molten Forge and Rage III. Whirling Assault is for quarterstaves, so it waits for the next phase.",
          gems: [{ skill: "Summon Squire", sups: ["Sunder", "Molten Forge", "Rage III", "Rapid Attacks II", "Fire Attunement"], from: { "Rapid Attacks II": 64, "Fire Attunement": 90 } }] },
        { id: "sq-b-you", icon: "", name: "**What you press: nearly nothing**", kind: "gem", md: true, cost: "", div: 0,
          what: "Drop a War Banner on tougher packs. Intimidate and Resonating Shield help on bosses.", gems: [{ skill: "War Banner", sups: ["Prolonged Duration II", "Magnified Area II"] }, { skill: "Resonating Shield", sups: ["Rapid Attacks II", "Rage III", "Steadfast II"], note: "breaks boss armour, and blocks everything while you hold it" }] },
      ] }] },
    { id: "sq-maps", title: "Early maps", sub: "Cheap and very tanky", gems: [SQ_STAFF, SQ_MACES, SQ_LINK, ...SQ_YOU],
      groups: [{ name: "Your gear for early maps", items: [
        { id: "sq-m-monarch", icon: "", art: SQ_ART.monarch, name: "The Hallowed Monarch (helmet): Headhunter for your Squire, from 54", kind: "unique", cost: "~1.5 div", div: 1.45,
          what: "Each rare you kill gives him its powers for a minute. It comes with Holyflame Link: cast that on him, or he gets nothing.",
          warn: "BigWingz's main warning: if the Squire suddenly does no damage, the link has dropped. Cast it again. Commenters say mana-draining monsters cause it.", find: "The Hallowed Monarch",
          gems: [{ skill: "Holyflame Link", sups: ["Efficiency II", "Rapid Casting II", "Fire Mastery"] }], buy: [{ label: "The Hallowed Monarch", q: uq("The Hallowed Monarch", "Lavish Crown") }] },
        { id: "sq-m-aegis", icon: "", art: SQ_ART.aegis, name: "Aegis Aurora (shield), from 61", kind: "unique", cost: "~24 ex", div: 0.079,
          what: "Blocking refills your energy shield based on your armour. This is what makes the build so hard to kill, and it's cheap.", find: "Aegis Aurora", buy: [{ label: "Aegis Aurora", q: uq("Aegis Aurora", "Deified Crest Shield") }] },
        { id: "sq-m-geo", icon: "", art: SQ_ART.geofri, name: "Geofri's Sanctuary (body armour): the cheap way to be tanky, from 65", kind: "unique", cost: "~1 ex", div: 0.003,
          what: "Energy shield worth 200-300% of your Strength. Jorgen pairs it with Aegis Aurora and says he almost never dies in juiced maps.", rolls: ["As close to 300% as you can"], find: "Geofri's Sanctuary",
          buy: [{ label: "Geofri's Sanctuary", q: uq("Geofri's Sanctuary", "Revered Vestments") }] },
        { id: "sq-m-rest", icon: "", name: "**Everything else: the same rares, just better**", kind: "normal", md: true, cost: "", div: 0,
          what: "Sceptre, gloves, belt, rings: Strength, life or flat energy shield, and capped resistances. Astramentis stays." },
      ] }] },
    { id: "sq-whirl", title: "Whirling Assault", sub: "Zero buttons. The Fallen Formation is the big buy",
      gems: [SQ_STAFF, SQ_LINK, SQ_LEGACY, SQ_BLADE, { skill: "Blasphemy", on: "You, always on", sups: ["Elemental Weakness", "Magnified Area II", "Ritualistic Curse", "Heightened Curse"] }, { skill: "Resonating Shield", sups: ["Steadfast II", "Break Posture", "Efficiency II", "Break Endurance"], note: "Hold it when you're in trouble: it blocks every hit." }, ...SQ_SAFE],
      groups: [{ name: "Your gear for Whirling Assault", items: [
        { id: "sq-m-fallen", icon: "", art: SQ_ART.fallen, name: "The Fallen Formation (body armour): permanent banners", kind: "unique", cost: "~27 div", div: 26.9,
          what: "Comes with Enduring Legacy, which keeps all three banners up without placing them, plus 60 Spirit. This is what makes it zero buttons. Save for it once you like the build.", find: "The Fallen Formation",
          gems: [{ skill: "Enduring Legacy", sups: ["Dread Banner", "Defiance Banner", "War Banner", "Expanse"] }], buy: [{ label: "The Fallen Formation", q: uq("The Fallen Formation", "Lamellar Mail") }] },
        { id: "sq-m-boots", icon: "Tasalian Greaves", name: "Rare boots: Immune to Chill, 30% speed", kind: "rare", cost: "check trade", div: 0,
          what: "BigWingz: being chilled is the worst part of Expedition. Without it, use speed, Strength and life.", buy: [{ label: "Immune to Chill + speed", q: rareQ("armour.boots", st(SQ.chill), st(SQ.speed, { min: 30 })) }] },
        { id: "sq-m-utopia", icon: "", art: SQ_ART.utopia, name: "For Utopia (charm)", kind: "unique", cost: "~170 ex", div: 0.55, what: "Your armour counts double while it's up. A later luxury; any Thawing Charm does until then.",
          find: "For Utopia", buy: [{ label: "For Utopia", q: uq("For Utopia", "Stone Charm") }] },
      ] }, { name: "The Squire's gear for Whirling Assault", items: [
        { id: "sq-m-dual", icon: "", art: SQ_ART.duality, name: "Duality (quarterstaff), when you're 66", kind: "unique", cost: "~9 ex", div: 0.0275,
          what: "He spins and clears whole screens instead of slamming. BigWingz says a good one does nearly as well as his own crafted staff. The Runemastered version is about 116 ex.",
          warn: "Try it against the two Brutus maces before you commit. The maces need no swap and scale hard with Strength.", find: "Duality", buy: [{ label: "Duality", q: uq("Duality", "Warding Quarterstaff") }] },
        { id: "sq-m-roots", icon: "", art: SQ_ART.roots, name: "Kaom's Roots (his boots): slows don't touch him", kind: "unique", cost: "~4 ex", div: 0.0133,
          what: "For Expedition, where a slowed Squire does nothing. Trampletoe clears better in normal maps. Level 54.", find: "Kaom's Roots", buy: [{ label: "Kaom's Roots", q: uq("Kaom's Roots", "Monument Greaves") }] },
      ] }, { name: "Gems", items: [
        { id: "sq-m-gems", icon: "", name: "**Summon Squire for the quarterstaff (BigWingz's links)**", kind: "gem", md: true, cost: "uncut gems", div: 0,
          what: "Tempest Bell gives him boss damage, and he only drops it when it's worth it.", gems: [{ skill: "Summon Squire", sups: ["Whirling Assault", "Tempest Bell", "Feeding Frenzy II", "Ancestral Call II", "Vorana's Siege"], from: { "Ancestral Call II": 64, "Vorana's Siege": 90 } }],
          warn: "A commenter on Ruetoo's guide says Ancestral Call II in Summon Squire has crashed the game since the latest hotfix. BigWingz runs it now, but take it out if you crash." },
      ] }] },
    { id: "sq-end", title: "Immortal", sub: "BigWingz's version, the end goal",
      gems: [SQ_STAFF, SQ_LINK, { ...SQ_LEGACY, sups: ["Dread Banner", "Defiance Banner", "War Banner", "Uhtred's Omen", "Expanse"] }, SQ_BLADE, { skill: "Blasphemy", on: "You, always on", sups: ["Elemental Weakness", "Magnified Area II", "Ritualistic Curse", "Her Declaration", "Heightened Curse"] }, { skill: "Resonating Shield", sups: ["Steadfast II", "Break Posture", "Efficiency II", "Uruk's Smelting", "Break Endurance"], note: "Hold it when you're in trouble: it blocks every hit." }, ...SQ_SAFE],
      note: "\"Don't spend too much currency on your gear. You can get much cheaper gear without really noticing any difference.\" So match what each piece does, not his exact rolls.",
      groups: [{ name: "How it works", items: [
        { id: "sq-x-how", icon: "", name: "**Strength → energy shield → block → full again**", kind: "normal", md: true, cost: "", div: 0,
          what: "Strength multiplies his energy shield about six times. Aegis Aurora refills it every time he blocks, based on his armour. More monsters hitting him means more blocks, so he gets harder to kill.",
          rolls: ["His numbers: 6,069 energy shield, about 32,000 armour, 864 Strength, 223% rarity", "In trouble? Hold Resonating Shield: it blocks every hit while you channel", "What still kills: one enormous hit, or standing in damaging ground for a long time"] },
        { id: "sq-x-kept", icon: "", name: "**Already on: Fallen Formation, Hallowed Monarch, Aegis Aurora, For Utopia, Irongrasp, Crown of Eyes, Kaom's Roots**", kind: "normal", md: true, cost: "", div: 0,
          what: "Geofri's Sanctuary comes off for Fallen Formation, and Astramentis for the amulet below.", rolls: ["His Hallowed Monarch also has Gigantic Following on it, from a Raven-Touched Shard. Put the shard in BEFORE you corrupt the helmet: he warns you can't do it after"] },
      ] }, { name: "The energy shield jewels: cheap, do these together", items: [
        { id: "sq-x-trag", icon: "", art: SQ_ART.tragedy, name: "Heroic Tragedy (jewel), Vorana version", kind: "unique", cost: "~145 ex", div: 0.47,
          what: "Gives him Black Scythe Training: 1% more energy shield for every 2 Strength. He gets nearly 500% from it, so each point of flat energy shield on gear is worth about six.",
          warn: "It has to say Vorana, and it has to sit in a socket next to a keystone.", find: "Heroic Tragedy", buy: [{ label: "Vorana", q: uq("Heroic Tragedy", "Timeless Jewel", st("explicit.stat_3418580811|21")) }] },
        { id: "sq-x-ci", icon: "", art: SQ_ART.crucible, name: "Flesh Crucible (jewel) with Chaos Inoculation", kind: "unique", cost: "~50 ex for any, this one costs more", div: 0.17,
          what: "Immune to chaos, which otherwise hits energy shield twice as hard. Its \"less damage\" downside doesn't matter: you don't deal any.",
          warn: "It sets your life to 1. Only put it in with Heroic Tragedy and several thousand energy shield already on.", find: "Flesh Crucible", buy: [{ label: "Chaos Inoculation", q: uq("Flesh Crucible", "Diamond", st("explicit.stat_3831171903|8")) }] },
        { id: "sq-x-meg", icon: "", art: SQ_ART.megalo, name: "Megalomaniac (jewel) with Iron Slippers", kind: "unique", cost: "~1 div and up", div: 1,
          what: "2 armour for every 1 energy shield on your boots. Any useful second passive will do.", find: "Megalomaniac", buy: [{ label: "any Megalomaniac", q: uq("Megalomaniac", "Diamond") }] },
        { id: "sq-x-pale", icon: "", art: SQ_ART.pale, name: "Pale Sovereign's Demand (jewel) with Greater Aegis", kind: "unique", cost: "~25 div", div: 25,
          what: "Flat energy shield. Worth about 1,000 to him. Greater Aegis is the one that matters, Lesser Aegis is a bonus.", find: "Pale Sovereign's Demand",
          buy: [{ label: "Greater Aegis", q: uq("Pale Sovereign's Demand", "Diamond", st("explicit.stat_2541588780|11")) }, { label: "Greater + Lesser Aegis", q: uq("Pale Sovereign's Demand", "Diamond", st("explicit.stat_2541588780|11"), st("explicit.stat_1867001943|11")) }] },
        { id: "sq-x-dark", icon: "", art: SQ_ART.dark, name: "Against the Darkness (jewel) with increased Strength", kind: "unique", cost: "~4 div and up", div: 4.06,
          what: "Each big passive near it gives a few percent more Strength.", find: "Against the Darkness", buy: [{ label: "increased Strength", q: uq("Against the Darkness", "Time-Lost Diamond", st("explicit.stat_1842384813")) }] },
      ] }, { name: "Your rare gear for the immortal version", items: [
        { id: "sq-x-amu", icon: "Gold Amulet", name: "Rare Gold Amulet: flat energy shield, Strength, rarity", kind: "rare", cost: "check trade", div: 0,
          what: "His: 87 energy shield, 25 to all attributes, 38 Strength, 12% increased Strength. Flat energy shield is the must: his gives about 1,400 in all with his setup.",
          rolls: ["Anoint: Warlord Leader"], buy: [{ label: "energy shield + Strength", q: rareQ("accessory.amulet", st("explicit.stat_3489782002", { min: 60 }), st(SQ.str, { min: 25 })) }, { label: "with rarity too", q: rareQ("accessory.amulet", st("explicit.stat_3489782002", { min: 60 }), st(SQ.str, { min: 20 }), st("explicit.stat_3917489142", { min: 12 })) }] },
        { id: "sq-x-boots", icon: "Sekhema Sandals", name: "Rare energy shield boots: Immune to Chill, 35% speed", kind: "rare", cost: "check trade", div: 0,
          what: "The best slot for energy shield, because Iron Slippers turns it into armour too.", buy: [{ label: "Immune to Chill + speed + energy shield", q: rareQ("armour.boots", st(SQ.chill), st(SQ.speed, { min: 30 }), st("explicit.stat_3489782002", { min: 30 })) }] },
        { id: "sq-x-gloves", icon: "Massive Mitts", name: "Rare gloves: a pure ARMOUR base, Strength, rarity", kind: "rare", cost: "check trade", div: 0,
          what: "One of his passives gives evasion equal to the armour on your gloves, and Iron Reflexes turns that back into armour. So glove armour counts twice.",
          buy: [{ label: "Strength + rarity", q: rareQ("armour.gloves", st(SQ.str, { min: 10 }), st("explicit.stat_3917489142", { min: 12 })) }] },
        { id: "sq-x-ring", icon: "Gold Ring", name: "Rare Gold Ring: rarity, Strength, minion attack speed", kind: "rare", cost: "check trade", div: 0,
          what: "Get one great one, because Kalandra's Touch copies it.", buy: [{ label: "rarity + Strength", q: rareQ("accessory.ring", st("explicit.stat_3917489142", { min: 14 }), st(SQ.str, { min: 25 })) }, { label: "+ minion attack speed", q: rareQ("accessory.ring", st("explicit.stat_3917489142", { min: 12 }), st(SQ.str, { min: 20 }), st("explicit.stat_3091578504", { min: 6 })) }] },
        { id: "sq-x-scept", icon: "Chronal Sceptre", name: "Rare sceptre: Spirit, ally damage, ally attack speed, aura magnitude", kind: "rare", cost: "check trade", div: 0,
          what: "His is a Chronal Sceptre with all four. The base barely matters.", buy: [{ label: "ally damage + attack speed + aura", q: rareQ("weapon.sceptre", st(SQ.allyDmg, { min: 60 }), st(SQ.allySpeed, { min: 10 }), st("explicit.stat_315791320", { min: 10 })) }] },
        { id: "sq-x-staff", icon: "", art: SQ_ART.duality, name: "The Squire's staff: a Runemastered Duality", kind: "unique", cost: "~116 ex and up", div: 0.37,
          what: "He crafted his own staff for fun and says a good Duality (he reckons about 10 div) does the job. As many sockets as you can get.", buy: [{ label: "Runemastered", q: uq("Duality", "Runemastered Warding Quarterstaff") }] },
        { id: "sq-x-flask", icon: "", name: "**Flasks and charms**", kind: "normal", md: true, cost: "", div: 0,
          what: "Ultimate Life Flask, Lavianga's Spirits, For Utopia, The Fall of the Axe (Onslaught when slowed, ~3 div) and Rite of Passage.", buy: [{ label: "The Fall of the Axe", q: uq("The Fall of the Axe", "Silver Charm") }] },
        { id: "sq-x-runes", icon: "Perfect Robust Rune", name: "Perfect Robust Runes: Strength in the spare sockets", kind: "currency", n: 4, cost: "~1.5 div each", div: 1.55, what: "30 Strength each. Greater ones cost about 6 ex, so upgrade these last.", buy: inGame("Perfect Robust Rune") },
      ] }, { name: "Gems", items: [
        { id: "sq-x-gems", icon: "", name: "**His other gems**", kind: "gem", md: true, cost: "", div: 0, what: "All of these run by themselves except Resonating Shield, which he almost never presses.",
          gems: [{ skill: "Blasphemy", sups: ["Elemental Weakness", "Magnified Area II", "Ritualistic Curse", "Her Declaration", "Heightened Curse"] }, { skill: "Barkskin", sups: ["Prolonged Duration II"], note: "armour when you're hit" }, { skill: "Magma Barrier", sups: ["Charge Profusion II"], note: "block chance" },
            { skill: "Resonating Shield", sups: ["Steadfast II", "Break Posture", "Efficiency II", "Uruk's Smelting", "Break Endurance"] }, { skill: "Charge Regulation", sups: [] }] },
      ] }, { name: "The expensive pieces", items: [
        { id: "sq-x-lav", icon: "", art: SQ_ART.lavianga, name: "Lavianga's Spirits (mana flask): always on", kind: "unique", cost: "~290 ex", div: 0.93, what: "Constant mana, which should also help keep Holyflame Link up.", find: "Lavianga's Spirits",
          buy: [{ label: "Lavianga's Spirits", q: uq("Lavianga's Spirits", "Gargantuan Mana Flask") }] },
        { id: "sq-x-reach", icon: "", art: SQ_ART.reach, name: "The Master's Reach (his gloves): Soul Eater", kind: "unique", cost: "~30 div", div: 30, what: "He speeds up the more he hits bosses and rares. Level 65.", find: "The Master's Reach",
          buy: [{ label: "The Master's Reach", q: uq("The Master's Reach", "Tethering Bands") }] },
        { id: "sq-x-kal", icon: "", art: SQ_ART.kalandra, name: "Kalandra's Touch (ring) beside one great rare ring", kind: "unique", cost: "~60 div", div: 60, what: "Copies the other ring. His has rarity twice, Strength and minion attack speed.", find: "Kalandra's Touch",
          buy: [{ label: "Kalandra's Touch", q: uq("Kalandra's Touch", "Ring") }] },
        { id: "sq-x-rite", icon: "", art: SQ_ART.rite, name: "Rite of Passage (charm), Spirit of the Ox", kind: "unique", cost: "~158 div", div: 158, what: "More armour and less damage taken, nearly all the time. A luxury.", find: "Rite of Passage",
          buy: [{ label: "any Rite of Passage", q: uq("Rite of Passage", "Golden Charm") }] },
        { id: "sq-x-mage", icon: "", art: SQ_ART.mageblood, name: "Mageblood (belt): Gold, Quicksilver, Basalt, Bismuth", kind: "unique", cost: "~410 div", div: 410, what: "Rarity, speed, armour and resistances. One commenter argues a rare belt with minion area and speed is better value.", find: "Mageblood",
          buy: [{ label: "any Mageblood", q: uq("Mageblood", "Utility Belt") }] },
      ] }] },
    { id: "sq-alt", title: "Other ways to level, instead of Agnar", sub: "Skip this if you're doing Agnar",
      note: "Only one of these, and only if you don't fancy Agnar. They aren't in the total at the top. You still want Seven-League Step, the Blackhearts, Midnight Braid, Surefooted Sigil and Greymake with any of them.",
      groups: [{ name: "The one-button way: Palsteron's Earthquake mace", items: [
        { id: "sq-f-mhow", icon: "", name: "**One button from level 2: drop an Earthquake, walk on, it explodes**", kind: "gem", md: true, cost: "gems", div: 0,
          what: "He says it works on a Duelist with the same gems and gear: only the tree is a bit longer. Very tanky and easy, and good on bosses. He gives no campaign time. His cost is 4 to 8 divines, but much of that is The Wanderer, the boots and the carry.",
          gems: [{ skill: "Earthquake", sups: ["Short Fuse II", "Rapid Attacks II", "Brutality II", "Aftershock II", "Rage III"] }, { skill: "Pounce", sups: ["Cooldown Recovery II", "Rapid Attacks II", "Rage III"], note: "needs a talisman in your other weapon set: wolf form runs 30% faster between packs" }, { skill: "Herald of Ash", sups: ["Magnified Area II", "Fire Attunement", "Fire Mastery", "Elemental Armament II"] }],
          rolls: ["Short Fuse is a must: without it the quake takes 4 seconds to go off", "Passives: maxroll.gg/poe2/planner/s12e2402 (drawn for a Warrior)", "The Squire can use your old maces"] },
        { id: "sq-f-m1", icon: "", art: SQ_ART.hymn, name: "Hrimnor's Hymn (two-handed mace), from level 1", kind: "unique", cost: "~5 ex", div: 0,
          what: "Every slam you do gets an extra aftershock.", rolls: ["In Act 4, turn it into the level 38 one at the Verisium Anvil. He says it costs very little"], find: "Hrimnor's Hymn", buy: [{ label: "Hrimnor's Hymn", q: uq("Hrimnor's Hymn", "Oak Greathammer") }] },
        { id: "sq-f-m2", icon: "", art: SQ_ART.shyaba, name: "Shyaba (two-handed mace), from 28 to 38", kind: "unique", cost: "~1 ex", div: 0,
          what: "The best levelling mace at that point.", find: "Shyaba", buy: [{ label: "Shyaba", q: uq("Shyaba", "Temple Maul") }] },
        { id: "sq-f-jarn", icon: "", art: SQ_ART.jarn, name: "Jarngreipr (gloves): on with Shyaba", kind: "unique", cost: "~2 ex", div: 0,
          what: "Strength covers Shyaba's Dexterity requirement.", find: "Jarngreipr", buy: [{ label: "Jarngreipr", q: uq("Jarngreipr", "Ringmail Gauntlets") }] },
        { id: "sq-f-thunder", icon: "", art: SQ_ART.thunder, name: "Thunderstep (boots, to try), from 28", kind: "unique", cost: "~13 ex", div: 0,
          what: "Every Leap Slam landing sets off a thunder blast that doesn't care about your mace. ExileAtlas says a level 7 Leap Slam clears rooms.", rolls: ["Needs 39 Dexterity", "You give up Seven-League Step's speed: these have 15-23%", "One small channel's guide, so test it before you rely on it"], find: "Thunderstep", buy: [{ label: "Thunderstep", q: uq("Thunderstep", "Studded Boots") }] },
      ] }, { name: "The no-button way: your Radiant Grief gear", items: [
        { id: "sq-z-how", icon: "", name: "**Zero buttons: walk past things and they burn**", kind: "normal", md: true, cost: "you may own most of it", div: 0,
          what: "The same gear as your Radiant Grief Ritualist, worn by the Knight. Use it instead of Agnar, from 16. Cscoleslaw did the campaign in 4 and a half hours with it, Allie says 4 to 5, and a commenter took 9 on a Knight. UncleJay has the Duelist version.",
          rolls: ["For his passive tree: My build > + Add a guide, and paste his guide (the link is in this list's source)", "Costs you two respecs in gold: into fire at 16, then into the Squire tree at the switch"],
          warn: "Bosses are its weak spot. Don't be under-levelled, and upgrade your life flask before each act boss. Two commenters got stuck: one on Viper in Act 3, one in Act 5." },
        { id: "sq-z-helm", icon: "", art: RG_ART.helm, name: "Radiant Grief (helmet) with level 18 Radiance, from 16", kind: "unique", cost: "~4 ex", div: 0,
          what: "This does the killing. It grows with you, so one lasts the campaign.", find: "Radiant Grief", buy: [{ label: "level 18+", q: uq("Radiant Grief", "Lace Hood", st("skill.radiance", { min: 18 })) }],
          gems: [{ skill: "Radiance", sups: ["Ignite III", "Searing Flame III", "Swift Affliction II", "Fire Attunement"] }, { skill: "Frost Bomb", sups: ["Potent Exposure", "Prolonged Duration II", "Magnified Area II"] }, { skill: "Elemental Weakness", sups: ["Cursed Ground", "Heightened Curse", "Magnified Area II"] }] },
        { id: "sq-z-staff", icon: "", art: RG_ART.searing, name: "The Searing Touch (staff)", kind: "unique", cost: "~57 ex", div: 0,
          what: "Stronger burns that spread.", find: "The Searing Touch", buy: [{ label: "The Searing Touch", q: uq("The Searing Touch", "Pyrophyte Staff") }] },
        { id: "sq-z-candle", icon: "", art: RG_ART.candle, name: "Candlemaker (gloves), from 12: your boss button", kind: "unique", cost: "~8 ex", div: 0,
          what: "Hold its Incinerate on bosses until you have Flameblast.", find: "Candlemaker", buy: [{ label: "Candlemaker", q: uq("Candlemaker", "Sombre Gloves") }] },
        { id: "sq-z-spear", icon: "", art: SQ_ART.saitha, name: "Saitha's Spear, for the Squire: when you're 34", kind: "unique", cost: "~4 ex", div: 0,
          what: "His hits aggravate your burns, for 100% extra burn damage. Give him Rake to use with it.", find: "Saitha's Spear", buy: [{ label: "Saitha's Spear", q: uq("Saitha's Spear", "Barbed Spear") }],
          gems: [{ skill: "Summon Squire", sups: ["Rake"] }] },
        { id: "sq-z-belt", icon: "", art: RG_ART.solerai, name: "Solerai's Radiance (belt), from 45: only if you stay on fire past 46", kind: "unique", cost: "~13 ex", div: 0,
          what: "UncleJay says it nearly doubles the damage. You switch to Brutus at about the same time, so skip it if that's the plan.", find: "Solerai's Radiance", buy: [{ label: "Solerai's Radiance", q: uq("Solerai's Radiance", "Plate Belt") }] },
      ] }, { name: "The crossbow way: Redviles' freeze setup", items: [
        { id: "sq-f-xhow", icon: "", name: "**Freeze a pack, then shatter it**", kind: "gem", md: true, cost: "gems", div: 0,
          what: "Redviles went from 8 hours to 4 with it and says 3 has been done. Two commenters took 4 and a half. The same crossbow setup as your Radiant Grief list. Keep it on for the whole campaign, then change to the Squire once.",
          gems: [{ skill: "Fragmentation Rounds", sups: ["Elemental Armament II", "Elemental Focus", "Close Combat II", "Concentrated Area", "Rapid Attacks II"] }, { skill: "Permafrost Bolts", sups: ["Elemental Armament II", "Rapid Attacks II", "Ice Bite II", "Ricochet II"] }, { skill: "Herald of Ice", sups: ["Magnified Area II", "Elemental Armament II"] }],
          rolls: ["Freezing Mark from 22", "A new mana flask from the vendor every act", "Tree: his Mercenary one without Ricochet. In My build, + Add a guide: mobalytics.gg/poe-2/builds/redviles-twink-campaign-setup"],
          warn: "It's fragile: kill things before they reach you, and put life and resistance runes in your armour." },
        { id: "sq-f-x1", icon: "", art: RG_ART.raptor, name: "Rampart Raptor (crossbow): one for each weapon set", kind: "unique", n: 2, cost: "~1 ex each", div: 0,
          what: "The plain Tense Crossbow. One skill on each set.", find: "Rampart Raptor", buy: [{ label: "Rampart Raptor", q: uq("Rampart Raptor", "Tense Crossbow") }] },
        { id: "sq-f-x2", icon: "", art: RG_ART.raptor, name: "Runeforged Rampart Raptor, from 38", kind: "unique", cost: "~100 ex", div: 0,
          what: "The big damage jump for Acts 4 and 5.", find: "Rampart Raptor", buy: [{ label: "Runeforged (38)", q: uq("Rampart Raptor", "Runeforged Tense Crossbow") }] },
        { id: "sq-f-x3", icon: "", art: RG_ART.raptor, name: "Runemastered Rampart Raptor, from 55", kind: "unique", cost: "~1.1 div", div: 0,
          what: "Only if Act 6 feels slow. Sell it after.", find: "Rampart Raptor", buy: [{ label: "Runemastered (55)", q: uq("Rampart Raptor", "Runemastered Tense Crossbow") }] },
        { id: "sq-f-paint", icon: "", art: RG_ART.painter, name: "Painter's Servant (gloves): 15-30% extra elemental damage", kind: "unique", cost: "~1 ex", div: 0,
          what: "", find: "Painter's Servant", buy: [{ label: "Painter's Servant", q: uq("Painter's Servant", "Torn Gloves") }] },
      ] }] },
  ],
};

export const GUIDES: Guide[] = [SQUIRE_KNIGHT, RADIANT_GRIEF, GLOOMSWARM, CHAYULA_DECAY, RAGE_ASSASSIN, KY_PF, TWISTER, ZOO, SEBK, TUNA, REDVILE_EK, RUETOO_DS, RUETOO_DL, MASTERT_HF, SHAYD_ONE,
  fromMarkdown("mastert-tendrils", "NerfDis Tendrils crafting", "MASTER T's guide page and crafting videos (30 Nov). For the saved build \"Raise Spectre Elementalist\".", TENDRILS_MD),
  fromMarkdown("nerfdis-check", "NerfDis build check", "Research agents and Path of Building on your character, 30 Nov: what to fix, cheap damage, and the rules behind it.", CHECK_MD),
  fromMarkdown("nerfdis-next", "NerfDis next steps (3.30 guide)", "MASTER T's full 3.30 guide video and PoB (1 Dec), checked in Path of Building on your character: what to do next, in order.", NEXT_MD)];
