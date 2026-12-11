import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { friendly } from "./errors";
import { RoomBar, SEARCH_LIMIT } from "./RoomBar";
import "./stash-searches.css";

/** Stash searches for PoE 2 (11 Dec 2026, for the 1.0 launch: "add all the stuff we've added for PoE one that's
 * relevant for PoE two"). Same layout as PoE 1's page: kinds down the left, picks on the right, and the search with
 * its room-left dots, Copy, Put in game and Save to F10 at the bottom. Waystone, tablet and relic mods come from
 * poe.re; the search text is made in the app (core/src/poe2search.rs). */

type Kind = "waystones" | "tablets" | "relics" | "gear" | "money" | "prices" | "own";
const KINDS: [Kind, string, string][] = [
  ["waystones", "Waystones", "Mods to avoid, tier, minimums"],
  ["tablets", "Tablets", "Precursor tablets by kind and mod"],
  ["relics", "Relics", "Sanctum relic mods"],
  ["gear", "Gear and vendor", "Sockets, speed, resistances"],
  ["money", "Worth money", "Priced from poe.ninja"],
  ["prices", "My prices", "What you've priced over X"],
  ["own", "Paste your own", "Any search, checked for length"],
];

type Mod = { id: number; text: string; token: string; prefix: boolean; name: string; tags: string[]; trade_id: string | null };
type Lists = { waystone: Mod[]; tablet: Mod[]; relic: Mod[]; source: string };
type Waystone = { avoid: number[]; want: number[]; want_all: boolean; tier_min: number | null; tier_max: number | null; rarity: string[];
  corrupted: string; delirious: boolean; item_rarity: number | null; drop_chance: number | null; pack_size: number | null;
  monster_rarity: number | null; revives_min: number | null };
type Tablet = { want: number[]; want_all: boolean; kinds: string[]; rarity: string[]; uses_min: number | null };
type Relic = { want: number[]; want_all: boolean };
type Searches = { waystone: Waystone; tablet: Tablet; relic: Relic };
type Texts = { waystone: string; waystone_name: string; tablet: string; relic: string };
type SearchString = { name: string; text: string };
type SearchView = { saved: SearchString[]; made: SearchString[] };
type Pick = { label: string; re: string; tip?: string };

/** The kinds of tablet (same order as core's TABLET_KINDS). */
const TABLET_KINDS: [string, string][] = [["default", "Irradiated"], ["breach", "Breach"], ["delirium", "Delirium"], ["ritual", "Ritual"],
  ["expedition", "Expedition"], ["abyss", "Abyss"], ["incursion", "Temple"], ["map_boss", "Overseer"]];
const KIND_NAME: Record<string, string> = Object.fromEntries(TABLET_KINDS);
KIND_NAME.default = "Any tablet";

/** A waystone's own lines (what the minimums look at). */
const WAYSTONE_NUMBERS: [keyof Waystone, string][] = [["item_rarity", "Item rarity"], ["drop_chance", "Waystone drop chance"],
  ["pack_size", "Monster pack size"], ["monster_rarity", "Monster rarity"]];

/** Common PoE 2 vendor and stash picks. The game searches the item's whole text, case doesn't matter. */
const GEAR: { group: string; picks: Pick[] }[] = [
  { group: "Kind of item", picks: [
    { label: "Rare", re: "y: rare" },
    { label: "Unique", re: "y: uniq" },
    { label: "Magic", re: "y: magi" },
    { label: "Unidentified", re: "unid" },
    { label: "Corrupted", re: "corr" },
    { label: "Item level 80+", re: "m level: [89]\\d", tip: "The best bases for crafting" },
    { label: "Quality 20%+", re: "y: \\+([2-9]\\d)%", tip: "Items and gems with at least 20% quality (the cap is 50% from 1.0)" },
    { label: "Rune socket", re: "ts: s", tip: "Has at least one rune socket" },
    { label: "2+ rune sockets", re: "ts: s s", tip: "Has two or more rune sockets" },
  ] },
  { group: "Mods", picks: [
    { label: "Move speed", re: "nt sp", tip: "Any movement speed" },
    { label: "Move speed 25%+", re: "(2[5-9]|3\\d)% increased mov", tip: "Boots with at least 25% movement speed" },
    { label: "Max life", re: "to maximum life" },
    { label: "Energy shield", re: "to maximum energy" },
    { label: "Spirit", re: "to spirit" },
    { label: "Resistances", re: "to (fire|cold|lightning|chaos|all elemental) res" },
    { label: "+ skill levels", re: "level of all", tip: "+# to Level of all Spell, Minion, Melee… Skills" },
    { label: "Spell damage", re: "spell dam" },
    { label: "Physical damage", re: "physical dam", tip: "Adds # to # Physical Damage, increased Physical Damage" },
    { label: "Attack speed", re: "attack sp" },
    { label: "Cast speed", re: "cast sp" },
    { label: "Critical", re: "critical" },
    { label: "Item rarity", re: "rarity of items", tip: "Increased Rarity of Items found" },
  ] },
];

/** poe.ninja's PoE 2 categories (the ones the price job downloads). */
const MONEY_CATS: [string, string][] = [
  ["Currency", "Currency"], ["Runes", "Runes"], ["Essences", "Essences"], ["SoulCores", "Soul cores"], ["UncutGems", "Uncut gems"],
  ["LineageSupportGems", "Lineage supports"], ["Ritual", "Omens"], ["Idols", "Idols"], ["Breach", "Breach"], ["Delirium", "Distilled emotions"],
  ["Abyss", "Abyss"], ["Expedition", "Expedition"], ["Fragments", "Fragments"],
];

const lit = (s: string) => s.replace(/["\\]/g, "").replace(/[.*+?^${}()|[\]]/g, "\\$&");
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

function Chip({ on, label, cost, tip, onClick }: { on: boolean; label: string; cost: number; tip?: string; onClick: () => void }) {
  return (
    <button className={`ss-chip ${on ? "on" : ""}`} aria-pressed={on} title={tip} onClick={onClick}>
      {label}{cost > 0 && <span className="ss-cost">· {cost}</span>}
    </button>
  );
}

const num = (v: string) => (v === "" ? null : Math.max(0, Math.min(999, Math.round(+v) || 0)));
const flip = (arr: number[], id: number) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
const flipS = (arr: string[], k: string) => (arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k]);

function Rarity({ value, set }: { value: string[]; set: (v: string[]) => void }) {
  return <>{["normal", "magic", "rare"].map((r) => <Chip key={r} on={value.includes(r)} label={r[0].toUpperCase() + r.slice(1)} cost={0} onClick={() => set(flipS(value, r))} />)}</>;
}

function AnyAll({ all, set, n }: { all: boolean; set: (v: boolean) => void; n: number }) {
  if (n < 2) return null;
  return (
    <div className="ss-group">
      <h3>Light up items with</h3>
      <Chip on={!all} label="Any of these mods" cost={0} onClick={() => set(false)} />
      <Chip on={all} label="All of these mods" cost={0} onClick={() => set(true)} />
    </div>
  );
}

/** A list of mods to want (and, for waystones, to avoid), with a find box. */
function ModList({ mods, want, avoid, onWant, onAvoid, filter }: { mods: Mod[]; want: number[]; avoid?: number[]; onWant: (id: number) => void;
  onAvoid?: (id: number) => void; filter?: (m: Mod) => boolean }) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = mods.filter((m) => (!filter || filter(m)) && words.every((w) => `${m.text} ${m.name}`.toLowerCase().includes(w)));
  return (
    <>
      <input className="text" placeholder="Find a mod, e.g. cold, curse, gold" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="map-mods">
        {shown.map((m) => {
          const bad = !!avoid?.includes(m.id);
          const good = want.includes(m.id);
          return (
            <div key={m.id} className={`p2-mod ${bad ? "bad" : good ? "good" : ""}`}>
              <span>{m.text}{m.name && <span className="muted small"> ({m.name})</span>}
                <span className="ss-cost" title="Characters it adds to the search">· {m.token.length + 1}</span></span>
              <span className="p2-mod-actions">
                {onAvoid && <button className={`ss-chip ${bad ? "on" : ""}`} aria-pressed={bad} onClick={() => onAvoid(m.id)}>Avoid</button>}
                <button className={`ss-chip ${good ? "on" : ""}`} aria-pressed={good} onClick={() => onWant(m.id)}>Want</button>
              </span>
            </div>
          );
        })}
        {shown.length === 0 && <p className="muted small">No mod has those words.</p>}
      </div>
    </>
  );
}

export default function Poe2Searches() {
  const [kind, setKind] = useState<Kind>("waystones");
  const [note, setNote] = useState("");
  const flash = (s: string) => { setNote(s); window.setTimeout(() => setNote((n) => (n === s ? "" : n)), 2500); };

  const [lists, setLists] = useState<Lists | null>(null);
  const [s, setS] = useState<Searches | null>(null);
  const [texts, setTexts] = useState<Texts>({ waystone: "", waystone_name: "", tablet: "", relic: "" });
  const [loadErr, setLoadErr] = useState("");
  const [pasted, setPasted] = useState("");
  const [pasteNote, setPasteNote] = useState("");
  const loaded = useRef(false);

  // Gear, money, prices, own
  const [gear, setGear] = useState<string[]>([]);
  const [gearAll, setGearAll] = useState(false);
  const [cat, setCat] = useState("Currency");
  const [min, setMin] = useState(1);
  const [list, setList] = useState<{ rows: [string, number, string][]; unit: string } | null>(null);
  const [listErr, setListErr] = useState("");
  const [over, setOver] = useState(1);
  const [cur, setCur] = useState("div");
  const [own, setOwn] = useState("");

  useEffect(() => {
    invoke<{ lists: Lists; saved: Searches }>("poe2_search_get")
      .then((v) => { setLists(v.lists); setS(v.saved); loaded.current = true; })
      .catch((e) => setLoadErr(friendly(e)));
  }, []);
  // Each change: the new search text, and keep the picks (a moment later, so typing a number doesn't save every key).
  useEffect(() => {
    if (!s || !loaded.current) return;
    invoke<Texts>("poe2_search_text", { searches: s }).then(setTexts).catch(() => {});
    const t = window.setTimeout(() => { invoke("poe2_search_save", { searches: s }).catch(() => {}); }, 400);
    return () => window.clearTimeout(t);
  }, [s]);
  useEffect(() => {
    if (kind !== "money") return;
    setListErr("");
    invoke<[[string, number, string][], string]>("stash_price_list", { cat }).then(([rows, unit]) => setList({ rows, unit })).catch((e) => { setList(null); setListErr(friendly(e)); });
  }, [kind, cat]);

  const money = useMemo(() => {
    if (!list) return { text: "", fit: 0, rows: [] as [string, number, string][] };
    const rows = list.rows.filter((r) => r[1] >= min);
    const toks: string[] = [];
    let fit = 0;
    for (const r of rows) {
      const t = lit(r[2]);
      if (toks.includes(t)) { fit++; continue; }
      if (combine([...toks, t], false).length > SEARCH_LIMIT) break;
      toks.push(t); fit++;
    }
    return { text: combine(toks, false), fit, rows };
  }, [list, min]);

  const setW = (p: Partial<Waystone>) => setS((x) => (x ? { ...x, waystone: { ...x.waystone, ...p } } : x));
  const setT = (p: Partial<Tablet>) => setS((x) => (x ? { ...x, tablet: { ...x.tablet, ...p } } : x));
  const setR = (p: Partial<Relic>) => setS((x) => (x ? { ...x, relic: { ...x.relic, ...p } } : x));

  const allGear = GEAR.flatMap((g) => g.picks);
  const [text, name]: [string, string] = (() => {
    switch (kind) {
      case "waystones": return [texts.waystone, texts.waystone_name];
      case "tablets": return [texts.tablet, `Tablets${s?.tablet.kinds.length ? `: ${s.tablet.kinds.map((k) => KIND_NAME[k] ?? k).join(", ")}` : ""}`];
      case "relics": return [texts.relic, `Relics: ${s?.relic.want.length ?? 0} mod${s?.relic.want.length === 1 ? "" : "s"}`];
      case "gear": {
        const picks = allGear.filter((p) => gear.includes(p.label));
        return [combine(picks.map((p) => p.re), gearAll), `Gear: ${picks.map((p) => p.label).join(gearAll ? " + " : " or ")}`];
      }
      case "money": return [money.text, `Worth ${min}+ ${list?.unit ?? "exalted"}: ${MONEY_CATS.find((c) => c[0] === cat)?.[1] ?? cat}`];
      case "prices": return [`"(price|b/o) ${atLeast(over)}(\\.\\d+)? ${cur}"`, `My prices: ${over}+ ${cur === "div" ? "divine" : cur === "exa" ? "exalted" : cur}`];
      case "own": return [own.trim(), "My search"];
      default: return ["", ""];
    }
  })();

  const copy = () => invoke("copy_text", { text }).then(() => flash("Copied")).catch((e) => flash(friendly(e)));
  const put = () => invoke("search_type", { text }).then(() => flash("Put in the game's search box")).catch((e) => flash(friendly(e)));
  const save = async (n: string, t: string) => {
    try {
      const v = await invoke<SearchView>("searches_get");
      if (v.saved.some((x) => x.text === t)) { flash("Already in your F10 searches"); return; }
      await invoke("searches_save", { list: [...v.saved, { name: n, text: t }] });
      flash("Saved: it's in the F10 Searches window");
    } catch (e) { flash(friendly(e)); }
  };
  const readPasted = async () => {
    if (!s) return;
    const ids = await invoke<number[]>("poe2_avoid_from_regex", { text: pasted }).catch(() => [] as number[]);
    if (ids.length) {
      setW({ avoid: ids, want: s.waystone.want.filter((x) => !ids.includes(x)) });
      setPasteNote(`Ticked Avoid on the ${ids.length} mod${ids.length === 1 ? "" : "s"} it hides. Ctrl+D on a waystone warns about the same ones.`);
    } else setPasteNote("Couldn't match its mods to the list below. You can still use it as it is: pick \"Paste your own\".");
  };

  const waiting = !lists || !s;
  const w = s?.waystone;
  const t = s?.tablet;

  return (
    <div className="ss-page">
      <nav className="ss-side" aria-label="Kinds of search">
        {KINDS.map(([k, n, sub]) => (
          <button key={k} className={`ss-kind ${kind === k ? "on" : ""}`} aria-current={kind === k} onClick={() => setKind(k)}>
            <b>{n}</b><span>{sub}</span>
          </button>
        ))}
        <p className="muted small ss-credit">Waystone, tablet and relic mods from{" "}
          <button className="link small" onClick={() => invoke("open_url", { url: "https://poe2.re" })}>poe.re</button>{lists ? ` (${lists.source})` : ""}. Prices from poe.ninja.</p>
      </nav>

      <div className="ss-main">
        {loadErr && <p className="warn-text small">{loadErr}</p>}
        {["waystones", "tablets", "relics"].includes(kind) && waiting && !loadErr && <p className="muted">Loading the mod lists…</p>}

        {kind === "waystones" && w && lists && <>
          <h2>Waystones</h2>
          <p className="muted small">Hides waystones with a mod you can't run, and lights up only the tier, rarity and numbers you want.
            Tick <b>Avoid</b> on mods your build can't do; Ctrl+D on a waystone warns about them too.</p>
          <div className="ss-group ss-row">
            <label className="small">Tier from <input className="num" type="number" min={1} max={20} placeholder="any" value={w.tier_min ?? ""} onChange={(e) => setW({ tier_min: num(e.target.value) })} /></label>
            <label className="small">to <input className="num" type="number" min={1} max={20} placeholder="any" value={w.tier_max ?? ""} onChange={(e) => setW({ tier_max: num(e.target.value) })} /></label>
            <span className="ss-gap" />
            <Rarity value={w.rarity} set={(rarity) => setW({ rarity })} />
          </div>
          <div className="ss-group">
            <h3>Corrupted</h3>
            <Chip on={!w.corrupted} label="Either" cost={0} onClick={() => setW({ corrupted: "" })} />
            <Chip on={w.corrupted === "no"} label="Not corrupted" cost={0} tip="Ones you can still use currency on" onClick={() => setW({ corrupted: "no" })} />
            <Chip on={w.corrupted === "yes"} label="Corrupted only" cost={0} onClick={() => setW({ corrupted: "yes" })} />
            <span className="ss-gap" />
            <Chip on={w.delirious} label="Delirious only" cost={0} tip="Players in area are #% Delirious" onClick={() => setW({ delirious: !w.delirious })} />
          </div>
          <div className="ss-group">
            <h3>At least (in %; leave empty to not mind)</h3>
            <div className="map-wants">
              {WAYSTONE_NUMBERS.map(([k, label]) => (
                <label key={k}><span>{label}</span>
                  <input className="num" type="number" min={0} placeholder="any" value={(w[k] as number | null) ?? ""} onChange={(e) => setW({ [k]: num(e.target.value) } as Partial<Waystone>)} /></label>
              ))}
              <label><span>Revives</span>
                <input className="num" type="number" min={0} placeholder="any" value={w.revives_min ?? ""} onChange={(e) => setW({ revives_min: num(e.target.value) })} /></label>
            </div>
          </div>
          <div className="ss-group">
            <h3>Mods (avoid {w.avoid.length}, want {w.want.length})
              {(w.avoid.length > 0 || w.want.length > 0) && <button className="link small" onClick={() => setW({ avoid: [], want: [] })}> Clear</button>}</h3>
            <ModList mods={lists.waystone} want={w.want} avoid={w.avoid}
              onAvoid={(id) => setW({ avoid: flip(w.avoid, id), want: w.want.filter((x) => x !== id) })}
              onWant={(id) => setW({ want: flip(w.want, id), avoid: w.avoid.filter((x) => x !== id) })} />
          </div>
          <AnyAll all={w.want_all} n={w.want.length} set={(want_all) => setW({ want_all })} />
          <details className="small">
            <summary>Have a waystone search from a guide or poe2.re? Read its mods into the ticks</summary>
            <textarea className="ss-own" rows={2} value={pasted} placeholder='e.g. "!f l|sk|eble"' onChange={(e) => { setPasted(e.target.value); setPasteNote(""); }} />
            <button className="small" disabled={!pasted.trim()} onClick={readPasted}>Tick the mods it hides</button>
            {pasteNote && <p className="note small">{pasteNote}</p>}
          </details>
        </>}

        {kind === "tablets" && t && lists && <>
          <h2>Precursor tablets</h2>
          <p className="muted small">Lights up tablets of the kinds you pick with the mods you want. Pick no kind for every tablet.</p>
          <div className="ss-group">
            <h3>Kind</h3>
            {TABLET_KINDS.map(([k, l]) => <Chip key={k} on={t.kinds.includes(k)} label={l} cost={0} onClick={() => setT({ kinds: flipS(t.kinds, k) })} />)}
          </div>
          <div className="ss-group ss-row">
            <Rarity value={t.rarity} set={(rarity) => setT({ rarity })} />
            <label className="small">uses left at least <input className="num" type="number" min={0} placeholder="any" value={t.uses_min ?? ""} onChange={(e) => setT({ uses_min: num(e.target.value) })} /></label>
          </div>
          <div className="ss-group">
            <h3>Mods you want ({t.want.length}){t.want.length > 0 && <button className="link small" onClick={() => setT({ want: [] })}> Clear</button>}</h3>
            <ModList mods={lists.tablet} want={t.want} onWant={(id) => setT({ want: flip(t.want, id) })}
              filter={(m) => t.kinds.length === 0 || m.tags.some((g) => g === "default" || t.kinds.includes(g))} />
          </div>
          <AnyAll all={t.want_all} n={t.want.length} set={(want_all) => setT({ want_all })} />
        </>}

        {kind === "relics" && s && lists && <>
          <h2>Sanctum relics</h2>
          <p className="muted small">Lights up relics with the mods you want, e.g. for the Sanctum's relic altar.</p>
          <div className="ss-group">
            <h3>Mods you want ({s.relic.want.length}){s.relic.want.length > 0 && <button className="link small" onClick={() => setR({ want: [] })}> Clear</button>}</h3>
            <ModList mods={lists.relic} want={s.relic.want} onWant={(id) => setR({ want: flip(s.relic.want, id) })} />
          </div>
          <AnyAll all={s.relic.want_all} n={s.relic.want.length} set={(want_all) => setR({ want_all })} />
        </>}

        {kind === "gear" && <>
          <h2>Gear and vendor</h2>
          <p className="muted small">Light up items in your stash or at a vendor. The number on each is how many characters it takes.</p>
          {GEAR.map((g) => (
            <div key={g.group} className="ss-group">
              <h3>{g.group}</h3>
              {g.picks.map((p) => <Chip key={p.label} on={gear.includes(p.label)} label={p.label} cost={p.re.length + 1} tip={p.tip} onClick={() => setGear((a) => flipS(a, p.label))} />)}
            </div>
          ))}
          <div className="ss-group">
            <h3>Light up items with</h3>
            <Chip on={!gearAll} label="Any of these" cost={0} onClick={() => setGearAll(false)} />
            <Chip on={gearAll} label="All of these" cost={0} onClick={() => setGearAll(true)} />
          </div>
        </>}

        {kind === "money" && <>
          <h2>Worth money</h2>
          <p className="muted small">Lights up everything in one kind that poe.ninja prices at or above your amount, dearest first, as many as fit.</p>
          <div className="ss-group ss-row">
            <select value={cat} onChange={(e) => setCat(e.target.value)}>{MONEY_CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <label className="small">worth at least <input className="num" type="number" min={0} step="any" value={min} onChange={(e) => setMin(Math.max(0, +e.target.value || 0))} /> {list?.unit ?? "exalted"}</label>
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
              {money.rows.length === 0 && <li className="muted">Nothing in this kind is worth that much (yet: a new league has few prices on day one).</li>}
            </ul>
          )}
        </>}

        {kind === "prices" && <>
          <h2>My prices</h2>
          <p className="muted small">Lights up items you've put a price note on (“~price” or “~b/o”) at or above an amount. Prices set on a whole tab don't show on the items, so they aren't found.</p>
          <div className="ss-group ss-row">
            <label className="small">priced at least <input className="num" type="number" min={1} value={over} onChange={(e) => setOver(Math.max(1, Math.floor(+e.target.value || 1)))} /></label>
            <select value={cur} onChange={(e) => setCur(e.target.value)}>
              <option value="div">Divine</option><option value="exa">Exalted</option><option value="chaos">Chaos</option>
            </select>
          </div>
        </>}

        {kind === "own" && <>
          <h2>Paste your own</h2>
          <p className="muted small">Any search, from a guide or a site like poe2.re: see how long it is, put it in game or keep it in F10.</p>
          <textarea className="ss-own" rows={4} value={own} placeholder='e.g. "!f l|sk" "k s.*[2-9]\d%"' onChange={(e) => setOwn(e.target.value)} />
        </>}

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
      </div>
    </div>
  );
}
