import { Fragment, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { friendly } from "./errors";
import { CurrencyIcon, ItemIcon } from "./icons";
import { MoneyShort } from "./money";
import { priceNote, type Paid } from "./resellStore";
import { advise, ageOf, inShop, ratesOf, sitting, WORTH_KEY, type Shop, type Worth } from "./unsold";
import { rarityClass } from "./rarity";
import { usePersist } from "./usePersist";
import "./agents.css";

const long = (ms: number) => { const d = Math.floor(ms / 86400_000); return d >= 2 ? `${d} days` : (ms < 3600_000 ? "under an hour" : `${Math.floor(ms / 3600_000)} h`); };

/** Not selling (PoE 2, 23 Dec 2026): what has been in your shop for six hours or more (two days when it's dear), and what to ask instead. */
export default function Unsold({ game }: { game: string }) {
  const [v, setV] = useState<Shop | null>(null);
  const [worth] = usePersist<Record<string, Worth>>(WORTH_KEY, {});
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const [wait, setWait] = useState("");
  const load = () => invoke<Shop>("shop_view").then((s) => { setV(s); return s; }).catch((e) => { setSaid(friendly(e)); return null; });
  // Opening the page reads the shop again when that's half an hour old (23 Dec: he had repriced them all and they still showed).
  useEffect(() => { load().then((s) => { if (s?.poe2 && Date.now() - (s.listed?.time ?? 0) * 1000 > 30 * 60_000) read(); }); const un = [listen("agents-changed", load),
    // The trade site can make it wait ten minutes: say so (27 Dec).
    listen<[number, number, string]>("wealth-progress", (e) => setWait(e.payload[2].startsWith("The trade site") ? e.payload[2] : ""))]; return () => { for (const u of un) u.then((f) => f()).catch(() => {}); }; }, []);
  if (game !== "Poe2") return <div className="card no-game-filter"><h3>PoE 2 only</h3><p className="muted">This page reads your Path of Exile 2 shop. Switch to PoE 2 at the top to see it.</p></div>;
  const rates = ratesOf(v);
  // By shop tab, the one with the most first: a whole tab is lowered in one go with Reprice.
  const rows = sitting(v?.listed?.items ?? [], rates);
  const tabs = [...rows.reduce((m, i) => m.set(i.tab, [...(m.get(i.tab) ?? []), i]), new Map<string, typeof rows>())].sort((a, b) => b[1].length - a[1].length);
  const [folds, setFolds] = usePersist<string[]>("unsold.folded", []);
  const read = () => { setBusy(true); setSaid(""); invoke("poe2_listed_read").then(load).catch((e) => setSaid(friendly(e))).finally(() => { setBusy(false); setWait(""); }); };
  const copy = (id: string, p: Paid) => { navigator.clipboard.writeText(priceNote(p)).then(() => setCopied(id)).catch(() => setSaid("That didn't copy. Try again.")); };
  return (
    <div className="ag">
      <div className="ag-bar">
        <span className="muted">{v?.listed ? `${rows.length} of ${inShop(v.listed.items).length} listings · shop read ${long(Date.now() - v.listed.time * 1000)} ago` : "Your shop hasn't been read yet"}</span>
        <button onClick={read} disabled={busy}>{busy ? "Reading…" : "Read my shop again"}</button>
      </div>
      {busy && wait && <p className="ag-said" role="status">{wait}</p>}
      {said && <p className="ag-said">{said}</p>}
      {v?.listed && !rows.length && <div className="card"><h3>Nothing is stuck</h3><p className="muted">Everything in your shop was listed or repriced in the last 6 hours. Items over your My shop limit get 2 days.</p></div>}
      {rows.length > 0 && <p className="muted ag-tip">To drop a whole tab: open it in your shop in game and press Alt+P.</p>}
      {tabs.map(([tab, list]) => { const shut = folds.includes(tab); return <Fragment key={tab}>
      <button className="ag-tabhead" aria-expanded={!shut} onClick={() => setFolds(shut ? folds.filter((f) => f !== tab) : [...folds, tab])}><span aria-hidden="true">{shut ? "▸" : "▾"}</span><b>{tab}</b><span className="muted">{list.length} not selling</span></button>
      {!shut && <div className="card ag-list">
        {list.map((i) => {
          const a = advise(i, worth[i.id], rates);
          return (
            <div className="ag-row un" key={i.id}>
              <span className="ag-ic">{i.icon ? <img src={i.icon} alt="" /> : <ItemIcon name={i.name} size={38} />}</span>
              <div className="ag-n"><b className={rarityClass(i.kind)}>{i.name}{i.stack > 1 ? ` ×${i.stack}` : ""}</b><span>{long(ageOf(i))}</span></div>
              <div className="ag-n"><b>{i.amount.toLocaleString()}<CurrencyIcon id={i.currency} size={18} /></b><span>you ask</span></div>
              <div className="ag-n">{a.others != null ? <><b><MoneyShort c={a.others} divine={v?.divine ?? null} /></b><span>{a.by}</span></> : <span>no price to compare</span>}</div>
              <div className="ag-n">{a.to ? <b className="ag-gold">Try {a.to.n.toLocaleString()}<CurrencyIcon id={a.to.cur} size={18} /></b> : null}<span>{a.why}</span></div>
              {a.to ? <button onClick={() => copy(i.id, a.to!)} title="Copies the price note, to paste on the item in your shop tab">{copied === i.id ? "Copied" : "Copy price"}</button> : <span />}
            </div>
          );
        })}
      </div>}
      </Fragment>; })}
    </div>
  );
}
