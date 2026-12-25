// node --test tools/haveBoxes.test.ts (wishlist boxes that tick themselves, src/haveBoxes.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import { autoBoxes, copiesOf } from "../src/haveBoxes.ts";

const none = () => false, two = ["r", "r#2"];
test("as many boxes as you have", () => {
  assert.deepEqual(autoBoxes(["a"], {}, undefined, none, 1), [true]);
  assert.deepEqual(autoBoxes(["a"], {}, undefined, none, 0), [false]);
  assert.deepEqual(autoBoxes(two, {}, undefined, none, 1), [true, false], "one ring: the second is still to buy");
  assert.deepEqual(autoBoxes(two, {}, undefined, none, 2), [true, true]);
});
test("one you ticked is the one you have; one you bought here is one more", () => {
  assert.deepEqual(autoBoxes(two, { r: true }, undefined, none, 1), [false, false]);
  assert.deepEqual(autoBoxes(two, { r: true }, undefined, (k) => k === "r", 1), [false, true]);
  assert.deepEqual(autoBoxes(two, { r: true, "r#2": true }, undefined, none, 1), [false, false]);
});
test("one you unticked stays empty", () => {
  assert.deepEqual(autoBoxes(["a"], {}, { a: true }, none, 1), [false]);
  assert.deepEqual(autoBoxes(two, {}, { r: true }, none, 1), [false, true]);
});
test("ticked, then sold: gone", () => {
  assert.equal(copiesOf(0, 1, 1), 0);
  assert.equal(copiesOf(1, 1, 1), 1);
  assert.equal(copiesOf(0, 2, 1), 1);
  assert.equal(copiesOf(0, 0, 3), 0);
});
