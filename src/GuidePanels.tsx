import Panels, { spot, type Layouts, type Panel } from "./Panels";

export type { Panel };

// Rows are 30px plus a 10px gap. "lg" is his 2560x1440 screen: the tree and what you need while levelling fill the
// first screen, the rest is below. "md" is an upright 1440-wide screen (or a smaller window): taller, two columns.
/** Smallest a panel may be (the tree and its list need room to show anything). */
const MIN: Record<string, [number, number]> = { tree: [3, 8], notables: [2, 6], asc: [2, 5], gains: [4, 8] };
const L = spot(MIN);
const DEFAULTS: Layouts = {
  lg: [L("gains", 0, 20, 9, 16), L("tree", 0, 0, 7, 20), L("notables", 7, 0, 2, 20), L("gems", 9, 0, 3, 10), L("gear", 9, 10, 3, 10),
    L("search", 0, 20, 4, 6), L("look", 4, 20, 5, 6), L("where", 9, 20, 3, 8), L("how", 0, 26, 6, 8),
    L("asc", 6, 26, 3, 8), L("rewards", 0, 34, 12, 8), L("notes", 0, 42, 12, 6)],
  md: [L("gains", 0, 22, 12, 16), L("tree", 0, 0, 8, 22), L("notables", 8, 0, 4, 22), L("gems", 0, 22, 6, 10), L("gear", 6, 22, 6, 10),
    L("search", 0, 32, 6, 6), L("look", 6, 32, 6, 6), L("where", 0, 38, 6, 8), L("how", 6, 38, 6, 8),
    L("asc", 0, 46, 4, 8), L("rewards", 4, 46, 8, 8), L("notes", 0, 54, 12, 6)],
  sm: [L("gains", 0, 22, 1, 14), L("tree", 0, 0, 1, 14), L("notables", 0, 14, 1, 8), L("gems", 0, 22, 1, 8), L("gear", 0, 30, 1, 8),
    L("search", 0, 38, 1, 5), L("look", 0, 43, 1, 6), L("where", 0, 49, 1, 6), L("how", 0, 55, 1, 6),
    L("asc", 0, 61, 1, 7), L("rewards", 0, 68, 1, 8), L("notes", 0, 76, 1, 5)],
};

/** My build's guide as panels (12 Dec 2026). In game (F6) it keeps its own layout, and starts with only what you
 *  glance at mid-map: the tree, notables, gems and gear (the rest one click away in the bar). */
export default function GuidePanels({ panels, inGame }: { panels: Panel[]; inGame?: boolean }) {
  return inGame
    ? <Panels storeKey="guide-panels-game-v1" defaults={DEFAULTS} min={MIN} panels={panels} hint={false}
        defaultHidden={["look", "where", "how", "asc", "rewards", "notes", "search"]} />
    : <Panels storeKey="guide-panels-v1" defaults={DEFAULTS} min={MIN} panels={panels} />;
}
