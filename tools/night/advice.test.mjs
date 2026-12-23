// What Not selling suggests, and Flip's own score (src/unsold.ts, src/flipRecord.ts).
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { build } from "esbuild";
import { REPO } from "./common.mjs";

const load = async (f) => {
  const r = await build({ entryPoints: [path.join(REPO, "src", f)], bundle: true, write: false, format: "esm", platform: "browser", jsx: "automatic", logLevel: "silent",
    outdir: "x", loader: { ".png": "empty", ".webp": "empty", ".svg": "empty", ".jpg": "empty", ".css": "empty", ".md": "text" }, define: { "process.env.NODE_ENV": '"production"' } });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles.find((o) => o.path.endsWith(".js")).text).toString("base64")}`);
};
const H = 3600_000, rates = { divine: 30, exalted: 0.1 };
const it = (o) => ({ id: "a", name: "X", tab: "T", icon: "", kind: "Unique", stack: 1, market: null, amount: 10, currency: "chaos", indexed: new Date(Date.now() - 72 * H).toISOString(), text: "t", ...o });

test("a price to ask instead", async () => {
  const { advise } = await load("unsold.ts"), w = (chaos, sellers = 5) => ({ chaos, sellers, loose: 0, at: 1 });
  assert.deepEqual(advise(it(), w(8), rates).to, { n: 7, cur: "chaos" });
  assert.equal(advise(it(), w(8, 2), rates).others, null, "two sellers aren't enough");
  assert.equal(advise(it({ market: 5 }), w(8, 2), rates).others, 5);
  assert.deepEqual(advise(it(), w(20), rates).to, { n: 9, cur: "chaos" }, "fair already: 10% less, never more");
  assert.deepEqual(advise(it({ amount: 1, currency: "divine" }), w(20), rates).to, { n: 19, cur: "chaos" });
  assert.equal(advise(it({ amount: 1, currency: "exalted" }), w(0.05), rates).to, null);
  assert.equal(advise(it({ currency: "alch" }), w(8), rates).to, null);
});

test("which to ask about, oldest first", async () => {
  const { toAsk, sitting } = await load("unsold.ts"), at = (h) => new Date(Date.now() - h * H).toISOString();
  const l = [it({ id: "new", indexed: at(5) }), it({ id: "b", indexed: at(60) }), it({ id: "c", indexed: at(90) }), it({ id: "coin", kind: "Currency", indexed: at(99) }), it({ id: "had", indexed: at(80) })];
  assert.deepEqual(sitting(l).map((i) => i.id), ["coin", "c", "had", "b"]);
  assert.deepEqual(toAsk(l, { had: { chaos: 1, sellers: 3, loose: 0, at: Date.now() } }).map((i) => i.id), ["c", "b"]);
});

test("how past picks did", async () => {
  const { record } = await load("flipRecord.ts"), p = (why, ...after) => ({ name: "x", why, at: 1, after });
  assert.deepEqual(record([p("video", 20, null, null), p("video", 5, -40, null), p("video", -30, null, null), p("fewer", 90, null, null)], "video"), [{ n: 3, up: 1, mid: 5 }, { n: 1, up: 0, mid: -40 }, { n: 0, up: 0, mid: 0 }]);
});
