import type { ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CurrencyIcon } from "./icons";
import { tradeQuery, type Buy } from "./wishlistGuides";
import { askChaos, bestSet, pairText, sellPrices } from "./sellPrice";

/** Live trade prices for wishlist searches, shared by the Wishlist and the Resell page (17 Dec 2026). */

/** What an item costs on the trade site now (17 Dec 2026: the guide prices, from poe.ninja, were half the real ones).
 *  Money in chaos of that game; divine / exalted: chaos per one, to show it in the trade site's money. */
export type LivePrice = { at: number; total?: number; low?: number; typical?: number; divine?: number; exalted?: number; err?: string;
  /** Resell, priced by your copy's own rolls (23 Dec 2026): what to list it for in the seller's own money, what waiting
   *  could bring (chaos), how far the rolls were let down (0: as good as yours), which rolls. `typical` is `list` in chaos. */
  rolls?: { list: { n: number; cur: string }; wait?: number; /** What the shop tools ask (chaos). */ ask?: number; loose: number; sellers: number; by: string[] } };
/** Asked again after this long. */
export const PRICE_AGE = 6 * 3600_000;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const fmt = (d: number) => (d >= 100 ? Math.round(d).toLocaleString() : d >= 10 ? d.toFixed(0) : d.toFixed(1).replace(/\.0$/, ""));

/** The saved-prices key of a search: the same search in the same league shares one price (wishlist and Resell). */
export function priceKeyOf(b: Buy | undefined, league: string, poe2: boolean): string | null {
  return b?.ex ? `${league}|ex:${b.ex}` : b?.q ? `${league}|${JSON.stringify(tradeQuery(b, poe2))}` : null;
}
/** Where prices are kept on this PC, per game. */
export const pricesKey = (poe2: boolean) => `wishlist.prices${poe2 ? ".poe2" : ""}`;

/** A price in the money the trade site shows it in: divines when it's a divine or more, chaos (and exalted, in PoE 2) under that. */
export function money(c: number, lp: LivePrice, poe2: boolean): { main: string; sub?: string } {
  const div = lp.divine ?? 0, ex = lp.exalted ?? 0;
  if (div > 0 && c >= div) return { main: `${fmt(c / div)} div`, sub: `≈${fmt(c)} chaos` };
  if (!poe2 || c >= 1 || ex <= 0) return { main: `${fmt(c)} chaos`, sub: poe2 && ex > 0 ? `≈${fmt(c / ex)} ex` : undefined };
  return { main: `${fmt(c / ex)} ex` };
}

/** Money words in a price shown as the orb's picture: "5.5 div" → 5.5 [Divine Orb], "~22 chaos (~150 ex)" → ~22 [Chaos]
 *  (~150 [Exalted]) (17 Dec 2026, "we want to see the item icon, we want to see the cost icon"). Works on the trade
 *  site's prices and on the guide's own wording ("~1d", "~20c", "a few c each"); anything else stays as written. */
const ORB: Record<string, string> = { c: "chaos", chaos: "chaos", ex: "exalted", exalted: "exalted", d: "divine", div: "divine", divine: "divine", divines: "divine" };
export function WithOrbs({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const re = /(\d[\d.,]*|\bfew)\s?(chaos|exalted|ex|divines?|div|c|d)\b/gi;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    out.push(text.slice(at, m.index), m[1], <CurrencyIcon key={m.index} id={ORB[m[2].toLowerCase()]} />);
    at = re.lastIndex;
  }
  out.push(text.slice(at));
  return <>{out}</>;
}

export type RollAnswer = { listings: { amount: number; currency: string; chaos: number | null; account: string; seller?: string; indexed: string }[];
  total: number; loose: number; rolls: string[]; has?: boolean[][]; good?: boolean[]; divine?: number; exalted?: number };
/** What your own copy goes for: the cheapest believable seller of one as good (the Ctrl+D window's Sell now), with fewer
 *  than three sellers the cheapest of them. Null when nobody sells one like it. */
export function rollPrice(r: RollAnswer): Omit<LivePrice, "at"> | null {
  const set = r.has?.length ? bestSet(r.listings, r.has) : null;
  if (set) r = { ...r, listings: set.list, rolls: r.rolls.filter((_, k) => k !== set.without), has: undefined };
  const p = set ? null : sellPrices(r.listings);
  let now = set?.now ?? p?.now ?? r.listings.filter((l) => (l.chaos ?? 0) > 0).sort((a, b) => a.chaos! - b.chaos!)[0];
  if (!now) return null;
  let ask = p ? askChaos(p) : now.chaos!;
  // Few as good as yours, so worse ones were looked at too: those don't set your price while one as good asks more (26 Dec,
  // his Agnar: 88 chaos, when the cheapest with his rolls asked 5 divine, 123). Never over twice what the worse ones ask.
  if (r.loose > 0 && !set) {
    const good = r.listings.filter((l, i) => (l.chaos ?? 0) > 0 && r.good?.[i]).sort((a, b) => a.chaos! - b.chaos!)[0];
    if (good && good.chaos! > ask) { if (good.chaos! <= ask * 2) { now = good; ask = good.chaos!; } else ask *= 2; }
  }
  return { total: r.total, low: now.chaos!, typical: now.chaos!, divine: r.divine, exalted: r.exalted,
    rolls: { list: { n: now.amount, cur: now.currency }, wait: p?.wait?.chaos ?? undefined, ask, loose: r.loose, by: r.rolls,
      sellers: new Set(r.listings.map((l) => l.seller || l.account)).size } };
}

/** First answers waiting for their second search, when the site was busy in between. */
const half = new Map<string, RollAnswer>();
/** What an item goes for by its rolls. A rare jewel nobody sells close to is looked up again by just the two mods buyers want
 *  (`pairText`). `all`: how many rolls yours has. Throws "busy" like `roll_price`; asking again picks up where it was. */
export async function askRolls(text: string, league: string, poe2: boolean): Promise<{ p: Omit<LivePrice, "at"> | null; all: number }> {
  const two = poe2 ? pairText(text) : null, key = `${league}|${text}`, r = half.get(key) ?? await invoke<RollAnswer>("roll_price", { text, league, poe2, once: !!two });
  const p = rollPrice(r), set = r.has?.length ? bestSet(r.listings, r.has) : null, pair = set?.sure ? null : two;
  if (!pair) return { p, all: r.rolls.length };
  const fresh = !half.has(key);
  half.set(key, r);
  if (fresh) await sleep(2500);
  const b = await invoke<RollAnswer>("roll_price", { text: pair.text, league, poe2 });
  half.delete(key);
  const q = rollPrice(b);
  return { p: q && (!p || q.rolls!.sellers >= 3) ? q : p, all: r.rolls.length };
}

/** Asks the trade site for each search in turn, one every ~3.5 s, only while `live()` says the page is still open, and
 *  waiting while its limits are busy (your own Ctrl+D price checks come first). */
export async function runPriceQueue(jobs: { key: string; b?: Buy; item?: string }[], league: string, poe2: boolean, live: () => boolean,
  got: (key: string, lp: LivePrice) => void, step: (done: number, all: number) => void) {
  for (let i = 0; i < jobs.length && live(); i++) {
    step(i, jobs.length);
    const { key, b, item } = jobs[i];
    for (let tries = 0; live(); tries++) {
      try {
        if (item) {
          const mine = (await askRolls(item, league, poe2)).p;
          if (mine || !b) { got(key, { ...(mine ?? { total: 0 }), at: Date.now() }); break; }
          await sleep(3500);
        }
        if (!b) break;
        const r = await invoke<Omit<LivePrice, "at">>("wish_price", b.ex ? { ex: b.ex, name: b.label, league, poe2 } : { query: tradeQuery(b, poe2), league, poe2 });
        got(key, { ...r, at: Date.now() });
        break;
      } catch (e) {
        const msg = String(e);
        // "busy" is our own count saying wait: nothing was sent, so look again soon (24 Dec: three jewels took him 45 s,
        // mostly in 20 s naps). The site itself saying wait is left alone for longer.
        if (msg === "busy") { if (tries > 200) return; await sleep(2000); continue; }
        if (/slow down|Waiting on the trade site/.test(msg)) { if (tries > 20) return; await sleep(20_000); continue; }
        got(key, { at: Date.now(), err: msg });
        break;
      }
    }
    if (i < jobs.length - 1) await sleep(3500);
  }
}
