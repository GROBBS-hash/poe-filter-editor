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

test("which smalls go with each weapon set notable (his guide, Level 14-51, checked against Mobalytics 12 Dec)", async () => {
  const { setPlan } = await import("../src/treeSets.ts");
  const fs = await import("node:fs");
  const tree = JSON.parse(fs.readFileSync(new URL("../public/tree_poe2.json", import.meta.url), "utf8"));
  const kind = (id: number) => tree.nodes[String(id)]?.[2];
  const order = [49220, 36479, 36931, 63064, 44914, 63365, 41601, 55982, 47569, 18357, 31755];
  const one = setPlan(tree.edges, kind, [13890, 63365, 44360, 41601], order);
  assert.deepEqual(one.byNotable, { 63365: [13890], 41601: [44360] }, "set I: Lasting Anguish with its small, Festering Wounds with its small");
  assert.deepEqual(one.loose, []);
  const two = setPlan(tree.edges, kind, [12398, 55982, 3418, 18357, 50359, 18286, 31755], order);
  assert.deepEqual(two.byNotable, { 55982: [3418], 18357: [], 31755: [18286, 50359] });
  assert.deepEqual(two.loose, [12398], "the set II small beside Lasting Anguish belongs to no set II notable");
});

// His guide's "Guy's End of Act 2" (checked on live Mobalytics, 12 Dec): set II also lists travel nodes 12237, 31288,
// 51741 and 64667, which are in the main tree too, so they're normal points, not set II.
test("travel nodes in the main tree are not weapon set points", async () => {
  const { cleanSets } = await import("../src/mobaGuide.ts");
  const t = cleanSets({ nodes: [12237, 31288, 51741, 64667, 100], set1: [13890, 41601, 44360, 63365, 31288, 64667],
    set2: [3418, 12398, 55982, 57230, 12237, 31288, 51741, 64667], asc: [], order: [], ascOrder: [], attrs: [] });
  assert.deepEqual(t.set1, [13890, 41601, 44360, 63365]);
  assert.deepEqual(t.set2, [3418, 12398, 55982, 57230]);
});
