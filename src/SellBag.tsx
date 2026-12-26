import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CurrencyIcon, ItemIcon } from "./icons";
import { friendly } from "./errors";
import { CURS, chaosOf, ratesOf, resellKey, type Bought, type Cur, type Paid, type Rates } from "./resellStore";
import { askFor, itemName, matchBag, resellPrice, wholeBag, type BagItem, type Match } from "./bagMatch";
import { pricesKey, runPriceQueue, type LivePrice } from "./wishPrices";
import { CHECKED, checkedPrice, same } from "./shopPrice";
import { soldBefore } from "./saleHistory";
import { rarityClass, rarityOf } from "./rarity";
import { Amount, Before, OnePrice, Orb, readSales, type Opt, type State } from "./ShopTab";

/** Sell from my bag (23 Dec 2026): looks through the bag, keeps what's on Resell, prices each by its rolls and shows the list;
 *  `shop_app.rs` then puts the ticked ones in the open shop tab at exactly these prices. */

/** A price in the money he paid with (else divines from one up, or chaos), to see at a glance if it's more (26 Dec 2026: "If I
 *  bought something for 3 divine and it wants to sell it for chaos or exalt, that's fine, but I want to know how much then").
 *  Null when it's in that money already. */
export function sameIn(p: Paid, paid: Cur | null, r: Rates): Paid | null {
  const c = chaosOf(p, r), cur: Cur = paid ?? (c != null && r.divine && c >= r.divine ? "divine" : "chaos"), per = chaosOf({ n: 1, cur }, r);
  if (c == null || !per || cur === p.cur) return null;
  const n = c / per;
  return n < 0.01 ? null : { n: n >= 10 ? Math.round(n) : n >= 1 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100, cur };
}

const read = <T,>(key: string, none: T): T => { try { return (JSON.parse(localStorage.getItem(key) || "null") as T) ?? none; } catch { return none; } };

/** Prices already found, by the item's own text: Look again doesn't search for the same things twice. */
const found20 = new Map<string, LivePrice>();
const FOUND_FOR = 20 * 60_000;
const had = (text: string) => { const p = found20.get(same(text)); return p && Date.now() - p.at < FOUND_FOR ? p : null; };

export function SellBag({ o, set, did, setDid, said, setSaid }: { o: Opt; set: (p: Partial<Opt>) => void; did: Record<string, State>;
  setDid: (d: Record<string, State>) => void; said: string; setSaid: (s: string) => void }) {
  const [bag, setBag] = useState<BagItem[] | null>(null);
  const [lps, setLps] = useState<Record<string, LivePrice>>({});
  // The price he set himself, ready before the looked-up one is (26 Dec 2026: "I can't check the check boxes or say what I
  // want to sell them for": both waited for the trade site, ten seconds an item).
  const [own, setOwn] = useState<Record<string, Paid>>({});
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
      for (const x of found.found) { const p = checkedPrice(x.bag.text) ?? resellPrice(x, prices, league) ?? had(x.bag.text); if (p) ready[x.bag.id] = p; }
      setLps((p) => ({ ...ready, ...p }));
      const ask = found.found.filter((x) => !ready[x.bag.id] && !lps[x.bag.id]).map((x) => ({ key: x.bag.id, item: x.bag.text }));
      if (!ask.length) return;
      const texts = new Map(found.found.map((x) => [x.bag.id, same(x.bag.text)]));
      setBusy("Looking up prices…");
      await runPriceQueue(ask, league, true, () => me === run.current, (k, lp) => { if (!lp.err) found20.set(texts.get(k)!, lp); if (me === run.current) setLps((p) => (p[k]?.rolls ? p : { ...p, [k]: lp })); },
        (done, n) => { if (me === run.current) setBusy(`Looking up prices: ${done + 1} of ${n}…${n - done > 5 ? ` About ${Math.ceil(((n - done) * 10) / 60)} min, so the trade site isn't rushed.` : ""}`); }).catch((x) => { if (me === run.current) setSaid(friendly(x)); });
      if (me === run.current) setBusy("");
    })();
  }, [m]);

  // A Ctrl+D while the list is up: that's the price now, without looking again (26 Dec 2026: he checked a jewel at 3 chaos and
  // the list went on saying 5 exalted). The price window is another window, so this hears it.
  useEffect(() => {
    if (!m || one) return;
    const h = (e: StorageEvent) => {
      if (e.key !== CHECKED) return;
      const now = m.found.flatMap((x) => { const p = checkedPrice(x.bag.text); return p ? [[x.bag.id, p] as const] : []; });
      if (now.length) setLps((p) => ({ ...p, ...Object.fromEntries(now) }));
    };
    window.addEventListener("storage", h);
    return () => window.removeEventListener("storage", h);
  }, [m, one]);

  const rows = (m?.found ?? []).map((x) => {
    const lp = lps[x.bag.id], base = one ? (fix.n > 0 ? fix : null) : askFor(lp), typed = own[x.bag.id];
    const p: Paid | null = typed ? (typed.n > 0 ? typed : null) : base;
    const r: Rates = lp?.divine ? { divine: lp.divine, exalted: lp.exalted } : known;
    const c = p && chaosOf(p, r), paid = x.b && x.b.paid.n > 0 ? chaosOf(x.b.paid, r) : null, dear = o.dear && chaosOf(o.dear, r);
    const over = !one && !o.dearOk && dear != null && c != null && c >= dear, loss = paid != null && c != null && c < paid - 1e-9;
    const d = did[x.bag.id], worth = p && sameIn(p, x.b && x.b.paid.n > 0 ? x.b.paid.cur : null, r);
    // Ticked before there's a price: it goes in as soon as there is one. A price he typed is a yes, whatever he paid.
    const want = flip[x.bag.id] ?? (typed ? !!p : !!p && !(over || loss || x.money));
    return { ...x, base, p, worth, typed, over, loss, d, want, on: want && !!p && d?.state !== "done", asked: one || !!lp, cur: p?.cur ?? typed?.cur ?? base?.cur ?? x.b?.paid.cur ?? "chaos" as Cur };
  });
  const on = rows.filter((r) => r.on), waiting = rows.filter((r) => r.want && !r.p && r.d?.state !== "done").length;
  // The next orb, for the same worth when it's still the looked-up price; a number he typed stays as it is.
  const nextOrb = (x: (typeof rows)[number]) => {
    const cur = CURS[(CURS.indexOf(x.cur) + 1) % CURS.length], r: Rates = lps[x.bag.id]?.divine ? { divine: lps[x.bag.id].divine, exalted: lps[x.bag.id].exalted } : known;
    const c = !x.typed && x.base ? chaosOf(x.base, r) : null, per = chaosOf({ n: 1, cur }, r);
    setOwn({ ...own, [x.bag.id]: { n: x.typed ? x.typed.n : c != null && per ? Math.max(1, Math.round(c / per)) : x.base?.n ?? 0, cur } });
  };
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
            || (r.typed && r.p ? r.loss ? "Your price, less than you paid" : "Your price" : !r.asked ? "Looking up its price… or type one" : !r.base ? one ? "Type a price above" : "No price found: type one" : r.loss && !r.on ? "Less than you paid: tick to sell anyway" : r.loss ? "Less than you paid" : r.money && !r.on ? "Currency: tick to sell it" : r.over && !r.on ? "Over your limit: tick to sell it" : "");
          return (
            <label key={r.bag.id} className={`st-row sell ${r.d?.state ?? ""}`}>
              <input type="checkbox" checked={r.want && r.d?.state !== "done"} disabled={r.d?.state === "done"} onChange={(e) => setFlip({ ...flip, [r.bag.id]: e.target.checked })} />
              <span><ItemIcon name={n.name || n.base} base={n.base} size={30} /></span>
              <span className="st-nm"><span className={rarityClass(rarityOf(r.bag.text))}>{n.name || n.base}</span><small>{why}</small><Before g={soldBefore(before, r.name)} /></span>
              <span className="st-paid" title="What you paid">{r.b && r.b.paid.n > 0 && <>paid <Orb p={r.b.paid} /></>}</span>
              <span className="st-ask"><input className="text" inputMode="numeric" aria-label={`Price for ${n.name || n.base}`} placeholder={r.asked ? "price" : "…"} value={r.typed ? r.typed.n || "" : r.base?.n ?? ""} disabled={r.d?.state === "done"}
                onChange={(e) => setOwn({ ...own, [r.bag.id]: { n: Math.max(0, parseInt(e.target.value, 10) || 0), cur: r.cur } })} />
                <button type="button" disabled={r.d?.state === "done"} title={`${r.cur[0].toUpperCase() + r.cur.slice(1)} Orb: click for another orb`} aria-label={`Orb for ${n.name || n.base}: ${r.cur}`} onClick={(e) => { e.preventDefault(); nextOrb(r); }}><CurrencyIcon id={r.cur} size={18} /></button>
                {r.worth && <small title="The same price in other money">= <Orb p={r.worth} /></small>}</span>
            </label>
          );
        })}
      </div>}
      {m && m.unclear.length > 0 && <p className="st-note">You have more of these than Resell knows about, so they're left alone: {m.unclear.join(", ")}. Press Ctrl+D on the one you're selling, then look again.</p>}
      {m && m.other > 0 && <p className="st-note">{one ? `${m.other} ${m.other === 1 ? "stack" : "stacks"} left out: price stacks by hand.` : all ? `${m.other} left out: currency and stacks aren't priced here.` : `${m.other} other ${m.other === 1 ? "thing" : "things"} in your bag ${m.other === 1 ? "isn't" : "aren't"} on Resell and won't be touched.`}</p>}
      {waiting > 0 && <p className="st-note">{waiting} you ticked {waiting === 1 ? "has" : "have"} no price yet: wait for it, or type one.</p>}
      {said && <p className="st-said" role="status">{said}</p>}
      {rows.length > 0 && <div className="st-go">
        <button disabled={!on.length} onClick={() => go(true)} title="Puts the first ticked item in the shop with its price, and leaves the last click to you">Try the first one</button>
        <button className="primary" disabled={!on.length} onClick={() => go(false)}>List {on.length} {on.length === 1 ? "item" : "items"}</button>
      </div>}
      <p className="st-note">Open a shop tab with room in it, and your inventory. Escape or a big mouse move stops it; a nudge doesn't.</p>
    </>
  );
}
