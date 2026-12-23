import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Mic, X } from "lucide-react";
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { ItemIcon } from "./icons";
import "./voice.css";

/** Voice control (23 Dec 2026, he asked by voice): the box over the game, the title bar's microphone and Settings › Voice.
 *  All the work is in voice_app.rs; these show its view. */
export type VoiceView = { phase: "idle" | "starting" | "listening" | "thinking" | "ask" | "done" | "note"; heard: string; text: string; can_undo: boolean;
  pics: string[]; stays: boolean; reload: boolean; running: { id: number; words: string; until: number }[]; ready: boolean; key: string };

export function useVoice(): VoiceView | null {
  const [v, setV] = useState<VoiceView | null>(null);
  useEffect(() => {
    let on = true;
    invoke<VoiceView>("voice_view").then((x) => on && setV((old) => old ?? x)).catch(() => {});
    const un = listen<VoiceView>("voice", (e) => setV(e.payload));
    return () => { on = false; un.then((f) => f()).catch(() => {}); };
  }, []);
  return v;
}

export function left(until: number, now = Date.now() / 1000) {
  const m = Math.max(1, Math.ceil((until - now) / 60));
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
}

const Bars = () => <span className="vo-bars" aria-hidden="true"><i /><i /><i /><i /><i /></span>;

export function VoiceWindow(): ReactElement {
  const v = useVoice();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { setErr(""); setBusy(""); }, [v?.phase, v?.text]);
  if (!v || v.phase === "idle") return <></>;
  const load = async () => {
    setBusy("Loading it in game…");
    try { await invoke("reload_filter", { fromEditor: true }); void invoke("voice_close"); } catch (e) { setErr(String(e)); setBusy(""); }
  };
  const p = v.phase;
  const title = p === "starting" ? "Getting ready…" : p === "listening" ? "Listening" : p === "thinking" ? "Working it out…" : v.text;
  return (
    <div className={`vo vo-${p}`} role="status">
      <span className="vo-ic">{(p === "ask" || p === "done") && v.pics.slice(0, 2).map((b) => <ItemIcon key={b} base={b} size={v.pics.length > 1 ? 34 : 48} />)}
        {p === "listening" ? <Bars /> : <Mic size={26} />}</span>
      <div className="vo-body">
        {v.heard && p !== "listening" && p !== "starting" && <span className="vo-heard">“{v.heard}”</span>}
        <b>{title}{p === "ask" ? "?" : ""}</b>
        {p === "listening" && <span className="vo-hint">Say what to show, hide or highlight, and for how long</span>}
        {(p === "ask" || p === "done") && v.stays && <span className="vo-hint">Stays until you change it. Say “for an hour” to have it go back by itself.</span>}
        {err && <span className="vo-hint vo-err">{err}</span>}
        {(p === "ask" || p === "done") && <div className="vo-acts">
          {p === "ask" ? <>
            <button className="vo-main" onClick={() => invoke("voice_answer", { yes: true })}>Yes, do it</button>
            <button onClick={() => invoke("voice_answer", { yes: false })}>No</button>
            <span className="vo-hint">or press {v.key} and say yes</span>
          </> : <>
            {v.reload && <button className="vo-main" disabled={!!busy} onClick={load}>{busy || "Load it in game"}</button>}
            {v.can_undo && <button onClick={() => invoke("voice_undo")}>Undo</button>}
          </>}
        </div>}
      </div>
      <button className="vo-x" aria-label="Close" title="Close" onClick={() => invoke("voice_close")}><X size={16} /></button>
    </div>
  );
}

/** The microphone in the main window's title bar. Only on a PC where voice works. */
export function VoiceButton() {
  const v = useVoice();
  if (!v?.ready) return null;
  const on = v.phase === "listening";
  return <button className={on ? "vo-mic on" : "vo-mic"} aria-pressed={on} title={on ? "Stop listening" : `Talk to Lodestone${v.key ? ` (${v.key} in game)` : ""}`}
    aria-label="Talk to Lodestone" onClick={() => invoke("voice_key")}><Mic size={17} /></button>;
}

/** Settings › Voice. */
export function VoiceSettings({ children }: { children: ReactNode }) {
  const v = useVoice();
  const [text, setText] = useState("");
  const [, tick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 20000); return () => window.clearInterval(t); }, []);
  if (!v) return null;
  const say = () => { if (text.trim()) { void invoke("voice_say", { text }); setText(""); } };
  return <>
    <div className="card">
      <h2>Talk to Lodestone</h2>
      {v.ready ? <p className="muted small">Press the key in game, or the microphone at the top of this window, and say what you want your filter to do. It stops listening when you pause.</p>
        : <p className="muted small">Voice isn't set up on this PC: it uses the speech recognition of the hands-free plugin. You can still type below.</p>}
      <ul className="vo-try">
        <li>“For the next little while, I want all mana flasks to show”</li>
        <li>“Hide white rings for two hours”</li>
        <li>“Highlight divine orbs in red”</li>
        <li>“Undo that”</li>
      </ul>
      <div className="vo-type">
        <input className="text" placeholder="Or type it here" aria-label="Type a request" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") say(); }} />
        <button disabled={!text.trim()} onClick={say}>Do it</button>
      </div>
      {children}
      <p className="muted small">Your voice stays on this PC. Simple requests are worked out here. Looser wording goes to Claude as text, on your own Claude plan. Hiding anything always asks first.</p>
    </div>
    <div className="card">
      <h2>Going back by itself</h2>
      {!v.running.length ? <p className="muted small">Nothing right now. Changes you ask for “for an hour” wait here until their time is up.</p>
        : v.running.map((r) => <div className="vo-run" key={r.id}><span>{r.words}</span><b>{left(r.until)} left</b><button onClick={() => invoke("voice_put_back", { id: r.id })}>Put back now</button></div>)}
    </div>
  </>;
}
