import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/** One notable or keystone, scored by Path of Building (src-tauri/pob/worker.lua nodePower). */
type Node = { id: number; name: string; kind: string; taken: boolean; points: number; lines: string[]; path: number[];
  dps: number; ehp: number; life: number; es: number };
type Power = { base: { dps: number; ehp: number; life: number; es: number }; nodes: Node[] };
type Mode = "damage" | "tough" | "back";

/** Kept while the editor is open: one run per build stage (about 10 seconds each). */
const cache = new Map<string, Power>();

const pct = (v: number, base: number) => (base > 0 ? (v / base) * 100 : 0);
const sign = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`;

/** My build > Best points (4 Dec 2026, idea from PoB Redux's "Node Power"): Path of Building tries every notable and
 *  keystone near this stage's tree (with the points on the way) and the ones already taken, and ranks them. */
export default function BestPoints({ stage, stageKey, onShow }: { stage: number; stageKey: string; onShow: (id: number, path: number[]) => void }) {
  const [res, setRes] = useState<Power | null>(() => cache.get(stageKey) ?? null);
  const [shownFor, setShownFor] = useState(stageKey);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [mode, setMode] = useState<Mode>("damage");
  if (shownFor !== stageKey) { setShownFor(stageKey); setRes(cache.get(stageKey) ?? null); setErr(""); }

  const run = () => {
    setBusy(true); setErr("");
    invoke<Power>("pob_power", { stage }).then((p) => { cache.set(stageKey, p); setRes(p); })
      .catch((e) => setErr(String(e))).finally(() => setBusy(false));
  };

  const intro = <p className="muted small">Path of Building tries every notable and keystone near your tree on this stage, with the small
    points on the way there, and works out what each does to your damage and toughness (its Effective Hit Pool). It also
    tries taking back the ones you have.</p>;

  if (!res) return (
    <div className="bp">
      {intro}
      <div><button className="primary" disabled={busy} onClick={run}>{busy ? "Working it out… (about 10 seconds)" : "Work out the best points"}</button></div>
      {err && <div className="uf-err">{err}</div>}
    </div>
  );

  const b = res.base;
  const d = (n: Node) => pct(n.dps, b.dps), t = (n: Node) => pct(n.ehp, b.ehp);
  const list = (() => {
    const fresh = res.nodes.filter((n) => !n.taken);
    if (mode === "damage") return fresh.filter((n) => d(n) >= 0.1).sort((x, y) => d(y) / y.points - d(x) / x.points);
    if (mode === "tough") return fresh.filter((n) => t(n) >= 0.1).sort((x, y) => t(y) / y.points - t(x) / x.points);
    // Least lost first: damage and toughness lost together.
    return res.nodes.filter((n) => n.taken).sort((x, y) => (d(y) + t(y)) / y.points - (d(x) + t(x)) / x.points);
  })().slice(0, 20);

  const change = (n: Node) => (
    <span className="bp-change small">
      {Math.abs(d(n)) >= 0.05 && <span className={n.dps > 0 ? "up" : "down"}>{sign(d(n))}% damage</span>}
      {Math.abs(t(n)) >= 0.05 && <span className={n.ehp > 0 ? "up" : "down"}>{sign(t(n))}% toughness</span>}
      {Math.abs(d(n)) < 0.05 && Math.abs(t(n)) < 0.05 && <span className="muted">no change Path of Building can see</span>}
      {Math.round(n.life) !== 0 && <span className={n.life > 0 ? "up" : "down"}>{sign(n.life, 0)} life</span>}
      {Math.round(n.es) !== 0 && <span className={n.es > 0 ? "up" : "down"}>{sign(n.es, 0)} ES</span>}
    </span>
  );

  return (
    <div className="bp">
      <div className="uf-from">
        <button className={`chip ${mode === "damage" ? "on" : ""}`} onClick={() => setMode("damage")}>More damage</button>
        <button className={`chip ${mode === "tough" ? "on" : ""}`} onClick={() => setMode("tough")}>More toughness</button>
        <button className={`chip ${mode === "back" ? "on" : ""}`} onClick={() => setMode("back")}>Points to take back</button>
        <span style={{ flex: 1 }} />
        <button className="link small" disabled={busy} onClick={run}>{busy ? "Working…" : "Work out again"}</button>
      </div>
      <p className="muted small">{mode === "back"
        ? "The ones you have, losing the least first (with the points only they hold up). PoB only measures damage and toughness: a point showing nothing may still do something it can't see, like regen, mana, speed or ailments. It also doesn't check you could still wear your gear (Supreme Ostentation, for one, is what lets you)."
        : `Best value per point first. Now: ${Math.round(b.dps).toLocaleString()} damage per second, ${Math.round(b.ehp).toLocaleString()} toughness (Effective Hit Pool).`}</p>
      {err && <div className="uf-err">{err}</div>}
      {list.length === 0 && <div className="empty">Nothing near your tree changes this.</div>}
      <ol className="bp-list">
        {list.map((n) => (
          <li key={n.id} className={`bp-row ${n.kind === "Keystone" ? "key" : ""}`}>
            <span className={`bp-dot ${n.kind === "Keystone" ? "key" : ""}`} />
            <div className="bp-txt">
              <div><b>{n.name}</b> <span className="muted small">{n.taken ? (n.points > 1 ? `with ${n.points - 1} point${n.points > 2 ? "s" : ""} only it holds up` : "")
                : `${n.points} point${n.points > 1 ? "s" : ""}${n.points > 1 ? " with the way there" : ""}`}</span></div>
              {change(n)}
              <div className="muted small bp-lines">{n.lines.join(" · ")}</div>
            </div>
            <div className="bp-side">
              {mode !== "back" && <div className="bp-per">{sign((mode === "damage" ? d(n) : t(n)) / n.points)}%<span className="muted small"> a point</span></div>}
              <button className="link small" onClick={() => onShow(n.id, n.path)}>On tree</button>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
