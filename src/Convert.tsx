import { invoke } from "@tauri-apps/api/core";
import { Fragment, useEffect, useState } from "react";
import { friendly } from "./errors";
import { ItemIcon } from "./icons";
import { usePersist } from "./usePersist";

type Step = { from: string; to: string; rate: number; traded_from: number; traded_to: number };
type Route = { steps: Step[]; out: number };
type Converted = { direct: Route | null; routes: Route[]; hubs: string[]; newest: number; hours: number };

const num = (v: number) => (v >= 1000 ? Math.round(v).toLocaleString() : v >= 10 ? v.toFixed(1) : v >= 1 ? v.toFixed(2) : v.toPrecision(2));

/**
 * Convert (17 Dec, from Arbiter): the best way to turn one currency into another on the game's own Currency
 * Exchange, straight or through the busiest currencies ("Chaos → Exalted → Divine" can give more than "Chaos →
 * Divine"). From GGG's hourly figures of what really traded, the last three hours.
 */
export default function Convert({ poe2 }: { poe2: boolean }) {
  const [names, setNames] = useState<string[]>([]);
  const [from, setFrom] = usePersist(`convert.from.${poe2 ? 2 : 1}`, "Chaos Orb");
  const [to, setTo] = usePersist(`convert.to.${poe2 ? 2 : 1}`, "Divine Orb");
  const [amount, setAmount] = useState(100);
  const [res, setRes] = useState<Converted | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    invoke<{ names: string[] }>("exchange_items").then((r) => setNames(r.names)).catch((e) => setErr(friendly(e)));
  }, [poe2]);
  const known = (n: string) => names.includes(n);
  const go = async () => {
    setBusy(true); setErr("");
    try { setRes(await invoke<Converted>("exchange_convert", { from, to, amount })); }
    catch (e) { setErr(friendly(e)); setRes(null); }
    setBusy(false);
  };
  const best = res?.routes[0];
  const direct = res?.direct;
  const ago = res ? Math.max(1, Math.round((Date.now() / 1000 - res.newest) / 3600)) : 0;

  return (
    <div className="card cv">
      <h2>Convert currency</h2>
      <p className="muted small">The best way to turn one currency into another on the game's Currency Exchange: straight, or through
        {poe2 ? " Divine, Exalted or Chaos Orbs" : " Divine or Chaos Orbs"}, whichever gives you more.</p>
      <datalist id="cv-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
      <div className="row cv-form">
        <input type="number" min={1} value={amount} onChange={(e) => setAmount(Math.max(1, +e.target.value))} style={{ width: 90 }} />
        <span className="cv-pick"><ItemIcon name={from} base={from} size={24} /><input list="cv-names" value={from} onChange={(e) => setFrom(e.target.value)} /></span>
        <button className="small link" title="Swap" onClick={() => { setFrom(to); setTo(from); setRes(null); }}>⇄</button>
        <span className="cv-pick"><ItemIcon name={to} base={to} size={24} /><input list="cv-names" value={to} onChange={(e) => setTo(e.target.value)} /></span>
        <button className="primary small" disabled={busy || !known(from) || !known(to) || from === to} onClick={go}>{busy ? "Working it out…" : "Find the best way"}</button>
      </div>
      {err && <p className="warn-text small">{err}</p>}
      {!err && names.length === 0 && <p className="muted small">Getting the exchange's latest figures…</p>}
      {res && (res.routes.length === 0
        ? <p className="muted small">Not enough trades between these lately to say.</p>
        : <>
          {best && direct && best.steps.length > 1 && best.out > direct.out * 1.005 && (
            <div className="cv-tip">Going {best.steps.slice(0, -1).map((s) => s.to).join(" then ")} first gets you <b>{Math.round((best.out / direct.out - 1) * 100)}% more</b> than swapping straight.</div>
          )}
          {best && best.steps.length === 1 && res.routes.length > 1 && (
            <div className="cv-tip">Swapping straight is the best way right now.</div>
          )}
          <table className="w-table cv-table"><tbody>
            {res.routes.map((r, i) => (
              <tr key={i} className={i === 0 ? "cv-best" : ""}>
                <td className="cv-chain">
                  <ItemIcon name={from} base={from} size={22} />
                  {r.steps.map((s, j) => <Fragment key={j}><span className="muted">→</span><ItemIcon name={s.to} base={s.to} size={22} /></Fragment>)}
                </td>
                <td>{r.steps.length === 1 ? "Straight" : `Via ${r.steps.slice(0, -1).map((s) => s.to).join(", then ")}`}
                  <div className="muted small">{r.steps.map((s) => `1 ${s.from} = ${num(s.rate)} ${s.to}`).join(" · ")}</div></td>
                <td className="cv-out"><b>{num(r.out)}</b> <span className="muted small">{to}</span>
                  {direct && r.steps.length > 1 && <div className={`small ${r.out >= direct.out ? "up" : "down"}`}>{r.out >= direct.out ? "+" : "−"}{Math.abs(Math.round((r.out / direct.out - 1) * 100))}% vs straight</div>}</td>
              </tr>
            ))}
          </tbody></table>
          <p className="muted small">What really traded on the exchange in the last {res.hours} hour{res.hours > 1 ? "s" : ""} (GGG's hourly figures, newest about {ago} hour{ago > 1 ? "s" : ""} old).
            Prices move, so check the exchange before a big swap; each order also costs a little gold.</p>
        </>)}
    </div>
  );
}
