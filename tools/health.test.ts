// The problem spotter's rules (27 Dec 2026). Run: node --test tools/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { expected, Flicker, pace, where } from "../src/healthRules.ts";

/** His overlays.log of 27 Dec, "still flickering": the grid slid, so these swapped every few seconds. */
const HIS = `12:32:34 + Sanguis Heroum, Gatecrasher, Omen of Resurgence, Omen of Sinistral Exaltation
12:32:41 + Greentusk - Sanguis Heroum, Omen of Resurgence, Omen of Sinistral Exaltation
12:32:44 + Sanguis Heroum, Omen of Resurgence, Omen of Sinistral Exaltation - Greentusk
12:32:46 + Greentusk - Sanguis Heroum, Omen of Resurgence, Omen of Sinistral Exaltation
12:32:48 + Sanguis Heroum, Omen of Resurgence, Omen of Sinistral Exaltation - Greentusk
12:32:49 + Greentusk - Sanguis Heroum, Omen of Resurgence, Omen of Sinistral Exaltation
12:32:53 + Sanguis Heroum, Omen of Resurgence, Omen of Sinistral Exaltation - Greentusk`.split("\n").map((l) => {
  const [, h, m, s, rest] = /^(\d+):(\d+):(\d+) (.*)$/.exec(l)!;
  const part = (sign: string) => (new RegExp(`\\${sign} ([^+-]+)`).exec(rest)?.[1] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return { t: +h * 3600 + +m * 60 + +s, came: part("+"), went: part("-") };
});
const replay = (hovering: boolean) => {
  const f = new Flicker(), on = new Set<string>();
  for (const x of HIS) { x.came.forEach((c) => on.add(c)); x.went.forEach((c) => on.delete(c)); const bad = f.look(x.t, on, hovering); if (bad) return { bad, after: x.t - HIS[0].t }; }
  return null;
};

test("today's flicker is caught within 20 seconds", () => {
  const r = replay(false);
  assert.ok(r && r.after <= 20, JSON.stringify(r));
});
test("prices under the game's item box while he hovers aren't a flicker", () => assert.equal(replay(true), null));
test("a window opened again, or one reroll, isn't one", () => {
  const f = new Flicker();
  assert.equal(f.look(0, ["a", "b"], false), null);
  for (const t of [100, 200, 300, 400]) { assert.equal(f.look(t, [], false), null); assert.equal(f.look(t + 50, ["a", "b"], false), null); }
});
test("slower than usual", () => {
  const d = (day: number, n: number, each: number) => ({ day, n, ms: n * each, max: each, bad: 0 });
  assert.equal(pace([d(1, 9, 400), d(2, 9, 420), d(3, 9, 1500)]).slower, true);
  assert.equal(pace([d(1, 9, 400), d(2, 9, 420), d(3, 9, 700)]).slower, false);
  assert.equal(pace([d(1, 1, 20_000), d(2, 2, 90_000)]).slower, true);
  assert.equal(pace([d(1, 9, 10), d(2, 9, 90)]).slower, false, "too short to feel");
  assert.equal(pace([d(1, 9, 1500)]).slower, false, "nothing to compare with yet");
});
test("what Lodestone says when it's fine", () => {
  for (const s of ["Log in with pathofexile.com first", "The trade site asked us to slow down: try again in 600s", "Nothing is ticked"]) assert.ok(expected(s), s);
  for (const s of ["Trade site error 400: Invalid query", "missing field `x` at line 1", "Profile not found"]) assert.ok(!expected(s), s);
});
test("where a page error came from", () => {
  const st = "TypeError: x\n    at exports.useState (http://localhost:1420/node_modules/.vite/deps/chunk-VBIGIHIR.js?v=2d14281b:984:20)\n    at useKeys (http://localhost:1420/src/Play.tsx?t=17:116:31)\n    at http://localhost:1420/src/main.tsx:75:3";
  assert.equal(where(st), "useKeys Play.tsx:116 < main.tsx:75");
  assert.equal(where("Error: y\n    at f (http://x/deps/chunk-A.js?v=1:9:2)"), "f chunk-A.js:9");
  assert.equal(where(undefined), "");
});
