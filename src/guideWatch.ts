import { invoke } from "@tauri-apps/api/core";
import { friendly } from "./errors";
import { loadGuides, saveGuides } from "./GuideView";
import { type Guide, type GuideStage, type Line, findDocument, lineText, parseMobalytics } from "./mobaGuide";

/** Keeps the guide he follows up to date (12 Dec 2026: he watches the writer edit it live on stream). Every few minutes
 *  the Mobalytics window fetches the guide's page in the background (webtool_fetch_guide: his Web tools page isn't
 *  moved), and when anything in it changed, the saved guide is replaced (his stage pick and reward ticks stay) and
 *  My build says what changed. */
export const WATCH_EVERY = 3 * 60_000;
/** A change: when, the guide's title, the short list, and for each stage what exactly changed ("Added Viper Strike"). */
export type GuideChange = { at: number; title: string; what: string[]; stages?: Record<string, string[]>; seen?: string[] };
export type WatchState = { checked: number; error: string; change: GuideChange | null };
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

const list = (xs: string[]) => xs.length <= 3 ? xs.join(", ") : `${xs.slice(0, 3).join(", ")} and ${xs.length - 3} more`;
const texts = (ls: Line[] | undefined) => (ls ?? []).map(lineText).filter(Boolean);

/** Exactly what changed in one stage, in plain words, for the "What changed" box (12 Dec: "it says the guide was
 *  updated a few minutes ago, can we make it clear what's changed?"). */
export function stageDiff(o: GuideStage, s: GuideStage): string[] {
  const out: string[] = [];
  // Gems: skills added or removed, supports changed on a skill that stayed.
  const og = new Map(o.gems.map((g) => [g.skill, g])), ng = new Map(s.gems.map((g) => [g.skill, g]));
  const gAdd = [...ng.keys()].filter((k) => !og.has(k)), gGone = [...og.keys()].filter((k) => !ng.has(k));
  if (gAdd.length) out.push(`Gems added: ${list(gAdd)}`);
  if (gGone.length) out.push(`Gems taken out: ${list(gGone)}`);
  for (const [k, g] of ng) {
    const was = og.get(k);
    if (!was) continue;
    const plus = g.supports.filter((x) => !was.supports.includes(x)), minus = was.supports.filter((x) => !g.supports.includes(x));
    if (plus.length || minus.length) out.push(`${k}: ${[plus.length ? `now with ${list(plus)}` : "", minus.length ? `no more ${list(minus)}` : ""].filter(Boolean).join(", ")}`);
  }
  // Gear: by slot.
  const slots = [...new Set([...o.gear.map((x) => x.slot), ...s.gear.map((x) => x.slot)])];
  for (const slot of slots) {
    const a = o.gear.find((x) => x.slot === slot), b = s.gear.find((x) => x.slot === slot);
    if (!a && b) out.push(`${slot}: ${b.name} added`);
    else if (a && !b) out.push(`${slot}: ${a.name} taken out`);
    else if (a && b && a.name !== b.name) out.push(`${slot}: ${a.name} → ${b.name}`);
    else if (a && b && !same(a.mods, b.mods)) out.push(`${slot}: what to look for on ${b.name} changed`);
  }
  // Tree: points and notables.
  const ids = (t: GuideStage["tree"]) => new Set(t ? [...t.nodes, ...t.set1, ...t.set2, ...t.asc] : []);
  const ot = ids(o.tree), nt = ids(s.tree);
  const tAdd = [...nt].filter((x) => !ot.has(x)).length, tGone = [...ot].filter((x) => !nt.has(x)).length;
  if (!o.tree && s.tree) out.push(`Passive tree added (${nt.size} points)`);
  else if (o.tree && !s.tree) out.push("Passive tree taken out");
  else if (tAdd || tGone) {
    const names = (t: GuideStage["tree"]) => (t?.order ?? []).concat(t?.ascOrder ?? []).map((p) => p.name);
    const nAdd = names(s.tree).filter((x) => !names(o.tree).includes(x)), nGone = names(o.tree).filter((x) => !names(s.tree).includes(x));
    out.push(`Passive tree: ${[tAdd ? `${tAdd} points added` : "", tGone ? `${tGone} taken back` : ""].filter(Boolean).join(", ")}`
      + (nAdd.length ? ` · new notables: ${list(nAdd)}` : "") + (nGone.length ? ` · dropped: ${list(nGone)}` : ""));
  } else if (o.tree && s.tree && !same(o.tree.order, s.tree.order)) out.push("Passive tree: the order to take notables changed");
  // Written parts: lines added.
  for (const [k, name] of [["notes", "How to play"], ["gearNotes", "What to look for"], ["gemNotes", "Where to get gems"]] as const) {
    const a = texts(o[k]), b = texts(s[k]);
    if (same(a, b)) continue;
    const added = b.filter((x) => !a.includes(x));
    out.push(added.length ? `${name}: “${added[0].length > 90 ? added[0].slice(0, 90) + "…" : added[0]}”${added.length > 1 ? ` and ${added.length - 1} more line${added.length > 2 ? "s" : ""}` : ""}` : `${name}: reworded or shortened`);
  }
  if (!same(o.searches, s.searches)) out.push("Searches changed");
  return out;
}

/** Every stage's changes, by stage title. */
export function guideStageChanges(old: Guide, now: Guide): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const s of now.stages) {
    const o = old.stages.find((x) => x.title === s.title);
    const d = o ? stageDiff(o, s) : ["New stage"];
    if (d.length) out[s.title] = d;
  }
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
    if (!g || g.source === "own") return []; // your own build: nothing to check on Mobalytics
    const r = await invoke<{ url: string; state: unknown }>("webtool_fetch_guide", { url: g.url });
    const found = findDocument(r.state);
    if (!found) throw new Error("the page had no guide in it");
    const now = parseMobalytics(found, g.url);
    const what = guideChanges(g, now);
    if (what.length) {
      const fresh = await loadGuides(); // saved in the meantime (a stage picked): keep that
      await saveGuides({ ...fresh, list: fresh.list.map((x) => (x.url === g.url ? now : x)) });
      put({ checked: Date.now(), error: "", change: { at: Date.now(), title: now.title, what, stages: guideStageChanges(g, now) } });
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
