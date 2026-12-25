// How close the styles are to DESIGN.md. A report, not a test: it never fails a build.
// node tools/design_check.mjs [file.css ...]
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const dir = fileURLToPath(new URL("../src/", import.meta.url));
const files = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(dir).filter((f) => f.endsWith(".css")).map((f) => dir + f);
const css = files.map((f) => readFileSync(f, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const all = (re) => [...css.matchAll(re)].map((m) => m[1].trim().toLowerCase());
const count = (a) => a.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
function report(name, used, ok) {
  const c = count(used), off = [...c].filter(([v]) => !ok(v)).sort((a, b) => b[1] - a[1]);
  const n = off.reduce((s, [, k]) => s + k, 0);
  console.log(`${name}: ${c.size} different, ${used.length - n} of ${used.length} uses follow the rules`);
  if (off.length) console.log("   most used outside them: " + off.slice(0, 8).map(([v, k]) => `${v} (${k})`).join(", "));
}
const sizes = all(/font-size:\s*([\d.]+px|var\(--fs[^)]*\))/g);
report("Text sizes", sizes, (v) => v.startsWith("var") || ["12px", "13px", "14px", "16px", "20px", "25px"].includes(v));
console.log(`   under 12px: ${sizes.filter((v) => parseFloat(v) < 12).length}`);
report("Corners", all(/border-radius:\s*([^;}]+)/g), (v) => v.startsWith("var") || ["0", "50%", "4px", "6px", "10px", "999px"].includes(v));
report("Weights", all(/font-weight:\s*(\d+)/g), (v) => ["400", "600"].includes(v));
const hex = all(/(#[0-9a-f]{3,8})\b/gi);
console.log(`Colours written by hand: ${new Set(hex).size} different, ${hex.length} uses`);
const slow = all(/(?:transition|animation):([^;}]+)/g).flatMap((v) => [...v.matchAll(/(?<![\d.])(\d*\.?\d+)(m?s)\b/g)].map((m) => +m[1] / (m[2] === "ms" ? 1000 : 1))).filter((s) => s > 0.25);
console.log(`Animation times over 0.25s: ${slow.length} (loading rings and progress bars may be)`);
