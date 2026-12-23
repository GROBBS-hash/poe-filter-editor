// Every picture Lodestone saved is kept (the app itself only keeps the newest 15 of each kind) and read again with today's
// code. A picture that used to read right and now reads differently is a reader that got worse.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { DATA, GAMES, MAIN, OUT, readJson, REPO, writeJson } from "./common.mjs";

const KEEP = 150; // pictures, newest first
const DIR = path.join(OUT, "pictures");
const FROM = { shop: path.join(DATA, "shop-pictures"), poe1: path.join(GAMES, "Path of Exile", "ReaderSnapshots"), poe2: path.join(GAMES, "Path of Exile 2", "ReaderSnapshots") };

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** The app's plain 32-bit .bmp as a .png, a tenth of the size. */
export function bmpToPng(b) {
  const w = b.readInt32LE(18), hh = b.readInt32LE(22), h = Math.abs(hh), raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    let s = 54 + (hh > 0 ? h - 1 - y : y) * w * 4, d = y * (w * 3 + 1) + 1;
    for (let x = 0; x < w; x++, s += 4, d += 3) { raw[d] = b[s + 2]; raw[d + 1] = b[s + 1]; raw[d + 2] = b[s]; }
  }
  const part = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(8 + t.length); o.writeUInt32BE(data.length, 0); t.copy(o, 4); o.writeUInt32BE(crc(t), 4 + t.length); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", zlib.deflateSync(raw, { level: 3 })), part("IEND", Buffer.alloc(0))]);
}

function collect() {
  fs.mkdirSync(DIR, { recursive: true });
  let added = 0;
  for (const [kind, from] of Object.entries(FROM)) for (const f of fs.existsSync(from) ? fs.readdirSync(from) : []) {
    const to = path.join(DIR, `${f.replace(/^read-|\.bmp$/g, "")}-${kind}.png`);
    if (!f.endsWith(".bmp") || fs.existsSync(to)) continue;
    const note = path.join(from, f.replace(/bmp$/, "txt"));
    if (!fs.existsSync(note)) continue; // still being written
    fs.writeFileSync(to, bmpToPng(fs.readFileSync(path.join(from, f))));
    fs.copyFileSync(note, to.replace(/png$/, "txt"));
    added++;
  }
  // The oldest go when there are too many (only copies this script made).
  const all = fs.readdirSync(DIR).filter((f) => /^\d+-(shop|poe1|poe2)\.png$/.test(f)).sort();
  for (const f of all.slice(0, Math.max(0, all.length - KEEP))) { fs.rmSync(path.join(DIR, f)); fs.rmSync(path.join(DIR, f.replace(/png$/, "txt")), { force: true }); }
  return added;
}

/** What the note says was in the price box when the picture was taken: only when it was read back right then. */
export function filledIn(note) {
  const m = /^(?:Shop key: filled in|Sell:|Reprice:) (\d+) ([\w ]+? Orb), read back Some\((\d+)\)/.exec(note);
  return m && m[1] === m[3] ? { number: Number(m[1]), orb: m[2] } : null;
}
const alike = (a, b) => { if (!a.length && !b.length) return 1; const s = new Set(b); return (2 * a.filter((x) => s.has(x)).length) / (a.length + b.length); };

/** What got worse since it was last fine. */
export function compare(now, was, notes) {
  const bad = [];
  for (const [id, n] of Object.entries(now)) {
    const want = filledIn(notes[id] ?? ""), old = was[id];
    if (n.error) bad.push(`${id}: couldn't be read at all (${n.error})`);
    else if (want && (n.box?.number !== want.number || n.box?.orb !== want.orb)) bad.push(`${id}: the price box held ${want.number} ${want.orb}, now reads ${n.box ? `${n.box.number} ${n.box.orb}` : "as no price box"}`);
    else if (old && JSON.stringify(old.box ?? null) !== JSON.stringify(n.box ?? null)) bad.push(`${id}: price box read ${JSON.stringify(old.box ?? null)}, now ${JSON.stringify(n.box ?? null)}`);
    else if (old && (JSON.stringify(old.bag) !== JSON.stringify(n.bag) || JSON.stringify(old.tab) !== JSON.stringify(n.tab))) bad.push(`${id}: the full squares of the bag or shop tab are seen differently`);
    else if (old && alike(old.lines, n.lines) < 0.9) bad.push(`${id}: a good part of the words read differently (${Math.round(alike(old.lines, n.lines) * 100)}% the same)`);
  }
  return bad;
}

export function pictures() {
  const added = collect(), out = path.join(OUT, "pictures-now.json"), base = path.join(OUT, "pictures-good.json");
  fs.rmSync(out, { force: true });
  const r = spawnSync("cargo", ["test", "-p", "poe-filter-editor", "--no-default-features", "--lib", "saved_pictures", "--", "--ignored"], { cwd: REPO, encoding: "utf8", timeout: 600_000,
    env: { ...process.env, CARGO_TARGET_DIR: path.join(MAIN, "target", "claude"), PICS_DIR: DIR, PICS_OUT: out } });
  const now = readJson(out);
  if (!now) return { ok: false, bad: ["The picture check didn't run"], detail: (r.stderr ?? String(r.error)).slice(-1500) };
  const was = readJson(base, {}), notes = Object.fromEntries(Object.keys(now).map((id) => { try { return [id, fs.readFileSync(path.join(DIR, `${id}.txt`), "utf8")]; } catch { return [id, ""]; } }));
  const bad = compare(now, was, notes);
  // New ones join the good list as they read today; a changed one stays on it as it was, so it's reported until it's fixed.
  writeJson(base, Object.fromEntries(Object.entries(now).filter(([, n]) => !n.error).map(([id, n]) => [id, was[id] ?? n])));
  const held = Object.keys(now).filter((id) => filledIn(notes[id])).length;
  return { ok: !bad.length, bad, seen: Object.keys(now).length, added, held };
}
if (process.argv[1]?.endsWith("pictures.mjs")) console.log(JSON.stringify(pictures(), null, 1));
