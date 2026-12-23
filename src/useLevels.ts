import GEMS from "./data/gemLevels.json" with { type: "json" };
import GEAR from "./data/gearLevels.json" with { type: "json" };

/** The level a PoE 2 active skill can first be used at (tools/build_gem_levels.py), or null: a support (no level needed),
 *  a skill that comes with an item ("Radiance", "Candlemaker's Incinerate"), or one the data doesn't have. */
export const gemLevel = (name: string): number | null => (GEMS as Record<string, number>)[name] ?? null;
/** The level a PoE 2 unique or base item can first be worn at. */
export const gearLevel = (name: string): number | null => (GEAR as Record<string, number>)[name] ?? null;

/** Where each act starts (its first area's level), then maps. */
const ACT = [1, 1, 16, 33, 46, 54, 61];
type Stage = { title: string; from: number | null };
const start = (s: Stage): number | null => {
  if (s.from != null) return s.from;
  const act = s.title.match(/\bacts?\s*(\d)/i);
  if (act) return ACT[+act[1]] ?? null;
  if (/\bT\s?1[456]|red map|end ?game|pinnacle|simu/i.test(s.title)) return 80;
  return /map|mid ?game/i.test(s.title) ? 65 : null;
};
/** The levels a guide's stage covers: its own numbers, else the act or "maps" in its name; the end is where the next one
 *  starts. Null when nothing says. */
export function stageLevels(stages: Stage[], i: number): { from: number; to: number } | null {
  const from = stages[i] && start(stages[i]);
  if (from == null) return null;
  const next = stages.slice(i + 1).map(start).find((n): n is number => n != null && n > from);
  return { from, to: (next ?? 101) - 1 };
}
