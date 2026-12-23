// The trade tabs take turns (src-tauri/src/trade_helper.js), run on a made-up trade page: node --test tools/night/turns.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../../src-tauri/src/trade_helper.js", import.meta.url), "utf8");
const URL1 = "https://pathofexile2.com/api/trade/search/poe2/League";
/** A pretend trade site: 3 searches in 5 seconds, then a minute's block. Tabs share its storage and clock. */
function world() {
  const w = { now: 1_000_000, timers: [], store: new Map(), hits: [], blocked: 0 };
  w.pass = async (ms) => { const end = w.now + ms; for (;;) { w.timers.sort((a, b) => a.at - b.at); if (!w.timers.length || w.timers[0].at > end) break; const t = w.timers.shift(); w.now = Math.max(w.now, t.at); t.f(); for (let i = 0; i < 20; i++) await null; } w.now = end; for (let i = 0; i < 20; i++) await null; };
  w.site = () => { w.hits.push(w.now); const n = w.hits.filter((t) => t > w.now - 5000).length; if (n > 3) w.blocked++; return n; };
  w.tab = () => {
    const el = () => new Proxy(function () {}, { get: (_, k) => (k === "length" ? 0 : k === Symbol.iterator ? [][Symbol.iterator] : k === Symbol.toPrimitive ? () => "" : el()), apply: () => el(), set: () => true });
    class XHR { open() {} send() { w.site(); this.sent = w.now; } addEventListener() {} getResponseHeader() { return null; } }
    const headers = { "x-rate-limit-account": "3:5:60" };
    const win = { console, Date: class extends Date { static now() { return w.now; } }, JSON, Map, Set, Promise, URL, Math, Object, Array, String, Number, RegExp,
      location: { hostname: "pathofexile2.com", pathname: "/trade/search/poe2/League", href: URL1, origin: "https://pathofexile2.com" },
      localStorage: { getItem: (k) => w.store.get(k) ?? null, setItem: (k, v) => w.store.set(k, String(v)), removeItem: (k) => w.store.delete(k) }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      performance: { now: () => 5, getEntriesByType: () => [{ type: "navigate" }] }, setTimeout: (f, ms = 0) => { w.timers.push({ at: w.now + ms, f }); return w.timers.length; }, clearTimeout() {}, setInterval() {}, requestAnimationFrame() {},
      document: el(), MutationObserver: class { observe() {} disconnect() {} }, IntersectionObserver: class { observe() {} disconnect() {} unobserve() {} }, addEventListener() {}, XMLHttpRequest: XHR, navigator: { userAgent: "" },
      fetch: async () => { const n = w.site(); const r = { status: 200, headers: { get: (h) => ({ ...headers, "x-rate-limit-account-state": `${n}:5:0` })[h] ?? null }, clone: () => r, json: async () => ({ id: "a", result: [], total: 0 }) }; return r; } };
    win.window = win; win.self = win; win.globalThis = win;
    vm.runInNewContext(code, win);
    return win;
  };
  return w;
}
const body = (name) => JSON.stringify({ query: { name } });

test("the rule itself", () => {
  const part = /\/\/ turns:start[^\n]*\n([\s\S]*?)\/\/ turns:end/.exec(code)[1], { turnAt } = vm.runInNewContext(`${part}; ({ turnAt })`);
  assert.equal(turnAt([], [[3, 5]], 100_000), 100_000);
  assert.equal(turnAt([99_000, 99_500], [[3, 5]], 100_000), 100_000);
  assert.equal(turnAt([98_000, 99_000, 99_500], [[3, 5]], 100_000), 103_400);
  // Places already kept ahead count too, and long limits aren't waited for.
  assert.equal(turnAt([98_000, 99_000, 99_500, 103_400], [[3, 5]], 100_000), 104_400);
  assert.equal(turnAt(Array(40).fill(99_000), [[30, 300]], 100_000), 100_000);
});

test("his case: two tabs that each ask twice, at once", async () => {
  const w = world(), a = w.tab(), b = w.tab();
  for (const [t, n] of [[a, "Ashcaller"], [a, "Ashcaller"], [b, "Solerai's Radiance"], [b, "Solerai's Radiance"]]) t.fetch(URL1, { method: "POST", body: body(n) });
  await w.pass(20_000);
  assert.equal(w.hits.length, 4, "all of them go, in the end");
  assert.equal(w.blocked, 0);
  const asked = a.window.__lodestone.takeEvents().filter((e) => e.t === "asked" && !e.got);
  assert.equal(asked.map((e) => `${e.what} ${e.held > 0}`).join(), "Ashcaller false,Ashcaller false,Solerai's Radiance false,Solerai's Radiance true");
  assert.equal(b.window.__lodestone.takeEvents().filter((e) => e.t === "asked").length, 0, "told once");
});

test("eight in a row, both ways of asking", async () => {
  const w = world(), a = w.tab();
  for (let i = 0; i < 8; i++) { if (i % 2) a.fetch(URL1, { method: "POST", body: body("x") }); else { const x = new a.XMLHttpRequest(); x.open("POST", URL1); x.send(body("x")); } await w.pass(300); }
  await w.pass(40_000);
  assert.equal(w.hits.length, 8);
  assert.equal(w.blocked, 0);
});

test("the record says what a lookup was, and the site's count after it", async () => {
  const w = world(), a = w.tab();
  a.fetch(`${URL1}/H4sIAAAAAAAACabc?x=1`);
  await w.pass(100);
  const [ask, got] = a.window.__lodestone.takeEvents().filter((e) => e.t === "asked");
  assert.equal(`${ask.how} ${ask.id}`, "by id H4sIAAAAAAAACa (16 long)");
  assert.equal(`${got.got} ${got.id} ${got.count}`, "200 H4sIAAAAAAAACa (16 long) 1:5:0");
});

test("one search isn't slowed down, and other requests aren't touched", async () => {
  const w = world(), a = w.tab();
  a.fetch(URL1, { method: "POST", body: body("x") });
  assert.equal(w.hits.length, 1);
  for (let i = 0; i < 5; i++) a.fetch("https://pathofexile2.com/other");
  assert.equal(w.hits.length, 6);
});
