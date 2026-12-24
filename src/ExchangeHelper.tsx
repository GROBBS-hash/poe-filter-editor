import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";

/** `n`: whole pieces he'd get; `worth`: in Divine Orbs; `live`: that rate was read off the game's window; `gold`: what
 *  the order costs in gold, when known; `least`: the cheapest in gold, when that isn't the best sale. */
export type HelpRow = { name: string; icon: string | null; n: number; worth: number; live: boolean; gold: number | null; least: boolean };
export type HelpView = { have: string; qty: number; rows: HelpRow[]; gold: number | null; small: boolean; u: number;
  note: { steps: { name: string; icon: string | null; n: number }[]; worth: number; more: number } | null };

const f = (v: number) => v.toLocaleString("en");
const div = (v: number) => (v >= 100 ? f(Math.round(v)) : v >= 0.1 ? v.toFixed(2) : v.toPrecision(2));
const short = (n: string) => n.replace(/ Orb$/, "").replace(/^Orb of /, "");

/** The Currency Exchange helper (24 Dec, his idea): what to sell for, best first, with the gold each costs. Over the
 *  empty lower half of the game's exchange window; clicks go through it. A way round through other currencies is only a
 *  side note, when it brings a lot more ("only if there's a massive outlier"). */
export function ExchangeHelper({ start }: { start?: HelpView }) {
  const [v, setV] = useState<HelpView | null>(start ?? null);
  useEffect(() => {
    const un = listen<HelpView>("exchange-help", (e) => setV(e.payload));
    return () => { un.then((g) => g()); };
  }, []);
  if (!v || v.rows.length === 0) return null;
  // The game sends screen pixels; the page counts in Windows-scaled ones.
  const size = (v.u / 1080) * 17 / (window.devicePixelRatio || 1);
  const best = v.rows[0].worth;
  const rows = v.small ? v.rows.slice(0, 1) : v.rows;
  return (
    <div className="xh-wrap" style={{ fontSize: size }}>
      <div className="xh">
        <div className="xh-top"><b>Sell {f(v.qty)} {v.have}</b>
          {rows.some((r) => !r.live) && <span>“about” = the last few hours’ trades. Pick it above to check it now.</span>}</div>
        {rows.map((r, i) => {
          const less = best > 0 ? Math.round((1 - r.worth / best) * 100) : 0;
          const over = r.gold != null && v.gold != null && r.gold > v.gold;
          return (
            <div key={r.name} className={`xh-row${i === 0 ? " best" : ""}`}>
              {r.icon ? <img src={r.icon} alt="" /> : <span />}
              <span className="xh-n">{!r.live && <small>about </small>}{f(r.n)} {short(r.name)}</span>
              <span className="xh-w">{r.name === "Divine Orb" ? "" : `worth ${div(r.worth)} divine`}</span>
              <span>{i === 0 ? <span className="xh-tag">Sell for this</span> : less > 0 ? <span className="xh-less">{less}% less</span> : "about the same"}</span>
              <span className={`xh-g${over ? " over" : ""}`}>{r.gold == null ? "" : `${f(r.gold)} gold`}
                {over ? <small>you have {f(v.gold!)}</small> : r.least ? <small className="least">least gold</small> : null}</span>
            </div>
          );
        })}
        {v.note && (
          <div className="xh-note"><b>Way more: {v.note.more > 0 ? `about ${Math.round(v.note.more * 100)}% extra` : "worth a look"}</b> by selling for{" "}
            {v.note.steps.map((s, i) => <span key={s.name}>{i > 0 && ", then swapping to "}{f(s.n)} {short(s.name)}</span>)}. Check each ratio first.</div>
        )}
      </div>
    </div>
  );
}
