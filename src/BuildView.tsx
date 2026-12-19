import GuideInWindow from "./GuideInWindow";
import { friendly } from "./errors";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import UpgradeFinder from "./UpgradeFinder";
import BestPoints from "./BestPoints";
import { ItemIcon, useIcons } from "./icons";
import TreeView from "./TreeView";
import { CRAFT_ITEM_KEY, CRAFT_PLAN_MARK } from "./Craft";

export type PobGem = { name: string; level: number; quality: number; enabled: boolean; support: boolean; colour: string };
export type PobGroup = { label: string; slot: string; enabled: boolean; gems: PobGem[] };
export type PobGear = { slot: string; rarity: string; name: string; base: string; lines: string[]; copy?: string };
/** A jewel in a tree socket (node) or in an item's abyssal socket (node null, slot "Belt Abyssal Socket 1"). */
export type PobJewel = { node: number | null; item: PobGear; notables: string[] };
/** Spectres and the Animate Guardian's gear (28 Nov). `main`: picked on a Raise Spectre gem; the rest are the build's spectre list. */
export type PobMinions = { spectres: { id: string; name: string; main: boolean }[]; spectre_gem: PobGem | null; spectre_limit: number | null;
  guardian_gem: PobGem | null; guardian_set: string; guardian: PobGear[];
  /** The guide's notes, word for word, where they name the spectres / the guardian's gear. */
  spectre_note?: string; guardian_note?: string };
export type PobStage = { title: string; tree: { version: string; nodes: number[]; url: string } | null; groups: PobGroup[]; gear: PobGear[]; jewels?: PobJewel[]; minions?: PobMinions;
  /** Parts in PoB's own Wickerman slots for this stage (29 Nov); when empty the tab shows the notes' list. */
  wickerman?: WickerPart[] };
/** alternatives: items in the PoB that no stage wears (the guide's options and upgrades). */
export type PobBuild = { class: string; ascendancy: string; level: number; stages: PobStage[]; active: number; alternatives?: PobGear[]; wickerman?: WickerPart[];
  /** The guide's notes from Path of Building, with PoB's ^x colour codes (29 Nov). */
  notes?: string };
/** A Wickerman body part (3.30) the guide's notes ask for, matched to the game's part; `name` is empty when none fits. */
export type WickerPart = { slot: string; when: string; name: string; base: string; tier: string; mods: string[]; drops: string[]; icon: string; query: unknown | null; note: string };
export type CheckNote = { kind: "bad" | "warn" | "ok"; text: string };
export type StageCheck = { title: string; level: number; level_guessed: boolean; str: number; dex: number; int: number; points: number; points_have: number;
  mana: { total: number; reserved: number; free: number; skill: string; cost: number | null } | null;
  speed: { skill: string; fires_after: number; attack_every: number; spare_pct: number } | null; notes: CheckNote[];
  /** Gear needing a higher level than the stage starts at (and a base to wear until then). */
  later?: { slot: string; level: number; instead: string | null }[] };
export type PobState = { build: PobBuild; stage: number; link: string; follow?: boolean; checks?: StageCheck[] };

/** Red count for things that won't work, yellow for later or weak, a tick when clean. */
function CheckBadge({ c }: { c: StageCheck }) {
  const bad = c.notes.filter((n) => n.kind === "bad").length, warn = c.notes.filter((n) => n.kind === "warn").length;
  if (!bad && !warn) return <span className="bv-cbadge ok" title="Nothing wrong">✓</span>;
  return <>{bad > 0 && <span className="bv-cbadge bad" title={`${bad} won't work`}>{bad}</span>}{warn > 0 && <span className="bv-cbadge warn" title={`${warn} to watch`}>{warn}</span>}</>;
}

export const RARITY: Record<string, string> = { normal: "#c8c8c8", magic: "#8888ff", rare: "#ffff77", unique: "#af6025", relic: "#82ad6a" };
const SLOT_ORDER = ["Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Ring 1", "Ring 2", "Belt",
  "Flask 1", "Flask 2", "Flask 3", "Flask 4", "Flask 5"];
const SLOT_NAME: Record<string, string> = { "Weapon 1": "Weapon", "Weapon 2": "Off hand", "Body Armour": "Body" };

/** Opens the price window for one of the build's items or gems, like Ctrl+D on it in game. */
const priceItem = (it: PobGear) => invoke("price_build_item", { text: it.copy ?? "" }).catch(() => null);
const priceGem = (g: PobGem) => invoke("price_build_item", { gem: g }).catch(() => null);

function PriceButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="bv-price" title="Price check this item (the price window, like Ctrl+D)"
      onClick={(e) => { e.stopPropagation(); onClick(); }}>Price</button>
  );
}

/** "Craft": opens the editor's Crafting page with this item, to see how to make it (uniques can't be crafted; jewels,
 *  abyss jewels and cluster jewels can). */
function CraftButton({ it }: { it: PobGear }) {
  if (it.rarity === "unique" || !it.copy || it.slot.startsWith("Flask") || /Timeless|Prismatic Jewel/.test(it.base)) return null;
  return (
    <button className="bv-price" title="How to craft this item (opens the Crafting page with it)"
      onClick={(e) => { e.stopPropagation(); try { localStorage.setItem(CRAFT_ITEM_KEY, CRAFT_PLAN_MARK + (it.copy ?? "")); } catch { /* not passed */ } invoke("open_editor", { tab: "craft" }); }}>Craft</button>
  );
}

type BuyResult = { total: number; of: number; need: number; level?: number | null; any_level?: boolean; base_level?: number | null; swapped?: string | null };

/** "Buy": opens the trade site in your browser, searching for an item with the mods PoB lists. */
type BaseResult = { total: number; ilvl: number; notables: [string, number][] };

/** "Buy base" on a cluster jewel: the base to craft it on, with the item level its notables need. Often 1c against
 *  a finished jewel's price (guides say: reforge at the Harvest bench rather than buy exact jewels). */
function BuyBaseButton({ it }: { it: PobGear }) {
  const [state, setState] = useState<"idle" | "busy" | BaseResult | string>("idle");
  const go = (e: { stopPropagation(): void }) => {
    e.stopPropagation();
    setState("busy");
    invoke<BaseResult>("buy_base_item", { text: it.copy }).then(setState).catch((err) => setState(friendly(err)));
  };
  const r = typeof state === "object" ? state : null;
  const need = r?.notables.filter(([, l]) => l === r.ilvl).map(([n]) => n) ?? [];
  const note = r ? `${r.total} bases · item level ${r.ilvl}+${need.length && r.ilvl > 1 ? ` (${need.join(", ")})` : ""}` : typeof state === "string" && state !== "idle" && state !== "busy" ? state : "";
  return (
    <>
      {note && <span className={`bv-buynote small ${typeof state === "string" ? "bad" : ""}`} title={r ? r.notables.map(([n, l]) => `${n}: item level ${l}+`).join("\n") : note}>{note}</span>}
      <button className="bv-price bv-buybase" disabled={state === "busy"}
        title={"Search the trade site for the empty base to craft this on: same passive count and enchant, item level high\n" +
          "enough for its notables to roll (from the game's data, checked against poedb), cheapest first"}
        onClick={go}>{state === "busy" ? "Searching…" : "Buy base"}</button>
    </>
  );
}

export function BuyButton({ it, stage }: { it: PobGear; stage?: string }) {
  const [state, setState] = useState<"idle" | "busy" | BuyResult | string>("idle");
  const go = (e: { stopPropagation(): void }) => {
    e.stopPropagation();
    setState("busy");
    invoke<BuyResult | null>("buy_build_item", { text: it.copy, stage: stage ?? null }).then((r) => setState(r ?? "No answer from the trade site")).catch((err) => setState(String(err)));
  };
  const note = typeof state === "object" && state
    ? `${state.total} for sale${state.need < state.of ? ` · any ${state.need} of ${state.of} mods` : ""}${state.swapped ? ` · as ${state.swapped} (${it.base} needs level ${state.base_level})` : ""}${state.base_level && !state.swapped ? ` · this base needs level ${state.base_level}` : state.any_level ? ` · none you can wear at level ${state.level}, showing all` : state.level ? ` · wearable at level ${state.level}` : ""}`
    : state !== "idle" && state !== "busy" ? state : "";
  return (
    <>
      {note && <span className={`bv-buynote small ${typeof state === "string" ? "bad" : ""}`} title={note}>{note}</span>}
      <button className="bv-price bv-buy" disabled={state === "busy"}
        title={"Search the trade site for this item with the mods your build lists (totals for life and resistances,\n" +
          "10% under PoB's numbers, crafted mods left out) and open it in your browser"}
        onClick={go}>{state === "busy" ? "Searching…" : "Buy"}</button>
    </>
  );
}

/** The Wickerman tab (28 Nov, he asked: "we dont have wickerman parts on our PoB for the luminary"): the guide's parts
 *  under its own headings (Head, Arm, Torso, Leg), each with its picture, the version to look for, its mod, who drops
 *  it and Buy. The guide's own lines are under each, since it sometimes says more ("When you go melding"). */
function WickerList({ parts, fromSlots, have, onHave }: { parts: WickerPart[]; fromSlots: boolean; have: Set<string>; onHave: (k: string) => void }) {
  const heads: string[] = [];
  for (const p of parts) if (!heads.includes(p.slot)) heads.push(p.slot);
  const nice = (h: string) => h.charAt(0).toUpperCase() + h.slice(1).toLowerCase();
  return (
    <div className="bv-wicker">
      <div className="bv-ownerhead"><span className="muted small">
        {fromSlots ? "Body parts this stage has in Path of Building's Wickerman slots." : "Body parts the guide's notes ask for."} Bosses drop them; take one to the Wickerman in town or your hideout to attach it.
        Lesser and Greater are the weaker and stronger versions of a part.</span></div>
      {heads.map((h) => (
        <div key={h} className="bv-wgroup">
          <div className="bv-subhead">{nice(h)}</div>
          {parts.filter((p) => p.slot === h).map((p, i) => {
            const k = "wick|" + (p.name || p.note);
            return (
              <div key={i} className={`bv-wpart ${have.has(k) ? "got" : ""}`}>
                <input type="checkbox" className="bv-have" checked={have.has(k)} title="I have this" onChange={() => onHave(k)} />
                <div className="bv-wpic">{p.icon && <img src={p.icon} alt="" width={40} height={40} loading="lazy" />}</div>
                <div className="bv-wbody">
                  <div className="bv-wname">
                    {p.name ? <b>{p.name}</b> : <b className="muted">No part matched</b>}
                    {p.when && <span className="bv-wwhen">{p.when}</span>}
                  </div>
                  {p.mods.map((m) => <div key={m} className="bv-wmod">{m}</div>)}
                  {p.drops.length > 0 && <div className="muted small">Drops from: {p.drops.join(" · ")}</div>}
                  {p.note && <div className="bv-wnote small" title="Word for word from the guide's notes in Path of Building">{p.note.split("\n").map((l, j) => <div key={j}>{l}</div>)}</div>}
                </div>
                {p.query != null && <WickerBuy query={p.query} />}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** The guide's notes as PoB shows them (29 Nov, so a guide's progression can be read in the app): PoB's ^xRRGGBB
 *  colours, and a tick box on every "[ ]" line (kept with the other have-ticks). */
function GuideNotes({ notes, have, onHave }: { notes: string; have: Set<string>; onHave: (k: string) => void }) {
  const coloured = (line: string) => {
    const out: ReactNode[] = [];
    let colour: string | undefined;
    let i = 0;
    for (const part of line.split(/(\^x[0-9A-Fa-f]{6}|\^[0-9])/)) {
      if (/^\^x[0-9A-Fa-f]{6}$/.test(part)) { colour = "#" + part.slice(2); continue; }
      if (/^\^[0-9]$/.test(part)) { colour = undefined; continue; }
      if (part) out.push(<span key={i++} style={colour ? { color: colour } : undefined}>{part}</span>);
    }
    return out;
  };
  return (
    <div className="bv-guide">
      {notes.split("\n").map((raw, i) => {
        const line = raw.replace(/\t/g, "    ").replace(/\s+$/, "");
        const m = line.match(/^(\s*)\[ \]\s*(.*)$/);
        if (m) {
          const k = "guide|" + m[2];
          return <label key={i} className={`bv-gline bv-gtick ${have.has(k) ? "got" : ""}`} style={{ paddingLeft: m[1].length * 6 }}>
            <input type="checkbox" checked={have.has(k)} onChange={() => onHave(k)} /> <span>{coloured(m[2])}</span></label>;
        }
        return <div key={i} className="bv-gline">{line ? coloured(line) : " "}</div>;
      })}
    </div>
  );
}

function WickerBuy({ query }: { query: unknown }) {
  const [state, setState] = useState<"idle" | "busy" | number | string>("idle");
  const go = () => { setState("busy"); invoke<number>("buy_wicker_part", { query }).then(setState).catch((e) => setState(String(e))); };
  return (
    <div className="bv-wbuy">
      <button className="bv-price bv-buy" disabled={state === "busy"} title="Search the trade site for this part and version, instant buyout, cheapest first, and open it in your browser"
        onClick={go}>{state === "busy" ? "Searching…" : "Buy"}</button>
      {typeof state === "number" && <span className="muted small">{state} for sale</span>}
      {typeof state === "string" && state !== "idle" && state !== "busy" && <span className="bad small">{state}</span>}
    </div>
  );
}

type Checked = { name: string; build: string; price: string; seller: string; on_main: number; main_supports: string[]; others: string[] };
type MercBuy = { total: number; need: number; greater: boolean; skill: string; supports: string[]; good: Checked[]; looked: number; all_url: string; query: unknown };
/** A Mercenary stage's first row: Mercenary Warrants with the same main attack and supports (28 Nov). The trade site
 *  can't tell which skill a support is on, so the app reads the cheapest ones and lists only those with the supports
 *  on the main attack itself, each with its own Buy (3 Dec). */
function MercRow({ groups }: { groups: PobGroup[] }) {
  const [state, setState] = useState<"idle" | "busy" | MercBuy | string>("idle");
  const buy = () => {
    setState("busy");
    invoke<MercBuy>("buy_build_merc", { groups }).then(setState).catch((err) => setState(String(err)));
  };
  const note = typeof state === "object"
    ? `${state.good.length ? `${state.good.length} good` : "none good"} of the cheapest ${state.looked} · ${state.need < state.supports.length ? `${state.need} of its ${state.supports.length} supports` : "all its supports"}${state.greater ? " as Greater" : ", any tier"} on ${state.skill}`
    : state !== "idle" && state !== "busy" ? state : "";
  const main = groups.find((g) => g.enabled && g.gems.some((x) => !x.support))?.gems.find((x) => !x.support);
  return (
    <li>
      <div className="bv-item">
        <span className="bv-slot muted small">Mercenary</span>
        <ItemIcon name={null} base="Mercenary Warrant" size={26} />
        <span className="bv-iname">
          <span>A Mercenary like this</span>
          <span className="muted small"> {typeof state === "object" ? `${state.skill} with ${state.supports.join(", ")}` : `its main attack${main ? ` (${main.name})` : ""} and supports`}</span>
        </span>
        {note && <span className={`bv-buynote small ${typeof state === "string" ? "bad" : ""}`} title={note}>{note}</span>}
        <button className="bv-price bv-buy" disabled={state === "busy"}
          title={"Find instant-buyout Mercenary Warrants with this main attack and its supports as Greater (Tier 3), no Wild Strike\nor second main attack (and no Pierce on Frost Blades), cheapest first. The trade site can't tell which skill a support\nis on, so the app reads the cheapest 40 and lists only the ones with the supports on the main attack itself."}
          onClick={buy}>{state === "busy" ? "Checking…" : "Buy"}</button>
        <PriceButton onClick={() => invoke("price_build_merc", { groups }).catch(() => null)} />
      </div>
      {typeof state === "object" && <div className="bv-merc-list">
        {state.good.map((c, i) => (
          <div key={i} className="bv-merc-good">
            <span className="bv-merc-price">{c.price}</span>
            <span className="bv-merc-main">
              <b>{c.name}</b> <span className="muted small">{c.build}</span>
              <div className="small">{state.skill}: {c.main_supports.join(", ")}</div>
              <div className="muted small">Also: {c.others.join(", ")}</div>
            </span>
            <MercSellerBuy query={state.query} seller={c.seller} />
          </div>
        ))}
        {!state.good.length && <div className="muted small">None of the cheapest {state.looked} have {state.need < state.supports.length ? "enough of" : "all"} its supports on {state.skill} itself: on most they sit on another skill.</div>}
        <button className="link small" onClick={() => invoke("open_url", { url: state.all_url }).catch(() => {})}>All {state.total} on the trade site (not checked) ↗</button>
      </div>}
    </li>
  );
}

/** Buy on one checked warrant: the trade site with only that seller's matching warrants. */
function MercSellerBuy({ query, seller }: { query: unknown; seller: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return <span className="bv-wbuy">
    <button className="bv-price bv-buy" disabled={busy} title="Open the trade site with this seller's warrants from the same search"
      onClick={() => { setBusy(true); setErr(""); invoke("buy_merc_from", { query, seller }).catch((e) => setErr(String(e))).finally(() => setBusy(false)); }}>
      {busy ? "Opening…" : "Buy ↗"}</button>
    {err && <span className="bad small">{err}</span>}
  </span>;
}

/** The gem's picture from the game (its colour dot when there's none). */
function GemPic({ g }: { g: PobGem }) {
  const icons = useIcons();
  const url = icons[g.name] || icons[`${g.name} Support`];
  return url ? <img className="gem-pic" src={url} alt="" width={18} height={18} loading="lazy" /> : <span className="gem-dot" />;
}

/** PoB's look: socket colours and supports a little smaller. Click = price check. */
function GemPill({ g, main, fresh }: { g: PobGem; main: boolean; fresh?: boolean }) {
  return (
    <span onClick={() => priceGem(g)} className={`gem gem-${g.colour} ${g.support ? "sup" : ""} ${main ? "main" : ""} ${g.enabled ? "" : "off"} ${fresh ? "fresh" : ""}`}
      title={`${g.name} · level ${g.level}${g.quality ? ` · ${g.quality}% quality` : ""}${g.enabled ? "" : " (switched off in PoB)"}\nClick to price check`}>
      <GemPic g={g} />{g.name}
      {(g.level > 1 || g.quality > 0) && <span className="gem-lvl">{g.level}{g.quality ? `/${g.quality}` : ""}</span>}
    </span>
  );
}

/** The item's sockets as PoB has them ("Sockets: R-G-B B"): coloured dots, linked ones joined by a bar. */
/** Everything PoB shows on an item, in PoB's order and colours: enchants, implicits (corruption implicits like
 *  "Corrupted Blood cannot be inflicted on you" included), mods, crafted / fractured marked, and Corrupted in red.
 *  29 Nov he said: "everything PoB shows is important for our build app to show". Read from the game-style copy,
 *  which keeps implicits apart; PoB's own lines are the fallback. */
function ItemMods({ it }: { it: PobGear }) {
  type Row = { text: string; kind: string };
  const sections: Row[][] = [];
  if (it.copy) {
    const parts = it.copy.trim().split("\n--------\n").slice(1);
    for (const p of parts) {
      const rows = p.split("\n").filter((l) => l.trim()).map((l): Row => {
        const m = l.match(/^(.*) \((implicit|enchant|crafted|fractured)\)$/);
        if (m) return { text: m[1], kind: m[2] };
        if (l === "Corrupted" || l === "Mirrored" || l === "Split") return { text: l, kind: "corrupted" };
        if (/^(Item Level|Quality|Limited to|Radius|Sockets): /.test(l) || / Item$/.test(l)) return { text: l, kind: "prop" };
        return { text: l, kind: "explicit" };
      });
      const kept = rows.filter((r) => !r.text.startsWith("Sockets: ")); // the socket strip shows them
      const last = sections[sections.length - 1];
      // Quality, item level, "Limited to"… in one block, like PoB's top lines.
      if (kept.length && kept.every((r) => r.kind === "prop") && last?.every((r) => r.kind === "prop")) last.push(...kept);
      else if (kept.length) sections.push(kept);
    }
  } else if (it.lines.length) sections.push(it.lines.map((text) => ({ text, kind: "explicit" })));
  if (sections.length === 0) return null;
  return (
    <div className="bv-mods" onClick={(e) => e.stopPropagation()}>
      {sections.map((rows, i) => (
        <div key={i} className="bv-mods-sec">
          {rows.map((r, k) => <div key={k} className={`bv-mod ${r.kind}`} title={r.kind === "implicit" ? "Implicit" : r.kind === "enchant" ? "Enchant" : r.kind === "crafted" ? "Crafted at the bench" : r.kind === "fractured" ? "Fractured (can't be changed)" : undefined}>{r.text}</div>)}
        </div>
      ))}
    </div>
  );
}

function SocketStrip({ it }: { it: PobGear }) {
  const line = (it.copy ?? "").split("\n").concat(it.lines).find((l) => l.startsWith("Sockets: "));
  if (!line) return null;
  const groups = line.slice(9).trim().split(/\s+/).map((g) => g.split("-").filter(Boolean));
  return (
    <span className="bv-sockets" title={`Sockets: ${line.slice(9).trim()}`}>
      {groups.map((g, i) => (
        <span key={i} className="bv-link">
          {g.map((c, j) => <span key={j} className={`bv-sock sock-${c.toLowerCase()}`} />)}
        </span>
      ))}
    </span>
  );
}

/** What's new on the tree at this stage compared with the one before. */
function treeChange(stages: PobStage[], i: number) {
  const cur = stages[i]?.tree?.nodes ?? [];
  const prev = new Set(stages[i - 1]?.tree?.nodes ?? []);
  const added = cur.filter((n) => !prev.has(n)).length;
  const removed = (stages[i - 1]?.tree?.nodes ?? []).filter((n) => !cur.includes(n)).length;
  return { total: cur.length, added, removed };
}

/** Gear checklist: the build's items you already have, ticked by hand. Kept in this PC's app storage, shared by the
 *  F6 window and My build (a tick in one shows in the other). One key per item: slot, name and base, so the same item
 *  stays ticked in every stage that uses it. */
const HAVE_KEY = "build.have";
const haveKey = (it: PobGear) => `${it.slot}|${it.name}|${it.base}`;
function readHave(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(HAVE_KEY) || "[]")); } catch { return new Set(); }
}
function useHave() {
  const [have, setHave] = useState<Set<string>>(readHave);
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === HAVE_KEY) setHave(readHave()); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);
  const toggle = (k: string) => {
    const next = new Set(readHave());
    if (next.has(k)) next.delete(k); else next.add(k);
    try { localStorage.setItem(HAVE_KEY, JSON.stringify([...next])); } catch { /* not kept */ }
    setHave(next);
  };
  return [have, toggle] as const;
}

/** "Have 4 of 11 · hide what I have" over the gear and jewel lists. */
function HaveBar({ n, of, hide, setHide }: { n: number; of: number; hide: boolean; setHide: (b: boolean) => void }) {
  if (of === 0) return null;
  return (
    <li className="bv-havebar small">
      <span><b>Have {n} of {of}</b>{n === of ? " · all done" : <span className="muted"> · tick items as you get them</span>}</span>
      <label><input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} /> hide what I have</label>
    </li>
  );
}

/** Where each slot sits on the game's character screen (grid column / row, spans). 28 Nov: he picked this look ("F")
 *  so the gear shows as item pictures and it's clear which gems go in which item. */
const DOLL: Record<string, [number, number, number, number]> = {
  "Weapon 1": [1, 1, 1, 3], "Helmet": [3, 1, 1, 1], "Amulet": [4, 1, 1, 1], "Weapon 2": [5, 1, 1, 3],
  "Ring 1": [2, 2, 1, 1], "Body Armour": [3, 2, 1, 2], "Ring 2": [4, 2, 1, 1],
  "Gloves": [2, 3, 1, 1], "Boots": [4, 3, 1, 1], "Belt": [3, 4, 1, 1],
};
const FLASKS = ["Flask 1", "Flask 2", "Flask 3", "Flask 4", "Flask 5"];
export const slotName = (slot: string) => SLOT_NAME[slot] ?? slot;
const itemClass = (it: PobGear) => (it.copy ?? "").match(/^Item Class: (.+)$/m)?.[1]?.trim() ?? "";

/** The gear as the game's character screen: item pictures in their places, flasks under them. Click one to see it on the
 *  right: its sockets, the gems that go in it (each linked group on its own line), and Buy / Price / Craft. */
function GearDoll({ gear, groups, stage, have, onHave, later, newGems, empty }: {
  gear: PobGear[]; groups: PobGroup[]; stage: string; have: Set<string>; onHave: (it: PobGear) => void;
  later?: StageCheck["later"]; newGems: string[]; empty: string;
}) {
  const bySlot = new Map(gear.map((g) => [g.slot, g]));
  const others = gear.filter((g) => !DOLL[g.slot] && !FLASKS.includes(g.slot));
  const first = gear.find((g) => groups.some((x) => x.slot === g.slot)) ?? gear[0];
  const [pick, setPick] = useState<string | null>(null);
  const sel = bySlot.get(pick ?? "") ?? first;
  if (gear.length === 0) return <div className="empty">{empty}</div>;
  const gemsIn = (slot: string) => groups.filter((g) => g.slot === slot);
  const cell = (slot: string, style?: CSSProperties) => {
    const it = bySlot.get(slot);
    const n = gemsIn(slot).reduce((a, g) => a + g.gems.length, 0);
    return (
      <button key={slot} style={style} className={`doll-cell ${it ? "" : "none"} ${it && sel?.slot === slot ? "on" : ""} ${it && have.has(haveKey(it)) ? "got" : ""}`}
        title={it ? `${slotName(slot)}: ${it.name}${it.base !== it.name ? ` (${it.base})` : ""}${n ? `\n${n} gems in it` : ""}` : `${slotName(slot)}: nothing in this stage`}
        onClick={() => it && setPick(slot)}>
        {it ? <><ItemIcon name={it.rarity === "unique" ? it.name : null} base={it.base} size={slot.startsWith("Flask") ? 34 : 44} />
          {n > 0 && <span className="doll-n">{n}</span>}
          {have.has(haveKey(it)) && <span className="doll-got">✓</span>}</>
          : <span className="doll-slot">{slotName(slot)}</span>}
      </button>
    );
  };
  const l = sel && later?.find((x) => x.slot === sel.slot);
  const selGroups = sel ? gemsIn(sel.slot) : [];
  return (
    <div className="doll-wrap">
      <div className="doll-left">
        <div className="doll">
          {Object.entries(DOLL).map(([slot, [c, r, w, h]]) => cell(slot, { gridColumn: `${c} / span ${w}`, gridRow: `${r} / span ${h}` }))}
        </div>
        {FLASKS.some((f) => bySlot.has(f)) && <div className="doll-flasks">{FLASKS.map((f) => cell(f))}</div>}
        {others.length > 0 && <div className="doll-flasks">{others.map((g) => cell(g.slot))}</div>}
      </div>
      {sel && (
        <div className="doll-detail">
          <div className="doll-head">
            <ItemIcon name={sel.rarity === "unique" ? sel.name : null} base={sel.base} size={52} />
            <div className="doll-title">
              <span className="muted small">{slotName(sel.slot)}</span>
              <b style={{ color: RARITY[sel.rarity] ?? "#ccc" }}>{sel.name}</b>
              {sel.base !== sel.name && <span className="muted small">{sel.base}</span>}
              {l && <span className="bv-later">needs level {l.level}{l.instead ? ` · wear ${l.instead} until then` : ""}</span>}
            </div>
            <label className="doll-have" title="Tick it when you have it"><input type="checkbox" className="bv-have" checked={have.has(haveKey(sel))} onChange={() => onHave(sel)} /> have it</label>
          </div>
          <div className="bv-item doll-buttons">
            <SocketStrip it={sel} />
            <CraftButton it={sel} />
            {sel.copy && <BuyButton it={sel} stage={stage} />}
            {sel.copy && <PriceButton onClick={() => priceItem(sel)} />}
          </div>
          {selGroups.length > 0 ? (
            <div className="doll-gems">
              <div className="muted small">Gems in this {slotName(sel.slot).toLowerCase()}{selGroups.length > 1 ? " (each line is linked together)" : ""}</div>
              {selGroups.map((g, i) => (
                <div key={i} className={`bv-group ${g.enabled ? "" : "off"}`}>
                  {g.label && <div className="bv-glabel">{g.label}</div>}
                  {/* What you socket in game: a gem PoB lists twice (Shayd's boots: one Raise Spectre per support spectre,
                      only so PoB counts both) is one gem. 4 Dec: "show the player what we need, not what pob calcs are doing". */}
                  <div className="bv-gems">{g.gems.filter((x, j) => g.gems.findIndex((y) => y.name === x.name) === j)
                    .map((x, j) => <GemPill key={j} g={x} main={!x.support && j === 0} fresh={newGems.includes(x.name)} />)}</div>
                </div>
              ))}
            </div>
          ) : !sel.slot.startsWith("Flask") && <div className="muted small doll-gems">No gems in this one.</div>}
          <ItemMods it={sel} />
        </div>
      )}
    </div>
  );
}

/** The guide's spare items (in its PoB, worn in no stage), grouped by kind, doubles counted once, and ones this stage
 *  already wears left out. 28 Nov: "the alternatives make no sense sometimes, or have no explanation". */
function spareGroups(alts: PobGear[], worn: PobGear[]) {
  const wornNames = new Set(worn.map((g) => g.name));
  const out = new Map<string, { it: PobGear; n: number }[]>();
  for (const it of alts) {
    if (wornNames.has(it.name) && it.rarity === "unique") continue;
    const cls = itemClass(it) || "Other";
    const list = out.get(cls) ?? [];
    const same = list.find((x) => x.it.name === it.name && x.it.base === it.base);
    if (same) same.n++; else list.push({ it, n: 1 });
    out.set(cls, list);
  }
  return [...out.entries()].map(([cls, items]) => {
    // What it would replace: the worn item of the same kind.
    const names = [...new Set(worn.filter((g) => itemClass(g) === cls).map((g) => g.name))];
    const instead = names.length === 1 ? `instead of your ${names[0]}` : names.length > 1 ? `instead of one of your ${cls.toLowerCase()}` : "";
    return { cls, items, instead };
  });
}

export default function BuildView({ compact = false }: { compact?: boolean }) {
  const [have, toggleHave] = useHave();
  const [hideHave, setHideHave] = useState(() => { try { return localStorage.getItem("build.hideHave") === "1"; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem("build.hideHave", hideHave ? "1" : "0"); } catch { /* not kept */ } }, [hideHave]);
  const [st, setSt] = useState<PobState | null>(null);
  // A jewel picked in the list (shown on the tree) or on the tree (opened in the list).
  const [jewelNode, setJewelNode] = useState<number | null>(null);
  // Best points: a passive picked there, with the points on the way, ringed on the tree.
  const [marks, setMarks] = useState<number[]>([]);
  // Gems live under their item on the Gear tab now (21 Nov): an old "gems" choice opens Gear.
  const [view, setView] = useState<"gear" | "jewels" | "tree" | "best" | "check" | "upgrades" | "guide">(() => {
    try {
      const v = localStorage.getItem("build.view");
      return v === "jewels" || v === "tree" || v === "best" || v === "check" || v === "upgrades" || v === "guide" ? v : "gear";
    } catch { return "gear"; }
  });
  const [openItem, setOpenItem] = useState<string | null>(null);
  // Who wears the gear shown: you, your Mercenary, the Animate Guardian, or the spectres (28 Nov, he asked for a section each).
  const [owner, setOwner] = useState<"you" | "merc" | "guardian" | "spectres" | "wicker">("you");
  const [mercPick, setMercPick] = useState<number | null>(null);
  const [spareOpen, setSpareOpen] = useState(false);
  // In the overlay (F6) the page never scrolls: the tree fills the space under the tabs and
  // lists scroll inside their own panel. This is that panel's height.
  const panel = useRef<HTMLDivElement | null>(null);
  const [panelH, setPanelH] = useState(0);
  useEffect(() => {
    const el = panel.current;
    if (!compact || !el) return;
    const ro = new ResizeObserver(() => setPanelH(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  });
  useEffect(() => {
    // The game's passive tree key opened the overlay: show the tree.
    const t = listen("build-tree", () => setView("tree"));
    return () => { t.then((f) => f()); };
  }, []);

  // Follow the game first (moves to your act's stage if that's on), then show.
  const load = () => invoke("pob_follow_now").catch(() => null)
    .then(() => invoke<PobState | null>("pob_get")).then(setSt).catch(() => setSt(null));
  useEffect(() => {
    load();
    const every = window.setInterval(load, 30000);
    const a = listen("pob-stage", () => load());
    const b = listen("build-shown", () => load());
    const c = listen("pob-imported", () => load());
    return () => { window.clearInterval(every); a.then((f) => f()); b.then((f) => f()); c.then((f) => f()); };
  }, []);
  useEffect(() => { try { localStorage.setItem("build.view", view); } catch { /* not kept */ } }, [view]);

  // F6 with no Path of Building build: your guide if you added one.
  if (!st) return compact
    ? <GuideInWindow empty={<div className="empty">No build yet. Paste your Path of Building link, or add a Mobalytics guide, on the My build page.<br />
        <button className="primary empty-go" onClick={() => invoke("open_editor", { tab: "build" })}>Open My build</button></div>} />
    : <div className="empty">No build yet. Paste your Path of Building link in the box above.</div>;
  const { build, stage } = st;
  const s = build.stages[stage];
  const setStage = (i: number) => { setSt({ ...st, stage: i, follow: false }); invoke("pob_set_stage", { stage: i }); };
  const setFollow = (on: boolean) => { setSt({ ...st, follow: on }); invoke("pob_set_follow", { on }).then(load); };
  // Gems you didn't have in the stage before: what to buy or swap in now.
  const before = new Set((build.stages[stage - 1]?.groups ?? []).flatMap((g) => g.gems.map((x) => x.name)));
  const newGems = stage > 0 ? [...new Set(s.groups.flatMap((g) => g.gems.filter((x) => x.enabled).map((x) => x.name)))].filter((n) => !before.has(n)) : [];
  const change = treeChange(build.stages, stage);
  const checks = st.checks ?? [];
  const chk = checks[stage];
  const sorted = [...s.gear].sort((a, b) => (SLOT_ORDER.indexOf(a.slot) + 99) % 99 - (SLOT_ORDER.indexOf(b.slot) + 99) % 99);
  const gear = sorted.filter((g) => !g.slot.startsWith("Flask"));
  const flasks = sorted.filter((g) => g.slot.startsWith("Flask"));
  const jewels = s.jewels ?? [];
  const jewelWhere = (j: PobJewel) => j.node != null ? "Tree socket" : j.item.slot.replace(" Abyssal Socket ", " · abyssal socket ");
  const haveBox = (it: PobGear) => (
    <input type="checkbox" className="bv-have" checked={have.has(haveKey(it))} title="I have this"
      onClick={(e) => e.stopPropagation()} onChange={() => toggleHave(haveKey(it))} />
  );
  const shown = (it: PobGear) => !(hideHave && have.has(haveKey(it)));
  // Gem groups by the item they're socketed in; the rest (no item set in PoB, or an item this stage doesn't have)
  // go under "Other gems".
  const slots = new Set(s.gear.map((g) => g.slot));
  const groupsIn = (slot: string) => s.groups.filter((g) => g.slot === slot);
  const otherGroups = s.groups.filter((g) => !slots.has(g.slot));
  const groupView = (g: PobGroup, i: number, withSlot: boolean) => (
    <div key={i} className={`bv-group ${g.enabled ? "" : "off"}`}>
      {(g.label || (withSlot && g.slot)) && <div className="bv-glabel">{g.label}{g.label && withSlot && g.slot ? " · " : ""}
        {withSlot && <span className="muted">{g.slot}</span>}</div>}
      <div className="bv-gems">{g.gems.map((x, j) => <GemPill key={j} g={x} main={!x.support && j === 0} fresh={newGems.includes(x.name)} />)}</div>
    </div>
  );
  const itemRow = (it: PobGear, key: string, where: string) => {
    const groups = groupsIn(it.slot);
    return (
      <li key={key} className={have.has(haveKey(it)) ? "got" : ""} onClick={() => setOpenItem(openItem === key ? null : key)}>
        <div className="bv-item">
          {haveBox(it)}
          <span className="bv-slot muted small">{where}</span>
          <ItemIcon name={it.rarity === "unique" ? it.name : null} base={it.base} size={26} />
          <span className="bv-iname">
            <span style={{ color: RARITY[it.rarity] ?? "#ccc" }}>{it.name}</span>
            {it.base !== it.name && <span className="muted small"> {it.base}</span>}
            {(() => {
              // Needs a higher level than this stage starts at (his level 68 swap's Torturer's Mask needs 84).
              const l = chk?.later?.find((x) => x.slot === it.slot);
              return l && <span className="bv-later" title={l.instead ? `Buy searches ${l.instead} with the same mods, wearable at level ${chk!.level}` : `Wait until level ${l.level}, or use what you have`}>
                needs level {l.level}{l.instead ? ` · wear ${l.instead} until then` : ""}</span>;
            })()}
          </span>
          <SocketStrip it={it} />
          <CraftButton it={it} />
          {it.copy && <BuyButton it={it} stage={s.title} />}
          {it.copy && <PriceButton onClick={() => priceItem(it)} />}
        </div>
        {groups.length > 0 && <div className="bv-ingems" onClick={(e) => e.stopPropagation()}>{groups.map((g, i) => groupView(g, i, false))}</div>}
        <ItemMods it={it} />
      </li>
    );
  };

  return (
    <div className={`buildview ${compact ? "compact" : ""}`}>
      <div className="bv-head">
        <span className="bv-who">{build.ascendancy || build.class} <span className="muted small">level {build.level} in PoB</span></span>
        <span className="bv-stage">
          <button className="link" disabled={stage === 0} onClick={() => setStage(stage - 1)} title="Previous stage">‹</button>
          <select value={stage} onChange={(e) => setStage(+e.target.value)}>
            {build.stages.map((x, i) => <option key={i} value={i}>{x.title}</option>)}
          </select>
          <button className="link" disabled={stage >= build.stages.length - 1} onClick={() => setStage(stage + 1)} title="Next stage">›</button>
          <label className="bv-follow" title="Pick the stage from the act you're in (from the game's log)">
            <input type="checkbox" checked={st.follow ?? true} onChange={(e) => setFollow(e.target.checked)} /> follow my game
          </label>
        </span>
      </div>
      <div className="bv-tabs">
        {(["gear", "jewels", "tree", "best", "check", "upgrades", "guide"] as const).filter((v) => ((v !== "upgrades" && v !== "best") || !compact) && (v !== "guide" || !!build.notes?.trim())).map((v) => (
          <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>{{ gear: "Gear and gems", jewels: `Jewels${jewels.length ? ` (${jewels.length})` : ""}`, tree: "Tree", best: "Best points",
            check: <>Check{chk && <CheckBadge c={chk} />}</>, upgrades: "Upgrades", guide: "Guide" }[v]}</button>
        ))}
      </div>

      <div className="bv-panel" ref={panel}>
      {view === "gear" && (() => {
        // Mercenary stages ("Mercenary: at the swap"): the one named most like this stage, unless one was picked.
        const mercs = build.stages.map((x, i) => ({ x, i })).filter(({ x }) => /mercenar/i.test(x.title));
        const isMerc = /mercenar/i.test(s.title);
        const words = (x: string) => new Set(x.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && w !== "mercenary" && w !== "level"));
        const mine = words(s.title);
        const guess = isMerc ? stage : [...mercs].sort((a, b) => [...words(b.x.title)].filter((w) => mine.has(w)).length - [...words(a.x.title)].filter((w) => mine.has(w)).length)[0]?.i;
        const mi = mercPick != null && mercs.some((m) => m.i === mercPick) ? mercPick : guess;
        const merc = mi != null ? build.stages[mi] : null;
        const m = s.minions;
        const wick = s.wickerman?.length ? s.wickerman : (build.wickerman ?? []);
        const tabs = [
          { k: "you" as const, label: isMerc ? "This stage" : "You", show: true },
          { k: "merc" as const, label: "Mercenary", show: !isMerc && mercs.length > 0 },
          { k: "guardian" as const, label: "Animate Guardian", show: !!m?.guardian_gem },
          { k: "spectres" as const, label: `Spectres${m?.spectre_limit ? ` ×${m.spectre_limit}` : ""}`, show: !!m?.spectre_gem },
          { k: "wicker" as const, label: "Wickerman", show: !isMerc && wick.length > 0 },
        ].filter((x) => x.show);
        const who = tabs.some((x) => x.k === owner) ? owner : "you";
        const spares = spareGroups((build.alternatives ?? []).filter(shown), s.gear);
        const spareN = spares.reduce((a, g) => a + g.items.length, 0);
        return (
          <div className="bv-gearv">
            {newGems.length > 0 && who === "you" && <div className="bv-newgems"><b>New gems this stage:</b> {newGems.join(" · ")}</div>}
            {tabs.length > 1 && (
              <div className="bv-owners">
                {tabs.map((x) => <button key={x.k} className={who === x.k ? "on" : ""} onClick={() => setOwner(x.k)}>{x.label}</button>)}
                <span className="muted small bv-havecount">{who === "wicker"
                  ? <>Have {wick.filter((p) => have.has("wick|" + (p.name || p.note))).length} of {wick.length}</>
                  : <>Have {sorted.filter((it) => have.has(haveKey(it))).length} of {sorted.length}</>}</span>
              </div>
            )}
            {who === "you" && <>
              {isMerc && s.groups.length > 0 && <ul className="bv-gear"><MercRow groups={s.groups} /></ul>}
              <GearDoll key={"you" + stage} gear={s.gear} groups={s.groups} stage={s.title} have={have} onHave={(it) => toggleHave(haveKey(it))}
                later={chk?.later} newGems={newGems} empty="No gear set for this stage." />
              {otherGroups.length > 0 && <><div className="bv-subhead">Gems not in an item</div><div className="bv-othergems">{otherGroups.map((g, i) => groupView(g, i, true))}</div></>}
            </>}
            {who === "merc" && merc && <>
              <div className="bv-ownerhead">
                {mercs.length > 1 ? <select value={mi ?? undefined} onChange={(e) => setMercPick(+e.target.value)}>
                  {mercs.map(({ x, i }) => <option key={i} value={i}>{x.title}</option>)}</select> : <b>{merc.title}</b>}
                <span className="muted small">Your Mercenary's gear and skills from the guide</span>
              </div>
              {merc.groups.length > 0 && <ul className="bv-gear"><MercRow groups={merc.groups} /></ul>}
              <GearDoll key={"merc" + mi} gear={merc.gear} groups={merc.groups} stage={merc.title} have={have} onHave={(it) => toggleHave(haveKey(it))}
                newGems={[]} empty="The guide gives no gear for the Mercenary here." />
              {merc.groups.some((g) => !merc.gear.some((it) => it.slot === g.slot)) && <>
                <div className="bv-subhead">Its skills</div>
                <div className="bv-othergems">{merc.groups.filter((g) => !merc.gear.some((it) => it.slot === g.slot)).map((g, i) => groupView(g, i, false))}</div>
              </>}
            </>}
            {who === "guardian" && m && <>
              <div className="bv-ownerhead">
                {m.guardian_gem && <GemPill g={m.guardian_gem} main={true} />}
                <span className="muted small">{!m.guardian.length ? "The guide doesn't give the Animate Guardian any gear." : m.guardian_set === "the guide's notes"
                  ? "The guide names this gear in its notes. Drop the items on the ground, then use the gem on them."
                  : <>The Animate Guardian wears the guide's “{m.guardian_set}” set. Drop these on the ground, then use the gem on them.</>}</span>
              </div>
              {m.guardian_note && <blockquote className="bv-quote" title="Word for word from the guide's notes in Path of Building"><span className="muted small">The guide says:</span>{m.guardian_note.split("\n").map((l, i) => <div key={i}>{l}</div>)}</blockquote>}
              <GearDoll key={"ag" + stage} gear={m.guardian} groups={[]} stage={s.title} have={have} onHave={(it) => toggleHave(haveKey(it))}
                newGems={[]} empty="No gear for it in this guide." />
            </>}
            {who === "spectres" && m?.spectre_gem && (
              <div className="bv-spectres">
                <div className="bv-ownerhead">
                  <GemPill g={m.spectre_gem} main={true} />
                  <span>raises <b>{m.spectre_limit ?? "?"}</b> spectre{m.spectre_limit === 1 ? "" : "s"}</span>
                  <span className="muted small" title="From the gem's level, gem levels on your gear, and +spectres from your tree and gear. Support gems aren't counted.">(about: from the gem level, gear and tree)</span>
                </div>
                {m.spectre_note && <blockquote className="bv-quote" title="Word for word from the guide's notes in Path of Building"><span className="muted small">The guide says:</span>{m.spectre_note.split("\n").map((l, i) => <div key={i}>{l}</div>)}</blockquote>}
                {m.spectres.length === 0 && <div className="empty">The guide doesn't say which spectres to raise.</div>}
                {m.spectres.some((x) => x.main) && <div className="bv-subhead">Raise these</div>}
                {m.spectres.filter((x) => x.main).map((x) => (
                  <div key={x.id} className="bv-spectre main"><GemPic g={m.spectre_gem!} /><b>{x.name}</b>
                    <span className="muted small">{x.id ? "the guide's pick on this stage's Raise Spectre gem" : "the guide's pick in its notes"}</span></div>
                ))}
                {m.spectres.some((x) => !x.main) && <div className="bv-subhead" title="Path of Building's spectre list for this build: every spectre the guide set up, for all its stages">{m.spectre_note ? "Also mentioned" : "Also in the guide's spectre list"}</div>}
                {m.spectres.filter((x) => !x.main).map((x) => <div key={x.id} className="bv-spectre"><span>{x.name}</span></div>)}
              </div>
            )}
            {who === "wicker" && <WickerList parts={wick} fromSlots={!!s.wickerman?.length} have={have} onHave={toggleHave} />}
            {who === "you" && spareN > 0 && (
              <div className="bv-spares">
                <button className="bv-sparehead" onClick={() => setSpareOpen(!spareOpen)}>
                  {spareOpen ? "▾" : "▸"} Spare items in the guide <span className="cnt">{spareN}</span>
                  <span className="muted small">items the guide put in its Path of Building but no stage wears: options, upgrades, levelling pieces</span>
                </button>
                {spareOpen && <ul className="bv-gear">
                  {spares.map((g) => <li key={g.cls} className="bv-sparegroup">
                    <div className="bv-subhead">{g.cls}{g.instead && <span className="muted"> · {g.instead}</span>}</div>
                    <ul className="bv-gear">{g.items.map(({ it, n }, i) => itemRow(it, g.cls + i, n > 1 ? `×${n}` : ""))}</ul>
                  </li>)}
                </ul>}
              </div>
            )}
          </div>
        );
      })()}

      {view === "jewels" && (
        <ul className="bv-gear bv-jewels">
          {jewels.length === 0 && <div className="empty">No jewels in this stage.</div>}
          <HaveBar n={jewels.filter((j) => have.has(haveKey(j.item))).length} of={jewels.length} hide={hideHave} setHide={setHideHave} />
          {jewels.map((j, i) => {
            const key = "j" + (j.node ?? j.item.slot);
            if (!shown(j.item)) return null;
            return (
              <li key={i} onClick={() => setOpenItem(openItem === key ? null : key)}
                className={`${j.node != null && j.node === jewelNode ? "hl" : ""} ${have.has(haveKey(j.item)) ? "got" : ""}`}>
                <div className="bv-item">
                  {haveBox(j.item)}
                  <span className="bv-slot muted small">{jewelWhere(j)}</span>
                  <ItemIcon name={j.item.rarity === "unique" ? j.item.name : null} base={j.item.base} size={26} />
                  <span className="bv-iname">
                    <span style={{ color: RARITY[j.item.rarity] ?? "#ccc" }}>{j.item.name}</span>
                    {j.item.base !== j.item.name && <span className="muted small"> {j.item.base}</span>}
                    {j.notables.length > 0 && <span className="bv-notables">{j.notables.map((n) => <span key={n} className="bv-notable">{n}</span>)}</span>}
                    {/* A corrupted jewel's implicit (Corrupted Blood immunity, crit…) is often why the guide picked it. */}
                    {(() => {
                      const imp = (j.item.copy ?? "").split("\n").filter((l) => l.endsWith(" (implicit)")).map((l) => l.slice(0, -11));
                      return imp.length > 0 && <span className="bv-notables">{imp.map((n) => <span key={n} className="bv-notable implicit" title="Implicit: needs this exact corruption">{n}</span>)}</span>;
                    })()}
                  </span>
                  {j.node != null && s.tree && (
                    <button className="link small bv-onTree" title="Show this jewel's socket on the tree"
                      onClick={(e) => { e.stopPropagation(); setJewelNode(j.node); setView("tree"); }}>on tree</button>
                  )}
                  {j.item.copy && j.item.base.endsWith("Cluster Jewel") && <BuyBaseButton it={j.item} />}
                  <CraftButton it={j.item} />
                  {j.item.copy && <BuyButton it={j.item} stage={s.title} />}
                  {j.item.copy && <PriceButton onClick={() => priceItem(j.item)} />}
                </div>
                <ItemMods it={j.item} />
              </li>
            );
          })}
        </ul>
      )}

      {view === "upgrades" && !compact && <UpgradeFinder stage={stage} />}
      {view === "best" && !compact && <BestPoints stage={stage} stageKey={`${build.ascendancy}|${build.level}|${stage}|${s.title}|${(s.tree?.nodes ?? []).length}`}
        onShow={(id, path) => { setMarks(path); setJewelNode(id); setView("tree"); }} />}

      {view === "guide" && build.notes?.trim() && <GuideNotes notes={build.notes} have={have} onHave={toggleHave} />}

      {view === "check" && (
        <div className="bv-check">
          {!chk ? <div className="empty">Nothing to check in this stage.</div> : <>
            {(chk.str || chk.dex || chk.int || chk.points > 0) ? <div className="bv-check-sum small">
              Level <b>{chk.level}</b>{chk.level_guessed && <span className="muted"> (guessed from the tree)</span>}
              {" · "}{chk.str} Str · {chk.dex} Dex · {chk.int} Int
              {chk.points > 0 && <> · {chk.points} passive points</>}
            </div> : null}
            {chk.speed && (
              <div className={`bv-check-line ${chk.speed.spare_pct < 0 ? "bad" : "ok"}`}>
                <b>{chk.speed.skill}</b> fires after <b>{chk.speed.fires_after.toFixed(2)} s</b>, you attack every <b>{chk.speed.attack_every.toFixed(2)} s</b>.{" "}
                {chk.speed.spare_pct >= 0 ? `Room for about ${chk.speed.spare_pct}% more attack speed.` : "You attack too fast for it."}
              </div>
            )}
            {chk.mana && (
              <div className={`bv-check-line ${chk.mana.free < 0 ? "bad" : chk.mana.cost && chk.mana.free < chk.mana.cost * 2 ? "warn" : "ok"}`}>
                Mana <b>{chk.mana.total}</b>, auras reserve <b>{chk.mana.reserved}</b>, <b>{chk.mana.free} free</b>
                {chk.mana.cost ? <>. {chk.mana.skill} costs <b>{chk.mana.cost}</b> a use.</> : "."}
              </div>
            )}
            <ul className="bv-check-notes">
              {chk.notes.map((n, i) => <li key={i} className={n.kind}><span className="bv-check-icon">{n.kind === "bad" ? "✕" : n.kind === "warn" ? "!" : "✓"}</span>{n.text}</li>)}
            </ul>
            {checks.length > 1 && (
              <div className="bv-check-all">
                <span className="muted small">All stages:</span>
                {checks.map((c, i) => (
                  <button key={i} className={`bv-check-stage ${i === stage ? "on" : ""}`} onClick={() => setStage(i)}>{c.title} <CheckBadge c={c} /></button>
                ))}
              </div>
            )}
            <div className="muted small">Checked against Path of Building's game data: item and gem levels, Str / Dex / Int, sockets, passive points, mana after auras{chk.speed ? " and the duration breakpoint" : ""}. It doesn't work out damage.</div>
          </>}
        </div>
      )}

      {view === "tree" && (
        <div className="bv-tree">
          {s.tree ? (
            <>
              <div className="bv-tree-sum small"><b>{chk?.points || change.total}</b> points
                {chk?.points && change.total > chk.points ? <span className="muted"> (+{change.total - chk.points} ascendancy)</span> : null}
                {stage > 0 && <> · <b className="c-new">{change.added}</b> new{change.removed ? <>, <b className="c-gone">{change.removed}</b> to take back</> : ""} since “{build.stages[stage - 1].title}”</>}
                <button className="link small" onClick={() => invoke("open_url", { url: s.tree!.url })}>Open on pathofexile.com</button>
              </div>
              <TreeView nodes={s.tree.nodes} previous={stage > 0 ? build.stages[stage - 1].tree?.nodes : undefined} height={compact ? Math.max(240, (panelH || 600) - 100) : 560} ascendancy={build.ascendancy || undefined}
                masteries={(s.tree as { masteries?: [number, number][] }).masteries ?? []}
                prevMasteries={stage > 0 ? (build.stages[stage - 1].tree as { masteries?: [number, number][] } | null)?.masteries : undefined}
                jewels={jewels.filter((j) => j.node != null).map((j) => ({ node: j.node!, name: j.item.name, base: j.item.base, colour: RARITY[j.item.rarity] ?? "#ccc" }))}
                highlight={jewelNode} marks={marks} onJewelClick={(n) => { setJewelNode(n); setOpenItem("j" + n); setView("jewels"); }} />
              {jewels.some((j) => j.node != null) && (
                <div className="bv-jewelchips">
                  <span className="muted small">Jewels:</span>
                  {jewels.filter((j) => j.node != null).map((j) => (
                    <button key={j.node} className={`bv-jchip ${jewelNode === j.node ? "on" : ""}`} title={`${j.item.name} · ${j.item.base}`}
                      onMouseEnter={() => setJewelNode(j.node)} onClick={() => setJewelNode(jewelNode === j.node ? null : j.node)}>
                      <span style={{ color: RARITY[j.item.rarity] ?? "#ccc" }}>{j.item.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : <div className="empty">No tree saved for this stage.</div>}
        </div>
      )}
      </div>
    </div>
  );
}
