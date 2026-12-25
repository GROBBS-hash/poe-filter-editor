/** Build guide pieces drawn with pictures, not walls of text (11 Dec 2026, he picked "option A"): each gear slot on
 *  its own line with its picture and what to look for as numbered tags, best first; gems with their pictures and
 *  their supports beside them like sockets; the writer's play notes split under place names, with combos
 *  ("Shroud -> Ethereal Knives -> Viper Strike") as gem pictures in order. Hovering a gem or item says what it is. */
import { Fragment } from "react";
import { gemLevel } from "./useLevels";
import { type ReactNode, useState } from "react";
import { ItemIcon } from "./icons";
import { type GuideGear, type GuideGem, type GuideStage, type GuideTree, type Line, type Part, lineText } from "./mobaGuide";

/** Pictures the guide itself carries: gems by name, gear by slot and by item name. Mobalytics' blank gem art is left out. */
export type Pics = { gem: Map<string, string>; item: Map<string, string>; slot: Map<string, GuideGear> };
const blank = (u: string | null | undefined) => !u || /BlankGem/i.test(u);
export function picsOf(stages: GuideStage[]): Pics {
  const gem = new Map<string, string>(), item = new Map<string, string>(), slot = new Map<string, GuideGear>();
  for (const s of stages) {
    for (const g of s.gems) {
      if (!blank(g.icon)) gem.set(g.skill.toLowerCase(), g.icon!);
      g.supports.forEach((sp, i) => { const u = g.supportIcons?.[i]; if (!blank(u)) gem.set(sp.toLowerCase(), u!); });
    }
    for (const x of s.gear) {
      if (x.icon) item.set(x.name.toLowerCase(), x.icon);
      if (!slot.has(x.slot.toLowerCase())) slot.set(x.slot.toLowerCase(), x);
    }
  }
  return { gem, item, slot };
}

const isGem = (k?: string) => !!k && /gem/i.test(k);
const isSupport = (k?: string) => !!k && /support/i.test(k);

/** A gem: its picture (or a gem shape in its colour) and its name. */
export function Gem({ name, support, pics, icon }: { name: string; support?: boolean; pics: Pics; icon?: string | null }) {
  const url = !blank(icon) ? icon : pics.gem.get(name.toLowerCase());
  const [broken, setBroken] = useState(false);
  return (
    <span className={`gp-gem ${support ? "sup" : ""}`} title={`${name} · ${support ? "support gem" : "skill gem"}`}>
      {url && !broken ? <img src={url} alt="" onError={() => setBroken(true)} /> : <span className="gp-dot" aria-hidden="true" />}
      {name}
    </span>
  );
}

/** An item the writer named: its picture and its name in gold; hovering shows the stats the guide gives it. */
export function Item({ name, pics }: { name: string; pics: Pics }) {
  const url = pics.item.get(name.toLowerCase());
  const g = [...pics.slot.values()].find((x) => x.name.toLowerCase() === name.toLowerCase());
  const [broken, setBroken] = useState(false);
  return (
    <span className="gp-item" title={g?.mods.length ? `${name}\n${g.mods.join("\n")}` : name}>
      {url && !broken ? <img src={url} alt="" onError={() => setBroken(true)} /> : <ItemIcon base={name} size={18} />}
      {name}
    </span>
  );
}

/** The pieces of a line, with gems and items drawn. */
export function Parts({ parts, pics }: { parts: Part[]; pics: Pics }) {
  return <>{parts.map((p, i) => p.kind === "source" ? <b key={i} className="gd-src">{p.t.replace(/:\s*$/, "")}</b>
    : isGem(p.kind) ? <Gem key={i} name={p.t.trim()} support={isSupport(p.kind)} pics={pics} />
    : p.kind && p.kind !== "link" && /item|weapon|armou?r|belt|ring|amulet|flask|charm|jewel|unique|helmet|boots|gloves|shield|quiver/i.test(p.kind) ? <Item key={i} name={p.t.trim()} pics={pics} />
    : <span key={i}>{p.t}</span>)}</>;
}

/** "Boots" / "Rings" / "Helmet/Body Armour" / "Daggers": the gear the guide puts there, for its picture. */
function slotGear(label: string, pics: Pics): GuideGear | undefined {
  const l = label.toLowerCase().replace(/s$/, "");
  const want = /dagger|sword|axe|mace|bow|staff|wand|sceptre|spear|claw|weapon|flail|quarterstaff|with/.test(l) ? "weapon" : l.split(/[/,&]| and /)[0].trim();
  return pics.slot.get(want) ?? [...pics.slot.entries()].find(([k]) => k.startsWith(want) || want.startsWith(k))?.[1];
}

/** A line split at its first ":" (or "Place - Gem") into a label and the rest (both as pieces). */
function splitLabel(l: Line): { label: string; rest: Part[] } | null {
  return splitAt(l, ":") ?? (l.list ? splitAt(l, " - ") : null);
}
function splitAt(l: Line, sep: string): { label: string; rest: Part[] } | null {
  const out: Part[] = [];
  let label = "";
  let found = false;
  for (const p of l.parts) {
    if (found) { out.push(p); continue; }
    const i = p.kind ? -1 : p.t.indexOf(sep);
    if (i < 0) { if (p.kind) return null; label += p.t; continue; }
    label += p.t.slice(0, i);
    const after = p.t.slice(i + sep.length);
    if (after.trim()) out.push({ t: after });
    found = true;
  }
  label = label.trim();
  return found && label && label.length <= (sep === ":" ? 30 : 48) ? { label, rest: out } : null;
}

/** "Movement Speed > Resists / Life / Armour" → [[Movement Speed], [Resists, Life, Armour]]. */
function ranks(text: string): string[][] {
  // "Resists / Life" are two things; "Flat Fire/Cold" (no spaces) stays one.
  return text.split(/\s*>\s*/).map((g) => g.split(/\s+\/\s+/).map((x) => x.trim()).filter(Boolean)).filter((g) => g.length);
}

/** What to look for: a line per slot, its picture, then numbered tags (1 = most wanted). */
export function LookFor({ lines, pics }: { lines: Line[]; pics: Pics }) {
  return (
    <div className="gp-look">
      {lines.map((l, i) => {
        const sp = splitLabel(l);
        const text = sp ? lineText({ list: false, parts: sp.rest }) : "";
        const plain = sp && !sp.rest.some((p) => p.kind);
        // "With: …" goes on with the line above (the daggers): no picture of its own.
        const more = !!sp && /^(with|and|or|then)$/i.test(sp.label);
        const g = sp && !more ? slotGear(sp.label, pics) : undefined;
        const pic = more ? <span className="gp-pic gp-none" /> : <SlotPic g={g} label={sp?.label ?? ""} />;
        if (sp && plain && /[>/]/.test(text)) {
          return (
            <div key={i} className="gp-slot">
              {pic}<b className={`gp-slot-name ${more ? "muted" : ""}`} title={g ? `${g.name}${g.mods.length ? "\n" + g.mods.join("\n") : ""}` : undefined}>{sp.label}</b>
              <span className="gp-tags">{ranks(text).map((grp, r) => grp.map((t) => <span key={`${r}${t}`} className={`gp-tag ${r === 0 ? "top" : ""}`}><span className="gp-n">{r + 1}</span>{t}</span>))}</span>
            </div>
          );
        }
        if (sp) {
          return (
            <div key={i} className="gp-slot">
              {pic}<b className="gp-slot-name">{sp.label}</b>
              <span className="gp-tags gp-flow">{sp.rest.map((p, j) => p.kind ? <Parts key={j} parts={[p]} pics={pics} />
                : <span key={j} className="muted">{p.t.replace(/\s*@\s*/g, " at ").replace(/^\s*,\s*/, "")}</span>)}</span>
            </div>
          );
        }
        return <div key={i} className="gp-plain"><Parts parts={l.parts} pics={pics} /></div>;
      })}
    </div>
  );
}

function SlotPic({ g, label }: { g?: GuideGear; label: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="gp-pic" title={g ? `${g.name}${g.mods.length ? "\n" + g.mods.join("\n") : ""}` : label}>
      {g?.icon && !broken ? <img src={g.icon} alt="" onError={() => setBroken(true)} /> : <span>{label.slice(0, 1)}</span>}
    </span>
  );
}

/** Which weapon set each skill of a stage goes on: 1, 2, or 0 for both (13 Dec 2026: "this should show us which skill
 *  should be on which weapon set"). Mobalytics marks it per gem ("set1"/"set2"), but writers often mark it only in some
 *  stages (GuyThatDies: the Level stages, not his "End of Act" ones), so a skill left unmarked takes the set the writer
 *  gave the same skill in the nearest stage before (else after), with `from` naming that stage. `null` when the guide
 *  never uses weapon sets, or no skill in this stage is on one (25 Dec 2026: nothing to tell apart). */
export function gemSets(stages: GuideStage[], si: number): { set: 0 | 1 | 2; from: string | null }[] | null {
  const num = (v: GuideGem["set"]) => { const n = Number(String(v ?? "").replace(/\D/g, "")); return n === 1 || n === 2 ? n : 0; };
  if (!stages.some((s) => s.gems.some((g) => num(g.set)))) return null;
  const order = [...stages.keys()].filter((i) => i !== si).sort((a, b) => (a < si) === (b < si) ? Math.abs(a - si) - Math.abs(b - si) : a < si ? -1 : 1);
  const sets = (stages[si]?.gems ?? []).map((g) => {
    if (num(g.set)) return { set: num(g.set) as 1 | 2, from: null };
    for (const i of order) {
      const o = stages[i].gems.find((x) => num(x.set) && x.skill.toLowerCase() === g.skill.toLowerCase());
      if (o) return { set: num(o.set) as 1 | 2, from: stages[i].title };
    }
    return { set: 0 as const, from: null };
  });
  return sets.some((x) => x.set) ? sets : null;
}

/** I or II on a weapon that says "Weapon set 1" or "Weapon set 2" in its lines. */
export function GearSet({ mods }: { mods: string[] }) {
  const n = mods.map((m) => /^weapon set ([12])$/i.exec(m)?.[1]).find(Boolean);
  return n ? <> <b className={`gd-set s${n}`} title={`Goes in weapon set ${n}`}>{n === "1" ? "I" : "II"}</b></> : null;
}

/** Under a stage's passives: how many go on each weapon set. A stage that swaps weapons but splits none says so (25 Dec 2026:
 *  "there's no indication of weapon 1 and 2"); a build that never swaps says nothing. */
export function SetNote({ stages, stage, t }: { stages: GuideStage[]; stage: number; t: GuideTree }) {
  const one = <b className="gd-set s1">I</b>, two = <b className="gd-set s2">II</b>;
  if (t.set1.length || t.set2.length) return (
    <p className="muted small gd-set-note"><b>{t.nodes.length}</b> shared points
      {t.set1.length > 0 && <> · {one} {t.set1.length} on weapon set I</>}
      {t.set2.length > 0 && <> · {two} {t.set2.length} on weapon set II</>}. Weapon set points work only while you hold that set.</p>
  );
  return gemSets(stages, stage) ? <p className="muted small gd-set-note">No passives are split between weapon sets {one} and {two} here. Take them the normal way: they work with both.</p> : null;
}

/** Gems: the skill's picture, then its supports beside it, and which weapon set (I red, II green, as on the tree). */
/** `now` (PoE 2): your level, or the stage's first. Each skill says the level it needs, and the ones you can't use yet come
 *  last, faded (23 Dec 2026, he asked that a stage only offers skills he can use there; supports need no level). */
export function Gems({ gems: all, pics, sets: allSets, now }: { gems: GuideGem[]; pics: Pics; sets?: ReturnType<typeof gemSets>; now?: number | null }) {
  // Blasphemy holds a curse where a support would go: that curse needs its own level.
  const need = (g: GuideGem) => (now == null ? 0 : Math.max(gemLevel(g.skill) ?? 0, ...g.supports.map((x) => gemLevel(x) ?? 0)));
  const at = all.map((_, i) => i).sort((a, b) => +(need(all[a]) > (now ?? 0)) - +(need(all[b]) > (now ?? 0)) || (need(all[a]) > (now ?? 0) ? need(all[a]) - need(all[b]) : a - b));
  const gems = at.map((i) => all[i]), sets = allSets && at.map((i) => allSets[i]);
  const firstLater = now == null ? -1 : gems.findIndex((g) => need(g) > now);
  const R = ["", "I", "II"];
  return (
    <div className="gp-gems">
      {sets && <p className="muted small gp-set-note">Put <b className="gd-set s1">I</b> skills on weapon set I and <b className="gd-set s2">II</b> skills on weapon set II; the rest work from both.</p>}
      {gems.map((x, i) => {
        const w = sets?.[i];
        return (
          <Fragment key={i}>
          {i === firstLater && <div className="gd-sub gp-later">Not yet: you need a higher level</div>}
          <div className={`gp-gemrow ${now != null && need(x) > now ? "gp-locked" : ""}`}>
            <Gem name={x.skill} icon={x.icon} pics={pics} />
            {need(x) > 1 && <span className="gp-lv" title={`You can use ${x.skill} from level ${need(x)}`}>{now != null && need(x) > now ? `from level ${need(x)}` : `level ${need(x)}`}</span>}
            {x.supports.length > 0 && <span className="gp-link" aria-hidden="true">⟶</span>}
            <span className="gp-sups">{x.supports.map((sp, j) => <Gem key={j} name={sp} support icon={x.supportIcons?.[j]} pics={pics} />)}</span>
            {w && (w.set
              ? <span className="gp-wset" title={w.from ? `Not marked in this stage: the writer puts ${x.skill} on weapon set ${R[w.set]} in "${w.from}"` : `The writer puts ${x.skill} on weapon set ${R[w.set]}`}>
                  <b className={`gd-set s${w.set}`}>{R[w.set]}</b> weapon set {R[w.set]}{w.from ? "*" : ""}</span>
              : <span className="gp-wset muted">both sets</span>)}
          </div>
          </Fragment>
        );
      })}
      {sets?.some((w) => w.from) && <p className="muted small gp-set-note">* Not marked in this stage; taken from the writer's other stages.</p>}
    </div>
  );
}

/** A short line with no full stop that isn't a list item: a place or a part ("The Beach", "Gameplay:", "Level 6-13: …"). */
const isHeading = (l: Line) => { const t = lineText(l); return !l.list && t.length > 0 && t.length <= 48 && !/[.!?]$/.test(t); };

/** Splits a line's pieces at its arrows ("->", "→", ">"), for combos. */
function steps(parts: Part[]): Part[][] | null {
  const out: Part[][] = [[]];
  for (const p of parts) {
    if (p.kind) { out[out.length - 1].push(p); continue; }
    const bits = p.t.split(/\s*(?:->|→|=>|\s>\s)\s*/);
    bits.forEach((b, i) => { if (i > 0) out.push([]); if (b.trim()) out[out.length - 1].push({ t: b }); });
  }
  return out.length >= 2 && out.filter((x) => x.some((p) => isGem(p.kind))).length >= 2 ? out : null;
}

/** Tick boxes on the writer's lines (My build's step-by-step guide, 17 Dec 2026): `prefix` + the line's text is what's kept. */
export type NoteTicks = { prefix: string; done: (key: string) => boolean; toggle: (key: string) => void };

/** The writer's notes, split under headings, with combos drawn as gems in order and "Place: Gem" as a row. With `tick`,
 *  every line that isn't a heading gets a tick box. */
export function Notes({ lines, pics, tick }: { lines: Line[]; pics: Pics; tick?: NoteTicks }) {
  const out: ReactNode[] = [];
  const push = (i: number, l: Line, el: ReactNode) => {
    if (!tick) { out.push(el); return; }
    const k = `${tick.prefix}${lineText(l).slice(0, 80)}`;
    const on = tick.done(k);
    out.push(
      <label key={i} className={`gp-tick ${on ? "done" : ""}`}>
        <input type="checkbox" checked={on} onChange={() => tick.toggle(k)} />
        <div className="gp-tick-body">{el}</div>
      </label>,
    );
  };
  const li = (l: Line) => (l.list && !tick ? "li" : "");
  lines.forEach((l, i) => {
    if (isHeading(l)) {
      const sp = splitLabel(l);
      out.push(<div key={i} className="gp-head">{sp && sp.rest.length ? <>{sp.label}<span className="gp-head-rest"><Parts parts={sp.rest} pics={pics} /></span></> : lineText(l).replace(/:$/, "")}</div>);
      return;
    }
    const sp = splitLabel(l);
    const st = steps(sp ? sp.rest : l.parts);
    if (st) {
      push(i, l,
        <div key={i} className={`gp-combo ${li(l)}`}>
          {sp && <span className="gp-combo-name">{sp.label}</span>}
          {st.map((x, j) => <span key={j} className="gp-step">{j > 0 && <span className="gp-arrow" aria-hidden="true">›</span>}<Parts parts={x} pics={pics} /></span>)}
        </div>,
      );
      return;
    }
    if (sp && l.list) {
      push(i, l, <div key={i} className="gp-where"><span className="gp-where-name">{sp.label}</span><span><Parts parts={sp.rest} pics={pics} /></span></div>);
      return;
    }
    push(i, l, <p key={i} className={`gp-text ${li(l)}`}><Parts parts={l.parts} pics={pics} /></p>);
  });
  return <div className={`gp-notes ${tick ? "gp-ticks" : ""}`}>{out}</div>;
}
