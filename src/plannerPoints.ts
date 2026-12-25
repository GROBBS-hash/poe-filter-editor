/** How far a stage's points really go (25 Dec 2026, his: "1 to 19 isn't adding just the points for 1 to 19"). Guides often
 *  give one tree for two stages, so the first of them can't have all of it yet. */

/** Passive points at a level: one for each level after the first, and the campaign quests' by about then (Act 1 is done
 *  around 17, Act 2 around 31, Act 3 around 45: poe2db.tw/us/Act and /Quest). */
export const pointsAt = (level: number) => level - 1 + (level >= 65 ? 24 : level >= 45 ? 14 : level >= 31 ? 10 : level >= 17 ? 4 : 0);

/** The points a stage ending at `level` has: what was there before (`kept`), then the route in order until they run out. */
export const within = (kept: number[], route: number[], level: number) => new Set([...kept, ...route.slice(0, Math.max(0, pointsAt(level) - kept.length))]);

type T = { nodes: number[]; set1: number[]; set2: number[] };
export const sameTree = (a: T, b: T) => (["nodes", "set1", "set2"] as const).every((k) => a[k].length === b[k].length && a[k].every((x) => b[k].includes(x)));
