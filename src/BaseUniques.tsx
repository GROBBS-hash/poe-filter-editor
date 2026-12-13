import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { CurrencyIcon, ItemIcon } from "./icons";
import { MoneyShort, useSmall } from "./money";

/** "What could this be?": every unique that drops on this base, with its poe.ninja price, most valuable first.
 *  Shown for uniques we can't name yet (unidentified, or read off the ground), and with `chance` for a plain
 *  white item: what an Orb of Chance could turn it into. */
export default function BaseUniques({ base, divine, chance }: { base: string; divine?: number | null; chance?: boolean }) {
  const sm = useSmall();
  const [list, setList] = useState<[string, number][]>([]);
  useEffect(() => {
    let live = true;
    invoke<[string, number][]>("base_uniques", { base }).then((l) => live && setList(l ?? [])).catch(() => live && setList([]));
    return () => { live = false; };
  }, [base]);
  if (list.length === 0) return null;
  // A white base is only worth a look when a good unique sits on it.
  if (chance && list[0][1] < (divine ?? 100) / 2) return null;
  const top = list[0][1];
  return (
    <div className="bu">
      <div className="bu-title">{chance ? (list.length === 1 ? "Orb of Chance could make it" : `Orb of Chance could make it one of ${list.length} uniques`)
        : list.length === 1 ? `The only unique ${base}` : `Could be one of ${list.length} uniques`}</div>
      <ul>
        {list.slice(0, 8).map(([name, v]) => (
          <li key={name} className={v >= 100 ? "hi" : v >= 20 ? "mid" : ""}>
            <ItemIcon name={name} base={base} size={22} />
            <span className="bu-name">{name}</span>
            <span className="bu-price">
              {sm.id === "exalted" ? <MoneyShort c={v} divine={divine ?? null} /> : divine && v >= divine ? <>{+(v / divine).toFixed(1)}<CurrencyIcon id="divine" /></> : <>{v >= 10 ? Math.round(v) : +v.toFixed(1)}<CurrencyIcon id="chaos" /></>}
            </span>
          </li>
        ))}
      </ul>
      {chance && (
        <div className="muted small">The odds of the big one are tiny, which is why the plain base still sells for its normal price.</div>
      )}
      {!chance && list.length > 1 && top >= 20 && list[list.length - 1][1] < top / 5 && (
        <div className="muted small">Prices differ a lot: identify it (or check the name) before getting excited.</div>
      )}
    </div>
  );
}
