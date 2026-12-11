/** A Path of Building (PoE 2) code made from a Mobalytics guide's trees (11 Dec 2026): one passive tree per stage
 * (named like the stage), weapon set points and attribute picks included, so Solved Exile or PoB can open it.
 * Only the trees: the guide's gear and gems aren't in it. Format: PoB PoE 2's PassiveSpec:Save / buildMode:Save;
 * the code is the XML zlib-deflated, then base64 with - and _ (ImportTab.lua). */
import type { Guide } from "./mobaGuide";

/** PoE 2 classes and ascendancies as PoB knows them (tree 1_0: classes[].integerId, ascendancies[].internalId). */
const CLASSES: Record<string, [number, Record<string, string>]> = {
  Witch: [1, { Infernalist: "Witch1", "Blood Mage": "Witch2", Lich: "Witch3", "Abyssal Lich": "Witch3b" }],
  Ranger: [2, { Deadeye: "Ranger1", Pathfinder: "Ranger3" }],
  Duelist: [3, { "Master at Arms": "Duelist1", Knight: "Duelist2" }],
  Shadow: [4, { Assassin: "Shadow1", Infiltrator: "Shadow2" }],
  Warrior: [6, { Titan: "Warrior1", Warbringer: "Warrior2", "Smith of Kitava": "Warrior3" }],
  Sorceress: [7, { Stormweaver: "Sorceress1", Chronomancer: "Sorceress2", "Disciple of Varashta": "Sorceress3" }],
  Huntress: [8, { Amazon: "Huntress1", "Spirit Walker": "Huntress2", Ritualist: "Huntress3" }],
  Mercenary: [9, { Tactician: "Mercenary1", Witchhunter: "Mercenary2", "Gemling Legionnaire": "Mercenary3" }],
  Monk: [10, { "Martial Artist": "Monk1", Invoker: "Monk2", "Acolyte of Chayula": "Monk3" }],
  Druid: [11, { Oracle: "Druid1", Shaman: "Druid2" }],
};
const TREE_VERSION = "1_0";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const uniq = (a: number[]) => [...new Set(a)].sort((x, y) => x - y);

/** Can this guide become a PoB code? (PoE 2, a known class, and at least one stage with a tree.) */
export const canPob = (g: Guide) => g.game === "Poe2" && !!CLASSES[g.cls] && g.stages.some((s) => s.tree);

/** The PoB XML: one tree per stage that has one, the last (or `active`) one open. */
export function guidePobXml(g: Guide, active?: number): string {
  const c = CLASSES[g.cls];
  if (!c) throw new Error(`Unknown class "${g.cls}"`);
  const asc = c[1][g.asc] ?? "";
  const stages = g.stages.filter((s) => s.tree);
  const specs = stages.map((s) => {
    const t = s.tree!;
    const all = uniq([...t.nodes, ...t.set1, ...t.set2, ...t.asc]);
    const attr = (a: string) => t.attrs.filter((x) => x.attr === a).map((x) => x.id).join(",");
    return `<Spec title="${esc(s.title)}" treeVersion="${TREE_VERSION}" classInternalId="${c[0]}" ascendancyInternalId="${asc}" secondaryAscendClassId="0" nodes="${all.join(",")}" masteryEffects="">`
      + (t.set1.length ? `<WeaponSet1 nodes="${uniq(t.set1).join(",")}"/>` : "")
      + (t.set2.length ? `<WeaponSet2 nodes="${uniq(t.set2).join(",")}"/>` : "")
      + `<Sockets/><Overrides><AttributeOverride strNodes="${attr("str")}" dexNodes="${attr("dex")}" intNodes="${attr("int")}"/></Overrides></Spec>`;
  });
  const pick = active !== undefined ? stages.indexOf(g.stages[active]) : -1;
  const open = (pick >= 0 ? pick : stages.length - 1) + 1;
  const level = Math.min(100, Math.max(1, stages[open - 1]?.to ?? stages[open - 1]?.from ?? 90));
  const notes = `${g.title} by ${g.author} (Mobalytics)\n${g.url}\nPassive trees only, one per stage: pick the stage in the tree list.`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<PathOfBuilding2>`
    + `<Build level="${level}" targetVersion="0_1" className="${esc(g.cls)}" ascendClassName="${esc(g.asc || "None")}" mainSocketGroup="1" viewMode="TREE" characterLevelAutoMode="false"/>`
    + `<Tree activeSpec="${open}">${specs.join("")}</Tree>`
    + `<Notes>${esc(notes)}</Notes>`
    + `</PathOfBuilding2>`;
}

/** The code PoB and Solved Exile import (zlib deflate, then base64 with - and _). */
export async function guidePobCode(g: Guide, active?: number): Promise<string> {
  const bytes = new TextEncoder().encode(guidePobXml(g, active));
  const z = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  let s = "";
  for (let i = 0; i < z.length; i += 0x8000) s += String.fromCharCode(...z.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_");
}
