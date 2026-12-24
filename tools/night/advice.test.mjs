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
  const l = [it({ id: "new", indexed: at(5) }), it({ id: "b", indexed: at(7) }), it({ id: "dear", amount: 2, currency: "divine", indexed: at(40) }), it({ id: "c", indexed: at(90) }), it({ id: "coin", kind: "Currency", indexed: at(99) }), it({ id: "had", indexed: at(80) })];
  // Six hours (24 Dec, he asked); over his "Ask me about" limit, 1 divine unless he changed it: two days.
  assert.deepEqual(sitting(l, rates).map((i) => i.id), ["coin", "c", "had", "b"]);
  assert.deepEqual(sitting([it({ id: "d", amount: 2, currency: "divine", indexed: at(49) }), it({ id: "one", amount: 1, currency: "divine", indexed: at(7) })], rates).map((i) => i.id), ["d", "one"]);
  assert.deepEqual(toAsk(l, { had: { chaos: 1, sellers: 3, loose: 0, at: Date.now() } }, rates).map((i) => i.id), ["c", "b"]);
});

test("how past picks did", async () => {
  const { record } = await load("flipRecord.ts"), p = (why, ...after) => ({ name: "x", why, at: 1, after });
  assert.deepEqual(record([p("video", 20, null, null), p("video", 5, -40, null), p("video", -30, null, null), p("fewer", 90, null, null)], "video"), [{ n: 3, up: 1, mid: 5 }, { n: 1, up: 0, mid: -40 }, { n: 0, up: 0, mid: 0 }]);
});

// "It doesn't bring up any of the lines we would be looking for" (his Heart of the Well, 23 Dec): a unique whose row says
// which roll to get needs a Buy button that searches for it.
test("a unique's Buy button looks for the roll its row asks for", async () => {
  const guides = Object.values(await load("wishlistGuides.ts")).filter(Array.isArray).flat().filter((g) => g?.phases && g.id);
  assert.ok(guides.length > 10);
  const wants = /\bhigh(est)?\b|\blow(est)?\b|smallest|sockets if|random mods|\d+-\d+% of damage/i, bad = [];
  for (const g of guides) for (const p of g.phases) for (const gr of p.groups || []) for (const it of gr.items || []) {
    const named = (it.buy || []).filter((b) => b.q?.name);
    if (it.kind !== "unique" || !named.length || !wants.test([it.name, ...(it.rolls || [])].join(" "))) continue;
    if (!named.some((b) => (b.q.stats || []).some((s) => s.filters?.length) || b.q.filters)) bad.push(`${g.id}: ${it.name}`);
  }
  assert.deepEqual(bad, []);
  const heart = guides.find((g) => g.id === "radiant-grief-ritualist").phases.flatMap((p) => p.groups).flatMap((x) => x.items).find((i) => i.id === "rg-heart");
  assert.deepEqual(heart.buy[1].q.stats[0].filters.map((f) => [f.id, f.value.min]), [["desecrated.stat_3015669065", 13], ["explicit.stat_3015669065", 13]]);
});
