// Live prices on every PoE 2 filter (24 Dec, he asked by voice: "we should have live prices for everything").
// A filter that has never been looked at gets them switched on once, the way his other PoE 2 filters have them: the
// currency ladder on, the other groups as NeverSink has them. Switched off by hand after that, it stays off.
// Uniques too, later that day ("I'd rather it show something that might not be valuable, but not miss something that
// could be"): only the two loud steps. The third (20 ex+) is a small grey look, quieter than NeverSink's own uniques.
import { invoke } from "@tauri-apps/api/core";
import type { ProfileInfo } from "./types";

// "uniques3": switched off for an evening (they named bases the game's filter doesn't know, so no filter loaded), then on
// again once per filter, but only by an app that leaves those bases out.
const DONE = "livePrices.done.uniques3";
type Settings = { enabled: boolean; groups: { group: string; enabled: boolean; tiers: { min: number; style: Record<string, unknown> }[] }[] };

// The second step's own look (yellow, smaller) was quieter than what NeverSink gives his top bases, and a base with one
// dear and one cheap unique (Heavy Belt: Headhunter) never goes above it. So it takes his tier 2 look; the sound stays.
const LOUD = { font_size: 45, text: [255, 255, 255, 255], border: [255, 255, 255, 255], background: [188, 96, 37, 255], beam: { colour: "Red", temp: false }, minimap: { size: 0, colour: "Yellow", shape: "Star" } };
const FIRST = JSON.stringify([255, 210, 60, 255]);

let busy = false;

/** Returns the names of the filters it switched on. */
export async function livePricesOn(profiles: ProfileInfo[]): Promise<string[]> {
  if (busy) return [];
  busy = true;
  const on: string[] = [];
  try {
    if (!(await invoke<boolean>("unique_steps_safe").catch(() => false))) return [];
    let done: string[] = [];
    try { done = JSON.parse(localStorage.getItem(DONE) ?? "[]"); } catch { /* start again */ }
    for (const p of profiles) {
      if (p.game !== "Poe2" || done.includes(p.id)) continue;
      try {
        const { settings } = await invoke<{ settings: Settings }>("get_price_settings", { id: p.id });
        const uniques = settings.groups.find((g) => g.group === "Uniques");
        if (!settings.enabled || (uniques && (!uniques.enabled || uniques.tiers.some((t) => JSON.stringify(t.style.background) === FIRST)))) {
          const groups = settings.groups.map((g) => g.group === "Uniques" ? { ...g, enabled: true, tiers: g.tiers.filter((t) => t.min >= 100).map((t) => t.min < 500 ? { ...t, style: { ...t.style, ...LOUD } } : t) }
            : settings.enabled ? g : { ...g, enabled: g.group === "Currency" });
          await invoke("set_price_settings", { id: p.id, settings: { ...settings, enabled: true, groups } });
          on.push(p.name);
        }
        done = [...done, p.id];
        localStorage.setItem(DONE, JSON.stringify(done));
      } catch { /* tried again next time */ }
    }
  } finally { busy = false; }
  return on;
}
