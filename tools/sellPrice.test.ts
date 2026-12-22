// node --test tools/sellPrice.test.ts (Sell now / Can wait, src/sellPrice.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import { sellPrices } from "../src/sellPrice.ts";

const AT = Date.parse("2026-12-23T00:00:00Z");
const ls = (...c: number[]) => c.map((chaos, i) => ({ chaos, account: `s${i}`, indexed: "2026-12-22T00:00:00Z" }));
const got = (r: ReturnType<typeof sellPrices>) => r && [r.now.chaos, r.wait?.chaos ?? null, r.bait];

test("the cheapest seller, and the middle one", () => {
  // His Xirgil's Crank (23 Nov).
  assert.deepEqual(got(sellPrices(ls(60, 60, 70, 74, 75, 90, 100, 145, 150))), [60, 75, 0]);
});
test("bait is left out, one or two of them", () => {
  assert.deepEqual(got(sellPrices(ls(1, 40, 42, 45, 50, 60))), [40, 45, 1]);
  assert.deepEqual(got(sellPrices(ls(1, 2, 40, 42, 50, 60))), [40, 50, 2]);
  assert.deepEqual(got(sellPrices(ls(1, 1, 40, 42, 50))), [40, 42, 2]);
  assert.deepEqual(got(sellPrices(ls(1, 3, 9, 15))), [1, 9, 0], "too few sellers to call one bait");
});
test("one seller with many counts once; too few sellers gives nothing", () => {
  const fixer = Array.from({ length: 6 }, () => ({ chaos: 0.1, account: "fixer", indexed: "" }));
  assert.deepEqual(got(sellPrices([...fixer, ...ls(3, 3, 4, 5)])), [3, 4, 1]);
  assert.equal(sellPrices([...fixer, ...ls(3)]), null);
});
test("your own listing isn't competition", () => {
  assert.deepEqual(got(sellPrices(ls(5, 8, 9, 10), (l) => l.account === "s0")), [8, 9, 0]);
});
test("no gain in waiting, and a listing nobody buys", () => {
  assert.deepEqual(got(sellPrices(ls(10, 10, 10, 10.2))), [10, null, 0]);
  const old = ls(10, 12, 14).map((l) => ({ ...l, indexed: "2026-12-18T00:00:00Z" }));
  assert.equal(sellPrices(old, undefined, AT)!.days, 5);
});
