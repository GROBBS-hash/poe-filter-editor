import { Tip } from "./Help";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ProfileInfo } from "./types";
import DropPreview from "./DropPreview";
import { LookButton } from "./StyleEditor";
import { ItemIcon } from "./icons";

type LevelLook = { text: number[]; border: number[] | null; background: number[] };
type Theme = { name: string; levels: LevelLook[]; classic?: Record<string, number[]> | null; neversink_style?: string | null; game?: string | null };

type CardLabel = { text: string; visibility: string; reason: string; by_user_edit: boolean;
  item: { name?: string | null; base_type: string; rarity: string };
  style: { text?: number[] | null; border?: number[] | null; background?: number[] | null } };
type Cards = { cards: { name: string; labels: CardLabel[] }[]; examples: (string | null)[] };

/** Classic style, same maths as the app's filter builder: the item kind's
 *  colour, more solid and brighter the better the item. */
const CATEGORIES = ["Unique", "Rare", "Magic", "Normal", "Currency", "Divination", "Gem", "Fractured", "Top base", "Map", "Quest"];
function classicLook(hue: number[], i: number): LevelLook {
  const tint = [0.42, 0.30, 0.20, 0.11, 0.05, 0.0][i];
  const alpha = [255, 245, 230, 210, 180, 140][i];
  const shade = [0.45, 0.25, 0.10, 0.0, -0.22, -0.42][i];
  const mix = (c: number, k: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k))));
  const text = [mix(hue[0], shade), mix(hue[1], shade), mix(hue[2], shade), 255];
  const bg = [Math.floor(hue[0] * tint), Math.floor(hue[1] * tint), Math.floor(hue[2] * tint), alpha];
  const border = i === 0 ? [255, 255, 255, 255]
    : i === 1 ? [mix(hue[0], 0.3), mix(hue[1], 0.3), mix(hue[2], 0.3), 255]
    : i === 2 ? [hue[0], hue[1], hue[2], 255]
    : i === 3 ? [hue[0], hue[1], hue[2], 140] : null;
  return { text, border, background: bg };
}
/** Six examples showing off a classic theme: [text, kind, level]. */
const CLASSIC_SAMPLES: [string, string, number][] = [
  ["Headhunter", "Unique", 0], ["The Doctor", "Divination", 0], ["Divine Orb", "Currency", 1],
  ["Fractured Vise", "Fractured", 2], ["Rare Ring", "Rare", 3], ["Plain Unique", "Unique", 4],
];

/** Value levels. What's at each one differs per filter, so example drops come from the app (`examples`). */
const LEVELS = [{ name: "Chase" }, { name: "High" }, { name: "Good" }, { name: "Medium" }, { name: "Low" }, { name: "Junk" }];
const NEVERSINK: Theme = { name: "", levels: [
  { text: [255, 0, 0, 255], border: [255, 0, 0, 255], background: [255, 255, 255, 255] },
  { text: [255, 255, 255, 255], border: [255, 255, 255, 255], background: [240, 90, 35, 255] },
  { text: [0, 0, 0, 255], border: [0, 0, 0, 255], background: [213, 159, 0, 255] },
  { text: [255, 255, 255, 255], border: [255, 255, 255, 255], background: [40, 40, 40, 255] },
  { text: [255, 255, 119, 255], border: null, background: [0, 0, 0, 220] },
  { text: [180, 180, 180, 255], border: null, background: [0, 0, 0, 180] },
] };

const PALETTES = ["Dracula", "Nord", "Catppuccin", "Gruvbox", "Tokyo Night", "Solarized", "Rosé Pine", "Monokai", "One Dark"];
const css = (c: number[] | null) => (c ? `rgba(${c[0]},${c[1]},${c[2]},${c[3] / 255})` : "transparent");
const hex = (c: number[]) => "#" + c.slice(0, 3).map((n) => n.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string, a = 255) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(a);

/** A theme's card: real drops as this filter shows them with that theme (`labels`); plain level colours until they arrive. */
function Samples({ t, labels }: { t: Theme; labels?: CardLabel[] }) {
  if (labels?.length) {
    return (
      <div className="th-samples">
        {labels.map((l) => (
          <span key={l.text} className="th-label th-real" title={l.by_user_edit ? `${l.reason} (your own look: the same in every theme)` : l.reason}
            style={{ color: css(l.style.text ?? [200, 200, 200, 255]), borderColor: css(l.style.border ?? null), background: css(l.style.background ?? [0, 0, 0, 190]) }}>
            <ItemIcon name={l.item.rarity === "Unique" ? l.item.name ?? null : null} base={l.item.base_type} size={18} />{l.text}{l.by_user_edit && <i className="th-mine" />}
          </span>
        ))}
      </div>
    );
  }
  if (t.classic) {
    return (
      <div className="th-samples">
        {CLASSIC_SAMPLES.map(([text, kind, level]) => {
          const l = classicLook(t.classic![kind] ?? [210, 210, 210], level);
          return <span key={text} className="th-label" style={{ color: css(l.text), borderColor: css(l.border), background: css(l.background) }}>{text}</span>;
        })}
      </div>
    );
  }
  return (
    <div className="th-samples">
      {t.levels.map((l, i) => (
        <span key={i} className="th-label" style={{ color: css(l.text), borderColor: css(l.border), background: css(l.background) }}>
          {LEVELS[i].name}
        </span>
      ))}
    </div>
  );
}

function ThemeEditor({ start, isNew, examples, onSave, onCancel }: {
  start: Theme; isNew: boolean; examples: (string | null)[]; onSave: (t: Theme) => void; onCancel: () => void;
}) {
  const [t, setT] = useState<Theme>(JSON.parse(JSON.stringify(start)));
  const setLevel = (i: number, patch: Partial<LevelLook>) =>
    setT((x) => ({ ...x, levels: x.levels.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  if (t.classic) {
    const setHue = (cat: string, h: string) => setT((x) => ({ ...x, classic: { ...x.classic!, [cat]: fromHex(h).slice(0, 3) } }));
    return (
      <div className="card">
        <h2>{isNew ? "New theme" : `Edit “${start.name}”`}</h2>
        <input className="text" placeholder="Theme name" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} />
        <p className="muted small">Pick a colour for each kind of item. Better items get a more solid, brighter version of it (left = Chase, right = Junk).</p>
        <div className="th-edit">
          {CATEGORIES.map((cat) => {
            const hue = t.classic![cat] ?? [210, 210, 210];
            return (
              <div key={cat} className="th-edit-row">
                <span className="th-level wide">{cat}</span>
                <input type="color" value={hex(hue)} onChange={(e) => setHue(cat, e.target.value)} />
                <span className="th-strip">
                  {[0, 1, 2, 3, 4, 5].map((i) => {
                    const l = classicLook(hue, i);
                    return <span key={i} className="th-chip" title={LEVELS[i].name}
                      style={{ color: css(l.text), borderColor: css(l.border), background: css(l.background) }}>{LEVELS[i].name}</span>;
                  })}
                </span>
              </div>
            );
          })}
        </div>
        <div className="row between">
          <button onClick={onCancel}>Cancel</button>
          <button className="primary" disabled={!t.name.trim()} onClick={() => onSave(t)}>Save theme</button>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h2>{isNew ? "New theme" : `Edit “${start.name}”`}</h2>
      <input className="text" placeholder="Theme name" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} />
      <div className="th-edit">
        {t.levels.map((l, i) => (
          <div key={i} className="th-edit-row">
            <span className="th-level">{LEVELS[i].name}</span>
            <span className="th-label" style={{ color: css(l.text), borderColor: css(l.border), background: css(l.background) }}>
              {examples[i] ?? LEVELS[i].name}
            </span>
            <label>Text <input type="color" value={hex(l.text)} onChange={(e) => setLevel(i, { text: fromHex(e.target.value) })} /></label>
            <label>Border <input type="checkbox" checked={!!l.border}
              onChange={(e) => setLevel(i, { border: e.target.checked ? [...l.text] : null })} />
              <input type="color" disabled={!l.border} value={hex(l.border ?? [0, 0, 0])}
                onChange={(e) => setLevel(i, { border: fromHex(e.target.value) })} /></label>
            <label>Back <input type="color" value={hex(l.background)}
              onChange={(e) => setLevel(i, { background: fromHex(e.target.value, l.background[3]) })} /></label>
            <label title="How see-through the background is">Solid
              <input type="range" min={60} max={255} value={l.background[3]}
                onChange={(e) => setLevel(i, { background: [...l.background.slice(0, 3), +e.target.value] })} /></label>
          </div>
        ))}
      </div>
      <div className="row between">
        <button onClick={onCancel}>Cancel</button>
        <button className="primary" disabled={!t.name.trim()} onClick={() => onSave(t)}>Save theme</button>
      </div>
    </div>
  );
}

type CarryReport = { theme?: string | null; new_theme?: Theme | null; exact: number; by_level: number; items: number; hides: number; skipped: string[] };
const gameName = (g: string) => (g === "Poe2" ? "PoE 2" : "PoE 1");

/** Copy a filter's look from the other game (7 Dec: players who made their filter just right in one game want the other
 *  to "feel like home"). Shows what would come over first; the copy is one undo step in My edits. */
function CarryLook({ profile, others, onDone }: { profile: ProfileInfo; others: ProfileInfo[]; onDone: () => void }) {
  const [from, setFrom] = useState(others[0]?.id ?? "");
  const [opts, setOpts] = useState({ theme: true, tier_looks: true, item_looks: true, hides: false });
  const [plan, setPlan] = useState<CarryReport | null>(null);
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || !from) return;
    let on = true;
    setPlan(null);
    invoke<CarryReport>("carry_look", { from, to: profile.id, opts, apply: false }).then((r) => { if (on) setPlan(r); }).catch((e) => on && setMsg(String(e)));
    return () => { on = false; };
  }, [open, from, opts, profile.id]);
  if (!others.length) return null;
  const other = gameName(others[0].game);
  const src = others.find((p) => p.id === from);
  const count = plan ? plan.exact + plan.by_level + plan.items + plan.hides : 0;
  const go = async () => {
    try {
      const r = await invoke<CarryReport>("carry_look", { from, to: profile.id, opts, apply: true });
      setMsg(`Done: “${profile.name}” now has ${src?.name}'s look${r.theme ? ` (theme ${r.theme})` : ""}, ${r.exact + r.by_level + r.items + r.hides} edits added. Press F4 in game. Undo it in My edits if you don't like it.`);
      setOpen(false);
      onDone();
    } catch (e) { setMsg(String(e)); }
  };
  const tick = (k: keyof typeof opts, label: string, tip: string) => (
    <label className="carry-opt" title={tip}><input type="checkbox" checked={opts[k]} onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })} /> {label}</label>);
  return (
    <div className="card carry">
      <div className="row between">
        <h2>Copy your look from {other} <Tip>PoE 1 and PoE 2 drop different items and NeverSink sorts them differently, so nothing
          is copied blindly. The theme carries over (a NeverSink style as the same style, or as your own theme when {gameName(profile.game)} hasn't got it).
          A tier you recoloured goes on the same tier, or on a similar tier in the same section. Looks for named items come over only when those items exist in {gameName(profile.game)}.
          What can't come over is listed, with why. Everything copied is an ordinary edit you can undo, switch off or change.</Tip></h2>
        {!open && <button onClick={() => setOpen(true)}>Copy from {other}…</button>}
      </div>
      {!open && <p className="muted small">Made your {other} filter just how you like it? Give “{profile.name}” the same look so it feels like home.</p>}
      {open && <>
        <div className="row carry-row">
          <span>From</span>
          <select value={from} onChange={(e) => setFrom(e.target.value)}>
            {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <span>to “{profile.name}”</span>
        </div>
        <div className="row carry-row">
          {tick("theme", "Theme", "The colour theme of the whole filter")}
          {tick("tier_looks", "Tier looks", "Tiers you gave your own look")}
          {tick("item_looks", "Item looks", "Edits that give named items your own look")}
          {tick("hides", "What I hid", "Tiers and items you hid. Off by default: what's worth picking up differs between the games.")}
        </div>
        {!plan ? <p className="muted small">Working out what would come over…</p> : <div className="carry-plan">
          <ul>
            {opts.theme && <li>{plan.theme ? <>Theme: <b>{plan.theme}</b>{plan.new_theme ? " (added to your themes: " + gameName(profile.game) + " hasn't got this NeverSink style)" : ""}</> : <span className="muted">No theme on {src?.name}: “{profile.name}” keeps its own</span>}</li>}
            {(plan.exact > 0 || plan.by_level > 0) && <li>{plan.exact + plan.by_level} tier looks{plan.by_level ? ` (${plan.by_level} on similar tiers)` : ""}</li>}
            {plan.items > 0 && <li>{plan.items} item looks</li>}
            {plan.hides > 0 && <li>{plan.hides} hides</li>}
            {count === 0 && !plan.theme && <li className="muted">Nothing that fits {gameName(profile.game)}.</li>}
          </ul>
          {plan.skipped.length > 0 && <details><summary className="muted small">{plan.skipped.length} can't come over (why)</summary>
            <ul className="muted small">{plan.skipped.map((s, i) => <li key={i}>{s}</li>)}</ul></details>}
          <div className="row">
            <button disabled={count === 0 && !plan.theme} onClick={go}>Copy to “{profile.name}”</button>
            <button className="link" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>}
      </>}
      {msg && <div className="note">{msg}</div>}
    </div>
  );
}

export default function Themes({ profile, others = [], onChange }: { profile: ProfileInfo; others?: ProfileInfo[]; onChange: () => void }) {
  const [list, setList] = useState<{ builtin: Theme[]; custom: Theme[] } | null>(null);
  const [editing, setEditing] = useState<{ theme: Theme; oldName: string | null } | null>(null);
  const [msg, setMsg] = useState("");
  /** Theme being previewed ("" = NeverSink's own colours). */
  const [previewing, setPreviewing] = useState<string | null>(null);

  const [cards, setCards] = useState<Cards | null>(null);
  // Real labels for every card: recomputed when the filter or your themes change.
  useEffect(() => {
    let on = true;
    invoke<Cards>("theme_cards", { id: profile.id }).then((c) => { if (on) setCards(c); }).catch(() => { if (on) setCards(null); });
    return () => { on = false; };
  }, [profile, list]);

  const load = () => invoke<{ builtin: Theme[]; custom: Theme[] }>("list_themes").then(setList).catch((e) => setMsg(String(e)));
  useEffect(() => { load(); }, []);

  const use = async (name: string | null) => {
    try {
      await invoke("set_profile_theme", { id: profile.id, name });
      setMsg(name ? `“${profile.name}” now uses ${name}. Press F4 in game to see it.` : `“${profile.name}” is back to NeverSink's own colours. Press F4 in game.`);
      onChange();
    } catch (e) { setMsg(String(e)); }
  };
  const save = async (t: Theme) => {
    try {
      await invoke("save_theme", { theme: t, oldName: editing?.oldName ?? null });
      setEditing(null);
      setMsg(`Saved “${t.name.trim()}”.`);
      load();
      onChange();
    } catch (e) { setMsg(String(e)); }
  };
  const remove = async (name: string) => {
    if (!confirm(`Delete the theme “${name}”? Filters using it go back to NeverSink's colours.`)) return;
    await invoke("delete_theme", { name }).catch((e) => setMsg(String(e)));
    load();
    onChange();
  };
  const copyOf = (t: Theme) => {
    const taken = new Set([...(list?.builtin ?? []), ...(list?.custom ?? [])].map((x) => x.name));
    let n = `${t.name || "NeverSink"} (mine)`, i = 2;
    while (taken.has(n)) n = `${t.name || "NeverSink"} (mine ${i++})`;
    // A copy of a NeverSink style becomes an editable six-level theme from its colours.
    setEditing({ theme: { ...JSON.parse(JSON.stringify(t)), name: n, neversink_style: null, game: null }, oldName: null });
  };

  if (editing) {
    return <ThemeEditor start={editing.theme} isNew={!editing.oldName} examples={cards?.examples ?? []} onSave={save} onCancel={() => setEditing(null)} />;
  }
  if (!list) return <div className="card">{msg || "Loading themes…"}</div>;

  const card = (t: Theme, kind: "neversink" | "builtin" | "custom") => {
    const name = kind === "neversink" ? null : t.name;
    const inUse = (profile.theme ?? null) === name;
    return (
      <div key={kind + t.name} className={`th-card ${inUse ? "on" : ""}`}>
        <div className="row between">
          <b>{kind === "neversink" ? "NeverSink's own colours" : t.name}</b>
          <span>
            {kind === "custom" && <>
              <button className="link" onClick={() => setEditing({ theme: t, oldName: t.name })}>Edit</button>
              <button className="link" onClick={() => remove(t.name)}>Delete</button>
            </>}
            <button className="link" onClick={() => copyOf(t)}>Copy & make my own</button>
          </span>
        </div>
        <LookButton hint={kind === "custom" ? "edit colours" : "copy & edit colours"} title="Click to change these colours"
          onClick={() => kind === "custom" ? setEditing({ theme: t, oldName: t.name }) : copyOf(t)}><Samples t={t} labels={cards?.cards.find((c) => c.name === (name ?? ""))?.labels} /></LookButton>
        <button className="link" onClick={() => setPreviewing(previewing === (name ?? "") ? null : (name ?? ""))}>
          {previewing === (name ?? "") ? "Close preview" : "Preview with real drops"}
        </button>
        {previewing === (name ?? "") && <DropPreview profile={profile} theme={name ?? ""} />}
        <button className={inUse ? "wide in-use" : "wide"} disabled={inUse} onClick={() => use(name)}>
          {inUse ? `✓ In use on “${profile.name}”` : `Use for “${profile.name}”`}
        </button>
      </div>
    );
  };

  return (
    <>
      <div className="card">
        <h2>Themes for “{profile.name}” <Tip>Recolours NeverSink's labels by how valuable they are, from Chase down to Junk.
          Sizes, beams, icons and sounds stay the same, and your own edits, tier changes and price tiers keep their own looks.
          Each card shows real drops as “{profile.name}” would show them; a gold dot marks your own looks (edits, tier changes, price tiers), which stay the same in every theme.</Tip></h2>
        <p className="muted small">Recolour the whole filter in one click. Sounds and your own edits stay as they are.</p>
        {msg && <div className="note">{msg}</div>}
      </div>
      <CarryLook profile={profile} others={others} onDone={() => { load(); onChange(); }} />
      {(() => {
        const game = profile.game === "Poe1" ? "poe1" : "poe2";
        const fits = (t: Theme) => !t.game || t.game === game;
        const ours = list.builtin.filter((t) => !t.neversink_style && !PALETTES.includes(t.name));
        const palettes = list.builtin.filter((t) => PALETTES.includes(t.name));
        const neversink = list.builtin.filter((t) => t.neversink_style && fits(t));
        return <>
          <div className="th-grid">
            {card(NEVERSINK, "neversink")}
            {list.custom.map((t) => card(t, "custom"))}
            {ours.map((t) => card(t, "builtin"))}
          </div>
          <h2 className="th-section">NeverSink's styles <span className="muted small">the same ones FilterBlade offers, copied rule by rule</span></h2>
          <div className="th-grid">{neversink.map((t) => card(t, "builtin"))}</div>
          <h2 className="th-section">Popular colour palettes <span className="muted small">from well-loved app and code-editor themes</span></h2>
          <div className="th-grid">{palettes.map((t) => card(t, "builtin"))}</div>
        </>;
      })()}
    </>
  );
}
