import { invoke } from "@tauri-apps/api/core";
import { friendly } from "./errors";
import { loadGuides, saveGuides } from "./GuideView";
import { type Guide, type GuideStage, findDocument, parseMobalytics } from "./mobaGuide";

/** Keeps the guide he follows up to date (12 Dec 2026: he watches the writer edit it live on stream). Every few minutes
 *  the Mobalytics window fetches the guide's page in the background (webtool_fetch_guide: his Web tools page isn't
 *  moved), and when anything in it changed, the saved guide is replaced (his stage pick and reward ticks stay) and
 *  My build says what changed. */
export const WATCH_EVERY = 3 * 60_000;
export type WatchState = { checked: number; error: string; change: { at: number; title: string; what: string[] } | null };
const KEY = "guide-watch";
export const watchState = (): WatchState => {
  try { return { checked: 0, error: "", change: null, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return { checked: 0, error: "", change: null }; }
};
const put = (w: Partial<WatchState>) => {
  const v = { ...watchState(), ...w };
  localStorage.setItem(KEY, JSON.stringify(v));
  window.dispatchEvent(new CustomEvent("guide-watch", { detail: v }));
};

const PARTS: [keyof GuideStage, string][] = [["tree", "passive tree"], ["gems", "gems"], ["gear", "gear"], ["gearNotes", "what to look for"],
  ["gemNotes", "where to get gems"], ["notes", "how to play"], ["searches", "searches"]];
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What changed between two readings of a guide, in plain words ("Level 52-65: gems, passive tree"). */
export function guideChanges(old: Guide, now: Guide): string[] {
  const out: string[] = [];
  for (const s of now.stages) {
    const o = old.stages.find((x) => x.title === s.title);
    if (!o) { out.push(`New stage: ${s.title}`); continue; }
    const parts = PARTS.filter(([k]) => !same(o[k], s[k])).map(([, n]) => n);
    if (parts.length) out.push(`${s.title}: ${parts.join(", ")}`);
  }
  for (const o of old.stages) if (!now.stages.some((s) => s.title === o.title)) out.push(`Stage removed: ${o.title}`);
  if (!same(old.notes, now.notes)) out.push("Guide notes");
  if (!same(old.rewards, now.rewards)) out.push("Quest rewards");
  if (old.title !== now.title) out.push(`Title: ${now.title}`);
  if (!same(old.pob, now.pob)) out.push("Path of Building code");
  return out;
}

let busy = false;
/** Checks the guide showing in My build once. Gives back what changed (empty when nothing). */
export async function checkGuide(): Promise<string[]> {
  if (busy) return [];
  busy = true;
  try {
    const s = await loadGuides();
    const g = s.list.find((x) => x.url === s.active) ?? s.list[0];
    if (!g) return [];
    const r = await invoke<{ url: string; state: unknown }>("webtool_fetch_guide", { url: g.url });
    const found = findDocument(r.state);
    if (!found) throw new Error("the page had no guide in it");
    const now = parseMobalytics(found, g.url);
    const what = guideChanges(g, now);
    if (what.length) {
      const fresh = await loadGuides(); // saved in the meantime (a stage picked): keep that
      await saveGuides({ ...fresh, list: fresh.list.map((x) => (x.url === g.url ? now : x)) });
      put({ checked: Date.now(), error: "", change: { at: Date.now(), title: now.title, what } });
    } else put({ checked: Date.now(), error: "" });
    return what;
  } catch (e) {
    put({ checked: Date.now(), error: friendly(e) });
    throw e;
  } finally { busy = false; }
}

/** Starts the checks (main window, once): the first a minute after start, then every WATCH_EVERY. */
export function startGuideWatch() {
  const tick = () => { checkGuide().catch(() => {}); };
  const first = window.setTimeout(tick, 60_000);
  const every = window.setInterval(tick, WATCH_EVERY);
  return () => { clearTimeout(first); clearInterval(every); };
}
