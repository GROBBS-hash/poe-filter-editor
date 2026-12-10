import { Tip } from "./Help";
import { friendly } from "./errors";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useMemo, useRef, useState } from "react";
import { CurrencyIcon, ItemIcon } from "./icons";
import { MechArt } from "./mechArt";
import { RoomBar } from "./RoomBar";
import "./stash-searches.css";

type MapMod = { id: number; text: string; token: string; scary: number; nightmare: boolean; trade_id: string | null; danger: string | null };
type Wants = { quantity: number | null; pack_size: number | null; rarity: number | null; more_maps: number | null; more_currency: number | null;
  more_scarabs: number | null; more_cards: number | null; tier_min: number | null; kind: string; corrupted_ok: boolean; originator?: boolean;
  extras?: Extra[]; extras_any?: boolean; price_max?: number | null; instant?: boolean };
/** A line the map must have: the trade site's stat, its words, and the least it must be ("#" lines). */
type Extra = { id: string; text: string; min: number | null };
type ToolState = { mods: MapMod[]; bad: number[]; wants: Wants; source: string; pasted: string; use_pasted: boolean; pasted_add_wants?: boolean };
/** A saved build (My build page): each keeps its own map search. */
type Build = { id: string; name: string; active: boolean };
type Listing = { amount: number; currency: string; chaos: number | null; account: string; indexed: string; whisper: string; instant?: boolean };
type Result = { listings: Listing[]; summary: [number, number] | null; total: number; url: string; divine: number | null };

/** The stash search box takes up to 250 characters. */
const LIMIT = 250;

/** The three numbers every 3.30 map shows ("quantity" is the game's Atlas Drops line). */
const NUMBERS: [keyof Wants, string][] = [["quantity", "Atlas drops"], ["pack_size", "Monster pack size"], ["rarity", "Item rarity"]];
/** Lines older maps had; 3.30 maps on trade (9 Dec) no longer show them. */
const OLD_NUMBERS: [keyof Wants, string][] = [
  ["more_maps", "More maps"], ["more_currency", "More currency"], ["more_scarabs", "More threads"], ["more_cards", "More divination cards"],
];
const KINDS: [string, string][] = [["", "Any map"], ["nightmare", "Nightmare"], ["conqueror", "Conqueror"], ["elder", "Elder guardian"], ["shaper", "Shaper guardian"],
  ["blighted", "Blighted"], ["ravaged", "Blight-ravaged"]];
/** One click for the ones people buy maps for (checked on the trade site, 25 Nov). */
const QUICK: { m: string; label: string; id: string; text: string }[] = [
  { m: "shrines", label: "Terror Shrines", id: "enchant.stat_667284445", text: "Area is dominated by Terror Shrines" },
  { m: "shrines", label: "Extra shrines", id: "enchant.stat_1468737867", text: "Area contains an additional Shrine" },
  { m: "strongboxes", label: "Extra strongboxes", id: "enchant.stat_3240183538", text: "Area contains an additional Strongbox" },
  { m: "strongboxes", label: "Ambush", id: "enchant.stat_112276874", text: "Area's inhabitants are lying in ambush" },
  { m: "blight", label: "Blight", id: "enchant.stat_2459443694", text: "Area contains a Blight Encounter" },
  { m: "item:Vaal Orb", label: "Vaal Vessel", id: "implicit.stat_44159086", text: "Area contains an additional guarded Vaal Vessel" },
  { m: "item:Orb of Unmaking", label: "Extra atlas notable", id: "implicit.stat_2834034653", text: "Area is affected by an additional random Unallocated Notable Atlas Passives" },
];
const KIND_NAMES: Record<string, string> = { enchant: "Extra content", implicit: "Implicit", explicit: "Map mod", pseudo: "Total" };

/** "Must have" on the Maps page: search any line a map can carry, or click a common one. */
function MustHave({ wants, set }: { wants: Wants; set: (p: Partial<Wants>) => void }) {
  const [all, setAll] = useState<Extra[]>([]);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { invoke<Extra[]>("map_tool_stats").then(setAll).catch((e) => setErr(friendly(e))); }, []);
  const list = wants.extras ?? [];
  const has = (id: string) => list.some((x) => x.id === id);
  const add = (x: Extra) => { if (!has(x.id)) set({ extras: [...list, { id: x.id, text: x.text, min: null }] }); setQ(""); };
  const drop = (id: string) => set({ extras: list.filter((x) => x.id !== id) });
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  // Every word anywhere, then just the start of each word ("terror shrines" finds "Terror Shrine…" too).
  const found = words.join("").length < 2 ? [] : all.filter((s) => !has(s.id) && words.every((w) => s.text.toLowerCase().includes(w.replace(/s$/, "")))).slice(0, 14);
  return (
    <div className="map-must">
      <h3>Must have</h3>
      <div className="mm-quick">
        {QUICK.map((k) => (
          <button key={k.id} className={`mm-tile ${has(k.id) ? "on" : ""}`} aria-pressed={has(k.id)} title={k.text} onClick={() => (has(k.id) ? drop(k.id) : add({ id: k.id, text: k.text, min: null }))}>
            {k.m.startsWith("item:") ? <ItemIcon base={k.m.slice(5)} size={26} /> : <MechArt m={k.m} size={26} />}<span>{k.label}</span>
          </button>
        ))}
      </div>
      <input className="text mm-find" placeholder="Find any other line: shrine, beyond, totems, rare monsters…" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && found[0]) add(found[0]); if (e.key === "Escape") setQ(""); }} />
      {found.length > 0 && (
        <ul className="results mm-results">
          {found.map((s) => <li key={s.id} onClick={() => add(s)}><span>{s.text}</span><span className="muted small">{KIND_NAMES[s.id.split(".")[0]] ?? ""}</span></li>)}
        </ul>
      )}
      {words.join("").length >= 2 && found.length === 0 && <div className="muted small">{err || "No map line has those words."}</div>}
      {list.length > 0 && (
        <div className="mm-list">
          {list.map((x) => (
            <div key={x.id} className="mm-row">
              <span className="mm-text">{x.text}</span>
              {/#|an additional/.test(x.text) && !x.id.includes("|") && <label className="small">at least <input className="num" type="number" min={0} placeholder="any" value={x.min ?? ""}
                onChange={(e) => set({ extras: list.map((y) => (y.id === x.id ? { ...y, min: e.target.value === "" ? null : Math.max(0, +e.target.value || 0) } : y)) })} /></label>}
              <button className="link small" aria-label={`Remove ${x.text}`} onClick={() => drop(x.id)}>Remove</button>
            </div>
          ))}
          {list.length > 1 && (
            <div className="mm-any">
              <button className={!wants.extras_any ? "primary" : ""} onClick={() => set({ extras_any: false })}>All of these</button>
              <button className={wants.extras_any ? "primary" : ""} onClick={() => set({ extras_any: true })}>Any one of them</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Map tools: a stash regex that hides maps you can't run, and a trade search for maps you can. */
export default function Maps() {
  const [st, setSt] = useState<ToolState | null>(null);
  const [err, setErr] = useState("");
  const [regex, setRegex] = useState("");
  /** Just the minimums part (Atlas drops, pack size…), to add after a pasted search. */
  const [mins, setMins] = useState("");
  const [copied, setCopied] = useState(false);
  const [q, setQ] = useState("");
  const [nightmare, setNightmare] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [tradeErr, setTradeErr] = useState("");
  const [builds, setBuilds] = useState<Build[]>([]);
  const [pasteNote, setPasteNote] = useState("");
  /** What the pasted search asks for (Atlas drops 80+, Originator only…): buying on trade uses it too. */
  const [pastedWants, setPastedWants] = useState<Partial<Wants>>({});
  const loaded = useRef(false);
  const pastedText = st?.use_pasted ? st.pasted.trim() : "";
  useEffect(() => {
    if (!pastedText) { setPastedWants({}); return; }
    invoke<Partial<Wants>>("map_regex_wants", { text: pastedText }).then(setPastedWants).catch(() => setPastedWants({}));
  }, [pastedText]);

  // Each saved build keeps its own map search: swapping builds (here or on My build) swaps it in.
  useEffect(() => {
    const load = () => {
      loaded.current = false;
      invoke<ToolState>("map_tool_get").then(setSt).catch((e) => setErr(friendly(e)));
      invoke<Build[]>("pob_list").then(setBuilds).catch(() => setBuilds([]));
    };
    load();
    const c = listen("pob-imported", load);
    return () => { c.then((f) => f()); };
  }, []);

  // Every change: rebuild the regex and keep the choices.
  useEffect(() => {
    if (!st) return;
    invoke<string>("map_tool_regex", { bad: st.bad, wants: st.wants }).then(setRegex).catch(() => {});
    invoke<string>("map_tool_regex", { bad: [], wants: st.wants }).then(setMins).catch(() => {});
    if (!loaded.current) { loaded.current = true; return; }
    const t = window.setTimeout(() => invoke("map_tool_save", { bad: st.bad, wants: st.wants, pasted: st.pasted, usePasted: st.use_pasted, pastedAddWants: !!st.pasted_add_wants }).catch(() => {}), 400);
    return () => window.clearTimeout(t);
  }, [st]);

  const [suggestNote, setSuggestNote] = useState("");
  const shown = useMemo(() => {
    if (!st) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return st.mods.filter((m) => (nightmare || !m.nightmare || st.bad.includes(m.id)) && words.every((w) => m.text.toLowerCase().includes(w)));
  }, [st, q, nightmare]);

  if (!st) return <div className="card">{err || "Loading the map mod list…"}</div>;
  const setWants = (p: Partial<Wants>) => { setSt({ ...st, wants: { ...st.wants, ...p } }); setCopied(false); };
  const toggle = (id: number) => { setSt({ ...st, bad: st.bad.includes(id) ? st.bad.filter((x) => x !== id) : [...st.bad, id] }); setCopied(false); };
  // The one list of mods you can't run (Ctrl+D warns about the same ones). Quick ways to fill it:
  const usualDangers = () => setSt({ ...st, bad: st.mods.filter((m) => m.danger).map((m) => m.id) });
  const fromBuild = async () => {
    try {
      const s = await invoke<{ name: string; why: string }[]>("map_suggest");
      const names = s.map((x) => x.name);
      setSt({ ...st, bad: st.mods.filter((m) => m.danger && names.includes(m.danger)).map((m) => m.id) });
      setSuggestNote(`Ticked what your build can't run: ${s.map((x) => `${x.name} (${x.why})`).join(", ") || "nothing"}. Check them over.`);
    } catch (e) { setSuggestNote(String(e)); }
  };
  const pasted = st.use_pasted;
  const addMins = !!st.pasted_add_wants;
  const text = pasted ? [st.pasted.trim(), addMins && st.pasted.trim() ? mins : ""].filter(Boolean).join(" ") : regex;
  const copy = () => { invoke("copy_text", { text }); setCopied(true); };
  // Using a pasted search ticks the mods it hides (below) by itself, so Ctrl+D warns about the same ones (6 Dec, he asked).
  const setPasted = async (p: Partial<ToolState>) => {
    const next = { ...st, ...p };
    setSt(next); setCopied(false);
    if (!next.use_pasted || !next.pasted.trim()) { setPasteNote(""); return; }
    const ids = await invoke<number[]>("map_regex_read", { text: next.pasted }).catch(() => [] as number[]);
    if (ids.length) {
      setSt((cur) => (cur && cur.pasted === next.pasted ? { ...cur, bad: ids } : cur));
      setPasteNote(`Ticked the ${ids.length} mod${ids.length === 1 ? "" : "s"} it hides (below), so Ctrl+D warns about the same ones.`);
    } else setPasteNote("Couldn't match its mods to the list below, so the ticks there stay as they were. The search still works in game.");
  };
  const switchBuild = async (id: string) => {
    // Keep this build's choices first, then swap (the new build's map search comes back with it).
    await invoke("map_tool_save", { bad: st.bad, wants: st.wants, pasted: st.pasted, usePasted: st.use_pasted, pastedAddWants: !!st.pasted_add_wants }).catch(() => {});
    await invoke("pob_switch", { id }).catch((e) => setErr(String(e)));
    setPasteNote("");
  };
  const current = builds.find((b) => b.active);
  const trade = async () => {
    setBusy(true); setTradeErr(""); setRes(null);
    try { setRes(await invoke<Result>("map_tool_trade", { bad: st.bad, wants: st.wants, pasted: pastedText || null })); } catch (e) { setTradeErr(String(e)); }
    setBusy(false);
  };
  // The pasted search's minimums, as words ("Atlas drops 80%+"), shown by the trade button.
  const fromPasted = [...NUMBERS, ...OLD_NUMBERS].filter(([k]) => pastedWants[k] != null).map(([k, l]) => `${l} ${pastedWants[k]}%+`)
    .concat(pastedWants.originator || pastedWants.kind === "originator" ? ["8-mod (Originator) maps only"] : []);
  const orig = !!st.wants.originator || st.wants.kind === "originator";
  const kind = st.wants.kind === "originator" ? "" : st.wants.kind;
  // Checked on trade 10 Dec: no Shaper guardian or Nightmare map is ever an Originator map; Elder guardian and conqueror ones can be.
  const noSuch = orig && (kind === "shaper" || kind === "nightmare") ? (kind === "shaper" ? "Shaper guardian" : "Nightmare") : "";
  const num = (v: string) => (v === "" ? null : Math.max(0, Math.min(999, Math.round(+v) || 0)));

  return (
    <>
      <div className="card">
        <h2>Stash search for your maps <Tip>Paste this into the search box of your map stash or map device. It hides maps with any
          mod you ticked below, and keeps only maps with the minimums you set. Each saved build (My build page) keeps its own.
          Have your own search (yours, a friend's or a guide's)? Pick "Paste your own".</Tip></h2>
        {builds.length > 0 && (
          <div className="row map-build">
            <span className="small">For build</span>
            <select value={current?.id ?? ""} onChange={(e) => switchBuild(e.target.value)}>
              {!current && <option value="">(none shown)</option>}
              {builds.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <span className="muted small">Each build keeps its own search; a build new to this starts with the mods it can't run. Picking another one also shows that build on My build.</span>
          </div>
        )}
        <div className="mm-any">
          <button className={!pasted ? "primary" : ""} onClick={() => setPasted({ use_pasted: false })}>Made here</button>
          <button className={pasted ? "primary" : ""} onClick={() => setPasted({ use_pasted: true })}>Paste your own</button>
        </div>
        {pasted ? <>
          <p className="muted small">Paste any map search here: your own, or one from a guide. This one is used instead of the one made here (Ctrl+D's “Copy map regex” gives it too), and the mods it hides are ticked below so Ctrl+D warns about them.</p>
          <textarea className="map-regex" value={st.pasted} rows={3} placeholder='e.g. "!eflec|s def|t reg" "m q.*[5-9]\d%"'
            onChange={(e) => { setPasted({ pasted: e.target.value }); setPasteNote(""); }} />
          <label className="check small"><input type="checkbox" checked={addMins} onChange={(e) => { setSt({ ...st, pasted_add_wants: e.target.checked }); setCopied(false); }} />
            <span>Also add my minimums (Atlas drops, pack size, rarity… from “What you want in a map” below)</span></label>
          {addMins && st.pasted.trim() && (mins ? <p className="muted small">What gets copied: <code>{text}</code></p> : <p className="muted small">No minimums set yet: type some below.</p>)}
        </> : <>
          <p className="muted small">Paste into your map stash's search box.</p>
          <textarea className="map-regex" readOnly value={regex || "Tick a mod or set a minimum below."} rows={3} />
        </>}
        <div className="row">
          <button className="primary" disabled={!text} onClick={copy}>{copied ? "Copied" : "Copy"}</button>
          <RoomBar used={text.length} />
          {text.length > LIMIT && <span className="small warn-text">{pasted ? "Too long for the game's search box." : "Too long for the game's search box. Untick some of the milder mods."}</span>}
        </div>
        {pasted && pasteNote && <p className="note small">{pasteNote}</p>}
        <p className="muted small">In game: Ctrl+D on a map has a “Copy map regex” button too, and the Searches window lists every build's.</p>
      </div>

      <div className="card">
        <h2>What you want in a map</h2>
        <p className="muted small">Type the least you want, e.g. Atlas drops 80. The stash search above then lights up only maps with at least that much. Leave a box empty to not mind. All in %.</p>
        <div className="map-wants">
          {NUMBERS.map(([k, label]) => (
            <label key={k}><span>{label}</span>
              <input className="num" type="number" min={0} value={(st.wants[k] as number | null) ?? ""} placeholder="any"
                onChange={(e) => setWants({ [k]: num(e.target.value) } as Partial<Wants>)} /></label>
          ))}
        </div>
        <details className="small"><summary>Older map lines (more maps, currency, threads, cards)</summary>
          <div className="map-wants">
            {OLD_NUMBERS.map(([k, label]) => (
            <label key={k}><span>{label}</span>
              <input className="num" type="number" min={0} value={(st.wants[k] as number | null) ?? ""} placeholder="any"
                onChange={(e) => setWants({ [k]: num(e.target.value) } as Partial<Wants>)} /></label>
            ))}
          </div>
        </details>
        <label className="check"><input type="checkbox" checked={orig} onChange={(e) => setWants({ originator: e.target.checked, kind })} />
          <span>Originator maps only (8 mods, “Influenced by the Originator's Memories”). Also used for buying on trade below.</span></label>
        <h3>For buying on trade</h3>
        <div className="map-wants">
          <label><span>Map tier at least</span>
            <input className="num" type="number" min={1} max={17} value={st.wants.tier_min ?? ""} placeholder="16"
              disabled={st.wants.kind === "nightmare"} title={st.wants.kind === "nightmare" ? "Nightmare maps have no tier on trade" : undefined}
              onChange={(e) => setWants({ tier_min: num(e.target.value) })} /></label>
          <label><span>Kind of map</span>
            <select value={kind} onChange={(e) => setWants({ kind: e.target.value, originator: orig })}>
              {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={st.wants.corrupted_ok} onChange={(e) => setWants({ corrupted_ok: e.target.checked })} />
            <span>Corrupted maps are fine</span></label>
          <label><span className="with-icon">At most <CurrencyIcon id="chaos" /></span>
            <input className="num" type="number" min={1} value={st.wants.price_max ?? ""} placeholder="any"
              onChange={(e) => setWants({ price_max: e.target.value === "" ? null : Math.max(1, Math.round(+e.target.value) || 1) })} /></label>
          <label className="check"><input type="checkbox" checked={!!st.wants.instant} onChange={(e) => setWants({ instant: e.target.checked })} />
            <span>Instant buyout only</span></label>
        </div>
        <MustHave wants={st.wants} set={setWants} />
        <div className="row">
          <button className="primary" disabled={busy} onClick={trade}>{busy ? "Searching…" : "Find maps like this on trade"}</button>
          {res && <button onClick={() => invoke("open_url", { url: res.url })}>Open on the trade site</button>}
        </div>
        {pastedText && <p className="muted small">Uses your pasted search: maps without the mods it hides{fromPasted.length ? <>, and {fromPasted.join(", ")}</> : null}. If you also typed a minimum above, the higher one counts.</p>}
        {noSuch && <div className="note warn-text">{noSuch} maps are never Originator maps (none on trade), so this finds nothing. Untick "Originator maps only", or pick Elder guardian or Conqueror: those can be both.</div>}
        {(kind === "shaper" || kind === "elder") && <p className="muted small">Trade listings don't show which guardian is inside (Minotaur, Hydra…), so it can't search for one. A Blessed Orb on the map rerolls the guardian.</p>}
        {tradeErr && <div className="note warn-text">{tradeErr}</div>}
        {res && (
          <div className="map-trade">
            <div className="small">{res.total === 0 ? "None for sale like that: lower a minimum, raise the price, or take out a line."
              : <>{res.total} for sale{res.summary ? <>, from <b>{Math.round(res.summary[0])}</b><CurrencyIcon id="chaos" /> (usually about <b>{Math.round(res.summary[1])}</b><CurrencyIcon id="chaos" />{res.divine ? <> = {+(res.summary[1] / res.divine).toFixed(2)}<CurrencyIcon id="divine" /></> : null})</> : null}</>}</div>
            <ul className="map-trade-list">
              {res.listings.map((l, i) => (
                <li key={i}><b>{+l.amount.toFixed(2)}</b>{["chaos", "divine"].includes(l.currency) ? <CurrencyIcon id={l.currency} /> : ` ${l.currency}`}
                  <span className="muted small">{l.account}</span>
                  {l.instant ? <span className="tw-instant">Instant</span>
                    : l.whisper && <button className="link small" onClick={() => invoke("copy_text", { text: l.whisper })}>Copy whisper</button>}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Mods you can't run ({st.bad.length})</h2>
        <div className="row">
          <input className="text" placeholder="Search mods, e.g. reflect" value={q} onChange={(e) => setQ(e.target.value)} />
          <button onClick={fromBuild} title="Tick the mods your Path of Building build can't handle (needs a PoB link on My build)">Suggest from my build</button>
          <button onClick={usualDangers} title="Tick the well-known dangerous mods (reflect, no regen, …)">Tick the usual dangers</button>
          <button onClick={() => setSt({ ...st, bad: [] })}>Untick all</button>
          <label className="check"><input type="checkbox" checked={nightmare} onChange={(e) => setNightmare(e.target.checked)} /><span>Show nightmare mods</span></label>
        </div>
        {suggestNote && <p className="note small">{suggestNote}</p>}
        <p className="muted small">Mods you can't run: Ctrl+D warns about them and the stash search hides them. The number after each is how many characters it adds to the search (the game allows 250).</p>
        <div className="map-mods">
          {shown.map((m) => (
            <label key={m.id} className={`map-mod ${st.bad.includes(m.id) ? "on" : ""}`}>
              <input type="checkbox" checked={st.bad.includes(m.id)} onChange={() => toggle(m.id)} />
              <span>{m.text}
                {m.danger && <span className="tw-map-tag">{m.danger}</span>}
                {m.nightmare && <span className="map-nm">nightmare</span>}
                <span className="ss-cost" title="Characters it adds to the stash search">· {m.token.length + 1}</span></span>
            </label>
          ))}
        </div>
        <p className="muted small">Sorted most dangerous first. Map mod list and search codes from{" "}
          <button className="link small" onClick={() => invoke("open_url", { url: "https://poe.re" })}>poe.re</button> ({st.source}).</p>
      </div>
    </>
  );
}
