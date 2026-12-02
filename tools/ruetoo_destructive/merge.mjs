// Ruetoo's Luminary Merc Bot (Destructive Link), his 3.30 sheet (2 Dec 2026), as one PoB code for My build:
// the levelling-to-budget PoB (8 stages + two Mercenary gear sets), then his "Luminary Endgame" pair (you + Mercenary).
// Re-run when he updates them (check his sheet for new links):
//   node tools/ruetoo_destructive/merge.mjs <scratch dir> tools/ruetoo_destructive/notes.txt "Ruetoo Destructive Link Merc (PoB code).txt"
// Downloads the codes from pobb.in into the scratch dir (once) and writes the code plus an .xml next to it.
import fs from 'fs'; import zlib from 'zlib'; import path from 'path';
const [dir, notesFile, out] = process.argv.slice(2);
const MAIN = 'Sxucs8oJswYU', END_YOU = 'ksYiAMLU4UsB', END_MERC = 'Jjla3u6P_sQm';
fs.mkdirSync(dir, { recursive: true });
const load = async (id) => {
  const f = path.join(dir, `${id}.xml`);
  if (!fs.existsSync(f)) {
    const code = (await (await fetch(`https://pobb.in/${id}/raw`)).text()).trim().replace(/-/g, '+').replace(/_/g, '/');
    fs.writeFileSync(f, zlib.inflateSync(Buffer.from(code, 'base64')).toString('utf8'));
  }
  return fs.readFileSync(f, 'utf8');
};
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];
const notesOf = x => (x.match(/<Notes>([\s\S]*?)<\/Notes>/) || [, ''])[1].trim();

let x = await load(MAIN);
const you = await load(END_YOU), merc = await load(END_MERC);
const END = 'Endgame (level 100)';
const MERC_SETS = { 'Merc Gear for Swap': 'Mercenary: at the swap', 'Merc Budget': 'Mercenary: budget' };

// His two Mercenary gear sets get names My build knows ("mercenar").
for (const [from, to] of Object.entries(MERC_SETS)) x = x.replace(`title="${from}"`, `title="${esc(to)}"`);

// Items of the endgame PoBs, renumbered after the main one's.
let nItem = Math.max(...[...x.matchAll(/<Item [^>]*\bid="(\d+)"/g)].map(m => +m[1]));
let nSet = Math.max(...[...x.matchAll(/<ItemSet [^>]*\bid="(\d+)"/g)].map(m => +m[1]));
let newItems = '';
const takeItems = (src) => {
  const off = nItem;
  for (const m of src.matchAll(/<Item ([^>]*)>([\s\S]*?)<\/Item>/g)) {
    const n = +attr(m[1], 'id') + off;
    newItems += `<Item ${m[1].replace(/\bid="\d+"/, `id="${n}"`)}>${m[2]}</Item>\n`;
    nItem = Math.max(nItem, n);
  }
  return s => s.replace(/itemId="(\d+)"/g, (_, n) => `itemId="${n === '0' ? 0 : +n + off}"`)
    .replace(/source="Item:(\d+):/g, (_, n) => `source="Item:${+n + off}:`);
};
const firstSet = (src) => {
  const items = src.match(/<Items [^>]*>/)[0];
  const active = attr(items, 'activeItemSet');
  const sets = [...src.matchAll(/<ItemSet ([^>]*)>([\s\S]*?)<\/ItemSet>/g)];
  return (sets.find(m => attr(m[1], 'id') === active) || sets[0])[2];
};

// Endgame, you: tree (with its jewels), gear, gems, config.
const remapYou = takeItems(you);
const youSpec = you.match(/<Spec ([^>]*)>([\s\S]*?)<\/Spec>/);
const youSkills = you.match(/<SkillSet [^>]*>([\s\S]*?)<\/SkillSet>/)[1];
const youConf = you.match(/<ConfigSet [^>]*>([\s\S]*?)<\/ConfigSet>/)[1];
const youSetId = ++nSet;
let itemSets = `<ItemSet id="${youSetId}" title="${END}" useSecondWeaponSet="false">${remapYou(firstSet(you))}</ItemSet>\n`;

// Endgame, Mercenary: his gear (the PoB is the Mercenary played as a character; its gems are his auras' stand-ins).
const remapMerc = takeItems(merc);
itemSets += `<ItemSet id="${++nSet}" title="Mercenary: endgame" useSecondWeaponSet="false">${remapMerc(firstSet(merc))}</ItemSet>\n`;

// The Mercenary's own skills, from Ruetoo's notes: Frost Blades (EDwA + Hypothermia Tier 3, Greater Faster Attacks),
// Static Strike with More Duration, one movement skill.
const gem = (name, id, skillId) =>
  `<Gem nameSpec="${name}" gemId="Metadata/Items/Gems/${id}" skillId="${skillId}" level="20" quality="0" enabled="true"/>`;
const mercSkills = [
  `<Skill enabled="true" label="" mainActiveSkill="1" includeInFullDPS="false">` +
    gem('Frost Blades', 'SkillGemFrostBlades', 'FrostBlades') +
    gem('Elemental Damage with Attacks', 'SupportGemWeaponElementalDamage', 'SupportElementalDamageWithAttacks') +
    gem('Hypothermia', 'SupportGemDamageAgainstChilled', 'SupportHypothermia') +
    gem('Faster Attacks', 'SupportGemFasterAttack', 'SupportFasterAttacks') + `</Skill>`,
  `<Skill enabled="true" label="" mainActiveSkill="1" includeInFullDPS="false">` +
    gem('Static Strike', 'SkillGemStaticStrike', 'StaticStrike') + gem('More Duration', 'SupportGemIncreasedDuration', 'SupportIncreasedDuration') + `</Skill>`,
  `<Skill enabled="true" label="" mainActiveSkill="1" includeInFullDPS="false">` + gem('Dash', 'SkillGemQuickDash', 'QuickDash') + `</Skill>`,
].join('\n');
let nSkill = Math.max(...[...x.matchAll(/<SkillSet [^>]*\bid="(\d+)"/g)].map(m => +m[1]));
let skillSets = `<SkillSet id="${++nSkill}" title="${END}">${remapYou(youSkills)}</SkillSet>\n`;
for (const t of ['Mercenary: at the swap', 'Mercenary: budget', 'Mercenary: endgame'])
  skillSets += `<SkillSet id="${++nSkill}" title="${esc(t)}">\n${mercSkills}\n</SkillSet>\n`;
const spec = `<Spec title="${END}" ${youSpec[1].replace(/\s*title="[^"]*"/, '')}>${remapYou(youSpec[2])}</Spec>\n`;
let nConf = Math.max(...[...x.matchAll(/<ConfigSet [^>]*\bid="(\d+)"/g)].map(m => +m[1]));
const conf = `<ConfigSet id="${++nConf}" title="${END}">${youConf}</ConfigSet>\n`;

x = x.replace(/(\n?\s*<ItemSet )/, `\n${newItems}$1`);            // new items before the first gear set
x = x.replace(/<\/Items>/, `${itemSets}</Items>`);
x = x.replace(/<\/Skills>/, `${skillSets}</Skills>`);
x = x.replace(/<\/Tree>/, `${spec}</Tree>`);
x = x.replace(/<\/Config>/, `${conf}</Config>`);
x = x.replace(/<PlayerStat [^>]*\/>\s*/g, '').replace(/<MinionStat [^>]*\/>\s*/g, '');

// Notes: the guide for GROBBS, then Ruetoo's own notes from all three PoBs (Wickerman list, crafts).
const theirs = [notesOf(x), '\n---- Endgame crafts (his "Luminary Endgame" PoB) ----\n' + notesOf(you),
  '\n---- Mercenary endgame (his Mercenary PoB) ----\n' + notesOf(merc)].join('\n');
const notes = fs.readFileSync(notesFile, 'utf8') + '\n' + theirs
  .replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
x = x.replace(/<Notes>[\s\S]*?<\/Notes>/, () => `<Notes>\n${esc(notes)}\n</Notes>`);

fs.writeFileSync(out.replace(/\.txt$/, '.xml'), x);
const code = zlib.deflateSync(Buffer.from(x, 'utf8'), { level: 9 }).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
fs.writeFileSync(out, code);
console.log('written', out, code.length, 'chars; items', nItem, 'gear sets', nSet, 'gem sets', nSkill);
