import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CurrencyIcon, ItemIcon } from "./icons";
import type { Buy, Kind } from "./wishlistGuides";

/** An item you picked: enough to put it on Resell and price it again. */
export type FoundItem = { name: string; base: string; kind: Kind; buy: Buy; /** What it usually sells for: divines from one divine up. */ cur?: "divine" | "exalted" | "chaos" };
type Entry = { name: string; base: string; cat: string; kind: string; versions: { value: number }[]; main: number };
type Found = { unit: string; per_div: number; results: Entry[] };

const kindOf = (cat: string): Kind => (cat.startsWith("Unique") ? "unique" : /Gem/.test(cat) ? "gem" : "currency");
const itemOf = (e: Entry): FoundItem => {
  const kind = kindOf(e.cat);
  return { name: e.name, base: e.base, kind, buy: { label: e.name, q: kind === "unique" && e.base && e.base !== e.name ? { name: e.name, type: e.base } : { term: e.name } } };
};
/** Its usual price as people ask it: in divines from one divine up (23 Dec, his Mageblood at "113,000 ex"). */
function usual(e: Entry, r: Found): { n: number; cur: "divine" | "exalted" | "chaos" } | null {
  const v = e.versions[e.main]?.value;
  if (v == null) return null;
  if (r.unit === "div") return { n: v, cur: "divine" };
  if (r.per_div > 0 && v >= r.per_div) return { n: v / r.per_div, cur: "divine" };
  return { n: v, cur: r.unit === "ex" ? "exalted" : "chaos" };
}
/** What you typed and didn't pick from the list: a rare, or something with no price. */
export const typedItem = (name: string): FoundItem => ({ name, base: "", kind: "rare", buy: { label: name, q: { term: name } } });

/** A box to name an item, with suggestions as you type (23 Dec 2026, he typed "candle" for a Candlemaker he'd bought and
 *  nothing came up: it was a plain text box). Everything poe.ninja prices for the game you're in; anything else can be
 *  typed in full. Arrow keys and Enter pick. */
export function ItemFind({ onPick, start = "", small }: { onPick: (i: FoundItem | null) => void; start?: string; small?: boolean }) {
  const [q, setQ] = useState(start);
  const [r, setR] = useState<Found | null>(null);
  const [sel, setSel] = useState(0);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<FoundItem | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    if (q.trim().length < 2 || picked) { setR(null); return; }
    invoke<Found>("price_search", { q: q.trim() }).then((x) => {
      if (n !== seq.current) return;
      setR(x); setSel(0);
      // Typed in full without picking it from the list: still that item ("Headhunter" the belt, not a rare called that).
      const same = x.results.find((e) => e.name.toLowerCase() === q.trim().toLowerCase());
      if (same) onPick({ ...itemOf(same), cur: usual(same, x)?.cur });
    }).catch(() => {});
  }, [q, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = (r?.results ?? []).slice(0, small ? 5 : 8);
  const pick = (e: Entry) => { const i = { ...itemOf(e), cur: r ? usual(e, r)?.cur : undefined }; setPicked(i); setQ(e.name); setOpen(false); onPick(i); };
  const type = (v: string) => { setQ(v); setPicked(null); setOpen(true); onPick(v.trim() ? typedItem(v.trim()) : null); };
  const num = (v: number) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString("en-US");
  const showing = open && list.length > 0;
  return (
    <div className="ifind">
      <div className="ifind-top">
        <ItemIcon name={picked?.name ?? q.trim()} base={picked?.base || q.trim()} size={small ? 28 : 34} />
        <input className="text" placeholder="Start typing, e.g. candle" value={q} autoFocus aria-label="Which item" aria-expanded={showing} spellCheck={false}
          onChange={(e) => type(e.target.value)} onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!showing) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, list.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); pick(list[sel]); }
            else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
          }} />
      </div>
      {showing && <div className="ifind-list" role="listbox">
        {list.map((e, i) => { const p = usual(e, r!); return (
          <button type="button" key={e.name + e.base + e.cat} role="option" aria-selected={i === sel} className={i === sel ? "on" : ""}
            onMouseEnter={() => setSel(i)} onMouseDown={(ev) => ev.preventDefault()} onClick={() => pick(e)}>
            <ItemIcon name={e.name} base={e.base} size={24} />
            <span className={kindOf(e.cat) === "unique" ? "k-unique" : ""}>{e.name}</span>
            <small className="muted ifind-price">{p && <>~{num(p.n)}<CurrencyIcon id={p.cur} /></>}</small>
          </button>
        ); })}
      </div>}
    </div>
  );
}
