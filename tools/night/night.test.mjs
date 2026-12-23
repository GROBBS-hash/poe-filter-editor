// node --test tools/night: the nightly checks notice what they are for. No network, no game, no browser.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "night-test-"));
process.env.LODESTONE_NIGHT = path.join(tmp, "out");
process.env.APPDATA = tmp;
const data = path.join(tmp, "com.grobbs.poefiltereditor");
fs.mkdirSync(data);
const { compare, filledIn, bmpToPng } = await import("./pictures.mjs");
const { troubles } = await import("./logs.mjs");
const { prices } = await import("./prices.mjs");
const { pageList } = await import("./pages.mjs");
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("pictures", () => {
  assert.deepEqual(filledIn("Sell: 1 Chaos Orb, read back Some(1)\nMouse"), { number: 1, orb: "Chaos Orb" });
  assert.equal(filledIn("Reprice: 2 Chaos Orb, read back None"), null);
  const box = (number, orb = "Chaos Orb") => ({ name: "Coin", orb, number, list: [] }), note = { a: "Sell: 7 Chaos Orb, read back Some(7)" };
  assert.deepEqual(compare({ a: { box: box(7), lines: ["x"] } }, {}, note), []);
  assert.equal(compare({ a: { box: box(1), lines: ["x"] } }, {}, note).length, 1);
  assert.equal(compare({ a: { lines: ["x"] } }, {}, note).length, 1);
  const was = { b: { bag: ["#."], tab: [".."], lines: ["one", "two", "three"] } };
  assert.deepEqual(compare({ b: { ...was.b } }, was, {}), []);
  assert.equal(compare({ b: { ...was.b, bag: [".."] } }, was, {}).length, 1);
  assert.equal(compare({ b: { ...was.b, lines: ["one", "2", "3"] } }, was, {}).length, 1);
  // A 2 x 2 picture, stored bottom row first.
  const b = Buffer.alloc(54 + 16); b.writeInt32LE(2, 18); b.writeInt32LE(2, 22);
  assert.equal(bmpToPng(b).subarray(1, 4).toString(), "PNG");
});

test("logs", () => {
  const log = `1798000000 shop key: Err("old one")\n1798000100 shop key: Err("Couldn't find Chaos Orb")\n1798000101 shop key: Err("Couldn't find Chaos Orb")\n1798000102 sell: Err("Stopped: you moved the mouse. 1 listed.")\n1798000103 keys on (game in front)\n1798000104 relist 1,0 stop in your bag, not for sale`;
  assert.deepEqual(troubles(log, 1798000050), ["Alt+S: Couldn't find Chaos Orb (2 times)", "My shop, one item: relist 1,0 stop in your bag, not for sale"]);
});

test("every page is on the list", () => {
  const ids = pageList().map((p) => p.id);
  for (const id of ["home-poe1-1440", "tiers-poe2-1000", "resell-poe2-1440", "window-shoptab", "window-level"]) assert.ok(ids.includes(id), id);
});

test("prices", async (t) => {
  fs.writeFileSync(path.join(data, "prices_poe2.json"), JSON.stringify({ league: "L", updated: new Date().toISOString(), items: [{ name: "Chaos Orb", cat: "Currency", value: 10 }, { name: "Divine Orb", cat: "Currency", value: 200 },
    { name: "Fair", base: "Ring", cat: "UniqueAccessories", value: 50, variant: null, listings: 100 }, { name: "Off", base: "Belt", cat: "UniqueAccessories", value: 100, variant: null, listings: 90 }] }));
  let asked = 0, answer = 200;
  t.mock.method(globalThis, "fetch", async (url, o) => {
    asked++;
    if (answer !== 200) return { status: answer, ok: false };
    if (url.includes("/search/")) return { status: 200, ok: true, json: async () => ({ id: JSON.parse(o.body).query.name, result: ["1", "2", "3", "4"], total: 4 }) };
    const chaos = url.includes("query=Off") ? 1 : 5; // 10 and 50 exalted
    return { status: 200, ok: true, json: async () => ({ result: [1, 2, 3, 4].map((i) => ({ listing: { price: { amount: chaos, currency: "chaos" }, account: { name: `s${i}` }, indexed: "2026-12-01T00:00:00Z" } })) }) };
  });
  const r = await prices(1, { playing: false, gap: 0 }), r2 = await prices(1, { playing: false, gap: 0 });
  assert.deepEqual([r.rows[0].name, r.bad, r2.rows[0].name, r2.bad.length], ["Fair", [], "Off", 1]);
  asked = 0; assert.ok((await prices(8, { playing: true })).skipped); assert.equal(asked, 0);
  answer = 429; await prices(8, { playing: false, gap: 0 }); assert.equal(asked, 1, "one slow down and it stops");
});
