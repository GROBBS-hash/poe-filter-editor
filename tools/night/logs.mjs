// What went wrong in Lodestone's own logs since the last report: keys that failed, shop tool stops, freezes, reports.
import fs from "node:fs";
import path from "node:path";
import { DATA } from "./common.mjs";
import { pace } from "../../src/healthRules.ts";

const TROUBLE = [[/^shop key: Err\("(.*)"\)/, "Alt+S"], [/^(?:sell|reprice|relist|bag): Err\("(.*)"\)/, "My shop"], [/^orb list, try \d+: (no .*|.*isn't set to it)/, "Switching the orb"], [/^((?:sell|reprice|relist) \S+ (?:skip|stop) .*)/, "My shop, one item"], [/(.*(?:couldn't|could not|failed|panick).*)/i, "Lodestone"]];
/** His own stops aren't trouble. */
const FINE = /Stopped: you|Close the price box first|Let go of the keys/;

export function troubles(text, since) {
  const by = new Map();
  for (const l of text.split(/\r?\n/)) {
    const m = /^(\d{10}) (.*)$/.exec(l);
    if (!m || Number(m[1]) <= since || FINE.test(m[2])) continue;
    for (const [re, what] of TROUBLE) { const x = re.exec(m[2]); if (x) { const k = `${what}: ${x[1]}`; by.set(k, (by.get(k) ?? 0) + 1); break; } }
  }
  return [...by].map(([k, n]) => (n > 1 ? `${k} (${n} times)` : k));
}
/** What the problem spotter kept (health.json, 27 Dec 2026): what went wrong since then and isn't marked as fixed, and what
 *  took twice as long on its last day as it usually does. */
export function health(kept, since) {
  const out = (kept?.problems ?? []).filter((p) => !p.fixed && p.last > since).sort((a, b) => b.count - a.count)
    .map((p) => `${p.title}${p.back ? " (it was marked as fixed)" : ""}: ${p.seen?.[0]?.[1] ?? ""}${p.count > 1 ? ` (${p.count} times so far)` : ""}${p.picture ? `. Picture: ${p.picture}` : ""}`);
  for (const [what, days] of Object.entries(kept?.times ?? {})) {
    if (days.length < 2) continue;
    const s = pace(days);
    if (s.slower) out.push(`Slower than usual: ${what} takes ${(s.now / 1000).toFixed(1)} s, usually ${(s.usual / 1000).toFixed(1)} s`);
  }
  return out;
}
export function logs(since) {
  const read = (f) => { try { return fs.readFileSync(path.join(DATA, f), "utf8"); } catch { return ""; } };
  const hot = read("hotkeys.log"), bad = troubles(hot, since);
  const newer = (f) => { try { return fs.statSync(path.join(DATA, f)).mtimeMs / 1000 > since; } catch { return false; } };
  if (newer("freeze.txt")) bad.push("Lodestone froze for a while: freeze.txt has where");
  for (const f of fs.existsSync(path.join(DATA, "reports")) ? fs.readdirSync(path.join(DATA, "reports")) : []) if (newer(`reports/${f}`)) bad.push(`A problem was reported from the app: reports/${f}`);
  try { bad.push(...health(JSON.parse(read("health.json") || "null"), since)); } catch { bad.push("health.json can't be read"); }
  // The log holds about 200 lines: say so when it doesn't reach back to the last report.
  const oldest = Number(/^\d{10}/m.exec(hot)?.[0] ?? 0);
  return { ok: !bad.length, bad, from: Math.max(since, oldest), gap: oldest > since, sold: (hot.match(/ sell \S+ done/g) ?? []).length, repriced: (hot.match(/ (?:reprice|relist) \S+ done/g) ?? []).length };
}
if (process.argv[1]?.endsWith("logs.mjs")) console.log(JSON.stringify(logs(Number(process.argv[2]) || 0), null, 1));
