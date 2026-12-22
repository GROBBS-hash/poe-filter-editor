import type { Buy, Kind } from "./wishlistGuides";
import type { LivePrice } from "./wishPrices";

/** Gear bought to resell (17 Dec 2026, he asked: "As I buy items, I want their cost to be recorded, what I paid for them
 *  when I went to someone's shop, so that we can resell them afterwards"). Ticking a wishlist item asks what you paid;
 *  the Resell page lists what's still to sell with what it sells for now. Kept on this PC, one list per game.
 *  The game's log can't do it for us: buying from a shop (Travel to hideout) only logs the hideout you went to. */

export type Cur = "chaos" | "exalted" | "divine";
export const CURS: Cur[] = ["chaos", "exalted", "divine"];
export type Paid = { n: number; cur: Cur };

export type Bought = {
  id: string;
  /** The item's name, as the wishlist row's first words ("Seven-League Step"). */
  name: string;
  /** Its picture: the guide's art, else a name ItemIcon knows. */
  art?: string;
  icon?: string;
  kind: Kind;
  paid: Paid;
  /** When you recorded it (ms). */
  at: number;
  /** The wishlist it came from, and the box you ticked ("itemId" or "itemId#2"), so unticking can take it away. */
  list?: string;
  listName?: string;
  tick?: string;
  /** The wishlist's trade search: to price it now and open the trade site when you sell. */
  buy?: Buy;
  league?: string;
  sold?: Paid & { at: number };
  /** Said in the Trades box ("Bought it?"): never taken for the same purchase again. */
  via?: "trade";
};

export const resellKey = (poe2: boolean) => `resell${poe2 ? ".poe2" : ""}`;

/** Chaos per one divine / exalted, from the newest live price (every price check brings the rates along). */
export type Rates = { divine?: number; exalted?: number };
export function ratesOf(prices: Record<string, LivePrice>): Rates {
  let best: LivePrice | undefined;
  for (const p of Object.values(prices)) if (p.divine && (!best || p.at > best.at)) best = p;
  return best ? { divine: best.divine, exalted: best.exalted } : {};
}
/** An amount in chaos (null when the rate isn't known yet). */
export function chaosOf(p: Paid, r: Rates): number | null {
  if (p.cur === "chaos") return p.n;
  const per = p.cur === "divine" ? r.divine : r.exalted;
  return per ? p.n * per : null;
}
/** The currency a chaos amount reads best in: divines from one divine up, chaos from one chaos, else exalted (PoE 2). */
export function bestCur(chaos: number, r: Rates, poe2: boolean): Paid {
  if (r.divine && chaos >= r.divine) return { n: chaos / r.divine, cur: "divine" };
  if (!poe2 || chaos >= 1 || !r.exalted) return { n: chaos, cur: "chaos" };
  return { n: chaos / r.exalted, cur: "exalted" };
}
/** A whole-ish number for a price box: 28, 4.5, 0.25. */
export const tidy = (n: number) => (n >= 10 ? Math.round(n) : n >= 1 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100);

/** The trade site's price note for a shop tab: "~price 28 chaos" ("exalted" and "divine" as the game spells them). */
export const priceNote = (p: Paid) => `~price ${tidy(p.n)} ${p.cur}`;

/** Ticking a wishlist box for something you already priced in the Trades box ("Bought it?") doesn't ask again (22 Dec
 *  2026, he asked why it did): that purchase, bought in the last day and tied to no list yet, becomes this box's.
 *  Null when there is none. */
export function claimBought(bs: Bought[], name: string, tie: { list: string; listName: string; tick: string }, now = Date.now()): Bought[] | null {
  const n = name.toLowerCase();
  const b = [...bs].reverse().find((x) => !x.tick && !x.sold && x.name.toLowerCase() === n && now - x.at < 24 * 3600_000);
  return b ? bs.map((x) => (x === b ? { ...x, ...tie } : x)) : null;
}
/** The other way round (22 Dec 2026: his Greymake, ticked and priced at 10:48, then answered in the Trades box at 10:50,
 *  was there twice): a purchase you priced on the wishlist in the last half hour is the one the box asks about. */
export const samePurchase = (bs: Bought[], name: string, now = Date.now()): Bought | undefined => {
  const n = name.toLowerCase();
  return [...bs].reverse().find((b) => !!b.tick && !b.via && !b.sold && b.name.toLowerCase() === n && now - b.at < 30 * 60_000);
};
/** Unticking takes the box's purchase off Resell; one that came from the Trades box stays there, only untied. */
export const untickBought = (bs: Bought[], list: string, tick: string): Bought[] => bs.flatMap((b) => {
  if (b.list !== list || b.tick !== tick || b.sold) return [b];
  return b.via === "trade" || b.id.startsWith("trade-") ? [{ ...b, list: undefined, listName: undefined, tick: undefined }] : [];
});

/** A wishlist row's item name: a unique's name alone ("Goldrim (helmet): +25-35%…" → "Goldrim"); other rows keep what
 *  they are ("Speed jewel (Emerald)"), and the explanation too when the name alone says little ("Amulet: +2 to Level…"). */
export function plainName(name: string, kind: Kind): string {
  const s = name.replace(/\*\*/g, "").trim();
  if (kind === "unique") return s.split(/\s\(|:\s/)[0].trim();
  const head = s.split(/:\s/)[0].trim();
  return head.includes(" ") ? head : s;
}
