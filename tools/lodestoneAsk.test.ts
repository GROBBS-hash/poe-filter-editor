import assert from "node:assert/strict";
import { test } from "node:test";
import { askFor, findUnique, queryFor, readArgs } from "./lodestone-ask.mjs";

const u = (name: string, type: string, disc?: string) => ({ name, type, flags: { unique: true }, ...(disc ? { disc } : {}) });
const list = { result: [{ entries: [u("Irongrasp", "Runemastered Knight Armour"), u("Irongrasp", "Vagabond Armour", "legacy"), u("Irongrasp", "Knight Armour"), { type: "Knight Armour" }] }] };

test("the normal version, whatever the capitals", () => {
  assert.equal(findUnique(list, " irongrasp ")?.type, "Knight Armour");
  assert.equal(findUnique(list, "Headhunter"), null);
});
test("a search, with a roll", () => {
  assert.deepEqual(queryFor(u("A", "B"), [["explicit.stat_1", 60]]).query.stats, [{ type: "and", filters: [{ id: "explicit.stat_1", value: { min: 60 } }] }]);
});
test("a live search needs a price", () => {
  assert.throws(() => askFor(readArgs(["live", "Irongrasp"]), list), /most to pay/);
  const a = askFor(readArgs(["live", "Irongrasp", "--max", "2", "divine"]), list);
  assert.equal(a.n, 2); assert.equal(a.cur, "divine"); assert.equal(a.items?.[0].name, "Irongrasp");
});
test("nothing buys", () => assert.throws(() => askFor(readArgs(["buy", "Irongrasp"]), list)));
