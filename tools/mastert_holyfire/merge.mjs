// MasterT's STARS ALIGNED Holy Fire Elementalist (3.30, 4 Dec 2026) as one PoB code for My build:
// his mobalytics PoB (both versions), the cheaper "Stars NOT Aligned" first, one Animate Guardian set, and a short guide as notes.
//   node tools/mastert_holyfire/merge.mjs <his code.txt> tools/mastert_holyfire/notes.txt "MasterT Holy Fire Elementalist (PoB code).txt"
// The code is in the guide page's "Path of Building Code" box (the page blocks plain downloads: copy it from a browser).
import fs from 'fs'; import zlib from 'zlib';
const [codeFile, notesFile, out] = process.argv.slice(2);
const code = fs.readFileSync(codeFile, 'utf8').trim().replace(/^c=/, '');
let x = zlib.inflateSync(Buffer.from(code.replace(/-/g, '+').replace(/_/g, '/'), 'base64')).toString('utf8');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const NOT = 'Stars NOT Aligned';
// Put each list's NOT Aligned set first (My build shows stages in this order).
const front = (tag) => {
  const re = new RegExp(`<${tag} [^>]*>[\\s\\S]*?</${tag}>\\s*`, 'g');
  const sets = x.match(re) || [];
  const seen = new Set(), keep = [];
  for (const s of sets) { const t = (s.match(/title="([^"]*)"/) || [])[1]; if (seen.has(t)) continue; seen.add(t); keep.push(s); }
  keep.sort((a, b) => (b.includes(`title="${NOT}"`) ? 1 : 0) - (a.includes(`title="${NOT}"`) ? 1 : 0));
  let first = true;
  x = x.replace(re, () => { if (!first) return ''; first = false; return keep.join(''); });
};
for (const t of ['ItemSet', 'SkillSet', 'ConfigSet', 'Spec']) front(t);
const notes = fs.readFileSync(notesFile, 'utf8') + '\n' + ((x.match(/<Notes>([\s\S]*?)<\/Notes>/) || [, ''])[1].trim() || '(none)');
x = x.replace(/<Notes>[\s\S]*?<\/Notes>/, () => `<Notes>\n${esc(notes)}\n</Notes>`);
x = x.replace(/<PlayerStat [^>]*\/>\s*/g, '').replace(/<MinionStat [^>]*\/>\s*/g, '');
fs.writeFileSync(out.replace(/\.txt$/, '.xml'), x);
const outCode = zlib.deflateSync(Buffer.from(x, 'utf8'), { level: 9 }).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
fs.writeFileSync(out, outCode);
console.log('written', out, outCode.length, 'chars');
