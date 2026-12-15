import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { friendly } from "./errors";
import { Tip } from "./Help";
import StyleEditor, { GAME_COLOURS, Preview, type CustomStyle } from "./StyleEditor";
import { standOut } from "./Find";

/** One PoE 2 base (core/data/poe2_bases.json). */
export type Base = { n: string; c: string; l: number; ar: number; ev: number; es: number; imp: string; img: string;
  dmg?: [number, number]; aps?: number; crit?: number };
type Picks = { bases: string[]; min_ilvl: number; min_quality: number; rares: boolean; look: CustomStyle | null };
type State = { game: "Poe1" | "Poe2"; bases: Base[]; current: Picks | null };

const pic = (b?: Base) => (b?.img ? `https://cdn.poe2db.tw/image/Art/2DItems/${b.img}.webp` : "");
const defOf = (b: Base) => [b.ar && "ar", b.ev && "ev", b.es && "es"].filter(Boolean).join("_");
const DEFS: { id: string; name: string; hint: string }[] = [
  { id: "ar", name: "Armour", hint: "Plate, for Strength" }, { id: "ev", name: "Evasion", hint: "Leather, for Dexterity" },
  { id: "es", name: "Energy Shield", hint: "Robes, for Intelligence" }, { id: "ar_ev", name: "Armour / Evasion", hint: "Str and Dex" },
  { id: "ev_es", name: "Evasion / ES", hint: "Dex and Int" }, { id: "ar_es", name: "Armour / ES", hint: "Str and Int" },
  { id: "weapons", name: "Weapons", hint: "Pick a weapon type" },
];
const SLOTS: { id: string; name: string; classes: string[] }[] = [
  { id: "body", name: "Body", classes: ["Body Armours"] }, { id: "helmet", name: "Helmet", classes: ["Helmets"] },
  { id: "gloves", name: "Gloves", classes: ["Gloves"] }, { id: "boots", name: "Boots", classes: ["Boots"] },
  { id: "offhand", name: "Off-hand", classes: ["Tower Shields", "Crest Shields", "Targes", "Bucklers", "Foci"] },
];
const ARMOUR_CLASSES = SLOTS.flatMap((s) => s.classes);
const CHIPS = ["Yellow", "Cyan", "Pink", "White", "Red", "Green", "Purple", "Orange"];
const ENDGAME_FROM = 45;
const DEFAULT: Picks = { bases: [], min_ilvl: 0, min_quality: 0, rares: true, look: null };
const COLOUR = { ar: "#d0675b", ev: "#6cbf6a", es: "#6aa4e6" } as const;

function Switch({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return <button type="button" className={`lvl-switch ${on ? "on" : ""}`} aria-pressed={on} aria-label={label} onClick={() => set(!on)}><span /></button>;
}
const Dots = ({ id }: { id: string }) => <span className="eb-dots">{id.split("_").map((d) => <i key={d} style={{ background: COLOUR[d as keyof typeof COLOUR] }} />)}</span>;
const Bar = ({ v, max, colour }: { v: number; max: number; colour: string }) =>
  <span className="eb-bar-cell"><span className="eb-bar"><i style={{ width: `${Math.round((v / Math.max(max, 1)) * 100)}%`, background: colour }} /></span>{v}</span>;

/** Presets page, PoE 2: "Endgame bases" (15 Dec, design A he picked: full list, you tick). Pick a defence type and
 *  slot (or a weapon type), tick the bases you want, pick a look, and one rule makes them stand out. */
export default function BasePicks({ onDone }: { onDone: (msg: string) => void }) {
  const [st, setSt] = useState<State | null>(null);
  const [o, setO] = useState<Picks>(DEFAULT);
  const [def, setDef] = useState("ev_es");
  const [slot, setSlot] = useState("body");
  const [weapon, setWeapon] = useState("Daggers");
  const [low, setLow] = useState(false);
  const [colour, setColour] = useState("Yellow");
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState("");

  const load = () => invoke<State>("list_base_picks").then((s) => { setSt(s); setO(s.current ? { ...DEFAULT, ...s.current } : DEFAULT); })
    .catch((e) => setErr(friendly(e)));
  useEffect(() => { load(); }, []);

  const bases = st?.bases ?? [];
  const weaponTypes = useMemo(() => [...new Set(bases.filter((b) => !ARMOUR_CLASSES.includes(b.c)).map((b) => b.c))].sort(), [bases]);
  const byName = useMemo(() => new Map(bases.map((b) => [b.n, b])), [bases]);
  if (!st || st.game !== "Poe2" || !bases.length) return null;

  const isWeapons = def === "weapons";
  const classes = isWeapons ? [weapon] : SLOTS.find((s) => s.id === slot)!.classes;
  const inGroup = (b: Base, cls: string[], d: string) => cls.includes(b.c) && (d === "weapons" || defOf(b) === d);
  const all = bases.filter((b) => inGroup(b, classes, def)).sort((a, b) => b.l - a.l || a.n.localeCompare(b.n));
  const rows = low ? all : all.filter((b) => b.l >= ENDGAME_FROM);
  const hiddenLow = all.length - rows.length;
  const picked = new Set(o.bases);
  const toggle = (n: string) => setO({ ...o, bases: picked.has(n) ? o.bases.filter((x) => x !== n) : [...o.bases, n] });
  const count = (cls: string[], d: string) => o.bases.filter((n) => { const b = byName.get(n); return b && inGroup(b, cls, d); }).length;

  // What's best in this list: most defence (or most attack damage), shown with a star.
  const total = (b: Base) => b.dmg && b.aps ? ((b.dmg[0] + b.dmg[1]) / 2) * b.aps : b.ar + b.ev + b.es;
  const bestVal = Math.max(0, ...rows.map(total));
  const max = { ar: Math.max(1, ...rows.map((b) => b.ar)), ev: Math.max(1, ...rows.map((b) => b.ev)), es: Math.max(1, ...rows.map((b) => b.es)) };
  const parts = isWeapons ? [] : def.split("_") as ("ar" | "ev" | "es")[];
  const attack = isWeapons && rows.some((b) => b.dmg);

  const look = o.look ?? standOut(colour);
  const firstPicked = o.bases.map((n) => byName.get(n)).find(Boolean);
  const sample = firstPicked ?? rows[0];

  const save = async (off = false) => {
    setErr("");
    try {
      await invoke("apply_base_picks", { picks: off ? null : { ...o, look }, style: look });
      await load();
      onDone(off ? "Endgame bases turned off. Press F4 in game." : `Saved: ${o.bases.length === 1 ? "1 base now stands" : `${o.bases.length} bases now stand`} out. Press F4 in game.`);
    } catch (e) { setErr(friendly(e)); }
  };

  if (editing) {
    return <div className="card"><div className="muted small">Changing the look of your endgame bases</div>
      <StyleEditor start={look} label={sample?.n ?? "Your base"} onSave={(s) => { setO({ ...o, look: s }); setEditing(false); }} onCancel={() => setEditing(false)} /></div>;
  }

  // The tile picture: the newest body armour of that defence type (or the newest dagger).
  const tileBase = (d: string) => d === "weapons" ? bases.filter((b) => b.c === "Daggers").sort((a, b) => b.l - a.l)[0]
    : bases.filter((b) => b.c === "Body Armours" && defOf(b) === d).sort((a, b) => b.l - a.l)[0];
  const slotBase = (cls: string[]) => bases.filter((b) => cls.includes(b.c) && (isWeapons || defOf(b) === def)).sort((a, b) => b.l - a.l)[0]
    ?? bases.find((b) => cls.includes(b.c));

  return (
    <div className="eb">
      <div className="card eb-main">
        <div className="row between">
          <h2>Endgame bases <Tip>Pick the bases you want to find in maps, like a good Evasion / Energy Shield chest. They stand
            out on the ground in the look you pick. Uniques are left alone. Press Save, then F4 in game.</Tip></h2>
          {st.current && <button className="link" onClick={() => save(true)}>Turn off</button>}
        </div>
        <div className="se-label">1 · What defence do you want?</div>
        <div className="eb-defs">
          {DEFS.map((d) => {
            const b = tileBase(d.id);
            const n = d.id === "weapons" ? o.bases.filter((x) => { const bb = byName.get(x); return bb && !ARMOUR_CLASSES.includes(bb.c); }).length
              : count(ARMOUR_CLASSES, d.id);
            return <button key={d.id} type="button" className={`eb-def ${def === d.id ? "on" : ""}`} aria-pressed={def === d.id} onClick={() => setDef(d.id)}>
              {b ? <img src={pic(b)} alt="" loading="lazy" /> : <span className="eb-noimg" />}
              {d.id !== "weapons" ? <Dots id={d.id} /> : <span className="eb-dots" />}
              <b>{d.name}</b><span className="muted small">{d.hint}</span>
              {n > 0 && <span className="eb-count">{n}</span>}
            </button>;
          })}
        </div>

        <div className="eb-slots">
          {isWeapons ? weaponTypes.map((w) => {
            const b = slotBase([w]);
            return <button key={w} type="button" className={`eb-slot ${weapon === w ? "on" : ""}`} onClick={() => setWeapon(w)}>
              {b && <img src={pic(b)} alt="" loading="lazy" />}{w}{count([w], "weapons") > 0 && <em>{count([w], "weapons")}</em>}</button>;
          }) : SLOTS.map((s) => {
            const b = slotBase(s.classes);
            return <button key={s.id} type="button" className={`eb-slot ${slot === s.id ? "on" : ""}`} onClick={() => setSlot(s.id)}>
              {b && <img src={pic(b)} alt="" loading="lazy" />}{s.name}{count(s.classes, def) > 0 && <em>{count(s.classes, def)}</em>}</button>;
          })}
        </div>

        {rows.length === 0 ? (
          <div className="empty">
            {!isWeapons && slot === "offhand"
              ? <>PoE 2 has no {DEFS.find((d) => d.id === def)?.name} off-hand. Off-hands by defence: Tower Shields (Armour), Bucklers (Evasion),
                Foci (Energy Shield), Targes (Armour / Evasion), Crest Shields (Armour / ES).</>
              : hiddenLow ? "Only levelling bases here." : "No bases of this kind."}
          </div>
        ) : (
          <table className="eb-table">
            <thead><tr><th /><th /><th>Base</th><th>Level</th>
              {parts.map((p) => <th key={p}>{p === "ar" ? "Armour" : p === "ev" ? "Evasion" : "Energy Shield"}</th>)}
              {attack && <><th>Damage</th><th>Attacks/s</th><th>Crit</th></>}
              <th>Bonus</th></tr></thead>
            <tbody>
              {rows.map((b) => {
                const on = picked.has(b.n);
                const best = bestVal > 0 && total(b) === bestVal;
                return <tr key={b.n} className={on ? "on" : ""} onClick={() => toggle(b.n)}>
                  <td><span className={`eb-tick ${on ? "on" : ""}`} role="checkbox" aria-checked={on} aria-label={b.n} /></td>
                  <td className="eb-ic">{b.img && <img src={pic(b)} alt="" loading="lazy" />}</td>
                  <td className="eb-name">{b.n}{best && <span className="eb-best">★ {attack ? "Most damage" : "Best numbers"}</span>}</td>
                  <td>{b.l}</td>
                  {parts.map((p) => <td key={p}><Bar v={b[p]} max={max[p]} colour={COLOUR[p]} /></td>)}
                  {attack && <><td>{b.dmg ? `${b.dmg[0]}–${b.dmg[1]}` : "–"}</td><td>{b.aps ? (b.aps / 100).toFixed(2) : "–"}</td>
                    <td>{b.crit ? `${b.crit / 100}%` : "–"}</td></>}
                  <td className="eb-imp">{b.imp || <span className="muted">–</span>}</td>
                </tr>;
              })}
            </tbody>
          </table>
        )}
        <div className="row between eb-foot">
          <span className="muted small">
            {low ? "Showing every base. " : `Showing level ${ENDGAME_FROM}+. `}
            {(hiddenLow > 0 || low) && <button className="link small" onClick={() => setLow(!low)}>{low ? "Endgame bases only" : `Show ${hiddenLow} levelling bases too`}</button>}
          </span>
          <span className="muted small">{o.bases.length} ticked in all{o.bases.length > 0 && <> · <button className="link small" onClick={() => setO({ ...o, bases: [] })}>Clear</button></>}</span>
        </div>
      </div>

      <div className="card eb-side">
        <div className="se-label">2 · Only show when</div>
        <div className="eb-field"><Switch on={o.min_ilvl > 0} set={(v) => setO({ ...o, min_ilvl: v ? 75 : 0 })} label="Minimum item level" />
          Item level at least <input type="number" className="text eb-num" min={1} max={100} value={o.min_ilvl || 75} disabled={!o.min_ilvl}
            onChange={(e) => setO({ ...o, min_ilvl: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} /></div>
        <div className="eb-field"><Switch on={o.min_quality > 0} set={(v) => setO({ ...o, min_quality: v ? 10 : 0 })} label="Minimum quality" />
          Quality at least <input type="number" className="text eb-num" min={1} max={30} value={o.min_quality || 10} disabled={!o.min_quality}
            onChange={(e) => setO({ ...o, min_quality: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })} />%</div>
        <div className="eb-field"><Switch on={o.rares} set={(v) => setO({ ...o, rares: v })} label="Rares too" />
          {o.rares ? "Normal, magic and rare" : "Only normal and magic (to craft on)"}</div>
        <p className="muted small eb-why">Item level decides which mods a base can roll: 80+ gets the best ones. Uniques are never changed.</p>

        <div className="se-label">3 · How it looks on the ground</div>
        <div className="eb-looks">
          {CHIPS.map((c) => {
            const s = standOut(c);
            return <button key={c} type="button" className={`eb-look ${!o.look && colour === c ? "on" : ""}`} aria-pressed={!o.look && colour === c}
              style={{ color: GAME_COLOURS[c], borderColor: GAME_COLOURS[c], background: `rgba(${s.background.slice(0, 3).join(",")},1)` }}
              onClick={() => { setColour(c); setO({ ...o, look: null }); }}>{c}</button>;
          })}
        </div>
        <button type="button" className="eb-ground" title="Click to change how this looks" onClick={() => setEditing(true)}>
          {look.beam && <span className="eb-beam" style={{ background: GAME_COLOURS[look.beam.colour] ?? "#fff" }} />}
          {sample && <img src={pic(sample)} alt="" />}
          <Preview s={look} text={sample?.n ?? "Your base"} />
        </button>
        <div className="muted small">{[look.beam ? `${look.beam.colour} beam` : "no beam", look.minimap ? `${look.minimap.colour} ${look.minimap.shape.toLowerCase()} on the map` : "no map icon",
          look.sound.kind === "Default" ? "usual sound" : look.sound.kind === "Off" ? "no sound" : "own sound"].join(" · ")}</div>
        <div className="row eb-save">
          <button className="primary" disabled={!o.bases.length} onClick={() => save()}>Save to my filter</button>
          <button onClick={() => setEditing(true)}>Change look…</button>
        </div>
        {err && <div className="error small">{err}</div>}
      </div>
    </div>
  );
}
