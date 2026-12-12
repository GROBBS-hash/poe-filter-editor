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

/** Which small weapon set passives go with each weapon set notable (12 Dec 2026: "it's confusing to understand
 *  visually", after he thought the small node before Lasting Anguish wasn't set I). From each notable of the set, walk
 *  through that set's small passives joined to it; the smalls found belong to that notable (the first one, in the
 *  writer's order). Smalls joined to no notable of their set are `loose`. `kind`: 1 notable, 2 keystone. */
export function setPlan(edges: number[][], kind: (id: number) => number | undefined, set: number[], order: number[]) {
  const inSet = new Set(set);
  const adj = new Map<number, number[]>();
  for (const e of edges) {
    const a = e[0], b = e[1];
    if (!inSet.has(a) || !inSet.has(b)) continue;
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  }
  const big = (id: number) => kind(id) === 1 || kind(id) === 2;
  const notables = [...order.filter((id) => inSet.has(id) && big(id)), ...set.filter((id) => big(id) && !order.includes(id))];
  const taken = new Set<number>();
  const byNotable: Record<number, number[]> = {};
  for (const n of notables) {
    const out: number[] = [];
    const seen = new Set([n]);
    const queue = [n];
    while (queue.length) {
      const at = queue.shift()!;
      for (const nb of adj.get(at) ?? []) {
        if (seen.has(nb) || big(nb) || taken.has(nb)) continue;
        seen.add(nb); taken.add(nb); out.push(nb); queue.push(nb);
      }
    }
    byNotable[n] = out;
  }
  const loose = set.filter((id) => !big(id) && !taken.has(id));
  return { byNotable, loose };
}
