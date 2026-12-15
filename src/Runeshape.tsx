import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";

export type RuneRow = { y: number; h: number; text: string; value: number | null; high: number | null; thin: boolean; best: boolean; icon: string | null };
export type RunePanel = { rows: RuneRow[]; divine: number | null };

/** Exalted, or divines once it's worth one. */
function worth(v: number, divine: number | null): string {
  if (divine && v >= divine) return `${(v / divine).toFixed(v / divine < 10 ? 1 : 0)} div`;
  return `${v < 10 ? (Math.round(v * 10) / 10).toString() : Math.round(v)} ex`;
}
/** Colour by worth, like RuneshapePriceChecker: grey < 0.5 ex, orange < 1, yellow < 5, green 5+. */
const tier = (v: number) => v < 0.5 ? "low" : v < 1 ? "meh" : v < 5 ? "ok" : "good";

/** PoE 2 Runeshape Combinations: a price beside each row of the panel (15 Dec, like the RuneshapePriceChecker tool
 *  he used, in our style: the item's picture, a coloured price, a star on the best pick, a warning when few sell).
 *  The window never takes clicks and never shows in screen reads. */
export function RuneshapeWindow({ start }: { start?: RunePanel }) {
  const [p, setP] = useState<RunePanel | null>(start ?? null);
  useEffect(() => {
    const un = listen<RunePanel>("runeshape-rows", (e) => setP(e.payload));
    return () => { un.then((f) => f()); };
  }, []);
  if (!p) return null;
  return <div className="rs-panel">{p.rows.map((r, i) => {
    const size = Math.round(r.h * 1.05);
    return (
      <div key={i} className={`rs-tag ${r.value == null ? "none" : r.high != null ? "range" : tier(r.value)} ${r.best ? "best" : ""}`}
        style={{ top: r.y, fontSize: size, ["--rs-h" as string]: `${size}px` }} title={r.text}>
        {r.best && <span className="rs-star" aria-label="Best pick">★</span>}
        {r.icon && <img src={r.icon} alt="" />}
        <b>{r.value == null ? "?" : r.high != null ? `${worth(r.value, p.divine)} – ${worth(r.high, p.divine)}` : worth(r.value, p.divine)}</b>
        {r.thin && <span className="rs-thin" title="Few sell each day: this price may be off">⚠</span>}
      </div>
    );
  })}</div>;
}
