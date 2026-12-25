/** "Buy gear for this build" on My build (25 Dec 2026: "its not clear that our wishlists sit here... a button under My Build
 *  that says, buy gear for your build"). Opens the guide's wishlist beside the trade site with how much of it you have, or
 *  makes one from the guide's own gear, stage by stage. */
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { type Guide, type GuideGear, rarityClass } from "./mobaGuide";
import { stageName } from "./GuideSteps";
import { slotName } from "./guideBest";
import { RAGE_URL } from "./ownGuide";
import { SQUIRE_URL } from "./squireGuide";
import { reloadPersisted, usePersist } from "./usePersist";
import { haveBoxes, useOwned } from "./ownedItems";
import { resellKey, type Bought } from "./resellStore";
import { GUIDES, type WishItem, type WishPhase } from "./wishlistGuides";
import { allItems, holdNewLists, keys, levelPhases, stashFound, START_POE1, START_POE2, type SavedList } from "./Wishlist";

/** Which built-in wishlist belongs to a guide, by its address. */
const LIST_OF: [RegExp, string][] = [
  [/radiant-grief/i, "radiant-grief-ritualist"], [/acidic-concoction-pathfinder/i, "ky-bv-pathfinder"], [/gloomswarm/i, "gloomswarm-ritualist"],
  [new RegExp(`^${RAGE_URL}$`), "rage-poison-assassin"], [new RegExp(`^${SQUIRE_URL}$|squire-knight`), "immortal-squire-knight"],
];
export const wishGuideFor = (url: string) => LIST_OF.find(([re]) => re.test(url))?.[1] ?? null;
const madeId = (url: string) => `build:${url}`;

const kindOf = (g: GuideGear): WishItem["kind"] => (({ "r-unique": "unique", "r-magic": "magic" }) as Record<string, WishItem["kind"]>)[rarityClass(g)] ?? "rare";
/** A guide's gear as a wishlist: each stage lists only what's new in it, so nothing is bought twice. */
export function phasesFrom(g: Guide): WishPhase[] {
  const seen = new Set<string>();
  return g.stages.flatMap((s, si): WishPhase[] => {
    const items: WishItem[] = [];
    for (const x of s.gear) {
      const id = `${x.slot}|${x.name}|${x.unique ? "" : x.mods.join(";")}`.toLowerCase();
      if (!x.name || seen.has(id)) continue;
      seen.add(id);
      const q: Record<string, unknown> = x.unique ? { term: x.name } : { term: x.name.replace(/^(Runeforged|Runemastered) /, ""), filters: { type_filters: { filters: { rarity: { option: "nonunique" } } } } };
      items.push({ id, icon: "", art: x.icon ?? undefined, name: `${x.name} (${slotName(x.slot).toLowerCase()})`, kind: kindOf(x), cost: "", div: 0, what: x.mods.slice(0, 3).join(" · "), rolls: x.mods.length > 3 ? x.mods : undefined,
        find: x.unique ? x.name : undefined, buy: [{ label: x.name, q }], gear: x.unique ? undefined : x });
    }
    return items.length ? [{ id: `s${si}`, title: stageName(s.title), sub: "", groups: [{ items }] }] : [];
  });
}

/** Opens the trade site with this list showing. */
function openList(sfx: string, lists: SavedList[], id: string) {
  try {
    localStorage.setItem(`wishlists${sfx}`, JSON.stringify(lists));
    localStorage.setItem(`wishlist.active${sfx}`, JSON.stringify(id));
  } catch { /* it opens on the last one */ }
  holdNewLists();
  reloadPersisted(`wishlists${sfx}`); reloadPersisted(`wishlist.active${sfx}`);
  window.dispatchEvent(new CustomEvent("goto-tab", { detail: "wishlist" }));
}

export default function BuyGear({ guide }: { guide: Guide }) {
  const p2 = guide.game === "Poe2", sfx = p2 ? ".poe2" : "", START = p2 ? START_POE2 : START_POE1;
  const [lists] = usePersist<SavedList[]>(`wishlists${sfx}`, START);
  const want = wishGuideFor(guide.url);
  const list = (want ? lists.find((l) => l.guide === want) : undefined) ?? lists.find((l) => l.id === madeId(guide.url));
  const builtIn = GUIDES.find((g) => g.id === want);
  const shown: SavedList | null = list ?? (builtIn ? { id: builtIn.id, name: builtIn.name, guide: builtIn.id, extra: [], ticks: {}, league: builtIn.league } : null);
  const items = useMemo(() => (shown ? allItems(levelPhases(shown, null)) : []), [shown?.id, list]); // eslint-disable-line react-hooks/exhaustive-deps
  const [found, setFound] = useState<Record<string, number>>({});
  useEffect(() => {
    let on = true;
    setFound({});
    if (items.length) stashFound(items).then((r) => { if (on) setFound(r.found); }).catch(() => {});
    return () => { on = false; };
  }, [items]);

  const owned = useOwned(p2, shown?.id);
  const [bought] = usePersist<Bought[]>(resellKey(p2), []);

  if (!shown) {
    if (!guide.stages.some((s) => s.gear.length)) return null;
    const make = async () => {
      const league = await invoke<string>("current_trade_league").catch(() => undefined);
      const l: SavedList = { id: madeId(guide.url), name: guide.title, extra: [], ticks: {}, league, phases: phasesFrom(guide) };
      openList(sfx, [...lists, l], l.id);
    };
    return <button className="primary gw-buy" onClick={make} title="Makes a wishlist from this guide's gear, stage by stage, and opens it beside the trade site">Make a wishlist<small>from this guide's gear</small></button>;
  }
  let all = 0, got = 0;
  for (const it of items) keys(it).forEach((k, i) => { all++; if (shown.ticks[k] || haveBoxes(shown, it, owned, bought)[i] || (found[it.id] ?? 0) > i) got++; });
  return (
    <button className="primary gw-buy" onClick={() => openList(sfx, list ? lists : [...lists, shown], shown.id)} title={`Opens the wishlist "${shown.name}" beside the trade site`}>
      Buy gear for this build<small>{got} of {all} got</small></button>
  );
}
