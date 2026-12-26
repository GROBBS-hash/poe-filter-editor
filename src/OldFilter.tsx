import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { OldFile, STRICTNESS_NAMES } from "./types";

/** What moving a filter onto NeverSink's newest did, in words. */
export function movedText(name: string, level: number, r: { sounds_kept: number; sounds_skipped: string[] }) {
  const kept = r.sounds_kept ? ` ${r.sounds_kept} sounds from your old file came along; the colours are NeverSink's.` : "";
  const lost = r.sounds_skipped.length ? ` ${r.sounds_skipped.length} sounds had no place in the new filter.` : "";
  return `“${name}” is up to date (${STRICTNESS_NAMES[level]}) and stays that way.${kept}${lost}`;
}

/** 26 Dec: "I thought we auto update filters when we turn them on." Filters made from a file of your own don't, and
 *  nothing said so: newer items dropped in bright pink. Says it, with one button that brings the filter up to date.
 *  The strictness is his to pick: NeverSink's newest Semi-Strict shows more plain gear in early maps than the old one. */
export default function OldFilter({ id, name, old, onDone, onError }: {
  id: string; name: string; old: OldFile; onDone: (msg: string) => void; onError: (msg: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState(old.level ?? 3);
  const go = async () => {
    setBusy(true);
    try { onDone(movedText(name, level, await invoke("set_base", { id, strictness: level, filePath: null }))); }
    catch (e) { onError(String(e)); } finally { setBusy(false); }
  };
  return (
    <div className="old-filter">
      <span><b>This filter is out of date.</b> It's made from a file with NeverSink {old.version}; the game's items are from {old.newest}. Items it
        doesn't know drop in bright pink. Stricter hides more plain gear.</span>
      <select aria-label="Strictness to update to" value={level} disabled={busy} onChange={(e) => setLevel(+e.target.value)}>
        {STRICTNESS_NAMES.map((n, i) => <option key={n} value={i}>{n}{i === old.level ? " (as now)" : ""}</option>)}
      </select>
      <button disabled={busy} onClick={go} title={`Moves it to NeverSink's newest ${STRICTNESS_NAMES[level]}. Your edits and sounds stay; you can undo it.`}>
        {busy ? "Updating…" : "Bring it up to date"}</button>
    </div>
  );
}
