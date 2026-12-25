import { LevelTag, wishLevel } from "./LevelTag";
import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { usePersist } from "./usePersist";
import { foldKey, useFolds } from "./wishFold";
import { CurrencyIcon, ItemIcon, useIcons } from "./icons";
import { GUIDES, tradeUrl, type Buy, type Guide, type Kind, type WishItem, type WishPhase } from "./wishlistGuides";
import { PRICE_AGE, WithOrbs, fmt, money, priceKeyOf, pricesKey, runPriceQueue, type LivePrice } from "./wishPrices";
import { bestCur, claimBought, plainName, untickBought, ratesOf, resellKey, tidy, type Bought, type Cur, type Paid, type Rates } from "./resellStore";
import { OrbPick } from "./Resell";
import type { WealthView, Snapshot } from "./Wealth";
import "./wishlist.css";
import WishGems from "./WishGems";
import { dropOldLevelTicks, levelFor, levelLine, tickLevelRow, withLevel, type LogChar } from "./forLevel";

/** Wishlists (30 Nov 2026): checklists towards the next build, a craft or a purchase. Each list is a goal; a list made
 *  from a guide keeps the guide's phases and craft steps. Kept on this PC (localStorage), no game files touched. Since
 *  23 Dec 2026 there is one place for them, beside the trade site (TradeWish.tsx; he asked "do we really need the wish list
 *  tab?"); this file holds what a list is and the pieces drawn there, on Resell and in the next-steps window. */

export type SavedList = {
  id: string;
  name: string;
  /** Made from this guide (its items come from wishlistGuides.ts). */
  guide?: string;
  /** Items you added yourself. */
  extra: WishItem[];
  /** Ticked boxes: "itemId" or "itemId#2" for the second of several. */
  ticks: Record<string, boolean>;
  /** Boxes you unticked though you have the item from another list: they don't tick themselves (haveBoxes.ts). */
  not?: Record<string, true>;
  /** The league it was made in (lists from an older league hide until you show old leagues; 11 Dec). */
  league?: string;
  /** Made from a build guide's own gear (My build > Make a wishlist): its stages, kept with the list. */
  phases?: WishPhase[];
};
export type Found = { name: string; tab: string; mods?: string };
/** A gem's level: the first "Level: N" line (the requirement's level comes later). */
export const gemLevel = (f: Found) => Number(/^Level: (\d+)/m.exec(f.mods ?? "")?.[1] ?? 0);
export type FindResult = { items: number; time: number; hits: Found[] };

export const START_POE1: SavedList[] = [
  { id: "sebk-fireball", name: "SebK Fireball swap", guide: "sebk-fireball", extra: [], ticks: {} },
  { id: "mastert-tendrils", name: "NerfDis Tendrils crafting", guide: "mastert-tendrils", extra: [], ticks: {} },
  { id: "nerfdis-check", name: "NerfDis build check", guide: "nerfdis-check", extra: [], ticks: {} },
  { id: "tuna-flamelink", name: "Flame Link aura bot", guide: "tuna-flamelink", extra: [], ticks: {} },
  { id: "redvile-ek", name: "Redvile EK shrine", guide: "redvile-ek", extra: [], ticks: {} },
  { id: "ruetoo-dualstrike", name: "Dual Strike Gladiator", guide: "ruetoo-dualstrike", extra: [], ticks: {} },
  { id: "nerfdis-next", name: "NerfDis next steps", guide: "nerfdis-next", extra: [], ticks: {} },
  { id: "ruetoo-destructive", name: "Destructive Link Merc", guide: "ruetoo-destructive", extra: [], ticks: {} },
  { id: "mastert-holyfire", name: "Holy Fire Elementalist", guide: "mastert-holyfire", extra: [], ticks: {} },
  { id: "shayd-defiler", name: "Wretched Defiler Spectres", guide: "shayd-defiler", extra: [], ticks: {} },
];
/** Built-in lists folded into another (4 Dec: the Defiler build guide went into the Spectres list, same tick ids). */
const MERGED: Record<string, string> = { "shayd-defiler-guide": "shayd-defiler" };
export const OWN_PHASE = "mine";

export const keys = (it: WishItem) => (it.n ? Array.from({ length: it.n }, (_, i) => `${it.id}#${i + 1}`) : [it.id]);
export const guideOf = (l: SavedList): Guide | undefined => GUIDES.find((g) => g.id === l.guide);
function phasesOf(l: SavedList): WishPhase[] {
  const g = guideOf(l);
  const from = g?.phases ?? l.phases;
  const own: WishPhase[] = l.extra.length || !from
    ? [{ id: OWN_PHASE, title: from ? "My additions" : "To get", sub: from ? "Things you added" : "", base: !from, groups: [{ items: l.extra }] }] : [];
  return [...(from ?? []), ...own];
}
export const allItems = (ps: WishPhase[]) => ps.flatMap((p) => p.groups.flatMap((g) => g.items));
export const hasLevelRows = (p: WishPhase) => p.groups.some((g) => g.items.some((it) => it.forLevel));
/** The list's phases with "for your level" rows made for the level of the list's character (forLevel.ts). */
export function levelPhases(l: SavedList, chars: LogChar[] | null): WishPhase[] {
  const ps = phasesOf(l);
  if (!ps.some(hasLevelRows)) return ps;
  const info = levelFor(chars, guideOf(l)?.classes);
  return ps.map((p) => !hasLevelRows(p) ? p
    : { ...p, level: info, groups: p.groups.map((g) => ({ ...g, items: g.items.map((it) => withLevel(it, info.level)) })) });
}

/** Your stash worth in divines from the last scan, and how fast it grew over the last 3 days (divines a day). */
export function worth(v: WealthView | null): { now: number; perDay: number | null; when: number } | null {
  if (!v || v.snapshots.length === 0) return null;
  const whole = v.snapshots.filter((s) => !s.profile);
  const snaps: Snapshot[] = (whole.length ? whole : v.snapshots).filter((s) => s.league === v.league);
  if (snaps.length === 0) return null;
  const last = snaps[snaps.length - 1];
  const div = last.divine ?? v.divine;
  if (!div) return null;
  const since = last.time - 3 * 86400;
  const first = snaps.find((s) => s.time >= since) ?? last;
  const days = (last.time - first.time) / 86400;
  const firstDiv = first.total / (first.divine ?? div);
  const perDay = days >= 0.5 ? (last.total / div - firstDiv) / days : null;
  return { now: last.total / div, perDay, when: last.time };
}

/** PoE 2's own wishlists start with one empty list (the built-in ones are PoE 1 build guides). */
export const START_POE2: SavedList[] = [
  { id: "mine", name: "My wishlist", extra: [], ticks: {} },
  { id: "zoo-spirit-walker", name: "ZooRUs upgrades", guide: "zoo-spirit-walker", extra: [], ticks: {} },
  { id: "twister-gemling", name: "Twister Gemling (Forbidden Rites)", guide: "twister-gemling", extra: [], ticks: {} },
  { id: "rage-poison-assassin", name: "Rage poison Assassin", guide: "rage-poison-assassin", extra: [], ticks: {}, league: "Conquerors of Wraeclast" },
  { id: "ky-bv-pathfinder", name: "Ky's Blade Vortex Pathfinder", guide: "ky-bv-pathfinder", extra: [], ticks: {}, league: "Conquerors of Wraeclast" },
  { id: "radiant-grief-ritualist", name: "Radiant Grief Ritualist", guide: "radiant-grief-ritualist", extra: [], ticks: {}, league: "Conquerors of Wraeclast" },
  { id: "immortal-squire-knight", name: "Immortal Squire Knight", guide: "immortal-squire-knight", extra: [], ticks: {}, league: "Conquerors of Wraeclast" },
];

/** Whether the league the app gave is really this game's. Just after a start it's "Standard" (prices not loaded yet), or
 *  the other game's while you switch: every list looked old then, and the page jumped to the empty "My wishlist" (22 Dec 2026). */
export const leagueKnown = (league: string | undefined, p2: boolean) =>
  !!league && league !== "Standard" && !GUIDES.some((g) => !!g.poe2 !== p2 && g.league === league);

/** Built-in lists you haven't been shown yet: the Wishlist's "New" tag in the menu. */
export function newListNames(p2: boolean): string[] {
  try {
    const seen = JSON.parse(localStorage.getItem(`wishlist.offered${p2 ? ".poe2" : ""}`) ?? "null") as string[] | null;
    // Never opened: every list is new, which says nothing.
    return seen ? (p2 ? START_POE2 : START_POE1).filter((s) => !seen.includes(s.id)).map((s) => s.name) : [];
  } catch { return []; }
}
/** "Buy gear for this build" opens one list on purpose: a new list waits (and keeps its tag) until you open the Wishlist itself. */
let heldAt = 0;
export const holdNewLists = () => { heldAt = Date.now(); };
/** The menu's Wishlist line: a waiting new list opens, also when the trade page is showing already. */
export const showNewLists = () => { heldAt = 0; window.dispatchEvent(new Event("wishlist-new")); };

/** What the last stash scan saw of these items (local, no network), by item id. */
export async function stashFound(items: WishItem[]): Promise<{ found: Record<string, number>; time: number }> {
  const found: Record<string, number> = {};
  let time = 0;
  for (const it of items) {
    if (!it.find) continue;
    try {
      const r = await invoke<FindResult>("wealth_find", { query: it.find });
      time = r.time;
      const hits = it.level ? r.hits.filter((h) => gemLevel(h) >= it.level!) : r.hits;
      if (hits.length) found[it.id] = hits.length;
    } catch { /* no scan yet */ }
  }
  return { found, time };
}

/** Built-in lists added after you first opened the Wishlist appear once and open (one you delete stays deleted). Also
 *  run by the trade page's side list (22 Dec 2026: Radiant Grief was only under "+ New list": "why is there no wishlist?"). */
export function useNewLists(p2: boolean, setLists: (f: (ls: SavedList[]) => SavedList[]) => void, setActiveId: (id: string) => void) {
  const START = p2 ? START_POE2 : START_POE1;
  const [offered, setOffered] = usePersist<string[]>(`wishlist.offered${p2 ? ".poe2" : ""}`, p2 ? ["mine"] : ["sebk-fireball", "mastert-tendrils"]);
  const [asked, setAsked] = useState(0);
  useEffect(() => { const h = () => setAsked((n) => n + 1); window.addEventListener("wishlist-new", h); return () => window.removeEventListener("wishlist-new", h); }, []);
  useEffect(() => {
    if (Date.now() - heldAt < 5000) return;
    const fresh = START.filter((s) => !offered.includes(s.id));
    if (!fresh.length) return;
    setLists((ls) => [...ls, ...fresh.filter((s) => !ls.some((l) => l.id === s.id))]);
    setActiveId(fresh[fresh.length - 1].id);
    setOffered([...offered, ...fresh.map((s) => s.id)]);
  }, [offered, asked]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Tidies saved lists: a built-in list merged into another moves its ticks there and goes; Ky's list had a row for every
 *  two levels (18 Dec), one row per slot follows your level now (19 Dec), so the old ticks go. */
export function useTidyLists(lists: SavedList[], activeId: string, first: string, setLists: (f: (ls: SavedList[]) => SavedList[]) => void, setActiveId: (id: string) => void) {
  useEffect(() => {
    if (!lists.some((l) => l.guide && MERGED[l.guide])) return;
    setLists((ls) => {
      const gone = ls.filter((l) => l.guide && MERGED[l.guide]);
      return ls.filter((l) => !gone.includes(l)).map((l) => {
        const from = gone.filter((g) => MERGED[g.guide!] === l.guide);
        return from.length ? { ...l, ticks: Object.assign({}, ...from.map((g) => g.ticks), l.ticks) } : l;
      });
    });
    const was = lists.find((l) => l.id === activeId);
    if (was?.guide && MERGED[was.guide]) setActiveId(lists.find((l) => l.guide === MERGED[was.guide!])?.id ?? first);
  }, [lists, activeId, first, setLists, setActiveId]);
  useEffect(() => {
    if (!lists.some((l) => dropOldLevelTicks(l.ticks))) return;
    setLists((ls) => ls.map((l) => { const t = dropOldLevelTicks(l.ticks); return t ? { ...l, ticks: t } : l; }));
  }, [lists, setLists]);
}


export const KIND_CLASS: Record<Kind, string> = { unique: "k-unique", rare: "k-rare", magic: "k-magic", normal: "k-normal", gem: "k-gem", currency: "k-currency" };

/** What the Buy button(s) search for: the guide's own, else a unique, gem or base by its name. Magic and rare items need
 *  the guide's own search with the mods it wants (17 Dec 2026: "they come with no filters, so it's just a generic search"). */
export function buysOf(it: WishItem): Buy[] {
  if (it.buy) return it.buy;
  if (it.md || it.how || !it.icon || !["unique", "gem", "normal"].includes(it.kind)) return [];
  const q: Record<string, unknown> = { term: it.icon };
  if (it.level) q.filters = { misc_filters: { filters: { gem_level: { min: it.level } } } };
  return [{ label: it.icon, q }];
}

/** Bought on the game's own Currency Exchange (uncut gems, orbs, runes: cheaper there than on the trade site), so there's
 *  nothing to open. */
export const onExchange = (it: WishItem) => { const b = buysOf(it); return b.length > 0 && b.every((x) => !!x.ex); };
/** Ticking it means you bought it, so it's asked what you paid: gear with a price or a Buy search. Guide steps,
 *  currency, runes and uncut gems (used up, not sold on) aren't asked. */
export const resellable = (it: WishItem) => !it.md && it.kind !== "currency" && !onExchange(it) && (buysOf(it).length > 0 || it.div > 0);

/** "Bought it? What did you pay?" under a row you just ticked (mock-up A, 17 Dec 2026): filled in with what most sellers
 *  ask (the cheapest seller one click away), the orb to pick, Save to Resell or "I didn't buy it". */
export function PaidAsk({ live, poe2, rates, guideDiv, onSave, onSkip }: { live?: LivePrice; poe2: boolean; rates: Rates; guideDiv: number;
  onSave: (p: Paid) => void; onSkip: () => void }) {
  const r: Rates = live?.divine ? live : rates;
  const at = (c: number): Paid => { const p = bestCur(c, r, poe2); return { n: tidy(p.n), cur: p.cur }; };
  const most = live?.typical != null ? at(live.typical) : null;
  const cheap = live?.low != null && live.typical != null && live.low < live.typical * 0.95 ? at(live.low) : null;
  const guess = most ?? (guideDiv > 0 && r.divine ? at(guideDiv * r.divine) : null);
  const [n, setN] = useState(guess ? String(guess.n) : "");
  const [cur, setCur] = useState<Cur>(guess?.cur ?? (poe2 ? "exalted" : "chaos"));
  const v = parseFloat(n.replace(",", "."));
  const ok = n.trim() !== "" && Number.isFinite(v) && v >= 0;
  const save = () => { if (ok) onSave({ n: v, cur }); };
  const chip = (label: string, p: Paid) => (
    <button className="wish-paid-chip" title="Use this price" onClick={() => { setN(String(p.n)); setCur(p.cur); }}>{label} {fmt(p.n)}<CurrencyIcon id={p.cur} /></button>);
  return (
    <div className="wish-paid">
      <b>Bought it? What did you pay?</b>
      <input className="text wish-paid-n" inputMode="decimal" value={n} autoFocus aria-label="What you paid" onChange={(e) => setN(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") save(); else if (e.key === "Escape") onSkip(); }} />
      <OrbPick cur={cur} onPick={setCur} poe2={poe2} />
      {cheap && chip("Cheapest seller", cheap)}
      {most && chip("Most ask", most)}
      <button className="primary" disabled={!ok} onClick={save}>Save to Resell</button>
      <button className="link small" onClick={onSkip}>I didn't buy it (found or crafted)</button>
    </div>
  );
}

/** The trade site's price now, or the guide's while it isn't known. */
export function Price({ it, live, poe2, pending, bulk }: { it: WishItem; live?: LivePrice; poe2: boolean; pending: boolean; bulk?: boolean }) {
  const where = bulk ? (poe2 ? "Currency Exchange" : "Bulk exchange, sellers online") : "Trade site, instant buyout";
  const when = live ? new Date(live.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  const guide = it.cost && it.cost !== "-" ? ` The guide said ${it.cost}.` : "";
  if (!live || live.err) return <span className="wish-price" title={live?.err ? `Couldn't check the trade site: ${live.err}` : pending ? "The guide's price: the trade site's comes in a moment" : "The guide's price"}><WithOrbs text={it.cost} /></span>;
  if (!live.total || live.typical == null) return <span className="wish-price wish-live-none" title={`${where}, ${when}: nobody is selling it right now.${guide}`}>none listed</span>;
  const m = money(live.typical, live, poe2);
  const low = live.low != null && live.low < live.typical * 0.9 ? ` The cheapest seller asks ${money(live.low, live, poe2).main} (could be a price fixer).` : "";
  return (
    <span className="wish-price wish-live-price" title={`${where}, ${when}: ${bulk && poe2 ? "about" : "most sellers ask about"} ${m.main}${m.sub ? ` (${m.sub})` : ""}. ${bulk && poe2 ? "" : `${live.total} ${bulk ? "sellers" : "listed"}.`}${low}${guide}`}>
      <span className="wish-price-main"><WithOrbs text={m.main} /></span>{m.sub && <span className="wish-price-sub"><WithOrbs text={m.sub} /></span>}
    </span>
  );
}

/** **bold** and web links in a guide's line; links open in your browser. */
export function Md({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/);
  return <>{parts.map((t, i) => t.startsWith("**") ? <b key={i}>{t.slice(2, -2)}</b>
    : /^https?:/.test(t) ? <button key={i} className="link wish-link" onClick={() => invoke("open_url", { url: t }).catch(() => {})}>{t.replace(/^https?:\/\/(www\.)?/, "")}</button>
    : t)}</>;
}
/** One note line: list markers become bullets or numbers. */
export function Line({ text }: { text: string }) {
  const m = text.match(/^\s*(-|\d+\.)\s+(.*)$/);
  return <div className={m ? "wish-li" : "wish-p"}>{m && <span className="wish-mark">{m[1] === "-" ? "•" : m[1]}</span>}<span><Md text={m ? m[2] : text} /></span></div>;
}

/** Item names (6+ letters), longest first, per picture list: to find the item a guide line talks about. */
const NAMES = new WeakMap<Record<string, string>, string[]>();
export function TextIcon({ text, size = 30 }: { text: string; size?: number }) {
  const icons = useIcons();
  const hit = useMemo(() => {
    let names = NAMES.get(icons);
    if (!names) { names = Object.keys(icons).filter((k) => k.length >= 6).sort((a, b) => b.length - a.length); NAMES.set(icons, names); }
    const t = text.replace(/\*\*/g, "").toLowerCase();
    return names.find((n) => t.includes(n.toLowerCase())) ?? null;
  }, [icons, text]);
  return hit ? <ItemIcon name={hit} size={size} /> : <span className="wish-noicon" />;
}
