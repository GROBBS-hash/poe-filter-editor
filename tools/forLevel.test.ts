// node --test tools/forLevel.test.ts (wishlist rows that follow your level, src/forLevel.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LEVEL, dropOldLevelTicks, guideLevel, levelBand, levelFor, levelLine, tickLevelRow, withLevel, type LogChar } from "../src/forLevel.ts";

// His PoE 2 log on 19 Dec, newest first: the Ranger is a Pathfinder since its first trial; the Assassin levelled before.
const LOG: LogChar[] = [["PeOoEe", "Pathfinder", 39], ["PoisonBV", "Assassin", 77]];

test("the list's own character, else the newest level-up, else the default", () => {
  assert.deepEqual(levelFor(LOG, ["Ranger", "Pathfinder"]), { level: 39, name: "PeOoEe", cls: "Pathfinder", how: "mine" });
  assert.deepEqual(levelFor([["PoisonBV", "Assassin", 77], ["PeOoEe", "Pathfinder", 39]], ["Ranger", "Pathfinder"]).level, 39, "not just the newest line");
  assert.deepEqual(levelFor(LOG, ["Witch"]), { level: 39, name: "PeOoEe", cls: "Pathfinder", how: "newest" });
  assert.deepEqual(levelFor(LOG, undefined).how, "newest");
  assert.deepEqual(levelFor([], ["Ranger"]), { level: DEFAULT_LEVEL, how: "none" });
  assert.deepEqual(levelFor(null, ["Ranger"]).level, DEFAULT_LEVEL, "before the log has been read");
});

test("a row for your level: same fields, the level in its id per two levels", () => {
  type Row = { id: string; name: string; buy?: { label: string; lvl: number }[]; forLevel?: (l: number) => Partial<Row> };
  const row: Row = { id: "lvl-bow", name: "Bow", forLevel: (l) => ({ name: `Bow for level ${l}`, buy: [{ label: `for your level (${l})`, lvl: l }] }) };
  const at39 = withLevel(row, 39);
  assert.equal(at39.id, "lvl-bow@38");
  assert.equal(at39.name, "Bow for level 39");
  assert.deepEqual(at39.buy, [{ label: "for your level (39)", lvl: 39 }], "the search uses the exact level");
  assert.equal(withLevel(row, 38).id, "lvl-bow@38", "38 and 39 share a tick");
  assert.equal(withLevel(row, 40).id, "lvl-bow@40", "at 40 it's a new tick: time to look again");
  const plain: Row = { id: "goldrim", name: "Goldrim" };
  assert.equal(withLevel(plain, 39), plain, "other rows are left alone");
  assert.equal(levelBand(17), 16);
});

test("ticking a level row clears the same row's older ticks", () => {
  const t = tickLevelRow({ "lvl-bow@34": true, "lvl-rings@34": true, goldrim: true }, "lvl-bow@38");
  assert.deepEqual(t, { "lvl-rings@34": true, goldrim: true, "lvl-bow@38": true });
  assert.deepEqual(tickLevelRow(t, "lvl-bow@38"), { "lvl-rings@34": true, goldrim: true, "lvl-bow@38": false }, "unticking keeps the rest");
  assert.deepEqual(tickLevelRow({ goldrim: false }, "goldrim"), { goldrim: true }, "plain rows as before");
});

test("the old every-two-levels rows' ticks are dropped, nothing else", () => {
  assert.deepEqual(dropOldLevelTicks({ "lvl-up-16": true, "lvl-up-18": false, "lvl-up-30": true, goldrim: true, "tw-jewel-speed#2": true }),
    { goldrim: true, "tw-jewel-speed#2": true });
  assert.equal(dropOldLevelTicks({ goldrim: true, "lvl-bow@38": true }), null, "nothing to do");
});

test("the line under the title says where the level came from", () => {
  assert.equal(levelLine(levelFor(LOG, ["Ranger", "Pathfinder"]), ["Ranger", "Pathfinder"]), "PeOoEe (Pathfinder), from the game's log");
  assert.match(levelLine(levelFor(LOG, ["Witch"]), ["Witch"]), /newest level-up \(PeOoEe, Pathfinder\): no Witch in the game's log/);
  assert.match(levelLine(levelFor([], ["Ranger"]), ["Ranger"]), /^for now: no level-ups/);
});

test("a guide's own character only: someone else's level never says you're here", () => {
  const log: LogChar[] = [["BurningNoos", "Huntress", 58], ["PeOoEe", "Pathfinder", 76]];
  assert.equal(guideLevel(log, "Duelist", "Knight"), null, "no Knight yet: his Huntress ticked the Squire guide's stages");
  assert.equal(guideLevel([["New", "Duelist", 5], ...log], "Duelist", "Knight"), 5, "before the first trial");
  assert.equal(guideLevel([["New", "Gladiator", 40], ...log], "Duelist", "Knight"), null, "another ascendancy is another build");
  assert.equal(guideLevel(log, "Ranger", "", ["Deadeye", "Pathfinder"]), 76, "a class guide takes its ascendancies");
  assert.equal(guideLevel(log, "", ""), 58);
  assert.equal(guideLevel(null, "Duelist", "Knight"), null);
});
