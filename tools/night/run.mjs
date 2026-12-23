// All the nightly checks: node tools/night/run.mjs [--force]. Writes lodestone-night/report.json (and one per day). While
// the game is open only the logs are looked at, unless --force.
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { gameOn, MAIN, OUT, readJson, REPO, writeJson } from "./common.mjs";
import { logs } from "./logs.mjs";
import { pages } from "./pages.mjs";
import { pictures } from "./pictures.mjs";
import { prices } from "./prices.mjs";
import { sold } from "./sold.mjs";

// Everything started from here gives way to whatever he is doing.
try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* as it is */ }
const start = Date.now(), last = readJson(path.join(OUT, "report.json")), playing = gameOn() && !process.argv.includes("--force");
const safe = async (f) => { const t = Date.now(); try { return { ...await f(), secs: Math.round((Date.now() - t) / 1000) }; } catch (e) { return { ok: false, bad: [`The check itself broke: ${e.message}`] }; } };
const cargo = (args, dir) => tests("cargo", args, dir, /(\d+) passed/g, /^test (\S+) \.\.\. FAILED/gm);
const tests = (exe, args, dir, passed, broke) => new Promise((done) => {
  const p = spawn(exe, args, { cwd: REPO, env: { ...process.env, CARGO_TARGET_DIR: path.join(MAIN, "target", dir) }, windowsHide: true });
  let out = ""; const kill = setTimeout(() => p.kill(), 900_000);
  p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { out += d; });
  p.on("error", (e) => { clearTimeout(kill); done({ ok: false, bad: [e.message] }); });
  p.on("close", (code) => {
    clearTimeout(kill);
    const sum = (re) => [...out.matchAll(re)].reduce((a, m) => a + Number(m[1]), 0);
    const failed = [...new Set([...out.matchAll(broke)].map((m) => m[1]))];
    done({ ok: code === 0, passed: sum(passed), bad: failed.length ? failed : code === 0 ? [] : [out.slice(-1200)] });
  });
});
const skip = async () => ({ ok: true, skipped: "the game was open", bad: [] });

const app = safe(() => (playing ? skip() : cargo(["test", "-p", "poe-filter-editor", "--no-default-features", "--lib"], "claude")));
// One after the other: they share the trade site's limit. What he sold first, at most 8 searches in all.
const cheap = safe(() => sold());
const [pretend, core, turns, pics, page, price, soldCheap, log] = await Promise.all([app,
  safe(() => (playing ? skip() : cargo(["test", "-p", "filter-core"], "claude-core"))),
  safe(() => tests(process.execPath, ["--test", "tools/night/turns.test.mjs", "tools/night/night.test.mjs", "tools/night/advice.test.mjs"], "claude", /^ℹ pass (\d+)/gm, /^✖ (.+?) \([\d.]+ms\)/gm)),
  // After the app's tests: they share a build.
  app.then(() => safe(() => (playing ? skip() : pictures()))),
  safe(() => (playing ? skip() : pages())), cheap.then(async (c) => { if (c.stopped) return { ok: true, skipped: "the trade site said slow down", bad: [] }; if (c.asked) await new Promise((r) => setTimeout(r, 12_000)); return safe(() => prices(8 - (c.asked ?? 0))); }), cheap, safe(() => logs(last?.at ?? 0))]);
const report = { at: Math.floor(start / 1000), day: new Date(start).toLocaleDateString("en-CA"), since: last?.day ?? null, runs: (last?.runs ?? 0) + 1, minutes: Math.round((Date.now() - start) / 6000) / 10,
  checks: { "App tests and the pretend shop": pretend, "Filter tests": core, "Trade tabs taking turns": turns, "Saved pictures": pics, "Pages": page, "Prices": price, "Sold too cheap": soldCheap, "Lodestone's logs": log } };
writeJson(path.join(OUT, "report.json"), report);
writeJson(path.join(OUT, `report-${report.day}.json`), report);
console.log(JSON.stringify(report, null, 1));
process.exit(0);
