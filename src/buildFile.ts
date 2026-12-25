/** A guide as files for the game's own Build Planner (25 Dec 2026, he asked by voice: "something in game that I can follow
 *  for the skill tree, and not have to constantly F6"). One file per stage, in the format on GGG's developer pages
 *  (pathofexile.com/developer/docs/game, "Build Planner", version 1, experimental). In game: P, the Build Planner icon at
 *  the top left of the tree, pick the stage. Each passive says which step of the route it belongs to when you hover it. */
import { cleanSets, type Guide, type GuideGear, type GuideStage } from "./mobaGuide";
import { ascIdOf } from "./guidePob";
import { routeOf } from "./ownTree";
import { sameTree, within } from "./plannerPoints";
import type { TreeData } from "./TreeView";

/** The game's own ids (public/planner_poe2.json, tools/build_planner_ids.mjs). */
export type PlannerIds = { passives: Record<string, string>; gems: Record<string, [string, 1?]>; uniques: string[] };
export type BuildFile = { name: string; text: string };

let ids: Promise<PlannerIds> | null = null;
export const loadPlannerIds = () => (ids ??= fetch("/planner_poe2.json").then((r) => r.json()).catch((e) => { ids = null; throw e; }));

/** The game reads <tags>{ } in the notes, so ours can't hold any by accident. */
const plain = (s: string) => s.replace(/[<>{}]/g, "");
const ATTR: Record<string, string> = { str: "Strength", dex: "Dexterity", int: "Intelligence" };

/** Where a guide's gear sits in the game: inventory id and the place in it (flasks and charms share one). */
function place(it: GuideGear, nth: number): [string, number] | null {
  const two = it.mods.some((m) => /weapon set (2|II)\b/i.test(m));
  switch (it.slot) {
    case "Weapon": return [two ? "Weapon2" : "Weapon1", 0];
    case "Off hand": return [two ? "Offhand2" : "Offhand1", 0];
    case "Weapon swap": return ["Weapon2", 0];
    case "Off hand swap": return ["Offhand2", 0];
    case "Helmet": return ["Helm1", 0];
    case "Body armour": return ["BodyArmour1", 0];
    case "Gloves": return ["Gloves1", 0];
    case "Boots": return ["Boots1", 0];
    case "Belt": return ["Belt1", 0];
    case "Amulet": return ["Amulet1", 0];
    case "Ring": return [nth ? "Ring2" : "Ring1", 0];
    case "Flask": return nth < 2 ? ["Flask1", nth] : null;
    case "Charm": return nth < 3 ? ["Charm1", nth] : null;
    default: return null;
  }
}

function slots(gear: GuideGear[], uniques: Set<string>) {
  const at = new Map<string, { id: string; x: number; items: GuideGear[] }>(), seen: Record<string, number> = {};
  for (const it of gear) {
    const p = place(it, seen[it.slot] ?? 0);
    seen[it.slot] = (seen[it.slot] ?? 0) + 1;
    if (!p || !it.name) continue;
    const k = p.join();
    if (!at.has(k)) at.set(k, { id: p[0], x: p[1], items: [] });
    at.get(k)!.items.push(it);
  }
  return [...at.values()].map(({ id, x, items }) => {
    const one = items.length === 1 && items[0].unique && uniques.has(items[0].name) ? items[0] : null;
    const text = one ? one.mods.join("\n") : items.map((it) => [it.name, ...it.mods].join(items.length > 1 ? ": " : "\n")).join("\n");
    return { inventory_id: id, slot_x: x, slot_y: 0, ...(one ? { unique_name: one.name } : {}), ...(text ? { additional_text: plain(text) } : {}) };
  });
}

/** A socketed skill that isn't a support (a curse in Blasphemy) is a gem to cut of its own. */
function skills(st: GuideStage, gems: PlannerIds["gems"], missing: Set<string>) {
  const out: { id: string; additional_text?: string; support_skills?: { id: string }[] }[] = [];
  for (const g of st.gems) {
    const main = gems[g.skill];
    const known = g.supports.filter((n) => { if (!gems[n]) missing.add(n); return gems[n]; });
    if (!main) missing.add(g.skill);
    else {
      const sup = known.filter((n) => gems[n][1]).map((n) => ({ id: gems[n][0] }));
      out.push({ id: main[0], ...(g.set ? { additional_text: `Weapon set ${g.set}` } : {}), ...(sup.length ? { support_skills: sup } : {}) });
    }
    for (const n of known) if (!gems[n][1]) out.push({ id: gems[n][0], additional_text: plain(`Goes inside ${g.skill}`) });
  }
  return out;
}

/** "Step 3 of 11: Guts and Glory" for each point this stage adds. A stage with the same tree as the one before it keeps
 *  that one's steps: you're still on them. */
function steps(g: Guide, stage: number, tree: TreeData): { notes: Map<number, string>; order: number[]; back: string[] } {
  const notes = new Map<number, string>();
  for (let i = stage; i >= 0; i--) {
    const t = g.stages[i]?.tree;
    if (!t) continue;
    const before = g.stages.slice(0, i).reverse().find((s) => s.tree)?.tree ?? null;
    const r = routeOf(tree, g.cls, before ? cleanSets(before) : null, cleanSets(t));
    if (!r.steps.length && !r.back.length && before) continue;
    let total = 0;
    r.steps.forEach((s, k) => {
      total += s.points.length;
      const text = `<gold>{Step ${k + 1} of ${r.steps.length}}\n${plain(s.name)}\n${s.points.length} point${s.points.length > 1 ? "s" : ""}, ${total} by the end of it`;
      s.points.forEach((p) => notes.set(p, text));
    });
    return { notes, order: r.steps.flatMap((s) => s.points), back: r.back.map((id) => tree.nodes[String(id)]?.[3] ?? "").filter(Boolean) };
  }
  return { notes, order: [], back: [] };
}

/** One file per stage that has a tree, and the gems we have no game id for (left out of the files). */
export function buildFiles(g: Guide, tree: TreeData, ids: PlannerIds): { files: BuildFile[]; missing: string[] } {
  const missing = new Set<string>(), uniques = new Set(ids.uniques), files: BuildFile[] = [];
  const short = plain(g.title.replace(/\s*\(ours\)\s*/i, "").replace(/^\s*\[[^\]]*\]\s*/, "")).trim().slice(0, 40).trim();
  g.stages.forEach((st, i) => {
    if (!st.tree) return;
    const full = cleanSets(st.tree), { notes, order: route, back } = steps(g, i, tree);
    // The next stage has this same tree: this one only gets as far as its points go, and no ascendancy before a trial.
    const next = g.stages.slice(i + 1).find((s) => s.tree)?.tree, taken = new Set(route);
    const cut = st.to != null && next && sameTree(full, cleanSets(next))
      ? within([...full.nodes, ...full.set1, ...full.set2].filter((x) => !taken.has(x)), route, st.to) : null;
    const has = (x: number) => !cut || cut.has(x);
    const t = cut ? { ...full, nodes: full.nodes.filter(has), set1: full.set1.filter(has), set2: full.set2.filter(has), asc: st.to! < 20 ? [] : full.asc } : full;
    const partly = route.some((x) => !has(x));
    const attr = new Map(t.attrs.map((a) => [a.id, ATTR[a.attr]]));
    const pt = (id: number, set: number) => {
      const p = ids.passives[String(id)];
      if (!p) { missing.add(tree.nodes[String(id)]?.[3] ?? String(id)); return []; }
      const text = [notes.get(id), attr.get(id) && `Pick ${attr.get(id)}`].filter(Boolean).join("\n");
      return [{ id: p, ...(set ? { weapon_set: set } : {}), ...(text ? { additional_text: text } : {}) }];
    };
    const order = new Map(t.ascOrder.map((p, k) => [p.id, k + 1]));
    const asc = t.asc.flatMap((id) => {
      const p = ids.passives[String(id)], n = order.get(id);
      return p ? [{ id: p, ...(n ? { additional_text: `<gold>{Ascendancy: take this ${n === 1 ? "first" : `number ${n}`}}` } : {}) }] : [];
    });
    const name = `${short} ${files.length + 1} - ${plain(st.title)}`;
    files.push({ name, text: JSON.stringify({
      name, author: "Lodestone", ...(g.url.startsWith("http") ? { link: g.url } : {}),
      description: (back.length ? plain(`Take back first: ${back.join(", ")}. Then follow the step numbers.`) : "Follow the step numbers: hover a passive to see its step.") + (!t.set1.length && !t.set2.length && st.gems.some((x) => x.set) ? " No passives are split between weapon sets: they all work with both." : "") + (partly ? ` This is as far as your points go at level ${st.to}: the next stage carries on.` : ""),
      ...(ascIdOf(g.cls, g.asc) ? { ascendancy: ascIdOf(g.cls, g.asc) } : {}),
      passives: [...t.nodes.flatMap((x) => pt(x, 0)), ...t.set1.flatMap((x) => pt(x, 1)), ...t.set2.flatMap((x) => pt(x, 2)), ...asc],
      skills: skills(st, ids.gems, missing), inventory_slots: slots(st.gear, uniques),
    }) });
  });
  return { files, missing: [...missing] };
}
