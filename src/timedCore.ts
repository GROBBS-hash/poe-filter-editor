/** Everything the pages ask Lodestone for, timed (27 Dec 2026, the problem spotter: src-tauri/src/health.rs). Every
 *  `import ... from "@tauri-apps/api/core"` in src comes here instead (`timedCalls` in vite.config.ts), so nothing has to
 *  remember to time itself. Once a minute each window sends how many, how long and how many failed; never what was asked. */
import { invoke as ask, type InvokeArgs, type InvokeOptions } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { expected, humanWait, where } from "./healthRules";
export * from "@tauri-apps/api/core";

type Sum = { n: number; ms: number; max: number; bad: number };
const sums = new Map<string, Sum>();

export async function invoke<T>(cmd: string, args?: InvokeArgs, options?: InvokeOptions): Promise<T> {
  if (cmd.startsWith("plugin:") || cmd.startsWith("health_") || cmd === "overlay_note") return ask<T>(cmd, args, options);
  const t = performance.now();
  const done = (bad: boolean) => {
    const ms = Math.round(performance.now() - t), s = sums.get(cmd) ?? { n: 0, ms: 0, max: 0, bad: 0 };
    sums.set(cmd, { n: s.n + 1, ms: s.ms + ms, max: Math.max(s.max, ms), bad: s.bad + (bad ? 1 : 0) });
    if (ms > humanWait(cmd)) note(`slow:${cmd}`, "Something took very long", `${cmd}: ${Math.round(ms / 1000)} seconds`);
  };
  try { const r = await ask<T>(cmd, args, options); done(false); return r; }
  catch (e) {
    done(true);
    const said = String((e as Error)?.message ?? e);
    // The shop says so itself (poe2_listed.rs).
    if (cmd !== "poe2_listed_read" && !expected(said)) note(`failed:${cmd}`, "Something didn't work", `${cmd}: ${said.slice(0, 220)}`);
    throw e;
  }
}
/** Tells the problem spotter. `times`: only once it has been so that often in a row. `shot`: with a picture of the game. */
export const note = (id: string, title: string, what: string, more: { times?: number; shot?: boolean } = {}) => { ask("health_note", { id, title, what, ...more }).catch(() => {}); };

/** A page's own mistake: which window, what, and where in the code. */
export function pageError(e: unknown, at = "") {
  const said = String((e as Error)?.message ?? e).split("\n")[0].slice(0, 100);
  let label = "?";
  try { label = getCurrentWindow().label; } catch { /* preview */ }
  note(`page:${said.slice(0, 60)}`, "A page went wrong", `${label}: ${said} (${where((e as Error)?.stack) || at})`);
}

if (typeof window !== "undefined") {
  window.setInterval(() => {
    if (!sums.size) return;
    const calls = [...sums].map(([what, s]) => ({ what, ...s }));
    sums.clear();
    ask("health_times", { calls }).catch(() => {});
  }, 60_000);
  // A page's own mistakes. Refused questions are counted above.
  window.addEventListener("error", (e) => { if (e.message && !/ResizeObserver/.test(e.message)) pageError(e.error ?? e.message, `${(e.filename ?? "").split(/[/?]/).slice(-2)[0]}:${e.lineno}`); });
  window.addEventListener("unhandledrejection", (e) => { if (e.reason instanceof Error) pageError(e.reason); });
}
