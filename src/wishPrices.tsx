import type { ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CurrencyIcon } from "./icons";
import { tradeQuery, type Buy } from "./wishlistGuides";

/** Live trade prices for wishlist searches, shared by the Wishlist and the Resell page (17 Dec 2026). */

/** What an item costs on the trade site now (17 Dec 2026: the guide prices, from poe.ninja, were half the real ones).
 *  Money in chaos of that game; divine / exalted: chaos per one, to show it in the trade site's money. */
export type LivePrice = { at: number; total?: number; low?: number; typical?: number; divine?: number; exalted?: number; err?: string };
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

/** Asks the trade site for each search in turn, one every ~3.5 s, only while `live()` says the page is still open, and
 *  waiting while its limits are busy (your own Ctrl+D price checks come first). */
export async function runPriceQueue(jobs: { key: string; b: Buy }[], league: string, poe2: boolean, live: () => boolean,
  got: (key: string, lp: LivePrice) => void, step: (done: number, all: number) => void) {
  for (let i = 0; i < jobs.length && live(); i++) {
    step(i, jobs.length);
    const { key, b } = jobs[i];
    for (let tries = 0; live(); tries++) {
      try {
        const r = await invoke<Omit<LivePrice, "at">>("wish_price", b.ex ? { ex: b.ex, league, poe2 } : { query: tradeQuery(b, poe2), league, poe2 });
        got(key, { ...r, at: Date.now() });
        break;
      } catch (e) {
        const msg = String(e);
        if (msg === "busy" || /slow down|Waiting on the trade site/.test(msg)) { if (tries > 20) return; await sleep(20_000); continue; }
        got(key, { at: Date.now(), err: msg });
        break;
      }
    }
    await sleep(3500);
  }
}
