/** Gems on a wishlist row as pictures (17 Dec 2026, his screenshot of Ky's "Twink gems": "a wall of text where we could
 *  have icons with mouse over supports and the icon of the skill"). Each skill with its picture, then its supports beside
 *  it like sockets, in the same green and blue pills as My build's guide; hovering (or tabbing to) any gem says what it does. */
import { type FocusEvent, type MouseEvent, useState } from "react";
import { createPortal } from "react-dom";
import { gemInfo } from "./gemInfo";
import type { GemLink } from "./wishlistGuides";
import "./guide.css";
import "./wishgems.css";

type Tip = { name: string; left: number; top: number; above: boolean };

function Chip({ name, skill, onTip }: { name: string; skill?: boolean; onTip: (t: Tip | null) => void }) {
  const g = gemInfo(name);
  const [broken, setBroken] = useState(false);
  const show = (e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const above = r.bottom + 190 > window.innerHeight;
    onTip({ name, left: Math.max(8, Math.min(r.left, window.innerWidth - 348)), top: above ? r.top - 6 : r.bottom + 6, above });
  };
  return (
    <span className={`gp-gem wg-gem ${g?.support ? "sup" : ""} ${skill ? "wg-skill" : ""}`} tabIndex={0}
      onMouseEnter={show} onFocus={show} onMouseLeave={() => onTip(null)} onBlur={() => onTip(null)}>
      {g?.art && !broken ? <img src={g.art} alt="" loading="lazy" onError={() => setBroken(true)} /> : <span className="gp-dot" aria-hidden="true" />}
      {name}
    </span>
  );
}

export default function WishGems({ gems, ordered }: { gems: GemLink[]; ordered?: boolean }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const g = tip && gemInfo(tip.name);
  return (
    <div className="gp-gems wg-gems">
      {gems.map((x, i) => (
        <div key={i} className="gp-gemrow wg-row">
          {ordered && <span className="wg-n">{i + 1}</span>}
          <Chip name={x.skill} skill onTip={setTip} />
          {x.sups.length > 0 && <span className="gp-link" aria-hidden="true">⟶</span>}
          {x.sups.length > 0 && <span className="gp-sups">{x.sups.map((s) => <Chip key={s} name={s} onTip={setTip} />)}</span>}
          {x.note && <span className="muted small wg-note">{x.note}</span>}
        </div>
      ))}
      {tip && createPortal(
        <div className={`wg-tip ${tip.above ? "above" : ""}`} style={{ left: tip.left, top: tip.top }} role="tooltip">
          <div className="wg-tip-head">
            {g?.art && <img src={g.art} alt="" />}
            <span><b className={g?.support ? "sup" : ""}>{tip.name}</b><span className="muted small">{g?.support ? "Support gem" : "Skill gem"}</span></span>
          </div>
          {g?.does && <p>{g.does}</p>}
          {g?.lines && <ul>{g.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
        </div>, document.body)}
    </div>
  );
}
