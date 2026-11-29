// Stitch Redvile's KB Necromancer levelling PoB and his six EK shrine tiers (his sheet, 3.30 tab, 29 Nov 2026)
// into one PoB code for My build. Re-run when he updates his PoBs (the links are below; check his sheet for new ones):
//   node tools/redvile_ek/merge.mjs <scratch dir> tools/redvile_ek/notes.txt "Redvile EK shrine stacker (PoB code).txt"
// It downloads the codes from pobb.in into the scratch dir (once), and writes the code plus an .xml next to it.
import fs from 'fs'; import zlib from 'zlib'; import path from 'path';
const [dir, notesFile, out] = process.argv.slice(2);
const IDS = { 'lv_3f6OilA5w4Kv.xml': '3f6OilA5w4Kv', 'pob_0M1bmTSy3DyM.xml': '0M1bmTSy3DyM', 'pob_MjMUkPJPZ2t0.xml': 'MjMUkPJPZ2t0',
  'pob_GzJpxEcpU4Jx.xml': 'GzJpxEcpU4Jx', 'pob_RJFe8O1A5p74.xml': 'RJFe8O1A5p74', 'pob_-45yDcBbIFAh.xml': '-45yDcBbIFAh', 'pob_nemJgSVXLhUP.xml': 'nemJgSVXLhUP' };
fs.mkdirSync(dir, { recursive: true });
for (const [f, id] of Object.entries(IDS)) {
  if (fs.existsSync(path.join(dir, f))) continue;
  const code = (await (await fetch(`https://pobb.in/${id}/raw`)).text()).trim().replace(/-/g, '+').replace(/_/g, '/');
  fs.writeFileSync(path.join(dir, f), zlib.inflateSync(Buffer.from(code, 'base64')).toString('utf8'));
}
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const TURTLE = 'Metadata/Monsters/LeagueAzmeri/SpecialCorpses/TurtleHigh';
const EK = [
  ['pob_0M1bmTSy3DyM.xml', 'EK Low budget (200d, 400% rarity)'],
  ['pob_MjMUkPJPZ2t0.xml', 'EK Mid budget (450d, Headhunter)'],
  ['pob_GzJpxEcpU4Jx.xml', 'EK Mid-high budget (700d+, 550% rarity)'],
  ['pob_RJFe8O1A5p74.xml', 'EK High budget (1500d+, 600% rarity)'],
  ['pob_-45yDcBbIFAh.xml', 'EK Giga budget: weapon swap (3-4 mirrors)'],
  ['pob_nemJgSVXLhUP.xml', 'EK Giga budget: Original Sin (4-5 mirrors)'],
];

let base = read('lv_3f6OilA5w4Kv.xml');
// Levelling: drop the optional "Level 28 KB" gem set (no tree or gear of its own) and the untitled empty gear set.
base = base.replace(/<SkillSet id="3" title="Level 28 KB Optional[^"]*">[\s\S]*?<\/SkillSet>\s*/, '');
base = base.replace(/<ItemSet id="1" useSecondWeaponSet="false">[\s\S]*?<\/ItemSet>\s*/, '');

let maxItem = Math.max(...[...base.matchAll(/<Item id="(\d+)"/g)].map(m => +m[1]));
let maxSet = Math.max(...[...base.matchAll(/<ItemSet id="(\d+)"/g)].map(m => +m[1]));
let maxSkill = Math.max(...[...base.matchAll(/<SkillSet id="(\d+)"/g)].map(m => +m[1]));
let maxConf = Math.max(...[...base.matchAll(/<ConfigSet id="(\d+)"/g)].map(m => +m[1]));
// Name the levelling config so PoB's config list reads well.
base = base.replace(/<ConfigSet id="1" title="Default">/, '<ConfigSet id="1" title="Levelling (KB Necromancer)">');

let items = '', itemSets = '', skillSets = '', specs = '', confs = '';
for (const [f, title] of EK) {
  const x = read(f);
  const off = maxItem;
  const remap = s => s.replace(/itemId="(\d+)"/g, (_, n) => `itemId="${n === '0' ? 0 : +n + off}"`);
  for (const m of x.matchAll(/<Item id="(\d+)"([^>]*)>([\s\S]*?)<\/Item>/g)) {
    items += `<Item id="${+m[1] + off}"${m[2]}>${m[3]}</Item>\n`;
    maxItem = Math.max(maxItem, +m[1] + off);
  }
  const setId = ++maxSet;
  const set = x.match(/<ItemSet [^>]*>([\s\S]*?)<\/ItemSet>/)[1];
  itemSets += `<ItemSet id="${setId}" title="${esc(title)}" useSecondWeaponSet="false">${remap(set)}</ItemSet>\n`;
  let skills = x.match(/<SkillSet [^>]*>([\s\S]*?)<\/SkillSet>/)[1];
  skills = skills.replace(/source="Item:(\d+):/g, (_, n) => `source="Item:${+n + off}:`);
  skills = skills.replace(/skillMinionItemSet="\d+"/g, `skillMinionItemSet="${setId}"`);
  // Redvile: "Raise spectre: Perfect turtle + …" on every tier. Put the turtle on the gem so PoB and the app show it.
  skills = skills.replace(/<Gem ([^>]*nameSpec="Raise Spectre"[^>]*?)\s*\/>/g, (all, a) =>
    a.includes('skillMinion=') ? all.replace(/skillMinion="[^"]*"/, `skillMinion="${TURTLE}"`) : `<Gem ${a} skillMinion="${TURTLE}"/>`);
  skillSets += `<SkillSet id="${++maxSkill}" title="${esc(title)}">${skills}</SkillSet>\n`;
  const spec = x.match(/<Spec ([^>]*)>([\s\S]*?)<\/Spec>/);
  const attrs = spec[1].replace(/\s*title="[^"]*"/, '');
  specs += `<Spec title="${esc(title)}" ${attrs}>${remap(spec[2])}</Spec>\n`;
  const conf = x.match(/<ConfigSet [^>]*>([\s\S]*?)<\/ConfigSet>/)[1];
  confs += `<ConfigSet id="${++maxConf}" title="${esc(title)}">${conf}</ConfigSet>\n`;
}

let x = base;
x = x.replace(/(<Items [^>]*>)/, `$1`).replace(/<\/Items>/, `${items}${itemSets}</Items>`);
x = x.replace(/<\/Skills>/, `${skillSets}</Skills>`);
x = x.replace(/<\/Tree>/, `${specs}</Tree>`);
x = x.replace(/<\/Config>/, `${confs}</Config>`);
// Open on the first stage; the build is Witch, ending as Elementalist.
x = x.replace(/<Tree activeSpec="\d+">/, '<Tree activeSpec="1">').replace(/activeSkillSet="\d+"/, 'activeSkillSet="1"').replace(/activeItemSet="\d+"/, 'activeItemSet="2"').replace(/activeConfigSet="\d+"/, 'activeConfigSet="1"');
x = x.replace(/<Build ([^>]*)>/, (all, a) => '<Build ' + a.replace(/ascendClassName="[^"]*"/, 'ascendClassName="Elementalist"').replace(/level="\d+"/, 'level="100"') + '>');
x = x.replace(/<PlayerStat [^>]*\/>\s*/g, '').replace(/<MinionStat [^>]*\/>\s*/g, '');
// The spectre list: the turtle and the two second spectres Redvile names.
const lib = [TURTLE, 'Metadata/Monsters/LeagueAzmeri/SpecialCorpses/CasterDemonMid', 'Metadata/Monsters/LeagueAzmeri/SpecialCorpses/TigerMid']
  .map(id => `<Spectre id="${id}"/>`).join('\n');
x = x.replace(/<\/Build>/, `${lib}\n</Build>`);
// His levelling PoB's own notes (already escaped) go last, word for word.
const lvNotes = base.match(/<Notes>([\s\S]*?)<\/Notes>/)[1].trim();
x = x.replace(/<Notes>[\s\S]*?<\/Notes>/, () => `<Notes>\n${esc(fs.readFileSync(notesFile, 'utf8'))}\n${lvNotes}\n</Notes>`);
fs.writeFileSync(out.replace(/\.txt$/, '.xml'), x);
const code = zlib.deflateSync(Buffer.from(x, 'utf8'), { level: 9 }).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
fs.writeFileSync(out, code);
console.log('written', out, code.length, 'chars; items', maxItem);
