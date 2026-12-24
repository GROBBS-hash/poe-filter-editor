import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CurrencyIcon, ItemIcon } from "./icons";
import { friendly } from "./errors";
import { chaosOf, ratesOf, resellKey, type Bought, type Paid, type Rates } from "./resellStore";
import { askFor, itemName, matchBag, resellPrice, wholeBag, type BagItem, type Match } from "./bagMatch";
import { pricesKey, runPriceQueue, type LivePrice } from "./wishPrices";
import { checkedPrice, same } from "./shopPrice";
import { soldBefore } from "./saleHistory";
import { rarityClass, rarityOf } from "./rarity";
import { Amount, Before, OnePrice, Orb, readSales, type Opt, type State } from "./ShopTab";

/** Sell from my bag (23 Dec 2026): looks through the bag, keeps what's on Resell, prices each by its rolls and shows the list;
 *  `shop_app.rs` then puts the ticked ones in the open shop tab at exactly these prices. */

const read = <T,>(key: string, none: T): T => { try { return (JSON.parse(localStorage.getItem(key) || "null") as T) ?? none; } catch { return none; } };

/** Prices already found, by the item's own text: Look again doesn't search for the same things twice. */
const found20 = new Map<string, LivePrice>();
const FOUND_FOR = 20 * 60_000;
const had = (text: string) => { const p = found20.get(same(text)); return p && Date.now() - p.at < FOUND_FOR ? p : null; };

export function SellBag({ o, set, did, setDid, said, setSaid }: { o: Opt; set: (p: Partial<Opt>) => void; did: Record<string, State>;
  setDid: (d: Record<string, State>) => void; said: string; setSaid: (s: string) => void }) {
  const [bag, setBag] = useState<BagItem[] | null>(null);
  const [lps, setLps] = useState<Record<string, LivePrice>>({});
  const [own, setOwn] = useState<Record<string, number>>({});
  const [flip, setFlip] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState("");
  const run = useRef(0);

  useEffect(() => {
    const un = listen<BagItem[]>("shop-bag", (e) => { setBag(e.payload); setOwn({}); setFlip({}); setDid({}); setLps({}); });
    return () => { run.current++; un.then((f) => f()).catch(() => {}); };
  }, []);

  const one = !!o.sellFix, all = !one && !!o.sellAll, fix: Paid = o.fix ?? { n: 1, cur: "chaos" };
  const m = useMemo((): { found: (Match & { money?: boolean })[]; unclear: string[]; other: number } | null => {
    if (!bag) return null;
    const bought = read<Bought[]>(resellKey(true), []);
    if (all) { // Currency has its own exchange: never priced by a search.
      const w = wholeBag(bag, bought), found = w.found.filter((x) => !x.money);
      return { found, unclear: [], other: w.other + w.found.length - found.length };
    }
    return one ? { ...wholeBag(bag, bought), unclear: [] } : matchBag(bag, bought);
  }, [bag, one, all]);
  const known = useMemo(() => ratesOf(read<Record<string, LivePrice>>(pricesKey(true), {})), [bag]);

  const before = useMemo(() => readSales(known), [known]);

  // Priced by its rolls: Resell's own price, else the trade site is asked. One price for all needs neither.
  useEffect(() => {
    const me = ++run.current;
    setBusy("");
    if (!m || one) return;
    (async () => {
      const found = m;
      const league = await invoke<string>("shop_league").catch(() => "");
      if (me !== run.current) return;
      const prices = read<Record<string, LivePrice>>(pricesKey(true), {});
      const ready: Record<string, LivePrice> = {};
      for (const x of found.found) { const p = (all ? checkedPrice(x.bag.text) : null) ?? resellPrice(x, prices, league) ?? had(x.bag.text); if (p) ready[x.bag.id] = p; }
      setLps((p) => ({ ...ready, ...p }));
      const ask = found.found.filter((x) => !ready[x.bag.id] && !lps[x.bag.id]).map((x) => ({ key: x.bag.id, item: x.bag.text }));
      if (!ask.length) return;
      const texts = new Map(found.found.map((x) => [x.bag.id, same(x.bag.text)]));
      setBusy("Looking up prices…");
      await runPriceQueue(ask, league, true, () => me === run.current, (k, lp) => { if (!lp.err) found20.set(texts.get(k)!, lp); if (me === run.current) setLps((p) => ({ ...p, [k]: lp })); },
        (done, n) => { if (me === run.current) setBusy(`Looking up prices: ${done + 1} of ${n}…${n - done > 5 ? ` About ${Math.ceil(((n - done) * 10) / 60)} min, so the trade site isn't rushed.` : ""}`); }).catch((x) => { if (me === run.current) setSaid(friendly(x)); });
      if (me === run.current) setBusy("");
    })();
  }, [m]);

  const rows = (m?.found ?? []).map((x) => {
    const lp = lps[x.bag.id], base = one ? (fix.n > 0 ? fix : null) : askFor(lp), typed = own[x.bag.id];
    const p: Paid | null = base && (typed === undefined ? base : typed > 0 ? { n: typed, cur: base.cur } : null);
    const r: Rates = lp?.divine ? { divine: lp.divine, exalted: lp.exalted } : known;
    const c = p && chaosOf(p, r), paid = x.b && x.b.paid.n > 0 ? chaosOf(x.b.paid, r) : null, dear = o.dear && chaosOf(o.dear, r);
    const over = !one && !o.dearOk && dear != null && c != null && c >= dear, loss = paid != null && c != null && c < paid - 1e-9;
    const d = did[x.bag.id];
    return { ...x, base, p, over, loss, d, on: !!p && d?.state !== "done" && (flip[x.bag.id] ?? !(over || loss || x.money)), asked: one || !!lp };
  });
  const on = rows.filter((r) => r.on);
  const go = (first: boolean) => {
    setSaid("");
    const order = o.quick ? [...on].sort((a, b) => a.p!.cur.localeCompare(b.p!.cur) || a.p!.n - b.p!.n) : on;
    const jobs = (first ? on.slice(0, 1) : order).map((r) => ({ id: r.bag.id, name: r.name, x: r.bag.x, y: r.bag.y, text: r.bag.text, n: r.p!.n, cur: r.p!.cur,
      also: o.sellFix ? r.bag.cells?.filter((c) => c !== r.bag.y * 12 + r.bag.x) ?? [] : [] }));
    invoke("shop_sell", { jobs, one: first, quick: !!o.quick }).catch((e) => setSaid(friendly(e)));
  };

  return (
    <>
      <OnePrice o={o} set={set} on={one} pick={(sellFix) => { set({ sellFix, sellAll: false }); setOwn({}); setFlip({}); }} other="Resell prices"
        all={{ on: all, pick: () => { set({ sellFix: false, sellAll: true }); setOwn({}); setFlip({}); } }} />
      <div className="st-look">
        <span>{one ? "Lists everything you leave ticked at one price." : all ? "Lists everything in your bag, each at its own price." : "Lists what's on your Resell page, priced by its rolls."}</span>
        <button disabled={!!busy} onClick={() => { setSaid(""); invoke("shop_bag").catch((e) => setSaid(friendly(e))); }}
          title="Hovers everything in your bag to see what it is. Have your inventory open.">{bag ? "Look again" : "Look in my bag"}</button>
      </div>
      <div className="st-opts">
        {!one && <><Amount label="Ask me about items over" tip="These start unticked: tick the ones you want to sell" v={o.dear} set={(dear) => set({ dear })} />
        <label className="st-opt"><span>Don't ask, sell those too</span><input type="checkbox" checked={o.dearOk} onChange={(e) => set({ dearOk: e.target.checked })} /></label></>}
        <label className="st-opt" title="After the first one at a price is checked and listed, the others at that price go in with Ctrl+right-click: faster, but the game shows no price box to check"><span>Same price: quick add (Ctrl+right-click)</span><input type="checkbox" checked={!!o.quick} onChange={(e) => set({ quick: e.target.checked })} /></label>
      </div>
      {busy && <p className="st-note" role="status">{busy}</p>}
      {m && !rows.length && <p className="st-note">{one || all ? "Nothing in your bag can be listed." : "Nothing in your bag is on your Resell page."}</p>}
      {(one || all) && rows.length > 1 && <div className="st-all"><button className="link small" onClick={() => setFlip(Object.fromEntries(rows.map((r) => [r.bag.id, true])))}>Tick all</button>
        <button className="link small" onClick={() => setFlip(Object.fromEntries(rows.map((r) => [r.bag.id, false])))}>Untick all</button></div>}
      {rows.length > 0 && <div className="st-list">
        {rows.map((r) => {
          const n = itemName(r.bag.text), why = r.d?.state === "done" ? "Listed ✓" : r.d?.state === "wait" ? "Waiting for your click" : r.d?.why
            || (!r.asked ? "Looking up its price…" : !r.base ? one ? "Type a price above" : "Nobody sells one like it: price it by hand" : r.loss ? "Less than you paid: tick to sell anyway" : r.money && !r.on ? "Currency: tick to sell it" : r.over && !r.on ? "Over your limit: tick to sell it" : "");
          return (
            <label key={r.bag.id} className={`st-row sell ${r.base ? "" : "off"} ${r.d?.state ?? ""}`}>
              <input type="checkbox" checked={r.on} disabled={!r.p || r.d?.state === "done"} onChange={(e) => setFlip({ ...flip, [r.bag.id]: e.target.checked })} />
              <span><ItemIcon name={n.name || n.base} base={n.base} size={30} /></span>
              <span className="st-nm"><span className={rarityClass(rarityOf(r.bag.text))}>{n.name || n.base}</span><small>{why}</small><Before g={soldBefore(before, r.name)} /></span>
              <span className="st-paid" title="What you paid">{r.b && r.b.paid.n > 0 && <>paid <Orb p={r.b.paid} /></>}</span>
              {r.base ? <span className="st-ask"><input className="text" inputMode="numeric" aria-label={`Price for ${n.name || n.base}`} value={own[r.bag.id] === undefined ? r.base.n : own[r.bag.id] || ""} disabled={r.d?.state === "done"}
                onChange={(e) => setOwn({ ...own, [r.bag.id]: Math.max(0, parseInt(e.target.value, 10) || 0) })} /><CurrencyIcon id={r.base.cur} size={18} /></span> : <span className="st-to" />}
            </label>
          );
        })}
      </div>}
      {m && m.unclear.length > 0 && <p className="st-note">You have more of these than Resell knows about, so they're left alone: {m.unclear.join(", ")}. Press Ctrl+D on the one you're selling, then look again.</p>}
      {m && m.other > 0 && <p className="st-note">{one ? `${m.other} ${m.other === 1 ? "stack" : "stacks"} left out: price stacks by hand.` : all ? `${m.other} left out: currency and stacks aren't priced here.` : `${m.other} other ${m.other === 1 ? "thing" : "things"} in your bag ${m.other === 1 ? "isn't" : "aren't"} on Resell and won't be touched.`}</p>}
      {said && <p className="st-said" role="status">{said}</p>}
      {rows.length > 0 && <div className="st-go">
        <button disabled={!on.length} onClick={() => go(true)} title="Puts the first ticked item in the shop with its price, and leaves the last click to you">Try the first one</button>
        <button className="primary" disabled={!on.length} onClick={() => go(false)}>List {on.length} {on.length === 1 ? "item" : "items"}</button>
      </div>}
      <p className="st-note">Open a shop tab with room in it, and your inventory. Escape or moving the mouse stops it.</p>
    </>
  );
}
