/** A Path of Building (PoE 2) code made from a Mobalytics guide (11 Dec 2026), so Solved Exile or PoB can open the
 * whole build and compare gear: per stage, a passive tree (weapon set points and attribute picks included), a gear
 * set and a skill set, all named like the stage, so PoB's loadouts switch them together. Format: PoB PoE 2's PassiveSpec:Save / buildMode:Save;
 * the code is the XML zlib-deflated, then base64 with - and _ (ImportTab.lua). */
import { cleanSets, type Guide, type GuideGear, type GuideGem, type GuideStage } from "./mobaGuide";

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
/** A PoE 2 class's ascendancies, by name. */
export const ascendanciesOf = (cls: string) => Object.keys(CLASSES[cls]?.[1] ?? {});
/** The game's own id for an ascendancy ("Duelist2" for Knight). */
export const ascIdOf = (cls: string, asc: string): string | undefined => CLASSES[cls]?.[1][asc];
const TREE_VERSION = "1_0";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const uniq = (a: number[]) => [...new Set(a)].sort((x, y) => x - y);

/** Guide slot labels (mobaGuide SLOTS) → PoB slots; repeats (two rings, flasks, charms) take the next number. */
const SLOT_POB: Record<string, string[]> = {
  Weapon: ["Weapon 1"], "Off hand": ["Weapon 2"], "Weapon swap": ["Weapon 1 Swap"], "Off hand swap": ["Weapon 2 Swap"], Helmet: ["Helmet"], "Body armour": ["Body Armour"],
  Gloves: ["Gloves"], Boots: ["Boots"], Belt: ["Belt"], Amulet: ["Amulet"], Ring: ["Ring 1", "Ring 2", "Ring 3"],
  Flask: ["Flask 1", "Flask 2"], Charm: ["Charm 1", "Charm 2", "Charm 3"],
};

/** PoB's item text: rare with the guide's mods (unrated mods like "+# to Life" left out), plain base without any.
 * Uniques go by name; PoB fills in the rest from its unique list. */
function itemText(it: GuideGear): string {
  const mods = it.mods.filter((m) => !m.includes("#"));
  if (it.unique) return `Rarity: UNIQUE\n${it.name}\n${mods.join("\n")}`;
  if (!mods.length) return `Rarity: NORMAL\n${it.name}`;
  return `Rarity: RARE\nGuide ${it.slot}\n${it.name}\n${mods.join("\n")}`;
}

/** Rough skill gem level for a character level (uncut gems drop about one level per 3-4 area levels). */
const gemLevel = (lvl: number) => Math.min(20, Math.max(1, Math.round(lvl / 3.5)));

function skillGroup(gm: GuideGem, lvl: number): string {
  const set = gm.set == null ? null : String(gm.set);
  const sets = set === "1" ? ` set1="true" set2="false"` : set === "2" ? ` set1="false" set2="true"` : ` set1="true" set2="true"`;
  const gem = (name: string, level: number) => `<Gem nameSpec="${esc(name)}" level="${level}" quality="0" enabled="true" count="1"/>`;
  return `<Skill enabled="true" includeInFullDPS="false" mainActiveSkill="1" mainActiveSkillCalcs="1"${sets}>`
    + gem(gm.skill, gemLevel(lvl)) + gm.supports.map((n) => gem(n, 1)).join("") + `</Skill>`;
}

/** Can this guide become a PoB code? (PoE 2, a known class, and at least one stage with a tree.) */
export const canPob = (g: Guide) => g.game === "Poe2" && !!CLASSES[g.cls] && g.stages.some((s) => s.tree);

/** The PoB XML: one tree per stage that has one, the last (or `active`) one open. */
export function guidePobXml(g: Guide, active?: number): string {
  const c = CLASSES[g.cls];
  if (!c) throw new Error(`Unknown class "${g.cls}"`);
  const asc = c[1][g.asc] ?? "";
  const stages = g.stages.filter((s) => s.tree);
  const specs = stages.map((s) => {
    const t = cleanSets(s.tree!);
    const all = uniq([...t.nodes, ...t.set1, ...t.set2, ...t.asc]);
    const attr = (a: string) => t.attrs.filter((x) => x.attr === a).map((x) => x.id).join(",");
    return `<Spec title="${esc(s.title)}" treeVersion="${TREE_VERSION}" classInternalId="${c[0]}" ascendancyInternalId="${asc}" secondaryAscendClassId="0" nodes="${all.join(",")}" masteryEffects="">`
      + (t.set1.length ? `<WeaponSet1 nodes="${uniq(t.set1).join(",")}"/>` : "")
      + (t.set2.length ? `<WeaponSet2 nodes="${uniq(t.set2).join(",")}"/>` : "")
      + `<Sockets/><Overrides><AttributeOverride strNodes="${attr("str")}" dexNodes="${attr("dex")}" intNodes="${attr("int")}"/></Overrides></Spec>`;
  });
  const pick = active !== undefined ? stages.indexOf(g.stages[active]) : -1;
  const open = (pick >= 0 ? pick : stages.length - 1) + 1;
  const lvlOf = (s: GuideStage) => Math.min(100, Math.max(1, s.to ?? s.from ?? 90));
  const level = lvlOf(stages[open - 1]);
  // The guide doesn't say which skill is the main one: take the one with the most supports (first on a tie),
  // so the DPS shown isn't a buff's 0.
  const gems = stages[open - 1]?.gems ?? [];
  const main = gems.reduce((b, gm, i) => (gm.supports.length > gems[b].supports.length ? i : b), 0) + 1;
  // Gear and gems: one set per stage, in the same order as the trees.
  const items: string[] = [], itemSets: string[] = [], skillSets: string[] = [];
  stages.forEach((s, i) => {
    const used: Record<string, number> = {};
    const slots = s.gear.map((it) => {
      const names = SLOT_POB[it.slot]; if (!names) return "";
      const n = used[it.slot] = (used[it.slot] ?? 0) + 1; const slot = names[n - 1]; if (!slot) return "";
      items.push(`<Item id="${items.length + 1}">${esc(itemText(it))}</Item>`);
      return `<Slot name="${slot}" itemId="${items.length}"/>`;
    }).join("");
    itemSets.push(`<ItemSet id="${i + 1}" title="${esc(s.title)}" weaponSet="1">${slots}</ItemSet>`);
    skillSets.push(`<SkillSet id="${i + 1}" title="${esc(s.title)}">${s.gems.map((gm) => skillGroup(gm, lvlOf(s))).join("")}</SkillSet>`);
  });
  const notes = `${g.title} by ${g.author} (Mobalytics)\n${g.url}\nOne tree, gear set and skill set per stage, named like the stage. Gem levels are a guess from the stage's level; rares only carry the mods the guide names.`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<PathOfBuilding2>`
    + `<Build level="${level}" targetVersion="0_1" className="${esc(g.cls)}" ascendClassName="${esc(g.asc || "None")}" mainSocketGroup="${main}" viewMode="TREE" characterLevelAutoMode="false"/>`
    + `<Tree activeSpec="${open}">${specs.join("")}</Tree>`
    + `<Items activeItemSet="${open}">${items.join("")}${itemSets.join("")}</Items>`
    + `<Skills activeSkillSet="${open}">${skillSets.join("")}</Skills>`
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
