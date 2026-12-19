/** My build's guide, step by step (17 Dec 2026). He found the panel page cluttered ("everything's all cluttered") and
 *  picked mock-up A: the stages as a line of numbered steps, what to do as a list to tick, gems and gear as pictures,
 *  the rest one click away, and Back / Next at the bottom. These are its pieces; GuideView lays them out. */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ItemIcon } from "./icons";
import { type Guide, type GuideGear, rarityClass } from "./mobaGuide";

export type MenuItem = { label?: ReactNode; onClick?: () => void; on?: boolean; hint?: string; sep?: boolean; disabled?: boolean };

/** A button that opens a short list ("Switch guide ▾", "⋯"). Closes on a pick, a click elsewhere or Esc. */
export function Menu({ label, items, title, className = "" }: { label: ReactNode; items: (MenuItem | null | false | undefined)[]; title?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const list = items.filter((x): x is MenuItem => !!x && (!!x.sep || !!x.label));
  if (!list.some((x) => !x.sep)) return null;
  return (
    <div className="gw-menu" ref={ref}>
      <button className={className} title={title} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{label}</button>
      {open && (
        <div className="gw-menu-pop" role="menu">
          {list.map((x, i) => x.sep ? <div key={i} className="gw-menu-sep" role="separator" />
            : <button key={i} role="menuitem" className={x.on ? "on" : ""} disabled={x.disabled} title={x.hint} onClick={() => { setOpen(false); x.onClick?.(); }}>
                <span className="gw-menu-tick" aria-hidden="true">{x.on ? "✓" : ""}</span><span>{x.label}</span></button>)}
        </div>
      )}
    </div>
  );
}

/** "Act 1 {1}" → "Act 1": Mobalytics' {n} marks taken out of a stage's name. */
export const stageName = (t: string) => t.replace(/\s*\{\d+\}\s*/g, " ").trim();

/** The stages as numbered steps joined by a line: the ones behind you ticked, the one showing ringed. */
export function Stepper({ g, si, here, upTo, changed, onPick }: {
  g: Guide; si: number; here: number | null; upTo: number; changed: (title: string) => boolean; onPick: (i: number) => void;
}) {
  return (
    <div className="gw-steps" role="tablist" aria-label="Stages">
      {g.stages.map((x, i) => {
        const done = i < upTo && i !== si;
        return (
          <button key={i} role="tab" aria-selected={i === si} className={`gw-step ${i === si ? "cur" : done ? "done" : i < upTo ? "done" : ""}`}
            title={stageName(x.title)} onClick={() => onPick(i)}>
            <i>{done ? "✓" : i + 1}</i>
            <span className="gw-step-name">{stageName(x.title)}</span>
            {here === i && <span className="gw-step-you">you're here</span>}
            {changed(x.title) && <span className="gw-step-changed" title="The writer changed this stage">changed</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A stage's gear as pictures: the slot and the item; hovering shows what the guide says about it. */
export function GearGrid({ gear }: { gear: GuideGear[] }) {
  return (
    <div className="gw-gear">
      {gear.map((x, i) => (
        <div key={i} className="gw-item" title={x.mods.length ? `${x.name}\n${x.mods.join("\n")}` : x.name}>
          <GearPic g={x} />
          <span className="gw-item-slot">{x.slot}</span>
          <span className={`gw-item-name ${rarityClass(x)}`}>{x.name}</span>
        </div>
      ))}
    </div>
  );
}

function GearPic({ g }: { g: GuideGear }) {
  const [broken, setBroken] = useState(false);
  return g.icon && !broken ? <img src={g.icon} alt="" onError={() => setBroken(true)} /> : <span className="gw-item-pic"><ItemIcon name={g.name} base={g.name} size={40} /></span>;
}
