// Builds src/poe2Art.json: the picture of every PoE 2 1.0 gear, jewel, flask and charm base (name -> path on poe2db's
// CDN under Art/2DItems/, without ".webp"), so PoE 2 item rows show pictures like PoE 1's (15 Dec 2026: poe.ninja's
// PoE 2 price lists, the app's only other picture source, have currency but no bases).
//   node tools/build_poe2_art.mjs [path to RePoE's poe2 base_items.json]   (downloads it when not given)
import fs from "node:fs";

const file = process.argv[2];
const bases = file ? JSON.parse(fs.readFileSync(file, "utf8"))
  : await (await fetch("https://repoe-fork.github.io/poe2/base_items.json", { headers: { "User-Agent": "poe-filter-editor/0.1 (local app)" } })).json();

const CLASSES = new Set(["Body Armour", "Helmet", "Gloves", "Boots", "TowerShield", "CrestShield", "Targe", "Buckler", "Focus",
  "One Hand Sword", "Two Hand Sword", "One Hand Mace", "Two Hand Mace", "Spear", "Dagger", "Warstaff", "Wand", "Staff", "Bow",
  "Crossbow", "Sceptre", "TrapTool", "Talisman", "Quiver", "Ring", "Amulet", "Belt", "Jewel", "LifeFlask", "ManaFlask",
  "UtilityFlask", "Relic", "Coin"]);

const out = {};
for (const [id, b] of Object.entries(bases)) {
  if (!CLASSES.has(b.item_class) || b.release_state !== "released" || /Unique|Verisium|Royale/.test(id)) continue;
  if (/^Rune(forged|mastered) /.test(b.name)) continue;
  const img = (b.visual_identity?.dds_file ?? "").replace(/^Art\/2DItems\//, "").replace(/\.dds$/, "");
  if (img && !out[b.name]) out[b.name] = img;
}
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(new URL("../src/poe2Art.json", import.meta.url), JSON.stringify(sorted) + "\n");
console.log(`${Object.keys(sorted).length} pictures`);
