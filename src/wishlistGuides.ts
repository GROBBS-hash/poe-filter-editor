/** Wishlists made from a guide: the order to craft and buy a build's gear in. The first is SebK's life-stacking
 *  Fireball Gladiator (3.30), the budget ladder in tools/sebk_fireball (every choice checked in Path of Building,
 *  trade prices from 29 Nov 2026). A guide's items live here, not in the saved list, so fixes reach old lists too. */

import TENDRILS_MD from "./data/guides/mastert-tendrils-crafting.md?raw";
import CHECK_MD from "./data/guides/nerfdis-build-check.md?raw";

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
  /** The name has markdown (**bold**, links) and no fixed picture: the row looks for an item name in it. */
  md?: boolean;
  /** Words for the stash search: every word must be on the item (name, kind or mods). Found ones tick themselves. */
  find?: string;
  /** A gem must be at least this level to count as found (the stash has low-level ones too). */
  level?: number;
  /** Trade searches for the Buy button(s). Guides write `{buy: Name}` (see parseBuys). */
  buy?: Buy[];
};
/** One Buy button: its words and the trade site search (the "query" part). */
export type Buy = { label: string; q?: Record<string, unknown>; /** Bulk exchange id (currency is sold in bulk, not as single listings). */ ex?: string };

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
/** The trade site with the search filled in (instant buyout, cheapest first). */
export function tradeUrl(league: string, b: Buy): string {
  const lg = encodeURIComponent(league);
  if (b.ex) {
    const ex = { exchange: { status: { option: "online" }, have: ["chaos", "divine"], want: [b.ex] } };
    return `https://www.pathofexile.com/trade/exchange/${lg}?q=${encodeURIComponent(JSON.stringify(ex))}`;
  }
  const query = { query: { status: { option: "securable" }, ...b.q }, sort: { price: "asc" } };
  return `https://www.pathofexile.com/trade/search/${lg}?q=${encodeURIComponent(JSON.stringify(query))}`;
}
export type WishGroup = { name?: string; items: WishItem[]; /** Lines shown above the items (markdown guides). */ notes?: string[] };
export type WishPhase = {
  id: string; title: string; sub: string; note?: string; notes?: string[];
  /** Part of the baseline: when every baseline phase is ticked, you can swap. */
  base?: boolean;
  /** Shown under the phase. */
  after?: string;
  groups: WishGroup[];
};
export type Guide = { id: string; name: string; intro: string; source: string; phases: WishPhase[];
  /** The intro has more lines (markdown guides). */ introLines?: string[] };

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
            what: "8 passives, with Mage Hunter. Without this jewel damage drops ~23%.", find: "large cluster spell mage hunter" },
          { id: "lc-chaos", icon: "Large Cluster Jewel", name: "Large Cluster: Chaos Damage", kind: "rare", cost: "~12d", div: 12,
            what: "Overwhelming Malice + Touch of Cruelty + Unholy Grace", find: "large cluster overwhelming malice cruelty unholy grace" },
          { id: "mc-area", icon: "Medium Cluster Jewel", name: "Medium Cluster: Area Damage", kind: "rare", n: 4, cost: "~3-4d each", div: 3.5,
            what: "4 passives, Assert Dominance + Towering Threat", find: "medium cluster assert dominance towering threat" },
        ] },
        { name: "Gems", items: [
          { id: "enlighten", icon: "Enlighten Support", name: "Enlighten, level 4", kind: "gem", cost: "~7d", div: 7,
            what: "For the auras in the helmet", find: "enlighten support", level: 4 },
          { id: "gems", icon: "Fireball", name: "The other gems", kind: "gem", cost: "cheap", div: 1, buy: [],
            what: "Fireball, Pinpoint, Overloaded Intensity, Sacrifice, Increased AoE, Spell Echo, Faster Casting, Frostblink of Wintry Blast, Lifetap, Flesh and Stone, Purity of Elements, Tempest Shield, Despair, Pact of Beidat, Enhance, Immortal Call, Convocation, Automation, Meat Shield, Raise Spectre x2, Minion Life, Animate Guardian" },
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
          { id: "gloves", icon: "Warlock Gloves", name: "Gloves", kind: "rare", cost: "~10c", div: 0.05, what: "Life + 40+ Dexterity + resistances. The claw needs 113 Dexterity." },
          { id: "boots", icon: "Warlock Boots", name: "Boots", kind: "rare", cost: "a few c", div: 0.03, what: "Life + 25%+ movement speed + resistances" },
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
          { id: "amu-cheap", icon: "Onyx Amulet", name: "Amulet (for now)", kind: "rare", cost: "~1d", div: 1, what: "Any amulet with life + crit multi" },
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
        what: "1 Prismatic Oil + 2 Opalescent Oil on the amulet. +13% damage in PoB." },
    ] }] },
    { id: "S4", title: "Step 4", sub: "~80-160d", groups: [{ items: [
      { id: "cs-rings", icon: "Helical Ring", name: "Helical Ring with cast speed", kind: "rare", n: 2, cost: "~80-100d each or craft", div: 90,
        what: "Life + crit multi + CAST SPEED. One with chaos resistance. Biggest single jump: ~1.7x damage.", how: RING_CRAFT, warn: NEG_WARN,
        find: "helical ring maximum life multiplier cast speed" },
      { id: "fire1", icon: "Chaos Orb", name: "+1% fire resistance", kind: "currency", cost: "cheap", div: 0, what: "Fire resistance ends 1% short at this step" },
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
      const { text, buys } = parseBuys(tick[1]);
      let iid = `${phase.id}/${slug(text.replace(/\*\*/g, ""))}`;
      while (used.has(iid)) iid += "+";
      used.add(iid);
      group.items.push({ id: iid, icon: "", name: text, kind: "normal", cost: "", div: 0, what: "", md: true, ...(buys.length ? { buy: buys } : {}) });
    } else if (group) (group.notes ??= []).push(line);
    else (phase.notes ??= []).push(line);
  }
  return { id, name, intro: "", introLines: intro, source, phases };
}

export const GUIDES: Guide[] = [SEBK,
  fromMarkdown("mastert-tendrils", "NerfDis Tendrils crafting", "MASTER T's guide page and crafting videos (30 Nov). For the saved build \"Raise Spectre Elementalist\".", TENDRILS_MD),
  fromMarkdown("nerfdis-check", "NerfDis build check", "Research agents and Path of Building on your character, 30 Nov: what to fix, cheap damage, and the rules behind it.", CHECK_MD)];
