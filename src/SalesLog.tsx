import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { buckets } from "./saleHistory";
import { Columns } from "./Columns";
import { SoldCard } from "./SoldCard";
import { CurrencyIcon, ItemIcon } from "./icons";
import { bestCur, chaosOf, tidy, type Cur, type Paid, type Rates } from "./resellStore";
import { groupSales, saleName, salesKey, soldRarity, type Sold } from "./saleHistory";
import { rarityClass } from "./rarity";
import { usePersist } from "./usePersist";

const Money = ({ p }: { p: Paid }) => <>{tidy(p.n).toLocaleString()}<CurrencyIcon id={p.cur} /></>;
const DAY = 24 * 3600_000;

/** The Resell page's Sales log: what sold and for how much, by item or one by one. */
export default function SalesLog({ poe2, rates, when }: { poe2: boolean; rates: Rates; when: (ms: number) => string }) {
  const [log] = usePersist<Sold[]>(salesKey(poe2), []);
  const [by, setBy] = usePersist<"item" | "time">("sales.by", "item");
  const [days, setDays] = usePersist<number>("sales.days", 0);
  const [find, setFind] = useState("");
  const [sort, setSort] = usePersist<"last" | "n" | "usual">("sales.sort", "last");
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [card, setCard] = useState<{ s: Sold; at: DOMRect; of: number } | null>(null);
  /** A sold item's card while the mouse (or Tab) is on its row. */
  const over = (x: Sold, of = 1) => ({ onMouseEnter: (e: React.MouseEvent) => setCard({ s: x, at: e.currentTarget.getBoundingClientRect(), of }), onMouseLeave: () => setCard(null),
    onFocus: (e: React.FocusEvent) => setCard({ s: x, at: e.currentTarget.getBoundingClientRect(), of }), onBlur: () => setCard(null) });
  const view = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    return log.filter((s) => (!days || Date.now() - Date.parse(s.at) < days * DAY) && words.every((w) => saleName(s).toLowerCase().includes(w)));
  }, [log, days, find]);
  const groups = useMemo(() => groupSales(view, rates), [view, rates.divine, rates.exalted]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = groups.reduce((a, g) => a + g.chaos, 0), n = (by === "item" ? groups : view).length, show = all ? n : 60;
  // Hours played, from the game's own log, since the range began (or the first sale kept: nothing is known before it).
  const [played, setPlayed] = useState<[number, number][] | null>(null);
  const first = log.length ? Date.parse(log[log.length - 1].at) : 0;
  useEffect(() => { if (first) invoke<[number, number][]>("play_hours", { poe2, since: Math.floor(first / 1000) }).then((p) => setPlayed(p ?? [])).catch(() => setPlayed(null)); }, [poe2, first, log.length]);
  const now = Date.now(), from = Math.max(first, days ? now - days * DAY : 0), hourly = now - from <= 2 * DAY;
  const bars = useMemo(() => buckets(view, from, now, hourly, rates, played ?? []), [view, days, played, rates.divine, rates.exalted]); // eslint-disable-line react-hooks/exhaustive-deps
  const hours = (played ?? []).filter(([h]) => (h + 3600) * 1000 > from).reduce((a, [, s]) => a + s, 0) / 3600;
  const clock = useMemo(() => { const c = Array(24).fill(0) as number[]; for (const s of view) c[new Date(s.at).getHours()]++; return c; }, [view]);
  const best = [...groups].sort((a, b) => b.chaos - a.chaos)[0];
  const worth = (g: (typeof groups)[number]) => (g.usual && chaosOf(g.usual, rates)) ?? 0;
  const sorted = [...groups].sort((a, b) => (sort === "last" ? 0 : sort === "n" ? b.n - a.n : worth(b) - worth(a)) || b.last - a.last);
  const head = (k: typeof sort, t: string) => <button className={`sl-sort ${sort === k ? "on" : ""}`} aria-pressed={sort === k} onClick={() => setSort(k)}>{t}{sort === k && " ▾"}</button>;
  const unit: Cur = rates.divine && Math.max(...bars.map((b) => b.chaos), 0) >= rates.divine * 2 ? "divine" : "chaos", per = unit === "divine" ? rates.divine! : 1;
  const orb = { divine: "divine", chaos: "chaos", exalted: "exalted" }[unit];
  const day = (t: number) => new Date(t).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  const hour = (h: number) => new Date(2026, 0, 1, h % 24).toLocaleTimeString([], { hour: "numeric" });
  const pic = (s: Sold) => <span className="rs-pic">{s.icon ? <img className="item-icon" src={s.icon} alt="" width={36} height={36} loading="lazy" /> : <ItemIcon name={s.name} base={s.base} size={36} />}</span>;

  const single = (s: Sold) => (
    <div key={`${s.id} ${s.at}`} className="rs-row sl-row one" tabIndex={0} {...over(s)}>{pic(s)}<span className={`wish-nm ${rarityClass(soldRarity(s))}`}>{saleName(s)}</span><b className="r sl-usual">{tidy(s.n).toLocaleString()}<CurrencyIcon id={s.cur} /></b><span className="r muted small">{when(Date.parse(s.at))}</span></div>);

  if (!log.length) return <div className="card rs-empty"><h3>No sales yet</h3>
    <p className="muted">Everything that sells from your shop lands here with its price. Lodestone looks every 25 minutes; "Check what sold" asks now. It needs your pathofexile.com login.</p></div>;
  return (
    <>
      <div className="rs-bar">
        {([[0, "All"], [1, "Last 24 hours"], [7, "7 days"], [30, "30 days"]] as const).map(([d, t]) => <button key={d} className={`wish-pill ${days === d ? "on" : ""}`} onClick={() => setDays(d)}>{t}</button>)}
        <span className="rs-bar-end"><input className="text" placeholder="Find an item" aria-label="Find an item" value={find} onChange={(e) => setFind(e.target.value)} />
          <button onClick={() => setBy(by === "item" ? "time" : "item")}>{by === "item" ? "Show one by one" : "Group by item"}</button></span>
      </div>
      <div className="rs-tiles">
        <div className="rs-tile"><span className="muted small">You made</span><b><Money p={bestCur(total, rates, poe2)} /></b><span className="muted small">at today's rates</span></div>
        <div className="rs-tile" title="What sold in this time, divided by the hours you played in it (from the game's log, breaks over 10 minutes left out). What you paid for things isn't taken off."><span className="muted small">Per hour played</span>
          <b>{hours >= 0.25 ? <Money p={bestCur(total / hours, rates, poe2)} /> : "-"}</b><span className="muted small">{played ? `${hours < 10 ? hours.toFixed(1) : Math.round(hours)} hours played` : "the game's log wasn't found"}</span></div>
        <div className="rs-tile"><span className="muted small">Items sold</span><b>{view.length.toLocaleString()}</b><span className="muted small">{view.length ? <>about <Money p={bestCur(total / view.length, rates, poe2)} /> each</> : ""}</span></div>
        <div className="rs-tile"><span className="muted small">Best earner</span>{best ? <><span className="sl-best">{best.name}</span><span className="muted small">{best.n}× made <Money p={bestCur(best.chaos, rates, poe2)} /></span></> : <b>-</b>}</div>
      </div>
      {view.length > 0 && <div className="sl-charts">
        <Columns title={`Made per ${hourly ? "hour" : "day"}`} unit={orb} bars={bars.map((b) => ({ v: b.chaos / per, label: hourly ? hour(new Date(b.at).getHours()) : new Date(b.at).toLocaleDateString([], { day: "numeric", month: "short" }),
          name: hourly ? `${day(b.at)}, ${hour(new Date(b.at).getHours())}` : day(b.at), more: `${b.n} sold${b.played >= 60 ? `, ${b.played >= 3600 ? `${(b.played / 3600).toFixed(1)} h` : `${Math.round(b.played / 60)} min`} played` : ""}` }))} />
        <Columns title="When your things sell" unit="sold" bars={clock.map((n, h) => ({ v: n, label: hour(h), name: `${hour(h)} to ${hour(h + 1)}`, more: "" }))} />
      </div>}
      <div className="card rs-list">
        {by === "item" ? <>
          <div className="rs-row sl-row rs-head"><span /><span>Item</span><span className="r">{head("n", "Sold")}</span><span className="r">{head("usual", "Usually for")}</span><span className="r">Lowest to highest</span><span className="r">{head("last", "Last sold")}</span></div>
          {sorted.slice(0, show).map((g) => (
            <div key={g.key}>
              <div className={`rs-row sl-row ${g.n > 1 ? "more" : ""}`} tabIndex={0} role={g.n > 1 ? "button" : undefined} aria-expanded={g.n > 1 ? open === g.key : undefined} {...over(g.s, g.n)}
                onClick={() => g.n > 1 && setOpen(open === g.key ? null : g.key)} onKeyDown={(e) => { if (e.key === "Enter" && g.n > 1) setOpen(open === g.key ? null : g.key); }}>
                {pic(g.s)}<span className={`wish-nm ${rarityClass(soldRarity(g.s))}`}>{g.name}</span><span className="r">{g.n}×{g.n > 1 && <i className="sl-open">{open === g.key ? "▾" : "▸"}</i>}</span>
                <b className="r sl-usual">{g.usual ? <Money p={g.usual} /> : "-"}</b>
                <span className="r">{g.n < 2 ? null : g.low && g.high ? (chaosOf(g.low, rates) === chaosOf(g.high, rates) ? <span className="muted">always that</span> : <><Money p={g.low} /> to <Money p={g.high} /></>) : "-"}</span>
                <span className="r muted small">{when(g.last)}</span></div>
              {open === g.key && <div className="sl-each">{g.all.map(single)}</div>}
            </div>))}
        </> : view.slice(0, show).map(single)}
        {!n && <div className="rs-row"><span /><span className="muted">Nothing sold that fits.</span></div>}
      </div>
      {card && <SoldCard s={card.s} at={card.at} of={card.of} />}
      {n > show && <button className="rs-add-btn" onClick={() => setAll(true)}>Show all {n}</button>}
    </>
  );
}
