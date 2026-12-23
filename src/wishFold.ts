import { reloadPersisted, usePersist } from "./usePersist";

const KEY = "tradewish.open";
export const foldKey = (list: string, phase: string, group?: string) => (group ? `${list}:${phase}:${group}` : `${list}:${phase}`);

/** Which parts of a wishlist are folded away (23 Dec 2026, he asked: "hide section arrows"). Shared by the Wishlist page and
 *  the list beside the trade page. Until he folds or opens one himself, a part he has everything of is folded. */
export function useFolds() {
  const [open] = usePersist<Record<string, boolean>>(KEY, {});
  const isOpen = (k: string, allGot: boolean) => open[k] ?? !allGot;
  const toggle = (k: string, allGot: boolean) => {
    try { localStorage.setItem(KEY, JSON.stringify({ ...open, [k]: !isOpen(k, allGot) })); } catch { return; }
    reloadPersisted(KEY);
  };
  return { isOpen, toggle };
}
