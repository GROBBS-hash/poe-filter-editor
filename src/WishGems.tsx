/** Gems on a wishlist row as pictures (17 Dec 2026, his screenshot of Ky's "Twink gems": "a wall of text where we could
 *  have icons with mouse over supports and the icon of the skill"). Each skill with its picture, then its supports beside
 *  it like sockets, in the same green and blue pills as My build's guide; hovering (or tabbing to) any gem says what it does.
 *  `list` is gems with no links (a guide's "the other gems"), shown as one wrapping row. PoE 1 lists look gems up in PoE 1. */
import { gemLevel } from "./useLevels";
import { type FocusEvent, type MouseEvent, useState } from "react";
import { createPortal } from "react-dom";
import { gemInfo } from "./gemInfo";
import type { GemLink } from "./wishlistGuides";
import "./guide.css";
import "./wishgems.css";

type Tip = { name: string; left: number; top: number; above: boolean };

function Chip({ name, skill, from, poe2, onTip }: { name: string; skill?: boolean; from?: number; poe2: boolean; onTip: (t: Tip | null) => void }) {
  const g = gemInfo(name, poe2);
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
      {name}{from && <span className="gp-lv" title={`This socket opens at level ${from}`}>from {from}</span>}
    </span>
  );
}

export default function WishGems({ gems = [], list, ordered, poe2 = true }: { gems?: GemLink[]; list?: string[]; ordered?: boolean; poe2?: boolean }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const g = tip && gemInfo(tip.name, poe2);
  /** A skill that holds other skills (Summon Squire, Enduring Legacy, Blasphemy): its skills and its supports on lines of their own. */
  const isSkill = (n: string) => { const i = gemInfo(n, poe2); return !!i && !i.support; };
  const holds = (x: GemLink) => poe2 && x.sups.some(isSkill);
  const chip = (x: GemLink, s: string) => <Chip key={s} name={s} from={x.from?.[s]} poe2={poe2} onTip={setTip} />;
  return (
    <div className="gp-gems wg-gems">
      {gems.map((x, i) => (
        <div key={i} className="gp-gemrow wg-row">
          {ordered && <span className="wg-n">{i + 1}</span>}
          <Chip name={x.skill} skill poe2={poe2} onTip={setTip} />
          {poe2 && (gemLevel(x.skill) ?? 0) > 1 && <span className="gp-lv" title={`You can use ${x.skill} from level ${gemLevel(x.skill)}`}>level {gemLevel(x.skill)}</span>}
          {x.sups.length > 0 && !holds(x) && <span className="gp-link" aria-hidden="true">⟶</span>}
          {x.sups.length > 0 && !holds(x) && <span className="gp-sups">{x.sups.map((s) => chip(x, s))}</span>}
          {holds(x) && ([["Skills", x.sups.filter(isSkill)], ["Supports", x.sups.filter((s) => !isSkill(s))]] as const).map(([label, names]) => names.length > 0 && (
            <span key={label} className="wg-part"><span className="wg-label">{label}</span><span className="gp-sups">{names.map((s) => chip(x, s))}</span></span>))}
          {x.note && <span className="muted small wg-note">{x.note}</span>}
        </div>
      ))}
      {list && list.length > 0 && <div className="gp-gemrow wg-row wg-list">{list.map((n) => <Chip key={n} name={n} poe2={poe2} onTip={setTip} />)}</div>}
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
