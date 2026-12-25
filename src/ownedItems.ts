import { useEffect, useState } from "react";
import { plainName, resellKey, uniqueIn, type Bought } from "./resellStore";
import { allItems, keys, levelPhases, START_POE1, START_POE2, type SavedList } from "./Wishlist";

/** The uniques you have (25 Dec 2026, he asked: "If we've bought something and it's in our resell tab or we've ticked it in
 *  our wish list, it should say 'have it' on our build page"): unsold on Resell, or ticked on any wishlist. By name, small
 *  letters. Rares aren't here: another one with the same base is another item. `but`: a list to leave out. */
export function ownedNames(lists: SavedList[], bought: Bought[], but?: string): Set<string> {
  const own = new Set<string>();
  const sold = new Set<string>(), left = new Set<string>();
  for (const b of bought) {
    if (b.kind !== "unique") continue;
    const n = (uniqueIn(b.item) ?? plainName(b.name, "unique")).toLowerCase();
    (b.sold ? sold : left).add(n);
  }
  for (const l of lists) {
    if (l.id === but) continue;
    for (const it of allItems(levelPhases(l, null))) {
      if (it.kind !== "unique" || it.md || !keys(it).some((k) => l.ticks[k])) continue;
      const n = plainName(it.name, "unique").toLowerCase();
      // Ticked, then sold on Resell: gone.
      if (!sold.has(n)) own.add(n);
    }
  }
  left.forEach((n) => own.add(n));
  return own;
}

const read = <T,>(key: string, start: T): T => { try { const s = localStorage.getItem(key); return s == null ? start : (JSON.parse(s) as T); } catch { return start; } };

/** ownedNames, kept up to date: also when another page or window ticks something. */
export function useOwned(poe2: boolean, but?: string): Set<string> {
  const listKey = `wishlists${poe2 ? ".poe2" : ""}`;
  const look = () => ownedNames(read<SavedList[]>(listKey, poe2 ? START_POE2 : START_POE1), read<Bought[]>(resellKey(poe2), []), but);
  const [own, setOwn] = useState(look);
  useEffect(() => {
    let t = 0;
    const again = () => { window.clearTimeout(t); t = window.setTimeout(() => setOwn((was) => { const now = look(); return now.size === was.size && [...now].every((x) => was.has(x)) ? was : now; }), 50); };
    const mine = (e: Event) => { const k = e instanceof StorageEvent ? e.key : (e as CustomEvent<string>).detail; if (k === listKey || k === resellKey(poe2)) again(); };
    again();
    const on = ["storage", "persist-reload", "persist-saved"];
    on.forEach((n) => window.addEventListener(n, mine));
    return () => { window.clearTimeout(t); on.forEach((n) => window.removeEventListener(n, mine)); };
  }, [poe2, but]); // eslint-disable-line react-hooks/exhaustive-deps
  return own;
}
