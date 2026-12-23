import { gearLevel } from "./useLevels";
import { plainName } from "./resellStore";
import type { WishItem } from "./wishlistGuides";

/** "Level 45" on a piece of gear (23 Dec 2026, he asked: "it can quite simply show the level required to wear that piece of
 *  gear"). `now`: your level or the stage's, when known: gold while it's too high. Plain words, always in the same place ("clear and not cluttered"); `dot`: more text follows. Nothing when the level isn't known. */
export function LevelTag({ n, max, now, dot }: { n: number | null; max?: number | null; now?: number | null; dot?: boolean }) {
  if (n != null) return <span className={`gp-lv ${now != null && n > now ? "high" : ""}`} title={`Wearable from level ${n}`}>Level {n}{dot && " · "}</span>;
  return max ? <span className="gp-lv" title={`The search only finds ones you can wear by level ${max}`}>To level {max}{dot && " · "}</span> : null;
}

type Q = { name?: unknown; type?: unknown; filters?: { req_filters?: { filters?: { lvl?: { max?: unknown } } } } };
/** The level of a wishlist row (PoE 2 gear): from what its Buy searches for, else its name. A rare has none of its own: the
 *  most its search allows (`max`). */
export function wishLevel(it: WishItem, poe2: boolean): { n: number | null; max: number | null } {
  if (!poe2 || it.kind === "gem" || it.kind === "currency") return { n: null, max: null };
  const q = it.buy?.[0]?.q as Q | undefined;
  const of = (v: unknown) => (typeof v === "string" ? gearLevel(v) : null);
  // "Boots: your Seven-League Step, or a rare pair": the search is for the rare, so its limit is the useful number.
  const max = Number(q?.filters?.req_filters?.filters?.lvl?.max) || null;
  return max ? { n: null, max } : { n: of(q?.name) ?? of(q?.type) ?? (it.md ? null : gearLevel(plainName(it.name, it.kind))), max: null };
}
