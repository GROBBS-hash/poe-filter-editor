// node --test tools/resellSales.test.ts (Resell marks what sold, src/resellStore.ts matchSales)
import { test } from "node:test";
import assert from "node:assert/strict";
import { matchSales, putBack, type Bought, type Sale } from "../src/resellStore.ts";

const T = (h: number) => Date.parse("2026-12-23T00:00:00Z") + h * 3_600_000;
const b = (id: string, name: string, h: number, more: Partial<Bought> = {}): Bought => ({ id, name, kind: "unique", paid: { n: 5, cur: "exalted" }, at: T(h), ...more });
const s = (id: string, name: string, base: string, h: number, n = 15, cur = "exalted"): Sale => ({ id, name, base, type: base, n, cur, at: new Date(T(h)).toISOString() });

test("his Goldrim, sold for 15 exalted", () => {
  const r = matchSales([b("g", "Goldrim", -10), b("k", "Greymake", -10)], [s("x", "Goldrim", "Felt Cap", 0.65)])!;
  assert.deepEqual(r.list[0].sold, { n: 15, cur: "exalted", at: T(0.65), sale: "x" });
  assert.equal(r.list[1].sold, undefined);
  assert.deepEqual(r.found.map((x) => x.name), ["Goldrim"]);
  assert.equal(matchSales(r.list, [s("x", "Goldrim", "Felt Cap", 0.65)]), null, "seen once is enough");
});
test("one sold before you bought it isn't it; nor is another currency", () => {
  assert.equal(matchSales([b("g", "Goldrim", 0)], [s("x", "Goldrim", "Felt Cap", -5)]), null);
  assert.equal(matchSales([b("g", "Goldrim", 0)], [s("x", "Goldrim", "Felt Cap", 5, 1, "annul")]), null);
});
test("two of the same: the oldest goes first, one sale each", () => {
  const r = matchSales([b("new", "Goldrim", -1), b("old", "Goldrim", -9)], [s("x", "Goldrim", "Felt Cap", 1)])!;
  assert.deepEqual(r.list.map((x) => !!x.sold), [false, true]);
});
test("one you typed in yourself keeps your price and uses up that sale", () => {
  const r = matchSales([b("a", "Goldrim", -9, { sold: { n: 14, cur: "exalted", at: T(2) } }), b("c", "Goldrim", -8)], [s("x", "Goldrim", "Felt Cap", 1)])!;
  assert.deepEqual(r.list[0].sold, { n: 14, cur: "exalted", at: T(2), sale: "x" });
  assert.equal(r.list[1].sold, undefined);
  assert.equal(r.found.length, 0);
});
test("Put back stays put back", () => {
  assert.equal(matchSales([b("g", "Goldrim", -9, { notSales: ["x"] })], [s("x", "Goldrim", "Felt Cap", 1)]), null);
});
test("put back one you typed in: the sale is found again; put back a found one: it isn't", () => {
  const sale = [s("x", "Goldrim", "Felt Cap", 1)];
  const typed = matchSales([b("g", "Goldrim", -9, { sold: { n: 15, cur: "exalted", at: T(2) + 123 } })], sale)!.list[0];
  const again = matchSales([putBack(typed)], sale)!;
  assert.equal(again.found.length, 1);
  assert.equal(matchSales([putBack(again.list[0])], sale), null);
});
test("rares by name, or name and base", () => {
  assert.ok(matchSales([b("r", "Agony Quill Toxic Quiver", -9)], [s("x", "Agony Quill", "Toxic Quiver", 1, 3, "chaos")]));
  assert.ok(matchSales([b("r", "Agony Quill", -9)], [s("x", "Agony Quill", "Toxic Quiver", 1, 3, "chaos")]));
});
