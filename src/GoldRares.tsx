import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Settings2 } from "lucide-react";
import { friendly } from "./errors";
import { Tip } from "./Help";
import StyleEditor, { Preview, type CustomStyle } from "./StyleEditor";
import art from "./poe2Art.json";

/** PoE 2 "Rares for gold" (17 Dec 2026, design A on Tiers › Gold, plus a switch on Home, which he
 *  picked): when he's short on gold, show the rares that sell to a vendor for the most gold per bag square. The endgame
 *  vendor identifies the whole bag in one click, so every number is for an identified rare. */

export type GoldSettings = { on: boolean; min_per_square: number; min_campaign?: number; min_ilvl: number; max_size: number; campaign: boolean; look: CustomStyle | null };
/** name, class, width, height, average gold at each item level band */
type GoldBase = [string, string, number, number, number[]];
type GoldState = { poe2: boolean; settings: GoldSettings; default_look: CustomStyle; bands: number[]; bases: GoldBase[] };

const COIN = "https://web.poecdn.com/image/Art/2DItems/Currency/Ruthless/CoinPileTier3.png";
const pic = (base: string) => {
  const p = (art as Record<string, string>)[base];
  return p ? `https://cdn.poe2db.tw/image/Art/2DItems/${p}.webp` : "";
};
const MAPS_FROM = 65;
const BAG = 60;

/** The item types in the chart, in plain words (classes that sell alike go together). */
const GROUPS: { name: string; classes: string[] }[] = [
  { name: "Amulets", classes: ["Amulets"] }, { name: "Jewels", classes: ["Jewels"] }, { name: "Rings", classes: ["Rings"] },
  { name: "Daggers", classes: ["Daggers"] }, { name: "Talismans", classes: ["Talismans"] }, { name: "Belts", classes: ["Belts"] },
  { name: "Spears", classes: ["Spears"] }, { name: "Body armour", classes: ["Body Armours"] },
  { name: "Gloves, boots, helmets", classes: ["Gloves", "Boots", "Helmets"] },
  { name: "Shields and foci", classes: ["Bucklers", "Targes", "Crest Shields", "Tower Shields", "Foci"] },
  { name: "One-handed weapons", classes: ["One Hand Swords", "One Hand Maces"] },
  { name: "Two-handers", classes: ["Two Hand Swords", "Two Hand Maces", "Quarterstaves", "Crossbows", "Bows", "Traps"] },
  { name: "Wands and staves", classes: ["Wands", "Staves"] }, { name: "Quivers and sceptres", classes: ["Quivers", "Sceptres"] },
];

const perSquare = (b: GoldBase, bands: number[], ilvl: number) => {
  let i = 0;
  bands.forEach((l, k) => { if (l <= ilvl) i = k; });
  return Math.floor((b[4][i] ?? 0) / Math.max(1, b[2] * b[3]));
};
const fits = (b: GoldBase, max: number) => max === 0 || (b[2] <= max && b[3] <= max);

/** What it shows (like the app's own `picks`): each base that makes the cut, with the item level it needs (0 = any). */
export function goldPicks(o: GoldSettings, bases: GoldBase[], bands: number[]) {
  // Everywhere, campaign too (19 Dec 2026, he asked for "a global rule"): every band can happen.
  const bs = bands;
  const out: { b: GoldBase; lvl: number }[] = [];
  if (!bs.length) return out;
  for (const b of bases) {
    if (!fits(b, o.max_size)) continue;
    const need = bs.find((l) => perSquare(b, bands, l) >= Math.max(1, o.min_per_square));
    if (need == null) continue;
    out.push({ b, lvl: Math.max(need <= bs[0] ? 0 : need, Math.min(100, o.min_ilvl)) });
  }
  return out;
}

/** A full bag of what it shows, at a typical item level (rough: every base counts the same). */
function fullBag(o: GoldSettings, bases: GoldBase[], bands: number[]) {
  const p = goldPicks(o, bases, bands);
  if (!p.length) return 0;
  const lvl = o.min_ilvl || MAPS_FROM;
  return Math.floor(p.reduce((s, x) => s + perSquare(x.b, bands, Math.max(lvl, x.lvl)), 0) / p.length) * BAG;
}
const round = (n: number) => n >= 10000 ? `${Math.round(n / 1000).toLocaleString()},000` : (Math.round(n / 100) * 100).toLocaleString();

/** Every switch on screen, so the banner's and the tile's always agree (the app's event can come a moment later). */
const shown = new Set<() => void>();

/** Loads the settings and keeps them current (the other switch changes them too). */
function useGold() {
  const [st, setSt] = useState<GoldState | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    const load = () => { invoke<GoldState>("gold_rares_state").then(setSt).catch((e) => setErr(friendly(e))); };
    load();
    shown.add(load);
    const un = listen("gold-rares-changed", load);
    return () => { shown.delete(load); un.then((f) => f()); };
  }, []);
  const save = async (s: GoldSettings) => {
    setSt((x) => x && { ...x, settings: s });
    try { await invoke("set_gold_rares", { settings: s }); setErr(""); shown.forEach((f) => f()); return true; }
    catch (e) { setErr(friendly(e)); return false; }
  };
  return { st, err, save };
}

function Switch({ on, set, label, big }: { on: boolean; set: (v: boolean) => void; label: string; big?: boolean }) {
  return <button type="button" className={`lvl-switch gr-switch ${big ? "big" : ""} ${on ? "on" : ""}`} role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)}><span /></button>;
}

/** Tiers › Gold (design A): the switch, the settings, and a chart of what each item type sells for per bag square. */
export function GoldRaresCard() {
  const { st, err, save } = useGold();
  const [o, setO] = useState<GoldSettings | null>(null);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => { if (st) setO(st.settings); }, [st]);
  const bands = st?.bands ?? [];
  const bases = st?.bases ?? [];
  const picked = useMemo(() => (o ? goldPicks(o, bases, bands) : []), [o, bases, bands]);
  if (!st || !o || !st.poe2) return null;

  // Saves straight away for the switch; a moment after the last change for the rest (sliders move a lot).
  const change = (patch: Partial<GoldSettings>, now = false) => {
    const next = { ...o, ...patch };
    setO(next);
    window.clearTimeout(timer.current);
    const go = async () => {
      if (await save(next)) setMsg(next.on ? `Saved: ${goldPicks(next, bases, bands).length} kinds of rare show. Press F4 in game.` : "Rares for gold is off. Press F4 in game.");
    };
    if (now) go(); else timer.current = window.setTimeout(go, 700);
  };
  const look = o.look ?? st.default_look;
  const lvl = o.min_ilvl || MAPS_FROM;
  const rows = GROUPS.map((g) => {
    const all = bases.filter((b) => g.classes.includes(b[1]));
    const best = all.reduce<GoldBase | null>((m, b) => (!m || perSquare(b, bands, lvl) > perSquare(m, bands, lvl) ? b : m), null);
    const shown = picked.filter((p) => g.classes.includes(p.b[1])).length;
    // Would pay enough, but bigger than you allow.
    const tooBig = shown === 0 && o.max_size > 0 && all.some((b) => !fits(b, o.max_size) && perSquare(b, bands, 82) >= o.min_per_square);
    return { ...g, all: all.length, best, gold: best ? perSquare(best, bands, lvl) : 0, shown, tooBig };
  }).filter((r) => r.all > 0);
  // The scale stops at 2,000 a square (Time-Lost jewels pay far more and would squash the rest); longer bars stop at the end.
  const top = Math.max(2000, Math.round(o.min_per_square * 1.25));
  const line = Math.min(100, (o.min_per_square / top) * 100);
  const bag = fullBag(o, bases, bands);
  const samples = ["Gold Ring", "Ritual Dagger"].filter((n) => picked.some((p) => p.b[0] === n));

  if (editing) {
    return <div className="card gr-card"><div className="muted small">Changing how Rares for gold look on the ground</div>
      <StyleEditor start={look} label="Gold Ring" onSave={(s) => { setEditing(false); change({ look: s }, true); }} onCancel={() => setEditing(false)} /></div>;
  }

  return (
    <section className="card gr-card" aria-label="Rares for gold">
      <div className="gr-head">
        <h2>Rares for gold <span className="gr-new">New</span>
          <Tip>Vendors pay for an item's type and its mods, not its size, so small items pay most per bag square. The numbers are
            for identified rares: the vendor in your hideout identifies the whole bag in one click. While it's on, every rare worth
            selling gets this look, above every other rule (yours too); switch it off and they go back to normal.</Tip></h2>
        <p className="muted">Yellow items worth picking up to sell at the end of a map, when you're short on gold.</p>
      </div>
      {/* 17 Dec 2026, his screenshot: "the layout looks a bit jank". Settings, then what they give you (the full bag and the
          look on the ground) on the left; one line per item type on the right, so both columns end about level. */}
      <div className="gr-body">
        <div className="gr-left">
          <div className="gr-top">
            <Switch big on={o.on} set={(v) => change({ on: v }, true)} label="Rares for gold" />
            <div>
              <div className="gr-state">Rares for gold is <b className={o.on ? "gr-on" : "gr-off"}>{o.on ? "on" : "off"}</b></div>
              <div className="muted small">After switching, press <kbd>F4</kbd> in game to load it</div>
            </div>
          </div>

          <div className="gr-form">
            <label className="gr-row"><span className="gr-label">In maps</span>
              <input type="range" min={200} max={2000} step={50} value={o.min_per_square} aria-label="Gold a bag square in maps, at least"
                onChange={(e) => change({ min_per_square: Number(e.target.value) })} />
              <input type="number" className="text gr-num" min={50} max={5000} step={50} value={o.min_per_square}
                onChange={(e) => change({ min_per_square: Math.max(50, Math.min(5000, Number(e.target.value) || 50)) })} />
              <span className="muted">gold a square</span></label>
            {/* 19 Dec 2026: the campaign has its own number. Levelling rares sell for far less, so at the maps' 450
                nothing but rings and amulets showed while he levelled ("I hold Alt and there's lots of rares"). */}
            <label className="gr-row"><span className="gr-label">In the campaign</span>
              <input type="range" min={20} max={300} step={10} value={o.min_campaign ?? 60} aria-label="Gold a bag square in the campaign, at least"
                onChange={(e) => change({ min_campaign: Number(e.target.value) })} />
              <input type="number" className="text gr-num" min={10} max={5000} step={10} value={o.min_campaign ?? 60}
                onChange={(e) => change({ min_campaign: Math.max(10, Math.min(5000, Number(e.target.value) || 10)) })} />
              <span className="muted">gold a square</span>
              <span className="muted small">(levelling rares sell for less: boots and helmets about 60-140 a square)</span></label>
            <div className="gr-row"><span className="gr-label">Item level</span>
              <Switch on={o.min_ilvl > 0} set={(v) => change({ min_ilvl: v ? 75 : 0 })} label="Only from an item level" />
              {o.min_ilvl > 0
                ? <><span>at least</span><input type="number" className="text gr-num" min={1} max={100} value={o.min_ilvl}
                    onChange={(e) => change({ min_ilvl: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} /></>
                : <span>Any</span>}
              <span className="muted small">(higher pays more)</span></div>
            <div className="gr-row"><span className="gr-label">Biggest item</span>
              <div className="seg gr-seg" role="group" aria-label="Biggest item">
                {[[0, "Any size"], [2, "Up to 2×2"], [1, "1 square only"]].map(([v, name]) =>
                  <button key={v} type="button" className={o.max_size === v ? "on" : ""} aria-pressed={o.max_size === v} onClick={() => change({ max_size: v as number }, true)}>{name}</button>)}
              </div></div>
          </div>

          <div className="gr-sum">
            <img src={COIN} alt="" />
            <div>
              <b>{bag ? `About ${round(bag)} gold` : "Nothing shows"}</b>
              <span className="muted small">for a full bag ({BAG} squares) at these settings{picked.length > 0 && <> · {picked.length} kinds of rare show</>}</span>
            </div>
          </div>

          <div className="gr-look">
            <span className="muted small">How they look on the ground</span>
            <div className="gr-look-row">
              <button type="button" className="gr-ground" title="Click to change how they look" onClick={() => setEditing(true)}>
                {(samples.length ? samples : ["Gold Ring"]).map((n) => <span key={n} className="gr-drop"><img src={pic(n)} alt="" /><Preview s={look} text={n} /></span>)}
              </button>
              <button type="button" onClick={() => setEditing(true)}>Change look…</button>
              {o.look && <button type="button" className="link small" onClick={() => change({ look: null }, true)}>Gold look</button>}
            </div>
          </div>
          {(msg || err) && <div className={err ? "error small" : "muted small"}>{err || msg}</div>}
        </div>

        <div className="gr-chart" aria-label={`Gold per bag square at item level ${lvl}`}>
          <div className="gr-chart-head">
            <span>Gold per bag square<span className="muted small">identified, item level {lvl}, best base of each type</span></span>
            <span className="gr-mark" title="Your line: everything right of it shows">your line {o.min_per_square}</span></div>
          {rows.map((r) => {
            const off = r.shown === 0;
            return <div key={r.name} className={`gr-bar-row ${off ? "off" : ""}`} title={r.best ? `Best: ${r.best[0]}` : undefined}>
              <span className="gr-ic">{r.best && pic(r.best[0]) && <img src={pic(r.best[0])} alt="" loading="lazy" />}</span>
              <span className="gr-name">{r.name}</span>
              <span className="gr-shown muted small">{r.tooBig ? "too big" : off ? "none show" : r.shown === r.all ? "all show" : `${r.shown} of ${r.all}`}</span>
              <span className="gr-track"><i style={{ width: `${Math.min(100, (r.gold / top) * 100)}%` }} /><em style={{ left: `${line}%` }} /></span>
              <span className="gr-val">{r.gold.toLocaleString()}</span>
            </div>;
          })}
          <p className="muted small">Older bases of a type pay less, so only some of them show: everything right of the red line does.</p>
        </div>
      </div>
    </section>
  );
}

/** Home's banner (C's switch): on or off in one click; the cog opens the settings on Tiers › Gold. */
export function GoldSwitch({ settings: openSettings }: { settings: () => void }) {
  const { st, err, save } = useGold();
  if (!st || !st.poe2) return null;
  const o = st.settings;
  return (
    <span className={`gr-pill ${o.on ? "on" : ""}`} title={err || `Show the rares that sell for ${o.min_per_square}+ gold a bag square in maps, ${o.min_campaign ?? 60}+ in the campaign. Press F4 in game after switching`}>
      <img src={COIN} alt="" />
      <span>Rares for gold</span>
      <Switch on={o.on} set={(v) => save({ ...o, on: v })} label="Rares for gold" />
      <button type="button" className="gr-cog" aria-label="Rares for gold settings" onClick={openSettings}><Settings2 size={15} /></button>
    </span>
  );
}

/** Home's Quick access tile: what it's set to, and the switch. */
export function GoldTile({ settings: openSettings }: { settings: () => void }) {
  const { st, save } = useGold();
  if (!st || !st.poe2) return null;
  const o = st.settings;
  return (
    <div className={`gr-tile ${o.on ? "on" : ""}`}>
      <button type="button" className="gr-tile-main" onClick={openSettings} title="Rares for gold settings">
        <img src={COIN} alt="" />
        <span><b>Rares for gold</b><span className="small">{o.on ? <><span className="gr-on">On</span> · {o.min_per_square}+ a square</> : <span className="muted">Off</span>}</span></span>
      </button>
      <Switch on={o.on} set={(v) => save({ ...o, on: v })} label="Rares for gold" />
    </div>
  );
}

/** The small note at the top of the game (no user since Alt+G went on 19 Dec). */
export function GameNote() {
  const [text, setText] = useState("");
  useEffect(() => {
    invoke<string>("game_note_text").then(setText).catch(() => {});
    const un = listen<string>("game-note", (e) => setText(e.payload));
    return () => { un.then((f) => f()); };
  }, []);
  if (!text) return null;
  return <div className="game-note" data-tauri-drag-region><img src={COIN} alt="" />{text}</div>;
}
