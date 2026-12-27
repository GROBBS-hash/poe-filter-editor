import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CurrencyIcon } from "./icons";
import { friendly } from "./errors";
import { usePersist } from "./usePersist";
import { useFitHeight, WinBar } from "./WinFrame";
import { CURS, chaosOf, type Cur, type Paid, type Rates } from "./resellStore";
import { dropPrice } from "./dropPrice";
import { SellBag } from "./SellBag";
import { inShop } from "./unsold";
import { groupSales, salesKey, soldBefore, type Group, type Sold } from "./saleHistory";
import { rarityClass } from "./rarity";
import "./shop-tab.css";

/** My shop (Alt+P, PoE 2, 23 Dec 2026). Sell from my bag is SellBag.tsx; Lower prices drops every price in the open shop tab by a percentage. Shows each new price
 *  first; `shop_app.rs` then changes them one by one in the game, checking each. */

type Item = { id: string; name: string; tab: string; icon: string; kind?: string; amount: number; currency: string; x: number; y: number; w: number; h: number; indexed: string; instant?: boolean };
type View = { listed: { time: number; total: number; items: Item[] } | null; divine: number | null; exalted: number | null; open: string | null; poe2: boolean };
export type Opt = { pct: number; low: Paid | null; dear: Paid | null; dearOk: boolean; hours: number; quick?: boolean;
  /** One price for everything, and where it's on: lowering, selling. */
  fix?: Paid; lowerFix?: boolean; sellFix?: boolean;
  /** Selling: everything in the bag, each priced like Alt+S. */
  sellAll?: boolean;
  /** His way of lowering: out into the bag, then back in with Ctrl+right-click. */
  putBack?: boolean };
type Row = { it: Item; to: Paid | null; why: string; dear: boolean; up?: boolean };
export type State = { state: "done" | "skip" | "stop" | "wait"; why: string };

/** The game locks a price for about this long after listing or changing it. */
const LOCK = 10 * 60_000;
const START: Opt = { pct: 10, low: null, dear: { n: 1, cur: "divine" }, dearOk: false, hours: 0 };

/** The speed word under the slider: "Normal" in the middle, otherwise how many times normal. */
const speedWord = (s: number) => (s === 1 ? "Normal" : `${s.toFixed(1)}×`);

export const Orb = ({ p }: { p: { n: number; cur: string } }) => <span className="st-p">{p.n.toLocaleString()}<CurrencyIcon id={p.cur} size={18} /></span>;

/** What it sold for before, from the sales log: a click asks that. */
export const Before = ({ g, use }: { g?: Group; use?: (p: Paid) => void }) => g?.usual ? <em className="st-was" title={`You sold ${g.n} of these, usually for this${use ? ". Click to ask it" : ""}`}
  onClick={use && ((e) => { e.preventDefault(); use(g.usual!); })}>sold {g.n}× for {g.usual.n}<CurrencyIcon id={g.usual.cur} size={14} /></em> : null;
export const readSales = (r: Rates): Group[] => { try { return groupSales(JSON.parse(localStorage.getItem(salesKey(true)) || "[]") as Sold[], r); } catch { return []; } };

export function Amount({ label, tip, v, set }: { label: string; tip: string; v: Paid | null; set: (p: Paid | null) => void }) {
  return (
    <label className="st-opt" title={tip}><span>{label}</span>
      <input className="text" inputMode="numeric" placeholder="off" value={v?.n ?? ""} aria-label={label}
        onChange={(e) => { const n = parseInt(e.target.value, 10); set(n > 0 ? { n, cur: v?.cur ?? "chaos" } : null); }} />
      <select value={v?.cur ?? "chaos"} disabled={!v} aria-label={`${label}: orb`} onChange={(e) => v && set({ ...v, cur: e.target.value as Cur })}>
        {CURS.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}</select>
    </label>
  );
}

/** By percent / by rolls, or one price for everything. */
export function OnePrice({ o, set, on, pick, other, all }: { all?: { on: boolean; pick: () => void }; o: Opt; set: (p: Partial<Opt>) => void; on: boolean; pick: (on: boolean) => void; other: string }) {
  const p = o.fix ?? { n: 1, cur: "chaos" as Cur };
  return (
    <div className="st-how">
      <label><input type="radio" name="st-how" checked={!on && !all?.on} onChange={() => pick(false)} /> {other}</label>
      {all && <label title="Everything in your bag, each priced the way Alt+S does it"><input type="radio" name="st-how" checked={!on && all.on} onChange={all.pick} /> Price everything</label>}
      {all && <span className="st-break" />}
      <label><input type="radio" name="st-how" checked={on} onChange={() => pick(true)} /> All at</label>
      <input className="text" inputMode="numeric" aria-label="One price for everything" value={p.n || ""} onFocus={() => pick(true)}
        onChange={(e) => set({ fix: { ...p, n: Math.max(0, parseInt(e.target.value, 10) || 0) } })} />
      <span className="st-orbs">{CURS.map((c) => <button key={c} aria-pressed={p.cur === c} title={c[0].toUpperCase() + c.slice(1)} aria-label={c} onClick={() => set({ fix: { ...p, cur: c } })}><CurrencyIcon id={c} size={20} /></button>)}</span>
    </div>
  );
}

export function rowsOf(items: Item[], o: Opt, r: Rates, now = Date.now()): Row[] {
  return items.map((it) => {
    const row = (to: Paid | null, why: string, dear = false): Row => ({ it, to, why, dear });
    if (!CURS.includes(it.currency as Cur) || !Number.isInteger(it.amount)) return row(null, "priced in another orb");
    const from: Paid = { n: it.amount, cur: it.currency as Cur };
    const age = now - Date.parse(it.indexed);
    if (age < LOCK) return row(null, "listed under 10 minutes ago, still locked");
    if (o.hours > 0 && age < o.hours * 3600_000) return row(null, `listed in the last ${o.hours} hours`);
    const all = o.lowerFix ? o.fix ?? { n: 1, cur: "chaos" as Cur } : null;
    if (all && !(all.n > 0)) return row(null, "type a price");
    if (all && all.n === from.n && all.cur === from.cur) return row(null, "already that price");
    const to = all ?? dropPrice(from, o.pct, r);
    if (!to) return row(null, "can't go lower");
    const up = all && (chaosOf(to, r) ?? 0) > (chaosOf(from, r) ?? Infinity);
    if (up) return { ...row(to, ""), up: true };
    const c = chaosOf(to, r), low = o.low && chaosOf(o.low, r);
    if (low != null && c != null && c < low - 1e-9) return row(null, "would go under your lowest price");
    const was = chaosOf(from, r), dear = o.dear && chaosOf(o.dear, r);
    return row(to, "", !o.dearOk && dear != null && was != null && was >= dear);
  }).sort((a, b) => a.it.x - b.it.x || a.it.y - b.it.y);
}

export function ShopTabWindow() {
  const [v, setV] = useState<View | null>(null);
  const [o, setO] = usePersist<Opt>("shop.reprice", START);
  const [mode, setMode] = usePersist<"lower" | "sell">("shop.mode", "lower");
  const [more, setMore] = usePersist("shop.reprice.more", false);
  const [pick, setPick] = useState<string | null>(null);
  const [flip, setFlip] = useState<Record<string, boolean>>({});
  const [did, setDid] = useState<Record<string, State>>({});
  const [busy, setBusy] = useState("");
  const [said, setSaid] = useState("");
  // The trade site makes it wait: until when.
  const [wait, setWait] = useState("");
  const [key, setKey] = useState("Alt+P");
  const [speed, setSpeed] = useState(1);
  useFitHeight(430, 200);

  const hide = () => invoke("play_hide", { label: "shoptab" });
  const load = () => invoke<View>("shop_view").then(setV).catch((e) => setSaid(friendly(e)));
  useEffect(() => {
    load();
    invoke<Record<string, unknown>>("get_settings").then((s) => {
      setKey(typeof s?.key_shoptab === "string" ? s.key_shoptab : "Alt+P");
      if (typeof s?.shop_speed === "number") setSpeed(s.shop_speed);
    }).catch(() => {});
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    window.addEventListener("keydown", onKey);
    const un = [listen("play-shown", () => { load(); }),
      listen<[number, number, string]>("wealth-progress", (e) => { setWait(e.payload[2].startsWith("The trade site") ? e.payload[2] : ""); setBusy((b) => (b ? (e.payload[1] > 1 ? `Reading ${e.payload[0]} of ${e.payload[1]}…` : "Reading…") : b)); }),
      listen<State & { id: string }>("shop-step", (e) => setDid((d) => ({ ...d, [e.payload.id]: e.payload }))),
      listen<string>("shop-done", (e) => setSaid(e.payload))];
    return () => { window.removeEventListener("keydown", onKey); for (const u of un) u.then((f) => f()).catch(() => {}); };
  }, []);

  const tabs = useMemo(() => [...new Set(inShop(v?.listed?.items).map((i) => i.tab))].sort(), [v]);
  const tab = pick ?? v?.open ?? null;
  const rates: Rates = { divine: v?.divine ?? undefined, exalted: v?.exalted ?? undefined };
  const before = useMemo(() => readSales({ divine: v?.divine ?? undefined, exalted: v?.exalted ?? undefined }), [v]);
  const items = inShop(v?.listed?.items).filter((i) => i.tab === tab);
  // An older read has no places in it: it has to be read again.
  const old = items.some((i) => !i.id);
  const rows = rowsOf(items, o, rates);
  const isOn = (r: Row) => !!r.to && did[r.it.id]?.state !== "done" && (flip[r.it.id] ?? !(r.dear || r.up));
  const on = rows.filter(isOn);
  const read = () => {
    setBusy("Reading…"); setSaid("");
    invoke("poe2_listed_read").then(() => { setDid({}); setFlip({}); return load(); }).catch((e) => setSaid(friendly(e))).finally(() => { setBusy(""); setWait(""); });
  };
  const go = (one: boolean) => {
    setSaid("");
    const jobs = on.map((r) => ({ id: r.it.id, name: r.it.name, x: r.it.x, y: r.it.y, w: r.it.w, h: r.it.h, old_n: r.it.amount, old_cur: r.it.currency, n: r.to!.n, cur: r.to!.cur }));
    invoke(o.putBack ? "shop_relist" : "shop_reprice", { jobs: one ? jobs.slice(0, 1) : jobs, big: items.some((i) => i.x + i.w > 12 || i.y + i.h > 12), one }).catch((e) => setSaid(friendly(e)));
  };
  const set = (p: Partial<Opt>) => setO({ ...o, ...p });
  const pct = (n: number) => set({ pct: Math.max(1, Math.min(90, Math.round(n) || 1)) });
  const bumpSpeed = (n: number) => { const s = Math.min(2, Math.max(0.5, Math.round(n * 10) / 10)); setSpeed(s); invoke("set_shop_speed", { speed: s }).catch(() => {}); };

  if (v && !v.poe2) return <div className="bo pw st"><WinBar title="My shop" onClose={hide} compact /><div className="bo-body"><p className="st-note">This is for Path of Exile 2.</p></div></div>;
  return (
    <div className="bo pw st">
      <WinBar title="My shop" onClose={hide} compact>{key && <kbd className="st-key" title="Shows and hides this window">{key}</kbd>}</WinBar>
      <div className="bo-body">
        <div className="st-tabs" role="tablist">
          <button role="tab" aria-selected={mode === "lower"} onClick={() => { setMode("lower"); setSaid(""); }}>Lower prices</button>
          <button role="tab" aria-selected={mode === "sell"} onClick={() => { setMode("sell"); setSaid(""); }}>Sell from my bag</button>
        </div>
        <div className="st-speed" title="How fast it moves the mouse in the game while pricing or selling. Faster is quicker; slower gives the game more time to keep up.">
          <span className="st-lab">Speed</span>
          <input type="range" min={0.5} max={2} step={0.1} value={speed} aria-label="Shop speed"
            onChange={(e) => bumpSpeed(Number(e.target.value))} />
          <b>{speedWord(speed)}</b>
        </div>
        {mode === "sell" ? <SellBag o={o} set={set} did={did} setDid={setDid} said={said} setSaid={setSaid} /> : <>
        <OnePrice o={o} set={set} on={!!o.lowerFix} pick={(lowerFix) => { set({ lowerFix }); setFlip({}); }} other="Drop by %" />
        {!o.lowerFix && <div className="st-pct">
          <span className="st-lab">Drop prices by</span>
          <button aria-label="Less" onClick={() => pct(o.pct - 5)}>−</button>
          <b>{o.pct}%</b>
          <button aria-label="More" onClick={() => pct(o.pct + 5)}>+</button>
          <input type="range" min={1} max={50} value={Math.min(50, o.pct)} aria-label="Drop prices by, percent" onChange={(e) => pct(Number(e.target.value))} />
        </div>}
        <div className="st-how" role="radiogroup" aria-label="How">
          <label title="Opens each item's price and changes it where it is. Checks every price."><input type="radio" name="st-way" checked={!o.putBack} onChange={() => set({ putBack: false })} /> Change them in the shop</label>
          <label title="Ctrl+clicks them into your bag, sets the price on the first one, then Ctrl+right-clicks the rest back in"><input type="radio" name="st-way" checked={!!o.putBack} onChange={() => set({ putBack: true })} /> Take out, put back in</label>
        </div>
        <div className="st-bar">
          <select value={tab ?? ""} aria-label="Shop tab" onChange={(e) => { setPick(e.target.value || null); setFlip({}); }}>
            {!tab && <option value="">Which shop tab?</option>}
            {tabs.map((t) => <option key={t} value={t}>{t}{t === v?.open ? " (open now)" : ""}</option>)}
          </select>
          <button disabled={!!busy} onClick={read} title="Reads what you have for sale from the trade site. Do this after things sell or change.">{busy || (v?.listed ? "Read again" : "Read my shop")}</button>
        </div>
        {busy && wait && <p className="st-note" role="status">{wait}</p>}
        {v?.listed && !busy && <p className="st-note">Read {new Date(v.listed.time * 1000).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}. {old ? "Too old to use: read it again." : v.listed.total > v.listed.items.length ? `Got ${v.listed.items.length} of your ${v.listed.total} listed items, so some may be missing here.` : ""}</p>}
        <button className="link small st-more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "▾" : "▸"} Limits</button>
        {more && <div className="st-opts">
          <Amount label="Never go under" tip="Items that would end up cheaper than this keep their price" v={o.low} set={(low) => set({ low })} />
          <Amount label="Ask me about items over" tip="These start unticked: tick the ones you want lowered" v={o.dear} set={(dear) => set({ dear })} />
          <label className="st-opt"><span>Don't ask, lower those too</span><input type="checkbox" checked={o.dearOk} onChange={(e) => set({ dearOk: e.target.checked })} /></label>
          <label className="st-opt" title="0 = off"><span>Leave alone if listed in the last</span><input className="text" inputMode="numeric" value={o.hours || ""} placeholder="off" aria-label="Hours"
            onChange={(e) => set({ hours: Math.max(0, parseInt(e.target.value, 10) || 0) })} /><i>hours</i></label>
        </div>}
        {tab && !old && <div className="st-list">
          {rows.map((r) => {
            const d = did[r.it.id];
            return (
              <label key={r.it.id} className={`st-row ${r.to ? "" : "off"} ${d?.state ?? ""}`}>
                <input type="checkbox" checked={isOn(r)} disabled={!r.to || d?.state === "done"} onChange={(e) => setFlip({ ...flip, [r.it.id]: e.target.checked })} />
                {r.it.icon ? <img src={r.it.icon} alt="" loading="lazy" /> : <span />}
                <span className="st-nm"><span className={rarityClass(r.it.kind)}>{r.it.name}</span><small>{d?.state === "done" ? "Changed ✓" : d?.why || (d?.state === "wait" ? "Waiting for your click" : r.why || (r.up ? "This would raise it" : r.dear && !isOn(r) ? "Over your limit: tick to lower it" : ""))}</small><Before g={soldBefore(before, r.it.name)} /></span>
                <Orb p={{ n: r.it.amount, cur: r.it.currency }} />
                <span className="st-to">{r.to ? <>→ <Orb p={r.to} /></> : "stays"}</span>
              </label>
            );
          })}
        </div>}
        {said && <p className="st-said" role="status">{said}</p>}
        {tab && !old && <div className="st-go">
          <button disabled={!on.length || !!busy} onClick={() => go(true)} title="Fills in the first ticked item and leaves the last click to you">Try the first one</button>
          <button className="primary" disabled={!on.length || !!busy} onClick={() => go(false)}>{o.lowerFix ? "Change" : "Lower"} {on.length} {on.length === 1 ? "price" : "prices"}</button>
        </div>}
        <p className="st-note">{o.putBack ? "Keep that shop tab and your inventory open in the game, with some room in your bag. If it stops halfway, the rest are in your bag, not for sale." : "Keep that shop tab open in the game."} Escape or a big mouse move stops it; a nudge doesn't.</p>
        </>}
      </div>
    </div>
  );
}
