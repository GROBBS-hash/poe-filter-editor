// node --test tools/plannerPoints.test.ts (how many points each stage has in the game's Build Planner, src/plannerPoints.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import { pointsAt, sameTree, within } from "../src/plannerPoints.ts";

test("a stage stops where its points run out", () => {
  assert.equal(pointsAt(1), 0);
  assert.equal(pointsAt(19), 22, "18 from levels, 4 from Act 1's quests");
  assert.equal(pointsAt(100), 123, "the game's most");
  const route = Array.from({ length: 50 }, (_, i) => i + 1);
  assert.deepEqual([...within([], route, 19)], route.slice(0, 22));
  assert.equal(within([], route, 45).size, 50, "all of it once there are points for it");
  assert.equal(within(route.slice(0, 30), route.slice(30), 19).size, 30, "never less than the stage before had");
});

test("the same tree twice, in any order", () => {
  const t = { nodes: [1, 2, 3], set1: [4], set2: [] };
  assert.ok(sameTree(t, { nodes: [3, 1, 2], set1: [4], set2: [] }));
  assert.ok(!sameTree(t, { nodes: [1, 2, 3], set1: [], set2: [4] }));
});
