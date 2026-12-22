// "Sell now" and "Can wait" in the Ctrl+D price box (23 Dec 2026): what to list your item for, from the
// cheapest listings a search already found (no extra search). Asking prices only: the site doesn't show sales.

type Ask = { chaos: number | null; account: string; seller?: string; indexed: string };
export type SellPrices<L extends Ask> = {
  /** The cheapest believable seller: match them, or go just under, to be the first one buyers see. */
  now: L;
  /** The middle of the sellers, when that's worth waiting for (5% more or better). */
  wait: L | null;
  /** Days the `now` listing has been up: 3 or more means buyers are passing it by. */
  days: number;
  /** Very cheap listings left out as likely bait. */
  bait: number;
};

/** `mine`: your own listings, which aren't competition. Null with fewer than three sellers. */
export function sellPrices<L extends Ask>(listings: L[], mine: (l: L) => boolean = () => false, at = Date.now()): SellPrices<L> | null {
  // Each seller once, at their cheapest: a price fixer often lists the same thing many times.
  const best = new Map<string, L>();
  for (const l of listings) {
    if (l.chaos == null || l.chaos <= 0 || mine(l)) continue;
    const who = l.seller || l.account, had = best.get(who);
    if (!had || l.chaos < had.chaos!) best.set(who, l);
  }
  let s = [...best.values()].sort((a, b) => a.chaos! - b.chaos!);
  if (s.length < 3) return null;
  // Bait: one or two sellers at half the next price or less, with enough real sellers above them to tell.
  let bait = 0;
  if (s.length >= 5) for (const i of [0, 1]) if (s[i + 1].chaos! >= s[i].chaos! * 2) bait = i + 1;
  s = s.slice(bait);
  const now = s[0], mid = s[Math.floor(s.length / 2)];
  const t = Date.parse(now.indexed);
  return { now, wait: mid.chaos! >= now.chaos! * 1.05 ? mid : null, days: t ? Math.max(0, Math.floor((at - t) / 86_400_000)) : 0, bait };
}
