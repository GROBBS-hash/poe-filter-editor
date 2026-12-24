import { invoke } from "@tauri-apps/api/core";
import { dropPrice } from "./dropPrice";
import { CURS, chaosOf, type Cur, type Paid, type Rates } from "./resellStore";
import { reloadPersisted } from "./usePersist";
import { rollPrice, type RollAnswer } from "./wishPrices";

/** Listings that sit in your shop for six hours or more (24 Dec, he asked: two days was too long; dear ones still get that), with a price that should sell (PoE 2, 23 Dec 2026, he asked by voice).
 *  The shop is read twice a day; then two of them a go are held to what others ask for one with rolls like it. */

export type Listed = { id: string; name: string; tab: string; icon: string; kind: string; stack: number; market: number | null; amount: number; currency: string; indexed: string; text?: string;
  /** In a shop tab (it has a gold fee). False: an ordinary public stash tab, which isn't the shop. */
  instant?: boolean };
export type Shop = { listed: { time: number; items: Listed[] } | null; divine: number | null; exalted: number | null; poe2: boolean };
/** What others ask, in chaos; null when nobody sells one like it. `was`: the price it had then. */
export type Worth = { chaos: number | null; sellers: number; loose: number; at: number };
export const WORTH_KEY = "unsold.worth.poe2";
export const OLD = 6 * 3600_000, OLD_DEAR = 48 * 3600_000;
const READ_EVERY = 4 * 3600_000, WORTH_FOR = 86400_000;

const kept = (): Record<string, Worth> => { try { return JSON.parse(localStorage.getItem(WORTH_KEY) || "{}"); } catch { return {}; } };
/** Only what is in the shop (23 Dec, his "~price 55 exalted" tab: "just a public tab that I dump stuff into"). */
export const inShop = <T extends { instant?: boolean }>(items: T[] | undefined): T[] => (items ?? []).filter((i) => i.instant !== false);
export const ageOf = (i: Listed, now = Date.now()) => now - Date.parse(i.indexed);
/** My shop's "Ask me about items over": what counts as dear. */
const dearLimit = (): Paid | null => { try { const o = JSON.parse(localStorage.getItem("shop.reprice") || "{}"); return o.dear === undefined ? { n: 1, cur: "divine" } : o.dear; } catch { return { n: 1, cur: "divine" }; } };
/** Asks more than that limit: it takes longer to find its buyer. */
export function isDear(i: Listed, r: Rates, limit = dearLimit()): boolean {
  if (!limit) return false;
  const top = chaosOf(limit, r), ask = CURS.includes(i.currency as Cur) ? chaosOf({ n: i.amount, cur: i.currency as Cur }, r) : null;
  return top != null && ask != null && ask > top * 1.001;
}
export const ratesOf = (s: Pick<Shop, "divine" | "exalted"> | null | undefined): Rates => ({ divine: s?.divine ?? undefined, exalted: s?.exalted ?? undefined });
export const sitting = (items: Listed[], r: Rates, now = Date.now()) => inShop(items).filter((i) => ageOf(i, now) >= (isDear(i, r) ? OLD_DEAR : OLD)).sort((a, b) => ageOf(b, now) - ageOf(a, now));

export type Advice = { to: Paid | null; why: string; others: number | null; by: string };
/** What to ask instead: a little under the others; when it's already at or under them, or nobody can be compared, 10% less. */
export function advise(i: Listed, w: Worth | undefined, r: Rates): Advice {
  const sure = w?.chaos != null && w.sellers >= 3;
  const others = sure ? w!.chaos! : i.market != null ? i.market : null;
  const by = sure ? (w!.loose ? "others with rolls near yours" : "others like yours") : others != null ? "poe.ninja, any rolls" : "";
  if (!CURS.includes(i.currency as Cur) || !Number.isInteger(i.amount)) return { to: null, why: "Priced in another orb", others, by };
  const from: Paid = { n: i.amount, cur: i.currency as Cur }, mine = chaosOf(from, r);
  const ten = dropPrice(from, 10, r);
  if (others == null || mine == null) return { to: ten, why: ten ? "Nothing to compare it with, so a bit less" : "Already as low as it goes", others, by };
  if (others < mine * 0.97) {
    // More than 90% off is a wrong match sooner than a wrong price.
    const pct = Math.min(90, (1 - (others * 0.95) / mine) * 100), to = dropPrice(from, pct, r);
    return { to, why: to ? "Others ask less" : "Already as low as it goes", others, by };
  }
  return { to: ten, why: ten ? "Your price is fair, but nobody took it, so a bit less" : "Already as low as it goes", others, by };
}

/** Which to ask about next: rolls count on uniques and rares, oldest first, not asked in the last day. */
export const toAsk = (items: Listed[], had: Record<string, Worth>, r: Rates, now = Date.now()) =>
  sitting(items, r, now).filter((i) => i.text && (i.kind === "Unique" || i.kind === "Rare") && !(had[i.id] && now - had[i.id].at < WORTH_FOR));

/** One go. Null: nothing was done. */
export async function lookUnsold(league: string, rest = 15_000): Promise<string | null> {
  let shop = await invoke<Shop>("shop_view");
  if (!shop.poe2) return null;
  let read = false;
  if (!shop.listed || Date.now() - shop.listed.time * 1000 > READ_EVERY) { await invoke("poe2_listed_read"); shop = await invoke<Shop>("shop_view"); read = true; }
  const items = shop.listed?.items ?? [], now = Date.now();
  const had = Object.fromEntries(Object.entries(kept()).filter(([id]) => items.some((i) => i.id === id)));
  const todo = toAsk(items, had, ratesOf(shop), now);
  let done = 0;
  for (const [n, i] of todo.slice(0, 2).entries()) {
    if (n || read) await new Promise((r) => setTimeout(r, rest));
    try {
      const a = await invoke<RollAnswer>("roll_price", { text: i.text, league, poe2: true }), p = rollPrice(a);
      had[i.id] = { chaos: p?.typical ?? null, sellers: p?.rolls?.sellers ?? 0, loose: a.loose, at: Date.now() };
    } catch (e) {
      if (!/look like an item/.test(String(e))) break; // busy: next time
      had[i.id] = { chaos: null, sellers: 0, loose: 0, at: Date.now() };
    }
    done++;
    localStorage.setItem(WORTH_KEY, JSON.stringify(had));
    reloadPersisted(WORTH_KEY);
  }
  if (!read && !done) return null;
  const n = sitting(items, ratesOf(shop), now).length;
  return n ? `${n} not selling${todo.length > done ? `, ${todo.length - done} still to compare` : ""}` : "Nothing is stuck";
}
