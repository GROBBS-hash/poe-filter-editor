import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { CRAFT_ITEM_KEY, MethodIcons, odds } from "./Craft";
import { friendly } from "./errors";
import { CurrencyIcon, ItemIcon } from "./icons";
import { usePersist } from "./usePersist";
import "./craft-recipe.css";

type Tier = { tier: number; name: string; lvl: number; text: string; weight: number; ok: boolean };
type Essence = { name: string; text: string; perfect: boolean; like_tier: number | null; price: number | null };
type Family = { key: string; affix: string; text: string; tags: string[]; tiers: Tier[]; chance: number; have: number | null; blocked: string | null; essences: Essence[] };
type ItemMod = { text: string; affix: string | null; tier: number | null; key: string | null; fractured: boolean };
type Omen = { name: string; text: string; price: number | null; uses: string };
type Pool = { base: string; class: string; ilvl: number; rarity: string; families: Family[]; item_mods: ItemMod[]; prefixes: number; suffixes: number; side: number;
  per: string; omens: Omen[]; orbs: [string, number | null][] };
type Start = { base: string; ilvl: number; have: string[]; name: string; rarity: string; corrupted: boolean };
type Way = { group: string; method: string; chance: number; cost_each: number | null; average: number | null; note: string };

const RARITY_COLOUR: Record<string, string> = { Normal: "#c8c8c8", Magic: "#8888ff", Rare: "#ffff77", Unique: "#af6025" };
const OMEN_FOR = ["Exalted Orb", "Regal Orb", "Chaos Orb", "Orb of Annulment", "Essence"];
const lines = (t: string) => t.split("\n").join(" / ");

/** Exalted Orbs (PoE 2's price file counts in them). */
function Ex({ v }: { v: number | null }) {
  if (v == null) return <span className="muted">price unknown</span>;
  return <span className="cr-price">{v >= 100 ? Math.round(v).toLocaleString() : v >= 10 ? v.toFixed(0) : +v.toFixed(v < 1 ? 2 : 1)}<CurrencyIcon id="exalted" size={14} /></span>;
}

/**
 * Crafting for PoE 2 (17 Dec, idea from Arbiter): what can roll on a base at your item level and how likely the next
 * random mod is each one, the ways to get a mod (essences, Exalted / Regal / Chaos and their Greater and Perfect
 * versions, side omens), with live prices. Bring an item (Ctrl+D › Craft this, or copy it) and what's on it is crossed off.
 */
export default function Craft2() {
  const [bases, setBases] = useState<string[]>([]);
  const [base, setBase] = usePersist("craft2.base", "Expert Hexer's Robe");
  const [ilvl, setIlvl] = usePersist("craft2.ilvl", 82);
  const [have, setHave] = usePersist<string[]>("craft2.have", []);
  const [itemName, setItemName] = usePersist("craft2.name", "");
  const [rarity, setRarity] = usePersist("craft2.rarity", "");
  const [corrupted, setCorrupted] = usePersist("craft2.corrupted", false);
  const [pool, setPool] = useState<Pool | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  const [paste, setPaste] = useState(false);
  const [omenFor, setOmenFor] = useState("Exalted Orb");

  useEffect(() => { invoke<string[]>("craft2_bases").then(setBases).catch(() => {}); }, []);
  const fromText = async (text: string) => {
    const s = await invoke<Start | null>("craft2_start", { text }).catch(() => null);
    if (!s) { setErr("That doesn't look like something you can craft on (armour, weapons, jewellery, quivers, shields, foci)."); return; }
    setErr(""); setBase(s.base); setIlvl(s.ilvl); setHave(s.have); setRarity(s.rarity); setItemName(s.name); setCorrupted(s.corrupted);
    setPick(null); setPaste(false);
  };
  // An item sent from the Ctrl+D window's "Craft this" (now, or while this page was closed).
  useEffect(() => {
    const take = () => {
      let t: string | null = null;
      try { t = localStorage.getItem(CRAFT_ITEM_KEY); if (t) localStorage.removeItem(CRAFT_ITEM_KEY); } catch { /* none */ }
      if (t) fromText(t.replace(/^\[plan\]\n/, ""));
    };
    take();
    const on = (e: StorageEvent) => { if (e.key === CRAFT_ITEM_KEY && e.newValue) take(); };
    window.addEventListener("storage", on);
    window.addEventListener("focus", take);
    return () => { window.removeEventListener("storage", on); window.removeEventListener("focus", take); };
  }, []);
  useEffect(() => {
    if (!bases.length || !bases.includes(base)) { setPool(null); return; }
    let live = true;
    setBusy(true);
    invoke<Pool | null>("craft2_pool", { base, ilvl: Math.max(1, Math.min(100, ilvl || 1)), have, rarity })
      .then((p) => { if (live) { setPool(p); setErr(""); } })
      .catch((e) => live && setErr(friendly(e)))
      .finally(() => live && setBusy(false));
    return () => { live = false; };
  }, [base, ilvl, have.join("|"), rarity, bases.length]);

  const clearItem = () => { setHave([]); setItemName(""); setRarity(""); setCorrupted(false); };
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (pool?.families ?? []).filter((f) => words.every((w) => (f.text + " " + f.tags.join(" ")).toLowerCase().includes(w)));
  }, [pool, q]);
  const picked = pool?.families.find((f) => f.key === pick) ?? null;
  const useCopied = async () => { try { const t = await navigator.clipboard.readText(); if (t.includes("Item Class:")) { fromText(t); return; } } catch { /* fall back */ } setPaste(true); };

  return (
    <div className="cr">
      <div className="cr-bar">
        <label className="cr-field">Base
          <span className="cr2-base"><ItemIcon base={base} size={26} />
            <input className="text" list="cr2-bases" value={base} onChange={(e) => { setBase(e.target.value); clearItem(); setPick(null); }} placeholder="Expert Hexer's Robe" /></span>
          <datalist id="cr2-bases">{bases.map((b) => <option key={b} value={b} />)}</datalist>
        </label>
        <label className="cr-field cr-ilvl">Item level
          <input type="number" min={1} max={100} value={ilvl} onChange={(e) => setIlvl(+e.target.value)} />
        </label>
        <div className="cr-bar-end">
          <button onClick={useCopied}>Use a copied item</button>
        </div>
      </div>
      {paste && <textarea className="text cr-paste" autoFocus placeholder="Paste the item here (Ctrl+V). In game: hover it and press Ctrl+C (Ctrl+Alt+C shows tiers)." onChange={(e) => e.target.value.includes("Item Class:") && fromText(e.target.value)} />}
      {err && <p className="danger-text small">{err}</p>}

      <div className="cr-cols">
        <div className="cr-col">
          {itemName && pool ? (
            <div className="cr-tip">
              <div className="cr-tip-head" style={{ color: RARITY_COLOUR[rarity] ?? "#ddd" }}>
                <ItemIcon base={base} size={44} />
                <div><div className="cr-tip-name">{itemName}</div>{itemName !== base && <div className="cr-tip-name">{base}</div>}</div>
              </div>
              <div className="cr-tip-meta">Item level {ilvl} · {rarity}</div>
              {corrupted && <div className="cr-tip-meta warn-text">Corrupted: currency can't change it any more.</div>}
              {pool.item_mods.length === 0 && <div className="cr-tip-meta">No mods read yet.</div>}
              {pool.item_mods.map((m, i) => (
                <div key={i} className={`cr-tip-row ${m.fractured ? "fractured" : "explicit"}`}>
                  <button className={`cr-tip-mod ${m.key && m.key === pick ? "on" : ""} ${m.key ? "" : "nokey"}`} onClick={() => m.key && setPick(m.key)}
                    title={m.key ? "See this mod's tiers and ways" : "Not a normal mod on this base (desecrated, a rune or from an older patch)"}>
                    <span className="cr-aff">{m.affix === "prefix" ? "P" : m.affix === "suffix" ? "S" : "·"}</span>
                    {m.fractured && <span className="cr-kind-ico" title="Fractured: locked in place"><ItemIcon name="Fracturing Orb" size={16} /></span>}
                    <span className="cr-tip-text">{m.text}</span>
                    {m.tier ? <span className={`cr-tier-chip t${Math.min(m.tier, 4)}`}>T{m.tier}</span> : null}
                  </button>
                </div>
              ))}
              <div className="cr-tip-foot"><span>{pool.prefixes}/{pool.side} prefixes · {pool.suffixes}/{pool.side} suffixes</span>
                <button className="link small" onClick={clearItem}>forget item</button></div>
            </div>
          ) : (
            <div className="card cr-empty">
              <b>Bring an item</b>
              <p className="muted small">Press Ctrl+D on an item in game and click "Craft this", or Ctrl+C it and click "Use a copied item". What's on it gets crossed off and the chances change to match.</p>
            </div>
          )}
          {pool && <div className="card cr2-omens">
            <h3>Omens <span className="muted small">change what the next orb does</span></h3>
            <div className="cr2-omen-tabs">{OMEN_FOR.map((u) => (
              <button key={u} className={`small ${omenFor === u ? "on" : ""}`} onClick={() => setOmenFor(u)} title={`Omens for ${u === "Essence" ? "essences" : u + "s"}`}>
                <ItemIcon name={u === "Essence" ? "Perfect Essence of the Body" : u} size={20} /></button>))}</div>
            {pool.omens.filter((o) => o.uses === omenFor).map((o) => (
              <div key={o.name} className="cr2-omen"><span className="cr2-omen-ico"><ItemIcon name={o.name} size={26} /></span>
                <div><b>{o.name.replace(/^Omen of /, "")}</b><div className="muted small">{o.text.replace(/^While this item is active in your inventory your next /, "Next ")}</div></div>
                <Ex v={o.price} /></div>))}
            <div className="cr2-orbs">{pool.orbs.map(([n, v]) => <span key={n} title={n}><ItemIcon name={n} size={20} /><Ex v={v} /></span>)}</div>
          </div>}
        </div>

        <div className="cr-col cr-list">
          <div className="cr-list-top">
            <input className="text cr-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a mod: life, cold res, spirit, spell…" />
            {busy && <span className="muted small">Working it out…</span>}
          </div>
          <div className="cr-legend small">
            {pool && <span className="muted">{pool.class} · item level {pool.ilvl} · up to {pool.side} prefixes + {pool.side} suffixes</span>}
            <span className="muted cr-key"><span className="cr-mini" aria-hidden>E</span> an essence can give it</span>
          </div>
          {(["prefix", "suffix"] as const).map((a) => {
            const all = shown.filter((f) => f.affix === a);
            const rolls = all.filter((f) => f.tiers.length > 0);
            const only = all.filter((f) => f.tiers.length === 0);
            const row = (f: Family) => (
              <div key={f.key} className={`cr-mod ${pick === f.key ? "on" : ""} ${f.tiers.length ? "" : "cr-special"} ${f.have != null ? "cr2-have" : ""}`} onClick={() => setPick(f.key)}>
                <span className="cr-text">{lines(f.text)}</span>
                {f.have != null && <span className="cr-yours" title="On your item">{f.have ? `T${f.have}` : "yours"}</span>}
                {f.essences.length > 0 && <span className="cr-mini" title="An essence can give it">E</span>}
                <span className="cr-odds" title={f.blocked ?? undefined}>{f.tiers.length ? (f.blocked ? (f.have != null ? "have it" : "full") : odds(f.chance)) : "essence"}</span>
              </div>
            );
            return (
              <div key={a}>
                <h3 className="cr-h"><span>{a === "prefix" ? "Prefixes" : "Suffixes"} <span className="muted small">{rolls.length} can roll</span></span>
                  <span className="cr-h-col" title={`How often one ${pool?.per ?? "Exalted Orb"} gives this mod${itemName ? " on your item" : ""}`}>per {pool?.per ?? "Exalted Orb"}</span></h3>
                {rolls.map(row)}
                {only.length > 0 && <div className="cr-sub">Only from a Perfect (or special) essence ({only.length})</div>}
                {only.map(row)}
              </div>
            );
          })}
          <p className="muted small cr2-est">How common each mod is comes from poe2db's estimates (GGG doesn't publish PoE 2's), so the chances are a good guide, not exact.</p>
        </div>

        <div className="cr-col">
          {picked && pool ? <Detail key={picked.key} fam={picked} base={base} ilvl={ilvl} have={have} rarity={rarity} item={!!itemName} /> :
            <div className="card muted cr-empty">Click a mod to see its tiers and every way to get it, with what each try costs.</div>}
        </div>
      </div>
    </div>
  );
}

function WayCard({ w, best }: { w: Way; best: boolean }) {
  return (
    <div className={`cr-way ${best ? "best" : ""}`}>
      <MethodIcons method={w.method} />
      <div className="cr-way-main">
        <div className="cr-way-top"><b>{w.method}</b><span className="cr-way-group">{w.group}{best ? " · cheapest" : ""}</span></div>
        <div className="muted small">{w.note}</div>
      </div>
      <div className="cr-way-nums">
        <div className="cr-odds">{odds(w.chance)}</div>
        <div className="small">{w.chance < 0.995 ? (w.average != null ? <>≈ <Ex v={w.average} /></> : <Ex v={null} />) : <Ex v={w.cost_each} />}</div>
        {w.chance < 0.995 && w.cost_each != null && <div className="muted small">each <Ex v={w.cost_each} /></div>}
      </div>
    </div>
  );
}

function Detail({ fam, base, ilvl, have, rarity, item }: { fam: Family; base: string; ilvl: number; have: string[]; rarity: string; item: boolean }) {
  const best = fam.tiers.find((t) => t.ok)?.tier ?? 1;
  const [tier, setTier] = useState(Math.min(fam.tiers.length || 1, best + 1));
  const [ways, setWays] = useState<Way[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    setWays(null);
    invoke<Way[]>("craft2_ways", { base, ilvl, key: fam.key, minTier: tier, have, rarity })
      .then((w) => live && setWays(w)).catch((e) => live && setErr(friendly(e)));
    return () => { live = false; };
  }, [fam.key, tier, base, ilvl, have.join("|"), rarity]);
  const cheapest = ways?.findIndex((w) => w.average != null || w.cost_each != null) ?? -1;
  return (
    <div className="card cr-detail">
      <div className="cr-detail-head"><h2>{fam.text.split("\n").map((l, i) => <div key={i}>{l}</div>)}</h2></div>
      <div className="muted small">{fam.affix === "prefix" ? "Prefix" : "Suffix"}{fam.tags.length ? ` · ${fam.tags.join(", ")}` : ""}{fam.blocked ? ` · ${fam.blocked}` : ""}</div>

      <h3>Ways to get it</h3>
      {err && <p className="danger-text small">{err}</p>}
      {!ways && !err && <p className="muted small">Working it out…</p>}
      {ways && ways.length === 0 && <p className="muted small">{fam.have != null ? "Your item has it already." : "No way to add it to your item right now (its side may be full)."}</p>}
      {ways && ways.length > 0 && <p className="muted small">Cheapest first{fam.tiers.length ? `, for tier ${tier} or better` : ""}. {item ? `Worked out on your ${rarity.toLowerCase()} item.` : "Bring your item for odds on what's already on it."}</p>}
      {ways && ways.map((w, i) => <WayCard key={w.method} w={w} best={i === cheapest} />)}

      {fam.tiers.length > 0 && <>
        <h3>Tiers <span className="muted small">click to aim for that tier or better</span></h3>
        <div className="cr-tiers">
          {fam.tiers.map((t) => (
            <button key={t.name + t.lvl} className={`cr-tier ${t.tier <= tier ? "want" : ""} ${t.ok ? "" : "locked"}`} onClick={() => setTier(t.tier)}
              title={t.ok ? `Aim for tier ${t.tier} or better` : `Needs item level ${t.lvl}`}>
              <b>T{t.tier}</b><span>{lines(t.text)}</span><span className="muted">{t.name}</span><span className="muted">{t.ok ? `ilvl ${t.lvl}` : `needs ${t.lvl}`}</span>
            </button>
          ))}
        </div>
      </>}
      {fam.essences.length > 0 && <>
        <h3>Essences</h3>
        <div className="cr-table">
          {fam.essences.map((e) => (
            <div key={e.name} className="cr-trow">
              <ItemIcon name={e.name} size={24} />
              <span className="cr-tname">{e.name.replace(/ ?Essence of .*/, "") || "Essence"}<span className="muted"> {e.name.match(/Essence of .*/)?.[0]}</span></span>
              <span className="cr-ttext">{lines(e.text)}<div className="muted small">{e.perfect ? "On a rare: swaps out a random mod" : "On a magic item: makes it rare"}</div></span>
              {e.like_tier ? <span className={`cr-tier-chip t${Math.min(e.like_tier, 4)}`}>T{e.like_tier}</span> : <span />}
              <Ex v={e.price} />
            </div>
          ))}
        </div>
      </>}
      <details className="cr-more">
        <summary>More ways (not worked out here)</summary>
        <ul className="small">
          <li><b>Orb of Annulment</b> removes a random mod (an omen can make it take only a prefix or a suffix); <b>Divine Orb</b> rerolls the numbers.</li>
          <li><b>Omen of Homogenising Exaltation</b>: the next Exalted Orb adds a mod of the same type as one already on the item.</li>
          <li><b>Omen of Greater Exaltation</b>: the next Exalted Orb adds two mods.</li>
          <li><b>Desecration</b> (Abyss bones) adds a hidden mod you reveal, with a choice of three.</li>
          <li><b>Fracturing Orb</b> locks one mod on a rare with 4+ mods, so you can reroll the rest.</li>
          <li><b>Catalysts</b> with an <b>Omen of Catalysing Exaltation</b> make one kind of mod likelier on jewellery.</li>
        </ul>
      </details>
    </div>
  );
}
