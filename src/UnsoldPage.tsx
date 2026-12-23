import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { friendly } from "./errors";
import { CurrencyIcon, ItemIcon } from "./icons";
import { MoneyShort } from "./money";
import { priceNote, type Paid } from "./resellStore";
import { advise, ageOf, sitting, WORTH_KEY, type Shop, type Worth } from "./unsold";
import { usePersist } from "./usePersist";
import "./agents.css";

const long = (ms: number) => { const d = Math.floor(ms / 86400_000); return d >= 2 ? `${d} days` : (ms < 3600_000 ? "under an hour" : `${Math.floor(ms / 3600_000)} h`); };

/** Not selling (PoE 2, 23 Dec 2026): what has been in your shop for two days or more, and what to ask instead. */
export default function Unsold({ game }: { game: string }) {
  const [v, setV] = useState<Shop | null>(null);
  const [worth] = usePersist<Record<string, Worth>>(WORTH_KEY, {});
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const load = () => invoke<Shop>("shop_view").then(setV).catch((e) => setSaid(friendly(e)));
  useEffect(() => { load(); const un = listen("agents-changed", load); return () => { un.then((f) => f()).catch(() => {}); }; }, []);
  if (game !== "Poe2") return <div className="card no-game-filter"><h3>PoE 2 only</h3><p className="muted">This page reads your Path of Exile 2 shop. Switch to PoE 2 at the top to see it.</p></div>;
  const rates = { divine: v?.divine ?? undefined, exalted: v?.exalted ?? undefined };
  const rows = sitting(v?.listed?.items ?? []);
  const read = () => { setBusy(true); setSaid(""); invoke("poe2_listed_read").then(load).catch((e) => setSaid(friendly(e))).finally(() => setBusy(false)); };
  const copy = (id: string, p: Paid) => { navigator.clipboard.writeText(priceNote(p)).then(() => setCopied(id)).catch(() => setSaid("That didn't copy. Try again.")); };
  return (
    <div className="ag">
      <div className="ag-bar">
        <span className="muted">{v?.listed ? `${rows.length} of ${v.listed.items.length} listings · shop read ${long(Date.now() - v.listed.time * 1000)} ago` : "Your shop hasn't been read yet"}</span>
        <button onClick={read} disabled={busy}>{busy ? "Reading…" : "Read my shop again"}</button>
      </div>
      {said && <p className="ag-said">{said}</p>}
      {v?.listed && !rows.length && <div className="card"><h3>Nothing is stuck</h3><p className="muted">Nothing in your shop has been there for two days without a new price.</p></div>}
      {rows.length > 0 && <div className="card ag-list">
        {rows.map((i) => {
          const a = advise(i, worth[i.id], rates);
          return (
            <div className="ag-row un" key={i.id}>
              <span className="ag-ic">{i.icon ? <img src={i.icon} alt="" /> : <ItemIcon name={i.name} size={38} />}</span>
              <div className="ag-n"><b>{i.name}{i.stack > 1 ? ` ×${i.stack}` : ""}</b><span>{i.tab} · {long(ageOf(i))}</span></div>
              <div className="ag-n"><b>{i.amount.toLocaleString()}<CurrencyIcon id={i.currency} size={18} /></b><span>you ask</span></div>
              <div className="ag-n">{a.others != null ? <><b><MoneyShort c={a.others} divine={v?.divine ?? null} /></b><span>{a.by}</span></> : <span>no price to compare</span>}</div>
              <div className="ag-n">{a.to ? <b className="ag-gold">Try {a.to.n.toLocaleString()}<CurrencyIcon id={a.to.cur} size={18} /></b> : null}<span>{a.why}</span></div>
              {a.to ? <button onClick={() => copy(i.id, a.to!)} title="Copies the price note, to paste on the item in your shop tab">{copied === i.id ? "Copied" : "Copy price"}</button> : <span />}
            </div>
          );
        })}
      </div>}
    </div>
  );
}
