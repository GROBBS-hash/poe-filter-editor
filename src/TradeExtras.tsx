/** Bits of the price window that came from looking at GoOrb (22 Dec 2026, he picked the mock-ups): the searches-left bar,
 *  the "Show in list" column and the tags on sellers you know. The pinned window (TradePin.tsx) uses them too. */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useState } from "react";

// ---------- searches left ----------

export type Room = { left: number; of: number; window: number; wait: number };

/** The trade site's allowance, looked at while `on` (and every second while it counts down). */
export function useRoom(on: boolean, bump: unknown): Room | null {
  const [room, setRoom] = useState<Room | null>(null);
  const waiting = (room?.wait ?? 0) > 0;
  useEffect(() => {
    if (!on) return;
    let live = true;
    const ask = () => { if (document.visibilityState === "visible") invoke<Room | null>("search_room").then((r) => { if (live) setRoom(r); }).catch(() => {}); };
    ask();
    const t = window.setInterval(ask, waiting ? 1000 : 4000);
    return () => { live = false; window.clearInterval(t); };
  }, [on, bump, waiting]);
  return room;
}

/** A search waits by itself for up to six seconds; past that it can't go yet. */
export const mustWait = (r: Room | null) => (r && r.wait > 6 ? r.wait : 0);

const secsText = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60}s` : ""}`.trim());
const agoText = (s: number) => (s < 60 ? `${Math.max(1, s)}s ago` : `${Math.round(s / 60)} min ago`);
const windowText = (w: number) => (w === 60 ? "this minute" : w < 60 ? `in the next ${w}s` : w < 3600 ? `in the next ${Math.round(w / 60)} min` : `in the next ${Math.round(w / 3600)} h`);

/** The bar along the bottom: how many searches are left, when it's full how long to wait, and when the prices are from
 *  a moment ago (no search used), a way to look again. */
export function RoomBar({ room, cached, onFresh }: { room: Room | null; cached: number | null; onFresh: () => void }) {
  if (!room || room.of <= 0) return null;
  const low = room.left <= Math.max(1, Math.floor(room.of / 4));
  const n = Math.min(room.of, 15);
  const lit = room.wait ? 0 : Math.min(n, Math.ceil((room.left / room.of) * n));
  const kind = room.wait ? "full" : cached != null ? "same" : low ? "low" : "";
  return (
    <div className={`tw-roombar ${kind}`} title={"The trade site only allows so many searches in a while, counting this window and the trade page together."}>
      <span className="tw-roombar-text">
        {room.wait ? <>Trade site is full: ready again in {secsText(room.wait)}</>
          : cached != null ? <>Prices from {agoText(cached)} · no search used</>
          : <>{room.left} {room.left === 1 ? "search" : "searches"} left {windowText(room.window)}</>}</span>
      {kind === "same" && <button className="link" onClick={onFresh} title="Uses one search">Look again</button>}
      <span className="tw-pips" aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} className={i < lit ? (low ? "low" : "on") : ""} />)}</span>
    </div>
  );
}

// ---------- a stat's roll on each listing ----------

type Stat = { id: string; label: string; kind: string; enabled: boolean };

/** Stats a listing's own number can be read for. */
export const canShow = (f: Stat) => /^prop\.(dps|pdps|edps|ar|ev|es|ward)$/.test(f.id)
  || (!f.id.startsWith("prop.") && !f.id.startsWith("ult.") && !f.id.includes("empty_") && f.kind !== "ultimatum" && f.kind !== "mercenary" && /\d/.test(f.label));

/** The same stat on another item: its words without the numbers. */
export const statKey = (f: Stat) => f.label.replace(/\d+(\.\d+)?/g, "#").toLowerCase();

const COL_KEY = "tw.col";
/** Which stat the list shows: null = none picked yet (the first ticked one), "" = he switched it off. */
export function useColumn(): [string | null, (k: string) => void] {
  const [col, setCol] = useState<string | null>(() => { try { return localStorage.getItem(COL_KEY); } catch { return null; } });
  return [col, (k) => { setCol(k); try { localStorage.setItem(COL_KEY, k); } catch { /* not kept */ } }];
}
/** The picked stat's place in the list (-1: none). An item without it falls back to its first ticked stat. */
export function columnIndex(fs: Stat[], col: string | null): number {
  if (col === "") return -1;
  const ok = (f: Stat) => f.enabled && canShow(f);
  const picked = col ? fs.findIndex((f) => ok(f) && statKey(f) === col) : -1;
  return picked >= 0 ? picked : fs.findIndex(ok);
}

/** "+97 total maximum Life" → "Life", "+71% total Elemental Resistance" → "Ele res". */
export function columnName(label: string): string {
  const s = label.replace(/\(.*?\)/g, "").replace(/[+-]?\d+(\.\d+)?%?/g, "").replace(/:/g, "")
    .replace(/\b(total|maximum|increased|to|of|the|your|adds|additional)\b/gi, " ")
    .replace(/Elemental/gi, "Ele").replace(/Resistances?/gi, "res").replace(/Damage/gi, "dmg").replace(/Regenerate/gi, "Regen")
    .replace(/\s+/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : label;
}

/** A listing's number, written the way the stat is ("+97", "71%"). */
export function rollText(label: string, v: number | null | undefined): string {
  if (v == null) return "–";
  const n = Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 100) / 100;
  return `${/^\+/.test(label.trim()) && n >= 0 ? "+" : ""}${n}${/\d%/.test(label) ? "%" : ""}`;
}

// ---------- sellers you know ----------

export type Known = { me: string; friends: string[]; avoid: string[]; hide: boolean };
export type Tag = "you" | "friend" | "avoid" | null;

export function useKnown(): [Known | null, (k: Known) => void] {
  const [known, setKnown] = useState<Known | null>(null);
  const load = useCallback(() => { invoke<Known | null>("known_sellers").then((k) => { if (k) setKnown(k); }).catch(() => {}); }, []);
  useEffect(() => {
    load();
    // Marked on the trade page or in Settings while this window is hidden.
    const a = listen("trade-lists", load), b = listen("price-check", load);
    return () => { a.then((f) => f()); b.then((f) => f()); };
  }, [load]);
  return [known, setKnown];
}

/** Capitals don't matter; your own name may be saved without its #number. */
function same(a: string, b: string) {
  const [x, y] = [a.trim().toLowerCase(), b.trim().toLowerCase()];
  if (!x || !y) return false;
  return x === y || ((!x.includes("#") || !y.includes("#")) && x.split("#")[0] === y.split("#")[0]);
}
export function tagOf(seller: string | undefined, k: Known | null): Tag {
  if (!seller || !k) return null;
  if (same(k.me, seller)) return "you";
  if (k.friends.some((f) => same(f, seller))) return "friend";
  return k.avoid.some((f) => same(f, seller)) ? "avoid" : null;
}
const TAG_TEXT = { you: "You", friend: "Friend", avoid: "Avoid" } as const;
export const TagChip = ({ t }: { t: Tag }) => (t ? <span className={`tw-who ${t}`}>{TAG_TEXT[t]}</span> : null);

/** "Name#1234": the number is left off where there's no room for it. */
const Name = ({ n }: { n: string }) => { const i = n.lastIndexOf("#"); return i > 0 ? <>{n.slice(0, i)}<span className="tw-num">{n.slice(i)}</span></> : <>{n}</>; };

/** The seller's name with its tag. Click it to mark them. */
export function Seller({ l, known, setKnown }: { l: { account: string; seller?: string }; known: Known | null; setKnown: (k: Known) => void }) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const name = l.seller || l.account;
  const t = tagOf(l.seller, known);
  const mark = (tag: string | null) => invoke<Known>("mark_seller", { account: name, tag }).then((k) => { setKnown(k); setOpen(false); setErr(""); }).catch((e) => setErr(String(e)));
  if (!l.seller || t === "you") return <span className={`tw-seller ${t ?? "muted"}`} title={`${name}\nCharacter: ${l.account}`}><span className="tw-seller-name"><Name n={name} /></span><TagChip t={t} /></span>;
  return (
    <span className={`tw-seller ${t ?? "muted"}`}>
      {open ? (
        <span className="tw-mark">
          {t !== "friend" && <button className="friend" onClick={() => mark("friend")}>Friend</button>}
          {t !== "avoid" && <button className="avoid" onClick={() => mark("avoid")}>Avoid</button>}
          {t && <button onClick={() => mark(null)}>No tag</button>}
          <button aria-label="Cancel" onClick={() => setOpen(false)}>×</button>
          {err && <span className="danger-text small">{err}</span>}
        </span>
      ) : <>
        <button className="tw-seller-name" onClick={() => setOpen(true)} title={`${name}\n${l.account ? `Character: ${l.account}\n` : ""}Click to mark this seller Friend or Avoid`}><Name n={name} /></button>
        <TagChip t={t} /></>}
    </span>
  );
}

/** Settings → Trading: the sellers you know. */
export function SellersCard({ hide, setHide }: { hide: boolean; setHide: (v: boolean) => void }) {
  const [known, setKnown] = useKnown();
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const mark = (account: string, tag: string | null) => invoke<Known>("mark_seller", { account, tag })
    .then((k) => { setKnown(k); setErr(""); if (tag) setName(""); }).catch((e) => setErr(String(e)));
  const rows: [string, Tag][] = known ? [...(known.me ? [[known.me, "you"] as [string, Tag]] : []),
    ...known.friends.map((n) => [n, "friend"] as [string, Tag]), ...known.avoid.map((n) => [n, "avoid"] as [string, Tag])] : [];
  return (
    <div className="card sellers-card">
      <h2>Sellers you know</h2>
      <p className="muted small">Their listings get a coloured tag in price checks. You can also click a seller's name in the price window.
        Avoid is the same list as Ignore on the trade page.</p>
      <label className="muted small" htmlFor="seller-name">Account name</label>
      <div className="sellers-add">
        <input id="seller-name" className="text" value={name} placeholder="Name#1234" onChange={(e) => { setName(e.target.value); setErr(""); }}
          onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) mark(name, "friend"); }} />
        <button className="friend" disabled={!name.trim()} onClick={() => mark(name, "friend")}>Friend</button>
        <button className="avoid" disabled={!name.trim()} onClick={() => mark(name, "avoid")}>Avoid</button>
      </div>
      {err && <div className="danger-text small">{err}</div>}
      <div className="sellers-list">
        {rows.map(([n, t]) => (
          <div key={t + n} className={`sellers-row ${t}`}><span>{n}</span><TagChip t={t} />
            {t !== "you" ? <button onClick={() => mark(n, null)}>Remove</button> : <span />}</div>
        ))}
        {known && !known.me && <div className="muted small sellers-none">To see “You” on your own listings, put your account name in on the Stash worth page.</div>}
      </div>
      <label className="check"><input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
        <span>Hide listings from sellers I avoid</span></label>
    </div>
  );
}
