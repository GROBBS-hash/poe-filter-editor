/** "Buy for your level" rows on a wishlist (19 Dec 2026, he asked by voice: the separate searches every two levels
 *  are clutter; track the level from the game's log and offer one line per item with the same search settings).
 *  The app reads the game's Client.txt for level-ups (`log_characters`: name, class, level, newest first); a guide
 *  says which classes its character is (Ky's list: Ranger, then Pathfinder after the first trial), so the row
 *  follows that character, else your newest level-up, else a default level it says it's using.
 *  No imports, so `node --test tools/forLevel.test.ts` can load it. */

/** One character from the log: [name, class, level]. */
export type LogChar = [string, string, number];

/** The level searched for while the log has no level-up yet (the first of the old rows, 16-30). */
export const DEFAULT_LEVEL = 16;

export type LevelInfo = {
  level: number;
  name?: string;
  cls?: string;
  /** "mine": a level-up of the guide's class; "newest": nobody of that class, so your newest level-up; "none": no level-ups read. */
  how: "mine" | "newest" | "none";
};

/** The level a guide's rows search for: its character's newest level-up, else anyone's, else [`DEFAULT_LEVEL`]. */
export function levelFor(chars: LogChar[] | null | undefined, classes?: string[]): LevelInfo {
  const mine = classes?.length ? chars?.find(([, c]) => classes.includes(c)) : undefined;
  const pick = mine ?? chars?.[0];
  if (!pick) return { level: DEFAULT_LEVEL, how: "none" };
  return { level: pick[2], name: pick[0], cls: pick[1], how: mine ? "mine" : "newest" };
}

/** The level of the character a build guide is for, or null when you haven't made one (25 Dec 2026: his new Knight guide said
 *  "you're here" at level 48 and ticked stages, from his Huntress). A guide for one ascendancy takes that one or its class
 *  before the first trial; a guide for a class takes any of its ascendancies (`kin`); one for no class, your newest. */
export function guideLevel(chars: LogChar[] | null | undefined, cls: string, asc: string, kin: string[] = []): number | null {
  if (!cls && !asc) return chars?.[0]?.[2] ?? null;
  const mine = asc ? [cls, asc] : [cls, ...kin];
  return chars?.find(([, c]) => mine.includes(c))?.[2] ?? null;
}

/** Two levels share a tick (38 and 39 both tick "@38"): it clears itself at 40, time to look again. */
export const levelBand = (level: number) => level - (level % 2);

/** A row that follows your level: its fields for a level ([`withLevel`] puts them in). */
export type ForLevel<T> = { id: string; forLevel?: (level: number) => Partial<T> };

/** The row for this level. Its id carries the two-level band ("lvl-bow@38"), so a tick from two levels ago is off. */
export function withLevel<T extends ForLevel<T>>(it: T, level: number): T {
  if (!it.forLevel) return it;
  return { ...it, ...it.forLevel(level), id: `${it.id}@${levelBand(level)}` };
}

/** Ticking one of these rows takes the same row's ticks from other levels away (they'd pile up otherwise). */
export function tickLevelRow(ticks: Record<string, boolean>, key: string): Record<string, boolean> {
  const at = key.indexOf("@");
  const next = { ...ticks, [key]: !ticks[key] };
  if (at < 0 || !next[key]) return next;
  const row = key.slice(0, at + 1);
  return Object.fromEntries(Object.entries(next).filter(([k]) => k === key || !k.startsWith(row)));
}

/** Ky's list had a row for every two levels, 16 to 30 (18 Dec, "lvl-up-16" … "lvl-up-30"): their ticks go. */
export const OLD_LEVEL_TICK = /^lvl-up-\d+(#\d+)?$/;
export function dropOldLevelTicks(ticks: Record<string, boolean>): Record<string, boolean> | null {
  if (!Object.keys(ticks).some((k) => OLD_LEVEL_TICK.test(k))) return null;
  return Object.fromEntries(Object.entries(ticks).filter(([k]) => !OLD_LEVEL_TICK.test(k)));
}

/** The words beside the level under the phase title: whose level it is and where it came from. */
export function levelLine(info: LevelInfo, classes?: string[]): string {
  const who = classes?.length ? classes.join(" or ") : "character";
  if (info.how === "mine") return `${info.name} (${info.cls}), from the game's log`;
  if (info.how === "newest") return `your newest level-up (${info.name}, ${info.cls}): no ${who} in the game's log yet`;
  return "for now: no level-ups in the game's log yet. It follows your level from your next level-up";
}
