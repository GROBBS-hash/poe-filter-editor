/** The wishlist's Gems view (26 Dec 2026, he asked: "You've made it really hard to see what support gems I should be putting
 *  on him... needs to be easy"): every gem for one stage, open, in one place. The Squire's first, one gem to a line in the
 *  order to get them, and which socket opens later. Click a gem for what it does (a tip would go under the trade page). */
import { useState } from "react";
import { gemInfo } from "./gemInfo";
import { gemLevel } from "./useLevels";
import type { GemLink, WishPhase } from "./wishlistGuides";

type Part = { title?: string; text?: string; warn?: string; gems: GemLink[]; list?: string[] };
const words = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").trim();

/** A stage's gems: the full set where the guide gives one, else what its rows say. */
export function stageGems(p: WishPhase): Part[] {
  if (p.gems) return [{ gems: p.gems }];
  return p.groups.flatMap((g) => g.items).filter((it) => it.gems || it.gemList)
    .map((it) => ({ title: words(it.name), text: it.md ? it.what : undefined, warn: it.md ? it.warn : undefined, gems: it.gems ?? [], list: it.gemList }));
}

function Gem({ name, n, from, big, sub, poe2 }: { name: string; n?: number; from?: number; big?: boolean; sub?: string; poe2: boolean }) {
  const g = gemInfo(name, poe2), [open, setOpen] = useState(false), [broken, setBroken] = useState(false);
  const says = !!(g?.does || g?.lines?.length), need = big && poe2 ? gemLevel(name) ?? 0 : 0;
  return (
    <>
      <button className={`wgv-gem ${big ? "big" : ""} ${from ? "later" : ""}`} aria-expanded={says ? open : undefined} disabled={!says} onClick={() => setOpen(!open)}>
        {n != null && <i>{n}</i>}
        {g?.art && !broken ? <img src={g.art} alt="" loading="lazy" onError={() => setBroken(true)} /> : <span className="wgv-dot" aria-hidden="true" />}
        <span className="wgv-text"><span className={g?.support ? "sup" : "skill"}>{name}</span>{sub && <small>{sub}</small>}</span>
        {from ? <em>from level {from}</em> : need > 1 ? <em>level {need}</em> : null}
      </button>
      {open && <div className="wgv-does">{g?.does && <p>{g.does}</p>}{g?.lines?.map((l) => <p key={l}>{l}</p>)}</div>}
    </>
  );
}

export default function WishGemsView({ phases, openId, pick, poe2 }: { phases: WishPhase[]; openId?: string; pick: (id: string) => void; poe2: boolean }) {
  const all = phases.map((p) => ({ p, parts: stageGems(p) })).filter((x) => x.parts.length > 0);
  // A stage with no gems of its own (nothing changes there): the last one before it that has some.
  const at = phases.findIndex((p) => p.id === openId);
  const now = all.find((x) => x.p.id === openId) ?? [...all].reverse().find((x) => phases.indexOf(x.p) < at) ?? all[0];
  if (!now) return null;
  return (
    <div className="wgv">
      <select value={now.p.id} aria-label="Which stage" onChange={(e) => pick(e.target.value)}>{all.map(({ p }) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
      {now.parts.map((part, i) => (
        <section key={`${now.p.id}${i}`}>
          {part.title && <h4>{part.title}</h4>}
          {part.text && <p className="muted small">{part.text}</p>}
          {part.gems.map((x, j) => (
            <div key={j} className="wgv-skill">
              <Gem name={x.skill} sub={x.on} big poe2={poe2} />
              {x.sups.length > 0 && <div className="wgv-sups">{x.sups.map((s, k) => <Gem key={s} name={s} n={k + 1} from={x.from?.[s]} poe2={poe2} />)}</div>}
              {x.note && <p className="muted small wgv-note">{x.note}</p>}
            </div>))}
          {part.list && <div className="wgv-skill">{part.list.map((s) => <Gem key={s} name={s} poe2={poe2} />)}</div>}
          {part.warn && <p className="wish-warn small">{part.warn}</p>}
        </section>))}
    </div>
  );
}
