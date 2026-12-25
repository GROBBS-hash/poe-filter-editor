import { invoke } from "@tauri-apps/api/core";
import { Fragment, useEffect, useState } from "react";
import { ItemIcon } from "./icons";
import { Spark } from "./Movers";
import { usePersist } from "./usePersist";

type Into = { to: string; rate: number; day: number };
type Swap = Into & { have: string; also: Into[]; week: number[]; call: "swap" | "hold" | "wait"; right: number; of: number; shaky: boolean };
type Flip = { from: string; via: string; to: string; pay: number; take: number; least: number; usual: number; traded: number };
type View = { rows: Swap[]; flips: Flip[]; newest: number; gold: [string, number][] };

/** Always there; the rest come in when you add them. */
const MONEY = ["Chaos Orb", "Exalted Orb", "Divine Orb"];
const short = (n: string) => n.replace(/^Orb of /, "").replace(/ Orb$/, "");
const START: Record<string, number> = { "Chaos Orb": 1000, "Exalted Orb": 1000, "Divine Orb": 10 };
/** Whole orbs, as the exchange trades them; under one, the fraction. */
const got = (v: number) => (v >= 1 ? Math.floor(v + 1e-9).toLocaleString() : v > 0 ? v.toPrecision(2) : "0");

function words(s: Swap): [string, string, string] {
  const a = short(s.have), b = short(s.to), move = `${Math.abs(s.day).toFixed(1)}%`;
  if (s.call === "wait") return ["wait", "No rush", `Only ${move} ${s.day < 0 ? "down" : "up"} against ${b} since yesterday.`];
  if (s.shaky) return ["wait", "Unclear", `${a} ${s.call === "swap" ? "fell" : "rose"} ${move} since yesterday, but that hasn't said much about the next day lately.`];
  return s.call === "swap" ? ["swap", `Swap to ${b}`, `${a} fell ${move} against ${b} since yesterday.`]
    : ["hold", "Hold", `${a} rose against ${s.also.length > 1 ? "Chaos, Exalted and Divine" : "both others"} since yesterday.`];
}

/** A limit on what you give or get for one, never rounded past it; a price under one is said the other way round. */
const near = (v: number, up: boolean) => { const p = 10 ** Math.max(0, 2 - Math.floor(Math.log10(v))); return ((up ? Math.ceil(v * p - 1e-6) : Math.floor(v * p + 1e-6)) / p).toLocaleString(undefined, { maximumFractionDigits: 2 }); };
const Orb = ({ n }: { n: string }) => <ItemIcon name={n} base={n} size={18} />;

/** "if for some weird reason it's worth spending all my chaos to buy fracturing orbs and then converting them to divines, I want
 *  to know that" (25 Dec 2026): core `flips.rs`. Both limits are the worst prices of the last hour, and it still pays there. */
function FlipRow({ f }: { f: Flip }) {
  const lo = Math.floor(f.least), hi = Math.round(f.usual);
  return (
    <div className="sw-flip">
      <span className="sw-path">{[f.from, f.via, f.to].map((n, i) => <Fragment key={i}>{i > 0 && <span className="muted">→</span>}<span title={n}><ItemIcon name={n} base={n} size={30} /></span></Fragment>)}</span>
      <span className="sw-steps"><b>{short(f.from)} to {short(f.via)} to {short(f.to)}</b>
        <span>1. Buy {f.via}: {f.pay >= 1 ? <>{near(f.pay, false)}<Orb n={f.from} /> each or less</> : <>{near(1 / f.pay, true)} or more for 1<Orb n={f.from} /></>}</span>
        <span>2. Sell it: {f.take >= 1 ? <>{near(f.take, true)}<Orb n={f.to} /> each or more</> : <>{near(1 / f.take, false)} or fewer for 1<Orb n={f.to} /></>}</span></span>
      <span className="sw-more"><b>{hi > lo ? `${lo} to ${hi}%` : `${lo}%`} more</b><small className="muted">than {short(f.from)} straight to {short(f.to)}. About {Math.round(f.traded).toLocaleString()} traded in the hour, so go a few at a time.</small></span>
    </div>
  );
}

/**
 * Home's "Swap or hold?" (25 Dec 2026, his idea by voice): is it a good day to turn your chaos into divines or exalted?
 * One line per orb: what yours would get now, its week, and whether it's losing or gaining (core `swap.rs`). PoE 2.
 * Later that day: "exalt to chaos... a few more of the major currencies that you're going to have bulk of": each line
 * says all it can become, and nine more can be added.
 */
export default function SwapHold() {
  const [v, setV] = useState<View | null>(null);
  const [mine, setMine] = usePersist<Record<string, number>>("swap.mine.poe2", {});
  const [more, setMore] = usePersist<string[]>("swap.more.poe2", []);
  useEffect(() => {
    const load = () => { invoke<View | null>("swap_view").then(setV).catch(() => {}); };
    load();
    const every = window.setInterval(load, 15 * 60_000);
    return () => window.clearInterval(every);
  }, []);
  if (!v?.rows.length) return null;
  const hours = Math.max(1, Math.round((Date.now() / 1000 - v.newest) / 3600));
  const shown = v.rows.filter((s) => MONEY.includes(s.have) || more.includes(s.have)), rest = v.rows.filter((s) => !shown.includes(s));
  return (
    <section className="home-movers sw" aria-label="Swap or hold?">
      <div className="mv-head">
        <h3 aria-level={2}>Swap or hold?</h3>
        <span className="muted small">Currency Exchange, {hours} hour{hours > 1 ? "s" : ""} ago. Type in what you have.</span>
      </div>
      {shown.map((s) => {
        const [tone, badge, why] = words(s);
        const n = mine[s.have] ?? START[s.have] ?? 10;
        const gold = (to: string, out: number) => { const fee = v.gold.find(([g]) => g === to)?.[1]; return fee && out >= 1 ? `Costs about ${(Math.floor(out) * fee).toLocaleString()} gold on the exchange` : undefined; };
        return (
          <div key={s.have} className={`sw-row ${tone}`}>
            <label className="sw-have" title={s.have}><ItemIcon name={s.have} base={s.have} size={34} />
              <input type="number" min={1} value={n || ""} aria-label={`How many ${s.have}s you have`} onChange={(e) => setMine((m) => ({ ...m, [s.have]: Math.max(0, Math.floor(+e.target.value)) }))} /></label>
            <span className="sw-gets"><span className="muted">→</span>
              <span className="sw-main" title={gold(s.to, n * s.rate)}><b>{got(n * s.rate)}</b><ItemIcon name={s.to} base={s.to} size={26} /></span>
              <span className="sw-also muted">or {s.also.map((o, i) => <Fragment key={o.to}>{i > 0 && ", "}<span title={gold(o.to, n * o.rate)}>{got(n * o.rate)}<ItemIcon name={o.to} base={o.to} size={18} /></span></Fragment>)}</span></span>
            <span className="sw-week" title={`What one ${s.have} got in ${s.to}s over the last week`}><Spark points={s.week} change={s.day} w={110} h={30} /><small className="muted">7 days</small></span>
            <span className="sw-say"><b className="sw-badge">{badge}</b><span>{why}</span>
              {tone !== "wait" && <small className="muted">Right {s.right} of the last {s.of} times it said this</small>}</span>
            {!MONEY.includes(s.have) && <button className="sw-off" title={`Take ${s.have} off this list`} aria-label={`Take ${s.have} off this list`} onClick={() => setMore((m) => m.filter((x) => x !== s.have))}>×</button>}
          </div>);
      })}
      {rest.length > 0 && <div className="sw-add"><span className="muted">Add what you have a lot of:</span>
        {rest.map((s) => <button key={s.have} className="small" title={s.have} onClick={() => setMore((m) => [...m, s.have])}><ItemIcon name={s.have} base={s.have} size={20} />{short(s.have)}</button>)}</div>}
      <div className="sw-flips"><b className="sw-flips-t">Worth a flip</b>
        {v.flips.length > 0 ? <><span className="muted">Check both prices in the exchange window before you buy: about 1 in 3 have slipped by the time you look.</span>
          {v.flips.map((f) => <FlipRow key={f.via} f={f} />)}</> : <span className="muted">Nothing right now. One shows here when going through another item gets you at least 10% more.</span>}</div>
      <p className="muted small sw-foot">Swap or hold is a guess about the next day only. It only ever says Chaos, Exalted or Divine: swapping into whatever rose most lost as often as it won.</p>
    </section>
  );
}
