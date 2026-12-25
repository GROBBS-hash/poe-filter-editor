import { reloadPersisted, usePersist } from "./usePersist";

const KEY = "tradewish.open";
export const foldKey = (list: string, phase: string, group?: string) => (group ? `${list}:${phase}:${group}` : `${list}:${phase}`);

/** The one stage open on each wishlist (25 Dec 2026, his pick A of mockups/my-build-looks-2: "I can click 2 to like open that
 *  stage"): "" when you closed it yourself, nothing until you pick, and then it's the first with something left to get. */
export function useStage(list: string) {
  const [open, setOpen] = usePersist<Record<string, string>>("tradewish.stage", {});
  return { picked: open[list] as string | undefined, pick: (id: string) => setOpen({ ...open, [list]: id }) };
}

/** Which parts of a wishlist are folded away (23 Dec 2026, he asked: "hide section arrows"). The
 *  list beside the trade page. Until he folds or opens one himself, a part he has everything of is folded. */
export function useFolds() {
  const [open] = usePersist<Record<string, boolean>>(KEY, {});
  const isOpen = (k: string, allGot: boolean) => open[k] ?? !allGot;
  const toggle = (k: string, allGot: boolean) => {
    try { localStorage.setItem(KEY, JSON.stringify({ ...open, [k]: !isOpen(k, allGot) })); } catch { return; }
    reloadPersisted(KEY);
  };
  return { isOpen, toggle };
}
