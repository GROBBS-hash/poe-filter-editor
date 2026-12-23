import { LevelTag, wishLevel } from "./LevelTag";
import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { foldKey, useFolds } from "./wishFold";
import { usePersist } from "./usePersist";
import { ItemIcon } from "./icons";
import { tradeUrl, type Buy, type WishItem } from "./wishlistGuides";
import { priceKeyOf, pricesKey, type LivePrice } from "./wishPrices";
import { claimBought, plainName, untickBought, ratesOf, resellKey, type Bought, type Paid } from "./resellStore";
import type { WealthView } from "./Wealth";
import type { LogChar } from "./forLevel";
import { tickLevelRow } from "./forLevel";
import { KIND_CLASS, PaidAsk, Price, START_POE1, START_POE2, allItems, buysOf, gemLevel, guideOf, hasLevelRows, keys, levelPhases, resellable, leagueKnown, useNewLists,
  type FindResult, type SavedList } from "./Wishlist";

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
function split(name: string): [string, string] {
  const i = name.indexOf(": ");
  return i > 0 ? [name.slice(0, i), name.slice(i + 2)] : [name, ""];
}

/** Group names can carry guide links and bold: the side list shows the words only. */
const plain = (md: string) => md.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").trim();

/** The wishlist down the side of the trade page (19 Dec 2026, he picked A of mockups/wishlist-trade.html: "integrate our
 *  wish list on the same page as the trade site so it's like a very easy swap"). The same lists and ticks as the
 *  Wishlist page. Click an item: its trade tab comes forward if it's open, or opens. Prices are the ones the Wishlist
 *  page last checked (this side list never asks the trade site itself: that limit is shared with Ctrl+D).
 *  Since step 4 of the trade helper it is the first tab of TradeSide (hidden, not unmounted, on the other tabs). */
export default function TradeWish({ game, tabs, hidden }: { game: "Poe1" | "Poe2"; tabs: TradeTabsState | null; hidden?: boolean }) {
  const p2 = game === "Poe2";
  const sfx = p2 ? ".poe2" : "";
  const START = p2 ? START_POE2 : START_POE1;
  const [lists, setLists] = usePersist<SavedList[]>(`wishlists${sfx}`, START);
  const [activeId, setActiveId] = usePersist<string>(`wishlist.active${sfx}`, START[0].id);
  useNewLists(p2, setLists, setActiveId);
  const [wealth, setWealth] = useState<WealthView | null>(null);
  useEffect(() => {
    const load = () => { invoke<WealthView>("wealth_get").then(setWealth).catch(() => {}); };
    load();
    const un = ["prices-updated", "game-changed"].map((e) => listen(e, load));
    return () => un.forEach((u) => u.then((f) => f()).catch(() => {}));
  }, []);
  const leagueOf = (l: SavedList) => l.league ?? guideOf(l)?.league;
  const isOld = (l: SavedList) => leagueKnown(wealth?.league, p2) && !!leagueOf(l) && leagueOf(l) !== wealth?.league;
  const shown = lists.filter((l) => !isOld(l) || l.id === activeId);
  const list = lists.find((l) => l.id === activeId) ?? shown[0] ?? lists[0];

  // Rows that follow your level need the game's log, like on the Wishlist page.
  const [chars, setChars] = useState<LogChar[] | null>(null);
  const wantsLevel = !!list && !!guideOf(list)?.phases.some(hasLevelRows);
  useEffect(() => {
    if (!wantsLevel) return;
    let live = true;
    const load = () => invoke<LogChar[]>("log_characters").then((c) => { if (live) setChars(c); }).catch(() => { if (live) setChars((c) => c ?? []); });
    load();
    const un = listen("char-level", load);
    return () => { live = false; un.then((f) => f()).catch(() => {}); };
  }, [wantsLevel]);
  const phases = useMemo(() => (list ? levelPhases(list, chars) : []), [list, chars]);
  const items = useMemo(() => allItems(phases), [phases]);

  // What the last stash scan saw (local, no network), so the ticks match the Wishlist page.
  const [found, setFound] = useState<Record<string, number>>({});
  useEffect(() => {
    let live = true;
    (async () => {
      const out: Record<string, number> = {};
      for (const it of items) {
        if (!it.find) continue;
        try {
          const r = await invoke<FindResult>("wealth_find", { query: it.find });
          const hits = it.level ? r.hits.filter((h) => gemLevel(h) >= it.level!) : r.hits;
          if (hits.length) out[it.id] = hits.length;
        } catch { /* no scan yet */ }
      }
      if (live) setFound(out);
    })();
    return () => { live = false; };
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

  // The items still to get, for the trade page itself: listings that meet one get a gold edge (trade_helper.rs).
  useEffect(() => {
    if (!list) return;
    const wishes = items
      .filter((it) => !it.md && keys(it).some((k, i) => !(list.ticks[k] || (found[it.id] ?? 0) > i)))
      .map((it) => ({ name: plainName(it.name, it.kind), id: it.id, list: list.id, art: it.art ?? null, icon: it.icon || null, q: buysOf(it).filter((b) => b.q && !b.ex).map((b) => b.q) }))
      .filter((w) => w.q.length > 0);
    invoke("trade_helper_wishes", { poe2: p2, wishes }).catch(() => {});
  }, [items, list, found, p2]);

  const [prices] = usePersist<Record<string, LivePrice>>(pricesKey(p2), {});
  const league = wealth?.league || (list && guideOf(list)?.league) || "Standard";
  const liveOf = (it: WishItem) => { const k = priceKeyOf(it.md ? undefined : buysOf(it)[0], league, p2); return k ? prices[k] : undefined; };
  const [bought, setBought] = usePersist<Bought[]>(resellKey(p2), []);
  const [asking, setAsking] = useState<string | null>(null);
  const folds = useFolds();

  if (!list) return null;
  const update = (f: (l: SavedList) => SavedList) => setLists((ls) => ls.map((l) => (l.id === list.id ? f(l) : l)));
  const isOn = (it: WishItem, i: number) => !!list.ticks[keys(it)[i]] || (found[it.id] ?? 0) > i;
  const fromStash = (it: WishItem, i: number) => !list.ticks[keys(it)[i]] && (found[it.id] ?? 0) > i;
  const boughtFor = (k: string) => bought.find((b) => b.list === list.id && b.tick === k && !b.sold);
  // Same as the Wishlist page: ticking something you bought asks what you paid, for the Resell page.
  const tick = (it: WishItem, i: number) => {
    const k = keys(it)[i], on = !list.ticks[k];
    if (on && resellable(it) && !fromStash(it, i) && !boughtFor(k)) {
      const had = claimBought(bought, plainName(it.name, it.kind), { list: list.id, listName: list.name, tick: k });
      if (had) setBought(had); else setAsking(k);
    }
    if (!on) {
      if (asking === k) setAsking(null);
      setBought((bs) => untickBought(bs, list.id, k));
    }
    update((l) => ({ ...l, ticks: tickLevelRow(l.ticks, k) }));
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

  const tabOf = (it: WishItem) => tabs?.tabs.find((t) => t.key !== 0 && t.title === plainName(it.name, it.kind));
  /** The item's tab forward, or a new tab with its search (always here: this is the trade page). */
  const go = (it: WishItem, b?: Buy) => {
    const t = b ? undefined : tabOf(it);
    if (t) { invoke("webtool_tab_select", { key: t.key }).catch(() => {}); return; }
    const buy = b ?? buysOf(it)[0];
    if (!buy) return;
    tradeUrl(league, buy, p2).then((url) => invoke("webtool_tab_open", { url, title: plainName(it.name, it.kind), icon: it.art ?? null })).catch(() => {});
  };

  let done = 0, all = 0, left = 0;
  for (const it of items) keys(it).forEach((_, i) => { all++; if (isOn(it, i)) done++; else left += divOf(it); });
  const priced = items.some((it) => it.div > 0);

  return (
    <div className="twish-pane" style={hidden ? { display: "none" } : undefined} aria-label="Wishlist">
      <div className="twish-head">
        <select className="twish-pick" value={list.id} aria-label="Which wishlist" onChange={(e) => { setActiveId(e.target.value); setAsking(null); }}>
          {shown.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <div className="muted small">{done} of {all} got{priced && left > 0 ? <> · about {left < 10 ? left.toFixed(1) : Math.round(left)} div left</> : null}</div>
      </div>
      <div className="twish-body">
        {phases.map((p) => {
          const its = p.groups.flatMap((g) => g.items).filter((it) => !it.md);
          if (!its.length) return null;
          const pDone = its.every((it) => keys(it).every((_, i) => isOn(it, i)));
          const k = foldKey(list.id, p.id);
          // "What did you pay?" under the last item you ticked: not folded away before you answer.
          const askIn = (l: WishItem[]) => !!asking && l.some((it) => keys(it).includes(asking));
          const isOpen = folds.isOpen(k, pDone) || askIn(its);
          return (
            <section key={p.id} className="twish-phase">
              <button className="twish-ph" aria-expanded={isOpen} onClick={() => folds.toggle(k, pDone)}>
                <span className="twish-caret">{isOpen ? "▾" : "▸"}</span>
                <span className="twish-ph-name">{p.title}</span>
                <span className="muted small">{its.reduce((n, it) => n + keys(it).filter((_, i) => isOn(it, i)).length, 0)}/{its.reduce((n, it) => n + keys(it).length, 0)}</span>
              </button>
              {isOpen && p.groups.map((g, gi) => {
                const gi_ = g.items.filter((it) => !it.md);
                if (!gi_.length) return null;
                const gAll = gi_.reduce((n, it) => n + keys(it).length, 0), gGot = gi_.reduce((n, it) => n + keys(it).filter((_, i) => isOn(it, i)).length, 0);
                const gk = foldKey(list.id, p.id, g.name), gOpen = !g.name || folds.isOpen(gk, gGot === gAll) || askIn(gi_);
                return (
                  <div key={gi}>
                    {g.name && <button className="twish-group" aria-expanded={gOpen} onClick={() => folds.toggle(gk, gGot === gAll)}>
                      <span className="fold-caret">{gOpen ? "▾" : "▸"}</span><span className="fold-name">{plain(g.name)}</span><span className="fold-n">{gGot}/{gAll}</span></button>}
                    {gOpen && gi_.map((it) => {
                      const n = keys(it).length;
                      const got = keys(it).filter((_, i) => isOn(it, i)).length;
                      const buys = buysOf(it);
                      const t = tabOf(it);
                      const ask = keys(it).indexOf(asking ?? "");
                      const [nm, rest] = split(it.name);
                      const tip = [it.name, it.what, buys.length ? (t ? "Its trade tab is open: click to go to it." : "Click to search the trade site for it in a new tab.") : ""]
                        .filter(Boolean).join("\n\n");
                      return (
                        <div key={it.id} className={`twish-item ${got === n ? "done" : ""} ${t && t.key === tabs?.active ? "on" : ""}`}>
                          <div className={`twish-row ${buys.length ? "can" : ""}`} onClick={(e) => { if (!(e.target as HTMLElement).closest("button")) go(it); }}
                            title={tip}>
                            <span className="twish-boxes">
                              {keys(it).map((key, i) => (
                                <button key={key} className={`wish-box ${isOn(it, i) ? "on" : ""} ${fromStash(it, i) ? "stash" : ""}`} onClick={() => tick(it, i)}
                                  title={fromStash(it, i) ? "Found in your stash by the last scan" : isOn(it, i) ? "Got it (click to untick)" : "Tick when you have it"}
                                  aria-label={`${it.name}${n > 1 ? ` ${i + 1}` : ""}`}>{isOn(it, i) ? "✓" : ""}</button>
                              ))}
                            </span>
                            {it.art ? <img className="item-icon" src={it.art} alt="" width={32} height={32} loading="lazy" /> : <ItemIcon name={it.icon} base={it.icon} size={32} />}
                            <span className="twish-text">
                              <span className={`twish-nm ${KIND_CLASS[it.kind]}`}>{nm}</span>
                              {(rest || it.what) && <span className="twish-what"><LevelTag {...wishLevel(it, p2)} dot />{rest || it.what}</span>}
                              {buys.length > 1 && <span className="twish-buys">{buys.map((b, i) => (
                                <button key={i} className="link small" title={`A new tab: ${b.label}`} onClick={() => go(it, b)}>{b.label}</button>))}</span>}
                            </span>
                            <span className="twish-end">
                              <Price it={it} live={liveOf(it)} poe2={p2} pending={false} bulk={!!buys[0]?.ex} />
                              {got === n ? <span className="twish-state">✓ got</span>
                                : t ? <span className="twish-state open">● tab</span>
                                : buys.length ? <span className="twish-state buy">Buy</span> : null}
                            </span>
                          </div>
                          {ask >= 0 && <PaidAsk live={liveOf(it)} poe2={p2} rates={rates} guideDiv={it.div} onSave={(pd) => record(it, keys(it)[ask], pd)} onSkip={() => setAsking(null)} />}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </section>
          );
        })}
        {items.every((it) => it.md) && <p className="muted small">Nothing to buy on this list.</p>}
      </div>
      <button className="link small twish-all" onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "wishlist" }))}>The whole list, with notes and prices →</button>
    </div>
  );
}
