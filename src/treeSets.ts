/** Which weapon set a line on the tree belongs to (12 Dec, he saw "Lasting Anguish" with a red set I line and a green
 *  set II line: "you can only have one"). Both ends must be taken. A line between a set I and a set II passive is
 *  never walked (only one set is in use at a time), so it's "split" and drawn as not taken. A set passive next to a
 *  main-tree passive takes that set's colour. */
export function lineSet(a: string, b: string, have: Set<string>, sets: Record<string, 1 | 2> | undefined): 0 | 1 | 2 | "split" | null {
  if (!have.has(a) || !have.has(b)) return null;
  const sa = sets?.[a], sb = sets?.[b];
  if (sa && sb && sa !== sb) return "split";
  return sa ?? sb ?? 0;
}
