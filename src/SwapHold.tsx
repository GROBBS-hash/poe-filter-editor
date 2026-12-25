import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { ItemIcon } from "./icons";
import { Spark } from "./Movers";
import { usePersist } from "./usePersist";

type Swap = { have: string; to: string; rate: number; day: number; week: number[]; call: "swap" | "hold" | "wait"; right: number; of: number; shaky: boolean };
type View = { rows: Swap[]; newest: number; gold: [string, number][] };

const short = (n: string) => n.replace(" Orb", "");
const START: Record<string, number> = { "Chaos Orb": 1000, "Exalted Orb": 1000, "Divine Orb": 10 };
/** Whole orbs, as the exchange trades them; under one, the fraction. */
const got = (v: number) => (v >= 1 ? Math.floor(v + 1e-9).toLocaleString() : v.toPrecision(2));

function words(s: Swap): [string, string, string] {
  const a = short(s.have), b = short(s.to), move = `${Math.abs(s.day).toFixed(1)}%`;
  if (s.call === "wait") return ["wait", "No rush", `Only ${move} ${s.day < 0 ? "down" : "up"} against ${b} since yesterday.`];
  if (s.shaky) return ["wait", "Unclear", `${a} ${s.call === "swap" ? "fell" : "rose"} ${move} since yesterday, but that hasn't said much about the next day lately.`];
  return s.call === "swap" ? ["swap", `Swap to ${b}`, `${a} fell ${move} against ${b} since yesterday.`]
    : ["hold", "Hold", `${a} rose against both others since yesterday.`];
}

/**
 * Home's "Swap or hold?" (25 Dec 2026, his idea by voice): is it a good day to turn your chaos into divines or exalted?
 * One line per orb: what yours would get now, its week, and whether it's losing or gaining (core `swap.rs`). PoE 2.
 */
export default function SwapHold() {
  const [v, setV] = useState<View | null>(null);
  const [mine, setMine] = usePersist<Record<string, number>>("swap.mine.poe2", {});
  useEffect(() => {
    const load = () => { invoke<View | null>("swap_view").then(setV).catch(() => {}); };
    load();
    const every = window.setInterval(load, 15 * 60_000);
    return () => window.clearInterval(every);
  }, []);
  if (!v?.rows.length) return null;
  const hours = Math.max(1, Math.round((Date.now() / 1000 - v.newest) / 3600));
  return (
    <section className="home-movers sw" aria-label="Swap or hold?">
      <div className="mv-head">
        <h3 aria-level={2}>Swap or hold?</h3>
        <span className="muted small">Currency Exchange, {hours} hour{hours > 1 ? "s" : ""} ago. Type in what you have.</span>
      </div>
      {v.rows.map((s) => {
        const [tone, badge, why] = words(s);
        const n = mine[s.have] ?? START[s.have] ?? 1, out = n * s.rate;
        const fee = v.gold.find(([g]) => g === s.to)?.[1];
        return (
          <div key={s.have} className={`sw-row ${tone}`}>
            <label className="sw-have"><ItemIcon name={s.have} base={s.have} size={34} />
              <input type="number" min={1} value={n || ""} aria-label={`How many ${s.have}s you have`} onChange={(e) => setMine((m) => ({ ...m, [s.have]: Math.max(0, Math.floor(+e.target.value)) }))} /></label>
            <span className="sw-gets" title={fee && out >= 1 ? `Costs about ${(Math.floor(out) * fee).toLocaleString()} gold on the exchange` : undefined}>
              <span className="muted">→</span><b>{got(out)}</b><ItemIcon name={s.to} base={s.to} size={26} /></span>
            <span className="sw-week" title={`What one ${s.have} got in ${s.to}s over the last week`}><Spark points={s.week} change={s.day} w={110} h={30} /><small className="muted">7 days</small></span>
            <span className="sw-say"><b className="sw-badge">{badge}</b><span>{why}</span>
              {tone !== "wait" && <small className="muted">Right {s.right} of the last {s.of} times it said this</small>}</span>
          </div>);
      })}
      <p className="muted small sw-foot">A guess about the next day only. Past a day or two it can turn either way.</p>
    </section>
  );
}
