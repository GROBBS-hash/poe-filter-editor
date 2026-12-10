import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { friendly } from "./errors";
import Maps from "./Maps";
import { RoomBar } from "./RoomBar";
import flaskData from "../core/data/poe1_flask_mods.json";
import "./stash-searches.css";

/** Stash searches (10 Dec 2026, layout B he picked): kinds of search down the left, quick picks on the right,
 * and the search with its room-left dots, Copy, Put in game and Save to F10 always at the bottom. */

type Kind = "maps" | "gear" | "flasks" | "recipe" | "money" | "prices" | "build" | "own";
const KINDS: [Kind, string, string][] = [
  ["maps", "Maps", "Mods to avoid, minimums"],
  ["gear", "Gear and vendor", "Links, sockets, speed"],
  ["flasks", "Flasks", "The mods you want"],
  ["recipe", "Chaos recipe", "Unidentified rares by slot"],
  ["money", "Worth money", "Priced from poe.ninja"],
  ["prices", "My prices", "What you've priced over X"],
  ["build", "My build", "Gems for your build, your map searches"],
  ["own", "Paste your own", "Any search, checked for length"],
];

type Pick = { label: string; re: string; tip?: string };
type SearchString = { name: string; text: string };
type SearchView = { saved: SearchString[]; made: SearchString[] };

/** Common vendor and stash picks. The game searches the item's whole text, case doesn't matter. */
const GEAR: { group: string; picks: Pick[] }[] = [
  { group: "Links and sockets", picks: [
    { label: "6-link", re: "(\\w-){5}\\w", tip: "Six linked sockets" },
    { label: "5-link", re: "(\\w-){4}\\w", tip: "Five or more linked sockets" },
    { label: "4-link", re: "(\\w-){3}\\w", tip: "Four or more linked sockets" },
    { label: "3-link", re: "-\\w-\\w", tip: "Three or more linked sockets" },
    { label: "R-G-B", re: "r-g-b|r-b-g|b-r-g|b-g-r|g-r-b|g-b-r", tip: "A red, green and blue socket linked: sells for a Chromatic Orb" },
    { label: "6 sockets", re: "ts: (\\w[- ]){5}\\w", tip: "Six sockets, linked or not: sells for 7 Jeweller's Orbs" },
  ] },
  { group: "Mods", picks: [
    { label: "Move speed", re: "nt sp", tip: "Any movement speed" },
    { label: "Move speed 20%+", re: "([23]\\d)% increased mov", tip: "Boots with at least 20% movement speed" },
    { label: "Max life", re: "to maximum life" },
    { label: "Resistances", re: "all elemental|to (fire|cold|lightning) res" },
    { label: "+1 gem levels", re: "\\+1 to level of all", tip: "Wands, sceptres and amulets with +1 to a kind of gem" },
    { label: "Spell damage", re: "spell dam" },
  ] },
  { group: "Kind of item", picks: [
    { label: "Rare", re: "y: rare" },
    { label: "Unique", re: "y: uniq" },
    { label: "Influenced", re: "(shaper|elder|crusader|redeemer|hunter|warlord) item", tip: "Shaper, Elder or a Conqueror's influence" },
    { label: "Item level 86+", re: "m level: (8[6-9]|9\\d|100)", tip: "The best bases for crafting" },
    { label: "Quality gems", re: "quality: \\+", tip: "Gems with quality: sell them for Gemcutter's Prisms" },
  ] },
];

const SLOTS: Pick[] = [
  { label: "Helmets", re: "helm" }, { label: "Body armours", re: "bod" }, { label: "Gloves", re: "glo" }, { label: "Boots", re: "boo" },
  { label: "Belts", re: "bel" }, { label: "Rings", re: "rin" }, { label: "Amulets", re: "amu" },
  { label: "Two-handed", re: "two h" }, { label: "One-handed", re: "one h" }, { label: "Bows", re: "bow" }, { label: "Wands", re: "wan" }, { label: "Shields", re: "shi" },
];

/** poe.ninja categories that are items you keep in a stash tab. */
const MONEY_CATS: [string, string][] = [
  ["DivinationCard", "Divination cards"], ["Essence", "Essences"], ["Fossil", "Fossils"], ["Oil", "Oils"], ["Tattoo", "Tattoos"],
  ["Runegraft", "Runegrafts"], ["Omen", "Omens"], ["Fragment", "Fragments"], ["Currency", "Currency"], ["Beast", "Beasts"],
  ["Thread", "Threads"], ["AllflameEmber", "Allflame Embers"], ["Corpse", "Corpses"], ["Wombgift", "Wombgifts"], ["Astrolabe", "Astrolabes"],
];

type Family = { kind: string; label: string; tiers: { name: string; lvl: number; token: string }[] };
const FAMILIES: Family[] = (flaskData as { families: Family[] }).families;

/** "increased Duration" → "Increased Duration". */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Escapes a piece of text so the search reads it literally. */
const lit = (s: string) => s.replace(/["\\]/g, "").replace(/[.*+?^${}()|[\]]/g, "\\$&");
/** "a|b" in one pair of quotes (any of them) or "a" "b" (all of them). */
const combine = (parts: string[], all: boolean) => parts.length === 0 ? "" : all ? parts.map((p) => `"${p}"`).join(" ") : `"${parts.join("|")}"`;

/** A whole number of at least n, as a regex (e.g. 15 → 1[5-9]|[2-9]\d|\d{3,}). */
function atLeast(n: number): string {
  if (n <= 1) return "\\d+";
  const s = String(Math.floor(n));
  const alts = [s];
  for (let i = s.length - 1; i >= 0; i--) {
    const d = +s[i];
    if (d === 9) continue;
    const rest = "\\d".repeat(s.length - i - 1);
    alts.push(s.slice(0, i) + (d + 1 === 9 ? "9" : `[${d + 1}-9]`) + rest);
  }
  alts.push(`\\d{${s.length + 1},}`);
  return `(${alts.join("|")})`;
}

/** The chip a pick shows: its name and how many characters it takes. */
function Chip({ on, label, cost, tip, onClick }: { on: boolean; label: string; cost: number; tip?: string; onClick: () => void }) {
  return (
    <button className={`ss-chip ${on ? "on" : ""}`} aria-pressed={on} title={tip} onClick={onClick}>
      {label}{cost > 0 && <span className="ss-cost">· {cost}</span>}
    </button>
  );
}

export default function StashSearches() {
  const [kind, setKind] = useState<Kind>("gear");
  const [note, setNote] = useState("");
  const flash = (s: string) => { setNote(s); window.setTimeout(() => setNote((n) => (n === s ? "" : n)), 2500); };

  // Gear and vendor
  const [gear, setGear] = useState<string[]>([]);
  const [gearAll, setGearAll] = useState(false);
  // Flasks
  const [flasks, setFlasks] = useState<string[]>([]);
  const [tiers, setTiers] = useState(2);
  const [both, setBoth] = useState(true);
  // Chaos recipe
  const [slots, setSlots] = useState<string[]>([]);
  const [regal, setRegal] = useState(false);
  // Worth money
  const [cat, setCat] = useState("DivinationCard");
  const [min, setMin] = useState(10);
  const [list, setList] = useState<{ rows: [string, number, string][]; unit: string } | null>(null);
  const [listErr, setListErr] = useState("");
  // My prices
  const [over, setOver] = useState(1);
  const [cur, setCur] = useState("div");
  // My build
  const [made, setMade] = useState<SearchString[] | null>(null);
  // Paste your own
  const [own, setOwn] = useState("");

  useEffect(() => {
    if (kind !== "money") return;
    setListErr("");
    invoke<[[string, number, string][], string]>("stash_price_list", { cat }).then(([rows, unit]) => setList({ rows, unit })).catch((e) => { setList(null); setListErr(friendly(e)); });
  }, [kind, cat]);
  useEffect(() => { if (kind === "build") invoke<SearchView>("searches_get").then((v) => setMade(v.made)).catch(() => setMade([])); }, [kind]);

  const allGear = GEAR.flatMap((g) => g.picks);
  const flaskToks = (f: Family) => f.tiers.slice(0, tiers === 0 ? f.tiers.length : tiers).map((t) => lit(t.token));

  const money = useMemo(() => {
    if (!list) return { text: "", fit: 0, rows: [] as [string, number, string][] };
    const rows = list.rows.filter((r) => r[1] >= min);
    const toks: string[] = [];
    let fit = 0;
    for (const r of rows) {
      const t = lit(r[2]);
      if (toks.includes(t)) { fit++; continue; }
      if (combine([...toks, t], false).length > 250) break;
      toks.push(t); fit++;
    }
    return { text: combine(toks, false), fit, rows };
  }, [list, min]);

  // The search for the kind picked, and a name for it in the F10 Searches window.
  const [text, name]: [string, string] = (() => {
    switch (kind) {
      case "gear": {
        const picks = allGear.filter((p) => gear.includes(p.label));
        return [combine(picks.map((p) => p.re), gearAll), `Gear: ${picks.map((p) => p.label).join(gearAll ? " + " : " or ")}`];
      }
      case "flasks": {
        const fams = FAMILIES.filter((f) => flasks.includes(f.label));
        const pre = fams.filter((f) => f.kind === "prefix").flatMap(flaskToks);
        const suf = fams.filter((f) => f.kind === "suffix").flatMap(flaskToks);
        const t = both && pre.length && suf.length ? `${combine(pre, false)} ${combine(suf, false)}` : combine([...pre, ...suf], false);
        return [t, `Flasks: ${fams.map((f) => f.tiers[0].name).join(", ")}`];
      }
      case "recipe": {
        const lvl = regal ? "m level: (7[5-9]|[89]\\d)" : "m level: (6\\d|7[0-4])";
        const sl = SLOTS.filter((s) => slots.includes(s.label));
        const parts = ["y: rare", "unid", lvl];
        if (sl.length) parts.push(`s: (${sl.map((s) => s.re).join("|")})`);
        return [combine(parts, true), `${regal ? "Regal" : "Chaos"} recipe${sl.length ? `: ${sl.map((s) => s.label.toLowerCase()).join(", ")}` : ""}`];
      }
      case "money": return [money.text, `Worth ${min}+ ${list?.unit ?? "chaos"}: ${MONEY_CATS.find((c) => c[0] === cat)?.[1] ?? cat}`];
      case "prices": return [`"(price|b/o) ${atLeast(over)}(\\.\\d+)? ${cur}"`, `My prices: ${over}+ ${cur === "div" ? "divine" : cur}`];
      case "own": return [own.trim(), "My search"];
      default: return ["", ""];
    }
  })();

  const copy = () => invoke("copy_text", { text }).then(() => flash("Copied")).catch((e) => flash(friendly(e)));
  const put = () => invoke("search_type", { text }).then(() => flash("Put in the game's search box")).catch((e) => flash(friendly(e)));
  const save = async (n: string, t: string) => {
    try {
      const v = await invoke<SearchView>("searches_get");
      if (v.saved.some((s) => s.text === t)) { flash("Already in your F10 searches"); return; }
      await invoke("searches_save", { list: [...v.saved, { name: n, text: t }] });
      flash("Saved: it's in the F10 Searches window");
    } catch (e) { flash(friendly(e)); }
  };
  const toggle = (set: (f: (v: string[]) => string[]) => void, k: string) => set((arr) => (arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k]));

  return (
    <div className="ss-page">
      <nav className="ss-side" aria-label="Kinds of search">
        {KINDS.map(([k, n, sub]) => (
          <button key={k} className={`ss-kind ${kind === k ? "on" : ""}`} aria-current={kind === k} onClick={() => setKind(k)}>
            <b>{n}</b><span>{sub}</span>
          </button>
        ))}
        <p className="muted small ss-credit">Map mods and flask data from{" "}
          <button className="link small" onClick={() => invoke("open_url", { url: "https://poe.re" })}>poe.re</button> and RePoE. Prices from poe.ninja.</p>
      </nav>

      <div className="ss-main">
        {kind === "maps" && <Maps />}

        {kind === "gear" && <>
          <h2>Gear and vendor</h2>
          <p className="muted small">Light up items in your stash or at a vendor. The number on each is how many characters it takes.</p>
          {GEAR.map((g) => (
            <div key={g.group} className="ss-group">
              <h3>{g.group}</h3>
              {g.picks.map((p) => <Chip key={p.label} on={gear.includes(p.label)} label={p.label} cost={p.re.length + 1} tip={p.tip} onClick={() => toggle(setGear, p.label)} />)}
            </div>
          ))}
          <div className="ss-group">
            <h3>Light up items with</h3>
            <Chip on={!gearAll} label="Any of these" cost={0} onClick={() => setGearAll(false)} />
            <Chip on={gearAll} label="All of these" cost={0} onClick={() => setGearAll(true)} />
          </div>
        </>}

        {kind === "flasks" && <>
          <h2>Flasks</h2>
          <p className="muted small">Tick the mods you want. Magic flasks are named after their mods, so the search looks for those names.</p>
          <div className="ss-group">
            <h3>Which tiers</h3>
            {[[1, "Best tier only"], [2, "Best 2 tiers"], [0, "Any tier"]].map(([v, l]) => <Chip key={v} on={tiers === v} label={l as string} cost={0} onClick={() => setTiers(v as number)} />)}
            <span className="ss-gap" />
            <Chip on={both} label="Needs a prefix and a suffix" cost={0} tip="Only flasks with one of your prefixes AND one of your suffixes" onClick={() => setBoth(true)} />
            <Chip on={!both} label="Either is fine" cost={0} onClick={() => setBoth(false)} />
          </div>
          {(["prefix", "suffix"] as const).map((k) => (
            <div key={k} className="ss-group">
              <h3>{k === "prefix" ? "Prefixes (first word of the name)" : "Suffixes (“of the …”)"}</h3>
              <div className="ss-fams">
                {FAMILIES.filter((f) => f.kind === k).map((f) => {
                  const toks = flaskToks(f);
                  const shown = f.tiers.slice(0, tiers === 0 ? f.tiers.length : tiers);
                  return (
                    <button key={f.label} className={`ss-fam ${flasks.includes(f.label) ? "on" : ""}`} aria-pressed={flasks.includes(f.label)} onClick={() => toggle(setFlasks, f.label)}
                      title={f.label}>
                      <span className="ss-fam-what">{cap(f.label.split(" · ")[0].replace(/^#% |^\+# to /, ""))}</span>
                      <span className="ss-fam-names">{shown.map((t) => `${t.name} (ilvl ${t.lvl})`).join(", ")}<span className="ss-cost"> · {toks.join("|").length + 1}</span></span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </>}

        {kind === "recipe" && <>
          <h2>Chaos recipe</h2>
          <p className="muted small">A full set of unidentified rares, item level 60 to 74, sells to a vendor for 2 Chaos Orbs (75 and up: a Regal Orb).
            Pick the slots you're short of, or none for every rare that counts.</p>
          <div className="ss-group">
            <h3>Recipe</h3>
            <Chip on={!regal} label="Chaos (item level 60-74)" cost={0} onClick={() => setRegal(false)} />
            <Chip on={regal} label="Regal (item level 75+)" cost={0} onClick={() => setRegal(true)} />
          </div>
          <div className="ss-group">
            <h3>Slots</h3>
            {SLOTS.map((s) => <Chip key={s.label} on={slots.includes(s.label)} label={s.label} cost={s.re.length + 1} onClick={() => toggle(setSlots, s.label)} />)}
          </div>
        </>}

        {kind === "money" && <>
          <h2>Worth money</h2>
          <p className="muted small">Lights up everything in one kind that poe.ninja prices at or above your amount, dearest first, as many as fit.</p>
          <div className="ss-group ss-row">
            <select value={cat} onChange={(e) => setCat(e.target.value)}>{MONEY_CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <label className="small">worth at least <input className="num" type="number" min={0} value={min} onChange={(e) => setMin(Math.max(0, +e.target.value || 0))} /> {list?.unit ?? "chaos"}</label>
          </div>
          {listErr && <p className="warn-text small">{listErr}</p>}
          {list && (
            <ul className="ss-worth">
              {money.rows.slice(0, 60).map((r, i) => (
                <li key={r[0]} className={i < money.fit ? "" : "left"}>
                  <span>{r[0]}</span><span className="ss-val">{r[1] >= 10 ? Math.round(r[1]) : r[1].toFixed(1)} {list.unit}</span>
                  <span className="muted small">{i < money.fit ? "in the search" : "didn't fit"}</span>
                </li>
              ))}
              {money.rows.length === 0 && <li className="muted">Nothing in this kind is worth that much.</li>}
            </ul>
          )}
        </>}

        {kind === "prices" && <>
          <h2>My prices</h2>
          <p className="muted small">Lights up items you've put a price note on (“~price” or “~b/o”) at or above an amount. Prices set on a whole tab don't show on the items, so they aren't found.</p>
          <div className="ss-group ss-row">
            <label className="small">priced at least <input className="num" type="number" min={1} value={over} onChange={(e) => setOver(Math.max(1, Math.floor(+e.target.value || 1)))} /></label>
            <select value={cur} onChange={(e) => setCur(e.target.value)}>
              <option value="div">Divine</option><option value="chaos">Chaos</option><option value="exa">Exalted</option>
            </select>
          </div>
        </>}

        {kind === "build" && <>
          <h2>My build</h2>
          <p className="muted small">Made for you from My build and the Map mods page. They're in the F10 Searches window too.</p>
          {made === null ? <p className="muted">Loading…</p> : made.length === 0 ? <p className="muted">Nothing yet: add your Path of Building link on My build.</p> : (
            <div className="ss-made">
              {made.map((m) => (
                <div key={m.name} className="ss-made-row">
                  <b>{m.name}</b>
                  <code>{m.text}</code>
                  <div className="ss-actions">
                    <RoomBar used={m.text.length} />
                    <button className="small" onClick={() => invoke("copy_text", { text: m.text }).then(() => flash("Copied"))}>Copy</button>
                    <button className="small" onClick={() => invoke("search_type", { text: m.text }).then(() => flash("Put in the game's search box")).catch((e) => flash(friendly(e)))}>Put in game</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>}

        {kind === "own" && <>
          <h2>Paste your own</h2>
          <p className="muted small">Any search, from a guide or a site like poe.re: see how long it is, put it in game or keep it in F10.</p>
          <textarea className="ss-own" rows={4} value={own} placeholder='e.g. "!eflec|t reg" "las d.*[8-9]\d%"' onChange={(e) => setOwn(e.target.value)} />
        </>}

        {kind !== "maps" && kind !== "build" && (
          <div className="ss-bar">
            <code className="ss-text">{text || "Pick something above."}</code>
            <div className="ss-actions">
              <RoomBar used={text.length} />
              <button className="small" disabled={!text} onClick={copy}>Copy</button>
              <button className="small" disabled={!text} title="Open your stash or a vendor in game first" onClick={put}>Put in game</button>
              <button className="small" disabled={!text} onClick={() => save(name, text)}>Save to F10</button>
              {note && <span className="muted small">{note}</span>}
            </div>
          </div>
        )}
        {(kind === "build") && note && <p className="muted small">{note}</p>}
      </div>
    </div>
  );
}
