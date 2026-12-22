/** The pinned price (22 Dec 2026): a small copy of a price check that stays over the game while Ctrl+D checks the next
 *  item. Drag it by its top bar. Refresh looks its prices up again (one search). */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { useEffect, useRef, useState } from "react";
import { friendly } from "./errors";
import { Price, Spinner, type Listing, type Result, type Setup } from "./TradeWindow";
import { smallUnit, useSmall } from "./money";
import { columnName, rollText, TagChip, tagOf, useKnown } from "./TradeExtras";

export type Pinned = { key: string; title: string; colour: string; sub: string; stats: string[];
  /** The stat in the list, as a place in the setup's filters (-1: none). */
  column: number; setup: Setup; res: Result; at: number };

const ROWS = 5;

export default function TradePin() {
  useSmall(); // re-shown when the game or prices change
  const [pin, setPin] = useState<Pinned | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(Date.now());
  const [known] = useKnown();
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    invoke<Pinned | null>("trade_pinned").then(setPin).catch(() => {});
    const a = listen<Pinned | null>("trade-pinned", (e) => { setPin(e.payload); setErr(""); setBusy(false); setNow(Date.now()); });
    const t = window.setInterval(() => setNow(Date.now()), 20000);
    return () => { a.then((f) => f()); window.clearInterval(t); };
  }, []);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(() => {
      const h = Math.ceil(box.current?.getBoundingClientRect().height ?? 300) + 4;
      getCurrentWindow().setSize(new LogicalSize(352, Math.max(60, h))).catch(() => {});
    });
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [pin == null]);
  if (!pin) return null;
  const { res, setup } = pin;
  const divine = res.divine;
  const typical = res.summary?.[1] ?? null;
  const col = setup.filters[pin.column];
  const rows = res.listings.map((l) => ({ l, t: tagOf(l.seller, known) })).filter((x) => !(known?.hide && x.t === "avoid")).slice(0, ROWS);
  const refresh = async () => {
    setBusy(true); setErr("");
    try {
      const r = await invoke<Result>("trade_search", { setup, fresh: true });
      const next = { ...pin, res: r, at: Date.now() };
      setPin(next); setNow(Date.now());
      invoke("trade_pin", { data: next, quiet: true }).catch(() => {});
    } catch (e) { setErr(friendly(e)); }
    setBusy(false);
  };
  const mins = Math.max(0, Math.round((now - pin.at) / 60000));
  return (
    <div className="qm twp" ref={box}>
      <div className="twp-bar" data-tauri-drag-region>
        <span data-tauri-drag-region>Pinned · drag to move</span>
        <button disabled={busy} title="Looks the prices up again (one search)" onClick={() => { refresh(); invoke("trade_pin_done").catch(() => {}); }}>{busy ? <Spinner /> : "Refresh"}</button>
        <button className="twp-x" aria-label="Close pinned price" onClick={() => invoke("trade_unpin").catch(() => {})}>×</button>
      </div>
      <div className="twp-top">
        <div><div className="twp-name" style={{ color: pin.colour }}>{pin.title}</div><div className="twp-sub">{pin.sub}</div></div>
        <div className="twp-price">
          {typical != null ? <b>{divine && typical >= divine ? <Price n={typical / divine} cur="divine" /> : <Price n={typical} cur="chaos" />}</b> : <b>–</b>}
          <div>{res.total.toLocaleString()} listed</div>
        </div>
      </div>
      {pin.stats.length > 0 && <div className="twp-stats">{pin.stats.map((s) => <div key={s}>{s}</div>)}</div>}
      <div className={`twp-list ${col ? "roll" : ""}`}>
        {rows.length > 0 && col && <div className="twp-row twp-th"><span>Price</span><span title={col.label}>{columnName(col.label)}</span><span>Seller</span></div>}
        {rows.map(({ l, t }: { l: Listing; t: ReturnType<typeof tagOf> }, i) => (
          <div key={i} className={`twp-row ${t ?? ""}`}>
            <span className="twp-amt"><Price n={l.amount} cur={l.currency} real />{l.chaos != null && ![smallUnit().id, "divine"].includes(l.currency) && <small>= <Price n={l.chaos} cur="chaos" /></small>}</span>
            {col && <b>{rollText(col.label, l.rolls?.[pin.column])}</b>}
            <span className="twp-who"><span>{l.seller || l.account}</span><TagChip t={t} /></span>
          </div>
        ))}
        {rows.length === 0 && <div className="muted small twp-none">None for sale like this.</div>}
      </div>
      <div className="twp-foot">{err ? <span className="danger-text">{err}</span> : mins < 1 ? "Prices from just now" : mins < 60 ? `Prices from ${mins} min ago` : `Prices from ${Math.round(mins / 60)} h ago`}</div>
    </div>
  );
}
