import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Spark } from "./Movers";
import { ItemIcon } from "./icons";
import { MoneyShort } from "./money";
import { OrbPick, PaidText } from "./Resell";
import { chaosOf, resellKey, type Bought, type Cur } from "./resellStore";
import { usePersist } from "./usePersist";
import { tradeUrl } from "./wishlistGuides";
import { DAYS, record, type Pick } from "./flipRecord";
import "./agents.css";

type Row = Pick & { by: string; title: string; video: string; was: number; left: number; base: string; unique: boolean; each: number | null; listings: number | null; points: number[]; since: number | null; mine: boolean };
type View = { rows: Row[]; divine: number | null; league: string };
const TABS = [["new", "Just shown"], ["watch", "Watching"], ["bought", "Bought to flip"], ["past", "How past picks did"]] as const;

const day = (s: number) => new Date(s * 1000).toLocaleDateString([], { day: "numeric", month: "short" });
const pct = (n: number) => (Math.abs(n) < 0.5 ? "no change" : `${n > 0 ? "up" : "down"} ${Math.abs(n).toFixed(0)}%`);
const tone = (n: number | null | undefined) => (n == null || Math.abs(n) < 0.5 ? "muted" : n > 0 ? "ag-up" : "ag-down");

/** Flip (PoE 2, 23 Dec 2026, he picked look B): items creators just showed, or whose sellers are drying up, before the price moves. */
export default function Flip({ game }: { game: string }) {
  const [v, setV] = useState<View | null>(null);
  const [tab, setTab] = usePersist<(typeof TABS)[number][0]>("flip.tab", "new");
  const [watch, setWatch] = usePersist<string[]>("flip.watch", []);
  const [bought, setBought] = usePersist<Bought[]>(resellKey(true), []);
  const [paying, setPaying] = useState<string | null>(null);
  const [n, setN] = useState("");
  const [cur, setCur] = useState<Cur>("divine");
  const [said, setSaid] = useState("");
  const [ex, setEx] = useState<number | null>(null);
  useEffect(() => {
    const load = () => invoke<View>("flip_view").then(setV).catch(() => {});
    load();
    invoke<{ exalted: number | null }>("shop_view").then((s) => setEx(s?.exalted ?? null)).catch(() => {});
    const un = listen("flip-changed", load);
    return () => { un.then((f) => f()).catch(() => {}); };
  }, []);
  if (game !== "Poe2") return <div className="card no-game-filter"><h3>PoE 2 only</h3><p className="muted">Flip follows Path of Exile 2 prices. Switch to PoE 2 at the top to see it.</p></div>;

  const rows = v?.rows ?? [], key = (r: Row) => `${r.name} ${r.at}`;
  const flips = bought.filter((b) => b.list === "flip");
  const shown = tab === "watch" ? rows.filter((r, i) => watch.includes(r.name) && rows.findIndex((x) => x.name === r.name) === i) : rows.filter((r) => Date.now() / 1000 - r.at < 7 * 86400);
  const buy = async (r: Row) => {
    setSaid("");
    const league = await invoke<string>("current_trade_league").catch(() => "");
    try { await invoke("open_url", { url: await tradeUrl(league || "Standard", { label: r.name, q: r.unique ? { name: r.name, type: r.base } : { type: r.name } }, true), title: r.name }); }
    catch { setSaid("The trade search didn't open. Try again."); }
  };
  const save = (r: Row) => {
    const x = parseFloat(n.replace(",", "."));
    if (!(x > 0)) return;
    setBought([...bought, { id: `flip-${Date.now()}`, name: r.name, icon: r.name, kind: r.unique ? "unique" : "gem", paid: { n: x, cur }, at: Date.now(), list: "flip", listName: "Flip",
      buy: { label: r.name, q: r.unique ? { name: r.name, type: r.base } : { type: r.name } } }]);
    setPaying(null); setN(""); setTab("bought");
  };
  const list = (rs: Row[]) => rs.map((r) => (
    <div key={key(r)}>
      <div className="ag-row fl">
        <span className="ag-ic"><ItemIcon name={r.name} base={r.base} size={42} /></span>
        <div className="ag-n"><b>{r.name}</b><span>{r.listings != null ? `${r.listings >= 10000 ? "10,000+" : r.listings.toLocaleString()} for sale` : ""}{r.mine ? <em className="ag-tag">You're selling one</em> : null}</span></div>
        <div>{r.each != null ? <MoneyShort c={r.each} divine={v?.divine ?? null} /> : "?"}</div>
        <div title="Its price over the last week">{r.points.length > 1 ? <Spark points={r.points} change={r.points[r.points.length - 1] - r.points[0]} w={110} h={32} /> : null}</div>
        <div className="ag-n">{r.why === "video"
          ? <><button className="link" onClick={() => invoke("open_url", { url: `https://www.youtube.com/watch?v=${r.video}` })}>{r.title}</button><span>{r.by} · {day(r.at)}</span></>
          : <><b>Selling out</b><span>{r.was.toLocaleString()} for sale down to {r.left.toLocaleString()} in a day · {day(r.at)}</span></>}</div>
        <div className={tone(r.since)}>{r.since == null ? "" : `${pct(r.since)} since`}</div>
        <div className="ag-acts">
          <button className="ag-main" onClick={() => buy(r)}>Buy</button>
          <button onClick={() => { setPaying(paying === key(r) ? null : key(r)); setN(""); }} title="Say what you paid, to follow it">Bought</button>
          <button aria-pressed={watch.includes(r.name)} onClick={() => setWatch(watch.includes(r.name) ? watch.filter((x) => x !== r.name) : [...watch, r.name])}>{watch.includes(r.name) ? "Watching" : "Watch"}</button>
        </div>
      </div>
      {paying === key(r) && <div className="ag-pay"><b>What did you pay?</b>
        <input className="text" inputMode="decimal" autoFocus value={n} aria-label="What did you pay?" onChange={(e) => setN(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(r); }} />
        <OrbPick cur={cur} onPick={setCur} poe2 /><button className="ag-main" disabled={!(parseFloat(n) > 0)} onClick={() => save(r)}>Save</button></div>}
    </div>
  ));

  return (
    <div className="ag">
      <div className="ag-tabs" role="tablist">{TABS.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>)}</div>
      {said && <p className="ag-said">{said}</p>}
      {(tab === "new" || tab === "watch") && (shown.length ? <div className="card ag-list">{list(shown)}</div>
        : <div className="card"><h3>{tab === "watch" ? "You're not watching anything" : "Nothing yet"}</h3><p className="muted">{tab === "watch" ? "Press Watch on an item under Just shown." : "Flip looks every hour. Items creators name in new videos, and items that are selling out, appear here."}</p></div>)}
      {tab === "bought" && (flips.length ? <div className="card ag-list">{flips.map((b) => {
        const r = rows.find((x) => x.name === b.name), paid = chaosOf(b.sold ? { n: b.paid.n, cur: b.paid.cur } : b.paid, { divine: v?.divine ?? undefined, exalted: ex ?? undefined });
        const now = b.sold ? chaosOf(b.sold, { divine: v?.divine ?? undefined, exalted: ex ?? undefined }) : r?.each ?? null, gain = paid && now != null ? (now / paid - 1) * 100 : null;
        return <div className="ag-row fb" key={b.id}><span className="ag-ic"><ItemIcon name={b.name} size={42} /></span><div className="ag-n"><b>{b.name}</b><span>{day(b.at / 1000)}</span></div>
          <div className="ag-n"><b><PaidText p={b.paid} /></b><span>paid</span></div>
          <div className="ag-n">{b.sold ? <b><PaidText p={b.sold} /></b> : now != null ? <b><MoneyShort c={now} divine={v?.divine ?? null} /></b> : <b>?</b>}<span>{b.sold ? "sold for" : "poe.ninja now"}</span></div>
          <div className={tone(gain)}>{gain == null ? "" : pct(gain)}</div>
          <button onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "resell" }))}>Open in Resell</button></div>; })}</div>
        : <div className="card"><h3>Nothing bought yet</h3><p className="muted">Press Bought on an item and type what you paid. It goes on Resell too.</p></div>)}
      {tab === "past" && <Past rows={rows} />}
    </div>
  );
}

function Past({ rows }: { rows: Row[] }) {
  const done = rows.filter((r) => r.after.some((a) => a != null));
  if (!done.length) return <div className="card"><h3>No results yet</h3><p className="muted">Every pick is checked 1, 2 and 3 days later. The first results come a day after the first pick.</p></div>;
  return <>
    <div className="ag-score">{(["video", "fewer"] as const).map((w) => { const s = record(done, w); return (
      <div className="card" key={w}><h3>{w === "video" ? "Named in a video" : "Selling out"}</h3>
        {DAYS.map((d, i) => <p key={d}>{s[i].n ? <><b>{s[i].up} of {s[i].n}</b> up by more than 10% after {d} {d === 1 ? "day" : "days"} · middle one <span className={tone(s[i].mid)}>{pct(s[i].mid)}</span></> : <span className="muted">Nothing {d} {d === 1 ? "day" : "days"} old yet</span>}</p>)}
      </div>); })}</div>
    <div className="card ag-list">{done.map((r) => <div className="ag-row fp" key={`${r.name} ${r.at}`}><span className="ag-ic"><ItemIcon name={r.name} base={r.base} size={36} /></span>
      <div className="ag-n"><b>{r.name}</b><span>{r.why === "video" ? r.by : "Selling out"} · {day(r.at)}</span></div>
      {DAYS.map((d, i) => <div className="ag-n" key={d}><b className={tone(r.after[i])}>{r.after[i] == null ? "–" : pct(r.after[i]!)}</b><span>{d} {d === 1 ? "day" : "days"} on</span></div>)}</div>)}</div>
  </>;
}
