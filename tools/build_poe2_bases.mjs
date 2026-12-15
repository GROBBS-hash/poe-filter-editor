// Builds core/data/poe2_bases.json: every PoE 2 1.0 armour and weapon base you can find, for the Presets page's
// "Endgame bases" picker (15 Dec 2026). From RePoE's export of the PoE 2 game data (repoe-fork.github.io/poe2/), kept
// to the names the trade site lists (/api/trade2/data/items) so a filter never names a base the game doesn't have.
//   node tools/build_poe2_bases.mjs [dir with base_items.json, mods.json, items.json]   (downloads them when no dir)
// Each base: { n name, c filter class, l required level, ar, ev, es, imp implicit text, img poe2db picture path,
//   and for weapons: dmg [physical min, max], aps (x100), crit (x100) }.
// Runeforged/Runemastered copies and unique-only art bases are left out.
import fs from "node:fs";

const UA = { headers: { "User-Agent": "poe-filter-editor/0.1 (local app)" } };
const dir = process.argv[2];
const get = async (file, url) => dir ? JSON.parse(fs.readFileSync(`${dir}/${file}`, "utf8")) : (await fetch(url, UA)).json();
const bases = await get("poe2_base_items.json", "https://repoe-fork.github.io/poe2/base_items.json");
const mods = await get("mods.json", "https://repoe-fork.github.io/poe2/mods.json");
const trade = await get("trade2_items.json", "https://www.pathofexile.com/api/trade2/data/items");

// RePoE item class -> the class name filters use (NeverSink's 1.0 filter; search.rs weapon_classes).
const CLASS = {
  "Body Armour": "Body Armours", Helmet: "Helmets", Gloves: "Gloves", Boots: "Boots",
  TowerShield: "Tower Shields", CrestShield: "Crest Shields", Targe: "Targes", Buckler: "Bucklers", Focus: "Foci",
  "One Hand Sword": "One Hand Swords", "Two Hand Sword": "Two Hand Swords", "One Hand Mace": "One Hand Maces",
  "Two Hand Mace": "Two Hand Maces", Spear: "Spears", Dagger: "Daggers", Warstaff: "Quarterstaves", Wand: "Wands",
  Staff: "Staves", Bow: "Bows", Crossbow: "Crossbows", Sceptre: "Sceptres", TrapTool: "Traps", Talisman: "Talismans",
  Quiver: "Quivers",
};
const listed = new Set();
for (const g of trade.result) if (g.id === "armour" || g.id === "weapon") for (const e of g.entries) if (!e.flags) listed.add(e.type);
const clean = (t) => (t ?? "").replace(/\[(?:[^|\]]*\|)?([^\]]*)\]/g, "$1").replace(/\s*\n\s*/g, " ");

const out = new Map();
for (const [id, b] of Object.entries(bases)) {
  const c = CLASS[b.item_class];
  if (!c || b.release_state !== "released" || !listed.has(b.name)) continue;
  if (/^Rune(forged|mastered) /.test(b.name) || /Unique|Verisium/.test(id)) continue;
  const p = b.properties ?? {};
  const x = {
    n: b.name, c, l: b.requirements?.level ?? 1,
    ar: p.armour?.max ?? 0, ev: p.evasion?.max ?? 0, es: p.energy_shield?.max ?? 0,
    imp: b.implicits.map((i) => clean(mods[i]?.text)).filter(Boolean).join("; "),
    img: (b.visual_identity?.dds_file ?? "").replace(/^Art\/2DItems\//, "").replace(/\.dds$/, ""),
  };
  if (p.physical_damage_max) Object.assign(x, { dmg: [p.physical_damage_min, p.physical_damage_max], aps: Math.round(100000 / p.attack_time), crit: p.critical_strike_chance ?? 0 });
  // The same name twice (an early and a later copy): keep the later one.
  const old = out.get(b.name);
  if (!old || old.l < x.l) out.set(b.name, x);
}
const list = [...out.values()].sort((a, b) => a.c.localeCompare(b.c) || a.l - b.l || a.n.localeCompare(b.n));
fs.writeFileSync(new URL("../core/data/poe2_bases.json", import.meta.url), JSON.stringify(list) + "\n");
console.log(`${list.length} bases`);
