// Did something sell far too cheap? (23 Dec 2026, he asked: "I might have sold it because it told me a bad price and I
// don't notice.") Lodestone writes every sale to sales_poe2.json; new ones are held to poe.ninja, and what looks cheap is
// asked on the live trade site (cheapest believable seller, his own left out). Lodestone itself asks what others with rolls
// like it want, soon after each sale (`worth`, src/sales.ts priceSales): that counts first, for rares and for a unique's rolls.
// Coins and magic items without it are held to what he usually gets for the same thing.
import path from "node:path";
import { DATA, gameOn, OUT, readJson, sleep, writeJson } from "./common.mjs";
import { asker } from "./prices.mjs";

const HALF = 0.5, LEAST = 5, DAYS = 3, MAX = 4; // sold for under half, at least 5 exalted lost; prices older than 3 days say nothing
const plain = (s) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const nameOf = (s) => (s.name && s.name !== s.base && s.name !== s.type ? `${s.name} ${s.base}` : s.type || s.base).trim();
const middle = (l) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) / 2)];
const tidy = (n) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

/** What looks cheap by itself: [{ s, name, got, fair, by }], in exalted. `by`: "ninja" or "own". */
export function cheap(sales, items, now = Date.now()) {
  const rate = { exalted: 1, chaos: items.find((i) => i.name === "Chaos Orb")?.value, divine: items.find((i) => i.name === "Divine Orb")?.value };
  const worth = sales.map((s) => ({ s, name: nameOf(s), got: rate[s.cur] ? s.n * rate[s.cur] : null, at: Date.parse(s.at) })).filter((x) => x.got != null && now - x.at < 7 * 86_400_000);
  const rare = (s) => /^Rarity: Rare/m.test(s.text ?? ""), out = [];
  let unknown = 0;
  const add = (x, fair, by) => { if (x.got <= fair * HALF && fair - x.got >= LEAST) out.push({ ...x, fair, by }); };
  for (const x of worth.filter((x) => now - x.at < DAYS * 86_400_000)) {
    // One or two sellers could ask anything.
    if (x.s.worth?.ex && x.s.worth.sellers >= 3) { add(x, x.s.worth.ex, "rolls"); continue; }
    // The lowest of its kinds: a runemastered Goldrim isn't a Goldrim, and which variant his was isn't known.
    const own = x.s.name !== x.s.base ? items.filter((i) => plain(i.name) === plain(x.s.name) && (!i.base || plain(i.base) === plain(x.s.base))) : items.filter((i) => !i.base && plain(i.name) === plain(x.s.type));
    const ninja = own.length && (own[0].listings ?? 99) >= 10 ? Math.min(...own.map((i) => i.value)) : null;
    const others = rare(x.s) ? [] : worth.filter((o) => o !== x && plain(o.name) === plain(x.name)).map((o) => o.got);
    const fair = ninja ?? (others.length >= 3 ? middle(others) : null);
    if (fair == null) { unknown++; continue; }
    add(x, fair, ninja != null ? "ninja" : "own");
  }
  return { list: out.sort((a, b) => b.fair - b.got - (a.fair - a.got)), unknown };
}

export async function sold({ playing = gameOn(), gap = 12_000, now = Date.now(), ask } = {}) {
  const sales = readJson(path.join(DATA, "sales_poe2.json")), p = readJson(path.join(DATA, "prices_poe2.json"));
  if (!sales) return { ok: true, skipped: "Lodestone hasn't written down any sales yet", bad: [] };
  if (!p?.items?.length) return { ok: false, bad: ["Lodestone has no PoE 2 prices"] };
  const file = path.join(OUT, "sold-seen.json"), seen = readJson(file, {}), key = (s) => `${s.id} ${s.at}`;
  const { list, unknown } = cheap(sales.filter((s) => s.league === p.league), p.items, now);
  const bad = [], rows = [];
  let left = playing ? 0 : MAX, waiting = 0;
  ask ??= left ? asker(p, readJson(path.join(DATA, "poe2/listed.json"))?.account) : null;
  const say = (x, fair, how) => bad.push(`${x.name} sold for ${x.s.n} ${x.s.cur} (${tidy(x.got)} exalted), ${how} ${tidy(fair)} exalted`);
  for (const x of list.filter((x) => !seen[key(x.s)])) {
    if (x.by === "rolls") { say(x, x.fair, `sellers with rolls ${x.s.worth.loose ? "near" : "like"} yours asked from`); seen[key(x.s)] = now; continue; }
    if (x.by === "own") { say(x, x.fair, "you usually get about"); seen[key(x.s)] = now; continue; }
    if (left <= 0) {
      // Not asked tonight: tomorrow, until it's too old to ask; then it's told as poe.ninja has it.
      if (now - x.at > (DAYS - 1) * 86_400_000) { say(x, x.fair, "poe.ninja (not checked on the trade site) says"); seen[key(x.s)] = now; } else waiting++;
      continue;
    }
    if (rows.length) await sleep(gap);
    left--;
    const r = await ask(x.s.name !== x.s.base ? { name: x.s.name, type: x.s.base } : { type: x.s.type });
    rows.push({ name: x.name, got: tidy(x.got), ninja: tidy(x.fair), now: r.sell ? tidy(r.sell.now.chaos) : null, note: r.note });
    if (r.stop) { left = 0; waiting++; continue; }
    seen[key(x.s)] = now;
    if (r.sell && x.got <= r.sell.now.chaos * HALF && r.sell.now.chaos - x.got >= LEAST) say(x, r.sell.now.chaos, "the cheapest real seller now asks");
  }
  for (const k of Object.keys(seen)) if (now - seen[k] > 30 * 86_400_000) delete seen[k];
  writeJson(file, seen);
  // Too cheap isn't a broken check: `ok` stays true only when there is nothing to tell him.
  return { ok: !bad.length, bad, sales: sales.length, cantTell: unknown, waiting, asked: rows.length, stopped: rows.some((r) => /stopped/.test(r.note ?? "")), rows };
}
if (process.argv[1]?.endsWith("sold.mjs")) console.log(JSON.stringify(await sold(), null, 1));
