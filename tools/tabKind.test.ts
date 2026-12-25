// node --test tools/tabKind.test.ts (the trade tabs' colours, src/tabKind.ts; "have it", src/resellStore.ts splitName)
import { test } from "node:test";
import assert from "node:assert/strict";
import { tabKind, uniqueArt } from "../src/tabKind.ts";
import { splitName } from "../src/resellStore.ts";

const gen = (f: string) => `https://web.poecdn.com/gen/image/${Buffer.from(JSON.stringify([25, 14, { f, w: 2, h: 4 }])).toString("base64").replace(/=+$/, "")}/abc/x.png`;
test("a unique by its picture, a rare by its words", () => {
  assert.ok(uniqueArt(gen("2DItems/Weapons/TwoHandWeapons/TwoHandSwords/Uniques/Agnar")));
  assert.ok(!uniqueArt(gen("2DItems/Rings/SapphireRing")));
  assert.equal(tabKind("Agnar", gen("2DItems/Weapons/Uniques/Agnar"), new Map()), "unique");
  assert.equal(tabKind("Rare gloves", null, new Map()), "rare");
  assert.equal(tabKind("Belt until 45", null, new Map([["belt until 45", "magic" as const]])), "magic");
  assert.equal(tabKind("Trade site", null, new Map()), null);
});
test("a unique's row is its name alone, what it is goes below", () => {
  assert.deepEqual(splitName("Agnar (two-handed sword), from 9 to the end", "unique"), ["Agnar", "Two-handed sword, from 9 to the end"]);
  assert.deepEqual(splitName("Blackheart (rings): one comes off at 12", "unique"), ["Blackheart", "Rings · one comes off at 12"]);
  assert.deepEqual(splitName("Rare gloves: Strength (any)", "rare"), ["Rare gloves", "Strength (any)"]);
});
