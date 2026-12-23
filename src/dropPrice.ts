import type { Cur, Paid, Rates } from "./resellStore";

/** A shop price down by a percentage (23 Dec 2026, he asked). Prices are whole orbs, so it rounds down in the same orb: 5 chaos
 *  less 10% is 4 ("you can't go to 4.5 chaos"). When that would take off far more than asked (1 divine, or 3 chaos to 2), it
 *  goes to the next smaller orb at today's rate instead. Null when it can't go lower. */
export function dropPrice(p: Paid, pct: number, r: Rates): Paid | null {
  const keep = 1 - pct / 100;
  const n = Math.min(p.n - 1, Math.floor(p.n * keep + 1e-9));
  if (n >= 1 && 1 - n / p.n <= Math.max(0.25, (pct / 100) * 1.5) + 1e-9) return { n, cur: p.cur };
  const per: Record<Cur, number | undefined> = { divine: r.divine, chaos: 1, exalted: r.exalted };
  const mine = per[p.cur];
  if (mine) for (const cur of ["divine", "chaos", "exalted"] as Cur[]) {
    const one = per[cur];
    if (!one || one >= mine) continue;
    const m = Math.floor((p.n * keep * mine) / one + 1e-9);
    // Enough of the smaller orb that rounding hardly matters.
    if (m >= 4) return { n: m, cur };
  }
  return n >= 1 ? { n, cur: p.cur } : null;
}
