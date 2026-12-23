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

/** Wishlist (30 Nov 2026): checklists towards the next build, a craft or a purchase. Each list is a goal; a list made
 *  from a guide keeps the guide's phases and craft steps. A savings bar on top compares your stash worth with what is
 *  left to buy, and items a stash scan finds tick themselves. Kept on this PC (localStorage), no game files touched. */

export type SavedList = {
  id: string;
  name: string;
  /** Made from this guide (its items come from wishlistGuides.ts). */
  guide?: string;
  /** Items you added yourself. */
  extra: WishItem[];
  /** Ticked boxes: "itemId" or "itemId#2" for the second of several. */
  ticks: Record<string, boolean>;
  /** The league it was made in (lists from an older league hide until you show old leagues; 11 Dec). */
  league?: string;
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
const OWN_PHASE = "mine";

export const keys = (it: WishItem) => (it.n ? Array.from({ length: it.n }, (_, i) => `${it.id}#${i + 1}`) : [it.id]);
export const guideOf = (l: SavedList): Guide | undefined => GUIDES.find((g) => g.id === l.guide);
function phasesOf(l: SavedList): WishPhase[] {
  const g = guideOf(l);
  const own: WishPhase[] = l.extra.length || !g
    ? [{ id: OWN_PHASE, title: g ? "My additions" : "To get", sub: g ? "Things you added" : "", base: !g, groups: [{ items: l.extra }] }] : [];
  return [...(g?.phases ?? []), ...own];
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
];

/** Whether the league the app gave is really this game's. Just after a start it's "Standard" (prices not loaded yet), or
 *  the other game's while you switch: every list looked old then, and the page jumped to the empty "My wishlist" (22 Dec 2026). */
export const leagueKnown = (league: string | undefined, p2: boolean) =>
  !!league && league !== "Standard" && !GUIDES.some((g) => !!g.poe2 !== p2 && g.league === league);

/** Built-in lists added after you first opened the Wishlist appear once and open (one you delete stays deleted). Also
 *  run by the trade page's side list (22 Dec 2026: Radiant Grief was only under "+ New list": "why is there no wishlist?"). */
export function useNewLists(p2: boolean, setLists: (f: (ls: SavedList[]) => SavedList[]) => void, setActiveId: (id: string) => void) {
  const START = p2 ? START_POE2 : START_POE1;
  const [offered, setOffered] = usePersist<string[]>(`wishlist.offered${p2 ? ".poe2" : ""}`, p2 ? ["mine"] : ["sebk-fireball", "mastert-tendrils"]);
  useEffect(() => {
    const fresh = START.filter((s) => !offered.includes(s.id));
    if (!fresh.length) return;
    setLists((ls) => [...ls, ...fresh.filter((s) => !ls.some((l) => l.id === s.id))]);
    setActiveId(fresh[fresh.length - 1].id);
    setOffered([...offered, ...fresh.map((s) => s.id)]);
  }, [offered]); // eslint-disable-line react-hooks/exhaustive-deps
}

export default function Wishlist({ game = "Poe1" }: { game?: "Poe1" | "Poe2" }) {
  // Each game keeps its own lists (7 Dec).
  const p2 = game === "Poe2";
  const sfx = p2 ? ".poe2" : "";
  const START = p2 ? START_POE2 : START_POE1;
  const [lists, setLists] = usePersist<SavedList[]>(`wishlists${sfx}`, START);
  const [activeId, setActiveId] = usePersist<string>(`wishlist.active${sfx}`, START[0].id);
  useNewLists(p2, setLists, setActiveId);
  // A merged list's ticks move to the list it went into, then the old one goes.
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
    if (was?.guide && MERGED[was.guide]) setActiveId(lists.find((l) => l.guide === MERGED[was.guide!])?.id ?? START[0].id);
  }, [lists, activeId, setLists, setActiveId]);
  // Ky's list had a row for every two levels (18 Dec); one row per slot follows your level now (19 Dec): old ticks go.
  useEffect(() => {
    if (!lists.some((l) => dropOldLevelTicks(l.ticks))) return;
    setLists((ls) => ls.map((l) => { const t = dropOldLevelTicks(l.ticks); return t ? { ...l, ticks: t } : l; }));
  }, [lists, setLists]);
  // Characters from the game's log (newest level-up first), for rows that follow your level; again on every level-up.
  const [chars, setChars] = useState<LogChar[] | null>(null);
  const wantsLevel = lists.some((l) => guideOf(l)?.phases.some(hasLevelRows));
  useEffect(() => {
    if (!wantsLevel) return;
    let live = true;
    const load = () => invoke<LogChar[]>("log_characters").then((c) => { if (live) setChars(c); }).catch(() => { if (live) setChars((c) => c ?? []); });
    load();
    const un = listen("char-level", load);
    return () => { live = false; un.then((f) => f()).catch(() => {}); };
  }, [wantsLevel]);
  const list = lists.find((l) => l.id === activeId) ?? lists[0];
  const [wealth, setWealth] = useState<WealthView | null>(null);
  const [found, setFound] = useState<Record<string, number>>({});
  const [scanTime, setScanTime] = useState(0);
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<"clear" | "delete" | null>(null);

  useEffect(() => {
    const load = () => { invoke<WealthView>("wealth_get").then(setWealth).catch(() => {}); };
    load();
    const un = ["prices-updated", "game-changed"].map((e) => listen(e, load));
    return () => un.forEach((u) => u.then((f) => f()).catch(() => {}));
  }, []);
  // Lists from an older league (11 Dec, PoE 2 1.0: "get rid of the wish lists and the builds for old leagues unless we
  // click back to them"): hidden behind "Old leagues" until you show them. Your own lists without a league stay.
  const [showOld, setShowOld] = useState(false);
  const leagueOf = (l: SavedList) => l.league ?? guideOf(l)?.league;
  const isOld = (l: SavedList) => leagueKnown(wealth?.league, p2) && !!leagueOf(l) && leagueOf(l) !== wealth?.league;
  const old = lists.filter(isOld);
  useEffect(() => {
    // Only to a list of the league you're in: never to the empty one because the app gave another game's league.
    if (!showOld && list && isOld(list)) { const now = lists.find((l) => leagueOf(l) === wealth?.league); if (now) setActiveId(now.id); }
  }, [wealth?.league, showOld, list?.id]);

  const phases = useMemo(() => (list ? levelPhases(list, chars) : []), [list, chars]);
  /** Still reading the log for a list with level rows: its searches aren't for your level yet. */
  const levelPending = chars === null && phases.some(hasLevelRows);
  const items = useMemo(() => allItems(phases), [phases]);

  // What the last stash scan saw of each item (local search of the saved scan, no network).
  useEffect(() => {
    let live = true;
    (async () => {
      const out: Record<string, number> = {};
      let t = 0;
      for (const it of items) {
        if (!it.find) continue;
        try {
          const r = await invoke<FindResult>("wealth_find", { query: it.find });
          t = r.time;
          const hits = it.level ? r.hits.filter((h) => gemLevel(h) >= it.level!) : r.hits;
          if (hits.length) out[it.id] = hits.length;
        } catch { /* no scan yet */ }
      }
      if (live) { setFound(out); setScanTime(t); }
    })();
    return () => { live = false; };
  }, [items]);

  // Live prices (17 Dec 2026, "show what they actually cost so we know if we can afford them"): each item's Buy search,
  // one at a time, only while this page is open and only when the trade site's limits leave room for your Ctrl+D checks.
  const [prices, setPrices] = usePersist<Record<string, LivePrice>>(pricesKey(p2), {});
  const league = wealth?.league || (list && guideOf(list)?.league) || "Standard";
  const priceKey = (it: WishItem) => priceKeyOf(it.md ? undefined : buysOf(it)[0], league, p2);
  const [checking, setChecking] = useState<{ done: number; all: number } | null>(null);
  const [recheck, setRecheck] = useState(0);
  /** Ticked when the queue starts (an item you tick later doesn't need its price any more). */
  const isOnNow = (it: WishItem, i: number) => !!list?.ticks[keys(it)[i]] || (found[it.id] ?? 0) > i;
  useEffect(() => {
    if (!list || !wealth || levelPending) return;
    let live = true;
    const seen = new Set<string>();
    const queue = items.filter((it) => {
      const k = priceKey(it);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      const have = prices[k];
      return !keys(it).every((_, i) => isOnNow(it, i)) && (!have || Date.now() - have.at > PRICE_AGE);
    });
    if (!queue.length) { setChecking(null); return; }
    (async () => {
      await runPriceQueue(queue.map((it) => ({ key: priceKey(it)!, b: buysOf(it)[0] })), league, p2, () => live,
        (k, lp) => setPrices((p) => ({ ...p, [k]: lp })), (done, all) => setChecking({ done, all }));
      if (live) setChecking(null);
    })();
    return () => { live = false; };
    // Not again on every level-up (19 Dec: the trade site's limit is shared with your Ctrl+D): "Check again now" does.
  }, [list?.id, wealth?.league, recheck, levelPending]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bought to resell (17 Dec 2026, he picked mock-up A): ticking something you buy asks what you paid, under the row;
  // the Resell page (Money) keeps it with what it sells for now.
  const [bought, setBought] = usePersist<Bought[]>(resellKey(p2), []);
  const [asking, setAsking] = useState<string | null>(null);

  if (!list) return null;
  const update = (f: (l: SavedList) => SavedList) => setLists((ls) => ls.map((l) => (l.id === list.id ? f(l) : l)));
  /** A box is on if you ticked it, or the stash has that many. */
  const folds = useFolds();
  const isOn = (it: WishItem, i: number) => !!list.ticks[keys(it)[i]] || (found[it.id] ?? 0) > i;
  const fromStash = (it: WishItem, i: number) => !list.ticks[keys(it)[i]] && (found[it.id] ?? 0) > i;
  const toggle = (k: string) => update((l) => ({ ...l, ticks: tickLevelRow(l.ticks, k) }));
  /** What you paid for one box, while it's still to sell. */
  const boughtFor = (k: string) => bought.find((b) => b.list === list.id && b.tick === k && !b.sold);
  /** Ticking a box you buy asks what you paid; unticking takes it off the Resell page again (unless it's sold). */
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
    toggle(k);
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

  const liveOf = (it: WishItem) => { const k = priceKey(it); return k ? prices[k] : undefined; };
  /** One piece's price in divines: the trade site's now when known, else the guide's. */
  const divOf = (it: WishItem) => { const lp = liveOf(it); return lp?.typical != null && lp.divine ? lp.typical / lp.divine : it.div; };
  const count = (ps: WishPhase[]) => {
    let done = 0, all = 0, left = 0;
    for (const it of allItems(ps)) keys(it).forEach((_, i) => { all++; if (isOn(it, i)) done++; else left += divOf(it); });
    return { done, all, left };
  };
  const total = count(phases);
  // The goal: the baseline while it's unfinished, then the next unfinished phase.
  const base = phases.filter((p) => p.base);
  const baseLeft = count(base);
  const next = phases.find((p) => !p.base && count([p]).done < count([p]).all);
  const goal = base.length && baseLeft.done < baseLeft.all
    ? { label: guideOf(list) ? "the baseline" : "the whole list", ...baseLeft }
    : next ? { label: next.title, ...count(phases.slice(0, phases.indexOf(next) + 1)) } : null;
  const w = worth(wealth);
  /** A list with no prices (a markdown crafting guide): the bar counts pieces instead of divines. */
  const priced = items.some((it) => it.div > 0);
  /** Where to start when you're not new: each priced phase with what it and everything before it still costs
   *  (ticked and stash-found pieces left out). The furthest one your stash worth covers is the one to jump to. */
  const ladder: { p: WishPhase; cost: number; upTo: number }[] = [];
  if (priced) {
    let upTo = 0;
    for (const p of phases) {
      if (p.id === OWN_PHASE) continue;
      const c = count([p]);
      upTo += c.left;
      if (allItems([p]).some((it) => divOf(it) > 0)) ladder.push({ p, cost: c.left, upTo });
    }
  }
  const startAt = w ? [...ladder].reverse().find((s) => s.upTo <= w.now) : undefined;
  const jump = (id: string) => document.getElementById(`wish-ph-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const newList = (guide?: Guide) => {
    const id = `${guide?.id ?? "list"}-${Date.now().toString(36)}`;
    setLists((ls) => [...ls, { id, name: guide?.name ?? "New wishlist", guide: guide?.id, extra: [], ticks: {}, league: guide?.league ?? wealth?.league }]);
    setActiveId(id);
  };

  return (
    <div className="wish">
      <div className="wish-lists">
        {lists.filter((l) => showOld || !isOld(l)).map((l) => {
          const lk = l.id === list.id ? [] : allItems(levelPhases(l, chars)).flatMap(keys);
          const c = lk.filter((k) => l.ticks[k]).length;
          return (
            <button key={l.id} className={`wish-pill ${l.id === list.id ? "on" : ""}`} title={isOld(l) ? `From ${leagueOf(l)}, an older league` : undefined} onClick={() => { setActiveId(l.id); setConfirm(null); }}>
              {l.name}{isOld(l) && <span className="muted"> ({leagueOf(l)})</span>} <span className="muted">· {l.id === list.id ? `${total.done}/${total.all}` : `${c}/${lk.length}`}</span>
            </button>
          );
        })}
        <NewList onPick={newList} poe2={p2} />
        {old.length > 0 && <button className="link small" title="Wishlists from leagues that have ended" onClick={() => setShowOld(!showOld)}>{showOld ? "Hide old leagues" : `Old leagues (${old.length})`}</button>}
      </div>

      <div className="card wish-goal">
        <div className="wish-title">
          <input className="wish-name" value={list.name} aria-label="List name"
            onChange={(e) => update((l) => ({ ...l, name: e.target.value }))} />
        </div>
        {!priced ? <>
          <div className="muted">Steps done</div>
          <div className="wish-big">{total.done} / {total.all}</div>
          <div className="wish-bar"><i style={{ width: `${total.all ? (total.done / total.all) * 100 : 0}%` }} /></div>
        </> : goal ? <>
          <div className="muted">{w ? <>Saved towards {goal.label} (your stash worth)</> : <>Left to buy for {goal.label}</>}</div>
          <div className="wish-big">
            {w ? <>{fmt(w.now)} / {fmt(goal.left)}</> : <>{fmt(goal.left)}</>} <CurrencyIcon id="divine" size={34} />
          </div>
          <div className="wish-bar"><i style={{ width: `${w && goal.left > 0 ? Math.min(100, (w.now / goal.left) * 100) : goal.left <= 0 ? 100 : 0}%` }} /></div>
          <div className="muted wish-sub">
            {total.done} of {total.all} pieces done
            {w && goal.left > w.now && w.perDay && w.perDay > 0.5 && <> · at your last 3 days' farming, about {Math.ceil((goal.left - w.now) / w.perDay)} days to go</>}
            {w && goal.left <= w.now && goal.left > 0 && <> · <b className="wish-ok">you can afford the rest now</b></>}
            {!w && <> · scan your stash in Stash worth to see how close you are</>}
          </div>
        </> : <div className="wish-big wish-ok">All done!</div>}
        {ladder.length > 1 && w && (
          <div className="wish-start">
            <div className="wish-start-head">
              {startAt ? <>With about <b>{fmt(w.now)}<CurrencyIcon id="divine" /></b> you can go straight to <b>{startAt.p.title}</b>{startAt.p.sub && <span className="muted"> ({startAt.p.sub})</span>}: buy everything up to it in one go.</>
                : <>With about <b>{fmt(w.now)}<CurrencyIcon id="divine" /></b>, start at <b>{ladder[0].p.title}</b> and work down.</>}
            </div>
            <div className="wish-start-steps">
              {ladder.map((s) => {
                const ok = s.upTo <= w.now;
                return (
                  <button key={s.p.id} className={`wish-start-step ${ok ? "ok" : ""} ${s === startAt ? "here" : ""}`} onClick={() => jump(s.p.id)}
                    title={`${s.p.title}${s.p.sub ? ": " + s.p.sub : ""}`}>
                    <b>{s.p.title}</b>
                    <span>{s.cost > 0 ? <>{fmt(s.cost)}<CurrencyIcon id="divine" /></> : "done"}</span>
                    <span className="muted small">{s.upTo <= 0 ? "nothing left" : ok ? <>{fmt(s.upTo)}<CurrencyIcon id="divine" /> with earlier</> : <>{fmt(s.upTo - w.now)}<CurrencyIcon id="divine" /> short</>}</span>
                  </button>
                );
              })}
            </div>
            <div className="muted small">Each phase keeps the gear before it, so jumping ahead means buying the earlier phases too. Click a phase to go to it.</div>
          </div>
        )}
        {items.some((it) => priceKey(it)) && (
          <p className="muted small wish-live">
            {checking ? <>Checking prices on the trade site: {checking.done} of {checking.all}… (slowly, so your Ctrl+D price checks keep working)</>
              : <>Prices are what most sellers ask on the trade site (instant buyout; currency and soul cores from the bulk exchange), checked in the last {PRICE_AGE / 3600_000} hours.</>}
            {" "}{!checking && <button className="link small" onClick={() => {
              const mine = new Set(items.map(priceKey).filter(Boolean) as string[]);
              setPrices((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !mine.has(k))));
              setRecheck((n) => n + 1);
            }}>Check again now</button>}
          </p>
        )}
        {guideOf(list)?.intro && <p className="muted small wish-intro">{guideOf(list)!.intro}</p>}
        {guideOf(list)?.introLines && <div className="wish-intro wish-notes">{guideOf(list)!.introLines!.map((l, i) => <Line key={i} text={l} />)}</div>}
        {scanTime > 0 && <p className="muted small">Items with a <span className="wish-stash">green tick</span> were found by your last stash scan
          ({new Date(scanTime * 1000).toLocaleString()}). Scan again in Stash worth to update them.</p>}
      </div>

      {phases.map((p) => {
        const c = count([p]);
        return (
          <section key={p.id} id={`wish-ph-${p.id}`} className="wish-phase">
            <div className="wish-ph-head">
              <h3>{p.title}{p.sub && <span className="muted"> · {p.sub}</span>}</h3>
              {c.all > 0 && <span className="muted small">{c.done}/{c.all}</span>}
            </div>
            {p.level && <p className="wish-level small">
              <span className="wish-tag gold">Level {levelPending ? "…" : p.level.level}</span>
              <span className="muted">{levelPending ? "reading your level from the game's log…" : levelLine(p.level, guideOf(list)?.classes)}</span>
            </p>}
            {p.note && <p className="muted small">{p.note}</p>}
            {p.notes && <div className="wish-notes">{p.notes.map((l, i) => <Line key={i} text={l} />)}</div>}
            {p.groups.map((g, gi) => {
              const buy = g.items.filter((it) => !it.md), all = buy.reduce((n, it) => n + keys(it).length, 0), got = buy.reduce((n, it) => n + keys(it).filter((_, i) => isOn(it, i)).length, 0);
              // Only a part with things to get folds by itself, and not while it asks what you paid.
              const fk = foldKey(list.id, p.id, g.name), done = all > 0 && got === all;
              const open = !g.name || folds.isOpen(fk, done) || (!!asking && buy.some((it) => keys(it).includes(asking)));
              return (
              <div key={gi}>
                {g.name && <div className="wish-group fold" onClick={(e) => { if (!(e.target as HTMLElement).closest("a, button")) folds.toggle(fk, done); }}>
                  <button className="fold-caret" aria-expanded={open} aria-label={open ? "Hide this part" : "Show this part"} title={open ? "Hide this part" : "Show this part"} onClick={() => folds.toggle(fk, done)}>{open ? "▾" : "▸"}</button>
                  <span className="fold-name"><Md text={g.name} /></span>{all > 0 && <span className="fold-n">{got}/{all}</span>}</div>}
                {open && <>{g.notes && <div className="wish-notes">{g.notes.map((l, i) => <Line key={i} text={l} />)}</div>}
                {g.items.map((it) => (
                  <Row key={it.id} it={it} on={(i) => isOn(it, i)} stash={(i) => fromStash(it, i)} toggle={(i) => tick(it, i)}
                    found={found[it.id] ?? 0} league={league} poe2={p2} live={liveOf(it)} canPrice={!!priceKey(it)}
                    asking={keys(it).indexOf(asking ?? "")} paid={keys(it).map(boughtFor).filter((b): b is Bought => !!b)} rates={rates}
                    onPaid={(i, p) => record(it, keys(it)[i], p)} onSkip={() => setAsking(null)}
                    remove={p.id === OWN_PHASE ? () => update((l) => ({ ...l, extra: l.extra.filter((x) => x.id !== it.id) })) : undefined} />
                ))}</>}
              </div>
              );
            })}
            {p.id === OWN_PHASE && g_empty(p) && <p className="muted small">Nothing yet: add the first thing below.</p>}
            {p.after && <div className="wish-after">{p.after}</div>}
          </section>
        );
      })}

      {adding ? <AddItem onAdd={(it) => { update((l) => ({ ...l, extra: [...l.extra, it] })); setAdding(false); }} onCancel={() => setAdding(false)} />
        : <button onClick={() => setAdding(true)}>+ Add an item</button>}

      <div className="row wish-foot">
        {confirm === "clear" ? <>Clear every tick? <button className="danger" onClick={() => { update((l) => ({ ...l, ticks: {} })); setConfirm(null); }}>Yes, clear</button>
          <button onClick={() => setConfirm(null)}>Keep them</button></>
          : confirm === "delete" ? <>Delete "{list.name}"? <button className="danger" onClick={() => {
            const rest = lists.filter((l) => l.id !== list.id);
            setLists(rest.length ? rest : START); setActiveId((rest[0] ?? START[0]).id); setConfirm(null);
          }}>Yes, delete</button> <button onClick={() => setConfirm(null)}>Keep it</button></>
          : <><button className="link" onClick={() => setConfirm("clear")}>Clear all ticks</button>
            <button className="link" onClick={() => setConfirm("delete")}>Delete this list</button></>}
        {guideOf(list) && <span className="muted small">{guideOf(list)!.source}</span>}
      </div>
    </div>
  );
}
const g_empty = (p: WishPhase) => p.groups.every((g) => g.items.length === 0);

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

/** Ticking it means you bought it, so it's asked what you paid: gear with a price or a Buy search. Guide steps,
 *  currency and runes (used up, not sold on) aren't asked. */
export const resellable = (it: WishItem) => !it.md && it.kind !== "currency" && (buysOf(it).length > 0 || it.div > 0);

function Row({ it, on, stash, toggle, found, league, poe2, live, canPrice, remove, asking, paid, rates, onPaid, onSkip }: { it: WishItem; on: (i: number) => boolean;
  stash: (i: number) => boolean; toggle: (i: number) => void; found: number; league: string; poe2?: boolean; live?: LivePrice; canPrice?: boolean;
  remove?: () => void; asking: number; paid: Bought[]; rates: Rates; onPaid: (i: number, p: Paid) => void; onSkip: () => void }) {
  const [open, setOpen] = useState(false);
  const n = it.n ?? 1;
  const done = Array.from({ length: n }, (_, i) => on(i)).filter(Boolean).length;
  const all = done === n;
  const buys = buysOf(it);
  const paidTag = paid.length > 0 && (
    <button className="wish-tag green wish-paid-tag" title="Kept on the Resell page (Money), with what it sells for now. Click to open it."
      onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "resell" }))}>
      Paid {paid.slice(0, 3).map((b, i) => <span key={b.id}>{i > 0 && ", "}{tidy(b.paid.n)}<CurrencyIcon id={b.paid.cur} /></span>)}{paid.length > 3 && " …"} · in Resell
    </button>);
  return (
    <div className={`wish-item ${all ? "done" : ""} ${asking >= 0 ? "asking" : ""}`}>
      <div className="wish-row">
        <div className="wish-boxes">
          {Array.from({ length: n }, (_, i) => (
            <button key={i} className={`wish-box ${on(i) ? "on" : ""} ${stash(i) ? "stash" : ""}`} onClick={() => toggle(i)}
              title={stash(i) ? "Found in your stash by the last scan" : on(i) ? "Got it (click to untick)" : "Tick when you have it"}
              aria-label={`${it.name}${n > 1 ? ` ${i + 1}` : ""}`}>{on(i) ? "✓" : ""}</button>
          ))}
        </div>
        {it.art ? <img className="item-icon" src={it.art} alt="" width={34} height={34} loading="lazy" /> : it.md ? (it.icon ? <ItemIcon name={it.icon} base={it.icon} size={30} /> : <TextIcon text={it.name} />) : <ItemIcon name={it.icon} base={it.icon} size={34} />}
        <div className="wish-grow">
          <div className={it.md ? "wish-md" : `wish-nm ${KIND_CLASS[it.kind]}`}>{it.md ? <Md text={it.name} /> : it.name}{n > 1 && <span className="muted small"> {done} of {n}</span>}</div>
          {it.what && <div className="muted small">{it.what}</div>}
          {(it.gems || it.gemList) && <WishGems gems={it.gems} list={it.gemList} ordered={it.gemsInOrder} poe2={poe2} />}
          {it.rolls && <ul className="wish-rolls">{it.rolls.map((r, i) => <li key={i}>{r}</li>)}</ul>}
        </div>
        {poe2 && !it.md && <span className="wish-lv"><LevelTag {...wishLevel(it, true)} /></span>}
        {found > 0 ? <span className="wish-tag green" title="The last stash scan found this many">In your stash{found > 1 ? ` ×${found}` : ""}</span>
          : paidTag && (all || !buys.length) ? paidTag
          : buys.length ? <span className="wish-buys">{paidTag}{buys.map((b, i) => (
            <button key={i} className="wish-tag gold wish-buy" title={`Open the trade site: ${b.label}, instant buyout, ${b.sort ? "biggest first" : "cheapest first"}`}
              onClick={() => tradeUrl(league, b, poe2).then((url) => invoke("open_url", { url, title: plainName(it.name, it.kind), icon: it.art ?? null })).catch(() => {})}>Buy{buys.length > 1 ? ` ${b.label}` : ""} ↗</button>))}</span>
          : it.how && !it.md ? <span className="wish-tag blue">Craft</span> : null}
        {!it.md && <Price it={it} live={live} poe2={!!poe2} pending={!!canPrice && !live} bulk={!!buys[0]?.ex} />}
        {remove && <button className="link" title="Remove from the list" onClick={remove}>×</button>}
      </div>
      {asking >= 0 && <PaidAsk live={live} poe2={!!poe2} rates={rates} guideDiv={it.div} onSave={(p) => onPaid(asking, p)} onSkip={onSkip} />}
      {it.how && <>
        <button className="link small wish-how-btn" onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} How to craft it</button>
        {open && <div className="wish-how">
          <ol>{it.how.map(([icon, text], i) => <li key={i}><ItemIcon name={icon} base={icon} size={22} /> <span>{text}</span></li>)}</ol>
          {it.warn && <p className="wish-warn">{it.warn}</p>}
          {it.note && <p className="muted small">{it.note}</p>}
        </div>}
      </>}
      {!it.how && it.note && <p className="muted small wish-note">{it.note}</p>}
    </div>
  );
}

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
  const where = bulk ? "Bulk exchange, sellers online" : "Trade site, instant buyout";
  const when = live ? new Date(live.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  const guide = it.cost && it.cost !== "-" ? ` The guide said ${it.cost}.` : "";
  if (!live || live.err) return <span className="wish-price" title={live?.err ? `Couldn't check the trade site: ${live.err}` : pending ? "The guide's price: the trade site's comes in a moment" : "The guide's price"}><WithOrbs text={it.cost} /></span>;
  if (!live.total || live.typical == null) return <span className="wish-price wish-live-none" title={`${where}, ${when}: nobody is selling it right now.${guide}`}>none listed</span>;
  const m = money(live.typical, live, poe2);
  const low = live.low != null && live.low < live.typical * 0.9 ? ` The cheapest seller asks ${money(live.low, live, poe2).main} (could be a price fixer).` : "";
  return (
    <span className="wish-price wish-live-price" title={`${where}, ${when}: most sellers ask about ${m.main}${m.sub ? ` (${m.sub})` : ""}. ${live.total} ${bulk ? "sellers" : "listed"}.${low}${guide}`}>
      <span className="wish-price-main"><WithOrbs text={m.main} /></span>{m.sub && <span className="wish-price-sub"><WithOrbs text={m.sub} /></span>}
    </span>
  );
}

function NewList({ onPick, poe2 }: { onPick: (g?: Guide) => void; poe2?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="wish-pill" onClick={() => setOpen(true)}>+ New list</button>;
  return (
    <span className="wish-new">
      <button onClick={() => { onPick(); setOpen(false); }}>Empty list</button>
      {GUIDES.filter((g) => !!g.poe2 === !!poe2).map((g) => <button key={g.id} onClick={() => { onPick(g); setOpen(false); }}>From guide: {g.name}</button>)}
      <button className="link" onClick={() => setOpen(false)}>Cancel</button>
    </span>
  );
}

function AddItem({ onAdd, onCancel }: { onAdd: (it: WishItem) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [cost, setCost] = useState("");
  const [what, setWhat] = useState("");
  const [n, setN] = useState(1);
  const div = parseFloat(cost.replace(",", "."));
  const ok = name.trim().length > 0;
  const add = () => ok && onAdd({
    id: `mine-${Date.now().toString(36)}`, icon: name.trim(), name: name.trim(), kind: "rare", n: n > 1 ? n : undefined,
    cost: Number.isFinite(div) ? `~${fmt(div)}d` : cost.trim(), div: Number.isFinite(div) ? div : 0, what: what.trim(),
    find: name.trim().toLowerCase(),
  });
  return (
    <div className="card wish-add">
      <h3>Add an item</h3>
      <div className="row">
        <ItemIcon name={name.trim()} base={name.trim()} size={34} />
        <input className="text" style={{ flex: 2 }} placeholder="Item name, e.g. Mageblood" value={name} autoFocus
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <input className="text" style={{ flex: 1 }} placeholder="Cost in divines" value={cost} onChange={(e) => setCost(e.target.value)} />
        <label className="muted small">How many <input className="text wish-n" type="number" min={1} max={20} value={n}
          onChange={(e) => setN(Math.max(1, Math.min(20, +e.target.value || 1)))} /></label>
      </div>
      <input className="text" placeholder="Note (which mods, which roll…)" value={what} onChange={(e) => setWhat(e.target.value)} />
      <div className="row"><button className="primary" disabled={!ok} onClick={add}>Add</button><button onClick={onCancel}>Cancel</button>
        <span className="muted small">Its name is also used to spot it in your stash scans.</span></div>
    </div>
  );
}

/** **bold** and web links in a guide's line; links open in your browser. */
function Md({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/);
  return <>{parts.map((t, i) => t.startsWith("**") ? <b key={i}>{t.slice(2, -2)}</b>
    : /^https?:/.test(t) ? <button key={i} className="link wish-link" onClick={() => invoke("open_url", { url: t }).catch(() => {})}>{t.replace(/^https?:\/\/(www\.)?/, "")}</button>
    : t)}</>;
}
/** One note line: list markers become bullets or numbers. */
function Line({ text }: { text: string }) {
  const m = text.match(/^\s*(-|\d+\.)\s+(.*)$/);
  return <div className={m ? "wish-li" : "wish-p"}>{m && <span className="wish-mark">{m[1] === "-" ? "•" : m[1]}</span>}<span><Md text={m ? m[2] : text} /></span></div>;
}

/** Item names (6+ letters), longest first, per picture list: to find the item a guide line talks about. */
const NAMES = new WeakMap<Record<string, string>, string[]>();
function TextIcon({ text }: { text: string }) {
  const icons = useIcons();
  const hit = useMemo(() => {
    let names = NAMES.get(icons);
    if (!names) { names = Object.keys(icons).filter((k) => k.length >= 6).sort((a, b) => b.length - a.length); NAMES.set(icons, names); }
    const t = text.replace(/\*\*/g, "").toLowerCase();
    return names.find((n) => t.includes(n.toLowerCase())) ?? null;
  }, [icons, text]);
  return hit ? <ItemIcon name={hit} size={30} /> : <span className="wish-noicon" />;
}
