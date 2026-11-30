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
            what: "The boots' second socket: +40 max energy shield (his also has armour if you haven't killed recently)" },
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
            what: "\"Used when charges reach full\" enchant + charges when hit. One with reduced curse effect, one with life regen, one armour, one movement speed. His Sapphire flask + the Mercenary's Purity of Ice puts you at 90% max cold res." },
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
            what: "\"Reservation efficiency\" small clusters with energy shield on the small passives", find: "small cluster jewel energy shield" },
        ] },
        { name: "Tattoos (on the Elegant Hubris nodes)", items: [
          { id: "t-hinekora", icon: "Tattoo of the Hinekora Warrior", name: "Tattoo of the Hinekora Warrior", kind: "currency", n: 21, cost: "~39c each", div: 0.27, what: "3% max energy shield each", find: "hinekora warrior" },
          { id: "t-ngamahu", icon: "Tattoo of the Ngamahu Firewalker", name: "Tattoo of the Ngamahu Firewalker", kind: "currency", n: 5, cost: "~154c each", div: 1.07, what: "+6% fire res each", find: "ngamahu firewalker" },
          { id: "t-tasalio", icon: "Tattoo of the Tasalio Tideshifter", name: "Tattoo of the Tasalio Tideshifter", kind: "currency", n: 7, cost: "~9c each", div: 0.06, what: "10% avoid stun each: stop when your Defence tab says 100%", find: "tasalio tideshifter" },
          { id: "t-kitava", icon: "Tattoo of the Kitava Blood Drinker", name: "Tattoo of the Kitava Blood Drinker", kind: "currency", cost: "~2c", div: 0.01, what: "", find: "kitava blood drinker" },
          { id: "t-treachery", icon: "Runegraft of Treachery", name: "Runegraft of Treachery", kind: "currency", cost: "not priced", div: 0.5, what: "15% increased reservation efficiency. None listed as single items on 30 Nov: look for it on the bulk exchange (currency tab).", find: "runegraft of treachery" },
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
            what: "Generosity, Determination, Vaal Haste, Purity of Elements, Tempest Shield, Assassin's Mark, Shield Charge, Faster Attacks, Frostblink, Vaal Smite, Meat Shield, Companionship (level 3, ~0.5d), Minion Life, Animate Guardian" },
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
            what: "Phasing on kill (the important one), attack speed if you crit recently, crit multi if you killed recently" },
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
        what: "Each 69-70% effect (with the 25% Foulborn line) + reduced duration, plus curse effect / life regen / armour / movement speed" },
      { id: "t-ramako", icon: "Tattoo of the Ramako Fleetfoot", name: "Tattoo of the Ramako Fleetfoot", kind: "currency", n: 3, cost: "~68c each", div: 0.47, what: "Movement speed, on the spare tattoo spots", find: "ramako fleetfoot" },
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

export const GUIDES: Guide[] = [SEBK, TUNA,
  fromMarkdown("mastert-tendrils", "NerfDis Tendrils crafting", "MASTER T's guide page and crafting videos (30 Nov). For the saved build \"Raise Spectre Elementalist\".", TENDRILS_MD),
  fromMarkdown("nerfdis-check", "NerfDis build check", "Research agents and Path of Building on your character, 30 Nov: what to fix, cheap damage, and the rules behind it.", CHECK_MD)];
