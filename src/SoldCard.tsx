import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CurrencyIcon } from "./icons";
import { tidy } from "./resellStore";
import { cardOf, saleName, soldRarity, type Sold } from "./saleHistory";

/** What a sold item was (23 Dec 2026, he asked: "mouse over the items so we can see what modifiers they had… so we know what
 *  they sold for and why"). Each roll has its range behind it. `of`: how many sold, when this stands for the latest one. */
export function SoldCard({ s, at, of }: { s: Sold; at: DOMRect; of: number }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState({ left: 0, top: -9999 });
  const c = s.text ? cardOf(s.text) : null;
  // Under the row; above it when there's no room.
  useLayoutEffect(() => {
    const b = ref.current!.getBoundingClientRect(), left = Math.min(at.left + 56, window.innerWidth - b.width - 12);
    const under = at.bottom + 4, above = at.top - b.height - 4;
    setPos({ left: Math.max(12, left), top: under + b.height < window.innerHeight - 8 ? under : above > 8 ? above : Math.max(8, window.innerHeight - b.height - 8) });
  }, [s, at]);
  const roll = (l: string) => l.split(/(\([-\d.]+-[-\d.]+\))/).map((p, i) => (i % 2 ? <i key={i}>{p}</i> : p));
  return createPortal(
    <div ref={ref} className={`sc ${soldRarity(s).toLowerCase()}`} style={pos} role="tooltip">
      <header>{c ? <><b>{c.name}</b>{c.base && <b>{c.base}</b>}</> : <b>{saleName(s)}</b>}</header>
      {c && c.about.length > 0 && <p className="sc-about">{c.about.map((l) => <span key={l}>{l}</span>)}</p>}
      {c?.mods.map((m, i) => <p key={i} className="sc-mods">{m.map((l, k) => <span key={k}>{roll(l)}</span>)}</p>)}
      {!c && <p className="sc-about">The trade site sent no modifiers for this one.</p>}
      <footer>Sold for <b>{tidy(s.n).toLocaleString()}</b><CurrencyIcon id={s.cur} size={17} />{of > 1 && <span>the latest of {of}: click to see each</span>}</footer>
    </div>, document.body);
}
