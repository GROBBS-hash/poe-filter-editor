import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { ItemIcon } from "./icons";
import { MoneyShort } from "./money";

type Mover = { name: string; cat: string; each: number; change: number; points: number[] };
type Movers = { against: string; rows: Mover[]; divine: number | null };

/** A small week line: green when it rose, red when it fell. */
export function Spark({ points, change, w = 84, h = 24 }: { points: number[]; change: number; w?: number; h?: number }) {
  const lo = Math.min(...points), hi = Math.max(...points), span = hi - lo || 1;
  const xy = points.map((v, i) => [(i / Math.max(1, points.length - 1)) * w, h - 3 - ((v - lo) / span) * (h - 6)]);
  const d = xy.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join(" ");
  return (
    <svg className={`mv-spark ${change > 0.5 ? "up" : change < -0.5 ? "down" : "flat"}`} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r="2.3" fill="currentColor" />
    </svg>
  );
}

const pct = (c: number) => `${c > 0 ? "▲" : c < 0 ? "▼" : ""} ${Math.abs(c) >= 100 ? Math.round(Math.abs(c)).toLocaleString() : Math.abs(c).toFixed(1)}%`;

/**
 * Home's "Biggest movers this week" (17 Dec, from Arbiter's currency board): the four biggest rises and falls among
 * currency, omens, essences, fragments and the like (enough people trade them that the line means something), and
 * "See all prices": every one of them with its week line, to search and sort.
 */
export default function MoversStrip() {
  const [m, setM] = useState<Movers | null>(null);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"up" | "down" | "worth">("up");
  useEffect(() => { invoke<Movers>("price_movers").then(setM).catch(() => setM(null)); }, []);
  const list = useMemo(() => {
    const rows = (m?.rows ?? []).filter((r) => !q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase()));
    return sort === "up" ? rows : sort === "down" ? [...rows].reverse() : [...rows].sort((a, b) => b.each - a.each);
  }, [m, q, sort]);
  if (!m || m.rows.length < 8) return null;
  const divine = m.divine;
  const up = m.rows.slice(0, 4), down = m.rows.slice(-4).reverse();
  const card = (r: Mover) => (
    <div key={r.name} className={`mv-card ${r.change >= 0 ? "mv-up" : "mv-down"}`} title={`${r.name}: ${pct(r.change)} this week, against ${m.against}`}>
      <ItemIcon name={r.name} base={r.name} size={30} />
      <div className="mv-text"><div className="mv-name">{r.name}</div><div className="muted small"><MoneyShort c={r.each} divine={divine} /></div></div>
      <div className="mv-right"><Spark points={r.points} change={r.change} /><div className="mv-pct">{pct(r.change)}</div></div>
    </div>
  );
  return (
    <section className="home-movers" aria-label="Biggest movers this week">
      <div className="mv-head">
        <h3 aria-level={2}>Biggest movers this week</h3>
        <span className="muted small">against {m.against} · poe.ninja</span>
        <button className="link small" onClick={() => setAll(!all)}>{all ? "Hide the list" : `See all ${m.rows.length} prices`}</button>
      </div>
      <div className="mv-cols">
        <div className="mv-col"><div className="mv-lab up">Rising</div>{up.map(card)}</div>
        <div className="mv-col"><div className="mv-lab down">Falling</div>{down.map(card)}</div>
      </div>
      {all && (
        <div className="mv-all">
          <div className="row mv-tools">
            <input value={q} placeholder="Search: omen, essence, splinter…" onChange={(e) => setQ(e.target.value)} />
            <span className="muted small">Sort:</span>
            {(["up", "down", "worth"] as const).map((s) => (
              <button key={s} className={`small ${sort === s ? "primary" : ""}`} onClick={() => setSort(s)}>{s === "up" ? "Rising first" : s === "down" ? "Falling first" : "Dearest first"}</button>
            ))}
          </div>
          <table className="w-table mv-table"><tbody>
            {list.slice(0, 300).map((r) => (
              <tr key={r.name}>
                <td style={{ width: 30 }}><ItemIcon name={r.name} base={r.name} size={24} /></td>
                <td>{r.name}</td>
                <td><MoneyShort c={r.each} divine={divine} /></td>
                <td style={{ width: 96 }}><Spark points={r.points} change={r.change} w={80} h={20} /></td>
                <td className={`mv-pct ${r.change >= 0 ? "up" : "down"}`} style={{ width: 90, textAlign: "right" }}>{pct(r.change)}</td>
              </tr>
            ))}
          </tbody></table>
          {list.length === 0 && <p className="muted small">Nothing by that name.</p>}
        </div>
      )}
    </section>
  );
}
