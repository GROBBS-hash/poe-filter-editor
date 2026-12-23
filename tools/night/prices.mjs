// Lodestone's prices against the live PoE 2 trade site, for a few uniques a night: his Alt+S and "Sell now" price is the
// cheapest believable seller (src/sellPrice.ts), so that is what is compared with poe.ninja. No login is used. The site
// counts searches for his whole house: at most 8 a night, well apart, never while the game is open, and none after a
// "slow down" from the site.
import path from "node:path";
import { DATA, gameOn, OUT, readJson, sleep, writeJson } from "./common.mjs";
import { sellPrices } from "../../src/sellPrice.ts";

const SITE = "https://www.pathofexile.com/api/trade2", MAX = 8, GAP = 12_000, FAR = 3;
const HEAD = { "User-Agent": "price-check-script/1.0", Accept: "application/json", "Content-Type": "application/json" };

/** Asks the live site what an item goes for: { sell, cheapest, total } in exalted, or { note, stop }. `account`: his own, left out. */
export function asker(p, account, pause = 1500) {
  const ex = (c) => ({ exalted: 1, chaos: p.items.find((i) => i.name === "Chaos Orb")?.value, divine: p.items.find((i) => i.name === "Divine Orb")?.value })[c];
  return async (what) => {
    try {
      const s = await fetch(`${SITE}/search/poe2/${encodeURIComponent(p.league)}`, { method: "POST", headers: HEAD, body: JSON.stringify({ query: { status: { option: "securable" }, ...what, stats: [{ type: "and", filters: [] }] }, sort: { price: "asc" } }) });
      if (s.status === 429 || s.status === 403) return { note: `the site said ${s.status}, so it stopped`, stop: true };
      const { id, result = [], total = 0, error } = await s.json();
      if (error) return { note: error.message };
      await sleep(pause);
      const f = result.length ? await fetch(`${SITE}/fetch/${result.slice(0, 10).join(",")}?query=${id}&realm=poe2`, { headers: HEAD }) : null;
      if (f && !f.ok) return { note: `the site said ${f.status}, so it stopped`, stop: true };
      const list = ((await f?.json())?.result ?? []).filter(Boolean).map((r) => ({ chaos: r.listing.price && ex(r.listing.price.currency) ? r.listing.price.amount * ex(r.listing.price.currency) : null, account: r.listing.account.name, indexed: r.listing.indexed }));
      return { sell: sellPrices(list, (l) => !!account && l.account === account), cheapest: list[0]?.chaos ?? null, total };
    } catch (e) { return { note: String(e.message ?? e) }; }
  };
}

export async function prices(max = MAX, { playing = gameOn(), gap = GAP } = {}) {
  if (playing) return { ok: true, skipped: "the game was open", bad: [] };
  const p = readJson(path.join(DATA, "prices_poe2.json"));
  if (!p?.items?.length) return { ok: false, bad: ["Lodestone has no PoE 2 prices"] };
  const used = Object.values(readJson(path.join(DATA, "trade_use.json"), {})?.sent ?? {}).flat();
  if (Date.now() / 1000 - Math.max(0, ...used) < 600) return { ok: true, skipped: "Lodestone used the trade site in the last 10 minutes", bad: [] };
  const bad = [], hours = (Date.now() - Date.parse(p.updated)) / 3600_000;
  if (hours > 6) bad.push(`Lodestone's PoE 2 prices are ${Math.round(hours)} hours old`);
  const ask = asker(p, null, Math.min(gap, 1500));
  // Common enough to have a real price, worth more than pocket change; other ones each night, least recently looked at first.
  const file = path.join(OUT, "prices-seen.json"), seen = readJson(file, {});
  const once = new Map(); for (const i of p.items) once.set(i.name, (once.get(i.name) ?? 0) + 1);
  const todo = p.items.filter((i) => i.cat.startsWith("Unique") && !i.variant && once.get(i.name) === 1 && i.listings >= 60 && i.value >= 5 && i.value <= 5000)
    .sort((a, b) => (seen[a.name]?.at ?? 0) - (seen[b.name]?.at ?? 0) || b.listings - a.listings).slice(0, max);
  const rows = [];
  for (const it of todo) {
    if (rows.length) await sleep(gap);
    const { sell, cheapest, total, note, stop } = await ask({ name: it.name, type: it.base });
    if (note) { rows.push({ name: it.name, note }); if (stop) break; continue; }
    const row = { name: it.name, ninja: Math.round(it.value * 10) / 10, now: sell && Math.round(sell.now.chaos * 10) / 10, wait: sell?.wait ? Math.round(sell.wait.chaos * 10) / 10 : null, cheapest, total };
    rows.push(row); seen[it.name] = { at: Date.now(), ...row };
    if (sell) { const x = it.value / sell.now.chaos; if (x >= FAR || x <= 1 / FAR) bad.push(`${it.name}: poe.ninja says ${row.ninja} exalted, "Sell now" would say ${row.now} (${total} for sale)`); }
  }
  writeJson(file, seen);
  return { ok: !bad.length, seen: rows.filter((r) => r.ninja).length, bad, rows };
}
if (process.argv[1]?.endsWith("prices.mjs")) console.log(JSON.stringify(await prices(Number(process.argv[2]) || MAX), null, 1));
