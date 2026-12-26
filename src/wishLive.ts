import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { tradeQuery, type Buy, type WishItem } from "./wishlistGuides";
import type { Cur, Paid } from "./resellStore";
import { allItems, keys, levelPhases, type SavedList } from "./Wishlist";

/** Live searches for wishlist items (23 Dec 2026: "live search for a mage blood or a headhunter or whatever you want"):
 *  the most you'd pay, and a box over the game when one is listed for that or less. wish_live.rs keeps and runs them. */
export type WishLive = { key: string; name: string; n: number; cur: Cur; query: unknown;
  /** Checked: the moment it's listed, every 90 seconds, or in turns with the others past the first three. */
  how: "instant" | "often" | "turns" };
export const HOW: Record<WishLive["how"], string> = {
  instant: "Watched all the time: you hear about it the moment it's listed.",
  often: "Checked every 90 seconds.",
  turns: "The first three live searches are watched all the time. This one takes turns with the others, one every 90 seconds.",
};

/** A row that follows your level keeps its live search from level to level ("lvl-bow@38" is "lvl-bow"). */
export const liveKey = (list: string, it: Pick<WishItem, "id">) => `${list}|${it.id.split("@")[0]}`;
/** What a live search can look for: a real search (not the bulk exchange, which has no listings to watch). */
export const liveBuys = (buys: Buy[]) => buys.filter((b) => b.q && !b.ex);

const KEY = "wish-live";
const tell = (l: WishLive[]) => { window.dispatchEvent(new CustomEvent(KEY, { detail: l })); return l; };

/** The wishlist's live searches of the game you're in, and what to do with them. */
export function useWishLive(p2: boolean) {
  const [lives, setLives] = useState<WishLive[]>([]);
  const load = useCallback(() => { invoke<WishLive[]>("wish_live_get").then((l) => setLives(l ?? [])).catch(() => {}); }, []);
  useEffect(() => {
    load();
    const h = (e: Event) => setLives((e as CustomEvent<WishLive[]>).detail);
    window.addEventListener(KEY, h);
    const un = [listen("game-changed", load), listen("wish-live-changed", load)];
    return () => { window.removeEventListener(KEY, h); un.forEach((u) => u.then((f) => f()).catch(() => {})); };
  }, [load, p2]);
  // Whether each is watched all the time changes as its line to the trade site opens or drops.
  const some = lives.length > 0;
  useEffect(() => {
    if (!some) return;
    const t = window.setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [some, load]);
  const set = (key: string, name: string, b: Buy, p: Paid) =>
    invoke<WishLive[]>("wish_live_set", { poe2: p2, key, name, query: tradeQuery(b, p2), n: p.n, cur: p.cur }).then(tell);
  const off = (ks: string[]) => invoke<WishLive[]>("wish_live_off", { poe2: p2, keys: ks }).then(tell).catch(() => {});
  return { lives, set, off };
}

/** A live search asked for in a Claude chat, not a wishlist row's. */
export const ASKED = "ask|";

/** The live searches nobody needs any more: every box of the item is ticked, or the item or its list is gone. */
export function doneWith(lives: Pick<WishLive, "key">[], lists: SavedList[]): string[] {
  const want = new Set<string>();
  for (const l of lists) {
    for (const it of allItems(levelPhases(l, null))) {
      // Rows that follow your level tick per level band: only what's known here (not the level) counts them as wanted.
      if (it.id.includes("@") || !keys(it).every((k) => l.ticks[k])) want.add(liveKey(l.id, it));
    }
  }
  // Asked for in a Claude chat (ask_app.rs): on no list, so only you stop them.
  return lives.map((x) => x.key).filter((k) => !want.has(k) && !k.startsWith(ASKED));
}

/** Run when a wishlist changes, from the side list or from "Bought it?" over the game. */
export async function pruneLive(p2: boolean) {
  try {
    const lives = await invoke<WishLive[]>("wish_live_get");
    if (!lives?.length) return;
    const lists = JSON.parse(localStorage.getItem(`wishlists${p2 ? ".poe2" : ""}`) ?? "null") as SavedList[] | null;
    if (!lists) return;
    const gone = doneWith(lives, lists);
    // The other game's? wish_live_off leaves them alone.
    if (gone.length) tell(await invoke<WishLive[]>("wish_live_off", { poe2: p2, keys: gone }));
  } catch { /* next time */ }
}

