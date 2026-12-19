/** PoE 2 passives the game hides until others are taken (Path of Building's `unlockConstraint`, kept as `locks` in
 *  tree_poe2.json). 19 Dec 2026, he couldn't find Viridi's Boon in game: it only appears once you have both Spring Forest
 *  and Autumn Forest. Most of the ~190 others only exist for an Oracle who takes The Unseen Path. */
import type { TreeData } from "./TreeView";

/** The passives `id` needs before the game shows it, or undefined for a normal passive. */
export const keysOf = (tree: TreeData, id: string | number): number[] | undefined => tree.locks?.[String(id)];

/** Hidden in game right now: some passive it needs isn't in `have`. */
export function isLocked(tree: TreeData, id: string | number, have: Set<string>): boolean {
  const k = keysOf(tree, id);
  return !!k && !k.every((x) => have.has(String(x)));
}

/** Only an ascendancy passive unlocks it (The Unseen Path): everyone else never sees it, so it isn't drawn at all. */
export function ascOnly(tree: TreeData, id: string | number): boolean {
  const k = keysOf(tree, id);
  return !!k && k.every((x) => !!tree.nodes[String(x)]?.[5]);
}

const names = (list: string[]) => (list.length <= 1 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

/** "Hidden in game until you have both Spring Forest and Autumn Forest" (empty for a normal passive); `short` for lists:
 *  "Hidden until you have Spring Forest and Autumn Forest". */
export function lockLine(tree: TreeData, id: string | number, short = false): string {
  const k = keysOf(tree, id);
  if (!k) return "";
  const list = k.map((x) => tree.nodes[String(x)]?.[3]).filter(Boolean) as string[];
  if (!list.length) return "Hidden in game until other passives are taken";
  return short ? `Hidden until you have ${names(list)}` : `Hidden in game until you have ${list.length > 1 ? "both " : ""}${names(list)}`;
}

/** The writer's order with each locked passive moved to just after the last passive it needs, so "take this 19th" is
 *  never something the game doesn't show yet. Passives it needs that aren't in the list are taken as already there. */
export function lockOrder<T>(tree: TreeData, list: T[], idOf: (x: T) => number | string): T[] {
  const out = [...list];
  for (const x of list) {
    const k = keysOf(tree, idOf(x));
    if (!k) continue;
    const at = out.indexOf(x);
    const last = Math.max(...k.map((key) => out.findIndex((y) => String(idOf(y)) === String(key))));
    if (last > at) { out.splice(at, 1); out.splice(last, 0, x); }
  }
  return out;
}
