/** My build's guide, step by step (17 Dec 2026). He found the panel page cluttered ("everything's all cluttered") and
 *  picked mock-up A: the stages as a line of numbered steps, what to do as a list to tick, gems and gear as pictures,
 *  the rest one click away, and Back / Next at the bottom. These are its pieces; GuideView lays them out. */
import { LevelTag } from "./LevelTag";
import { gearLevel } from "./useLevels";
import { slotName } from "./guideBest";
import { GearSet } from "./GuideParts";
import { invoke } from "@tauri-apps/api/core";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ItemIcon } from "./icons";
import { useOwned } from "./ownedItems";
import { type Guide, type GuideGear, rarityClass } from "./mobaGuide";
import { tradeUrl } from "./wishlistGuides";

/** A guide's item on the trade site (19 Dec 2026, he asked: "mouse over and see what the item is and then click to buy
 *  that and it goes to the trade"): a unique by its name, anything else by its plain base with the mods the guide lists
 *  (24 Dec: base alone "just shows bases with none of the mods that we want"). Opens as a tab of Lodestone's trade page (or the browser, by his
 *  switch there). */
export async function buyGear(x: GuideGear, game: "Poe1" | "Poe2") {
  if (!x.unique && x.mods.length > 0 &&
    await invoke<boolean>("buy_guide_gear", { slot: x.slot, base: x.name, mods: x.mods, icon: x.icon || null, poe2: game === "Poe2" }).catch(() => false)) return;
  const league = await invoke<string>("current_trade_league").catch(() => "Standard");
  const q: Record<string, unknown> = { term: x.unique ? x.name : x.name.replace(/^(Runeforged|Runemastered) /, "") };
  if (!x.unique) q.filters = { type_filters: { filters: { rarity: { option: "nonunique" } } } };
  const url = await tradeUrl(league, { label: x.name, q }, game === "Poe2");
  await invoke("open_url", { url, title: x.name, icon: x.icon }).catch(() => {});
}
const buyTip = (x: GuideGear) => `${x.name}${x.mods.length ? `\n${x.mods.join("\n")}` : ""}\n\nClick to buy it on the trade site`;

export type MenuItem = { label?: ReactNode; onClick?: () => void; on?: boolean; hint?: string; sep?: boolean; disabled?: boolean };

/** A button that opens a short list ("Switch guide ▾", "⋯"). Closes on a pick, a click elsewhere or Esc. */
export function Menu({ label, items, title, className = "" }: { label: ReactNode; items: (MenuItem | null | false | undefined)[]; title?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Near the left edge the list opens to the right, so it isn't cut off (My build's "Add a guide" card).
  const [left, setLeft] = useState(false);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); setOpen(false); } };   // (not back to the game too)
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const list = items.filter((x): x is MenuItem => !!x && (!!x.sep || !!x.label));
  if (!list.some((x) => !x.sep)) return null;
  return (
    <div className="gw-menu" ref={ref}>
      <button className={className} title={title} aria-haspopup="menu" aria-expanded={open} 
        onClick={() => { const b = ref.current?.getBoundingClientRect(), box = ref.current?.offsetParent?.getBoundingClientRect(); setLeft(!!b && b.right - 440 < Math.max(0, box?.left ?? 0)); setOpen((o) => !o); }}>{label}</button>
      {open && (
        <div className="gw-menu-pop" role="menu" style={left ? { left: 0, right: "auto" } : undefined}>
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

/** "✓ have it" on a guide's unique (25 Dec 2026): ticked on a wishlist, or unsold on Resell. */
export const isOwned = (owned: Map<string, number>, x: GuideGear) => x.unique && owned.has(x.name.toLowerCase());
export const HaveIt = () => <span className="gw-have" title="Ticked on a wishlist, or still on your Resell page">✓ have it</span>;

/** A stage's gear as pictures: the slot and the item; hovering shows what the guide says about it. */
export function GearGrid({ gear, game, now }: { gear: GuideGear[]; game: "Poe1" | "Poe2"; now?: number | null }) {
  const owned = useOwned(game === "Poe2");
  return (
    <div className="gw-gear">
      {gear.map((x, i) => (
        <div key={i} className={`gw-item buyable ${isOwned(owned, x) ? "have" : ""}`} role="button" tabIndex={0} title={buyTip(x)} aria-label={`Buy ${x.name} on the trade site`}
          onClick={() => buyGear(x, game)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); buyGear(x, game); } }}>
          <GearPic g={x} />
          <span className="gw-item-slot">{slotName(x.slot)}<GearSet mods={x.mods} />{game === "Poe2" && gearLevel(x.name) != null && <> · <LevelTag n={gearLevel(x.name)} now={now} /></>}</span>
          <span className={`gw-item-name ${rarityClass(x)}`}>{x.name}</span>
          {isOwned(owned, x) && <HaveIt />}
        </div>
      ))}
    </div>
  );
}

function GearPic({ g }: { g: GuideGear }) {
  const [broken, setBroken] = useState(false);
  return g.icon && !broken ? <img src={g.icon} alt="" onError={() => setBroken(true)} /> : <span className="gw-item-pic"><ItemIcon name={g.name} base={g.name} size={40} /></span>;
}
