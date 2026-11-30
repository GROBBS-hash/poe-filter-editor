// Stitch Ruetoo's three Dual Strike of Ambidexterity Gladiator PoBs (his sheet, 30 Nov 2026) into one PoB code
// for My build, one stage each. Re-run when he updates them (check his sheet for new links):
//   node tools/ruetoo_dualstrike/merge.mjs <scratch dir> tools/ruetoo_dualstrike/notes.txt "Ruetoo Dual Strike Gladiator (PoB code).txt"
// Downloads the codes from pobb.in into the scratch dir (once) and writes the code plus an .xml next to it.
import fs from 'fs'; import zlib from 'zlib'; import path from 'path';
const [dir, notesFile, out] = process.argv.slice(2);
const STAGES = [
  ['RXcK5z_zh9KP', 'Dual Strike Cheap (~45d)'],
  ['usfhUCWV69G2', 'Dual Strike new claw swap (~130d)'],
  ['FPbj0xSoNpgI', 'Crit Dual Strike (800d+)'],
];
fs.mkdirSync(dir, { recursive: true });
for (const [id] of STAGES) {
  const f = path.join(dir, `${id}.xml`);
  if (fs.existsSync(f)) continue;
  const code = (await (await fetch(`https://pobb.in/${id}/raw`)).text()).trim().replace(/-/g, '+').replace(/_/g, '/');
  fs.writeFileSync(f, zlib.inflateSync(Buffer.from(code, 'base64')).toString('utf8'));
}
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];

let items = '', itemSets = '', skillSets = '', specs = '', confs = '';
let nItem = 0, nSet = 0, nSkill = 0, nSpec = 0, nConf = 0;
const firstSet = [];
for (const [id, title] of STAGES) {
  const x = fs.readFileSync(path.join(dir, `${id}.xml`), 'utf8');
  const off = nItem;
  const remap = s => s.replace(/itemId="(\d+)"/g, (_, n) => `itemId="${n === '0' ? 0 : +n + off}"`);
  for (const m of x.matchAll(/<Item ([^>]*)>([\s\S]*?)<\/Item>/g)) {
    const n = +attr(m[1], 'id') + off;
    items += `<Item ${m[1].replace(/\bid="\d+"/, `id="${n}"`)}>${m[2]}</Item>\n`;
    nItem = Math.max(nItem, n);
  }
  // Every gear set: the first is the stage's own (named like the stage), others keep their name ("Animate Guardian").
  let k = 0, setMap = {};
  for (const m of x.matchAll(/<ItemSet ([^>]*)>([\s\S]*?)<\/ItemSet>/g)) {
    const sid = ++nSet; setMap[attr(m[1], 'id')] = sid;
    const own = attr(m[1], 'title');
    const t = k++ === 0 ? title : (own || `${title} gear ${k}`);
    if (k === 1) firstSet.push(sid);
    itemSets += `<ItemSet id="${sid}" title="${esc(t)}" useSecondWeaponSet="false">${remap(m[2])}</ItemSet>\n`;
  }
  let skills = x.match(/<SkillSet [^>]*>([\s\S]*?)<\/SkillSet>/)[1];
  skills = skills.replace(/source="Item:(\d+):/g, (_, n) => `source="Item:${+n + off}:`);
  skills = skills.replace(/skillMinionItemSet="(\d+)"/g, (_, n) => `skillMinionItemSet="${setMap[n] ?? setMap[Object.keys(setMap).pop()]}"`);
  skillSets += `<SkillSet id="${++nSkill}" title="${esc(title)}">${skills}</SkillSet>\n`;
  const spec = x.match(/<Spec ([^>]*)>([\s\S]*?)<\/Spec>/);
  specs += `<Spec title="${esc(title)}" ${spec[1].replace(/\s*title="[^"]*"/, '')}>${remap(spec[2])}</Spec>\n`; nSpec++;
  confs += `<ConfigSet id="${++nConf}" title="${esc(title)}">${x.match(/<ConfigSet [^>]*>([\s\S]*?)<\/ConfigSet>/)[1]}</ConfigSet>\n`;
}

let x = fs.readFileSync(path.join(dir, `${STAGES[0][0]}.xml`), 'utf8');
x = x.replace(/(<Items [^>]*>)[\s\S]*<\/Items>/, (_, open) => `${open.replace(/activeItemSet="\d+"/, `activeItemSet="${firstSet[0]}"`)}\n${items}${itemSets}</Items>`);
x = x.replace(/(<Skills [^>]*>)[\s\S]*<\/Skills>/, (_, open) => `${open.replace(/activeSkillSet="\d+"/, 'activeSkillSet="1"')}\n${skillSets}</Skills>`);
x = x.replace(/(<Tree [^>]*>)[\s\S]*<\/Tree>/, (_, open) => `${open.replace(/activeSpec="\d+"/, 'activeSpec="1"')}\n${specs}</Tree>`);
x = x.replace(/(<Config [^>]*>)[\s\S]*<\/Config>/, (_, open) => `${open.replace(/activeConfigSet="\d+"/, 'activeConfigSet="1"')}\n${confs}</Config>`);
x = x.replace(/<PlayerStat [^>]*\/>\s*/g, '').replace(/<MinionStat [^>]*\/>\s*/g, '');
x = x.replace(/<Notes>[\s\S]*?<\/Notes>/, () => `<Notes>\n${esc(fs.readFileSync(notesFile, 'utf8'))}\n</Notes>`);
fs.writeFileSync(out.replace(/\.txt$/, '.xml'), x);
const code = zlib.deflateSync(Buffer.from(x, 'utf8'), { level: 9 }).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
fs.writeFileSync(out, code);
console.log('written', out, code.length, 'chars; items', nItem, 'gear sets', nSet);
