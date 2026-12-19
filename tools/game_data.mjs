// Keeps the game data that updates itself in the app fresh (19 Dec 2026; the whole story is in core/src/datafeed.rs).
// .github/workflows/game-data.yml runs it once a day; it works the same on a PC:
//
//   node tools/game_data.mjs            rebuild when the game's files changed (and every Monday), then update feed.json
//   node tools/game_data.mjs --force    rebuild anyway
//   node tools/game_data.mjs --sync     no rebuild: only bring core/data/feed.json in line with the files
//                                       (run it after building one of them by hand, before committing)
//
// A day without a patch stops after the downloads: feed.json keeps a fingerprint of the game files the data was built
// from. Mondays rebuild anyway, for poe2db's mod weights (its own estimates, which change without a patch).
// Each file is built by its own tool. A tool that fails, or a result that looks broken (not the right data, or a part
// of it much smaller than before), leaves that file as it was; the others still update, and the run ends with an error
// so GitHub shows it in red.
// feed.json gives each file its checksum and a version: the UTC time it last changed (202612190641). The app downloads
// a file when GitHub's version is newer than its own and the checksum differs.

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "core", "data");
const FEED = path.join(DATA, "feed.json");
const UA = { headers: { "User-Agent": "Lodestone game data job (+https://github.com/GROBBS-hash/poe-filter-editor)" } };
const POE2 = "https://repoe-fork.github.io/poe2";
const CSV = "https://raw.githubusercontent.com/repoe-fork/dat-export/develop/current/poe2/heuristics/csv";
const TABLES = ["BaseItemTypes", "ItemClasses", "GoldBaseTypePrices", "GoldModPrices", "Mods"];
/** A part of a file (a list, or the names in an object) may shrink to this share of what it was, no further. */
const KEEP = 0.6;
/** Fields that only say when or from what a file was built: a build that changes nothing else keeps the old file, so
 * a Monday rebuild of unchanged data doesn't send every app a "new" copy. */
const STAMPS = ["built"];

const args = process.argv.slice(2);
const force = args.includes("--force");
const syncOnly = args.includes("--sync");

/** Same as datafeed::sha256 in the app: Windows line endings count as plain ones. */
const sha256 = (text) => createHash("sha256").update(text.replace(/\r\n/g, "\n"), "utf8").digest("hex");
const read = (name) => fs.readFileSync(path.join(DATA, name), "utf8");
const now = () => Number(new Date().toISOString().slice(0, 16).replace(/\D/g, ""));

const feed = JSON.parse(fs.readFileSync(FEED, "utf8"));
const failed = [];

// ---------- 1. the game's files ----------

const work = fs.mkdtempSync(path.join(os.tmpdir(), "lodestone-game-data-"));
const dirs = { poe2: path.join(work, "poe2"), poe1: path.join(work, "poe1"), csv: path.join(work, "csv"), poe2db: path.join(work, "poe2db") };
for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });

async function download(url, dest) {
  const r = await fetch(url, UA);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const text = await r.text();
  fs.writeFileSync(dest, text);
  return text;
}

/** The Currency Exchange's hourly digest, from the last hour that has one. */
async function digest(game, dest) {
  const hour = Math.floor(Date.now() / 3600000) * 3600;
  for (let back = 1; back <= 6; back++) {
    const r = await fetch(`https://web.poecdn.com/api/currency-exchange/${game ? game + "/" : ""}${hour - back * 3600}`, UA);
    if (r.ok) { fs.writeFileSync(dest, await r.text()); return; }
  }
  throw new Error(`no ${game || "poe1"} exchange digest in the last 6 hours`);
}

let fingerprint = feed.source ?? "";
let rebuild = false;
if (!syncOnly) {
  const sources = await Promise.all([
    download(`${POE2}/base_items.min.json`, path.join(dirs.poe2, "base_items.min.json")),
    download(`${POE2}/mods.min.json`, path.join(dirs.poe2, "mods.min.json")),
    download("https://repoe-fork.github.io/base_items.min.json", path.join(dirs.poe1, "base_items.min.json")),
    ...TABLES.map((t) => download(`${CSV}/${t}.csv`, path.join(dirs.csv, `${t}.csv`))),
  ]);
  fingerprint = createHash("sha256").update(sources.join("\u0000")).digest("hex");
  const monday = new Date().getUTCDay() === 1;
  rebuild = force || monday || fingerprint !== feed.source;
  console.log(rebuild
    ? `Rebuilding (${force ? "asked to" : fingerprint !== feed.source ? "the game's files changed" : "Monday: fresh poe2db weights"}).`
    : "The game's files haven't changed: nothing to rebuild.");
}

// ---------- 2. rebuild ----------

/** Every list in the data, by where it is ("bases", "files.poe2"), with its length: what a broken build loses. */
function parts(value, at = "", out = {}) {
  if (Array.isArray(value)) out[at || "list"] = value.length;
  else if (value && typeof value === "object") {
    out[at || "names"] = Object.keys(value).length;
    for (const [k, v] of Object.entries(value)) if (v && typeof v === "object" && at.split(".").length < 2) parts(v, at ? `${at}.${k}` : k, out);
  }
  return out;
}

/** Why a new build of a file can't be used, or "" when it can. */
function problem(oldText, newText) {
  let next;
  try { next = JSON.parse(newText); } catch (e) { return `not JSON: ${e.message}`; }
  if (!oldText) return "";
  const was = parts(JSON.parse(oldText)), is = parts(next);
  for (const [k, n] of Object.entries(was)) {
    if (n >= 10 && (is[k] ?? 0) < n * KEEP) return `${k} went from ${n} to ${is[k] ?? 0}`;
  }
  return "";
}

/** Runs one file's tool; keeps the old file when the tool fails or what it made looks broken. */
function build(name, cmd, cmdArgs) {
  const file = path.join(DATA, name);
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  console.log(`\n== ${name}: ${cmd} ${cmdArgs.join(" ")}`);
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: "inherit" });
  const after = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const why = r.status !== 0 ? `the tool stopped (${r.error?.message ?? `exit ${r.status}`})` : problem(before, after);
  if (why) {
    console.log(`!! ${name} kept as it was: ${why}`);
    failed.push(name);
    if (before) fs.writeFileSync(file, before); else fs.rmSync(file, { force: true });
  } else if (before && sameData(before, after)) fs.writeFileSync(file, before);
}

function sameData(a, b) {
  const strip = (t) => { const v = JSON.parse(t); if (v && !Array.isArray(v)) for (const k of STAMPS) delete v[k]; return JSON.stringify(v); };
  return strip(a) === strip(b);
}

if (rebuild) {
  const python = process.platform === "win32" ? "python" : "python3";
  const p2 = dirs.poe2;
  build("poe2_craft.json", python, ["-I", "tools/build_craft_data2.py", p2, dirs.poe2db]);
  build("poe2_bases.json", "node", ["tools/build_poe2_bases.mjs"]);
  build("poe2_stash_mods.json", "node", ["tools/build_poe2_searches.mjs", p2]);
  build("poe2_gold_rares.json", python,
    ["-I", "tools/build_gold_rares.py", dirs.csv, "core/data/poe2_craft.json", "core/data/poe2_gold_rares.json", path.join(p2, "base_items.min.json")]);
  try {
    await digest("", path.join(dirs.poe1, "digest.json"));
    await digest("poe2", path.join(p2, "digest.json"));
    build("exchange_names.json", python, ["-I", "tools/build_exchange_names.py",
      path.join(dirs.poe1, "base_items.min.json"), path.join(dirs.poe1, "digest.json"), path.join(p2, "base_items.min.json"), path.join(p2, "digest.json")]);
  } catch (e) {
    console.log(`!! exchange_names.json kept as it was: ${e.message}`);
    failed.push("exchange_names.json");
  }
}
fs.rmSync(work, { recursive: true, force: true });

// ---------- 3. feed.json ----------

const changed = [];
for (const name of Object.keys(feed.files)) {
  const sum = sha256(read(name));
  if (feed.files[name].sha256 === sum) continue;
  feed.files[name] = { version: now(), sha256: sum };
  changed.push(name);
}
// Even when a tool failed: it tries again at the next patch or on Monday, not every day.
if (rebuild) feed.source = fingerprint;
const text = JSON.stringify(feed, null, 2) + "\n";
if (text !== fs.readFileSync(FEED, "utf8").replace(/\r\n/g, "\n")) fs.writeFileSync(FEED, text);

console.log(`\n${changed.length ? `New: ${changed.join(", ")}.` : "No file changed."}${failed.length ? ` Kept as they were (see above): ${failed.join(", ")}.` : ""}`);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed.join(" ")}\n`);
if (failed.length) process.exit(1);
