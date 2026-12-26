// "Sell now" and "Can wait" in the Ctrl+D price box (23 Dec 2026): what to list your item for, from the
// cheapest listings a search already found (no extra search). Asking prices only: the site doesn't show sales.

type Ask = { chaos: number | null; account: string; seller?: string; indexed: string; /** Instant buyout: anyone can have it at that price. */ instant?: boolean };
export type SellPrices<L extends Ask> = {
  /** The cheapest believable seller: match them, or go just under, to be the first one buyers see. */
  now: L;
  /** The middle of the sellers, when that's worth waiting for (5% more or better). */
  wait: L | null;
  /** Days the `now` listing has been up: 3 or more means buyers are passing it by. */
  days: number;
  /** Very cheap listings left out as likely bait. */
  bait: number;
  /** Cheaper ones left out because they were only just listed. */
  fresh: number;
};

/** Listed this recently, no one has had time to buy it: its price isn't proven (23 Dec, his Greentusk: seven at 1 chaos,
 *  all minutes old, hundreds standing at 20 ex; he matched the 1 chaos and was mobbed). */
const FRESH = 15 * 60_000;
/** An instant buyout nobody took in a day isn't bait: that's what it's worth (23 Dec, his Maelstrom Eye: two at 1 chaos for
 *  2 and 9 days, left out as bait, and it was listed for 23). */
const PASSED_BY = 24 * 3600_000;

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
  // Just listed and cheap: left out when three other sellers have stood a while.
  const stood = s.filter((l) => { const t = Date.parse(l.indexed); return !t || at - t >= FRESH; });
  let fresh = 0;
  if (stood.length >= 3) { fresh = s.filter((l) => l.chaos! < stood[0].chaos!).length; s = stood; }
  // Bait: one or two sellers at half the next price or less, with enough real sellers above them to tell.
  let bait = 0;
  const passedBy = (l: L) => !!l.instant && at - Date.parse(l.indexed) >= PASSED_BY;
  if (s.length >= 5) for (const i of [0, 1]) if (s[i + 1].chaos! >= s[i].chaos! * 2 && !passedBy(s[i])) bait = i + 1;
  s = s.slice(bait);
  const now = s[0], mid = s[Math.floor(s.length / 2)];
  const t = Date.parse(now.indexed);
  return { now, wait: mid.chaos! >= now.chaos! * 1.05 ? mid : null, days: t ? Math.max(0, Math.floor((at - t) / 86_400_000)) : 0, bait, fresh };
}

/** What the shop tools ask (23 Dec 2026, he asked by voice: "typical price minus a little bit is fine"; what doesn't sell is
 *  lowered later with Reprice): a tenth under the middle of the sellers, never under Sell now, and never more than twice it:
 *  on odd rares half the sellers just say "1 divine" (23 Dec: three jewels in a row at 23 chaos, a tenth under a divine).
 *  In chaos.
 *  `typical`: the Typical the price box shows, when it is lower than that middle. */
export function askChaos(p: { now: { chaos: number | null }; wait: { chaos: number | null } | null }, typical?: number | null): number {
  const now = p.now.chaos!, mid = Math.min(p.wait?.chaos ?? now, typical ?? Infinity);
  return Math.max(now, Math.min(mid * 0.9, now * 2));
}

/** What a set of mods goes for: its cheapest seller, who a buyer finds first. The middle is no use here: on his ruby (23 Dec,
 *  live) ten sellers asked 1 to 30 divine for the same three mods. Skipped: one only just listed when others have stood, and a
 *  lone one at a quarter of the next. Null with fewer than three sellers. */
function cheapestOf<L extends Ask>(list: L[], at: number): L | null {
  const best = new Map<string, L>();
  for (const l of list) { const who = l.seller || l.account, had = best.get(who); if (l.chaos && l.chaos > 0 && (!had || l.chaos < had.chaos!)) best.set(who, l); }
  let s = [...best.values()].sort((a, b) => a.chaos! - b.chaos!);
  if (s.length < 3) return null;
  const stood = s.filter((l) => !(at - Date.parse(l.indexed) < FRESH));
  if (stood.length >= 3) s = stood;
  return s[1].chaos! >= s[0].chaos! * 4 && !(s[0].instant && at - Date.parse(s[0].indexed) >= PASSED_BY) ? s[1] : s[0];
}

/** A rare jewel's price by its sets of mods (23 Dec 2026, he asked): `has[i][k]`, listing i has your mod k. Buyers want a set
 *  of mods, and a dead one beside it only makes it look rare. So each "all but one" is priced on its own, and the dearest set
 *  that enough people sell is what it's worth. All the mods together count only when plenty sell that too.
 *  `without`: the mod left out, null when all count. Null: too few to tell. */
export function bestSet<L extends Ask>(listings: L[], has: boolean[][], at = Date.now()): { list: L[]; without: number | null; now: L; /** Enough sellers of that set to go by. */ sure: boolean } | null {
  const s = setsOf(listings, has, at).find((x) => x.best);
  return s?.now ? { ...s, now: s.now, sure: s.many >= (s.without === null ? 10 : 5) } : null;
}
/** Every set with its price in chaos and how many sell it, all the mods together first. Sets nobody (or only one or two) sells
 *  have no price. */
export function setsOf<L extends Ask>(listings: L[], has: boolean[][], at = Date.now()): { list: L[]; without: number | null; many: number; now: L | null; ask: number | null; best: boolean }[] {
  const n = has[0]?.length ?? 0;
  const sellers = (l: L[]) => new Set(l.map((x) => x.seller || x.account)).size;
  const all = [null, ...Array.from({ length: n }, (_, k) => k)].map((without) => {
    const list = listings.filter((_, i) => has[i].every((h, k) => h || k === without)), now = cheapestOf(list, at);
    return { without, list, many: sellers(list), now, ask: now?.chaos ?? null };
  });
  const sets = all.filter((s) => s.ask != null);
  const sure = sets.filter((s) => s.many >= (s.without === null ? 10 : 5)).sort((a, b) => b.ask! - a.ask!)[0];
  // Few of any: the cheapest set, so a handful of hopeful sellers don't set the price.
  const pick = sure ?? sets.filter((s) => s.without !== null).sort((a, b) => a.ask! - b.ask!)[0];
  return all.map((s) => ({ ...s, best: s === pick }));
}

/** Mods buyers of any build look for on a jewel, whatever weapon they use. */
const WANTED = [/^\d[\d.]*% increased (Attack|Cast|Skill) Speed$/i, /^\d[\d.]*% increased (Attack |Spell |Elemental |Physical |Chaos |Fire |Cold |Lightning |Projectile |Melee )?Damage$/i, /Critical (Hit Chance|Damage Bonus|Strike Chance|Strike Multiplier)$/i,
  /^\d[\d.]*% increased (Critical .* for (Attacks|Spells))$/i, /increased maximum (Life|Energy Shield|Mana)$/i, /^Minions deal /i, /increased Area of Effect$/i, /Penetrates? .*Resistances?$/i];

/** A rare jewel with only the two mods buyers want left in its text, for a search on just those (26 Dec 2026, his Vivid
 *  Delirium: spear damage, attack damage, poison duration, attack speed. Nobody sells three of those four, so it came out at
 *  5 exalted or nothing; attack damage with attack speed alone sells from 3 chaos). Null unless exactly two stand out: with
 *  three good ones, a pair would sell it short. Needs the long copy, with a line in brackets above each mod. */
export function pairText(raw: string): { text: string; mods: string[] } | null {
  if (!/^Item Class: Jewels\s*$/m.test(raw) || !/^Rarity: Rare\s*$/m.test(raw)) return null;
  const lines = raw.split(/\r?\n/), blocks: { at: number; end: number; mod: string }[] = [];
  lines.forEach((l, i) => {
    if (!/^\{ .*(Prefix|Suffix) Modifier/.test(l)) return;
    let end = i + 1;
    while (end < lines.length && lines[end].trim() && !/^(\{|-{4,}|Place into)/.test(lines[end])) end++;
    blocks.push({ at: i, end, mod: lines.slice(i + 1, end).join(" ").replace(/\([\d.]+[-\u2013][\d.]+\)/g, "").replace(/ \([a-z ]+\)$/i, "").trim() });
  });
  const good = blocks.filter((b) => WANTED.some((w) => w.test(b.mod)));
  if (blocks.length < 3 || good.length !== 2) return null;
  const drop = blocks.filter((b) => !good.includes(b));
  return { text: lines.filter((_, i) => !drop.some((b) => i >= b.at && i < b.end)).join("\n"), mods: good.map((b) => b.mod) };
}
