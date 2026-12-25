// node --test tools/resellSales.test.ts (Resell marks what sold, src/resellStore.ts matchSales)
import { test } from "node:test";
import assert from "node:assert/strict";
import { claimBought, claimOwned, isFor, keepCopy, matchSales, plainName, putBack, splitName, untickBought, type Bought, type Sale } from "../src/resellStore.ts";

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

test("Ctrl+D keeps your copy on the right item", () => {
  const g = { name: "Goldrim", base_type: "Felt Cap" };
  const list = [b("a", "Goldrim", -9), b("k", "Greymake", -9)];
  const one = keepCopy(list, g, "first")!;
  assert.deepEqual([one[0].item, one[1].item], ["first", undefined]);
  assert.equal(keepCopy(one, g, "first"), null);
  assert.equal(keepCopy(one, g, "corrupted")![0].item, "corrupted", "checked again: the newest copy");
  assert.equal(keepCopy([{ ...list[0], item: "bought", itemBy: "trade" }], g, "someone else's"), null);
  assert.equal(keepCopy([b("a", "Goldrim", -9, { sold: { n: 1, cur: "chaos", at: T(0) } })], g, "x"), null);
  assert.equal(keepCopy([b("h", "Heavy Belt", -9)], { name: "Doom Lash", base_type: "Heavy Belt" }, "x"), null, "a named rare isn't any Heavy Belt");
});

test("a purchase the Trades box put on another row is the one you tick, not asked again", () => {
  const item = "Item Class: Belts\nRarity: Unique\nSolerai's Radiance\nPlate Belt\n--------\nx", tie = { list: "rg", listName: "Radiant", tick: "rg-belt" };
  const on = b("a", "Belt until 45", 0, { via: "trade", list: "rg", tick: "rg-s-belt16", item, paid: { n: 10, cur: "chaos" } });
  assert.deepEqual(claimBought([on], "Solerai's Radiance", tie, T(1)), [{ ...on, ...tie, name: "Solerai's Radiance" }]);
  assert.equal(claimBought([on], "Goldrim", tie, T(1)), null);
  assert.equal(claimBought([{ ...on, name: "Solerai's Radiance", tick: "rg-belt" }], "Solerai's Radiance", { ...tie, tick: "other" }, T(1)), null, "its own row has it: that's a second one");
  assert.equal(claimBought([on], "Solerai's Radiance", tie, T(30)), null);
});

test("one you still have from an earlier build isn't asked about again", () => {
  const old = b("w", "The Wanderer", -200, { list: "ky", listName: "Ky", tick: "ky-w", paid: { n: 8, cur: "divine" } });
  const name = plainName("Optional: The Wanderer (body armour)", "unique"), tie = { list: "sq", tick: "sq-w" };
  assert.equal(name, "The Wanderer");
  const has = claimOwned([old], name, "unique", tie)!;
  assert.equal(has.length, 1, "still one item on Resell");
  assert.ok(isFor(has[0], "sq", "sq-w") && isFor(has[0], "ky", "ky-w"), "ticked on both lists");
  assert.deepEqual(untickBought(has, "sq", "sq-w"), [{ ...old, also: undefined }], "unticking here leaves it on the old list");
  assert.equal(untickBought(has, "ky", "ky-w").length, 1, "nor does unticking there lose it");
  assert.equal(claimOwned(has, name, "unique", { list: "sq", tick: "sq-w#2" }), null, "one copy, one box");
  assert.equal(claimOwned([{ ...old, sold: { n: 7, cur: "divine", at: T(0) } }], name, "unique", tie), null, "sold: gone");
  assert.equal(claimOwned([{ ...old, name: "Ruby ring", kind: "rare" }], "Ruby ring", "rare", tie), null, "rares are asked");
});
test("row names: the item first, not Optional", () => {
  assert.deepEqual(splitName("Optional: The Wanderer (body armour)"), ["The Wanderer (body armour)", "Optional"]);
  assert.deepEqual(splitName("Goldrim (helmet): +25% to resistances"), ["Goldrim (helmet)", "+25% to resistances"]);
  assert.deepEqual(splitName("Tabula Rasa"), ["Tabula Rasa", ""]);
});
