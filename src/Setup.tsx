import { ArrowRight, Check, ChevronLeft } from "lucide-react";
import { Relic } from "./Shortcuts";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Game, Overview, STRICTNESS_NAMES } from "./types";

type Found = { name: string; path: string; modified: number; neversink: boolean; version?: string | null };
/** Where the new filter starts from. */
type Start = { kind: "neversink"; level: number } | { kind: "file"; path: string; name: string };

const ago = (secs: number) => {
  const d = Math.floor((Date.now() / 1000 - secs) / 86400);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 60 ? `${d} days ago` : `${Math.floor(d / 30)} months ago`;
};

/** First-time setup (also used for "New filter"). Three short steps, then how to load it in game. */
export default function Setup({ ov, onDone, onCancel, startGame }: { ov: Overview; onDone: () => void; onCancel?: () => void; startGame?: Game }) {
  const [step, setStep] = useState(0);
  const [game, setGame] = useState<Game>(startGame ?? "Poe1");
  const [found, setFound] = useState<Found[] | null>(null);
  const [start, setStart] = useState<Start>({ kind: "neversink", level: 2 });
  const [name, setName] = useState(ov.profiles.length ? "" : "League Start");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Look in the game's filter folder for files to offer too. NeverSink's own (kept up to date) stays picked: a file in
  // the folder never gets his updates (11 Dec: a fresh PoE 2 filter for 1.0 would have started on an old export).
  useEffect(() => {
    if (step !== 1) return;
    let live = true;
    setFound(null);
    invoke<Found[]>("list_filters", { game }).then(result => { if (live) setFound(result ?? []); }).catch(() => { if (live) setFound([]); });
    return () => { live = false; };
  }, [step, game]);

  const pick = async () => {
    const f = await open({ defaultPath: game === "Poe1" ? ov.poe1_dir : ov.poe2_dir, filters: [{ name: "Loot filter", extensions: ["filter"] }] });
    if (typeof f === "string") setStart({ kind: "file", path: f, name: f.split(/[\\/]/).pop() ?? f });
  };

  const finish = async () => {
    setError("");
    setBusy(true);
    try {
      const id = await invoke<string>("create_profile", {
        name: name.trim(), game,
        basePath: start.kind === "file" ? start.path : null,
        strictness: start.kind === "neversink" ? start.level : null,
      });
      // The game and filter have to agree even if PoE 2 was chosen on first launch.
      await invoke("set_active", { id });
      setStep(3);
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  };

  const gameName = game === "Poe1" ? "Path of Exile" : "Path of Exile 2";

  return (
    <div className="page setup">
      <section className="ec-landscape">
        <div className="ec-kicker">Lodestone Eclipse</div>
        <h1>{step === 3 ? "Ready to play" : ov.profiles.length ? "New filter" : "Your first filter"}</h1>
        <p>{step === 3 ? "Load your filter in game to start." : "Eclipse saves a separate copy. Your original stays intact."}</p>
      </section>
      {step < 3 && <div className="ec-progress">
        {["Game", "Base filter", "Name"].map((label,i) => <span key={label} aria-current={step === i ? "step" : undefined}>
          <b>{step > i ? <Check size={14}/> : i + 1}</b>{label}</span>)}
        {onCancel && <button className="link" disabled={busy} onClick={onCancel}>Cancel</button>}
      </div>}
      {step === 0 && (
        <div className="card">
          <h2>Which game are you playing?</h2>
          <div className="ec-games">
            {(["Poe1", "Poe2"] as Game[]).map(g => (
              <button key={g} aria-pressed={game === g} onClick={() => {
                if (game !== g) { setGame(g); setStart({kind:"neversink",level:2}); setError(""); }
              }}>
                <Relic index={g === "Poe1" ? 5 : 6}/>
                {g === "Poe1" ? "Path of Exile" : "Path of Exile 2"}
                {game === g && <Check size={18}/>}
              </button>
            ))}
          </div>
          <div className="row between">
            <span className="muted small">You can switch games at the top of the editor.</span>
            <button className="primary" onClick={() => setStep(1)}>Choose base filter <ArrowRight size={15}/></button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="card">
          <h2>{gameName} · Choose a base filter</h2>
          <p className="muted small">Your edits carry over when you change strictness or update NeverSink.</p>

          <label className={`choice ${start.kind === "neversink" ? "on" : ""}`}>
            <input type="radio" checked={start.kind === "neversink"} onChange={() => setStart({ kind: "neversink", level: 2 })} />
            <span>
              <b>NeverSink's latest filter</b> <span className="muted small">(recommended, updates automatically)</span>
              <select disabled={start.kind !== "neversink"} value={start.kind === "neversink" ? start.level : 2}
                onChange={(e) => setStart({ kind: "neversink", level: +e.target.value })}>
                {STRICTNESS_NAMES.map((n, i) => <option key={i} value={i}>{n}{i === 2 ? " (most people)" : ""}</option>)}
              </select>
            </span>
          </label>

          {found === null && <div className="muted small">Looking in your {gameName} folder…</div>}
          {found && found.length > 0 && <div className="muted small found-head">Or one already in your {gameName} folder (it won't get NeverSink's updates):</div>}
          {found?.map((f) => (
            <label key={f.path} className={`choice ${start.kind === "file" && start.path === f.path ? "on" : ""}`}>
              <input type="radio" checked={start.kind === "file" && start.path === f.path}
                onChange={() => setStart({ kind: "file", path: f.path, name: f.name })} />
              <span>
                <b>{f.name.replace(/\.filter$/i, "")}</b>{" "}
                <span className="muted small">
                  {f.neversink ? `NeverSink${f.version ? ` ${f.version}` : ""} (e.g. from FilterBlade)` : "not a NeverSink filter"} · {ago(f.modified)}
                </span>
              </span>
            </label>
          ))}
          <button className="link" onClick={pick}>Choose a file somewhere else…</button>
          {start.kind === "file" && !found?.some((f) => f.path === start.path) && <div className="note">Using {start.name}</div>}

          <div className="row between">
            <button onClick={() => setStep(0)}><ChevronLeft size={15}/> Back</button>
            <button className="primary" onClick={() => setStep(2)}>Name filter <ArrowRight size={15}/></button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="card">
          <h2>Name this filter</h2>
          <p className="muted">{gameName} · {start.kind === "file" ? start.name : "NeverSink "+STRICTNESS_NAMES[start.level]}</p>
          <input className="text" aria-label="Filter name" placeholder="e.g. League Start" disabled={busy} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          {name.trim() && <p className="muted">In game, look for <strong>Eclipse - {name.trim()}</strong></p>}
          <div className="row between">
            <button disabled={busy} onClick={() => setStep(1)}><ChevronLeft size={15}/> Back</button>
            <button className="primary" disabled={!name.trim() || busy} onClick={finish}>
              {busy ? (start.kind === "neversink" ? "Downloading NeverSink…" : "Creating…") : "Create filter"}
            </button>
          </div>
          {error && <div className="error">{error}</div>}
        </div>
      )}

      {step === 3 && (
        <div className="card done">
          <h2>“{name.trim()}” is ready</h2>
          <ol className="steps">
            <li>Go to {gameName} (Windowed Fullscreen works best).</li>
            <li>Press <b>F4</b>. It switches the game to “Eclipse - {name.trim()}” and loads it.</li>
            <li>Hover any item, in your bags or on the ground, and press <b>F2</b> to see what the filter does with it and change it.</li>
          </ol>
          <p className="muted small">The app sits in your system tray while you play. Close this window any time; the hotkeys keep working.</p>
          <button className="primary" onClick={onDone}>Open Home <ArrowRight size={15}/></button>
        </div>
      )}
    </div>
  );
}
