// Which wishlist boxes tick themselves (25 Dec 2026, he asked: "It says have it, but they're not ticked off. Why?").
import type { Bought } from "./resellStore";

/** A row's boxes that are ticked because you have the item from somewhere else: `copies` of it, by Resell or another list.
 *  A box you ticked by hand is one of those copies; a box with its own purchase is one more. Two rings need two copies.
 *  `not`: boxes you unticked yourself, they stay empty. */
export function autoBoxes(ks: string[], ticks: Record<string, boolean>, not: Record<string, true> | undefined, bought: (key: string) => boolean, copies: number): boolean[] {
  let left = copies - ks.filter((k) => ticks[k] && !bought(k)).length;
  return ks.map((k) => !ticks[k] && !not?.[k] && left-- > 0);
}
/** Did you buy that box's item on this list itself (not one you had already)? */
export const ownBuy = (bs: Bought[], list: string, key: string) => bs.some((b) => !b.sold && b.list === list && b.tick === key);

/** How many of a unique you have: unsold on Resell, or ticked on another list and not sold since (the lists can mean the
 *  same one, so the most any of them has). */
export const copiesOf = (unsold: number, ticked: number, sold: number) => Math.max(unsold, ticked - sold, 0);
