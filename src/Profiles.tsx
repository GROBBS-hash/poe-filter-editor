import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import SharePacks from "./Share";
import { Tip } from "./Help";
import OldFilter from "./OldFilter";
import { Overview, ProfileInfo, STRICTNESS_NAMES } from "./types";

/** "Built on": NeverSink at a strictness (kept up to date), or your own file. */
function BaseChooser({ p, dir, onChange, onMsg }: { p: ProfileInfo; dir: string; onChange: () => void; onMsg: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const value = p.strictness != null ? String(p.strictness) : "file";
  const pick = async (v: string) => {
    setBusy(true);
    try {
      if (v === "choose") {
        const f = await open({ defaultPath: dir, filters: [{ name: "Loot filter", extensions: ["filter"] }] });
        if (typeof f !== "string") return;
        await invoke("set_base", { id: p.id, strictness: null, filePath: f });
        onMsg(`“${p.name}” is now built on your file. Press F4 in game to load it.`);
      } else if (v !== "file") {
        onMsg(`Downloading NeverSink's ${STRICTNESS_NAMES[+v]} filter…`);
        const r = await invoke<{ sounds_kept: number; sounds_skipped: string[] }>("set_base", { id: p.id, strictness: +v, filePath: null });
        // Moving off your own file (e.g. a FilterBlade one with a sound pack): its sounds came along as edits.
        const kept = r.sounds_kept ? ` Kept ${r.sounds_kept} sounds from your old file as edits (colours are NeverSink's).` : "";
        const lost = r.sounds_skipped.length ? ` ${r.sounds_skipped.length} had no place in NeverSink's new filter: ${r.sounds_skipped.join("; ")}.` : "";
        onMsg(`“${p.name}” is now NeverSink ${STRICTNESS_NAMES[+v]}, with your edits, prices and theme kept.${kept}${lost} Press F4 in game.`);
      }
      onChange();
    } catch (e) { onMsg(String(e)); } finally { setBusy(false); }
  };
  const fileName = p.strictness == null ? p.base_file.split(/[\\/]/).pop() : null;
  return (
    <select aria-label={"Base filter for " + p.name} className="base-pick" value={value} disabled={busy} onChange={(e) => pick(e.target.value)}>
      <optgroup label="NeverSink (updates automatically)">
        {STRICTNESS_NAMES.map((n, i) => <option key={i} value={String(i)}>{n}</option>)}
      </optgroup>
      <optgroup label="Your own file">
        {fileName && <option value="file">{fileName}</option>}
        <option value="choose">Choose a file (e.g. from FilterBlade)…</option>
      </optgroup>
    </select>
  );
}

type CharFilters = { on: boolean; login: boolean; list: { name: string; filter: string; playing: boolean }[] };

/** The filter each character uses: Lodestone goes back to it when you log in on that character. */
function CharacterFilters({ filters, game, activeId }: { filters: ProfileInfo[]; game?: string | null; activeId: string }) {
  const [v, setV] = useState<CharFilters | null>(null);
  const [msg, setMsg] = useState("");
  const load = useCallback(() => { invoke<CharFilters>("char_filters").then(setV).catch(() => setV(null)); }, []);
  useEffect(load, [load, game, activeId]);
  useEffect(() => { const un = listen("char-filters", load); return () => { un.then((f) => f()); }; }, [load]);
  if (!v) return null;
  const run = (cmd: string, args: Record<string, unknown>) => invoke(cmd, args).then(() => { setMsg(""); load(); }).catch((e) => setMsg(String(e)));
  return (
    <div className="card">
      <h2>A filter for each character</h2>
      <p className="muted small">Log in on a character and Lodestone goes back to the filter you last used on it. A short note in game tells you to press F4 to load it.</p>
      <label className="check">
        <input type="checkbox" checked={v.on} onChange={(e) => run("char_filters_on", { on: e.target.checked })} />
        Switch filter when I change character
      </label>
      {v.on && !v.login && <div className="note">Lodestone needs your pathofexile.com login to see which character you're on. Add it on the Stash worth page.</div>}
      {v.on && v.login && !v.list.length && <p className="muted small">Characters show up here after you log in on them.</p>}
      {v.on && v.list.length > 0 && (
        <ul className="rules profiles-list ec-profiles">
          {v.list.map((c) => (
            <li key={c.name} data-active={c.playing}>
              <span><b>{c.name}</b> {c.playing && <span className="ec-active">Playing</span>}</span>
              <span className="row">
                <select className="base-pick" aria-label={"Filter for " + c.name} value={c.filter}
                  onChange={(e) => run("char_filter_set", { name: c.name, filter: e.target.value })}>
                  {filters.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button className="link" title="Forget this character (it comes back the next time you log in on it)" onClick={() => run("char_filter_set", { name: c.name, filter: null })}>Forget</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {msg && <div className="note">{msg}</div>}
    </div>
  );
}

export default function Profiles({ ov, active, game, onChange, onNew }: { ov: Overview; active: ProfileInfo; game?: "Poe1" | "Poe2" | null; onChange: () => void; onNew: () => void }) {
  const [name, setName] = useState("");
  const [inherit, setInherit] = useState(true);
  const [msg, setMsg] = useState("");

  const fork = async () => {
    try {
      await invoke("fork_profile", { from: active.id, name: name.trim(), inherit });
      setMsg(`Saved “${name.trim()}”. It's now your active filter.`);
      setName("");
      onChange();
    } catch (e) { setMsg(String(e)); }
  };
  const del = async (id: string) => {
    const p = ov.profiles.find((x) => x.id === id);
    if (!confirm(`Delete “${p?.name ?? "this filter"}”?\n\nIts filter file is removed from your game folder too (it goes to the Recycle Bin, so you can get it back from there).`)) return;
    await invoke("delete_profile", { id }).catch((e) => setMsg(String(e)));
    onChange();
  };
  const nameOf = (id?: string | null) => ov.profiles.find((p) => p.id === id)?.name;

  return (
    <>
      <div className="card">
        <div className="row between">
          <h2>Your filters <Tip><b>Going stricter?</b> Change <b>Built on</b> to e.g. Uber Strict: your edits, tier changes, levelling setup,
            price tiers and theme all carry over. <b>Want both?</b> Make a copy first, then change it, and switch between them in
            game with F4. <b>FilterBlade file?</b> Choose it under “Your own file”; your edits go on top of it.</Tip></h2>
          <button className="primary" onClick={onNew}>+ New filter</button>
        </div>
        <p className="muted small">Change strictness here. Your edits, price tiers and theme carry over.</p>
        <ul className="rules profiles-list ec-profiles">
          {ov.profiles.filter((p) => !game || p.game === game).map((p) => (
            <li key={p.id} data-active={p.id === active.id}>
              <span>
                <b>{p.name}</b> {p.id === active.id && <span className="ec-active">Active</span>}
                <span className="muted small">
                  {p.game === "Poe1" ? "PoE 1" : "PoE 2"}{p.base_version ? ` · NeverSink ${p.base_version}` : ""}
                  {p.parent ? ` · follows ${nameOf(p.parent)}` : ""} · {p.rules.length} edits{p.theme ? ` · ${p.theme}` : ""}
                </span>
              </span>
              <span className="row">
                {p.id !== active.id && <button onClick={async () => {
                  try { await invoke("set_active", {id:p.id}); onChange(); setMsg("Editing " + p.name + ". Reload in game to apply it."); }
                  catch (e) { setMsg(String(e)); }
                }}>Use filter</button>}
                <BaseChooser p={p} dir={p.game === "Poe1" ? ov.poe1_dir : ov.poe2_dir} onChange={onChange} onMsg={setMsg} />
                <button className="link profile-del" title="Delete this filter profile (asks first; its file in your game folder goes to the Recycle Bin)" onClick={() => del(p.id)}>Delete</button>
              </span>
              {p.old_file && <OldFilter id={p.id} name={p.name} old={p.old_file} onError={setMsg}
                onDone={(m) => { setMsg(m + (p.id === active.id ? " Press F4 in game to load it." : "")); onChange(); }} />}
            </li>
          ))}
        </ul>
        {msg && <div className="note">{msg}</div>}
      </div>
      <CharacterFilters filters={ov.profiles.filter((p) => p.game === (game ?? active.game))} game={game} activeId={active.id} />
      <SharePacks active={active} names={ov.profiles.map((p) => p.name)} onChange={onChange} />
      <div className="card">
        <h2>Make a copy of “{active.name}”</h2>
        <p className="muted">
          Try a stricter filter or a new look without changing “{active.name}”. The copy becomes active.
        </p>
        <input className="text" aria-label="Copy name" placeholder="Name of the copy, e.g. Levelling or Strict 1" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="check">
          <input type="checkbox" checked={inherit} onChange={(e) => setInherit(e.target.checked)} />
          {inherit
            ? <>Linked: later changes to “{active.name}” also show up in the copy. Your changes to the copy stay only in the copy.</>
            : <>Separate: the copy is on its own. Later changes to “{active.name}” don't reach it.</>}
        </label>
        {name.trim() && <div className="muted small">In game it shows as “{name.trim()}”</div>}
        <button disabled={!name.trim()} onClick={fork}>Make the copy</button>
        <p className="muted small">
          The copy becomes the filter you're editing (switch back with the filter picker at the top). In game, pick it once
          under Options → Game → Item filter, then F4 reloads it as usual.
        </p>
      </div>

    </>
  );
}
