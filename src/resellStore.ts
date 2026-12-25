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
  /** Boxes on other wishlists ticked for this same copy (25 Dec 2026): it stays one item on Resell. */
  also?: { list: string; tick: string }[];
  /** The wishlist's trade search: to price it now and open the trade site when you sell. */
  buy?: Buy;
  league?: string;
  /** Your copy as the game writes it, to price it by its rolls (23 Dec 2026): from Lodestone's trade page when you bought it
   *  there, or from Ctrl+D on it in game. `itemAt`: when it was kept. */
  item?: string;
  itemAt?: number;
  itemBy?: "trade" | "ctrl";
  /** `sale`: the trade site's id for it, when Lodestone found the sale itself (23 Dec 2026). */
  sold?: Paid & { at: number; sale?: string };
  /** Sales you said weren't this one ("Put back"). */
  notSales?: string[];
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
  const mine = [...bs].reverse().filter((x) => !x.sold && now - x.at < 24 * 3600_000);
  // Or the Trades box put it on another row that only has a button for it (23 Dec 2026: his Solerai's Radiance, on "Belt until 45").
  const b = mine.find((x) => !x.tick && x.name.toLowerCase() === n) ?? mine.find((x) => x.via === "trade" && x.name.toLowerCase() !== n && uniqueIn(x.item)?.toLowerCase() === n);
  return b ? bs.map((x) => (x === b ? { ...x, ...tie, name } : x)) : null;
}
/** Is this purchase the one behind that box? */
export const isFor = (b: Bought, list: string, tick: string) => !b.sold && ((b.list === list && b.tick === tick) || !!b.also?.some((a) => a.list === list && a.tick === tick));
/** Ticking a unique you still have from an earlier build (25 Dec 2026, he asked: "it asks me what I paid for it, even
 *  though it's already in our resell tab"): that copy, still unsold on Resell, is this box's too. A copy already behind a
 *  box on this list isn't used twice (two Redbeaks need two). Uniques only: another rare with the same words is another item. */
export function claimOwned(bs: Bought[], name: string, kind: Kind, tie: { list: string; tick: string }): Bought[] | null {
  if (kind !== "unique") return null;
  const n = name.toLowerCase();
  const b = [...bs].reverse().find((x) => !x.sold && x.list !== tie.list && !x.also?.some((a) => a.list === tie.list)
    && (plainName(x.name, "unique").toLowerCase() === n || uniqueIn(x.item)?.toLowerCase() === n));
  return b ? bs.map((x) => (x === b ? { ...x, also: [...(x.also ?? []), { list: tie.list, tick: tie.tick }] } : x)) : null;
}
/** The unique's name in a copied item, null for anything else. */
export const uniqueIn = (text?: string): string | null => /^Rarity: Unique\r?\n(.+?)\r?$/m.exec(text ?? "")?.[1] ?? null;
/** The other way round (22 Dec 2026: his Greymake, ticked and priced at 10:48, then answered in the Trades box at 10:50,
 *  was there twice): a purchase you priced on the wishlist in the last half hour is the one the box asks about. */
export const samePurchase = (bs: Bought[], name: string, now = Date.now()): Bought | undefined => {
  const n = name.toLowerCase();
  return [...bs].reverse().find((b) => !!b.tick && !b.via && !b.sold && b.name.toLowerCase() === n && now - b.at < 30 * 60_000);
};
/** Unticking takes the box's purchase off Resell; one that came from the Trades box, or that another wishlist has too, stays there, only untied. */
export const untickBought = (bs: Bought[], list: string, tick: string): Bought[] => bs.flatMap((b) => {
  if (!b.sold && b.also?.some((a) => a.list === list && a.tick === tick)) {
    const also = b.also.filter((a) => a.list !== list || a.tick !== tick);
    return [{ ...b, also: also.length ? also : undefined }];
  }
  if (b.list !== list || b.tick !== tick || b.sold) return [b];
  return b.via === "trade" || b.also?.length || b.id.startsWith("trade-") ? [{ ...b, list: undefined, listName: undefined, tick: undefined }] : [];
});

/** Ctrl+D on something still to sell (23 Dec 2026): that copy is kept, so Resell prices it by its rolls. One bought on
 *  Lodestone's trade page keeps the copy it came with (a rare's name is its own, so there Ctrl+D's fuller copy wins). Null when it's nothing on the list. */
export function keepCopy(bs: Bought[], it: { name?: string | null; base_type: string; rarity?: string }, text: string, now = Date.now()): Bought[] | null {
  const names = [it.name ?? "", it.base_type, `${it.name ?? ""} ${it.base_type}`].map((x) => x.toLowerCase().trim()).filter(Boolean);
  // A unique or rare goes by its own name; only something without one by its base.
  const fits = bs.filter((b) => !b.sold && names.includes(b.name.toLowerCase().trim()) && (!it.name || b.name.toLowerCase().trim() !== it.base_type.toLowerCase()));
  const b = fits.find((x) => !x.item) ?? (fits.length === 1 && (fits[0].itemBy === "ctrl" || it.rarity === "Rare") ? fits[0] : undefined);
  if (!b || b.item === text || fits.some((x) => x.item === text)) return null;
  return bs.map((x) => (x === b ? { ...x, item: text, itemAt: now, itemBy: "ctrl" } : x));
}

/** Something you sold, from the trade site's own history. */
export type Sale = { id: string; name: string; base: string; type: string; n: number; cur: string; at: string };

/** Marks what sold (23 Dec 2026, he asked: "my Goldrim just sold for 15 exalts, and now I have to manually go to that tab
 *  and type in 15 exalts"). Same name, sold after you bought it; two of the same: the one you've had longest goes first.
 *  A sale you typed in yourself is that item's, so it never marks a second one. Null when nothing changed. */
export function matchSales(bs: Bought[], sales: Sale[]): { list: Bought[]; found: Bought[] } | null {
  const n = (s: string) => s.toLowerCase().replace(/[’]/g, "'").trim();
  const names = (s: Sale) => [s.name, s.type, `${s.name} ${s.base}`].map(n);
  const list = [...bs], found: Bought[] = [];
  let changed = false;
  const used = new Set(list.map((b) => b.sold?.sale).filter(Boolean));
  for (const s of [...sales].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const at = Date.parse(s.at);
    if (used.has(s.id) || !CURS.includes(s.cur as Cur) || !(s.n >= 0) || !Number.isFinite(at)) continue;
    const fits = (b: Bought) => b.at <= at && names(s).includes(n(b.name)) && !b.notSales?.includes(s.id);
    const best = (ok: (b: Bought) => boolean) => list.reduce((x, b, i) => (ok(b) && fits(b) && (x < 0 || b.at < list[x].at) ? i : x), -1);
    // One you marked sold yourself after this sale: it's that one, with your price kept.
    const typed = best((b) => !!b.sold && !b.sold.sale && b.sold.at >= at);
    const i = typed >= 0 ? typed : best((b) => !b.sold);
    if (i < 0) continue;
    used.add(s.id); changed = true;
    if (typed >= 0) list[i] = { ...list[i], sold: { ...list[i].sold!, sale: s.id } };
    else { list[i] = { ...list[i], sold: { n: s.n, cur: s.cur as Cur, at, sale: s.id } }; found.push(list[i]); }
  }
  return changed ? { list, found } : null;
}

/** "Put back". A sale Lodestone found isn't matched to it again. One you typed in yourself can be (23 Dec 2026, he wanted
 *  to put his Goldrim back to see Lodestone find it): typed ones carry the moment you saved, found ones the site's time,
 *  which is always a whole second. */
export function putBack(b: Bought): Bought {
  const found = b.sold?.sale && b.sold.at % 1000 === 0 ? b.sold.sale : null;
  return { ...b, sold: undefined, notSales: found ? [...(b.notSales ?? []), found] : b.notSales };
}

/** Words before the item itself: "Optional: The Wanderer (body armour)", "To try: Thunderstep (boots), from 28". */
const LEAD = /^(Optional|To try): /;
/** A row's name in two: the item, and the words after it. Those lead words go to the second part. */
export function splitName(name: string, kind?: Kind): [string, string] {
  const lead = LEAD.exec(name)?.[1], s = name.replace(LEAD, "");
  const i = s.indexOf(": ");
  let [a, b] = i > 0 ? [s.slice(0, i), s.slice(i + 2)] : [s, ""];
  // A unique's row is its name alone: "Agnar (two-handed sword), from 9" → "Agnar", "Two-handed sword, from 9" (25 Dec 2026, pick A).
  const m = kind === "unique" ? /^(.+?) \(([^)]+)\)(.*)$/.exec(a) : null;
  if (m) { a = m[1]; b = [m[2][0].toUpperCase() + m[2].slice(1) + m[3], b].filter(Boolean).join(" · "); }
  return [a, [lead, b].filter(Boolean).join(" · ")];
}

/** A wishlist row's item name: a unique's name alone ("Goldrim (helmet): +25-35%…" → "Goldrim"); other rows keep what
 *  they are ("Speed jewel (Emerald)"), and the explanation too when the name alone says little ("Amulet: +2 to Level…"). */
export function plainName(name: string, kind: Kind): string {
  const s = name.replace(/\*\*/g, "").trim().replace(LEAD, "");
  if (kind === "unique") return s.split(/\s\(|:\s/)[0].trim();
  const head = s.split(/:\s/)[0].trim();
  return head.includes(" ") ? head : s;
}
