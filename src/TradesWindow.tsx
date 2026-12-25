import { friendly } from "./errors";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { useEffect, useRef, useState } from "react";
import { WinBar } from "./WinFrame";
import { playSound } from "./SoundPicker";
import type { Sound } from "./StyleEditor";
import { keyOf } from "./hotkeys";
import { ItemFind, type FoundItem } from "./ItemFind";

type Whisper = { time: string; from: string; message: string; item: string | null; price: string | null; league: string | null;
  tab: string | null; left: number | null; top: number | null };
type LogEvent = ({ kind: "whisper" } & Whisper) | { kind: "joined"; name: string } | { kind: "left"; name: string };
type PriceCheck = { asking: number; worth: number; verdict: "low" | "fair" | "high" };
type Entry = { id: number; w: Whisper; here: boolean; pressed: string[]; at: number; check?: PriceCheck | null };
type Listing = { amount: number; currency: string; chaos: number | null; account: string; indexed: string; whisper: string; instant?: boolean; ilvl: number | null; travel?: string };
/** Travel to Hideout on one listing: going, gone, or "in demand: click again" with the site's continue token. */
type Trip = { busy?: boolean; ok?: boolean; cont?: string; note?: string };
/** A live hit's item, from Lodestone's trade page (trade helper step 5): its picture and whether it beats your gear. */
type Vs = { whose: string; slot: string; up: number; down: number; rows: { t: string; up: boolean }[] };
type HitItem = { id: string; name: string; base: string; art: string; vs?: Vs | null; wish?: { name: string } | null };
/** Trade helper step 6: a whisper or Travel to Hideout you made, and what the game's log says happened since. */
type Contact = { key: number; poe2: boolean; id: string; name: string; base: string; art: string; price: string; amount: number; currency: string;
  account: string; char: string; how: "whisper" | "travel" | "visit"; at: number; state: string; reply: string; tab: number | null; url: string;
  wish: { name: string } | null; kind: string; paid: Paid | null };
type Paid = { n: number; cur: "chaos" | "exalted" | "divine" };
type Buys = { contacts: Contact[]; ask: { keys: number[]; why: "trade" | "back" | "late"; at: number } | null; wait: number; now: number };
type Hit = { id: number; search: string; listings: Listing[]; url: string; at: number; sent: number[];
  /** From a live search on Lodestone's trade page: one item per listing, the trade tab it came in on, a sound. */
  lodestone?: boolean; items?: HitItem[]; tab?: number | null; sound?: Sound | null };

const BUTTONS: [string, string, string][] = [
  ["invite", "Invite", "Invite them to your party"],
  ["trade", "Trade", "Open a trade window with them"],
  ["thanks", "Thanks", "Whisper your thank-you message (set it in Settings)"],
  ["kick", "Kick", "Remove them from your party (also clears this trade)"],
];

/** "3m" since the whisper arrived. */
function since(at: number, now: number) {
  const m = Math.floor((now - at) / 60000);
  return m < 1 ? "now" : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`;
}

/** The trade helper: incoming trade whispers with one button per chat command. */
export default function TradesWindow() {
  const [list, setList] = useState<Entry[]>([]);
  const [hits, setHits] = useState<Hit[]>([]);
  const [alerts, setAlerts] = useState<{ id: number; text: string }[]>([]);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(Date.now());
  const next = useRef(1);
  const box = useRef<HTMLDivElement | null>(null);
  // Step 6: what you're buying (kept by Lodestone: the log and the trade page tell it what happened).
  const [buys, setBuys] = useState<Buys | null>(null);
  const skew = useRef(0); // Lodestone's clock minus this window's (seconds), for the timers
  useEffect(() => {
    const take = (b: Buys) => { skew.current = b.now - Date.now() / 1000; setBuys(b); };
    invoke<Buys>("trade_buys").then(take).catch(() => {});
    const un = listen<Buys>("trade-buys", (e) => take(e.payload));
    return () => { un.then((f) => f()).catch(() => {}); };
  }, []);
  // A shop you went to from the game's own trade browser only shows once it's asking what you bought there.
  // Bought and priced: it's on Resell, so it's done here (25 Dec 2026: "we don't need it in that list at all anymore").
  const contacts = (buys?.contacts ?? []).filter((c) => c.state !== "bought" && c.state !== "not").filter((c) => c.how !== "visit" || !!c.name || !!buys?.ask?.keys.includes(c.key));
  const asking = buys?.ask ? buys.ask.keys.map((k) => contacts.find((c) => c.key === k)).filter((c): c is Contact => !!c) : [];
  // The timer ticks each second while a whisper waits for an answer.
  const ticking = contacts.some((c) => c.state === "waiting");
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ticking]);

  useEffect(() => {
    const un = listen<LogEvent>("trade-event", (e) => {
      const ev = e.payload;
      if (ev.kind === "whisper") {
        if (!ev.item) return; // only trade requests
        const { kind: _k, ...w } = ev;
        const id = next.current++;
        setList((l) => [{ id, w, here: false, pressed: [], at: Date.now() }, ...l].slice(0, 12));
        // Your asking price next to poe.ninja: underpriced, fair, or a good sale.
        if (w.item && w.price) invoke<PriceCheck | null>("trade_price_check", { item: w.item, price: w.price })
          .then((check) => setList((l) => l.map((x) => x.id === id ? { ...x, check } : x))).catch(() => {});
      } else {
        setList((l) => l.map((x) => (x.w.from === ev.name ? { ...x, here: ev.kind === "joined" } : x)));
      }
    });
    const un2 = listen<Omit<Hit, "id" | "at" | "sent">>("live-hit", (e) => {
      setHits((h) => [{ ...e.payload, id: next.current++, at: Date.now(), sent: [] }, ...h].slice(0, 6));
      const s = e.payload.sound;
      if (s && s.kind === "Builtin") playSound(s.id, s.volume, true);
      else if (s && s.kind === "Custom") playSound(s.file, s.volume);
    });
    const un3 = listen<string>("price-alert", (e) => setAlerts((a) => [{ id: next.current++, text: e.payload }, ...a].slice(0, 6)));
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => { un.then((f) => f()); un2.then((f) => f()); un3.then((f) => f()); clearInterval(t); };
  }, []);

  // Fit the window to the list; hide it when there's nothing left.
  const empty = list.length === 0 && hits.length === 0 && alerts.length === 0 && contacts.length === 0;
  useEffect(() => {
    if (empty) { invoke("hide_trades_window"); return; }
    if (!box.current) return;
    // All of the list, not only what fits: the box itself is no taller than its window, and scrolls.
    const h = Math.ceil(box.current.scrollHeight) + 6;
    getCurrentWindow().setSize(new LogicalSize(340, Math.max(80, Math.min(700, h)))).then(() => invoke("keep_on_screen")).catch(() => {});
  });

  const remove = (id: number) => setList((l) => l.filter((x) => x.id !== id));
  const press = async (x: Entry, action: string) => {
    setErr("");
    try {
      await invoke("trade_action", { action, name: x.w.from });
      if (action === "kick") remove(x.id);
      else setList((l) => l.map((y) => (y.id === x.id ? { ...y, pressed: [...y.pressed, action] } : y)));
    } catch (e) { setErr(friendly(e)); }
  };

  // Travel to Hideout (17 Dec, from Arbiter): the trade site's own button for an instant buyout, one press per click.
  const [trips, setTrips] = useState<Record<string, Trip>>({});
  const travel = async (h: Hit, i: number) => {
    const k = `${h.id}.${i}`, t = trips[k];
    setTrips((x) => ({ ...x, [k]: { ...t, busy: true } }));
    try {
      const r = await invoke<{ ok: boolean; cont: string | null; note: string | null }>("trade_travel", { token: h.listings[i].travel, cont: t?.cont ?? null, url: h.url });
      setTrips((x) => ({ ...x, [k]: { ok: r.ok, cont: r.cont ?? undefined, note: r.note ?? undefined } }));
      // Step 6: when you come back from the shop, "Bought it?".
      if (r.ok) invoke("trade_buy_travel", { listing: h.listings[i], item: h.items?.[i] ?? null, search: h.search, url: h.url, tab: h.tab ?? null }).catch(() => {});
    } catch (e) { setTrips((x) => ({ ...x, [k]: { note: friendly(e) } })); }
  };
  const whisper = async (h: Hit, i: number) => {
    setErr("");
    try { await invoke("send_whisper", { text: h.listings[i].whisper }); setHits((hs) => hs.map((y) => (y.id === h.id ? { ...y, sent: [...y.sent, i] } : y))); }
    catch (e) { setErr(friendly(e)); }
  };

  // The one you're saying "I bought it" about (here, not in its row, so the window grows to fit).
  const [mine, setMine] = useState<number | null>(null);

  // The key that opens the newest live hit (Settings), shown on its button.
  const [liveKey, setLiveKey] = useState("Alt+L");
  useEffect(() => { invoke<Record<string, string>>("get_settings").then((s) => setLiveKey(keyOf(s, "key_live_hit"))).catch(() => {}); }, [hits.length]);
  const openHere = (h: Hit, i = 0) => invoke("trade_live_open", { tab: h.tab ?? null, id: h.items?.[i]?.id ?? "", url: h.url }).catch(() => {});

  if (empty) return null;
  const clock = now / 1000 + skew.current;
  return (
    <div className="qm th" ref={box}>
      <WinBar compact title="Trades" onClose={() => invoke("hide_trades_window")} closeTip="Hide (new trades show it again)">
        <button className="link small" onClick={() => { setList([]); setHits([]); setAlerts([]); invoke("trade_buy_dismiss", { key: null }).catch(() => {}); }} title="Clear the list">Clear all</button>
      </WinBar>
      {asking.some((c) => c.name) && <BoughtAsk why={buys!.ask!.why} items={asking.filter((c) => c.name)} />}
      {asking.filter((c) => !c.name).map((c) => <WhatBought key={`v${c.key}`} c={c} />)}
      {alerts.map((a) => (
        <div key={a.id} className="th-row th-live">
          <div className="th-top"><b className="th-item">● Price alert</b>
            <button className="th-x" onClick={() => setAlerts((x) => x.filter((y) => y.id !== a.id))} title="Dismiss">×</button></div>
          <div className="small">{a.text}</div>
        </div>
      ))}
      {/* Above what you're buying: a new listing goes to whoever is there first. */}
      {hits.map((h) => (
        <div key={h.id} className="th-row th-live">
          <div className="th-top">
            <b className="th-item">● New on “{h.search}”</b>
            <button className="th-x" onClick={() => setHits((hs) => hs.filter((y) => y.id !== h.id))} title="Dismiss">×</button>
          </div>
          {h.listings.slice(0, 5).map((l, i) => (<div key={i}>
            {h.items?.[i] && <LiveItem it={h.items[i]} onClick={() => openHere(h, i)} />}
            <div className="th-live-row">
              <span className="th-price">{+l.amount.toFixed(2)} {l.currency}</span>
              <span className="muted small">{l.account}</span>
              {l.travel ? (() => { const t = trips[`${h.id}.${i}`]; return (
                <button className={t?.ok ? "done" : t?.cont ? "th-demand" : ""} disabled={t?.busy || t?.ok} onClick={() => travel(h, i)}
                  title={t?.note ?? "Go to the seller's hideout and buy it there (the trade site's Travel to Hideout)"}>
                  {t?.busy ? "Going…" : t?.ok ? "On the way" : t?.cont ? "Go anyway" : "Travel"}</button>); })()
                : l.instant ? <span className="tw-instant">Instant</span> : l.whisper && <button className={h.sent.includes(i) ? "done" : ""} onClick={() => whisper(h, i)} title="Send the seller the trade whisper in game">Whisper</button>}
            </div>
            {trips[`${h.id}.${i}`]?.note && !trips[`${h.id}.${i}`]?.ok && <div className="muted small th-trip-note">{trips[`${h.id}.${i}`]!.note}</div>}
          </div>))}
          {h.lodestone
            ? <div className="muted small">{since(h.at, now)} · <button className="link small" onClick={() => openHere(h)} title="Lodestone's trade page, scrolled to it">Open in Lodestone{liveKey ? ` (${liveKey})` : ""}</button></div>
            : <div className="muted small">{since(h.at, now)} · <button className="link small" onClick={() => invoke("open_url", { url: h.url })}>Open on the trade site</button></div>}
        </div>
      ))}
      {contacts.filter((c) => c.name).slice(0, 6).map((c) => (
        <BuyRow key={c.key} c={c} clock={clock} wait={buys?.wait ?? 120} onErr={setErr} mine={mine === c.key} setMine={(on) => setMine(on ? c.key : null)} />
      ))}
      {list.map((x) => (
        <div key={x.id} className={`th-row ${x.here ? "here" : ""}`}>
          <div className="th-top">
            <b className="th-item" title={x.w.message}>{x.w.item}</b>
            <button className="th-x" onClick={() => remove(x.id)} title="Dismiss">×</button>
          </div>
          <div className="th-sub muted small">
            {x.w.price && <span className="th-price">{x.w.price}</span>}
            <span>{x.w.from}</span>
            {x.here && <span className="th-here">in your area</span>}
            <span>{since(x.at, now)}</span>
          </div>
          {x.check && <div className={`th-check ${x.check.verdict}`}>{x.check.verdict === "low" ? `Underpriced? poe.ninja says about ${Math.round(x.check.worth)}c`
            : x.check.verdict === "high" ? `Good sale: poe.ninja says about ${Math.round(x.check.worth)}c` : `Fair price (poe.ninja about ${Math.round(x.check.worth)}c)`}</div>}
          {x.w.tab && <div className="muted small th-tab">Tab “{x.w.tab}”{x.w.left != null ? ` · left ${x.w.left}, top ${x.w.top}` : ""}
            {x.w.left != null && x.w.top != null && <>
              <button className="link small" title="Open that stash tab, then click: a box shows which square the item is in" onClick={() => invoke("show_stash_spot", { left: x.w.left, top: x.w.top, quad: false }).catch((e) => setErr(friendly(e)))}>Show in stash</button>
              {x.w.left <= 12 && x.w.top <= 12 && <button className="link small" title="The same, for a quad tab" onClick={() => invoke("show_stash_spot", { left: x.w.left, top: x.w.top, quad: true }).catch((e) => setErr(friendly(e)))}>(quad)</button>}
            </>}</div>}
          <div className="th-btns">
            {BUTTONS.map(([a, label, tip]) => (
              <button key={a} className={x.pressed.includes(a) ? "done" : ""} title={tip} onClick={() => press(x, a)}>{label}</button>
            ))}
          </div>
        </div>
      ))}
      {err && <div className="qm-warn">{err}</div>}
    </div>
  );
}

/** A live hit's item: its picture, name, and in a word whether it beats what you wear (or is on your wishlist). */
function LiveItem({ it, onClick }: { it: HitItem; onClick: () => void }) {
  const vs = it.vs;
  const better = vs && vs.up > 0 && vs.up >= vs.down;
  const words = vs ? vs.rows.filter((r) => r.up).slice(0, 3).map((r) => r.t).join(", ") : "";
  const slot = vs ? vs.slot.toLowerCase() : "";
  return (
    <div className="th-hit" onClick={onClick} title="Open it in Lodestone">
      {it.art && <img src={it.art} alt="" width={34} height={34} />}
      <div className="th-hit-text">
        <b>{it.name}</b>{it.base && it.base !== it.name && <span className="muted small"> {it.base}</span>}
        {it.wish && <div className="th-hit-wish small">★ On your wishlist: {it.wish.name}</div>}
        {vs && <div className={`small ${better ? "th-hit-up" : "muted"}`}>{better ? `Upgrade for ${vs.whose} ${slot}: ${words}` : vs.up || vs.down ? `vs ${vs.whose} ${slot}: ${vs.up} better, ${vs.down} worse` : `Same as ${vs.whose} ${slot}`}</div>}
      </div>
    </div>
  );
}

/** "Whispered · 1:23 left", "No answer in 2 minutes", "At their shop"…: one thing you're buying and how it's going. */
function BuyRow({ c, clock, wait, onErr, mine, setMine }: { c: Contact; clock: number; wait: number; onErr: (e: string) => void; mine: boolean; setMine: (on: boolean) => void }) {
  const left = Math.max(0, Math.round(c.at + wait - clock));
  const words: Record<string, string> = {
    waiting: `Whispered ${c.char || c.account} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`,
    answered: `${c.char || "The seller"} answered`, afk: `${c.char || "The seller"} is AFK (the game's auto-reply)`,
    offline: `${c.char || "The seller"} isn't online`, met: `${c.char || "The seller"} is in your area`, visiting: "You went to their hideout",
    silent: `No answer from ${c.char || c.account} in ${Math.round(wait / 60)} minutes`, going: "Travelling to their shop…",
    there: `At their shop${c.reply ? ` (${c.reply})` : ""}`, back: "Back from their shop",
  };
  const bad = c.state === "silent" || c.state === "offline" || c.state === "afk";
  // "I bought it" by hand (22 Dec 2026: "ive left their shop, and it hasnt let me put in that i bought it").
  if (mine) return <BoughtAsk why="mine" items={[c]} onClose={() => setMine(false)} />;
  const nextCheapest = () => invoke("trade_buy_next", { key: c.key }).catch((e) => onErr(friendly(e)));
  return (
    <div className="th-row th-buy">
      <div className="th-top">
        <b className="th-item">{c.how === "travel" ? "→ Buying" : "✉ Buying"}</b>
        <button className="th-x" onClick={() => invoke("trade_buy_dismiss", { key: c.key }).catch(() => {})} title="Forget this one">×</button>
      </div>
      <div className="th-hit">
        {c.art && <img src={c.art} alt="" width={34} height={34} />}
        <div className="th-hit-text">
          <b>{c.name}</b>{c.base && c.base !== c.name && <span className="muted small"> {c.base}</span>}
          <div className="small"><span className="th-price">{c.price}</span>{c.account && <span className="muted"> · {c.account}</span>}</div>
          {c.wish && <div className="th-hit-wish small">★ On your wishlist: {c.wish.name}</div>}
        </div>
      </div>
      <div className={`small th-buy-state ${bad ? "bad" : ""}`}>{words[c.state] ?? c.state}</div>
      {c.state === "waiting" && <div className="th-timer"><span style={{ width: `${Math.round((100 * left) / wait)}%` }} /></div>}
      {c.reply && c.how === "whisper" && c.state !== "afk" && <div className="small th-reply">“{c.reply}”</div>}
      <div className="th-btns">
        <button onClick={() => setMine(true)} title="Say what you paid: ticks it on your wishlist and puts it on Resell">I bought it</button>
        {bad && c.url && <button onClick={nextCheapest} title="Lodestone's trade page, scrolled to the next listing worth whispering (not this seller, not one you ignore or who doesn't answer)">Next cheapest</button>}
      </div>
    </div>
  );
}

/** Back from a shop you went to with the game's own trade browser (23 Dec 2026, "I bought the Searing Touch. Nothing popped
 *  up"): the log doesn't say what you bought, so you say it here. */
function WhatBought({ c }: { c: Contact }) {
  const [item, setItem] = useState<FoundItem | null>(null);
  const [n, setN] = useState("");
  const [cur, setCur] = useState<Paid["cur"]>(c.poe2 ? "exalted" : "chaos");
  const v = parseFloat(n.replace(",", "."));
  const ok = !!item && n.trim() !== "" && Number.isFinite(v) && v >= 0;
  const yes = () => ok && invoke("trade_buy_answer", { key: c.key, paid: { n: v, cur }, item }).catch(() => {});
  return (
    <div className="th-row th-ask">
      <div className="th-top"><b className="th-item">Back from a shop: what did you buy?</b></div>
      <ItemFind small onPick={setItem} />
      <div className="th-ask-paid">
        <span className="muted small">Paid</span>
        <input inputMode="decimal" value={n} aria-label="What you paid" onChange={(e) => setN(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") yes(); }} />
        <select value={cur} onChange={(e) => setCur(e.target.value as Paid["cur"])}>
          {(c.poe2 ? ["exalted", "chaos", "divine"] : ["chaos", "divine"]).map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <button className="primary" disabled={!ok} onClick={yes} title="Ticks it on your wishlist if it's there, and puts it on Resell">Save</button>
      </div>
      <div className="th-btns"><button onClick={() => invoke("trade_buy_answer", { key: c.key, paid: null }).catch(() => {})}>Nothing</button></div>
    </div>
  );
}

/** "Bought it?": after "Trade accepted" (which of your whispers it was), or when you come back from a shop you
 *  travelled to. Yes ticks the wishlist item and puts what you paid on Resell. */
function BoughtAsk({ why, items, onClose }: { why: "trade" | "back" | "late" | "mine"; items: Contact[]; onClose?: () => void }) {
  const [paid, setPaid] = useState<Record<number, Paid>>({});
  const p = (c: Contact): Paid => paid[c.key] ?? c.paid ?? { n: c.amount || 0, cur: c.poe2 ? "exalted" : "chaos" };
  const yes = (c: Contact) => invoke("trade_buy_answer", { key: c.key, paid: p(c) }).catch(() => {});
  const no = () => items.forEach((c) => invoke("trade_buy_answer", { key: c.key, paid: null }).catch(() => {}));
  const title = why === "trade" ? (items.length > 1 ? "Trade done: which did you buy?" : "Trade done: did you buy this?") : why === "mine" ? "What did you pay?" : items.length > 1 ? "Back from the shops: which did you buy?" : "Back from the shop: did you buy it?";
  return (
    <div className="th-row th-ask">
      <div className="th-top"><b className="th-item">{title}</b></div>
      {items.map((c) => (
        <div key={c.key} className="th-ask-row">
          <div className="th-hit">
            {c.art && <img src={c.art} alt="" width={30} height={30} />}
            <div className="th-hit-text"><b>{c.name}</b><div className="muted small">{c.price}{c.char || c.account ? ` · ${c.char || c.account}` : ""}</div></div>
          </div>
          <div className="th-ask-paid">
            <span className="muted small">Paid</span>
            <input type="number" min={0} step="any" value={p(c).n} onChange={(e) => setPaid((x) => ({ ...x, [c.key]: { ...p(c), n: Number(e.target.value) } }))} />
            <select value={p(c).cur} onChange={(e) => setPaid((x) => ({ ...x, [c.key]: { ...p(c), cur: e.target.value as Paid["cur"] } }))}>
              {(c.poe2 ? ["exalted", "chaos", "divine"] : ["chaos", "divine"]).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <button className="primary" onClick={() => yes(c)} title={c.wish ? "Ticks it on your wishlist and puts it on Resell with this price" : "Puts it on Resell with this price"}>
              {items.length > 1 && why === "trade" ? "This one" : "Yes, bought it"}</button>
          </div>
        </div>
      ))}
      <div className="th-btns"><button onClick={onClose ?? no}>{onClose ? "Cancel" : items.length > 1 ? "None of these" : "No"}</button></div>
    </div>
  );
}
