import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

/** Safety net limit (12 Dec): each game its own amount and currency. Chaos is cheap in PoE 1 and dear in PoE 2,
 *  and a divine amount follows the market by itself. */
export type GuardSettings = { hide_guard_chaos?: number; hide_guard_unit?: string; hide_guard_poe2?: number; hide_guard_poe2_unit?: string };

const UNITS: Record<"Poe1" | "Poe2", [string, string][]> = {
  Poe1: [["chaos", "chaos"], ["divine", "divine"]],
  Poe2: [["exalted", "exalted"], ["divine", "divine"]],
};

export function guardOf(s: GuardSettings, game: "Poe1" | "Poe2"): [number, string] {
  return game === "Poe1" ? [s.hide_guard_chaos ?? 20, s.hide_guard_unit ?? "chaos"] : [s.hide_guard_poe2 ?? 0.1, s.hide_guard_poe2_unit ?? "divine"];
}

/** One game's "show again at" row. */
export function GuardRow({ s, set, game, label }: { s: GuardSettings; set: (p: GuardSettings) => void; game: "Poe1" | "Poe2"; label?: string }) {
  const [amount, unit] = guardOf(s, game);
  const put = (a: number, u: string) => set(game === "Poe1" ? { hide_guard_chaos: a, hide_guard_unit: u } : { hide_guard_poe2: a, hide_guard_poe2_unit: u });
  return (
    <div className="row">
      <span>{label ?? "Show again at"}</span>
      <input type="number" className="num" min={0} step={unit === "divine" ? 0.05 : 1} value={amount}
        onChange={(e) => put(Math.max(0, +e.target.value || 0), unit)} />
      <select value={unit} onChange={(e) => put(e.target.value === "divine" ? (unit === "divine" ? amount : 0.1) : (unit === "divine" ? (game === "Poe1" ? 20 : 10) : amount), e.target.value)}>
        {UNITS[game].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      <span className="muted small">{amount === 0 ? "(0 = prices off; NeverSink's updates still count)" : unit === "divine" ? "follows the divine price by itself" : ""}</span>
    </div>
  );
}

/** For the home page: loads and saves the setting itself. */
export function GuardTileBody({ game }: { game: "Poe1" | "Poe2" }) {
  const [s, setS] = useState<GuardSettings | null>(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { invoke<GuardSettings>("get_settings").then(setS).catch(() => setS(null)); }, []);
  useEffect(() => {
    if (!s || !dirty) return;
    const t = window.setTimeout(() => {
      // Fresh copy of every other setting, so this never undoes a change made on the Settings page.
      invoke<Record<string, unknown>>("get_settings").then((all) => invoke("save_settings", { settings: { ...all, ...pick(s) } }))
        .then(() => setDirty(false)).catch(() => {});
    }, 700);
    return () => window.clearTimeout(t);
  }, [s, dirty]);
  if (!s) return <span className="muted">Loading…</span>;
  return <>
    <GuardRow s={s} game={game} set={(p) => { setS({ ...s, ...p }); setDirty(true); }} />
    <div className="muted small">Things you hid by name show again once they're worth this much, or when NeverSink moves them up.</div>
  </>;
}

function pick(s: GuardSettings): GuardSettings {
  const { hide_guard_chaos, hide_guard_unit, hide_guard_poe2, hide_guard_poe2_unit } = s;
  return { hide_guard_chaos, hide_guard_unit, hide_guard_poe2, hide_guard_poe2_unit };
}
