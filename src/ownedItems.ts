import { useEffect, useState } from "react";
import { autoBoxes, copiesOf, ownBuy } from "./haveBoxes";
import type { WishItem } from "./wishlistGuides";
import { plainName, resellKey, uniqueIn, type Bought } from "./resellStore";
import { allItems, keys, levelPhases, START_POE1, START_POE2, type SavedList } from "./Wishlist";

/** The uniques you have, and how many (25 Dec 2026, he asked: "If we've bought something and it's in our resell tab or
 *  we've ticked it in our wish list, it should say 'have it' on our build page"): unsold on Resell, or ticked on any wishlist.
 *  By name, small letters. Rares aren't here: another one with the same base is another item. `but`: a list whose own ticks
 *  and purchases are left out. */
export function ownedCopies(lists: SavedList[], bought: Bought[], but?: string): Map<string, number> {
  const sold = new Map<string, number>(), left = new Map<string, number>(), ticked = new Map<string, number>();
  const add = (m: Map<string, number>, n: string) => m.set(n, (m.get(n) ?? 0) + 1);
  for (const b of bought) {
    if (b.kind !== "unique") continue;
    const n = (uniqueIn(b.item) ?? plainName(b.name, "unique")).toLowerCase();
    if (b.sold) add(sold, n); else if (!but || b.list !== but) add(left, n);
  }
  for (const l of lists) {
    if (l.id === but) continue;
    const here = new Map<string, number>();
    for (const it of allItems(levelPhases(l, null))) {
      if (it.kind !== "unique" || it.md) continue;
      const n = plainName(it.name, "unique").toLowerCase(), c = keys(it).filter((k) => l.ticks[k]).length;
      // The same unique in two stages of a list is one you keep on.
      if (c) here.set(n, Math.max(here.get(n) ?? 0, c));
    }
    here.forEach((c, n) => ticked.set(n, Math.max(ticked.get(n) ?? 0, c)));
  }
  const own = new Map<string, number>();
  for (const n of new Set([...left.keys(), ...ticked.keys()])) {
    const c = copiesOf(left.get(n) ?? 0, ticked.get(n) ?? 0, sold.get(n) ?? 0);
    if (c) own.set(n, c);
  }
  return own;
}
/** A list's boxes for that item that are ticked because you have it already. */
export function haveBoxes(l: Pick<SavedList, "id" | "ticks" | "not">, it: WishItem, copies: Map<string, number>, bought: Bought[]): boolean[] {
  const c = it.kind === "unique" && !it.md ? copies.get(plainName(it.name, "unique").toLowerCase()) ?? 0 : 0;
  return autoBoxes(keys(it), l.ticks, l.not, (k) => ownBuy(bought, l.id, k), c);
}

const read = <T,>(key: string, start: T): T => { try { const s = localStorage.getItem(key); return s == null ? start : (JSON.parse(s) as T); } catch { return start; } };

/** ownedCopies, kept up to date: also when another page or window ticks something. */
export function useOwned(poe2: boolean, but?: string): Map<string, number> {
  const listKey = `wishlists${poe2 ? ".poe2" : ""}`;
  const look = () => ownedCopies(read<SavedList[]>(listKey, poe2 ? START_POE2 : START_POE1), read<Bought[]>(resellKey(poe2), []), but);
  const [own, setOwn] = useState(look);
  useEffect(() => {
    let t = 0;
    const again = () => { window.clearTimeout(t); t = window.setTimeout(() => setOwn((was) => { const now = look(); return now.size === was.size && [...now].every(([x, c]) => was.get(x) === c) ? was : now; }), 50); };
    const mine = (e: Event) => { const k = e instanceof StorageEvent ? e.key : (e as CustomEvent<string>).detail; if (k === listKey || k === resellKey(poe2)) again(); };
    again();
    const on = ["storage", "persist-reload", "persist-saved"];
    on.forEach((n) => window.addEventListener(n, mine));
    return () => { window.clearTimeout(t); on.forEach((n) => window.removeEventListener(n, mine)); };
  }, [poe2, but]); // eslint-disable-line react-hooks/exhaustive-deps
  return own;
}
