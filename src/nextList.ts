// "What do I do now?" (22 Dec 2026, he picked looks C and D of mockups/whats-next.html): what My build's marked-up gear
// and the window over the game (Alt+N) both show. The gear steps come from Rust (core/src/next_steps.rs); the next
// wishlist piece is added here, because the lists live in this PC's page storage.
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { allItems, buysOf, gemLevel, guideOf, keys, levelPhases, START_POE1, START_POE2, worth, type FindResult, type SavedList } from "./Wishlist";
import { money, priceKeyOf, pricesKey, type LivePrice } from "./wishPrices";
import { plainName, resellKey, type Bought } from "./resellStore";
import { haveBoxes, ownedCopies } from "./ownedItems";
import { reloadPersisted } from "./usePersist";
import { tickLevelRow, type LogChar } from "./forLevel";
import { tradeUrl, type Buy, type WishItem } from "./wishlistGuides";
import type { WealthView } from "./Wealth";

export type Piece = { slot: string; name: string; base: string; rarity: string; icon: string };
export type Step = { id: string; slots: string[]; title: string; text: string; tone: "fix" | "up"; button: string; art: string;
  search: Record<string, unknown> | null; ex: string | null;
  /** Its own picture's address (wishlist pieces). */ img?: string;
  /** The wishlist box this one is. */ wish?: { list: string; key: string } };
export type NextView = { poe2: boolean; character: string; by_hand: boolean; at: number | null; login: boolean; pieces: Piece[];
  sheet: [number, number, number, number] | null; steps: Step[]; copying: boolean; copied: string[]; note: string };
export type Next = { v: NextView; who: string; steps: Step[]; skipped: string[]; league: string };

function read<T>(key: string, start: T): T {
  try { const s = localStorage.getItem(key); return s == null ? start : (JSON.parse(s) as T); } catch { return start; }
}
const skipKey = (p2: boolean) => `next.done${p2 ? ".poe2" : ""}`;
const listsKey = (p2: boolean) => `wishlists${p2 ? ".poe2" : ""}`;

/** The first thing on the wishlist you have open that you can buy and don't have yet. */
async function nextWish(p2: boolean, chars: LogChar[], wealth: WealthView | null, league: string): Promise<Step | null> {
  const lists = read<SavedList[]>(listsKey(p2), p2 ? START_POE2 : START_POE1);
  const active = read<string>(`wishlist.active${p2 ? ".poe2" : ""}`, "");
  const list = lists.find((l) => l.id === active) ?? lists[0];
  if (!list) return null;
  const old = list.league ?? guideOf(list)?.league;
  if (old && wealth?.league && old !== wealth.league) return null;
  const prices = read<Record<string, LivePrice>>(pricesKey(p2), {});
  const have = worth(wealth);
  const inStash = async (it: WishItem) => {
    if (!it.find) return 0;
    try { const r = await invoke<FindResult>("wealth_find", { query: it.find }); return (it.level ? r.hits.filter((h) => gemLevel(h) >= it.level!) : r.hits).length; } catch { return 0; }
  };
  const bought = read<Bought[]>(resellKey(p2), []), owned = ownedCopies(lists, bought, list.id);
  for (const it of allItems(levelPhases(list, chars))) {
    const buy = it.md ? undefined : buysOf(it)[0];
    const auto = haveBoxes(list, it, owned, bought);
    const open = keys(it).filter((k, i) => !list.ticks[k] && !auto[i]);
    if (!buy || !open.length || (await inStash(it)) >= keys(it).length) continue;
    const lp = prices[priceKeyOf(buy, league, p2) ?? ""];
    const live = lp?.typical != null ? money(lp.typical, lp, p2).main : null;
    const div = lp?.typical != null && lp.divine ? lp.typical / lp.divine : it.div;
    const name = plainName(it.name, it.kind);
    // Uncut gems, orbs, runes: bought on the Currency Exchange in game, so nothing to open.
    const inGame = p2 && !!buy.ex;
    return { id: `wish-${list.id}-${open[0]}`, slots: [], tone: "up", title: `Buy ${name}${live || it.cost ? `, ${live ? `~${live}` : it.cost}` : ""}`,
      text: `Next on ${list.name}${have && div > 0 ? (have.now >= div ? ". Your stash covers it." : ". Your stash doesn't cover it yet.") : "."}${inGame ? " Buy it on the Currency Exchange in game." : ""}`,
      button: inGame ? "" : "Buy", art: it.icon, img: it.art, search: buy.q ?? null, ex: buy.ex ?? null, wish: { list: list.id, key: open[0] } };
  }
  return null;
}

/** Everything both places show, kept up to date. Null while loading. */
export function useNext(): [Next | null, () => void] {
  const [n, setN] = useState<Next | null>(null);
  const load = useCallback(async () => {
    const [chars, wealth] = await Promise.all([
      invoke<LogChar[]>("log_characters").then((c) => c ?? []).catch(() => [] as LogChar[]),
      invoke<WealthView | null>("wealth_get").catch(() => null)]);
    const c = chars[0];
    const v = await invoke<NextView>("next_view", { level: c?.[2] ?? null }).catch(() => null);
    if (!v) return;
    const league = wealth?.league || "Standard";
    const wish = await nextWish(v.poe2, chars, wealth, league).catch(() => null);
    // The resistances and empty slots first, then what makes you stronger, the wishlist last.
    setN({ v, who: c ? `Level ${c[2]} ${c[1]}` : "", steps: wish ? [...v.steps, wish] : v.steps, skipped: read<string[]>(skipKey(v.poe2), []), league });
  }, []);
  useEffect(() => {
    load();
    const un = ["next-changed", "play-shown", "game-changed", "active-changed", "char-level"].map((e) => listen(e, load));
    window.addEventListener("next-reload", load);
    return () => { un.forEach((u) => u.then((f) => f()).catch(() => {})); window.removeEventListener("next-reload", load); };
  }, [load]);
  return [n, load];
}

/** Tick a step off, or back on. A wishlist piece is ticked on the wishlist itself. */
export function setDone(n: Next, s: Step, on: boolean) {
  const p2 = n.v.poe2;
  if (s.wish) {
    const lists = read<SavedList[]>(listsKey(p2), p2 ? START_POE2 : START_POE1);
    const l = lists.find((x) => x.id === s.wish!.list);
    if (l && !!l.ticks[s.wish.key] !== on) {
      localStorage.setItem(listsKey(p2), JSON.stringify(lists.map((x) => (x === l ? { ...x, ticks: tickLevelRow(x.ticks, s.wish!.key) } : x))));
      reloadPersisted(listsKey(p2));
      // The main window's Wishlist page reads it again too (App.tsx).
      emit("persist-changed", listsKey(p2)).catch(() => {});
    }
  } else {
    const was = read<string[]>(skipKey(p2), []).filter((x) => x !== s.id);
    localStorage.setItem(skipKey(p2), JSON.stringify((on ? [...was, s.id] : was).slice(-60)));
  }
  emit("next-changed").catch(() => {});
  window.dispatchEvent(new Event("next-reload"));
}

export async function openStep(n: Next, s: Step) {
  const b: Buy = { label: s.button, ...(s.ex ? { ex: s.ex } : { q: s.search ?? {} }) };
  await invoke("open_url", { url: await tradeUrl(n.league, b, n.v.poe2), title: s.title, icon: s.img ?? null });
}
