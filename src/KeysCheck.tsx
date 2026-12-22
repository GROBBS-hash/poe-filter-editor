/** "Your hotkeys won't work right now" and Settings' "Are my hotkeys working?" (22 Dec 2026, he picked the mock-ups). */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { friendly } from "./errors";
import { HOTKEYS } from "./hotkeys";

/** Path of Exile runs as administrator and Lodestone doesn't. */
export function AdminCard() {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    invoke<boolean>("admin_blocked").then((b) => setOn(!!b)).catch(() => {});
    const a = listen<boolean>("admin-blocked", (e) => setOn(e.payload));
    return () => { a.then((f) => f()); };
  }, []);
  if (!on) return null;
  return (
    <div className="admin-card" role="alert">
      <h2>Your hotkeys won't work right now</h2>
      <p>Path of Exile is running as administrator, so Windows stops Lodestone hearing your keys and copying items.</p>
      <div className="row">
        <button className="primary" disabled={busy} onClick={() => { setBusy(true); setErr("");
          invoke("restart_as_admin").catch((e) => { setErr(friendly(e)); setBusy(false); }); }}>{busy ? "Waiting for Windows…" : "Restart Lodestone as administrator"}</button>
        <button onClick={() => { setOn(false); invoke("admin_not_now").catch(() => {}); }}>Not now</button>
      </div>
      {err && <div className="danger-text small">{err}</div>}
    </div>
  );
}

type KeyState = { name: string; heard: number | null; taken: boolean };
const heardText = (s: number) => { const [n, w] = s < 60 ? [Math.max(1, s), "second"] : s < 3600 ? [Math.round(s / 60), "minute"] : [Math.round(s / 3600), "hour"]; return `Heard ${n} ${w}${n === 1 ? "" : "s"} ago`; };

/** Every key that's set, and when Lodestone last heard it (since it started). */
export function KeysWorking({ settings }: { settings: Record<string, unknown> }) {
  const [list, setList] = useState<KeyState[]>([]);
  useEffect(() => {
    const ask = () => { if (document.visibilityState === "visible") invoke<KeyState[] | null>("hotkey_states").then((l) => setList(l ?? [])).catch(() => {}); };
    ask();
    const t = window.setInterval(ask, 1000);
    return () => window.clearInterval(t);
  }, []);
  const chat = (settings.chat_keys as { key: string; command: string }[] | undefined) ?? [];
  const rows = [
    ...HOTKEYS.filter((h) => h.setting !== "key_cycle" || settings.cycle_enabled)
      .map((h) => ({ name: h.setting, key: String(settings[h.setting] ?? h.def), does: h.name })),
    ...chat.map((c, i) => ({ name: `chat_${i}`, key: c.command.trim() ? c.key : "", does: c.command })),
  ].filter((r) => r.key.trim());
  return (
    <div className="card">
      <h2>Are my hotkeys working?</h2>
      <p className="muted small">Press a key in game, then look here. Keys only work while Path of Exile is in front.</p>
      <div className="keys-check">
        {rows.map((r) => {
          const s = list.find((x) => x.name === r.name);
          return (
            <div key={r.name}><b>{r.key}</b><span>{r.does}</span>
              {s?.taken ? <span className="bad">Taken by another program</span> : s?.heard != null ? <span className="ok">{heardText(s.heard)}</span> : <span className="muted">Not pressed yet</span>}</div>
          );
        })}
      </div>
    </div>
  );
}
