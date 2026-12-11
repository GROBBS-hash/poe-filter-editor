// Builds core/data/poe2_stash_mods.json for the Stash searches page's PoE 2 kinds (waystones, tablets, relics, gear).
//
// Source: RePoE for PoE 2 (https://repoe-fork.github.io/poe2/, exported from the game's own files): mods.min.json and
// base_items.min.json. Re-run after a patch (e.g. once 1.0's data is out) so the searches follow reworded mods:
//
//   node tools/build_poe2_searches.mjs            (downloads the current files)
//   node tools/build_poe2_searches.mjs <folder>   (uses mods.min.json / base_items.min.json already in <folder>)
//
// For each mod line ("Monsters deal #% of Damage as Extra Fire") it keeps the shortest piece of the line that no other
// line those items can show contains (other mods, the item's own lines, the mod names magic items are called after),
// so a search for that piece lights up only items with that mod. Pieces never hold a number: numbers change per roll.
import fs from "node:fs";
import path from "node:path";

const SRC = "https://repoe-fork.github.io/poe2";
const dir = process.argv[2];
const load = async (n) => dir ? JSON.parse(fs.readFileSync(path.join(dir, `${n}.min.json`), "utf8")) : (await fetch(`${SRC}/${n}.min.json`)).json();
const [mods, bases] = await Promise.all([load("mods"), load("base_items")]);
let version = "";
try { version = (await (await fetch(`${SRC}/`)).text()).match(/PoE2 version ([\d.]+)/)?.[1] ?? ""; } catch { /* offline */ }

/** "[Rarity|Magic and Rare] Monsters" → "Magic and Rare Monsters"; "(5-9)%" and "16%" → "#%". */
const clean = (s) => s.replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$2").replace(/\[([^\]]+)\]/g, "$1")
  .replace(/\(-?[\d.]+--?[\d.]+\)/g, "#").replace(/\d+(\.\d+)?/g, "#").trim();
// A mod's lines; a line starting in lower case is the wrapped end of the one before it, not a line of its own.
const lines = (m) => (m.text ? m.text.split("\n").map(clean).filter((l) => l && !/^[a-z]/.test(l)) : []);
const spawns = (m) => m.spawn_weights.some((w) => w.weight > 0);
const tagsOf = (m) => m.spawn_weights.filter((w) => w.weight > 0).map((w) => w.tag);
const affix = (m) => m.generation_type === "prefix" || m.generation_type === "suffix";

/** The shortest piece of `line` (lower case) that's in no line of `others`. Escaped length decides "shortest". */
function token(line, others) {
  const l = line.toLowerCase();
  const rest = others.filter((o) => o !== l);
  const big = rest.join("\n");
  let best = null;
  for (let len = 3; len <= l.length && !best; len++) {
    const seen = new Set();
    for (let i = 0; i + len <= l.length; i++) {
      const t = l.slice(i, i + len);
      if (seen.has(t) || t.includes("#") || t.includes('"') || /^\s|\s$/.test(t)) continue;
      seen.add(t);
      if (big.includes(t)) continue;
      const cost = esc(t).length;
      if (!best || cost < best.cost) best = { t, cost };
    }
  }
  return best ? esc(best.t) : anchored(l, rest);
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** When every plain piece of a line is also in a longer line ("+# to maximum Life" is in "Minions have +# to maximum Life"),
 * a piece may start at the line's start (^), end at its end ($) or step over a number (.+). The PoE 2 search box reads
 * each line on its own, so ^ and $ mean the line's start and end. Returns the search text itself, already escaped. */
function anchored(l, rest) {
  const cands = [];
  for (let i = 0; i < l.length; i++) {
    for (let j = i + 2; j <= l.length; j++) {
      const t = l.slice(i, j);
      if (t.includes('"') || /^\s|\s$/.test(t)) continue;
      for (const num of t.includes("#") ? [".+", "\\d+"] : [""]) {
        const mid = t.split("#").map(esc).join(num);
        for (const s of i === 0 ? ["", "^"] : [""]) for (const e of j === l.length ? ["", "$"] : [""]) {
          if ((t.startsWith("#") && !s) || (t.endsWith("#") && !e)) continue;
          cands.push(s + mid + e);
        }
      }
    }
  }
  cands.sort((a, b) => a.length - b.length);
  const one = (s) => s.replace(/#/g, "1"); // test against lines with a number where the # is
  const target = one(l), others = rest.map(one);
  for (const re of new Set(cands)) {
    const r = new RegExp(re);
    if (r.test(target) && !others.some((o) => r.test(o))) return re;
  }
  return null;
}

/** Lines shown on waystones that are the stone's rewards, added into its properties instead of listed as mods. */
const REWARD = /more waystones found|more rarity of items found|more pack size|more magic and rare monsters|more chance of monster modifiers|more effectiveness/i;
// The lines a waystone, tablet or relic shows besides its mods (properties and such), so pieces don't hit them.
const WAYSTONE_LINES = ["Item Class: Waystones", "Rarity: Magic", "Rarity: Rare", "Rarity: Normal", "Waystone (Tier #)", "Item Rarity: +#%",
  "Monster Pack Size: +#%", "Monster Rarity: +#%", "Monster Effectiveness: +#%", "Waystone Drop Chance: +#%", "Revives Available: #",
  "Item Level: #", "Corrupted", "Unidentified", "Can be used in a Map Device, allowing you to enter a Map. Waystones can only be used once.",
  "Delirium Reward Type", "Note: ~price # exalted"];
const COMMON = ["Item Class:", "Rarity: Magic", "Rarity: Rare", "Rarity: Normal", "Rarity: Unique", "Item Level: #", "Corrupted", "Unidentified", "Note: ~price # exalted"];

// ---- Waystones: the dangers you may want to avoid (their rewards are minimums on the properties).
const areaMods = Object.values(mods).filter((m) => m.domain === "area");
const waystoneCorpus = new Set([...WAYSTONE_LINES, ...areaMods.flatMap(lines), ...areaMods.filter(affix).map((m) => m.name).filter(Boolean)]
  .map((s) => s.toLowerCase()));
const wayLines = new Map();
for (const m of areaMods.filter((m) => affix(m) && spawns(m))) {
  for (const l of lines(m)) if (!REWARD.test(l) && !wayLines.has(l)) wayLines.set(l, m.generation_type);
}
const waystone = [...wayLines].map(([text, kind]) => ({ text, kind, tok: token(text, [...waystoneCorpus]),
  group: /^players|player resist/i.test(text) ? "you" : /^area/i.test(text) ? "area" : "monsters" }));

// ---- Tablets: the bonus you're after, per kind of tablet.
const tabletBases = Object.values(bases).filter((b) => b.item_class === "TowerAugmentation" && b.release_state === "released");
const tabletMods = Object.values(mods).filter((m) => m.domain === "tablet");
const tabletImplicits = tabletBases.flatMap((b) => b.implicits.flatMap((i) => (mods[i] ? lines(mods[i]) : [])));
const tabletCorpus = [...new Set([...COMMON, "Item Class: Tablets", ...tabletBases.map((b) => b.name), ...tabletImplicits, ...tabletMods.flatMap(lines),
  ...tabletMods.filter(affix).map((m) => m.name).filter(Boolean)].map((s) => s.toLowerCase()))];
const kindOfTag = Object.fromEntries(tabletBases.map((b) => [b.tags.find((t) => t.startsWith("tower_augment_")), b.name.replace(/ Tablet$/, "")]));
const tabletTypes = tabletBases.map((b) => ({ name: b.name, tok: token(b.name, tabletCorpus) }));
const tabletLines = new Map();
for (const m of tabletMods.filter((m) => affix(m) && spawns(m))) {
  const kinds = tagsOf(m).map((t) => (t === "default" ? "Any" : kindOfTag[t])).filter(Boolean);
  for (const l of lines(m)) {
    const prev = tabletLines.get(l);
    tabletLines.set(l, [...new Set([...(prev ?? []), ...kinds])]);
  }
}
const tablet = [...tabletLines].map(([text, kinds]) => ({ text, tok: token(text, tabletCorpus), tablets: kinds }));

// ---- Relics (Trial of the Sekhemas): the boons you're rolling for.
const relicBases = Object.values(bases).filter((b) => b.item_class === "Relic" && b.release_state === "released");
const relicMods = Object.values(mods).filter((m) => m.domain === "sanctum_relic");
const sizeOf = { small_sanctum_relic: "small", medium_sanctum_relic: "medium", large_sanctum_relic: "large" };
const relicCorpus = [...new Set([...COMMON, "Item Class: Relics", "Place this item on the altar at the start of the Trial of the Sekhemas",
  ...relicBases.map((b) => b.name), ...relicMods.flatMap(lines), ...relicMods.filter(affix).map((m) => m.name).filter(Boolean)].map((s) => s.toLowerCase()))];
const relicLines = new Map();
for (const m of relicMods.filter((m) => affix(m) && spawns(m))) {
  for (const l of lines(m)) relicLines.set(l, [...new Set([...(relicLines.get(l) ?? []), ...tagsOf(m).map((t) => sizeOf[t]).filter(Boolean)])]);
}
const relicGroup = (t) => /honour/i.test(t) ? "honour" : /sacred water/i.test(t) ? "water" : /merchant/i.test(t) ? "merchant"
  : /room|key|relic/i.test(t) ? "rewards" : /monster|boss|trap|affliction/i.test(t) ? "monsters" : "you";
const relic = [...relicLines].map(([text, sizes]) => ({ text, tok: token(text, relicCorpus), sizes, group: relicGroup(text) }));

// ---- Gear: every mod equipment can roll, for vendors and stash tabs.
const GEAR_CLASSES = new Set(["Helmet", "Body Armour", "Gloves", "Boots", "Shield", "Buckler", "Focus", "Belt", "Ring", "Amulet", "Quiver",
  "Bow", "Crossbow", "Claw", "Dagger", "Wand", "Sceptre", "Staff", "Warstaff", "Spear", "Flail", "Talisman", "One Hand Sword", "Two Hand Sword",
  "One Hand Axe", "Two Hand Axe", "One Hand Mace", "Two Hand Mace", "Jewel"]);
const gearBases = Object.values(bases).filter((b) => GEAR_CLASSES.has(b.item_class) && b.release_state === "released" && b.domain === "item");
const gearTags = new Set(gearBases.flatMap((b) => b.tags));
const itemMods = Object.values(mods).filter((m) => m.domain === "item" || m.domain === "desecrated");
const GEAR_PROPS = ["Quality: +#%", "Armour: #", "Evasion Rating: #", "Energy Shield: #", "Block chance: #%", "Spirit: #", "Physical Damage: #-#",
  "Elemental Damage: #-#", "Chaos Damage: #-#", "Critical Hit Chance: #%", "Attacks per Second: #", "Reload Time: #", "Requires: Level #, # Str, # Dex, # Int",
  "Sockets: S S", "Charm Slots: #", "Limited to: #", "Radius: Medium"];
const gearCorpus = [...new Set([...COMMON, ...GEAR_PROPS, ...[...GEAR_CLASSES].map((c) => `Item Class: ${c}s`), ...gearBases.map((b) => b.name),
  ...itemMods.flatMap(lines), ...itemMods.filter(affix).map((m) => m.name).filter(Boolean)].map((s) => s.toLowerCase()))];
const gearLines = new Map();
for (const m of itemMods.filter((m) => affix(m) && m.spawn_weights.some((w) => w.weight > 0 && gearTags.has(w.tag)))) {
  for (const l of lines(m)) if (!gearLines.has(l)) gearLines.set(l, m.generation_type);
}
const GROUPS = [
  ["minions", /^(minions|allies|companions)/i], ["res", /resistance/i], ["levels", /level of all/i],
  ["life", /life|mana|energy shield|recoup|leech/i], ["speed", /speed/i], ["attr", /to (strength|dexterity|intelligence|all attributes|spirit)|spirit/i],
  ["crit", /critical/i], ["spell", /spell|cast/i], ["attack", /damage|accuracy|attack|projectile|arrow/i],
  ["defence", /armour|evasion|block|deflect|thorns|stun|ailment|freeze|ignite|shock|bleed|poison|on you|parried/i], ["flask", /flask|charm/i],
];
const gear = [...gearLines].map(([text, kind]) => ({ text, kind, tok: token(text, gearCorpus), group: GROUPS.find(([, re]) => re.test(text))?.[0] ?? "other" }))
  .sort((a, b) => a.text.replace(/^[+#%\s-]+/, "").localeCompare(b.text.replace(/^[+#%\s-]+/, "")));

const all = [...waystone, ...tablet, ...relic, ...gear, ...tabletTypes];
const missing = all.filter((x) => !x.tok);
if (missing.length) console.warn(`No unique piece for ${missing.length} lines (left out):`, missing.map((x) => x.text ?? x.name));
const keep = (arr) => arr.filter((x) => x.tok);
const out = { source: `RePoE for PoE 2${version ? ` ${version}` : ""}`, built: new Date().toISOString().slice(0, 10),
  waystone: keep(waystone), tabletTypes: keep(tabletTypes), tablet: keep(tablet), relic: keep(relic), gear: keep(gear) };
const dest = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..", "core", "data", "poe2_stash_mods.json");
fs.writeFileSync(dest, JSON.stringify(out, null, 0).replace(/\},\{/g, "},\n{") + "\n");
console.log(`${dest}: ${out.waystone.length} waystone, ${out.tabletTypes.length} tablet kinds, ${out.tablet.length} tablet, ${out.relic.length} relic, ${out.gear.length} gear lines (${out.source})`);
