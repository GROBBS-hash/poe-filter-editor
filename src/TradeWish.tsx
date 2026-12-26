import { LevelTag, wishLevel } from "./LevelTag";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { foldKey, useFolds, useStage } from "./wishFold";
import { ItemPic } from "./ItemPic";
import { haveBoxes, useOwned } from "./ownedItems";
import { usePersist } from "./usePersist";
import { CurrencyIcon, ItemIcon } from "./icons";
import { ItemFind, type FoundItem } from "./ItemFind";
import { OrbPick } from "./Resell";
import { friendly } from "./errors";
import WishGems from "./WishGems";
import WishGemsView, { stageGems } from "./WishGemsView";
import { gemArt } from "./gemInfo";
import { GUIDES, tradeQuery, tradeUrl, type Buy, type Guide, type WishItem, type WishPhase } from "./wishlistGuides";
import { fmt, priceKeyOf, pricesKey, runPriceQueue, type LivePrice } from "./wishPrices";
import { bestCur, chaosOf, claimBought, isFor, plainName, splitName, untickBought, ratesOf, resellKey, tidy, type Bought, type Cur, type Paid, type Rates } from "./resellStore";
import type { WealthView } from "./Wealth";
import { levelLine, tickLevelRow, type LogChar } from "./forLevel";
import { ASKED, HOW, liveBuys, liveKey, pruneLive, type useWishLive, type WishLive } from "./wishLive";
import { KIND_CLASS, Line, Md, OWN_PHASE, PaidAsk, Price, START_POE1, START_POE2, allItems, buysOf, guideOf, hasLevelRows, keys, levelPhases,
  resellable, leagueKnown, useNewLists, useTidyLists, stashFound, worth, type SavedList } from "./Wishlist";
import { buyGear } from "./GuideSteps";

export type TradeTab = { key: number; title: string; icon: string | null };
export type TradeTabsState = { tabs: TradeTab[]; active: number };

/** The trade page's tabs, kept up to date (webtools.rs sends every change). */
export function useTradeTabs(on: boolean) {
  const [t, setT] = useState<TradeTabsState | null>(null);
  useEffect(() => {
    if (!on) return;
    invoke<TradeTabsState>("webtool_tabs").then(setT).catch(() => {});
    const un = listen<TradeTabsState>("webtool-tabs", (e) => setT(e.payload));
    return () => { un.then((f) => f()); };
  }, [on]);
  return t;
}

/** A trade listing's item, checked: only what a wishlist row needs (it comes from the trade site's page). */
function fromListing(x: WishItem): WishItem | null {
  if (!x || typeof x.name !== "string" || !x.name.trim() || typeof x.id !== "string") return null;
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
  const kinds = ["unique", "rare", "magic", "normal", "gem", "currency"] as const;
  const buy = Array.isArray(x.buy) ? x.buy.filter((b) => b && typeof b.q === "object").slice(0, 2).map((b) => ({ label: str(b.label, 40) || "Buy", q: b.q })) : [];
  return {
    id: str(x.id, 40), icon: str(x.icon, 120), name: str(x.name, 160), kind: kinds.includes(x.kind) ? x.kind : "rare", cost: str(x.cost, 40),
    div: Number.isFinite(x.div) ? x.div : 0, what: str(x.what, 600), art: /^https:\/\//.test(x.art ?? "") ? str(x.art, 600) : undefined, buy,
  };
}

/** "+ Wishlist" when the wishlist column isn't open: straight into the list it shows (the same saved lists). */
export function addToWishlist(poe2: boolean, item: WishItem) {
  const it = fromListing(item);
  if (!it) return;
  const sfx = poe2 ? ".poe2" : "";
  try {
    const lists = JSON.parse(localStorage.getItem(`wishlists${sfx}`) ?? "null") as SavedList[] | null ?? (poe2 ? START_POE2 : START_POE1);
    const active = JSON.parse(localStorage.getItem(`wishlist.active${sfx}`) ?? "null") as string | null;
    const id = lists.some((l) => l.id === active) ? active : lists[0]?.id;
    localStorage.setItem(`wishlists${sfx}`, JSON.stringify(lists.map((l) => (l.id === id ? { ...l, extra: [...l.extra.filter((x) => x.id !== it.id), it] } : l))));
  } catch { /* not kept */ }
}

/** "Seven-League Step (boots): 40% movement speed from level 1" → the name, and the words after it for the second line. */

/** Group names can carry guide links and bold: the side list shows the words only. */
const plain = (md: string) => md.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").trim();

const SHORT: Record<Cur, string> = { chaos: "c", exalted: "ex", divine: "d" };
/** "2 h ago" for when the prices were checked. */
function since(at: number) {
  const m = Math.max(0, Math.round((Date.now() - at) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2880 ? "a day ago" : `${Math.round(m / 1440)} days ago`;
}
/** More to read than the row shows. */
const hasMore = (it: WishItem) => !!(it.how || it.warn || it.note || it.rolls || it.gems || it.gemList || (it.what && it.what.length > 34));

/** The wishlist, down the side of the trade page (19 Dec 2026, he picked A of mockups/wishlist-trade.html: "integrate our
 *  wish list on the same page as the trade site so it's like a very easy swap"). Click an item: its trade tab comes
 *  forward if it's open, or opens. The only wishlist since 23 Dec 2026 ("do we really need the wish list tab?"): what the
 *  Wishlist page had is here too, behind ⋯ (new list, rename, delete), ▸ on a row (craft steps, rolls, notes) and
 *  Check now (prices, only when pressed: the trade site's limit is shared with Ctrl+D). Live watches the trade site for
 *  an item at the most you'd pay (wish_live.rs). First tab of TradeSide (hidden, not unmounted, on the other tabs). */
export default function TradeWish({ game, tabs, hidden, live }: { game: "Poe1" | "Poe2"; tabs: TradeTabsState | null; hidden?: boolean; live: ReturnType<typeof useWishLive> }) {
  const p2 = game === "Poe2";
  const sfx = p2 ? ".poe2" : "";
  const START = p2 ? START_POE2 : START_POE1;
  const [lists, setLists] = usePersist<SavedList[]>(`wishlists${sfx}`, START);
  const [activeId, setActiveId] = usePersist<string>(`wishlist.active${sfx}`, START[0].id);
  useNewLists(p2, setLists, setActiveId);
  useTidyLists(lists, activeId, START[0].id, setLists, setActiveId);
  const [wealth, setWealth] = useState<WealthView | null>(null);
  useEffect(() => {
    const load = () => { invoke<WealthView>("wealth_get").then(setWealth).catch(() => {}); };
    load();
    const un = ["prices-updated", "game-changed"].map((e) => listen(e, load));
    return () => un.forEach((u) => u.then((f) => f()).catch(() => {}));
  }, []);
  // Lists from an older league (11 Dec: "get rid of the wish lists and the builds for old leagues unless we click back
  // to them") hide until you show them (⋯). Your own lists without a league stay.
  const [showOld, setShowOld] = useState(false);
  const leagueOf = (l: SavedList) => l.league ?? guideOf(l)?.league;
  const isOld = (l: SavedList) => leagueKnown(wealth?.league, p2) && !!leagueOf(l) && leagueOf(l) !== wealth?.league;
  const old = lists.filter(isOld);
  const shown = lists.filter((l) => showOld || !isOld(l) || l.id === activeId);
  const list = lists.find((l) => l.id === activeId) ?? shown[0] ?? lists[0];
  useEffect(() => {
    // Only to a list of the league you're in: never to the empty one because the app gave another game's league.
    if (!showOld && list && isOld(list)) { const now = lists.find((l) => leagueOf(l) === wealth?.league); if (now) setActiveId(now.id); }
  }, [wealth?.league, showOld, list?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rows that follow your level need the game's log.
  const [chars, setChars] = useState<LogChar[] | null>(null);
  const wantsLevel = !!list && !!guideOf(list)?.phases.some(hasLevelRows);
  useEffect(() => {
    if (!wantsLevel) return;
    let on = true;
    const load = () => invoke<LogChar[]>("log_characters").then((c) => { if (on) setChars(c); }).catch(() => { if (on) setChars((c) => c ?? []); });
    load();
    const un = listen("char-level", load);
    return () => { on = false; un.then((f) => f()).catch(() => {}); };
  }, [wantsLevel]);
  const phases = useMemo(() => (list ? levelPhases(list, chars) : []), [list, chars]);
  /** Still reading the log for a list with level rows: its searches aren't for your level yet. */
  const levelPending = wantsLevel && chars === null;
  const items = useMemo(() => allItems(phases), [phases]);

  // What the last stash scan saw (local, no network): those tick themselves.
  const [found, setFound] = useState<Record<string, number>>({});
  const [scanTime, setScanTime] = useState(0);
  useEffect(() => {
    let on = true;
    stashFound(items).then((r) => { if (on) { setFound(r.found); setScanTime(r.time); } });
    return () => { on = false; };
  }, [items]);

  // "+ Wishlist" on a trade listing: into the list shown here (WebToolPage passes it on).
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ poe2: boolean; item: WishItem; handled: boolean }>).detail;
      if (d.poe2 !== p2 || !list) return;
      const it = fromListing(d.item);
      d.handled = true;
      if (it) setLists((ls) => ls.map((l) => (l.id === list.id ? { ...l, extra: [...l.extra.filter((x) => x.id !== it.id), it] } : l)));
    };
    window.addEventListener("trade-wish-add", h);
    return () => window.removeEventListener("trade-wish-add", h);
  }, [list, p2, setLists]);

  const [bought, setBought] = usePersist<Bought[]>(resellKey(p2), []);
  /** Uniques you have already, by Resell or another list: their boxes tick themselves. */
  const owned = useOwned(p2, list?.id);

  // The items still to get, for the trade page itself: listings that meet one get a gold edge (trade_helper.rs).
  useEffect(() => {
    if (!list) return;
    const wishes = items
      .filter((it) => { const auto = haveBoxes(list, it, owned, bought); return !it.md && keys(it).some((k, i) => !(list.ticks[k] || auto[i] || (found[it.id] ?? 0) > i)); })
      .map((it) => ({ name: plainName(it.name, it.kind), id: it.id, list: list.id, art: it.art ?? null, icon: it.icon || null, q: buysOf(it).filter((b) => b.q && !b.ex).map((b) => b.q) }))
      .filter((w) => w.q.length > 0);
    invoke("trade_helper_wishes", { poe2: p2, wishes }).catch(() => {});
  }, [items, list, found, p2, owned, bought]);

  const [prices, setPrices] = usePersist<Record<string, LivePrice>>(pricesKey(p2), {});
  const league = wealth?.league || (list && guideOf(list)?.league) || "Standard";
  const priceKey = (it: WishItem) => priceKeyOf(it.md || it.gear ? undefined : buysOf(it)[0], league, p2);
  const liveOf = (it: WishItem) => { const k = priceKey(it); return k ? prices[k] : undefined; };
  const [asking, setAsking] = useState<string | null>(null);
  const folds = useFolds();
  const stage = useStage(list?.id ?? "");
  const [manage, setManage] = useState(false);
  /** Things to buy, or every gem of the stage in one place. */
  const [view, setView] = usePersist<"items" | "gems">("tradewish.view", "items");
  const [adding, setAdding] = useState(false);
  /** Rows opened with ▸, and the row whose Live box is open. */
  const [more, setMore] = useState<Record<string, boolean>>({});
  const [setting, setSetting] = useState<string | null>(null);
  const [error, setError] = useState("");

  // Bought or taken off the list: its live search stops. Once the change is saved, so after usePersist's own effect.
  useEffect(() => { const t = window.setTimeout(() => pruneLive(p2), 300); return () => clearTimeout(t); }, [lists, p2]);
  // A row that follows your level looks for that level's search.
  useEffect(() => {
    if (!list || levelPending) return;
    for (const it of items) {
      const l = it.id.includes("@") ? live.lives.find((x) => x.key === liveKey(list.id, it)) : undefined;
      const bs = l ? liveBuys(buysOf(it)) : [];
      if (l && bs.length && !bs.some((b) => JSON.stringify(tradeQuery(b, p2)) === JSON.stringify(l.query))) live.set(l.key, plainName(it.name, it.kind), bs[0], { n: l.n, cur: l.cur }).catch(() => {});
    }
  }, [items, levelPending]); // eslint-disable-line react-hooks/exhaustive-deps

  // Check now: each item's Buy search, one at a time, while its limits leave room for your Ctrl+D checks.
  const [checking, setChecking] = useState<{ done: number; all: number } | null>(null);
  const run = useRef(0);
  useEffect(() => { run.current++; setChecking(null); return () => { run.current++; }; }, [list?.id, league, p2]);

  if (!list) return null;
  const guide = guideOf(list);
  const update = (f: (l: SavedList) => SavedList) => setLists((ls) => ls.map((l) => (l.id === list.id ? f(l) : l)));
  const isAuto = (it: WishItem, i: number) => haveBoxes(list, it, owned, bought)[i];
  const isOn = (it: WishItem, i: number) => !!list.ticks[keys(it)[i]] || (found[it.id] ?? 0) > i || isAuto(it, i);
  const fromStash = (it: WishItem, i: number) => !list.ticks[keys(it)[i]] && !isAuto(it, i) && (found[it.id] ?? 0) > i;
  const boughtFor = (k: string) => bought.find((b) => isFor(b, list.id, k));
  // Ticking something you bought asks what you paid, for the Resell page.
  const tick = (it: WishItem, i: number) => {
    const k = keys(it)[i], on = !list.ticks[k];
    setSetting(null);
    // One you have from another list: unticking it says this list still needs one, ticking it again takes that back. No price asked.
    const ks = keys(it), auto = haveBoxes(list, it, owned, bought);
    const { [k]: was, ...not } = list.not ?? {};
    if (auto[i]) { update((l) => ({ ...l, not: { ...l.not, [k]: true } })); return; }
    if (on && was && haveBoxes({ ...list, not }, it, owned, bought)[i]) { update((l) => ({ ...l, not })); return; }
    if (on && resellable(it) && !fromStash(it, i) && !boughtFor(k)) {
      const had = claimBought(bought, plainName(it.name, it.kind), { list: list.id, listName: list.name, tick: k });
      if (had) setBought(had); else setAsking(k);
    }
    if (!on) {
      if (asking === k) setAsking(null);
      setBought((bs) => untickBought(bs, list.id, k));
    }
    // A second one: the boxes that ticked themselves are ticked for good, so they stay.
    const kept = Object.fromEntries(ks.filter((_, j) => on && auto[j]).map((x) => [x, true]));
    const has = it.kind === "unique" && owned.has(plainName(it.name, it.kind).toLowerCase());
    update((l) => ({ ...l, ticks: tickLevelRow({ ...l.ticks, ...kept }, k), not: on ? not : has ? { ...l.not, [k]: true } : l.not }));
  };
  const record = (it: WishItem, k: string, paid: Paid) => {
    // Answered in the Trades box while this was open: the same purchase, with the price you just gave.
    const tie = { list: list.id, listName: list.name, tick: k };
    const had = claimBought(bought, plainName(it.name, it.kind), tie);
    if (had) setBought(had.map((b) => (b.list === tie.list && b.tick === k && !b.sold ? { ...b, paid } : b)));
    else setBought((bs) => [...bs, { id: `${k}-${Date.now().toString(36)}`, name: plainName(it.name, it.kind), art: it.art, icon: it.icon || undefined,
      kind: it.kind, paid, at: Date.now(), list: list.id, listName: list.name, tick: k, buy: buysOf(it)[0], league }]);
    setAsking(null);
  };
  const rates = ratesOf(prices);
  const divOf = (it: WishItem) => { const lp = liveOf(it); return lp?.typical != null && lp.divine ? lp.typical / lp.divine : it.div; };

  /** What the trade site is for: PoE 2's uncut gems, orbs and runes are bought on the Currency Exchange in game. */
  const siteBuys = (it: WishItem) => buysOf(it).filter((b) => !p2 || !b.ex);
  const tabOf = (it: WishItem) => tabs?.tabs.find((t) => t.key !== 0 && t.title === plainName(it.name, it.kind));
  /** The item's tab forward, or a new tab with its search (always here: this is the trade page). */
  const go = (it: WishItem, b?: Buy) => {
    const t = b ? undefined : tabOf(it);
    if (t) { invoke("webtool_tab_select", { key: t.key }).catch(() => {}); return; }
    const buy = b ?? siteBuys(it)[0];
    if (!buy) return;
    if (it.gear) { buyGear(it.gear, game); return; }
    tradeUrl(league, buy, p2).then((url) => invoke("webtool_tab_open", { url, title: plainName(it.name, it.kind), icon: it.art ?? null })).catch(() => {});
  };

  const count = (its: WishItem[]) => {
    let done = 0, all = 0, left = 0;
    for (const it of its) keys(it).forEach((_, i) => { all++; if (isOn(it, i)) done++; else left += divOf(it); });
    return { done, all, left };
  };
  const total = count(items);
  const priced = items.some((it) => divOf(it) > 0);
  const w = worth(wealth);

  const pricedAt = Math.min(...items.map((it) => liveOf(it)?.at ?? Infinity));
  const canPrice = !levelPending && items.some((it) => priceKey(it));
  const check = async () => {
    const me = ++run.current;
    const seen = new Set<string>();
    const queue = items.filter((it) => {
      const k = priceKey(it);
      if (!k || seen.has(k) || keys(it).every((_, i) => isOn(it, i))) return false;
      seen.add(k);
      return true;
    }).map((it) => ({ key: priceKey(it)!, b: buysOf(it)[0] }));
    if (!queue.length) return;
    await runPriceQueue(queue, league, p2, () => run.current === me, (k, lp) => setPrices((p) => ({ ...p, [k]: lp })), (done, all) => setChecking({ done, all }));
    if (run.current === me) setChecking(null);
  };

  const newList = (g?: Guide) => {
    const id = `${g?.id ?? "list"}-${Date.now().toString(36)}`;
    setLists((ls) => [...ls, { id, name: g?.name ?? "New wishlist", guide: g?.id, extra: [], ticks: {}, league: g?.league ?? wealth?.league }]);
    setActiveId(id);
    setAdding(!g);
  };
  const drop = () => {
    const rest = lists.filter((l) => l.id !== list.id);
    const next = rest.find((l) => !isOld(l)) ?? rest[0] ?? START[0];
    setLists(rest.length ? rest : START);
    setActiveId(next.id);
    setManage(false);
  };
  const goLive = (it: WishItem, b: Buy, p: Paid) => {
    setError("");
    return live.set(liveKey(list.id, it), plainName(it.name, it.kind), b, p).then(() => setSetting(null)).catch((e) => setError(friendly(e)));
  };

  /** What's behind a row's arrow: what it does, gems, rolls, how to craft it. */
  const notesOf = (it: WishItem, rest: string, first?: ReactNode, last?: ReactNode) => (
    <div className="twish-more">
      {first}
      {(it.what && it.what !== rest) && <p>{it.what}</p>}
      {(it.gems || it.gemList) && <WishGems gems={it.gems} list={it.gemList} ordered={it.gemsInOrder} poe2={p2} />}
      {it.rolls && <ul className="wish-rolls">{it.rolls.map((r, i) => <li key={i}>{r}</li>)}</ul>}
      {it.how && <><b>How to craft it</b><ol>{it.how.map(([icon, text], i) => <li key={i}><ItemIcon name={icon} base={icon} size={20} /> <span>{text}</span></li>)}</ol></>}
      {it.warn && <p className="wish-warn">{it.warn}</p>}
      {it.note && <p className="muted">{it.note}</p>}
      {last}
    </div>);
  const row = (it: WishItem) => {
    const n = keys(it).length;
    const got = keys(it).filter((_, i) => isOn(it, i)).length;
    const buys = siteBuys(it), exs = p2 ? buysOf(it).filter((b) => b.ex) : [], can = it.gear ? [] : liveBuys(buys);
    const t = tabOf(it);
    const done = got === n;
    /** Had already: the box, and the copy behind it when it's on Resell. */
    const autoKey = keys(it).filter((_, i) => isAuto(it, i)).at(-1);
    const ask = keys(it).indexOf(asking ?? "");
    const lv = wishLevel(it, p2), [nm, full] = splitName(it.name, it.kind);
    // "Level 9 · Two-handed sword, from 9 to the end" says 9 twice.
    const rest = lv.n != null ? full.replace(new RegExp(`,? from ${lv.n}( to the end)?(?= ·|$)`), "") : full;
    const lk = liveKey(list.id, it), on = live.lives.find((l) => l.key === lk);
    const own = list.extra.includes(it);
    const canLive = can.length > 0 && (got < n || !!on);
    const had = keys(it).map((k) => ({ k, b: bought.find((b) => !b.sold && b.also?.some((a) => a.list === list.id && a.tick === k)) })).find((x): x is { k: string; b: Bought } => !!x.b);
    const have = done && (!!autoKey || !!had);
    const extra = hasMore(it) || own || have;
    const open = !!more[it.id] && extra;
    const flip = () => setMore((m) => ({ ...m, [it.id]: !m[it.id] }));
    const boxes = (
      <span className={`twish-boxes ${n > 3 ? "many" : ""}`}>
        {keys(it).map((key, i) => (
          <button key={key} className={`wish-box ${isOn(it, i) ? "on" : ""} ${fromStash(it, i) ? "stash" : ""}`} onClick={() => tick(it, i)}
            title={fromStash(it, i) ? "Found in your stash by the last scan" : isOn(it, i) ? "Got it (click to untick)" : "Tick when you have it"}
            aria-label={`${it.md ? plain(it.name) : it.name}${n > 1 ? ` ${i + 1}` : ""}`}>{isOn(it, i) ? "✓" : ""}</button>
        ))}
      </span>);
    if (it.md) {
      const can = hasMore(it) || !!it.what;
      const gemPic = it.gems?.[0] && gemArt(it.gems[0].skill, p2);
      return (
        <div key={it.id} className={`twish-item ${got === n ? "done" : ""}`}>
          <div className={`twish-row twish-step ${can ? "can" : ""}`} onClick={(e) => { if (can && !(e.target as HTMLElement).closest("button")) flip(); }}>
            {boxes}{it.icon ? <ItemIcon name={it.icon} base={it.icon} size={24} /> : gemPic && <img className="twish-gempic" src={gemPic} alt="" loading="lazy" />}
            <span className="twish-text wish-md"><span><Md text={it.name} /></span></span>
            {can && <button className="twish-b" aria-expanded={!!more[it.id]} aria-label={more[it.id] ? "Hide the notes" : "Show the notes"} title="More about it" onClick={flip}>{more[it.id] ? "▾" : "▸"}</button>}</div>
          {can && more[it.id] && notesOf(it, "")}
        </div>);
    }
    const tip = [it.name, it.what, buys.length ? (t ? "Its trade tab is open: click to go to it." : "Click to search the trade site for it in a new tab.") : exs.length ? "Cheaper on the Currency Exchange in game than on the trade site." : ""].filter(Boolean).join("\n\n");
    const paid = keys(it).map(boughtFor).filter((b): b is Bought => !!b);
    const hadPaid = have ? had?.b ?? bought.find((b) => !b.sold && b.kind === "unique" && plainName(b.name, "unique").toLowerCase() === plainName(it.name, "unique").toLowerCase()) : undefined;
    const another = () => {
      if (had) setBought((bs) => untickBought(bs, list.id, had.k));
      else update((l) => ({ ...l, ticks: { ...l.ticks, [autoKey!]: true } }));
      setAsking(had?.k ?? autoKey!);
    };
    return (
      <div key={it.id} className={`twish-item ${got === n ? "done" : ""} ${t ? (t.key === tabs?.active ? "on" : "tabbed") : ""}`}>
        <div className={`twish-row ${buys.length || extra ? "can" : ""}`} onClick={(e) => { if ((e.target as HTMLElement).closest("button, input")) return; if (done && !t && extra) flip(); else if (buys.length) go(it); else if (extra) flip(); }} title={tip}>
          {boxes}
          <ItemPic src={it.art} name={it.icon} base={it.icon} size={done ? 24 : 40} />
          <span className="twish-text">
            <span className={`twish-nm ${KIND_CLASS[it.kind]}`}>{nm}{n > 1 && ` × ${n}`}</span>
            {!done && (rest || it.what) && <span className="twish-what"><LevelTag {...lv} dot />{rest || it.what}</span>}
            {!done && buys.length > (exs.length ? 0 : 1) && <span className="twish-buys">{buys.map((b, i) => (
              <button key={i} className="link small" title={`A new tab: ${b.label}`} onClick={() => go(it, b)}>{b.label}</button>))}</span>}
            {!done && exs.length > 0 && <span className="twish-ex">Buy on the Currency Exchange in game{exs.length > 1 || buys.length ? `: ${exs.map((b) => b.label).join(", ")}` : ""}</span>}
            {canLive && !done && !on && <button className={`twish-b twish-live-b ${setting === lk ? "live" : ""}`} aria-expanded={setting === lk} title="Live search: say the most you'd pay, and a box pops up over the game with a sound when one is listed for that"
              onClick={() => { setError(""); setSetting(setting === lk ? null : lk); }}>● Live search</button>}
          </span>
          <span className="twish-end">
            {!done && <Price it={it} live={liveOf(it)} poe2={p2} pending={false} bulk={!!buysOf(it)[0]?.ex} />}
            <span className="twish-btns">
              {extra && <button className="twish-b" aria-expanded={open} aria-label={open ? "Hide the notes" : "Show the notes"} title={it.how ? "How to craft it, and notes" : "More about it"} onClick={flip}>{open ? "▾" : "▸"}</button>}
              {done ? <span className="twish-state open" title={autoKey ? "Ticked for you: it's unsold on Resell, or ticked on another wishlist" : undefined}>{autoKey ? "have it" : "got"}</span> : t ? <span className="twish-state open">● tab</span> : buys.length ? <span className="twish-state buy">Buy</span> : exs.length ? <span className="twish-state" title="Buy it on the Currency Exchange in game">In game</span> : it.how ? <span className="twish-state">Craft</span> : null}
            </span>
          </span>
        </div>
        {on && <LiveLine on={on} onPrice={(n) => goLive(it, can.find((b) => JSON.stringify(tradeQuery(b, p2)) === JSON.stringify(on.query)) ?? can[0], { n, cur: on.cur })}
          onCur={() => { setError(""); setSetting(setting === lk ? null : lk); }} onOff={() => { live.off([lk]); setSetting(null); }} />}
        {setting === lk && can.length > 0 && <LiveAsk on={on} buys={can} poe2={p2} start={startPrice(on, liveOf(it), it, rates, p2)} error={error}
          onSave={(b, p) => goLive(it, b, p)} onOff={() => { live.off([lk]); setSetting(null); }} />}
        {open && notesOf(it, rest, null,
          <>{have && <p className="muted">{hadPaid ? <>The one you already have: paid {tidy(hadPaid.paid.n)}<CurrencyIcon id={hadPaid.paid.cur} /></> : "Ticked on another wishlist."}{" "}
            <button className="link small" title="Leaves that one as it is, and asks what you paid for this one" onClick={another}>I bought another</button></p>}
          {done && buys.length > 0 && <button className="link small" onClick={() => go(it)}>Search the trade site anyway</button>}{" "}
          {own && <button className="link small" onClick={() => update((l) => ({ ...l, extra: l.extra.filter((x) => x.id !== it.id) }))}>Take it off the list</button>}</>)}
        {paid.length > 0 && open && <div className="twish-more"><button className="link small" title="Kept on the Resell page (Money), with what it sells for now" onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "resell" }))}>
          Paid {paid.slice(0, 3).map((b, i) => <span key={b.id}>{i > 0 && ", "}{tidy(b.paid.n)}<CurrencyIcon id={b.paid.cur} /></span>)}{paid.length > 3 && " …"} · in Resell</button></div>}
        {ask >= 0 && <PaidAsk live={liveOf(it)} poe2={p2} rates={rates} guideDiv={it.div} onSave={(pd) => record(it, keys(it)[ask], pd)} onSkip={() => setAsking(null)} />}
      </div>
    );
  };
  // One stage open at a time: the one you picked, else the first with something left to get.
  const isPlan = (p: WishPhase) => p.title === "The plan" || /^Other ways/.test(p.title);
  const withRows = phases.filter((p) => allItems([p]).length > 0);
  const openId = withRows.length === 1 ? withRows[0].id : stage.picked !== undefined && (stage.picked === "" || phases.some((p) => p.id === stage.picked)) ? stage.picked
    : (withRows.find((p) => { const c = count(allItems([p])); return !isPlan(p) && c.done < c.all; }) ?? withRows[0])?.id;
  const hasGems = phases.some((p) => stageGems(p).length > 0), gemsOn = hasGems && view === "gems";
  /** The money line is about the stage you're looking at: "736 divines left" says nothing about what to buy now. */
  const nowAt = guide?.numbered ? phases.find((p) => p.id === openId && !isPlan(p)) : undefined;
  const part = nowAt ? count(allItems([nowAt])) : total;
  const pct = priced && w && part.left > 0 ? Math.min(100, (100 * w.now) / part.left) : part.all ? (100 * part.done) / part.all : 0;
  const days = w && part.left > w.now && w.perDay && w.perDay > 0.5 ? Math.ceil((part.left - w.now) / w.perDay) : null;
  // "What did you pay?" under the last item you ticked: not folded away before you answer.
  const askIn = (l: WishItem[]) => !!asking && l.some((it) => keys(it).includes(asking));

  return (
    <div className="twish-pane" style={hidden ? { display: "none" } : undefined} aria-label="Wishlist">
      <div className="twish-head">
        <div className="twish-top">
          <select className="twish-pick" value={list.id} aria-label="Which wishlist" onChange={(e) => { setActiveId(e.target.value); setAsking(null); setSetting(null); setAdding(false); }}>
            {shown.map((l) => <option key={l.id} value={l.id}>{l.name}{isOld(l) ? ` (${leagueOf(l)})` : ""}</option>)}
          </select>
          <button className={manage ? "on" : ""} aria-expanded={manage} aria-label="New list, rename, delete" title="New list, rename, delete" onClick={() => setManage(!manage)}>⋯</button>
          <button className={adding ? "on" : ""} aria-expanded={adding} aria-label="Add an item" title="Add an item to this list" onClick={() => setAdding(!adding)}>+</button>
        </div>
        {manage && <Manage key={list.id} list={list} poe2={p2} old={old.length} showOld={showOld} setShowOld={setShowOld} scanTime={scanTime}
          rename={(name) => update((l) => ({ ...l, name }))} newList={(g) => { newList(g); setManage(false); }} clear={() => update((l) => ({ ...l, ticks: {} }))} drop={drop} />}
        {hasGems && <div className="seg twish-views">{(["items", "gems"] as const).map((v) => <button key={v} className={gemsOn === (v === "gems") ? "on" : ""} aria-pressed={gemsOn === (v === "gems")} onClick={() => setView(v)}>{v === "gems" ? "Gems" : "Things to buy"}</button>)}</div>}
        {!gemsOn && <><div className="muted small" title={nowAt ? `The whole list: ${total.done} of ${total.all} got, about ${fmt(total.left)} divines left` : undefined}>{nowAt && <>{nowAt.title}: </>}{part.done} of {part.all} got{priced && part.left > 0 ? <> · about <b>{fmt(part.left)}</b><CurrencyIcon id="divine" size={14} /> left</> : null}
          {priced && w && part.left > 0 && <span title={`Your stash worth, from the scan ${since(w.when * 1000)}${days ? `. At your last 3 days' farming, about ${days} days to go` : ""}`}>
            {" · "}{part.left <= w.now ? <span className="wish-ok">you can afford it</span> : <>you have {fmt(w.now)}<CurrencyIcon id="divine" size={14} /></>}</span>}</div>
        {total.all > 0 && <div className="twish-bar"><i style={{ width: `${pct}%` }} /></div>}
        {canPrice && <div className="muted small">{checking ? <>Checking prices: {checking.done} of {checking.all} <button className="link small" onClick={() => { run.current++; setChecking(null); }}>Stop</button></>
          : <>{Number.isFinite(pricedAt) ? <>Prices from {since(pricedAt)}</> : <>{guide ? "Prices from the guide" : "Prices not checked yet"}</>} · <button className="link small" onClick={check}
            title="Asks the trade site what each item goes for, slowly, so your Ctrl+D price checks keep working">Check now</button></>}</div>}</>}
      </div>
      <div className="twish-body">
        {adding && <AddItem poe2={p2} rates={rates} onCancel={() => setAdding(false)} onAdd={(it, max) => {
          update((l) => ({ ...l, extra: [...l.extra, it] }));
          setAdding(false);
          const b = liveBuys(buysOf(it))[0];
          if (max && b) goLive(it, b, max).catch(() => {});
        }} />}
        {error && !setting && <div className="error small">{error}</div>}
        {live.lives.filter((l) => l.key.startsWith(ASKED)).map((l) => (
          <div key={l.key} className="twish-item">
            <div className="twish-row"><ItemIcon name={l.name} size={24} /><span className="twish-text"><span className="twish-nm">{l.name}</span>
              <span className="twish-what">Asked for in a chat with Claude</span></span></div>
            <span className="twish-on" title={HOW[l.how]}>● Watching, up to {l.n}<CurrencyIcon id={l.cur} />
              <button className="twish-b" aria-label={`Stop watching ${l.name}`} onClick={() => live.off([l.key])}>Stop</button></span>
          </div>))}
        {gemsOn && <WishGemsView phases={phases} openId={openId} pick={stage.pick} poe2={p2} />}
        {!gemsOn && guide && (guide.intro || guide.introLines) && <Notes k={`${list.id}:intro`} title="About this list" folds={folds}>
          {guide.intro && <p>{guide.intro}</p>}
          {guide.introLines?.map((l, i) => <Line key={i} text={l} />)}
          {guide.source && <p className="muted">{guide.source}</p>}
        </Notes>}
        {!gemsOn && phases.map((p, pi) => {
          const its = allItems([p]);
          const notes = !!(p.note || p.notes || p.after || p.groups.some((g) => g.notes));
          if (!its.length && !notes) return null;
          const c = count(its), pDone = its.length > 0 && c.done === c.all;
          const k = foldKey(list.id, p.id);
          const isOpen = openId === p.id || askIn(its);
          const no = guide?.numbered && p.id !== OWN_PHASE && !isPlan(p) ? phases.slice(0, pi + 1).filter((x) => !isPlan(x)).length : null;
          return (
            <section key={p.id} className="twish-phase">
              <button className={`twish-ph ${isOpen ? "on" : ""} ${pDone ? "done" : ""}`} aria-expanded={isOpen} onClick={() => { setAsking(null); stage.pick(isOpen ? "" : p.id); }}>
                <i>{pDone ? "✓" : p.title === "The plan" ? "★" : no ?? (isOpen ? "▾" : "▸")}</i>
                <span className="twish-ph-name">{p.title}{p.sub && <small>{p.sub}</small>}</span>
                {c.all > 0 && <span className="twish-ph-n">{c.done}/{c.all}</span>}
              </button>
              {isOpen && <>
                {p.level && <p className="twish-level small"><span className="wish-tag gold">Level {levelPending ? "…" : p.level.level}</span>
                  <span className="muted">{levelPending ? "reading the game's log…" : levelLine(p.level, guide?.classes)}</span></p>}
                {(p.note || p.notes || p.after) && <Notes k={`${k}:notes`} title="Notes" folds={folds}>
                  {p.note && <p>{p.note}</p>}{p.notes?.map((l, i) => <Line key={i} text={l} />)}{p.after && <p className="wish-after">{p.after}</p>}
                </Notes>}
                {p.groups.map((g, gi) => {
                  const buy = g.items.filter((it) => !it.md), gc = count(buy), gDone = gc.all > 0 && gc.done === gc.all;
                  if (!g.items.length && !g.notes && !g.name) return null;
                  const gk = foldKey(list.id, p.id, g.name), gOpen = !g.name || folds.isOpen(gk, gDone) || askIn(g.items);
                  return (
                    <div key={gi}>
                      {g.name && <button className="twish-group" aria-expanded={gOpen} onClick={() => folds.toggle(gk, gDone)}>
                        <span className="fold-caret">{gOpen ? "▾" : "▸"}</span><span className="fold-name">{plain(g.name)}</span>{gc.all > 0 && <span className="fold-n">{gc.done}/{gc.all}</span>}</button>}
                      {gOpen && g.notes && <Notes k={`${gk}:${gi}:notes`} title="Notes" folds={folds}>{g.notes.map((l, i) => <Line key={i} text={l} />)}</Notes>}
                      {gOpen && g.items.map(row)}
                    </div>
                  );
                })}
              </>}
            </section>
          );
        })}
        {!items.length && !adding && <div className="twish-none"><p className="muted small">Nothing on this list yet. Add anything you want, a Mageblood or a Headhunter, and Lodestone can watch the trade site for it at your price.</p>
          <button className="primary small" onClick={() => setAdding(true)}>+ Add an item</button></div>}
      </div>
    </div>
  );
}

/** The price a Live box starts with: the one it has, else what most sellers ask now, else the guide's. */
function startPrice(on: WishLive | undefined, lp: LivePrice | undefined, it: WishItem, rates: Rates, poe2: boolean): Paid | null {
  if (on) return { n: on.n, cur: on.cur };
  const r: Rates = lp?.divine ? lp : rates;
  const c = lp?.typical ?? (it.div > 0 && r.divine ? it.div * r.divine : null);
  if (c == null) return it.div > 0 ? { n: tidy(it.div), cur: "divine" } : null;
  const p = bestCur(c, r, poe2);
  return { n: tidy(p.n), cur: p.cur };
}

const num = (s: string) => { const v = parseFloat(s.replace(",", ".")); return Number.isFinite(v) && v > 0 ? v : null; };

/** A running live search on its row (25 Dec 2026, by voice: "we could just have a price box in there"): the price is typed
 *  right there (Enter, or click away), the orb opens the full box, Stop is one click. */
function LiveLine({ on, onPrice, onCur, onOff }: { on: WishLive; onPrice: (n: number) => Promise<unknown>; onCur: () => void; onOff: () => void }) {
  const [n, setN] = useState(String(on.n)), [saved, setSaved] = useState(false);
  useEffect(() => setN(String(on.n)), [on.n]);
  useEffect(() => { if (!saved) return; const t = window.setTimeout(() => setSaved(false), 1800); return () => clearTimeout(t); }, [saved]);
  const save = () => { const v = num(n); if (v == null) setN(String(on.n)); else if (v !== on.n) onPrice(v).then(() => setSaved(true)); };
  return (
    <span className="twish-on" title={HOW[on.how]}>● Watching, up to
      <input className="text" inputMode="decimal" value={n} aria-label="The most you'd pay" onFocus={(e) => e.target.select()} onChange={(e) => setN(e.target.value)} onBlur={save}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      <button className="twish-on-cur" title="Change the currency" aria-label="Change the currency" onClick={onCur}><CurrencyIcon id={on.cur} /></button>
      <button className="twish-b" onClick={onOff}>Stop</button>{saved && <span role="status">Saved</span>}
    </span>
  );
}

/** "Tell me when one is listed for … or less", under the row. */
function LiveAsk({ on, buys, poe2, start, error, onSave, onOff }: { on?: WishLive; buys: Buy[]; poe2: boolean; start: Paid | null; error: string;
  onSave: (b: Buy, p: Paid) => Promise<unknown>; onOff: () => void }) {
  const [n, setN] = useState(start ? String(start.n) : "");
  const [cur, setCur] = useState<Cur>(start?.cur ?? "divine");
  const was = on ? buys.findIndex((b) => JSON.stringify(tradeQuery(b, poe2)) === JSON.stringify(on.query)) : 0;
  const [which, setWhich] = useState(Math.max(0, was));
  const [busy, setBusy] = useState(false);
  const v = num(n);
  const save = () => { if (v == null || busy) return; setBusy(true); onSave(buys[which], { n: v, cur }).finally(() => setBusy(false)); };
  return (
    <div className="twish-live">
      <b>The most you'd pay</b>
      {buys.length > 1 && <select value={which} aria-label="Which search" onChange={(e) => setWhich(+e.target.value)}>{buys.map((b, i) => <option key={i} value={i}>{b.label}</option>)}</select>}
      <div className="twish-live-row">
        <input className="text" inputMode="decimal" value={n} autoFocus aria-label="The most you'd pay" onChange={(e) => setN(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
        <OrbPick cur={cur} onPick={setCur} poe2={poe2} />
      </div>
      <span className="muted small">{on ? HOW[on.how] : "One listed for that or less: a box over the game, with a sound."}</span>
      {error && <span className="error small">{error}</span>}
      <div className="twish-live-row">
        <button className="primary small" disabled={v == null || busy} onClick={save}>{on ? "Save" : "Go live"}</button>
        {on && <button className="small" onClick={onOff}>Stop</button>}
      </div>
    </div>
  );
}

/** Longer notes, folded until you open them (and remembered). */
function Notes({ k, title, folds, children }: { k: string; title: string; folds: ReturnType<typeof useFolds>; children: React.ReactNode }) {
  const open = folds.isOpen(k, true);
  return (
    <div className="twish-notes">
      <button className="link small" aria-expanded={open} onClick={() => folds.toggle(k, true)}>{open ? "▾" : "▸"} {title}</button>
      {open && <div className="wish-notes">{children}</div>}
    </div>
  );
}

/** ⋯: a new list (empty or from a guide), this list's name, clearing its ticks, deleting it, and older leagues' lists. */
function Manage({ list, poe2, old, showOld, setShowOld, scanTime, rename, newList, clear, drop }: { list: SavedList; poe2: boolean; old: number; showOld: boolean; setShowOld: (on: boolean) => void;
  scanTime: number; rename: (name: string) => void; newList: (g?: Guide) => void; clear: () => void; drop: () => void }) {
  const [sure, setSure] = useState<"clear" | "delete" | null>(null);
  return (
    <div className="twish-manage">
      <label className="muted small">Name <input className="text" value={list.name} onChange={(e) => rename(e.target.value)} /></label>
      <select value="" aria-label="New list" onChange={(e) => { const v = e.target.value; if (v) newList(v === "-" ? undefined : GUIDES.find((g) => g.id === v)); }}>
        <option value="" disabled>+ New list…</option>
        <option value="-">Empty list</option>
        {GUIDES.filter((g) => !!g.poe2 === poe2).map((g) => <option key={g.id} value={g.id}>From guide: {g.name}</option>)}
      </select>
      {sure === "clear" ? <div className="small">Clear every tick? <button className="danger small" onClick={() => { clear(); setSure(null); }}>Yes, clear</button> <button className="small" onClick={() => setSure(null)}>Keep them</button></div>
        : sure === "delete" ? <div className="small">Delete “{list.name}”? <button className="danger small" onClick={drop}>Yes, delete</button> <button className="small" onClick={() => setSure(null)}>Keep it</button></div>
        : <div className="twish-manage-links"><button className="link small" onClick={() => setSure("clear")}>Clear all ticks</button><button className="link small" onClick={() => setSure("delete")}>Delete this list</button></div>}
      {old > 0 && <button className="link small" title="Wishlists from leagues that have ended" onClick={() => setShowOld(!showOld)}>{showOld ? "Hide old leagues' lists" : `Show old leagues' lists (${old})`}</button>}
      {scanTime > 0 && <span className="muted small">A <span className="wish-stash">green tick</span>: your last stash scan found it ({since(scanTime * 1000)}).</span>}
    </div>
  );
}

/** Any item, picked as you type, with the most you'd pay and whether to watch the trade site for it. */
function AddItem({ poe2, rates, onAdd, onCancel }: { poe2: boolean; rates: Rates; onAdd: (it: WishItem, live: Paid | null) => void; onCancel: () => void }) {
  const [item, setItem] = useState<FoundItem | null>(null);
  const [n, setN] = useState("");
  const [cur, setCur] = useState<Cur>("divine");
  const [many, setMany] = useState(1);
  const [what, setWhat] = useState("");
  const [watch, setWatch] = useState(true);
  const v = num(n);
  // Currency is sold in bulk: no listings to watch.
  const canWatch = item?.kind !== "currency";
  const add = () => {
    if (!item) return;
    const name = item.name.trim(), max: Paid | null = v == null ? null : { n: v, cur };
    const chaos = max && max.cur !== "divine" ? chaosOf(max, rates) : null;
    const div = !max ? 0 : max.cur === "divine" ? max.n : chaos != null && rates.divine ? chaos / rates.divine : 0;
    onAdd({ id: `mine-${Date.now().toString(36)}`, icon: name, name, kind: item.kind, n: many > 1 ? many : undefined, cost: max ? `${fmt(max.n)}${SHORT[max.cur]}` : "", div,
      what: what.trim(), find: name.toLowerCase(), buy: [item.buy] }, watch && canWatch ? max : null);
  };
  return (
    <div className="twish-add">
      {/* The price box follows what the item sells in, until you've typed a price ("5" on a 3 exalted ring isn't 5 divines). */}
      <ItemFind small onPick={(i) => { setItem(i); if (i?.cur && !n) setCur(i.cur); }} />
      <span className="muted small">The most you'd pay</span>
      <div className="twish-live-row">
        <input className="text" inputMode="decimal" value={n} aria-label="The most you'd pay" placeholder="Any" onChange={(e) => setN(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        <OrbPick cur={cur} onPick={setCur} poe2={poe2} />
      </div>
      {canWatch && <label className="small twish-watch"><input type="checkbox" checked={watch} onChange={(e) => setWatch(e.target.checked)} /> Live: tell me when one is listed for that{v == null ? " (needs a price)" : ""}</label>}
      <input className="text twish-wide" placeholder="Note (which mods, which roll…)" value={what} onChange={(e) => setWhat(e.target.value)} />
      <div className="twish-live-row"><label className="muted small twish-many">How many <input className="text wish-n" type="number" min={1} max={20} value={many} onChange={(e) => setMany(Math.max(1, Math.min(20, +e.target.value || 1)))} /></label></div>
      <div className="twish-live-row"><button className="primary small" disabled={!item} onClick={add}>Add</button><button className="small" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}
