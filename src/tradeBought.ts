// Trade helper step 6 (20 Dec 2026): "Bought it?" said yes in the Trades box over the game. The wishlist item the
// listing met gets ticked, and what you paid goes on Resell, the same as ticking it yourself and filling in
// "What did you pay?" (Wishlist page, side list). Runs in the main window (always there, even in the tray), writes
// the saved lists directly and tells any page showing them to read them again.
import { allItems, buysOf, guideOf, keys, levelPhases, START_POE1, START_POE2, type SavedList } from "./Wishlist";
import { plainName, resellKey, samePurchase, type Bought, type Cur, type Paid } from "./resellStore";
import { tickLevelRow } from "./forLevel";
import { reloadPersisted } from "./usePersist";
import type { Buy, Kind } from "./wishlistGuides";

export type BoughtEvent = {
  poe2: boolean; name: string; base: string; art: string; paid: Paid; price: string; kind?: Kind; buy?: Buy | null;
  /** The copy you bought, as the game writes it (from the trade page's listing). */
  item?: string;
  /** The wishlist item it met: {name, id, list}. */
  wish: { name: string; id?: string; list?: string } | null;
};

function read<T>(key: string): T | null {
  try { const s = localStorage.getItem(key); return s == null ? null : (JSON.parse(s) as T); } catch { return null; }
}

const CURS: Cur[] = ["chaos", "exalted", "divine"];

/** Ticks the wishlist item (if it met one) and adds the purchase to Resell. Says what it did, for a note. */
export function recordBought(d: BoughtEvent): { ticked: string | null } {
  if (!d || typeof d.name !== "string" || !d.paid || !CURS.includes(d.paid.cur) || !(d.paid.n >= 0)) return { ticked: null };
  const sfx = d.poe2 ? ".poe2" : "";
  const now = Date.now();
  let lists = read<SavedList[]>(`wishlists${sfx}`) ?? (d.poe2 ? START_POE2 : START_POE1);
  const resell = read<Bought[]>(resellKey(d.poe2)) ?? [];
  let entry: Bought | null = null;
  const copy: Partial<Bought> = d.item ? { item: d.item, itemAt: now, itemBy: "trade" } : {};
  let ticked: string | null = null;
  // The Trades box looks at the wishlist when you contact the seller. A list added or switched to since then (22 Dec
  // 2026: his Surefooted Sigil) is looked at here: a unique still to get, by name, the list showing first, then others of its league.
  const w = d.wish ?? { name: d.name };
  const active = read<string>(`wishlist.active${sfx}`);
  const lg = (l?: SavedList) => l && (l.league ?? guideOf(l)?.league);
  const league = lg(lists.find((l) => l.id === active));
  const wants = (l: SavedList) => (l.id === active || (!!league && lg(l) === league)) && allItems(levelPhases(l, null)).some((x) => plainName(x.name, x.kind) === w.name && keys(x).some((k) => !l.ticks[k]));
  const byName = d.wish ? undefined : [...lists].sort((a, b) => +(b.id === active) - +(a.id === active)).find(wants);
  const list = d.wish ? lists.find((l) => l.id === d.wish!.list) ?? lists.find((l) => allItems(levelPhases(l, null)).some((x) => plainName(x.name, x.kind) === w.name)) : byName;
  // Already ticked and priced by you a moment ago: that purchase, with what you say here.
  const same = samePurchase(resell, d.name, now);
  if (same) {
    try { localStorage.setItem(resellKey(d.poe2), JSON.stringify(resell.map((b) => (b === same ? { ...b, paid: d.paid, via: "trade", ...copy } : b)))); } catch { /* not kept */ }
    reloadPersisted(resellKey(d.poe2));
    return { ticked: same.listName ?? null };
  }
  if (list) {
    const items = allItems(levelPhases(list, null));
    // The bought item's own row first, then the row whose search it met.
    const own = items.find((x) => plainName(x.name, x.kind) === d.name && keys(x).some((key) => !list.ticks[key]));
    const it = own ?? items.find((x) => x.id === w.id) ?? items.find((x) => plainName(x.name, x.kind) === w.name);
    const k = it && keys(it).find((key) => !list.ticks[key]);
    if (it && k) {
      lists = lists.map((l) => (l.id === list.id ? { ...l, ticks: tickLevelRow(l.ticks, k) } : l));
      entry = { id: `${k}-${now.toString(36)}`, name: d.kind === "unique" ? d.name : plainName(it.name, it.kind), art: it.art ?? (d.art || undefined), icon: it.icon || undefined,
        kind: it.kind, paid: d.paid, at: now, list: list.id, listName: list.name, tick: k, buy: buysOf(it)[0], league: list.league ?? guideOf(list)?.league };
      ticked = list.name;
    }
  }
  entry ??= { id: `trade-${now.toString(36)}`, name: d.name, art: d.art || undefined, icon: d.base || undefined, kind: d.kind ?? "rare",
    paid: d.paid, at: now, buy: d.buy ?? undefined };
  entry = { ...entry, ...copy, via: "trade" };
  try {
    localStorage.setItem(`wishlists${sfx}`, JSON.stringify(lists));
    localStorage.setItem(resellKey(d.poe2), JSON.stringify([...resell, entry]));
  } catch { return { ticked: null }; }
  reloadPersisted(`wishlists${sfx}`);
  reloadPersisted(resellKey(d.poe2));
  return { ticked };
}
