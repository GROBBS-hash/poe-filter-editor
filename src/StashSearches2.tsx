import { invoke } from "@tauri-apps/api/core";
import { useMemo, useState } from "react";
import { friendly } from "./errors";
import { useGameData } from "./gameData";
import { RoomBar } from "./RoomBar";
import { Chip } from "./StashSearches";
import { atLeast, between, combine, priceNote } from "./searchRegex";
import data from "../core/data/poe2_stash_mods.json";
import "./stash-searches.css";

/** Stash searches for PoE 2 (11 Dec 2026): the same layout as PoE 1's page (kinds left, picks right, the search at the bottom),
 * with PoE 2's own kinds: waystones, tablets, relics, gear, prices. Mod pieces come from core/data/poe2_stash_mods.json,
 * built from the game's files by tools/build_poe2_searches.mjs: each is the shortest bit of a mod's line no other line has. */

type Kind = "waystones" | "tablets" | "relics" | "gear" | "prices" | "own";
const KINDS: [Kind, string, string][] = [
  ["waystones", "Waystones", "Rewards you want, mods you won't run"],
  ["tablets", "Tablets", "Breach, Ritual, Expedition and more"],
  ["relics", "Relics", "Honour, sacred water, rewards"],
  ["gear", "Gear and vendor", "Any mod gear can roll"],
  ["prices", "My prices", "Priced over, under or between"],
  ["own", "Paste your own", "Any search, checked for length"],
];

type Mod = { text: string; tok: string; group?: string; kind?: string; tablets?: string[]; sizes?: string[] };
type Data = { source: string; waystone: Mod[]; tabletTypes: { name: string; tok: string }[]; tablet: Mod[]; relic: Mod[]; gear: Mod[] };
/** The copy built into the app; a newer download replaces it after a game patch (useGameData). */
const BUNDLED = data as Data;

const WAY_GROUPS: [string, string][] = [["you", "What hits you"], ["monsters", "What monsters get"], ["area", "What's on the ground"]];
const RELIC_GROUPS: [string, string][] = [["honour", "Honour"], ["water", "Sacred water"], ["rewards", "Rewards"], ["merchant", "Merchant"],
  ["monsters", "Monsters and bosses"], ["you", "You"]];
const GEAR_GROUPS: [string, string][] = [["res", "Resistances"], ["life", "Life, mana and energy shield"], ["speed", "Speed"], ["attr", "Attributes"],
  ["levels", "Skill levels"], ["attack", "Damage and attacks"], ["spell", "Spells"], ["crit", "Critical hits"], ["defence", "Defences"],
  ["minions", "Minions and allies"], ["flask", "Flasks and charms"], ["other", "Everything else"]];

/** What the waystone shows in its properties: the rewards its mods add up to. [key, label, the line's start]. */
const MINS: [string, string, string][] = [
  ["rarity", "Item rarity", "item rarity: \\+"], ["pack", "Pack size", "pack size: \\+"], ["drop", "Waystone drop chance", "drop chance: \\+"],
  ["mrarity", "Monster rarity", "monster rarity: \\+"], ["eff", "Monster effectiveness", "effectiveness: \\+"],
];
/** Kind of item: rarities are any-of; item level and quality are always needed on top of the mods. */
const GEAR_KIND: { label: string; re: string; rarity?: boolean; tip?: string }[] = [
  { label: "Rare", re: "y: rare", rarity: true }, { label: "Magic", re: "y: magic", rarity: true }, { label: "Unique", re: "y: uniq", rarity: true },
  { label: "Item level 80+", re: "m level: [89]\\d", tip: "Item level 80 and up: the best bases for crafting" },
  { label: "Has quality", re: "y: \\+\\d", tip: "Quality: +…%" },
];

/** "#% increased Rarity" → "X% increased Rarity": easier to read than #. */
const show = (t: string) => t.replace(/#/g, "X");
const toggle = (set: (f: (v: string[]) => string[]) => void, k: string) => set((arr) => (arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k]));

/** One group of mod chips; `filter` hides the ones that don't match the words typed. */
function ModGroup({ title, mods, on, set, filter }: { title: string; mods: Mod[]; on: string[]; set: (f: (v: string[]) => string[]) => void; filter: string }) {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = mods.filter((m) => words.every((w) => m.text.toLowerCase().includes(w)));
  if (!shown.length) return null;
  return (
    <div className="ss-group">
      <h3>{title} <span className="muted small">({shown.length})</span></h3>
      {shown.map((m) => <Chip key={m.text} on={on.includes(m.text)} label={show(m.text)} cost={m.tok.length + 1}
        tip={m.sizes ? `On ${m.sizes.join(", ")} relics` : m.tablets ? `On ${m.tablets.includes("Any") ? "any tablet" : m.tablets.map((t) => `${t} Tablets`).join(", ")}` : undefined}
        onClick={() => toggle(set, m.text)} />)}
    </div>
  );
}

function Filter({ value, set, n }: { value: string; set: (s: string) => void; n: number }) {
  return <input className="ss-filter" type="search" value={value} placeholder={`Find a mod (${n} to pick from)…`} onChange={(e) => set(e.target.value)} />;
}

function AnyAll({ all, set }: { all: boolean; set: (b: boolean) => void }) {
  return (
    <div className="ss-group">
      <h3>Light up items with</h3>
      <Chip on={!all} label="Any of these" cost={0} onClick={() => set(false)} />
      <Chip on={all} label="All of these" cost={0} onClick={() => set(true)} />
    </div>
  );
}

export default function StashSearches2() {
  const D = useGameData<Data>("poe2_stash_mods.json", BUNDLED);
  const [kind, setKind] = useState<Kind>("waystones");
  const [note, setNote] = useState("");
  const flash = (s: string) => { setNote(s); window.setTimeout(() => setNote((n) => (n === s ? "" : n)), 2500); };
  const [filter, setFilter] = useState("");

  // Waystones
  const [tier, setTier] = useState(0);
  const [mins, setMins] = useState<Record<string, number>>({});
  const [avoid, setAvoid] = useState<string[]>([]);
  // Tablets
  const [tTypes, setTTypes] = useState<string[]>([]);
  const [tMods, setTMods] = useState<string[]>([]);
  // Relics
  const [rMods, setRMods] = useState<string[]>([]);
  const [rAll, setRAll] = useState(false);
  // Gear
  const [gMods, setGMods] = useState<string[]>([]);
  const [gKind, setGKind] = useState<string[]>([]);
  const [gAll, setGAll] = useState(false);
  // My prices
  const [how, setHow] = useState<"least" | "most" | "between">("least");
  const [a, setA] = useState(5);
  const [b, setB] = useState(20);
  const [cur, setCur] = useState("ex");
  // Paste your own
  const [own, setOwn] = useState("");

  const toks = (list: Mod[], picked: string[]) => list.filter((m) => picked.includes(m.text)).map((m) => m.tok);
  const tabletKinds = tTypes.map((n) => n.replace(/ Tablet$/, ""));
  const tabletMods = useMemo(() => D.tablet.filter((m) => !tabletKinds.length || m.tablets?.some((k) => k === "Any" || tabletKinds.includes(k))), [tTypes, D]);

  const [text, name]: [string, string] = (() => {
    switch (kind) {
      case "waystones": {
        const parts: string[] = [];
        const av = toks(D.waystone, avoid);
        if (av.length) parts.push(`"!${av.join("|")}"`);
        if (tier > 1) parts.push(`"tier ${between(tier, 16)}\\)"`); // the name: "Waystone (Tier 15)"
        for (const [k, , re] of MINS) if ((mins[k] ?? 0) > 0) parts.push(`"${re}${atLeast(mins[k])}%"`);
        const bits = [tier > 1 ? `tier ${tier}+` : "", ...MINS.filter(([k]) => (mins[k] ?? 0) > 0).map(([k, l]) => `${l.toLowerCase()} ${mins[k]}%+`), av.length ? `no ${av.length} mods` : ""];
        return [parts.join(" "), `Waystones: ${bits.filter(Boolean).join(", ")}`];
      }
      case "tablets": {
        const ty = D.tabletTypes.filter((t) => tTypes.includes(t.name)).map((t) => t.tok);
        const md = toks(tabletMods, tMods);
        return [[combine(ty, false), combine(md, false)].filter(Boolean).join(" "), `Tablets: ${[...tabletKinds, ...tMods.map(show)].join(", ")}`];
      }
      case "relics": return [combine(toks(D.relic, rMods), rAll), `Relics: ${rMods.map(show).join(rAll ? " + " : " or ")}`];
      case "gear": {
        const kinds = GEAR_KIND.filter((g) => gKind.includes(g.label));
        const parts = [combine(kinds.filter((g) => g.rarity).map((g) => g.re), false), ...kinds.filter((g) => !g.rarity).map((g) => `"${g.re}"`),
          combine(toks(D.gear, gMods), gAll)];
        return [parts.filter(Boolean).join(" "), `Gear: ${[gKind.join(", "), gMods.map(show).join(gAll ? " + " : " or ")].filter(Boolean).join(": ")}`];
      }
      case "prices": {
        const word = { ex: "exalted", div: "divine", chaos: "chaos" }[cur] ?? cur;
        const what = how === "least" ? `${a}+` : how === "most" ? `up to ${a}` : `${Math.min(a, b)} to ${Math.max(a, b)}`;
        return [priceNote(how, a, b, cur), `My prices: ${what} ${word}`];
      }
      case "own": return [own.trim(), "My search"];
    }
  })();

  const copy = () => invoke("copy_text", { text }).then(() => flash("Copied")).catch((e) => flash(friendly(e)));
  const put = () => invoke("search_type", { text }).then(() => flash("Put in the game's search box")).catch((e) => flash(friendly(e)));
  const save = async () => {
    try {
      const v = await invoke<{ saved: { name: string; text: string }[] }>("searches_get");
      if (v.saved.some((s) => s.text === text)) { flash("Already in your F10 searches"); return; }
      await invoke("searches_save", { list: [...v.saved, { name, text }] });
      flash("Saved: it's in the F10 Searches window");
    } catch (e) { flash(friendly(e)); }
  };
  // "Search on trade" (17 Dec, from Arbiter): the same tier, minimums and mods to avoid, opened on the trade site.
  const [busyTrade, setBusyTrade] = useState(false);
  const onTrade = async () => {
    setBusyTrade(true);
    try {
      const r = await invoke<{ total: number; missing: number }>("poe2_waystone_trade", { ask: {
        tier_min: tier || null, item_rarity: mins.rarity || null, pack_size: mins.pack || null, drop_chance: mins.drop || null,
        monster_rarity: mins.mrarity || null, monster_effect: mins.eff || null, avoid } });
      flash(`Opened on the trade site: ${r.total} for sale` + (r.missing ? ` (${r.missing} of your mods can't be left out there)` : ""));
    } catch (e) { flash(friendly(e)); }
    setBusyTrade(false);
  };
  const start = () => { setAvoid([]); setMins({}); setTier(0); setTTypes([]); setTMods([]); setRMods([]); setGMods([]); setGKind([]); };
  const num = (v: string) => Math.max(0, Math.floor(+v || 0));

  return (
    <div className="ss-page">
      <nav className="ss-side" aria-label="Kinds of search">
        {KINDS.map(([k, n, sub]) => (
          <button key={k} className={`ss-kind ${kind === k ? "on" : ""}`} aria-current={kind === k} onClick={() => { setKind(k); setFilter(""); }}>
            <b>{n}</b><span>{sub}</span>
          </button>
        ))}
        <p className="muted small ss-credit">PoE 2 mods from the game's own files ({D.source}).</p>
      </nav>

      <div className="ss-main">
        {kind === "waystones" && <>
          <h2>Waystones</h2>
          <p className="muted small">Lights up the waystones worth running: none of the mods you tick, and at least the rewards you ask for.
            A waystone adds its mods' rewards up into the lines at the top (Item Rarity, Pack Size…), so rewards are minimums, not ticks.</p>
          <div className="ss-group ss-mins">
            <label className="small">Tier at least <input className="num" type="number" min={0} max={16} value={tier || ""} placeholder="any" onChange={(e) => setTier(Math.min(16, num(e.target.value)))} /></label>
            {MINS.map(([k, l]) => (
              <label key={k} className="small">{l} at least <input className="num" type="number" min={0} value={mins[k] || ""} placeholder="any"
                onChange={(e) => setMins((m) => ({ ...m, [k]: num(e.target.value) }))} />%</label>
            ))}
          </div>
          <h3 className="ss-sub">Mods you won't run</h3>
          {WAY_GROUPS.map(([g, t]) => <ModGroup key={g} title={t} mods={D.waystone.filter((m) => m.group === g)} on={avoid} set={setAvoid} filter="" />)}
        </>}

        {kind === "tablets" && <>
          <h2>Tablets</h2>
          <p className="muted small">Lights up tablets with any of the bonuses you tick. Pick the kinds of tablet first to see only their bonuses, or none for all of them.</p>
          <div className="ss-group">
            <h3>Kind of tablet</h3>
            {D.tabletTypes.map((t) => <Chip key={t.name} on={tTypes.includes(t.name)} label={t.name} cost={t.tok.length + 1} onClick={() => toggle(setTTypes, t.name)} />)}
          </div>
          <Filter value={filter} set={setFilter} n={tabletMods.length} />
          <ModGroup title="On any tablet" mods={tabletMods.filter((m) => m.tablets?.includes("Any"))} on={tMods} set={setTMods} filter={filter} />
          {D.tabletTypes.map((t) => t.name.replace(/ Tablet$/, "")).filter((k) => !tabletKinds.length || tabletKinds.includes(k)).map((k) => (
            <ModGroup key={k} title={`${k} Tablets`} mods={tabletMods.filter((m) => m.tablets?.includes(k) && !m.tablets.includes("Any"))} on={tMods} set={setTMods} filter={filter} />
          ))}
        </>}

        {kind === "relics" && <>
          <h2>Relics</h2>
          <p className="muted small">For the Trial of the Sekhemas: lights up relics with the boons you tick. Hover a mod to see which relic sizes can have it.</p>
          <Filter value={filter} set={setFilter} n={D.relic.length} />
          {RELIC_GROUPS.map(([g, t]) => <ModGroup key={g} title={t} mods={D.relic.filter((m) => m.group === g)} on={rMods} set={setRMods} filter={filter} />)}
          <AnyAll all={rAll} set={setRAll} />
        </>}

        {kind === "gear" && <>
          <h2>Gear and vendor</h2>
          <p className="muted small">Every mod gear can roll. Light up items in your stash or at a vendor. The number on each is how many characters it takes.</p>
          <div className="ss-group">
            <h3>Kind of item</h3>
            {GEAR_KIND.map((g) => <Chip key={g.label} on={gKind.includes(g.label)} label={g.label} cost={g.re.length + 1} tip={g.tip} onClick={() => toggle(setGKind, g.label)} />)}
          </div>
          <Filter value={filter} set={setFilter} n={D.gear.length} />
          {GEAR_GROUPS.map(([g, t]) => <ModGroup key={g} title={t} mods={D.gear.filter((m) => m.group === g)} on={gMods} set={setGMods} filter={filter} />)}
          <AnyAll all={gAll} set={setGAll} />
        </>}

        {kind === "prices" && <>
          <h2>My prices</h2>
          <p className="muted small">Lights up items you've put a price note on (“~price 5 exalted” or “~b/o 5 exalted”). Half prices like 0.5 are counted right.
            Prices set on a whole tab don't show on the items, and rates like “1/60” can't be compared, so those aren't found.</p>
          <div className="ss-group">
            <Chip on={how === "least"} label="At least" cost={0} onClick={() => setHow("least")} />
            <Chip on={how === "most"} label="At most" cost={0} onClick={() => setHow("most")} />
            <Chip on={how === "between"} label="Between" cost={0} onClick={() => setHow("between")} />
          </div>
          <div className="ss-group ss-row">
            <input className="num" type="number" min={how === "least" ? 1 : 0} value={a} onChange={(e) => setA(Math.max(how === "least" ? 1 : 0, num(e.target.value)))} />
            {how === "between" && <>and <input className="num" type="number" min={0} value={b} onChange={(e) => setB(num(e.target.value))} /></>}
            <select value={cur} onChange={(e) => setCur(e.target.value)}>
              <option value="ex">Exalted</option><option value="div">Divine</option><option value="chaos">Chaos</option>
            </select>
          </div>
        </>}

        {kind === "own" && <>
          <h2>Paste your own</h2>
          <p className="muted small">Any search, from a guide or a site: see how long it is, put it in game or keep it in F10.</p>
          <textarea className="ss-own" rows={4} value={own} placeholder='e.g. "!ra m|coo" "tier (1[5-6])\)"' onChange={(e) => setOwn(e.target.value)} />
        </>}

        <div className="ss-bar">
          <code className="ss-text">{text || "Pick something above."}</code>
          <div className="ss-actions">
            <RoomBar used={text.length} />
            <button className="small" disabled={!text} onClick={copy}>Copy</button>
            <button className="small" disabled={!text} title="Open your stash or a vendor in game first" onClick={put}>Put in game</button>
            <button className="small" disabled={!text} onClick={save}>Save to F10</button>
            {kind === "waystones" && <button className="small" disabled={busyTrade}
              title="Opens the trade site with waystones like these for sale (instant buyout, cheapest first): for when you'd rather buy them rolled"
              onClick={onTrade}>{busyTrade ? "Searching…" : "Search on trade"}</button>}
            {kind !== "prices" && kind !== "own" && <button className="small link" disabled={!text} onClick={start}>Start over</button>}
            {note && <span className="muted small">{note}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
