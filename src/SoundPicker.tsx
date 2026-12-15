import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Sound } from "./StyleEditor";

const NAMED = ["ShAlchemy", "ShBlessed", "ShChaos", "ShDivine", "ShExalted", "ShFusing", "ShGeneral", "ShMirror", "ShRegal", "ShVaal"];

/** What a sound is called on the button. */
export function soundName(s: Sound): string {
  if (s.kind === "Default") return "Normal drop sound";
  if (s.kind === "Off") return "Silent";
  if (s.kind === "Builtin") return /^\d+$/.test(s.id) ? `Game sound ${s.id}` : `Game: ${s.id.replace(/^Sh/, "")}`;
  return s.file.replace(/\.(wav|mp3|ogg)$/i, "").replace(/^.*\//, "");
}

let audio: HTMLAudioElement | null = null;
/** Plays a sound in the app: one of his files, or the game's own (unpacked from his install the first time). */
export async function playSound(file: string, volume = 300, game = false): Promise<string | null> {
  try {
    audio?.pause();
    audio = new Audio(await invoke<string>(game ? "game_sound" : "sound_data", game ? { id: file } : { file }));
    audio.volume = Math.min(1, volume / 300);
    await audio.play();
    return null;
  } catch (e) { return String(e); }
}

/** A "🔊 sound" button that opens a list: click a sound to hear it and pick it (15 Dec, he wanted to set each price
 *  tier's sound in one click and hear which one it is). Used beside "Change look" and inside the look editor. */
export function SoundButton({ value, onChange, inline = false }: { value: Sound; onChange: (s: Sound) => void; inline?: boolean }) {
  const [open, setOpen] = useState(inline);
  const [files, setFiles] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open && !files) invoke<string[]>("list_sounds").then(setFiles).catch(() => setFiles([])); }, [open, files]);
  useEffect(() => {
    if (!open || inline) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open, inline]);

  // Opened: show the sound this tier has now.
  useEffect(() => { if (open) box.current?.querySelector(".snd-item.on")?.scrollIntoView({ block: "nearest" }); }, [open, files]);
  const vol = value.kind === "Builtin" || value.kind === "Custom" ? value.volume : 300;
  const same = (s: Sound) => JSON.stringify({ ...s, volume: 0 }) === JSON.stringify({ ...value, volume: 0 });
  const pick = async (s: Sound) => {
    onChange(s);
    setErr("");
    const e = s.kind === "Custom" ? await playSound(s.file, vol) : s.kind === "Builtin" ? await playSound(s.id, vol, true) : null;
    if (e) setErr(`Couldn't play it: ${e.replace(/^Error: /, "")}`);
  };
  const item = (s: Sound, label: string, hint?: string) => (
    <button key={label} className={`snd-item ${same(s) ? "on" : ""}`} onClick={() => pick(s)} title={hint}>
      <span className="snd-play">{s.kind === "Custom" || s.kind === "Builtin" ? "▶" : s.kind === "Off" ? "✕" : "♪"}</span>{label}
      {hint && <span className="snd-hint">{hint}</span>}
    </button>
  );
  // Files grouped by folder: loose ones first.
  const groups = new Map<string, string[]>();
  for (const f of files ?? []) { const d = f.includes("/") ? f.split("/")[0] : ""; groups.set(d, [...(groups.get(d) ?? []), f]); }

  const list = (
    <div className="snd-list">
      {err && <div className="snd-err">{err}</div>}
      {item({ kind: "Default" }, "Normal drop sound")}
      {item({ kind: "Off" }, "Silent")}
      {/* The game's own sounds first: what nearly every filter uses (15 Dec, he asked). */}
      <div className="snd-head">Game sounds <span className="muted">(click to hear)</span></div>
      {Array.from({ length: 16 }, (_, i) => item({ kind: "Builtin", id: String(i + 1), volume: vol }, `Game sound ${i + 1}`))}
      {NAMED.map((n) => item({ kind: "Builtin", id: n, volume: vol }, `Game: ${n.slice(2)}`))}
      {files === null && <div className="snd-head">Loading your sounds…</div>}
      {[...groups].map(([dir, fs]) => (
        <div key={dir}>
          <div className="snd-head">{dir ? `Your sounds: ${dir}` : "Your sounds"} <span className="muted">(click to hear)</span></div>
          {fs.map((f) => item({ kind: "Custom", file: f, volume: vol }, f.replace(/^.*\//, "").replace(/\.(wav|mp3|ogg)$/i, "")))}
        </div>
      ))}
      {files?.length === 0 && <div className="snd-head muted">No sound files yet: put .mp3/.wav/.ogg files in the game's filter folder to hear and pick them here.</div>}
    </div>
  );
  const slider = (value.kind === "Builtin" || value.kind === "Custom") && (
    <div className="snd-vol">
      <span>Volume</span>
      <input type="range" min={0} max={300} step={10} value={vol}
        onChange={(e) => onChange({ ...(value as { kind: "Custom"; file: string; volume: number }), volume: +e.target.value })}
        onMouseUp={() => value.kind === "Custom" ? playSound(value.file, vol) : value.kind === "Builtin" && playSound(value.id, vol, true)} />
      <span className="se-num">{Math.round((vol / 300) * 100)}%</span>
      {(value.kind === "Custom" || value.kind === "Builtin") && <button className="link" onClick={() => value.kind === "Custom" ? playSound(value.file, vol) : playSound(value.id, vol, true)}>▶ Play</button>}
    </div>
  );
  if (inline) return <div className="snd inline">{list}{slider}</div>;
  return (
    <span className="snd" ref={box}>
      <button className="link snd-btn" onClick={() => setOpen(!open)} title="Pick the drop sound: click one to hear it">
        🔊 {soundName(value)}
      </button>
      {open && <div className="snd-pop">{list}{slider}</div>}
    </span>
  );
}
