import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { keepCopy, matchSales, resellKey, type Bought, type Sale } from "./resellStore";
import { addSales, salesKey, type Sold } from "./saleHistory";
import { reloadPersisted } from "./usePersist";
import { rollPrice, type RollAnswer } from "./wishPrices";

/** Asks the trade site what you sold and marks it on Resell (23 Dec 2026). Run by the main window every 25
 *  minutes, and by the Resell page when it opens (the site allows 15 of these in 3 hours). */

export const SALES_EVERY = 25 * 60_000;
const lastKey = (poe2: boolean) => `resell.checked${poe2 ? ".poe2" : ""}`;
export const salesChecked = (poe2: boolean): number => { try { return Number(localStorage.getItem(lastKey(poe2))) || 0; } catch { return 0; } };

const read = (poe2: boolean): Bought[] => { try { return JSON.parse(localStorage.getItem(resellKey(poe2)) || "[]") as Bought[]; } catch { return []; } };

/** What it marked as sold on Resell, and how many sales were new to the log; null when it didn't ask. */
export async function checkSales(poe2: boolean, quiet: boolean): Promise<{ found: Bought[]; fresh: number } | null> {
  // Asked even with nothing left to sell on Resell: every sale goes in the sales log (23 Dec).
  const sales = await invoke<Sale[] | null>("trade_sales", { quiet });
  if (!sales) return null;
  try { localStorage.setItem(lastKey(poe2), String(Date.now())); } catch { /* not kept */ }
  let log: Sold[] = [];
  try { log = JSON.parse(localStorage.getItem(salesKey(poe2)) || "[]") as Sold[]; } catch { /* starts again */ }
  const more = addSales(log, sales), had = new Set(log.map((s) => `${s.id} ${s.at}`)), fresh = more.filter((s) => !had.has(`${s.id} ${s.at}`)).length;
  if (more !== log) {
    try { localStorage.setItem(salesKey(poe2), JSON.stringify(more)); } catch { /* not kept */ }
    reloadPersisted(salesKey(poe2));
  }
  // Read again: something may have been added while the site answered.
  const m = matchSales(read(poe2), sales);
  if (!m) return { found: [], fresh };
  localStorage.setItem(resellKey(poe2), JSON.stringify(m.list));
  reloadPersisted(resellKey(poe2));
  return { found: m.found, fresh };
}

/** What others ask for one with rolls like it, kept with each new sale (23 Dec 2026): the nightly check says from it what sold
 *  too cheap, and it's what Lodestone can learn prices from. Two at a time, well apart, and never while you use the trade site. */
export async function priceSales(poe2: boolean, league: string, rest = 15_000): Promise<{ done: number; left: number }> {
  const todo = (await invoke<(Sold & { league: string })[]>("sales_to_price", { poe2 })) ?? [];
  let done = 0;
  const now = () => ({ done, left: todo.length - done });
  for (const [i, s] of todo.slice(0, 2).entries()) {
    if (i) await new Promise((r) => setTimeout(r, rest));
    let worth: Record<string, unknown>;
    try {
      const r = await invoke<RollAnswer>("roll_price", { text: s.text, league, poe2, sold: true }), p = rollPrice(r);
      if (p && !r.exalted) return now();
      // Nothing about it to search by (a coin, a rare with no mod people pay for): that's any of its kind, not one like it.
      const alike = r.rolls.length > 0 || (/^Rarity: Unique/m.test(s.text ?? "") && s.base !== "Timeless Jewel");
      worth = p && alike ? { ex: Math.round((p.typical! / r.exalted!) * 10) / 10, sellers: p.rolls!.sellers, loose: r.loose, at: Date.now() } : { none: true, at: Date.now() };
    } catch (e) {
      // Busy, or no answer: next time. Something it can't read is left alone.
      if (!/look like an item/.test(String(e))) return now();
      worth = { none: true, at: Date.now() };
    }
    await invoke("sale_worth", { poe2, id: s.id, at: s.at, worth });
    done++;
  }
  return now();
}

/** Ctrl+D on something you still have to sell: Resell keeps that copy and prices it by its rolls (23 Dec 2026). */
export function keepForResell(poe2: boolean, item: { name?: string | null; base_type: string; rarity?: string }, text: string) {
  const l = keepCopy(read(poe2), item, text);
  if (!l) return;
  try { localStorage.setItem(resellKey(poe2), JSON.stringify(l)); } catch { return; }
  emit("persist-changed", resellKey(poe2)).catch(() => {});
}
