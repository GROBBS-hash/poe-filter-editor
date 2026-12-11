import { friendly } from "./errors";
import { useEffect, useState } from "react";
import { Tip } from "./Help";
import { invoke } from "@tauri-apps/api/core";
import StyleEditor, { GAME_COLOURS, Preview, type CustomStyle } from "./StyleEditor";
import { standOut } from "./Find";
import ICONS from "./typeIcons.json";

type Build = { id: string; title: string; keep: string[]; armour: string[] };
type Opts = {
  build: string; keep: string[]; armour_types: string[]; vendor_rares: number[];
  aggressive: boolean; minion: boolean; rares_from: number; hide_armour: boolean; progression: string[];
  levelling: boolean; endgame: boolean; endgame_hide_other: boolean;
  weapon_look: CustomStyle | null; armour_look: CustomStyle | null; vendor_look: CustomStyle | null; endgame_look: CustomStyle | null;
};
type Game = "Poe1" | "Poe2";
type State = { builds: Build[]; weapons: string[]; armour_types: [string, string][]; vendor_ranges: [number, number][];
  current: Opts | null; game: Game; maps_from: number };
type Role = "weapon" | "armour" | "vendor" | "endgame";

const CHIPS = ["Cyan", "Purple", "Yellow", "Red", "Green", "Orange", "Pink", "White"];
const DEFAULT: Opts = { build: "custom", keep: [], armour_types: [], vendor_rares: [0, 1], aggressive: false, minion: false,
  rares_from: 16, hide_armour: false, progression: [], levelling: true, endgame: false, endgame_hide_other: false,
  weapon_look: null, armour_look: null, vendor_look: null, endgame_look: null };
// NeverSink's plain looks, for the preview when you haven't picked one.
const NS_RARE: CustomStyle = { font_size: 36, text: [255, 255, 119, 255], border: null, background: [0, 0, 0, 200], beam: null, minimap: null, sound: { kind: "Default" }, label_hidden: false };
const NS_VENDOR: CustomStyle = { font_size: 32, text: [200, 200, 120, 255], border: null, background: [0, 0, 0, 160], beam: null, minimap: null, sound: { kind: "Default" }, label_hidden: false };

type Icon = { base: string; img: string };
const icons = (g: Game) => (ICONS as Record<Game, Record<string, Icon>>)[g] ?? {};

function Tile({ on, img, name, onClick }: { on: boolean; img?: string; name: string; onClick: () => void }) {
  return (
    <button type="button" className={`lvl-pic ${on ? "on" : ""}`} aria-pressed={on} onClick={onClick}>
      {img ? <img src={img} alt="" loading="lazy" /> : <span className="lvl-pic-none" />}
      <span>{name}</span>
    </button>
  );
}

function Switch({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return <button type="button" className={`lvl-switch ${on ? "on" : ""}`} aria-pressed={on} aria-label={label} onClick={() => set(!on)}><span /></button>;
}

/** Presets page, levelling and endgame (11 Dec, design B he picked: "pick your build once", with a clickable drop
 *  preview from C). Pick your gear once with pictures; two layers decide where it counts: levelling (until maps,
 *  switches off by itself there) and endgame (only in maps). Your other edits are left alone. */
export default function LevelSetup({ onDone }: { onDone: (msg: string) => void }) {
  const [st, setSt] = useState<State | null>(null);
  const [o, setO] = useState<Opts>(DEFAULT);
  const [colour, setColour] = useState("Cyan");
  const [where, setWhere] = useState<"levelling" | "maps">("levelling");
  const [editing, setEditing] = useState<Role | null>(null);
  const [err, setErr] = useState("");

  const load = () => invoke<State>("list_level_presets").then((s) => {
    setSt(s);
    const all = s.armour_types.map((a) => a[0]);
    if (s.current) setO({ ...DEFAULT, ...s.current, armour_types: s.current.armour_types.length ? s.current.armour_types : all });
    else setO({ ...DEFAULT, armour_types: all });
  }).catch((e) => setErr(friendly(e)));
  useEffect(() => { load(); }, []);
  if (!st) return null;
  const ic = icons(st.game);

  const set = (p: Partial<Opts>) => setO({ ...o, ...p });
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const pickBuild = (b: Build) => set({ build: b.id, keep: b.id === "custom" ? o.keep : b.keep, armour_types: b.id === "custom" ? o.armour_types : b.armour });
  const custom = (p: Partial<Opts>) => set({ ...p, build: "custom" });

  const weaponLook = o.weapon_look ?? standOut(colour);
  const lookOf = (r: Role): CustomStyle => r === "weapon" ? weaponLook : r === "armour" ? (o.armour_look ?? NS_RARE)
    : r === "vendor" ? (o.vendor_look ?? NS_VENDOR) : (o.endgame_look ?? weaponLook);
  const saveLook = (r: Role, s: CustomStyle) => { set(r === "weapon" ? { weapon_look: s } : r === "armour" ? { armour_look: s } : r === "vendor" ? { vendor_look: s } : { endgame_look: s }); setEditing(null); };

  const apply = async (off = false) => {
    setErr("");
    try {
      const all = st.armour_types.length === o.armour_types.length;
      await invoke("apply_level_preset", {
        options: off ? null : { ...o, armour_types: all ? [] : o.armour_types, hide_armour: o.hide_armour && o.rares_from > 0, weapon_look: o.weapon_look ?? weaponLook },
        style: weaponLook,
      });
      await load();
      onDone(off ? "Levelling and endgame setup turned off. Press F4 in game."
        : `Saved: ${[o.levelling && "levelling (until maps)", o.endgame && "endgame (in maps)"].filter(Boolean).join(" and ") || "nothing switched on"}. Press F4 in game.`);
    } catch (e) { setErr(friendly(e)); }
  };

  const firstWeapon = o.keep.map((k) => ic[k]).find(Boolean);
  const firstArmour = o.armour_types.map((k) => ic[k]).find(Boolean);
  const otherWeapon = st.weapons.filter((w) => !o.keep.includes(w)).map((w) => ic[w]).find(Boolean);

  if (editing) {
    const names: Record<Role, string> = { weapon: "your weapons while levelling", armour: "your armour", vendor: "rares to sell", endgame: "your weapons in maps" };
    const sample = editing === "armour" ? firstArmour?.base : editing === "vendor" ? otherWeapon?.base : firstWeapon?.base;
    return <div className="card"><div className="muted small">Changing the look of {names[editing]}</div>
      <StyleEditor start={lookOf(editing)} label={sample ?? names[editing]} onSave={(s) => saveLook(editing, s)} onCancel={() => setEditing(null)} /></div>;
  }

  const hiddenArmour = st.armour_types.map((a) => a[0]).filter((a) => !o.armour_types.includes(a)).map((a) => ic[a]).find(Boolean);
  const Ground = ({ role, icon, text, note }: { role: Role; icon?: Icon; text: string; note: string }) => (
    <button type="button" className="lvl-drop" title="Click to change how this looks" onClick={() => setEditing(role)}>
      {icon && <img src={icon.img} alt="" />}<Preview s={lookOf(role)} text={text} /><span className="muted small">{note} · ✎</span>
    </button>
  );

  return (
    <div className="lvl-b">
      <div className="card lvl-build">
        <div className="row between">
          <h2>Your build <Tip>Pick your weapons and armour once. The two switches on the right decide where they count:
            while levelling (until maps) and in maps. Your other edits are left alone. Press Save, then F4 in game.</Tip></h2>
          {st.current && <button className="link" onClick={() => apply(true)}>Turn both off</button>}
        </div>
        <div className="se-label">Start from {st.game === "Poe2" ? "your class" : "a build"}</div>
        <div className="lvl-classes">
          {st.builds.map((b) => <button key={b.id} className={`chip ${o.build === b.id ? "on" : ""}`} onClick={() => pickBuild(b)}>{b.title}</button>)}
        </div>
        <div className="se-label">Weapons · click to keep</div>
        <div className="lvl-pics">
          {st.weapons.map((w) => <Tile key={w} on={o.keep.includes(w)} img={ic[w]?.img} name={w} onClick={() => custom({ keep: toggle(o.keep, w) })} />)}
        </div>
        <div className="se-label">Armour · click to keep</div>
        <div className="lvl-pics">
          {st.armour_types.map(([id, name]) => <Tile key={id} on={o.armour_types.includes(id)} img={ic[id]?.img} name={name} onClick={() => custom({ armour_types: toggle(o.armour_types, id) })} />)}
        </div>
        <div className="row">
          <span>Your weapons stand out in</span>
          <span className="se-chips">
            {CHIPS.map((c) => <button key={c} title={c} aria-label={c} className={colour === c && !o.weapon_look ? "se-chip on" : "se-chip"} style={{ background: GAME_COLOURS[c] }}
              onClick={() => { setColour(c); set({ weapon_look: null }); }} />)}
          </span>
          {o.weapon_look && <span className="muted small">(your own look: <button className="link" onClick={() => set({ weapon_look: null })}>back to a colour</button>)</span>}
        </div>
      </div>

      <div className="lvl-side">
        <div className={`card lvl-layer ${o.levelling ? "on" : ""}`}>
          <div className="row between">
            <div><b>Levelling</b><div className="small">{o.levelling ? <span className="ok">On · switches off by itself in maps (area level {st.maps_from})</span> : <span className="muted">Off</span>}</div></div>
            <Switch on={o.levelling} set={(v) => set({ levelling: v })} label="Levelling layer" />
          </div>
          {o.levelling && <>
            <div className="se-label">Keep rares of other gear to sell</div>
            <div className="lvl-classes">
              {st.vendor_ranges.filter(([a]) => a < st.maps_from).map(([a, b], i) => (
                <button key={i} className={`chip ${o.vendor_rares.includes(i) ? "on" : ""}`}
                  onClick={() => set({ vendor_rares: o.vendor_rares.includes(i) ? o.vendor_rares.filter((x) => x !== i) : [...o.vendor_rares, i] })}>
                  Level {a}–{Math.min(b, st.maps_from)}
                </button>
              ))}
            </div>
            <div className="se-label">White & blue weapons</div>
            <select value={o.rares_from} onChange={(e) => set({ rares_from: +e.target.value })}>
              <option value={0}>show the whole campaign</option>
              {[8, 12, 16, 24, 28, 45].map((n) => <option key={n} value={n}>until area level {n}{n === 16 ? " (NeverSink's choice)" : ""}, then rares only</option>)}
            </select>
            {o.rares_from > 0 && <label className="tick"><input type="checkbox" checked={o.hide_armour} onChange={(e) => set({ hide_armour: e.target.checked })} /> White & blue armour too</label>}
            {st.game === "Poe1" && <>
              <label className="tick"><input type="checkbox" checked={o.minion} onChange={(e) => set({ minion: e.target.checked })} /> Minion bases stand out</label>
              <label className="tick"><input type="checkbox" checked={o.aggressive} onChange={(e) => set({ aggressive: e.target.checked })} /> Hide linked items of other gear too</label>
              <div className="se-label">Newest base stands out as you level (up to 3)</div>
              <div className="lvl-classes">
                {st.weapons.filter((w) => !["Quivers", "Shields"].includes(w)).map((w) => {
                  const on = o.progression.includes(w);
                  return <button key={w} disabled={!on && o.progression.length >= 3} className={`chip ${on ? "on" : ""}`}
                    onClick={() => set({ progression: on ? o.progression.filter((x) => x !== w) : [...o.progression, w] })}>{w}</button>;
                })}
              </div>
            </>}
          </>}
        </div>

        <div className={`card lvl-layer end ${o.endgame ? "on" : ""}`}>
          <div className="row between">
            <div><b>Endgame</b><div className="small">{o.endgame ? <span className="ok">On · only in maps (area level {st.maps_from}+)</span> : <span className="muted">Off · only works in maps</span>}</div></div>
            <Switch on={o.endgame} set={(v) => set({ endgame: v })} label="Endgame layer" />
          </div>
          {o.endgame && <>
            <p className="small muted">Rares of your weapon and armour types stand out in maps. Uniques and the rest of your filter are left alone.</p>
            <label className="tick"><input type="checkbox" checked={o.endgame_hide_other} onChange={(e) => set({ endgame_hide_other: e.target.checked })} /> Hide rares of the other weapon types</label>
          </>}
        </div>

        <div className="card lvl-ground">
          <div className="row between">
            <b>On the ground</b>
            <span className="lvl-where">
              <button className={where === "levelling" ? "on" : ""} onClick={() => setWhere("levelling")}>Levelling</button>
              <button className={where === "maps" ? "on" : ""} onClick={() => setWhere("maps")}>In maps</button>
            </span>
          </div>
          <div className="small muted">Click an item to change how it looks.</div>
          {where === "levelling" ? (o.levelling ? <>
            {firstWeapon && <Ground role="weapon" icon={firstWeapon} text={firstWeapon.base} note="your weapon" />}
            {firstArmour && <Ground role="armour" icon={firstArmour} text={`Rare ${firstArmour.base}`} note={o.armour_look ? "your armour" : "your armour · NeverSink's look"} />}
            {o.vendor_rares.length > 0 && otherWeapon && <Ground role="vendor" icon={otherWeapon} text={`Rare ${otherWeapon.base}`} note={o.vendor_look ? "to sell" : "to sell · NeverSink's look"} />}
            <div className="lvl-hidden small">Hidden for you: {[otherWeapon && `white ${otherWeapon.base}`, hiddenArmour && hiddenArmour.base].filter(Boolean).join(", ") || "nothing"}</div>
          </> : <div className="muted small">Levelling is off.</div>) : (o.endgame ? <>
            {firstWeapon && <Ground role="endgame" icon={firstWeapon} text={`Rare ${firstWeapon.base}`} note="your weapon in maps" />}
            {firstArmour && <Ground role="armour" icon={firstArmour} text={`Rare ${firstArmour.base}`} note="your armour in maps" />}
            {o.endgame_hide_other && otherWeapon && <div className="lvl-hidden small">Hidden for you: rare {otherWeapon.base}</div>}
          </> : <div className="muted small">Endgame is off: your filter shows maps as it is now.</div>)}
        </div>

        <div className="row">
          <button className="primary" onClick={() => apply()} disabled={o.keep.length === 0 && o.armour_types.length === st.armour_types.length}>Save</button>
          {err && <span className="note">{err}</span>}
        </div>
      </div>
    </div>
  );
}
