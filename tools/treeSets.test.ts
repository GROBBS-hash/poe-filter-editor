// node --test tools/treeSets.test.ts (the tree's weapon set lines, src/treeSets.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lineSet } from "../src/treeSets.ts";

test("weapon set lines", () => {
  // His Shadow guide, Level 14-51: Lasting Anguish (63365) is set I, the small passive below it set II.
  const have = new Set(["main", "63365", "13890", "12398"]);
  const sets: Record<string, 1 | 2> = { "63365": 1, "13890": 1, "12398": 2 };
  assert.equal(lineSet("63365", "13890", have, sets), 1, "set I to set I: red");
  assert.equal(lineSet("main", "63365", have, sets), 1, "main to set I: red");
  assert.equal(lineSet("12398", "main", have, sets), 2, "main to set II: green");
  assert.equal(lineSet("63365", "12398", have, sets), "split", "set I to set II: never walked, not coloured");
  assert.equal(lineSet("12398", "63365", have, sets), "split", "either way round");
  assert.equal(lineSet("main", "main", have, sets), 0, "main tree: gold");
  assert.equal(lineSet("main", "other", have, sets), null, "not taken");
  assert.equal(lineSet("main", "main", have, undefined), 0);
});
