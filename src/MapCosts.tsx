import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { ItemIcon } from "./icons";
import { moneyShortText, smallUnit } from "./money";

/**
 * Costs per map and real profit per hour (17 Dec, from Arbiter): what each map costs you to run (the waystone,
 * tablets, the orbs you roll it with), priced for you, taken off the map tracker's loot. Kept on this PC (one setting,
 * read by the F9 tracker too). A "strategy" is a named list of costs. PoE 2's list lives here; PoE 1 already has its
 * costs per map in Atlas › Farm this (map, Threads, rolls), so the tracker uses those there.
 */
export type CostLine = { kind: "item" | "map" | "tablet" | "fixed"; name: string; tier?: number; count: number; each: number | null; at?: number };
export type CostPreset = { id: string; name: string; lines: CostLine[] };
type GameCosts = { use: string; list: CostPreset[] };
type Store = { poe1: GameCosts; poe2: GameCosts };
type SessionLike = { loot_value: number; loot_maps: number; loot_secs: number };
type WishPrice = { total: number; low: number | null; typical: number | null };

const KEY = "map.costs";
const START: Store = { poe1: { use: "main", list: [{ id: "main", name: "My maps", lines: [] }] }, poe2: { use: "main", list: [{ id: "main", name: "My maps", lines: [] }] } };
const TABLETS = ["Breach Tablet", "Delirium Tablet", "Ritual Tablet", "Expedition Tablet", "Abyss Tablet", "Irradiated Tablet", "Overseer Tablet", "Temple Tablet"];
const STALE = 6 * 3600 * 1000;

function read(): Store {
  try { const s = localStorage.getItem(KEY); if (s) { const v = JSON.parse(s) as Store; if (v.poe1 && v.poe2) return v; } } catch { /* start fresh */ }
  return START;
}
const g = (poe2: boolean) => (poe2 ? "poe2" : "poe1") as keyof Store;
/** What one map costs on this list (chaos), lines with no price yet left out. */
export const perMap = (p: CostPreset | undefined) => (p?.lines ?? []).reduce((a, l) => a + (l.each ?? 0) * l.count, 0);
/** Profit per hour of a session after costs (chaos), or null under 5 minutes of counted maps. */
export const profitPerHour = (s: SessionLike, cost: number) =>
  s.loot_maps === 0 || s.loot_secs < 300 ? null : ((s.loot_value - cost * s.loot_maps) / s.loot_secs) * 3600;

/** What a map costs right now (chaos): PoE 2, the strategy in use here; PoE 1, Atlas › Farm this's (0 without a farm). */
export function useMapCost(poe2: boolean) {
  const { cost, preset } = useCosts(poe2);
  const [farm, setFarm] = useState<number>(0);
  useEffect(() => {
    if (poe2) return;
    const load = () => { invoke<{ cost: number } | null>("farm_now").then((f) => setFarm(f?.cost ?? 0)).catch(() => setFarm(0)); };
    load();
    const un = ["farm-now", "prices-updated", "atlas-changed"].map((e) => listen(e, load));
    return () => { un.forEach((u) => u.then((x) => x())); };
  }, [poe2]);
  return poe2 ? { cost, from: preset?.name ?? "" } : { cost: farm, from: "Farm this" };
}

/** The costs list in use (and the store), kept in step across windows (the F9 tracker reads it too). */
export function useCosts(poe2: boolean) {
  const [store, setStore] = useState<Store>(read);
  useEffect(() => {
    const f = (e: StorageEvent) => { if (e.key === KEY) setStore(read()); };
    window.addEventListener("storage", f);
    return () => window.removeEventListener("storage", f);
  }, []);
  const save = (s: Store) => { setStore(s); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* not kept */ } };
  /** Change the lines of every list of this game, against what's saved now (prices arrive while you edit). */
  const patch = (f: (l: CostLine) => CostLine) => {
    const now = read(); const m = now[g(poe2)];
    save({ ...now, [g(poe2)]: { ...m, list: m.list.map((p) => ({ ...p, lines: p.lines.map(f) })) } });
  };
  const mine = store[g(poe2)];
  const preset = mine.list.find((p) => p.id === mine.use) ?? mine.list[0];
  return { store, save, patch, mine, preset, cost: perMap(preset) };
}

/** "Waystone tier 15", "Breach Tablet", "Exalted Orb". */
const label = (l: CostLine, poe2: boolean) => l.kind === "map" ? `${poe2 ? "Waystone" : "Map"} (Tier ${l.tier})` : l.name;
const ago = (t?: number) => {
  if (!t) return "";
  const m = Math.round((Date.now() - t) / 60000);
  return m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

/** The trade search for a map/waystone of one tier or a tablet: instant buyout, cheapest first. */
function tradeQuery(l: CostLine, poe2: boolean) {
  if (l.kind === "tablet") return { query: { type: l.name, filters: { type_filters: { filters: { rarity: { option: "nonunique" } } } } } };
  return { query: { filters: {
    type_filters: { filters: { category: { option: poe2 ? "map.waystone" : "map" }, ...(poe2 ? {} : { rarity: { option: "nonunique" } }) } },
    map_filters: { filters: { map_tier: { min: l.tier, max: l.tier } } },
  } } };
}

export function CostsCard({ poe2, session, divine }: { poe2: boolean; session: SessionLike | null; divine: number | null }) {
  const { store, save, patch, mine, preset, cost } = useCosts(poe2);
  const [kinds, setKinds] = useState<string[]>([]);
  const [addKind, setAddKind] = useState<CostLine["kind"]>("item");
  const [addName, setAddName] = useState("");
  const [addTier, setAddTier] = useState(poe2 ? 15 : 16);
  const [addPrice, setAddPrice] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const unit = smallUnit();

  const setMine = (m: GameCosts) => save({ ...store, [g(poe2)]: m });
  const setPreset = (p: CostPreset) => setMine({ ...mine, list: mine.list.map((x) => (x.id === p.id ? p : x)) });

  useEffect(() => {
    invoke<{ name: string }[]>("price_kinds", { names: null }).then((k) => setKinds(k.map((x) => x.name))).catch(() => setKinds([]));
  }, [poe2]);

  // poe.ninja prices for the items on every list, each time the page opens.
  useEffect(() => {
    const names = [...new Set(mine.list.flatMap((p) => p.lines.filter((l) => l.kind === "item").map((l) => l.name)))];
    if (!names.length) return;
    invoke<Record<string, number>>("price_names", { names }).then((pr) => {
      patch((l) => (l.kind !== "item" || pr[l.name] == null ? l : { ...l, each: pr[l.name], at: Date.now() }));
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poe2, mine.list.length, preset?.lines.length]);

  /** Trade-site prices for maps/waystones and tablets on this list (one search each, only when the limits have room). */
  const priceTrade = async (force: boolean) => {
    const todo = (preset?.lines ?? []).filter((l) => (l.kind === "map" || l.kind === "tablet") && (force || l.each == null || Date.now() - (l.at ?? 0) > STALE));
    if (!todo.length || busy) return;
    setBusy(true); setNote("Asking the trade site…");
    const league = await invoke<string>("current_trade_league").catch(() => "Standard");
    for (const l of todo) {
      try {
        const r = await invoke<WishPrice>("wish_price", { query: tradeQuery(l, poe2), ex: null, league, poe2 });
        const each = r.typical ?? r.low;
        // The same waystone tier or tablet on every list gets the price.
        patch((x) => (x.kind === l.kind && x.name === l.name && x.tier === l.tier ? { ...x, each: each ?? x.each, at: Date.now() } : x));
        if (each == null) setNote(`None for sale: ${label(l, poe2)}`);
      } catch (e) {
        setNote(String(e) === "busy" ? "The trade site is busy with your price checks: try again in a minute." : String(e));
        break;
      }
    }
    setBusy(false);
    setNote((n) => (n === "Asking the trade site…" ? "" : n));
  };
  useEffect(() => { priceTrade(false); /* once per page open and list switch */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poe2, preset?.id]);

  const add = () => {
    let l: CostLine | null = null;
    if (addKind === "item" && kinds.includes(addName.trim())) l = { kind: "item", name: addName.trim(), count: 1, each: null };
    if (addKind === "map") l = { kind: "map", name: "", tier: addTier, count: 1, each: null };
    if (addKind === "tablet" && addName) l = { kind: "tablet", name: addName, count: 1, each: null };
    if (addKind === "fixed" && addName.trim() && +addPrice > 0) l = { kind: "fixed", name: addName.trim(), count: 1, each: +addPrice / unit.per, at: Date.now() };
    if (!l) return;
    setPreset({ ...preset, lines: [...preset.lines, l] });
    setAddName(""); setAddPrice("");
  };
  const newPreset = () => {
    const id = Math.random().toString(36).slice(2, 8);
    setMine({ use: id, list: [...mine.list, { id, name: `Strategy ${mine.list.length + 1}`, lines: [] }] });
  };
  useEffect(() => { if (addKind === "tablet" && !addName) setAddName(TABLETS[0]); }, [addKind, addName]);
  useEffect(() => { if (addKind !== "item" && addKind !== "fixed") return; setAddName(""); }, [addKind]);

  const pph = session ? profitPerHour(session, cost) : null;
  const lootMap = session && session.loot_maps ? session.loot_value / session.loot_maps : null;
  return (
    <div className="card mc">
      <h2>Costs per map and real profit</h2>
      <p className="muted small">What each map costs you to run: the {poe2 ? "waystone, tablets" : "map, threads"} and the orbs you roll it with.
        It's taken off the loot the tracker counts, so you see what you really make. Prices: poe.ninja, and the trade site for {poe2 ? "waystones and tablets" : "maps"} (cheapest instant buyouts).</p>
      <div className="row mc-presets">
        {mine.list.map((p) => (
          <button key={p.id} className={`small ${p.id === preset.id ? "primary" : ""}`} onClick={() => setMine({ ...mine, use: p.id })}>{p.name} · {moneyShortText(perMap(p), divine)}</button>
        ))}
        <button className="small link" onClick={newPreset}>+ Another strategy</button>
      </div>
      <div className="row mc-meta">
        <input className="text" value={preset.name} onChange={(e) => setPreset({ ...preset, name: e.target.value })} title="This strategy's name" />
        {mine.list.length > 1 && <button className="link small" onClick={() => {
          const list = mine.list.filter((x) => x.id !== preset.id); setMine({ use: list[0].id, list });
        }}>Delete this strategy</button>}
      </div>
      {preset.lines.length > 0 ? (
        <table className="w-table mc-table"><tbody>
          {preset.lines.map((l, i) => (
            <tr key={i}>
              <td style={{ width: 30 }}><ItemIcon name={l.kind === "map" ? (poe2 ? "Waystone (Tier 15)" : "Map") : l.name} base={l.kind === "map" ? (poe2 ? "Waystone (Tier 15)" : "Map") : l.name} size={24} /></td>
              <td>{label(l, poe2)}{l.kind === "fixed" && <span className="muted small"> · your price</span>}</td>
              <td style={{ width: 80 }}><input type="number" min={0} step={1} className="mc-count" value={l.count}
                onChange={(e) => setPreset({ ...preset, lines: preset.lines.map((x, j) => (j === i ? { ...x, count: Math.max(0, +e.target.value) } : x)) })} /></td>
              <td className="muted small">{l.each == null ? "no price yet" : `${moneyShortText(l.each, divine)} each`}{l.at && l.kind !== "fixed" ? ` · ${ago(l.at)}` : ""}</td>
              <td style={{ textAlign: "right" }}><b>{l.each == null ? "–" : moneyShortText(l.each * l.count, divine)}</b></td>
              <td style={{ width: 24 }}><button className="link small" title="Take it off" onClick={() => setPreset({ ...preset, lines: preset.lines.filter((_, j) => j !== i) })}>×</button></td>
            </tr>
          ))}
          <tr className="mc-total"><td /><td><b>Each map costs</b></td><td /><td /><td style={{ textAlign: "right" }}><b>{moneyShortText(cost, divine)}</b></td><td /></tr>
        </tbody></table>
      ) : <p className="muted small">Nothing on this list yet: add the {poe2 ? "waystone" : "map"} you run, then {poe2 ? "tablets" : "threads"} and orbs.</p>}
      <div className="row mc-add">
        <select value={addKind} onChange={(e) => setAddKind(e.target.value as CostLine["kind"])}>
          <option value="item">Currency, {poe2 ? "omen" : "thread"}, fragment…</option>
          <option value="map">{poe2 ? "A waystone of tier" : "A map of tier"}</option>
          {poe2 && <option value="tablet">A tablet</option>}
          <option value="fixed">Something else, at my price</option>
        </select>
        {addKind === "item" && <><input list="mc-kinds" value={addName} placeholder={poe2 ? "Exalted Orb, Omen of…" : "Chaos Orb, Breach Thread…"} onChange={(e) => setAddName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
          <datalist id="mc-kinds">{kinds.map((k) => <option key={k} value={k} />)}</datalist></>}
        {addKind === "map" && <input type="number" min={1} max={16} value={addTier} onChange={(e) => setAddTier(Math.min(16, Math.max(1, +e.target.value)))} style={{ width: 70 }} />}
        {addKind === "tablet" && <select value={addName} onChange={(e) => setAddName(e.target.value)}>{TABLETS.map((t) => <option key={t}>{t}</option>)}</select>}
        {addKind === "fixed" && <><input value={addName} placeholder="What it is" onChange={(e) => setAddName(e.target.value)} />
          <input type="number" min={0} value={addPrice} placeholder={`price in ${unit.id === "exalted" ? "exalted" : "chaos"}`} onChange={(e) => setAddPrice(e.target.value)} style={{ width: 130 }} /></>}
        <button className="small" onClick={add}>Add</button>
        {preset.lines.some((l) => l.kind === "map" || l.kind === "tablet") && <button className="small link" disabled={busy} onClick={() => priceTrade(true)}>{busy ? "Pricing…" : "Price them again"}</button>}
        {note && <span className="muted small">{note}</span>}
      </div>
      {session && lootMap != null && (
        <div className="mc-sum">
          <span>This session: loot <b>{moneyShortText(lootMap, divine)}</b> a map</span><span>− costs <b>{moneyShortText(cost, divine)}</b></span>
          <span>= <b className={lootMap - cost >= 0 ? "up" : "down"}>{moneyShortText(lootMap - cost, divine)}</b> a map</span>
          {pph != null && <span className="mc-pph">≈ <b>{moneyShortText(pph, divine)}</b> an hour after costs</span>}
        </div>
      )}
    </div>
  );
}
