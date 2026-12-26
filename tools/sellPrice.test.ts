// node --test tools/sellPrice.test.ts (Sell now / Can wait, src/sellPrice.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import { askChaos, bestSet, dearer, pairText, sellPrices } from "../src/sellPrice.ts";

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
test("cheap ones only just listed don't set the price (his Greentusk, 23 Dec)", () => {
  const l = (chaos: number, hours: number, i: number) => ({ chaos, account: `g${i}`, indexed: new Date(AT - hours * 3_600_000).toISOString() });
  const found = [[1, 0], [11, 0], [11, 0], [11, 0], [11, 0], [11, 0], [11, 0], [14, 3.5], [15, 0], [15, 0]];
  const further = [[20, 24], [20, 0.6], [20, 27], [20, 1.5], [20, 22], [20, 60], [20, 3.4]];
  const p = sellPrices([...found, ...further].map(([c, h], i) => l(c, h, i)), undefined, AT)!;
  assert.deepEqual([p.now.chaos, p.wait!.chaos, p.fresh], [14, 20, 7]);
  // Everything new (a league's first hour): as before.
  assert.equal(sellPrices(found.slice(1, 7).map(([c, h], i) => l(c, h, i)), undefined, AT)!.now.chaos, 11);
});
test("your own listing isn't competition", () => {
  assert.deepEqual(got(sellPrices(ls(5, 8, 9, 10), (l) => l.account === "s0")), [8, 9, 0]);
});
test("no gain in waiting, and a listing nobody buys", () => {
  assert.deepEqual(got(sellPrices(ls(10, 10, 10, 10.2))), [10, null, 0]);
  const old = ls(10, 12, 14).map((l) => ({ ...l, indexed: "2026-12-18T00:00:00Z" }));
  assert.equal(sellPrices(old, undefined, AT)!.days, 5);
});

test("the shop tools ask a tenth under typical, never under Sell now", () => {
  const p = (now: number, wait: number | null) => ({ now: { chaos: now }, wait: wait == null ? null : { chaos: wait } });
  // His Queen of the Forest: Sell now 5, Typical 10, Can wait 11.3 (exalted).
  assert.equal(askChaos(p(5, 11.3), 10), 9);
  assert.equal(askChaos(p(5, 10)), 9);
  assert.equal(askChaos(p(10, 10.5)), 10);
  assert.equal(askChaos(p(10, null), 30), 10);
  assert.equal(askChaos(p(10, 20), 3), 10);
});

// Three of his jewels in a row were listed for 23 chaos (23 Dec): the real listings his price checks kept.
test("half the sellers saying 1 divine doesn't make it worth one", () => {
  const at = Date.parse("2026-12-23T12:12:00Z"), D = 26.226;
  const real = (list: [number, string][]) => list.map(([chaos, indexed], i) => ({ chaos, indexed, account: "s" + i, instant: true }));
  const eye = sellPrices(real([[1, "2026-12-21T20:44:50Z"], [1, "2026-12-14T02:51:26Z"], [3, "2026-12-21T01:51:32Z"], [3.9, "2026-12-21T23:09:05Z"], [6, "2026-12-22T15:32:08Z"],
    [10, "2026-12-16T21:12:27Z"], [D, "2026-12-15T02:54:50Z"], [D, "2026-12-22T10:29:20Z"], [D, "2026-12-17T17:30:52Z"], [D, "2026-12-16T15:31:57Z"]]), undefined, at)!;
  assert.deepEqual([eye.now.chaos, eye.bait, askChaos(eye)], [1, 0, 2]);
  // Nearly everyone at a divine, and the cheapest at 18 chaos: 23 is fair.
  const heart = sellPrices(real([[18, "2026-12-22T16:11:46Z"], ...Array.from({ length: 9 }, (_, i): [number, string] => [D, `2026-12-${13 + i}T06:00:00Z`])]), undefined, at)!;
  assert.equal(Math.floor(askChaos(heart)), 23);
});

test("a jewel is worth its best set of mods, not its rarest", () => {
  const at = Date.parse("2026-12-23T12:00:00Z"), mk = (chaos: number, i: number) => ({ chaos, account: "s" + i, indexed: "2026-12-20T00:00:00Z", instant: true });
  const rows: [number, string][] = [
    ...Array.from({ length: 8 }, (): [number, string] => [1, "1101"]),   // without the third mod: worth nothing
    ...Array.from({ length: 6 }, (_, i): [number, string] => [30 + i, "1110"]), // the three good ones
    [200, "1111"], [250, "1111"], [260, "1111"],                          // all four: three hopeful sellers
  ];
  const got = bestSet(rows.map(([c], i) => mk(c, i)), rows.map(([, h]) => [...h].map((x) => x === "1")), at)!;
  assert.equal(got.without, 3);
  assert.equal(got.now.chaos, 30);
  // His ruby, live: ten sellers of the same three mods. The cheapest is what a buyer pays.
  const ruby = [26.2, 52.5, 52.5, 52.5, 78.7, 131.1, 209.8, 288.5, 655.6, 786.8];
  assert.equal(bestSet(ruby.map(mk), ruby.map(() => [true, true, false, true]), at)!.now.chaos, 26.2);
  // A lone one at a fraction, just listed, is bait.
  const bait = [1, 40, 42, 45, 50].map(mk).map((l, i) => (i ? l : { ...l, indexed: "2026-12-23T11:00:00Z" }));
  assert.equal(bestSet(bait, bait.map(() => [true, true, false]), at)!.now.chaos, 40);
  // Plenty sell all four, for more: then all four count.
  const all = [...rows, ...Array.from({ length: 9 }, (): [number, string] => [220, "1111"])];
  assert.equal(bestSet(all.map(([c], i) => mk(c, i)), all.map(([, h]) => [...h].map((x) => x === "1")), at)!.without, null);
  assert.equal(bestSet([mk(5, 1)], [[true, true, true]], at), null);
});

const JEWEL = (...mods: string[]) => ["Item Class: Jewels", "Rarity: Rare", "Vivid Delirium", "Emerald", "Item Level: 81", ...mods.flatMap((m) => ['{ Prefix Modifier "X" (Tier: 1) — Damage }', m]), "Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket."].join("\r\n");
test("a jewel nobody sells whole is looked up by the two mods buyers want (his Vivid and Viper Delirium)", () => {
  const vivid = pairText(JEWEL("10(9-12)% increased Damage with Spears", "8(8-12)% increased Attack Damage", "6(6-9)% increased Poison Duration", "4(2-4)% increased Attack Speed"))!;
  assert.deepEqual(vivid.mods, ["4% increased Attack Speed", "8% increased Attack Damage"]);
  assert.ok(!/Spears|Poison/.test(vivid.text) && /8\(8-12\)% increased Attack Damage/.test(vivid.text) && vivid.text.match(/\{/g)!.length === 2);
  assert.deepEqual(pairText(JEWEL("12(8-12)% increased Attack Damage", "10(9-12)% increased Damage with Spears", "10(10-15)% increased Shade duration", "3(2-4)% increased Attack Speed"))!.mods, ["3% increased Attack Speed", "12% increased Attack Damage"]);
  // His Eagle Prism: 1 chaos by three of its four, 21 by the two that matter.
  const mods = (...m: string[]) => pairText(JEWEL(...m))?.mods ?? null;
  assert.deepEqual(mods("19(16-24)% increased Parry Damage", "10(8-12)% increased Elemental Damage", "2(2-4)% increased Attack Speed", "2(1-2)% increased Movement Speed"), ["2% increased Movement Speed", "2% increased Attack Speed"]);
  assert.deepEqual(mods("8% increased Attack Damage", "4% increased Attack Speed", "10% increased Critical Damage Bonus"), ["4% increased Attack Speed", "10% increased Critical Damage Bonus"]);
  assert.deepEqual(mods("+1% to Maximum Fire Resistance", "10% increased Damage with Spears", "6% increased Poison Duration"), ["+1% to Maximum Fire Resistance"]);
  assert.equal(mods("8% increased Attack Damage", "4% increased Attack Speed"), null, "both good: searched as it is");
  assert.equal(mods("6% increased Poison Duration", "5% increased Light Radius", "10% increased Damage with Spears"), null);
});
test("a jewel goes by the dearer of its two searches", () => {
  const x = (ask: number, sellers: number) => ({ rolls: { ask, sellers } });
  assert.equal(dearer(x(1, 40), x(22, 9))!.rolls.ask, 22);
  assert.equal(dearer(x(30, 6), x(3, 9))!.rolls.ask, 30);
  assert.equal(dearer(x(0.35, 2), x(3, 9))!.rolls.ask, 3);
  assert.equal(dearer(x(1, 40), x(60, 1))!.rolls.ask, 60, "hardly anyone has them: rare, not cheap");
  assert.equal(dearer(x(90, 1), x(3, 9))!.rolls.ask, 3);
  assert.equal(dearer(null, x(9, 1))!.rolls.ask, 9);
  assert.equal(dearer(null, null), null);
});
