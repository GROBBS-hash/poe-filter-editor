import { useState } from "react";
import { CurrencyIcon } from "./icons";
import { ticks } from "./saleHistory";

export type Bar = { v: number; label: string; name: string; more: string };
const say = (v: number) => (v >= 10 || Number.isInteger(v) ? Math.round(v) : +v.toFixed(v >= 1 ? 1 : 2)).toLocaleString();

/** A small column chart (23 Dec 2026, sales log): one colour, the highest column labelled, the rest on hover or Tab. */
export function Columns({ title, unit, bars }: { title: string; unit: string; bars: Bar[] }) {
  const [on, setOn] = useState<number | null>(null);
  const orb = unit !== "sold", marks = ticks(Math.max(...bars.map((b) => b.v), 0)), top = marks[marks.length - 1];
  const peak = bars.reduce((x, b, i) => (b.v > bars[x].v ? i : x), 0), every = Math.max(1, Math.ceil(bars.length / 6));
  const b = on == null ? null : bars[on];
  const amount = (v: number) => <>{say(v)}{orb ? <CurrencyIcon id={unit} size={16} /> : " sold"}</>;
  return (
    <figure className="card cc">
      <figcaption>{title}{orb && <CurrencyIcon id={unit} size={16} />}</figcaption>
      <div className="cc-plot">
        {marks.map((m) => <span key={m} className="cc-grid" style={{ bottom: `${(m / top) * 100}%` }}><i>{say(m)}</i></span>)}
        <div className="cc-bars" onMouseLeave={() => setOn(null)}>
          {bars.map((x, i) => (
            <div key={i} className={`cc-slot ${on === i ? "on" : ""}`} tabIndex={x.v > 0 ? 0 : -1} role="img" aria-label={`${x.name}: ${say(x.v)} ${unit}${x.more ? `, ${x.more}` : ""}`}
              onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
              {x.v > 0 && <span className="cc-bar" style={{ height: `${(x.v / top) * 100}%` }}>{i === peak && on == null && <em>{say(x.v)}</em>}</span>}
            </div>))}
        </div>
        {b && <div className={`cc-tip ${on! > bars.length / 2 ? "left" : ""}`} style={on! > bars.length / 2 ? { right: `${(1 - on! / bars.length) * 100}%` } : { left: `${((on! + 1) / bars.length) * 100}%` }}>
          <b>{amount(b.v)}</b><span>{b.name}</span>{b.more && <span>{b.more}</span>}</div>}
      </div>
      <div className="cc-x">{bars.map((x, i) => <span key={i}>{i % every === 0 ? x.label : ""}</span>)}</div>
    </figure>
  );
}
