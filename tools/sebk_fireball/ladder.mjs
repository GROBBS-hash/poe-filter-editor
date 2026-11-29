// SebK's life-stacking Fireball Gladiator (3.30, video cytG-TVmqSE) as a 6-step budget ladder for My build.
// Each step is a cheaper copy of his PoB (pobb.in/XV1WIKD4z8pC), checked in Path of Building on 29 Nov 2026.
//   node tools/sebk_fireball/ladder.mjs <scratch dir> tools/sebk_fireball/notes.txt "SebK Fireball life stacker (PoB code).txt"
// It downloads his PoB into the scratch dir (once), and writes the code plus an .xml and one .xml per step next to it.
import fs from 'fs'; import zlib from 'zlib'; import path from 'path';
const [dir, notesFile, out] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
const src = path.join(dir, 'sebk_XV1WIKD4z8pC.xml');
if (!fs.existsSync(src)) {
  const code = (await (await fetch('https://pobb.in/XV1WIKD4z8pC/raw')).text()).trim().replace(/-/g, '+').replace(/_/g, '/');
  fs.writeFileSync(src, zlib.inflateSync(Buffer.from(code, 'base64')).toString('utf8'));
}
const base = fs.readFileSync(src, 'utf8');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const escText = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---- edits on one copy of his PoB ----
const itemRe = id => new RegExp(`<Item id="${id}"[^>]*>[\\s\\S]*?</Item>`);
const setItem = (x, id, text) => x.replace(itemRe(id), `<Item id="${id}">\n${escText(text.trim())}\n</Item>`);
const restoreItem = (x, id) => x.replace(itemRe(id), base.match(itemRe(id))[0]);
const unsocket = (x, id) => x.replace(new RegExp(`<Socket itemId="${id}" `, 'g'), '<Socket itemId="0" ');
const resocket = (x, id, node) => x.replace(`<Socket itemId="0" nodeId="${node}"/>`, `<Socket itemId="${id}" nodeId="${node}"/>`);
const gem = (x, fromName, g) => x.replace(new RegExp(`<Gem ([^>]*)nameSpec="${fromName}"([^>]*)/>`, 'g'), all =>
  all.replace(/gemId="[^"]*"/, `gemId="${g.gemId}"`).replace(/skillId="[^"]*"/, `skillId="${g.skillId}"`).replace(/variantId="[^"]*"/, `variantId="${g.skillId}"`)
    .replace(/nameSpec="[^"]*"/, `nameSpec="${g.name}"`).replace(/level="\d+"/, `level="${g.level}"`).replace(/quality="\d+"/, `quality="${g.quality}"`));
const belt = (x, n) => x.replace(/<Item id="154" variant="\d+" variantAlt="\d+">([\s\S]*?)<\/Item>/, (all, body) =>
  `<Item id="154" variant="${n}" variantAlt="${n}">${body.replace(/Selected Variant: \d+/, `Selected Variant: ${n}`).replace(/Selected Alt Variant: \d+/, `Selected Alt Variant: ${n}`)}</Item>`);
const MASSIVE = 10, ECHOING = 4;

const ENHANCE = { gemId: 'Metadata/Items/Gems/SupportGemAdditionalQuality', skillId: 'SupportEnhance', name: 'Enhance', level: 4, quality: 0 };
const INC_CRIT = { gemId: 'Metadata/Items/Gems/SupportGemIncreasedCriticalDamage', skillId: 'SupportIncreasedCriticalDamage', name: 'Increased Critical Damage', level: 20, quality: 20 };
const GSE = { gemId: 'Metadata/Items/Gems/SupportGemGreaterSpellEcho', skillId: 'SupportGreaterSpellEcho', name: 'Greater Spell Echo', level: 3, quality: 20 };

// The claw GROBBS is buying (trade, 29 Nov, 3100c): Shaper's projectile + shrine on blind, no Harvest AoE quality.
const CLAW = `Rarity: UNIQUE
The Covetous Dark
Eye Gouger
Item Level: 85
Quality: 20
Sockets: B-R-G
LevelReq: 64
Implicits: 1
Grants 50 Life per Enemy Hit
104% increased Physical Damage
Adds 33 to 55 Physical Damage
Skills fire an additional Projectile
15% increased Area of Effect
Blind Enemies on Hit
Blind you inflict is permanent
Gain a random Shrine Buff for 15 seconds when you Blind a
non-Blinded Rare or Unique Enemy`;
const SIMPLEX = mods => `Rarity: RARE
Budget Idol
Simplex Amulet
Item Level: 85
LevelReq: 65
Implicits: 5
{crafted}Allocates Force of Darkness
-2 Prefix Modifiers allowed
-1 Suffix Modifier allowed
Implicit Modifiers Cannot Be Changed
100% increased Explicit Modifier magnitudes
${mods}`;
const HELICAL = (name, mods) => `Rarity: RARE
${name}
Helical Ring
Item Level: 85
LevelReq: 65
Implicits: 4
-2 Prefix Modifiers allowed
+1 Suffix Modifier allowed
Implicit Modifiers Cannot Be Changed
50% increased Suffix Modifier magnitudes
${mods}`;
// Listings seen on trade on 29 Nov (Covens), so these are buyable, not made up.
const AMU_80 = SIMPLEX('-30 to all Attributes\n+102% to Global Critical Strike Multiplier\n+347 to maximum Life');
const AMU_PLAIN = `Rarity: RARE
Cheap Amulet
Onyx Amulet
Item Level: 84
Implicits: 1
+12 to all Attributes
+85 to maximum Life
+32% to Global Critical Strike Multiplier
+40% to Fire Resistance
+30 to Dexterity`;
const RING_A = HELICAL('Cheap Loop A', '+22% to Cold Resistance\n+37% to Global Critical Strike Multiplier\n+113 to maximum Life\n+12% to all Elemental Resistances\n+33 to Dexterity and Intelligence');
const RING_B = HELICAL('Cheap Loop B', '+52% to Lightning Resistance\n+583 to Accuracy Rating\n+37% to Global Critical Strike Multiplier\n+98 to maximum Life');
const RING_C = HELICAL('Cheap Loop C', '+37% to Global Critical Strike Multiplier\n+98 to maximum Life\n+38% to Chaos Resistance\n+40% to Lightning Resistance');

// Item ids in his PoB: 50 amulet, 115 ring 1, 135 Kalandra's Touch (ring 2), 127 ring 3, 134 claw, 154 belt, 11 Voices (node 2491), 178 Reclaimed Malevolence.
// Reclaimed Malevolence (140d) and level 5 Awakened Enhance (150d each) add ~nothing in PoB, so they're left out.
const always = x => gem(unsocket(belt(setItem(x, 134, CLAW), MASSIVE), 178), 'Awakened Enhance', ENHANCE).replace(itemRe(178), '');
const s1 = x => setItem(setItem(setItem(setItem(unsocket(gem(always(x), 'Greater Spell Echo', INC_CRIT), 11), 115, RING_A), 127, RING_C), 135, RING_B), 50, AMU_PLAIN);
const s2 = x => gem(s1(x), 'Increased Critical Damage', GSE);
const s3 = x => setItem(restoreItem(s2(x), 135), 50, AMU_80);
const s4 = x => restoreItem(restoreItem(s3(x), 115), 127);
const s5 = x => resocket(s4(x), 11, 2491);
const s6 = x => belt(s5(x), ECHOING);
const STAGES = [
  ['Step 1: start (~130d)', s1],
  ['Step 2: + Greater Spell Echo (~210d, baseline)', s2],
  ['Step 3: + Kalandra and 80d amulet (~320d)', s3],
  ['Step 4: + cast speed rings (~400-480d)', s4],
  ['Step 5: + Voices (~650-725d)', s5],
  ['Step 6: + Echoing belt (~1800-1900d)', s6],
];

// ---- stitch the steps into one PoB (each with its own gear, gems, tree copy and config) ----
let items = '', itemSets = '', skillSets = '', specs = '', confs = '', off = 0, n = 0;
for (const [title, f] of STAGES) {
  n++;
  const x = f(base);
  fs.writeFileSync(path.join(dir, `step${n}.xml`), x); // handy for running PoB on one step
  const remap = s => s.replace(/itemId="(\d+)"/g, (_, i) => `itemId="${i === '0' ? 0 : +i + off}"`);
  let maxId = 0;
  for (const m of x.matchAll(/<Item id="(\d+)"([^>]*)>([\s\S]*?)<\/Item>/g)) { items += `<Item id="${+m[1] + off}"${m[2]}>${m[3]}</Item>\n`; maxId = Math.max(maxId, +m[1]); }
  itemSets += `<ItemSet id="${n}" title="${esc(title)}" useSecondWeaponSet="false">${remap(x.match(/<ItemSet [^>]*>([\s\S]*?)<\/ItemSet>/)[1])}</ItemSet>\n`;
  let skills = x.match(/<SkillSet [^>]*>([\s\S]*?)<\/SkillSet>/)[1].replace(/source="Item:(\d+):/g, (_, i) => `source="Item:${+i + off}:`);
  skills = skills.replace(/skillMinionItemSet="\d+"/g, `skillMinionItemSet="${n}"`);
  skillSets += `<SkillSet id="${n}" title="${esc(title)}">${skills}</SkillSet>\n`;
  const spec = x.match(/<Spec ([^>]*)>([\s\S]*?)<\/Spec>/);
  specs += `<Spec title="${esc(title)}" ${spec[1].replace(/\s*title="[^"]*"/, '')}>${remap(spec[2])}</Spec>\n`;
  confs += `<ConfigSet id="${n}" title="${esc(title)}">${x.match(/<ConfigSet [^>]*>([\s\S]*?)<\/ConfigSet>/)[1]}</ConfigSet>\n`;
  off += maxId + 1;
}
let x = base;
x = x.replace(/(<Items [^>]*>)[\s\S]*<\/Items>/, (all, open) => `${open.replace(/activeItemSet="\d+"/, 'activeItemSet="1"')}\n${items}${itemSets}</Items>`);
x = x.replace(/(<Skills [^>]*>)[\s\S]*<\/Skills>/, (all, open) => `${open.replace(/activeSkillSet="\d+"/, 'activeSkillSet="1"')}\n${skillSets}</Skills>`);
x = x.replace(/(<Tree [^>]*>)[\s\S]*?<\/Tree>/, (all, open) => `${open.replace(/activeSpec="\d+"/, 'activeSpec="1"')}\n${specs}</Tree>`);
x = x.replace(/(<Config [^>]*>)[\s\S]*<\/Config>/, (all, open) => `${open.replace(/activeConfigSet="\d+"/, 'activeConfigSet="1"')}\n${confs}</Config>`);
x = x.replace(/<PlayerStat [^>]*\/>\s*/g, '').replace(/<MinionStat [^>]*\/>\s*/g, '');
x = x.replace(/<Import [^>]*\/>/, '<Import/>');
x = x.replace(/<Notes>[\s\S]*?<\/Notes>/, () => `<Notes>\n${esc(fs.readFileSync(notesFile, 'utf8'))}\n</Notes>`);
fs.writeFileSync(path.join(dir, path.basename(out).replace(/\.txt$/, '.xml')), x);
const code = zlib.deflateSync(Buffer.from(x, 'utf8'), { level: 9 }).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
fs.writeFileSync(out, code);
console.log('written', out, code.length, 'chars;', STAGES.length, 'steps');
