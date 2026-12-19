// Trade helper step 6 (20 Dec 2026): "Bought it?" said yes in the Trades box over the game. The wishlist item the
// listing met gets ticked, and what you paid goes on Resell, the same as ticking it yourself and filling in
// "What did you pay?" (Wishlist page, side list). Runs in the main window (always there, even in the tray), writes
// the saved lists directly and tells any page showing them to read them again.
import { allItems, buysOf, guideOf, keys, levelPhases, START_POE1, START_POE2, type SavedList } from "./Wishlist";
import { plainName, resellKey, type Bought, type Cur, type Paid } from "./resellStore";
import { tickLevelRow } from "./forLevel";
import { reloadPersisted } from "./usePersist";
import type { Buy, Kind } from "./wishlistGuides";

export type BoughtEvent = {
  poe2: boolean; name: string; base: string; art: string; paid: Paid; price: string; kind?: Kind; buy?: Buy | null;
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
  let ticked: string | null = null;
  const w = d.wish;
  const list = w ? lists.find((l) => l.id === w.list) ?? lists.find((l) => allItems(levelPhases(l, null)).some((x) => plainName(x.name, x.kind) === w.name)) : undefined;
  if (w && list) {
    const items = allItems(levelPhases(list, null));
    const it = items.find((x) => x.id === w.id) ?? items.find((x) => plainName(x.name, x.kind) === w.name);
    const k = it && keys(it).find((key) => !list.ticks[key]);
    if (it && k) {
      lists = lists.map((l) => (l.id === list.id ? { ...l, ticks: tickLevelRow(l.ticks, k) } : l));
      entry = { id: `${k}-${now.toString(36)}`, name: plainName(it.name, it.kind), art: it.art ?? (d.art || undefined), icon: it.icon || undefined,
        kind: it.kind, paid: d.paid, at: now, list: list.id, listName: list.name, tick: k, buy: buysOf(it)[0], league: list.league ?? guideOf(list)?.league };
      ticked = list.name;
    }
  }
  entry ??= { id: `trade-${now.toString(36)}`, name: d.name, art: d.art || undefined, icon: d.base || undefined, kind: d.kind ?? "rare",
    paid: d.paid, at: now, buy: d.buy ?? undefined };
  try {
    localStorage.setItem(`wishlists${sfx}`, JSON.stringify(lists));
    localStorage.setItem(resellKey(d.poe2), JSON.stringify([...resell, entry]));
  } catch { return { ticked: null }; }
  reloadPersisted(`wishlists${sfx}`);
  reloadPersisted(resellKey(d.poe2));
  return { ticked };
}
