import { chaosOf, CURS, type Cur, type Paid, type Rates, type Sale } from "./resellStore";

/** Everything you sold (23 Dec 2026, he asked for "a sales tab so we can see what kind of items sold for how much… so we know
 *  what to price them at from the start"). The trade site only shows the latest sales, so each one is kept here as it's seen. */

export type Sold = Sale & { icon?: string };
export const salesKey = (poe2: boolean) => `sales${poe2 ? ".poe2" : ""}`;
const KEEP = 4000;

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** What it's called in the log: a unique's or rare's name with its base, else its full type ("Prospero's Coin - Strike Twice"). */
export const saleName = (s: Sold) => (s.name && s.name !== s.type && s.name !== s.base ? `${s.name} ${s.base}` : s.type || s.base).trim();

/** The log with these added, newest first; the same list when there's nothing new. */
export function addSales(log: Sold[], got: Sold[]): Sold[] {
  const have = new Set(log.map((s) => `${s.id} ${s.at}`));
  const fresh = got.filter((s) => !have.has(`${s.id} ${s.at}`) && Number.isFinite(Date.parse(s.at)));
  return fresh.length ? [...fresh, ...log].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, KEEP) : log;
}

export type Group = { key: string; name: string; s: Sold; n: number; usual: Paid | null; low: Paid | null; high: Paid | null; last: number; chaos: number };

const paid = (s: Sold): Paid | null => (CURS.includes(s.cur as Cur) ? { n: s.n, cur: s.cur as Cur } : null);

/** One row per item: how often it sold, the usual (middle) price, the lowest and highest, in the money it sold for. */
export function groupSales(log: Sold[], r: Rates): Group[] {
  const by = new Map<string, Sold[]>();
  for (const s of log) { const k = plain(saleName(s)); by.set(k, [...(by.get(k) ?? []), s]); }
  return [...by].map(([key, all]) => {
    const worth = all.map((s) => ({ p: paid(s), c: paid(s) && chaosOf(paid(s)!, r) })).filter((x): x is { p: Paid; c: number } => x.p != null && x.c != null).sort((a, b) => a.c - b.c);
    return { key, name: saleName(all[0]), s: all[0], n: all.length, usual: worth[Math.floor((worth.length - 1) / 2)]?.p ?? null, low: worth[0]?.p ?? null, high: worth[worth.length - 1]?.p ?? null,
      last: Date.parse(all[0].at), chaos: worth.reduce((a, x) => a + x.c, 0) };
  }).sort((a, b) => b.n - a.n || b.last - a.last);
}

/** What this item sold for before. A rare is one of a kind, so its base alone says nothing. */
export const soldBefore = (groups: Group[], name: string): Group | undefined => { const k = plain(name); return k ? groups.find((g) => g.key === k) : undefined; };
