import { useMemo, useState } from "react";
import { CurrencyIcon, ItemIcon } from "./icons";
import { bestCur, chaosOf, tidy, type Cur, type Paid, type Rates } from "./resellStore";
import { groupSales, saleName, salesKey, type Sold } from "./saleHistory";
import { usePersist } from "./usePersist";

const Money = ({ p }: { p: Paid }) => <>{tidy(p.n).toLocaleString()}<CurrencyIcon id={p.cur} /></>;
const DAY = 24 * 3600_000;

/** The Resell page's Sales log: what sold and for how much, by item or one by one. */
export default function SalesLog({ poe2, rates, when }: { poe2: boolean; rates: Rates; when: (ms: number) => string }) {
  const [log] = usePersist<Sold[]>(salesKey(poe2), []);
  const [by, setBy] = usePersist<"item" | "time">("sales.by", "item");
  const [days, setDays] = usePersist<number>("sales.days", 0);
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const view = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    return log.filter((s) => (!days || Date.now() - Date.parse(s.at) < days * DAY) && words.every((w) => saleName(s).toLowerCase().includes(w)));
  }, [log, days, find]);
  const groups = useMemo(() => groupSales(view, rates), [view, rates.divine, rates.exalted]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = groups.reduce((a, g) => a + g.chaos, 0), n = (by === "item" ? groups : view).length, show = all ? n : 60;
  const pic = (s: Sold) => <span className="rs-pic">{s.icon ? <img className="item-icon" src={s.icon} alt="" width={36} height={36} loading="lazy" /> : <ItemIcon name={s.name} base={s.base} size={36} />}</span>;

  if (!log.length) return <div className="card rs-empty"><h3>No sales yet</h3>
    <p className="muted">Everything that sells from your shop lands here with its price. Lodestone looks every 25 minutes; "Check what sold" asks now. It needs your pathofexile.com login.</p></div>;
  return (
    <>
      <div className="rs-bar">
        {([[0, "All"], [1, "Last 24 hours"], [7, "7 days"]] as const).map(([d, t]) => <button key={d} className={`wish-pill ${days === d ? "on" : ""}`} onClick={() => setDays(d)}>{t}</button>)}
        <span className="rs-bar-end"><input className="text" placeholder="Find an item" aria-label="Find an item" value={find} onChange={(e) => setFind(e.target.value)} />
          <button onClick={() => setBy(by === "item" ? "time" : "item")}>{by === "item" ? "Show one by one" : "Group by item"}</button></span>
      </div>
      <p className="sl-sum"><b>{view.length}</b> sold for <b>{(() => { const p = bestCur(total, rates, poe2); return <Money p={p} />; })()}</b> <span className="muted small">at today's rates</span></p>
      <div className="card rs-list">
        {by === "item" ? <>
          <div className="rs-row sl-row rs-head"><span /><span>Item</span><span className="r">Sold</span><span className="r">Usually for</span><span className="r">Lowest to highest</span><span className="r">Last one</span></div>
          {groups.slice(0, show).map((g) => (
            <div key={g.key} className="rs-row sl-row">{pic(g.s)}<span className="wish-nm">{g.name}</span><span className="r">{g.n}×</span>
              <b className="r sl-usual">{g.usual ? <Money p={g.usual} /> : "-"}</b>
              <span className="r">{g.low && g.high ? (chaosOf(g.low, rates) === chaosOf(g.high, rates) ? <span className="muted">always that</span> : <><Money p={g.low} /> to <Money p={g.high} /></>) : "-"}</span>
              <span className="r muted small">{when(g.last)}</span></div>))}
        </> : view.slice(0, show).map((s) => (
          <div key={`${s.id} ${s.at}`} className="rs-row sl-row one">{pic(s)}<span className="wish-nm">{saleName(s)}</span><b className="r sl-usual">{tidy(s.n).toLocaleString()}<CurrencyIcon id={s.cur as Cur} /></b><span className="r muted small">{when(Date.parse(s.at))}</span></div>))}
        {!n && <div className="rs-row"><span /><span className="muted">Nothing sold that fits.</span></div>}
      </div>
      {n > show && <button className="rs-add-btn" onClick={() => setAll(true)}>Show all {n}</button>}
    </>
  );
}
