/** Planning your own PoE 2 tree (15 Dec 2026, "how do we make it really easy to plan our skill tree and it goes to My
 *  build"): click a passive and the shortest way there is taken, click a taken one and it (and whatever hung off it) goes.
 *  Also the route to a planned tree (which points to take next, in order) and reading a tree out of a PoB code. */
import type { TreeData } from "./TreeView";
import { cleanSets, type GuideTree } from "./mobaGuide";
import { isLocked, keysOf, lockOrder } from "./treeLocks";

/** Which start each class shares (the tree's six class starts are named after the old classes). */
const START: Record<string, string> = {
  Shadow: "SIX", Monk: "SIX", Witch: "WITCH", Sorceress: "WITCH", Ranger: "RANGER", Huntress: "RANGER",
  Duelist: "DUELIST", Mercenary: "DUELIST", Marauder: "MARAUDER", Warrior: "MARAUDER", Templar: "TEMPLAR", Druid: "TEMPLAR",
};
export const emptyTree = (): GuideTree => ({ nodes: [], set1: [], set2: [], asc: [], order: [], ascOrder: [], attrs: [] });
export const treeAll = (t: GuideTree | null | undefined) => (t ? [...t.nodes, ...t.set1, ...t.set2] : []);
/** Points spent on the main tree (both weapon sets count: each has its own points). */
export const pointCount = (t: GuideTree | null | undefined) => treeAll(t).length;

export function startOf(tree: TreeData, cls: string): string | null {
  const name = START[cls];
  return Object.entries(tree.nodes).find(([, n]) => n[2] === 5 && n[3] === name)?.[0] ?? null;
}

type Graph = Map<string, string[]>;
const graphs = new WeakMap<TreeData, Graph>();
/** Main tree links only: no ascendancy passives, and no walking through another class's start. */
function graph(tree: TreeData): Graph {
  let g = graphs.get(tree);
  if (g) return g;
  g = new Map();
  for (const e of tree.edges) {
    const a = String(e[0]), b = String(e[1]);
    const na = tree.nodes[a], nb = tree.nodes[b];
    if (!na || !nb || na[5] || nb[5]) continue;
    g.set(a, [...(g.get(a) ?? []), b]);
    g.set(b, [...(g.get(b) ?? []), a]);
  }
  graphs.set(tree, g);
  return g;
}

/** The shortest way from what you have (`from`) to `to`: the new passives, `to` last. Empty when there's no way.
 *  Never through a passive the game still hides (treeLocks.ts): `owned` is what counts as taken for that (default `from`;
 *  add your ascendancy points, since The Unseen Path unlocks passives on the main tree). */
export function pathTo(tree: TreeData, from: Set<string>, to: string, owned: Set<string> = from): string[] {
  if (from.has(to)) return [];
  const g = graph(tree);
  const back = new Map<string, string>();
  const queue = [...from];
  const seen = new Set(from);
  while (queue.length) {
    const at = queue.shift()!;
    for (const nb of g.get(at) ?? []) {
      if (seen.has(nb) || tree.nodes[nb]?.[2] === 5 || isLocked(tree, nb, owned)) continue;
      seen.add(nb); back.set(nb, at);
      if (nb === to) {
        const out = [nb];
        let p = at;
        while (!from.has(p)) { out.unshift(p); p = back.get(p)!; }
        return out;
      }
      queue.push(nb);
    }
  }
  return [];
}

/** What a passive's click would add, given which list you're adding to (0 shared, 1 / 2 a weapon set). Set points
 *  grow from the shared tree and their own set, never from the other set. */
export function addPreview(tree: TreeData, cls: string, t: GuideTree, to: string, set: 0 | 1 | 2): string[] {
  const start = startOf(tree, cls);
  const from = new Set([...t.nodes, ...(set === 1 ? t.set1 : set === 2 ? t.set2 : [])].map(String));
  if (start) from.add(start);
  if (from.has(to) || treeAll(t).map(String).includes(to)) return [];
  const owned = new Set([...from, ...(t.asc ?? []).map(String)]);
  const keys = keysOf(tree, to);
  if (keys && isLocked(tree, to, owned)) {
    // Hidden in game until other passives are taken (Viridi's Boon: Spring Forest and Autumn Forest): the way to each of
    // those first, then it. No way when one is an ascendancy passive you don't have.
    const have = new Set(from), own = new Set(owned), out: string[] = [];
    for (const k of keys.map(String)) {
      if (own.has(k)) continue;
      const p = pathTo(tree, have, k, own);
      if (!p.length) return [];
      p.forEach((x) => { have.add(x); own.add(x); out.push(x); });
    }
    const last = pathTo(tree, have, to, own);
    return last.length ? [...out, ...last] : [];
  }
  return pathTo(tree, from, to, owned);
}

const isBig = (tree: TreeData, id: string | number) => { const k = tree.nodes[String(id)]?.[2]; return k === 1 || k === 2; };
const pick = (tree: TreeData, id: string | number) => ({ id: Number(id), name: tree.nodes[String(id)]?.[3] ?? "", icon: null });

/** Takes the shortest way to `to`. Notables and keystones on the way join the end of the route (`order`). */
export function addTo(tree: TreeData, cls: string, t: GuideTree, to: string, set: 0 | 1 | 2): GuideTree {
  const p = addPreview(tree, cls, t, to, set).map(Number);
  if (!p.length) return t;
  const key = set === 1 ? "set1" : set === 2 ? "set2" : "nodes";
  const order = [...t.order, ...p.filter((id) => isBig(tree, id) && !t.order.some((o) => o.id === id)).map((id) => pick(tree, id))];
  return cleanSets({ ...t, [key]: [...t[key], ...p], order });
}

/** Takes a passive back, and every passive that no longer joins up to your class start without it. */
export function removeFrom(tree: TreeData, cls: string, t: GuideTree, id: string): GuideTree {
  const start = startOf(tree, cls);
  const g = graph(tree);
  const asc = (t.asc ?? []).map(String);
  const reach = (have: Set<string>, base: Set<string>) => {
    // A passive the game hides until others are taken goes too once one of those goes (and what hung off it).
    const pool = new Set(have);
    for (;;) {
      const ok = new Set<string>(), queue = [...base].filter((x) => pool.has(x) || x === start);
      queue.forEach((x) => ok.add(x));
      while (queue.length) { const at = queue.shift()!; for (const nb of g.get(at) ?? []) if (pool.has(nb) && !ok.has(nb)) { ok.add(nb); queue.push(nb); } }
      const own = new Set([...ok, ...asc]);
      const shut = [...ok].filter((x) => isLocked(tree, x, own));
      if (!shut.length) return ok;
      shut.forEach((x) => pool.delete(x));
    }
  };
  const drop = (list: number[]) => list.map(String).filter((x) => x !== id);
  const main = new Set(drop(t.nodes));
  const mainOk = start ? reach(main, new Set([start])) : main;
  const keepSet = (list: number[]) => {
    const s = new Set(drop(list));
    const ok = reach(new Set([...mainOk, ...s]), new Set(start ? [start] : [...mainOk]));
    return [...s].filter((x) => ok.has(x)).map(Number);
  };
  const nodes = [...mainOk].filter((x) => x !== start && main.has(x)).map(Number);
  const set1 = keepSet(t.set1), set2 = keepSet(t.set2);
  const left = new Set([...nodes, ...set1, ...set2]);
  return { ...t, nodes, set1, set2, order: t.order.filter((o) => left.has(o.id)), attrs: t.attrs.filter((a) => left.has(a.id)) };
}

/** One step of the route: the points to take, ending on a notable (or "the rest" with no notable). */
export type RouteStep = { id: number | null; name: string; points: number[]; set: 0 | 1 | 2 };
/** How to get from `before` (your tree now, or the stage before) to `target`: what to take back first, then each
 *  notable in the planned order with the points on the way, closest first when no order is given. */
export function routeOf(tree: TreeData, cls: string, before: GuideTree | null, target: GuideTree): { back: number[]; steps: RouteStep[] } {
  const was = new Set(treeAll(before).map(String));
  const goal = new Map<string, 0 | 1 | 2>();
  target.nodes.forEach((x) => goal.set(String(x), 0));
  target.set1.forEach((x) => goal.set(String(x), 1));
  target.set2.forEach((x) => goal.set(String(x), 2));
  const back = [...was].filter((x) => !goal.has(x)).map(Number);
  const start = startOf(tree, cls);
  const have = new Set([...was].filter((x) => goal.has(x)));
  if (start) have.add(start);
  const g = graph(tree);
  const asc = (target.asc ?? []).map(String);
  /** Shortest way inside the planned tree only, never through a passive the game still hides. */
  const inside = (to: string) => {
    const backp = new Map<string, string>(), queue = [...have], seen = new Set(have);
    const own = new Set([...have, ...asc]);
    while (queue.length) {
      const at = queue.shift()!;
      for (const nb of g.get(at) ?? []) {
        if (seen.has(nb) || !goal.has(nb) || isLocked(tree, nb, own)) continue;
        seen.add(nb); backp.set(nb, at);
        if (nb === to) { const out = [nb]; let p = at; while (!have.has(p)) { out.unshift(p); p = backp.get(p)!; } return out; }
        queue.push(nb);
      }
    }
    return null;
  };
  const steps: RouteStep[] = [];
  const todo = target.order.map((o) => String(o.id)).filter((id) => goal.has(id) && !have.has(id));
  // Notables not in the order list still get a step, closest first.
  const rest = [...goal.keys()].filter((id) => isBig(tree, id) && !have.has(id) && !todo.includes(id));
  // A hidden passive comes after the passives that make the game show it.
  for (const id of lockOrder(tree, [...todo, ...rest], (x) => x)) {
    if (have.has(id)) continue;
    const p = inside(id);
    if (!p) continue;
    p.forEach((x) => have.add(x));
    steps.push({ id: Number(id), name: tree.nodes[id]?.[3] ?? "", points: p.map(Number), set: goal.get(id) ?? 0 });
  }
  const loose = [...goal.keys()].filter((x) => !have.has(x)).map(Number);
  if (loose.length) steps.push({ id: null, name: "The other small passives", points: loose, set: 0 });
  return { back, steps };
}

/** A tree out of a Path of Building code (poe.ninja's "Path of Building" export of a character, pobb.in, or PoB itself):
 *  the open spec's points, weapon set points and attribute picks, plus its class. */
export async function treeFromPob(code: string, tree: TreeData): Promise<{ t: GuideTree; cls: string; asc: string; title: string }> {
  const b64 = code.trim().replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  let bytes: Uint8Array<ArrayBuffer>;
  try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { throw new Error("That isn't a Path of Building code. In PoB: Import/Export Build, Copy, then paste it here."); }
  let xml: string;
  try { xml = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).text(); }
  catch { throw new Error("That code didn't open. Copy it again from Path of Building (Import/Export Build, Copy)."); }
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const build = doc.querySelector("Build");
  const specs = Array.from(doc.querySelectorAll("Tree > Spec"));
  if (!specs.length) throw new Error("That build has no passive tree in it.");
  const active = Number(doc.querySelector("Tree")?.getAttribute("activeSpec") ?? specs.length);
  const spec = specs[Math.min(Math.max(active, 1), specs.length) - 1];
  const ids = (s: string | null | undefined) => (s ?? "").split(",").map((x) => Number(x.trim())).filter((x) => x > 0 && tree.nodes[String(x)]);
  const all = ids(spec.getAttribute("nodes"));
  const set1 = ids(spec.querySelector("WeaponSet1")?.getAttribute("nodes"));
  const set2 = ids(spec.querySelector("WeaponSet2")?.getAttribute("nodes"));
  const asc = all.filter((x) => tree.nodes[String(x)][5]);
  const inSet = new Set([...set1, ...set2]);
  const nodes = all.filter((x) => !tree.nodes[String(x)][5] && !inSet.has(x) && tree.nodes[String(x)][2] !== 5);
  const ov = spec.querySelector("AttributeOverride");
  const attrs = (["str", "dex", "int"] as const).flatMap((a) => ids(ov?.getAttribute(`${a}Nodes`)).map((id) => ({ id, attr: a })));
  const order = [...nodes, ...set1, ...set2].filter((x) => isBig(tree, x)).map((x) => pick(tree, x));
  const ascOrder = asc.filter((x) => tree.nodes[String(x)][2] === 1).map((x) => pick(tree, x));
  return {
    t: cleanSets({ nodes, set1, set2, asc, order, ascOrder, attrs }), title: spec.getAttribute("title") ?? "",
    cls: build?.getAttribute("className") ?? "", asc: build?.getAttribute("ascendClassName") ?? "",
  };
}
