import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "./agents.css";

type Run = { at: number; ms: number; said: string; bad: string[]; times: number };
type View = { paused: string[]; with_game: boolean; runs: Record<string, Run>; playing: boolean; nightly: boolean; now: string | null };
const LIST = [
  { id: "sales", name: "Sales log", what: "Asks the trade site what you sold", when: "Every 25 minutes", cost: "One small request" },
  { id: "worth", name: "Sales pricing", what: "Checks what each thing you sold was worth", when: "Every 25 minutes", cost: "Two items at a time" },
  { id: "flip", name: "Flip finder", what: "New videos, the items in them, and items selling out", when: "Every hour", cost: "Under two minutes, mostly waiting" },
  { id: "unsold", name: "Unsold listings", what: "Listings sitting for six hours, with a better price", when: "Reads your shop every four hours", cost: "Two items at a time" },
  { id: "nightly", name: "Nightly checks", what: "Tests Lodestone and looks for sales that were too cheap", when: "Once a day, after 5:30 am", cost: "About a minute of hard work" },
];
const ago = (s: number) => { const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };

/** Agents (23 Dec 2026, he asked by voice): what runs by itself, how often, what it found last, and a pause button on each. */
export default function Agents() {
  const [v, setV] = useState<View | null>(null);
  const [open, setOpen] = useState("");
  const load = () => invoke<View>("agents_view").then(setV).catch(() => {});
  useEffect(() => {
    load();
    const un = listen("agents-changed", load), t = window.setInterval(load, 15_000);
    return () => { un.then((f) => f()).catch(() => {}); window.clearInterval(t); };
  }, []);
  if (!v) return null;
  const say = (cmd: string, args: Record<string, unknown>) => invoke(cmd, args).then(load).catch(() => {});
  return (
    <div className="ag">
      <div className="card ag-row ag-all"><div className="ag-n"><b>Pause while I play</b><span>{v.with_game ? "Helpers also run while the game is open, except the nightly checks" : "While the game is open only the sales log runs"}</span></div>
        <button className={v.with_game ? "" : "ag-main"} role="switch" aria-checked={!v.with_game} aria-label="Pause while I play" onClick={() => say("agents_with_game", { on: !v.with_game })}>{v.with_game ? "Off" : "On"}</button></div>
      <div className="card ag-list">{LIST.filter((a) => a.id !== "nightly" || v.nightly).map((a) => {
        const r = v.runs[a.id], paused = v.paused.includes(a.id), waits = !paused && v.playing && (a.id === "nightly" || (!v.with_game && a.id !== "sales"));
        const state = v.now === a.id ? "Working now" : paused ? "Paused" : waits ? "Waiting for the game to close" : "On";
        return <div key={a.id}><div className="ag-row aa">
          <div className="ag-n"><b><i className={`ag-dot ${paused ? "off" : waits ? "wait" : ""}`} />{a.name}</b><span>{a.what}</span></div>
          <div className="ag-n"><span className="ag-strong">{a.when}</span><span>{a.cost}</span></div>
          <div className="ag-n"><span className="ag-strong">{state}</span><span>{r ? `Last ran ${ago(r.at)}, took ${r.ms < 1500 ? "a second" : `${Math.round(r.ms / 1000)} seconds`}` : "Hasn't run yet"}</span></div>
          <div className="ag-n"><span className="ag-strong">{r?.said ?? ""}</span>{r?.bad.length ? <button className="link" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? "" : a.id)}>{open === a.id ? "Hide" : "Show what"}</button> : null}</div>
          <button aria-label={`${paused ? "Start" : "Pause"} ${a.name}`} onClick={() => say("agent_pause", { id: a.id, on: !paused })}>{paused ? "Start" : "Pause"}</button>
        </div>{open === a.id && r && <ul className="ag-bad">{r.bad.map((b, i) => <li key={i}>{b}</li>)}</ul>}</div>;
      })}</div>
      <p className="muted small">None of these use Claude or tokens. Lodestone also fetches new prices and filter updates once an hour.</p>
    </div>
  );
}
