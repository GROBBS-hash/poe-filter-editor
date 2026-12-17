import { useEffect, useMemo, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { usePersist } from "./usePersist";
import { CurrencyIcon, ItemIcon, useIcons } from "./icons";
import { GUIDES, tradeQuery, tradeUrl, type Buy, type Guide, type Kind, type WishItem, type WishPhase } from "./wishlistGuides";
import type { WealthView, Snapshot } from "./Wealth";
import "./wishlist.css";

/** Wishlist (30 Nov 2026): checklists towards the next build, a craft or a purchase. Each list is a goal; a list made
 *  from a guide keeps the guide's phases and craft steps. A savings bar on top compares your stash worth with what is
 *  left to buy, and items a stash scan finds tick themselves. Kept on this PC (localStorage), no game files touched. */

type SavedList = {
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
type Found = { name: string; tab: string; mods?: string };
/** A gem's level: the first "Level: N" line (the requirement's level comes later). */
const gemLevel = (f: Found) => Number(/^Level: (\d+)/m.exec(f.mods ?? "")?.[1] ?? 0);
type FindResult = { items: number; time: number; hits: Found[] };

const START_POE1: SavedList[] = [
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

const keys = (it: WishItem) => (it.n ? Array.from({ length: it.n }, (_, i) => `${it.id}#${i + 1}`) : [it.id]);
const guideOf = (l: SavedList): Guide | undefined => GUIDES.find((g) => g.id === l.guide);
function phasesOf(l: SavedList): WishPhase[] {
  const g = guideOf(l);
  const own: WishPhase[] = l.extra.length || !g
    ? [{ id: OWN_PHASE, title: g ? "My additions" : "To get", sub: g ? "Things you added" : "", base: !g, groups: [{ items: l.extra }] }] : [];
  return [...(g?.phases ?? []), ...own];
}
const allItems = (ps: WishPhase[]) => ps.flatMap((p) => p.groups.flatMap((g) => g.items));
const fmt = (d: number) => (d >= 100 ? Math.round(d).toLocaleString() : d >= 10 ? d.toFixed(0) : d.toFixed(1).replace(/\.0$/, ""));

/** What an item costs on the trade site now (17 Dec 2026: the guide prices, from poe.ninja, were half the real ones).
 *  Money in chaos of that game; divine / exalted: chaos per one, to show it in the trade site's money. */
type LivePrice = { at: number; total?: number; low?: number; typical?: number; divine?: number; exalted?: number; err?: string };
/** Asked again after this long. */
const PRICE_AGE = 6 * 3600_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A price in the money the trade site shows it in: divines when it's a divine or more, chaos (and exalted, in PoE 2) under that. */
function money(c: number, lp: LivePrice, poe2: boolean): { main: string; sub?: string } {
  const div = lp.divine ?? 0, ex = lp.exalted ?? 0;
  if (div > 0 && c >= div) return { main: `${fmt(c / div)} div`, sub: `≈${fmt(c)} chaos` };
  if (!poe2 || c >= 1 || ex <= 0) return { main: `${fmt(c)} chaos`, sub: poe2 && ex > 0 ? `≈${fmt(c / ex)} ex` : undefined };
  return { main: `${fmt(c / ex)} ex` };
}

/** Money words in a price shown as the orb's picture: "5.5 div" → 5.5 [Divine Orb], "~22 chaos (~150 ex)" → ~22 [Chaos]
 *  (~150 [Exalted]) (17 Dec 2026, "we want to see the item icon, we want to see the cost icon"). Works on the trade
 *  site's prices and on the guide's own wording ("~1d", "~20c", "a few c each"); anything else stays as written. */
const ORB: Record<string, string> = { c: "chaos", chaos: "chaos", ex: "exalted", exalted: "exalted", d: "divine", div: "divine", divine: "divine", divines: "divine" };
function WithOrbs({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const re = /(\d[\d.,]*|\bfew)\s?(chaos|exalted|ex|divines?|div|c|d)\b/gi;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    out.push(text.slice(at, m.index), m[1], <CurrencyIcon key={m.index} id={ORB[m[2].toLowerCase()]} />);
    at = re.lastIndex;
  }
  out.push(text.slice(at));
  return <>{out}</>;
}

/** Your stash worth in divines from the last scan, and how fast it grew over the last 3 days (divines a day). */
function worth(v: WealthView | null): { now: number; perDay: number | null; when: number } | null {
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
const START_POE2: SavedList[] = [
  { id: "mine", name: "My wishlist", extra: [], ticks: {} },
  { id: "zoo-spirit-walker", name: "ZooRUs upgrades", guide: "zoo-spirit-walker", extra: [], ticks: {} },
  { id: "twister-gemling", name: "Twister Gemling (Forbidden Rites)", guide: "twister-gemling", extra: [], ticks: {} },
  { id: "rage-poison-assassin", name: "Rage poison Assassin", guide: "rage-poison-assassin", extra: [], ticks: {}, league: "Conquerors of Wraeclast" },
  { id: "ky-bv-pathfinder", name: "Ky's Blade Vortex Pathfinder", guide: "ky-bv-pathfinder", extra: [], ticks: {}, league: "Conquerors of Wraeclast" },
];

export default function Wishlist({ game = "Poe1" }: { game?: "Poe1" | "Poe2" }) {
  // Each game keeps its own lists (7 Dec).
  const p2 = game === "Poe2";
  const sfx = p2 ? ".poe2" : "";
  const START = p2 ? START_POE2 : START_POE1;
  const [lists, setLists] = usePersist<SavedList[]>(`wishlists${sfx}`, START);
  const [activeId, setActiveId] = usePersist<string>(`wishlist.active${sfx}`, START[0].id);
  // Built-in lists added after you first opened the tab appear once (one you delete stays deleted).
  const [offered, setOffered] = usePersist<string[]>(`wishlist.offered${sfx}`, p2 ? ["mine"] : ["sebk-fireball", "mastert-tendrils"]);
  useEffect(() => {
    const fresh = START.filter((s) => !offered.includes(s.id));
    if (!fresh.length) return;
    setLists((ls) => [...ls, ...fresh.filter((s) => !ls.some((l) => l.id === s.id))]);
    setOffered([...offered, ...fresh.map((s) => s.id)]);
  }, [offered, setLists, setOffered]);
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
  const list = lists.find((l) => l.id === activeId) ?? lists[0];
  const [wealth, setWealth] = useState<WealthView | null>(null);
  const [found, setFound] = useState<Record<string, number>>({});
  const [scanTime, setScanTime] = useState(0);
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<"clear" | "delete" | null>(null);

  useEffect(() => { invoke<WealthView>("wealth_get").then(setWealth).catch(() => {}); }, []);
  // Lists from an older league (11 Dec, PoE 2 1.0: "get rid of the wish lists and the builds for old leagues unless we
  // click back to them"): hidden behind "Old leagues" until you show them. Your own lists without a league stay.
  const [showOld, setShowOld] = useState(false);
  const leagueOf = (l: SavedList) => l.league ?? guideOf(l)?.league;
  const isOld = (l: SavedList) => !!wealth?.league && !!leagueOf(l) && leagueOf(l) !== wealth.league;
  const old = lists.filter(isOld);
  useEffect(() => {
    if (!showOld && list && isOld(list)) { const now = lists.find((l) => !isOld(l)); if (now) setActiveId(now.id); }
  }, [wealth?.league, showOld, list?.id]);

  const phases = useMemo(() => (list ? phasesOf(list) : []), [list]);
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
  const [prices, setPrices] = usePersist<Record<string, LivePrice>>(`wishlist.prices${sfx}`, {});
  const league = wealth?.league || (list && guideOf(list)?.league) || "Standard";
  const priceKey = (it: WishItem) => {
    const b = it.md ? undefined : buysOf(it)[0];
    return b?.ex ? `${league}|ex:${b.ex}` : b?.q ? `${league}|${JSON.stringify(tradeQuery(b, p2))}` : null;
  };
  const [checking, setChecking] = useState<{ done: number; all: number } | null>(null);
  const [recheck, setRecheck] = useState(0);
  /** Ticked when the queue starts (an item you tick later doesn't need its price any more). */
  const isOnNow = (it: WishItem, i: number) => !!list?.ticks[keys(it)[i]] || (found[it.id] ?? 0) > i;
  useEffect(() => {
    if (!list || !wealth) return;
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
      for (let i = 0; i < queue.length && live; i++) {
        setChecking({ done: i, all: queue.length });
        const it = queue[i], k = priceKey(it)!, b = buysOf(it)[0];
        for (let tries = 0; live; tries++) {
          try {
            const r = await invoke<Omit<LivePrice, "at">>("wish_price", b.ex ? { ex: b.ex, league, poe2: p2 } : { query: tradeQuery(b, p2), league, poe2: p2 });
            setPrices((p) => ({ ...p, [k]: { ...r, at: Date.now() } }));
            break;
          } catch (e) {
            const msg = String(e);
            // The trade site's limits are busy (your own price checks come first): wait and ask again.
            if (msg === "busy" || /slow down|Waiting on the trade site/.test(msg)) { if (tries > 20) return; await sleep(20_000); continue; }
            setPrices((p) => ({ ...p, [k]: { at: Date.now(), err: msg } }));
            break;
          }
        }
        await sleep(3500);
      }
      if (live) setChecking(null);
    })();
    return () => { live = false; };
  }, [list?.id, wealth?.league, recheck]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!list) return null;
  const update = (f: (l: SavedList) => SavedList) => setLists((ls) => ls.map((l) => (l.id === list.id ? f(l) : l)));
  /** A box is on if you ticked it, or the stash has that many. */
  const isOn = (it: WishItem, i: number) => !!list.ticks[keys(it)[i]] || (found[it.id] ?? 0) > i;
  const fromStash = (it: WishItem, i: number) => !list.ticks[keys(it)[i]] && (found[it.id] ?? 0) > i;
  const toggle = (k: string) => update((l) => ({ ...l, ticks: { ...l.ticks, [k]: !l.ticks[k] } }));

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
          const c = Object.values(l.ticks).filter(Boolean).length;
          return (
            <button key={l.id} className={`wish-pill ${l.id === list.id ? "on" : ""}`} title={isOld(l) ? `From ${leagueOf(l)}, an older league` : undefined} onClick={() => { setActiveId(l.id); setConfirm(null); }}>
              {l.name}{isOld(l) && <span className="muted"> ({leagueOf(l)})</span>} <span className="muted">· {l.id === list.id ? `${total.done}/${total.all}` : `${c}/${allItems(phasesOf(l)).reduce((a, it) => a + keys(it).length, 0)}`}</span>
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
            {p.note && <p className="muted small">{p.note}</p>}
            {p.notes && <div className="wish-notes">{p.notes.map((l, i) => <Line key={i} text={l} />)}</div>}
            {p.groups.map((g, gi) => (
              <div key={gi}>
                {g.name && <div className="wish-group"><Md text={g.name} /></div>}
                {g.notes && <div className="wish-notes">{g.notes.map((l, i) => <Line key={i} text={l} />)}</div>}
                {g.items.map((it) => (
                  <Row key={it.id} it={it} on={(i) => isOn(it, i)} stash={(i) => fromStash(it, i)} toggle={(i) => toggle(keys(it)[i])}
                    found={found[it.id] ?? 0} league={league} poe2={p2} live={liveOf(it)} canPrice={!!priceKey(it)}
                    remove={p.id === OWN_PHASE ? () => update((l) => ({ ...l, extra: l.extra.filter((x) => x.id !== it.id) })) : undefined} />
                ))}
              </div>
            ))}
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

const KIND_CLASS: Record<Kind, string> = { unique: "k-unique", rare: "k-rare", magic: "k-magic", normal: "k-normal", gem: "k-gem", currency: "k-currency" };

/** What the Buy button(s) search for: the guide's own, else a unique, gem or base by its name. Magic and rare items need
 *  the guide's own search with the mods it wants (17 Dec 2026: "they come with no filters, so it's just a generic search"). */
function buysOf(it: WishItem): Buy[] {
  if (it.buy) return it.buy;
  if (it.md || it.how || !it.icon || !["unique", "gem", "normal"].includes(it.kind)) return [];
  const q: Record<string, unknown> = { term: it.icon };
  if (it.level) q.filters = { misc_filters: { filters: { gem_level: { min: it.level } } } };
  return [{ label: it.icon, q }];
}

function Row({ it, on, stash, toggle, found, league, poe2, live, canPrice, remove }: { it: WishItem; on: (i: number) => boolean; stash: (i: number) => boolean;
  toggle: (i: number) => void; found: number; league: string; poe2?: boolean; live?: LivePrice; canPrice?: boolean; remove?: () => void }) {
  const [open, setOpen] = useState(false);
  const n = it.n ?? 1;
  const done = Array.from({ length: n }, (_, i) => on(i)).filter(Boolean).length;
  const all = done === n;
  const buys = buysOf(it);
  return (
    <div className={`wish-item ${all ? "done" : ""}`}>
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
          {it.rolls && <ul className="wish-rolls">{it.rolls.map((r, i) => <li key={i}>{r}</li>)}</ul>}
        </div>
        {found > 0 ? <span className="wish-tag green" title="The last stash scan found this many">In your stash{found > 1 ? ` ×${found}` : ""}</span>
          : buys.length ? <span className="wish-buys">{buys.map((b, i) => (
            <button key={i} className="wish-tag gold wish-buy" title={`Open the trade site: ${b.label}, instant buyout, cheapest first`}
              onClick={() => invoke("open_url", { url: tradeUrl(league, b, poe2) }).catch(() => {})}>Buy{buys.length > 1 ? ` ${b.label}` : ""} ↗</button>))}</span>
          : it.how && !it.md ? <span className="wish-tag blue">Craft</span> : null}
        {!it.md && <Price it={it} live={live} poe2={!!poe2} pending={!!canPrice && !live} bulk={!!buys[0]?.ex} />}
        {remove && <button className="link" title="Remove from the list" onClick={remove}>×</button>}
      </div>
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

/** The trade site's price now, or the guide's while it isn't known. */
function Price({ it, live, poe2, pending, bulk }: { it: WishItem; live?: LivePrice; poe2: boolean; pending: boolean; bulk?: boolean }) {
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
