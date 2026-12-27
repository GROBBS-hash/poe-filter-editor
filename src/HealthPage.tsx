import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { pace, type Day } from "./healthRules";
import "./agents.css";
import "./health.css";

type Problem = { id: string; title: string; count: number; first: number; last: number; seen: [number, string][]; picture: string | null; fixed: number | null; back: boolean };
type Use = { day: number; game: boolean; n: number; cpu: number; cpu_max: number; mb: number; mb_max: number };
type View = { since: number; problems: Problem[]; times: Record<string, Day[]>; used: Use[] };

/** What he'd call the things Lodestone does. The rest go by their own name with the lines taken out. */
const NAMES: Record<string, string> = {
  poe2_listed_read: "Reading your shop", shop_view: "Opening My shop", shop_bag: "Reading your bag", trade_search: "Price check on the trade site", price_check: "Reading a copied item",
  trade_sales: "Asking what you sold", flip_view: "Opening Flip", agents_view: "Opening Agents", get_settings: "Getting your settings", refresh_prices: "Getting new prices",
  wealth_scan: "Reading your stash", active_filter: "Getting your filter", build_filter: "Building your filter", roll_price: "Pricing a sale by its rolls", merc_view: "Opening the mercenary page",
};
const nameOf = (c: string) => NAMES[c] ?? c.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase());
const took = (ms: number) => (ms < 1000 ? `${Math.max(0.01, ms / 1000).toFixed(2)} s` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60_000)} min`);
const ago = (s: number) => { const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const clock = (s: number) => new Date(s * 1000).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const gb = (mb: number) => `${(mb / 1000).toFixed(1)} GB`;

/** Health (27 Dec 2026, he asked by voice for "diagnostic tools, performance tools" so problems are found "without me having to
 *  run into them all the time"): what went wrong by itself, what got slower, and what Lodestone takes of the PC. */
export default function Health() {
  const [v, setV] = useState<View | null>(null);
  const [open, setOpen] = useState("");
  const [all, setAll] = useState(false);
  const [old, setOld] = useState(false);
  const [said, setSaid] = useState("");
  const load = () => invoke<View>("health_view").then(setV).catch(() => {});
  useEffect(() => {
    load();
    const un = listen("health-changed", load), t = window.setInterval(load, 30_000);
    return () => { un.then((f) => f()).catch(() => {}); window.clearInterval(t); };
  }, []);
  if (!v) return null;
  const by = [...v.problems].sort((a, b) => b.last - a.last), now = by.filter((p) => !p.fixed), fixed = by.filter((p) => p.fixed);
  const fix = (id: string, on: boolean) => invoke("health_fixed", { id, on }).then(load).catch(() => {});
  const speeds = Object.entries(v.times).filter(([, d]) => d.length).map(([id, d]) => ({ id, ...pace(d) })).sort((a, b) => Number(b.slower) - Number(a.slower) || b.now - a.now);
  const slower = speeds.filter((s) => s.slower).length, today = Math.max(0, ...v.used.map((u) => u.day)), used = v.used.filter((u) => u.day === today).sort((a, b) => Number(b.game) - Number(a.game));
  const row = (p: Problem) => <div key={p.id}><div className="ag-row hp">
    <div className="ag-n"><b><i className={`ag-dot ${p.fixed ? "off" : "hp-bad"}`} />{p.title}{p.back && <em className="ag-tag">Came back</em>}</b><span>{p.seen[0]?.[1]}</span></div>
    <div className="ag-n"><span className="ag-strong">{p.count === 1 ? "Once" : `${p.count} times`}</span><span>{p.fixed ? `Fixed ${ago(p.fixed)}` : `Last ${ago(p.last)}`}</span></div>
    <div className="ag-acts">
      <button aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? "" : p.id)}>{open === p.id ? "Hide" : "Details"}</button>
      <button onClick={() => fix(p.id, !p.fixed)}>{p.fixed ? "Not fixed" : "Fixed"}</button>
    </div>
  </div>{open === p.id && <div className="hp-more"><ul>{p.seen.map(([t, s], i) => <li key={i}><span className="muted">{clock(t)}</span> {s}</li>)}</ul>
    {p.picture && <button className="link" onClick={() => invoke("health_picture", { id: p.id }).catch((e) => setSaid(String(e)))}>Show the picture it took</button>}</div>}</div>;
  return (
    <div className="ag">
      <div className="card hp-top"><b className={now.length ? "" : "hp-ok"}>{now.length ? `${now.length} ${now.length === 1 ? "thing needs" : "things need"} a look` : "Nothing wrong"}</b>
        <span className="muted">{slower ? `${slower} ${slower === 1 ? "thing is" : "things are"} slower than usual. ` : ""}Watching since {clock(v.since)}. Claude reads this list every morning.</span></div>
      {said && <p className="ag-said" role="status">{said}</p>}
      {!!now.length && <div className="card ag-list">{now.map(row)}</div>}
      <div className="card"><h3>How long things take</h3>
        {speeds.length ? <table className="hp-speed"><thead><tr><th>What</th><th>Usually</th><th>Last day</th><th>Longest</th><th>Times</th></tr></thead><tbody>
          {(all ? speeds : speeds.slice(0, 8)).map((s) => <tr key={s.id}><td>{nameOf(s.id)}</td><td>{s.usual == null ? "Too new" : took(s.usual)}</td><td className={s.slower ? "ag-down" : ""}>{took(s.now)}{s.slower ? " ▲ slower" : ""}</td><td>{took(s.max)}</td><td>{s.n}</td></tr>)}
        </tbody></table> : <p className="muted">Nothing timed yet. The first times come within a minute.</p>}
        {speeds.length > 8 && <button className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show the slowest 8" : `Show all ${speeds.length}`}</button>}</div>
      <div className="card"><h3>What Lodestone takes of your PC</h3>
        {used.length ? <table className="hp-speed"><thead><tr><th>Last day</th><th>Processor</th><th>At most</th><th>Memory</th><th>At most</th></tr></thead><tbody>
          {used.map((u) => <tr key={String(u.game)}><td>{u.game ? "While the game was open" : "Without the game"}</td><td>{u.cpu.toFixed(1)}%</td><td>{u.cpu_max.toFixed(1)}%</td><td>{gb(u.mb)}</td><td>{gb(u.mb_max)}</td></tr>)}
        </tbody></table> : <p className="muted">The first numbers come within a minute.</p>}</div>
      {!!fixed.length && <div><button className="link" aria-expanded={old} onClick={() => setOld(!old)}>{old ? "▾" : "▸"} Fixed ({fixed.length})</button>{old && <div className="card ag-list">{fixed.map(row)}</div>}</div>}
    </div>
  );
}
