import { useEffect, useMemo, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { usePersist } from "./usePersist";
import SalesLog from "./SalesLog";
import { CurrencyIcon, ItemIcon } from "./icons";
import { tradeUrl, type Buy, type Kind } from "./wishlistGuides";
import { PRICE_AGE, fmt, money, priceKeyOf, pricesKey, runPriceQueue, type LivePrice } from "./wishPrices";
import { CURS, bestCur, chaosOf, priceNote, ratesOf, resellKey, tidy, putBack, type Bought, type Cur, type Paid, type Rates } from "./resellStore";
import { ItemFind, type FoundItem } from "./ItemFind";
import { recordBought } from "./tradeBought";
import { checkSales, salesChecked } from "./sales";
import "./resell.css";

/** Resell (17 Dec 2026, he picked mock-up A, `mockups/resell-a.png`): gear you bought to use for a while (twink levelling
 *  gear), what you paid, what it sells for on the trade site now, and one click to copy a price note, open the trade site
 *  or mark it sold. Things land here when you tick them on the Wishlist and say what you paid, or by "Add something". */

const NAME: Record<Cur, string> = { chaos: "Chaos", exalted: "Exalted", divine: "Divine" };
const KIND_CLASS: Record<Kind, string> = { unique: "k-unique", rare: "k-rare", magic: "k-magic", normal: "k-normal", gem: "k-gem", currency: "k-currency" };

/** Chaos / Exalted / Divine buttons, each with its orb's picture (PoE 1: Chaos and Divine). */
export function OrbPick({ cur, onPick, poe2 }: { cur: Cur; onPick: (c: Cur) => void; poe2: boolean }) {
  const list: Cur[] = poe2 ? ["chaos", "exalted", "divine"] : ["chaos", "divine"];
  return (
    <span className="orb-pick" role="radiogroup" aria-label="Which currency">
      {list.map((c) => <button key={c} type="button" role="radio" aria-checked={cur === c} className={cur === c ? "on" : ""} onClick={() => onPick(c)}>
        <CurrencyIcon id={c} size={18} />{NAME[c]}</button>)}
    </span>
  );
}

/** An amount you typed, as written: "28 [Chaos Orb]". */
export function PaidText({ p }: { p: Paid }) {
  return <>{fmt(tidy(p.n))}<CurrencyIcon id={p.cur} /></>;
}
/** An amount in chaos, in the money it reads best in: "2.1 [Divine]", "30 [Chaos]", "60 [Exalted]". */
function Amount({ c, r, poe2, signed }: { c: number; r: Rates; poe2: boolean; signed?: boolean }) {
  const p = bestCur(Math.abs(c), r, poe2);
  return <>{signed ? (c > 0 ? "+" : c < 0 ? "−" : "") : c < 0 ? "−" : ""}{fmt(tidy(p.n))}<CurrencyIcon id={p.cur} /></>;
}

/** A number box with the orb buttons and a Save button: what you paid, or what you sold it for. */
function MoneyBox({ label, start, poe2, save, saveText, children, auto = true }: { auto?: boolean; label: string; start: Paid | null; poe2: boolean; save: (p: Paid) => void;
  saveText: string; children?: ReactNode }) {
  const [n, setN] = useState(start ? String(tidy(start.n)) : "");
  const [cur, setCur] = useState<Cur>(start?.cur ?? (poe2 ? "exalted" : "chaos"));
  const v = parseFloat(n.replace(",", "."));
  const ok = n.trim() !== "" && Number.isFinite(v) && v >= 0;
  return (
    <div className="rs-box">
      <b>{label}</b>
      <input className="text rs-n" inputMode="decimal" value={n} autoFocus={auto} aria-label={label} onChange={(e) => setN(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && ok) save({ n: v, cur }); }} />
      <OrbPick cur={cur} onPick={setCur} poe2={poe2} />
      <button className="primary" disabled={!ok} onClick={() => save({ n: v, cur })}>{saveText}</button>
      {children}
    </div>
  );
}

/** "today 18:05", "yesterday 18:05", "15 Dec 18:05". */
function when(ms: number): string {
  const d = new Date(ms), now = new Date();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((day(now) - day(d)) / 86400_000);
  return ago === 0 ? `today ${time}` : ago === 1 ? `yesterday ${time}` : `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${time}`;
}

export default function Resell({ game = "Poe1" }: { game?: "Poe1" | "Poe2" }) {
  const p2 = game === "Poe2";
  const [bought, setBought] = usePersist<Bought[]>(resellKey(p2), []);
  const [prices, setPrices] = usePersist<Record<string, LivePrice>>(pricesKey(p2), {});
  // The league to price and sell in: the one Stash worth and the wishlist use (null while asking, "" if unknown).
  const [wl, setWl] = useState<string | null>(null);
  useEffect(() => { invoke<{ league?: string }>("wealth_get").then((v) => setWl(v?.league ?? "")).catch(() => setWl("")); }, []);
  const league = wl || bought.find((b) => b.league)?.league || "Standard";
  const [page, setPage] = usePersist<"sell" | "log">("resell.page", "sell");
  const [show, setShow] = useState("all");
  const [open, setOpen] = useState<{ id: string; what: "sold" | "paid" } | null>(null);
  const [copied, setCopied] = useState<{ id: string; ok: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const [checking, setChecking] = useState<{ done: number; all: number } | null>(null);
  const [recheck, setRecheck] = useState(0);

  const keyOf = (b: Bought) => (b.item ? `${league}|mine:${b.id}:${b.itemAt}` : priceKeyOf(b.buy, league, p2));
  const liveOf = (b: Bought): LivePrice | undefined => { const k = keyOf(b); return k ? prices[k] : undefined; };
  const rates = ratesOf(prices);

  // What each one sells for now: its wishlist search on the trade site, one at a time, while this page is open
  // (the same saved prices as the wishlist, so a search either page checked lately isn't asked again).
  const toSell = bought.filter((b) => !b.sold);
  const jobsKey = toSell.map((b) => keyOf(b) ?? "").join("\n");
  useEffect(() => {
    if (wl === null) return;
    let live = true;
    const seen = new Set<string>();
    const jobs: { key: string; b?: Buy; item?: string }[] = [];
    for (const b of toSell) {
      const k = keyOf(b);
      if (!k || !(b.buy || b.item) || seen.has(k)) continue;
      seen.add(k);
      const have = prices[k];
      if (!have || Date.now() - have.at > PRICE_AGE) jobs.push({ key: k, b: b.buy, item: b.item });
    }
    if (!jobs.length) { setChecking(null); return; }
    (async () => {
      await runPriceQueue(jobs, league, p2, () => live, (k, lp) => setPrices((p) => ({ ...p, [k]: lp })), (done, all) => setChecking({ done, all }));
      if (live) setChecking(null);
    })();
    return () => { live = false; };
  }, [wl, jobsKey, recheck]); // eslint-disable-line react-hooks/exhaustive-deps

  // What sold since: asked when this page opens (not twice in 5 minutes) and by the button (23 Dec).
  const [selling, setSelling] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const lookSold = async (quiet: boolean) => {
    if (!quiet) { setAsking(true); setSelling(null); }
    try {
      const got = await checkSales(p2, quiet), f = got?.found;
      if (f?.length) setSelling(`Sold: ${f.map((b) => `${b.name} for ${tidy(b.sold!.n)} ${NAME[b.sold!.cur]}`).join(", ")}`);
      else if (!quiet) setSelling(got?.fresh ? `${got.fresh} new ${got.fresh === 1 ? "sale" : "sales"} added to the sales log` : "Checked: nothing has sold since the last look");
    } catch (e) { if (!quiet) setSelling(String(e)); }
    if (!quiet) setAsking(false);
  };
  useEffect(() => { if (Date.now() - salesChecked(p2) > 5 * 60_000) lookSold(true); }, [p2]); // eslint-disable-line react-hooks/exhaustive-deps

  // The lists things came from, for the pills.
  const lists = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>();
    for (const b of bought) if (!b.sold) {
      const id = b.list ?? "mine";
      const e = m.get(id) ?? { name: b.list ? b.listName ?? "Wishlist" : "Added by you", n: 0 };
      e.n++; m.set(id, e);
    }
    return [...m.entries()];
  }, [bought]);
  const inView = (b: Bought) => show === "all" || (b.list ?? "mine") === show;
  const unsold = bought.filter((b) => !b.sold && inView(b));
  const sold = bought.filter((b) => b.sold && inView(b));

  // The tiles: everything in view counted in chaos (a price not known yet is left out, and said so).
  let paidAll = 0, nowAll = 0, gotAll = 0, upDown = 0, unpriced = 0, last = 0;
  for (const b of [...unsold, ...sold]) {
    const paid = chaosOf(b.paid, rates);
    if (paid != null) paidAll += paid;
    if (b.sold) {
      const got = chaosOf(b.sold, rates);
      if (got != null) gotAll += got;
      if (got != null && paid != null) upDown += got - paid;
      continue;
    }
    const lp = liveOf(b);
    if (lp?.at) last = Math.max(last, lp.at);
    if (lp?.typical != null) { nowAll += lp.typical; if (paid != null) upDown += lp.typical - paid; } else unpriced++;
  }

  const edit = (id: string, f: (b: Bought) => Bought | null) =>
    setBought((bs) => bs.flatMap((b) => { if (b.id !== id) return [b]; const n = f(b); return n ? [n] : []; }));
  // The × on a row (22 Dec 2026, "i have no way to delete one": it was only inside the Sold box), with an undo.
  const [removed, setRemoved] = useState<{ b: Bought; at: number } | null>(null);
  const remove = (b: Bought) => { setRemoved({ b, at: bought.findIndex((x) => x.id === b.id) }); edit(b.id, () => null); if (open?.id === b.id) setOpen(null); };
  const undo = () => { if (removed) setBought((bs) => [...bs.slice(0, removed.at), removed.b, ...bs.slice(removed.at)]); setRemoved(null); };
  const copy = async (b: Bought) => {
    const lp = liveOf(b);
    const l = lp?.rolls?.list;
    const note = l && CURS.includes(l.cur as Cur) ? `~price ${l.n} ${l.cur}` : priceNote(lp?.typical != null ? bestCur(lp.typical, lp, p2) : b.paid);
    let ok = true;
    try { await navigator.clipboard.writeText(note); } catch { ok = false; }
    setCopied({ id: b.id, ok });
    window.setTimeout(() => setCopied((c) => (c?.id === b.id ? null : c)), 2500);
  };
  const tradeOf = (b: Bought): Buy => b.buy ?? { label: b.name, q: { term: b.name } };

  // Always a 36px cell, so a row whose picture can't be found keeps its columns.
  const pic = (b: Bought) => <span className="rs-pic">{b.art ? <img className="item-icon" src={b.art} alt="" width={36} height={36} loading="lazy" />
    : <ItemIcon name={b.icon || b.name} base={b.icon || b.name} size={36} />}</span>;
  /** Which list it came from, only when there's more than one. */
  const from = (b: Bought) => (lists.length > 1 && b.listName ? ` · ${b.listName}` : "");
  const nowCell = (b: Bought) => {
    const lp = liveOf(b);
    if (!b.buy && !b.item) return <span className="muted small" title="Added by hand: no search to price it with. Press Ctrl+D on it in game and it's priced by its rolls.">-</span>;
    if (!lp) return <span className="muted small" title="Asking the trade site…">…</span>;
    if (lp.err) return <span className="muted small" title={`Couldn't check the trade site: ${lp.err}`}>?</span>;
    if (!lp.total || lp.typical == null) return <span className="muted small rs-none" title="Nobody is selling it right now">none listed</span>;
    if (lp.rolls) {
      const { list, wait, loose, sellers, by } = lp.rolls;
      const own = CURS.includes(list.cur as Cur);
      return <span title={[`List it for this to sell it now: the cheapest of ${sellers} ${sellers === 1 ? "seller" : "sellers"} with ${loose ? "rolls near yours (almost nobody has one as good)" : "rolls as good as yours or better"}.`,
        by.length ? `Your rolls: ${by.join(", ")}.` : "", wait ? `If you can wait: about ${money(wait, lp, p2).main}.` : ""].filter(Boolean).join("\n")}>
        {own ? <PaidText p={{ n: list.n, cur: list.cur as Cur }} /> : <Amount c={lp.typical} r={lp} poe2={p2} />}
        <span className="rs-by mine">{!by.length ? "any rolls" : loose ? "near your rolls" : "your rolls"}</span></span>;
    }
    const m = money(lp.typical, lp, p2);
    const low = lp.low != null && lp.low < lp.typical * 0.9 ? ` The cheapest asks ${money(lp.low, lp, p2).main}.` : "";
    const at = new Date(lp.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return <span title={`Trade site, instant buyout, ${at}: most sellers ask about ${m.main}${m.sub ? ` (${m.sub})` : ""}. ${lp.total} listed.${low}${b.kind === "currency" || b.kind === "gem" ? "" : b.item ? " Nobody sells one with rolls like yours." : " Press Ctrl+D on yours in game and this goes by its rolls."}`}>
      <Amount c={lp.typical} r={lp} poe2={p2} />{b.kind !== "currency" && b.kind !== "gem" && <span className="rs-by">any rolls</span>}</span>;
  };
  const diffCell = (b: Bought) => {
    const paid = chaosOf(b.paid, rates);
    const to = b.sold ? chaosOf(b.sold, rates) : liveOf(b)?.typical ?? null;
    if (paid == null || to == null) return <span className="muted">-</span>;
    const d = to - paid;
    if (Math.abs(d) < Math.max(0.02 * paid, 1e-6)) return <span className="muted">even</span>;
    return <span className={d > 0 ? "rs-up" : "rs-down"}><Amount c={d} r={rates} poe2={p2} signed /></span>;
  };

  return (
    <div className="rs">
      <div className="rs-bar" role="tablist">
        <button role="tab" aria-selected={page === "sell"} className={`wish-pill ${page === "sell" ? "on" : ""}`} onClick={() => setPage("sell")}>Bought to resell</button>
        <button role="tab" aria-selected={page === "log"} className={`wish-pill ${page === "log" ? "on" : ""}`} onClick={() => setPage("log")}>Sales log</button>
        {(page === "log" || !unsold.length) && <span className="rs-bar-end"><button className="rs-look" disabled={asking} title="Lodestone looks by itself every 25 minutes. This asks now." onClick={() => lookSold(false)}>{asking ? "Checking…" : "Check what sold"}</button></span>}
      </div>
      {page === "log" ? <>{selling && <div className={`rs-found ${selling.startsWith("Sold:") ? "yes" : ""}`} role="status">{selling}</div>}<SalesLog poe2={p2} rates={rates} when={when} /></> : <>
      {bought.length > 0 && <div className="rs-tiles">
        <div className="rs-tile"><span className="muted small">You paid</span><b><Amount c={paidAll} r={rates} poe2={p2} /></b>
          <span className="muted small">{unsold.length + sold.length} {unsold.length + sold.length === 1 ? "item" : "items"}, {unsold.length} still to sell</span></div>
        <div className="rs-tile"><span className="muted small">They sell for now</span><b>{unsold.length && unpriced === unsold.length ? "…" : <Amount c={nowAll} r={rates} poe2={p2} />}</b>
          <span className="muted small">{checking ? `checking ${checking.done + 1} of ${checking.all}…` : unpriced ? `${unpriced} not priced yet` : last ? `trade site, checked ${new Date(last).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "trade site"}</span></div>
        <div className="rs-tile"><span className="muted small">Sold so far</span><b><Amount c={gotAll} r={rates} poe2={p2} /></b>
          <span className="muted small">{sold.length} {sold.length === 1 ? "item" : "items"}</span></div>
        <div className="rs-tile"><span className="muted small">Up or down</span><b className={upDown > 0.01 ? "rs-up" : upDown < -0.01 ? "rs-down" : ""}><Amount c={upDown} r={rates} poe2={p2} signed /></b>
          <span className="muted small">if you sold the rest at today's prices</span></div>
      </div>}

      <div className="rs-bar">
        {lists.length > 1 && <button className={`wish-pill ${show === "all" ? "on" : ""}`} onClick={() => setShow("all")}>All · {bought.filter((b) => !b.sold).length}</button>}
        {lists.map(([id, l]) => <button key={id} className={`wish-pill ${show === id || lists.length === 1 ? "on" : ""}`} onClick={() => setShow(id)}>{l.name} · {l.n}</button>)}
        {bought.length > 0 && <span className="rs-bar-end">
          {unsold.length > 0 && <button className="rs-look" disabled={asking} title="Lodestone looks by itself every 25 minutes and when you open this page. This asks now." onClick={() => lookSold(false)}>{asking ? "Checking…" : "Check what sold"}</button>}
          {checking ? <span className="muted small">Checking prices: {checking.done} of {checking.all}… (slowly, so Ctrl+D keeps working)</span>
            : <button title="Asks the trade site again what everything here sells for now" onClick={() => {
              const mine = new Set(toSell.map(keyOf).filter(Boolean) as string[]);
              setPrices((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !mine.has(k))));
              setRecheck((n) => n + 1);
            }}>Check prices again</button>}
        </span>}
      </div>

      {selling && <div className={`rs-found ${selling.startsWith("Sold:") ? "yes" : ""}`} role="status">{selling}</div>}
      {removed && <div className="rs-undo" role="status">Removed {removed.b.name}. <button className="link small" onClick={undo}>Undo</button></div>}

      {bought.length === 0 ? (
        <div className="card rs-empty">
          <h3>Nothing bought yet</h3>
          <p className="muted">On the wishlist (beside the trade site), tick something when you buy it and say what you paid: it lands here, with what it sells for now. After levelling, sell it back from this page.</p>
          <div className="row"><button className="primary" onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "wishlist" }))}>Open the wishlist</button>
            <button onClick={() => setAdding(true)}>+ Add something you bought</button></div>
        </div>
      ) : (
        <div className="card rs-list">
          <div className="rs-row rs-head"><span /><span>Item</span><span className="r">You paid</span><span className="r">Sells for now</span><span className="r">Up / down</span><span /></div>
          {unsold.length === 0 && <div className="rs-row"><span /><span className="muted">Everything here is sold.</span></div>}
          {unsold.map((b) => (
            <div key={b.id} className={open?.id === b.id ? "rs-open" : ""}>
              <div className="rs-row">
                {pic(b)}
                <div className="rs-name"><div className={`wish-nm ${KIND_CLASS[b.kind]}`}>{b.name}</div>
                  <div className="muted small rs-sub" title={b.listName ? `From ${b.listName}` : undefined}>bought {when(b.at)}{from(b)}</div></div>
                <button className="r rs-paid" title="What you paid (click to change it)" onClick={() => setOpen(open?.id === b.id && open.what === "paid" ? null : { id: b.id, what: "paid" })}><PaidText p={b.paid} /></button>
                <span className="r">{nowCell(b)}</span>
                <span className="r">{diffCell(b)}</span>
                <span className="rs-acts">
                  <button className="small" title="Copies a note like ~price 30 chaos (what most sellers ask now) for your shop tab" onClick={() => copy(b)}>{copied?.id === b.id ? (copied.ok ? "Copied ✓" : "Couldn't copy") : "Copy price note"}</button>
                  <button className="small" title="Opens the trade site: the same search the wishlist used, cheapest first, so you see who you're up against"
                    onClick={() => tradeUrl(league, tradeOf(b), p2).then((url) => invoke("open_url", { url, title: b.name, icon: b.art ?? null })).catch(() => {})}>Trade ↗</button>
                  <button className={`small rs-sold-btn ${open?.id === b.id && open.what === "sold" ? "on" : ""}`} onClick={() => setOpen(open?.id === b.id && open.what === "sold" ? null : { id: b.id, what: "sold" })}>Sold</button>
                  <button className="small rs-x" title="Remove from this list (a double, a mistake, or you kept it)" aria-label={`Remove ${b.name}`} onClick={() => remove(b)}>×</button>
                </span>
              </div>
              {open?.id === b.id && open.what === "sold" && (
                <MoneyBox key="sold" label="Sold it for" poe2={p2} saveText="Save"
                  start={liveOf(b)?.typical != null ? bestCur(liveOf(b)!.typical!, liveOf(b)!, p2) : b.paid}
                  save={(p) => { edit(b.id, (x) => ({ ...x, sold: { ...p, at: Date.now() } })); setOpen(null); }}>
                  <span className="muted small">Moves it to Sold, with what you made or lost.</span>
                  <button className="link small rs-remove" title="Take it off this page without selling it (you kept it, or it was a mistake)" onClick={() => remove(b)}>Remove from the list</button>
                </MoneyBox>
              )}
              {open?.id === b.id && open.what === "paid" && (
                <MoneyBox key="paid" label="You paid" poe2={p2} saveText="Save" start={b.paid}
                  save={(p) => { edit(b.id, (x) => ({ ...x, paid: p })); setOpen(null); }} />
              )}
            </div>
          ))}
          {sold.length > 0 && <>
            <div className="rs-sold-head muted small">Sold ({sold.length})</div>
            {sold.map((b) => (
              <div key={b.id} className="rs-row rs-sold">
                {pic(b)}
                <div className="rs-name"><div className={`wish-nm ${KIND_CLASS[b.kind]}`}>{b.name} <span className="muted small">· sold</span></div>
                  <div className="muted small rs-sub">sold {when(b.sold!.at)}{from(b)}</div></div>
                <span className="r"><PaidText p={b.paid} /></span>
                <span className="r">got <PaidText p={b.sold!} /></span>
                <span className="r">{diffCell(b)}</span>
                <span className="rs-acts"><button className="small" title="Not sold after all: back to the list above" onClick={() => edit(b.id, putBack)}>Put back</button></span>
              </div>
            ))}
          </>}
        </div>
      )}

      {adding ? <AddBought poe2={p2} onDone={() => setAdding(false)} />
        : bought.length > 0 && <button className="rs-add-btn" onClick={() => setAdding(true)}>+ Add something you bought</button>}
      {bought.length > 0 && <p className="muted small rs-foot">"Copy price note" copies a note like <b>~price 30 chaos</b> (what most sellers ask now) to paste on the item in your shop tab.
        "Trade ↗" opens the same search the wishlist used, cheapest first. <b>Any rolls</b>: press Ctrl+D on yours in game and it's priced by its own rolls.</p>}
      </>}
    </div>
  );
}

/** Something bought outside the wishlist (or that Lodestone didn't ask about): pick it as you type and say what you paid.
 *  If it's on your wishlist it's ticked there too, like "Bought it?" does. */
function AddBought({ poe2, onDone }: { poe2: boolean; onDone: () => void }) {
  const [item, setItem] = useState<FoundItem | null>(null);
  return (
    <div className="card rs-addcard">
      <h3>Add something you bought</h3>
      <ItemFind onPick={setItem} />
      <MoneyBox label="You paid" start={null} poe2={poe2} saveText="Add" auto={false}
        save={(p) => { if (!item) return; recordBought({ poe2, name: item.name, base: item.base, art: "", paid: p, price: "", kind: item.kind, buy: item.buy, wish: null }); onDone(); }}>
        <button onClick={onDone}>Cancel</button>
      </MoneyBox>
    </div>
  );
}
