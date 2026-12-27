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
const { sold } = await import("./sold.mjs");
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

test("sold too cheap", async () => {
  const now = Date.parse("2026-12-23T12:00:00Z"), ago = (h) => new Date(now - h * 3600_000).toISOString();
  const items = [{ name: "Chaos Orb", value: 10 }, { name: "Divine Orb", value: 300 }, { name: "Goldrim", base: "Felt Cap", value: 60, listings: 300 }, { name: "Goldrim", base: "Runemastered Felt Cap", value: 900, listings: 20 }, { name: "Bait", base: "Ring", value: 500, listings: 40 }];
  const sale = (id, name, base, type, n, cur, h, text = "") => ({ id, name, base, type, n, cur, at: ago(h), text, league: "L" });
  const coin = (id, n, h) => sale(id, " Prospero's Coin - No Mercy", "Prospero's Coin", " Prospero's Coin - No Mercy", n, "chaos", h);
  const sales = [sale("a", "Goldrim", "Felt Cap", "Felt Cap", 1, "chaos", 2), sale("b", "Goldrim", "Felt Cap", "Felt Cap", 5, "chaos", 2), sale("c", "Bait", "Ring", "Ring", 2, "chaos", 3), sale("old", "Goldrim", "Felt Cap", "Felt Cap", 1, "exalted", 24 * 5),
    coin("1", 5, 60), coin("2", 6, 50), coin("3", 5, 40), coin("4", 1, 5), sale("r", "Doom Loop", "Ring", "Ring", 1, "exalted", 1, "Rarity: Rare")];
  fs.writeFileSync(path.join(data, "prices_poe2.json"), JSON.stringify({ league: "L", items }));
  assert.ok((await sold({ now })).skipped, "nothing written down yet");
  fs.writeFileSync(path.join(data, "sales_poe2.json"), JSON.stringify(sales));
  // By its rolls: a rare, and a unique whose good rolls make it worth more than its name says. One seller proves nothing.
  const { cheap } = await import("./sold.mjs"), by = (s, ex, sellers) => ({ ...s, worth: { ex, sellers, loose: 0 } });
  assert.deepEqual(cheap([by(sales[8], 80, 6), by(sales[1], 200, 4), by(sales[0], 12, 9), by({ ...sales[8], id: "z" }, 900, 1)], items, now).list.map((x) => [x.s.id, x.fair, x.by]), [["b", 200, "rolls"], ["r", 80, "rolls"]]);
  // While he plays the site isn't asked: only what his own sales show.
  const off = await sold({ playing: true, now });
  assert.deepEqual([off.bad.length, off.waiting, off.cantTell], [1, 2, 1]);
  assert.match(off.bad[0], /No Mercy sold for 1 chaos .* you usually get about 50 exalted/);
  // Goldrim really goes for 60; the other's poe.ninja price was wrong. Nothing is told twice.
  const asked = [], ask = async (q) => { asked.push(q); return { sell: { now: { chaos: q.name === "Goldrim" ? 58 : 25 } } }; };
  const on = await sold({ playing: false, gap: 0, now, ask });
  assert.deepEqual([on.bad, asked.length], [["Goldrim Felt Cap sold for 1 chaos (10 exalted), the cheapest real seller now asks 58 exalted"], 2]);
  assert.deepEqual((await sold({ playing: false, gap: 0, now, ask })).bad, []);
});

test("the problem spotter's list is read", async () => {
  const { health } = await import("./logs.mjs");
  const day = (d, ms) => ({ day: d, n: 6, ms: 6 * ms, max: ms, bad: 0 });
  const kept = { problems: [{ title: "Ritual prices flickered", count: 3, last: 200, seen: [[200, "Greentusk"]], picture: null, fixed: null, back: true }, { title: "Old", count: 1, last: 50, seen: [[50, "x"]] }, { title: "Done", count: 1, last: 300, seen: [[300, "x"]], fixed: 301 }],
    times: { shop: [day(1, 1000), day(2, 1000), day(3, 5000)], fine: [day(1, 1000), day(3, 1100)] } };
  assert.deepEqual(health(kept, 100), ["Ritual prices flickered (it was marked as fixed): Greentusk (3 times so far)", "Slower than usual: shop takes 5.0 s, usually 1.0 s"]);
  assert.deepEqual(health(null, 0), []);
});
