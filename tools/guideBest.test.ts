// node --test tools/guideBest.test.ts (src/guideBest.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import { bestGems, missingSlots } from "../src/guideBest.ts";
import { gearLevel, gemLevel, stageLevels } from "../src/useLevels.ts";

const gem = (skill: string, ...supports: string[]) => ({ skill, icon: null, supports, set: null });
const it = (slot: string, name: string) => ({ slot, name, unique: true, icon: null, mods: [] });
// KallTorak's Radiant Grief, 23 Dec 2026 (Act 2, Act 3 - 6, Mid Game, T16s).
const stages = [
  { title: "Act 2", gems: [gem("Radiance", "Ignite I", "Searing Flame I"), gem("Candlemaker's Incinerate", "Ignite I", "Searing Flame I"), gem("Pounce"), gem("Ember Fusillade", "Fire Mastery", "Ignite II")],
    gear: [it("Amulet", "Igniferis"), it("Body armour", "Blackbraid"), it("Gloves", "Candlemaker"), it("Helmet", "Radiant Grief"), it("Ring", "Blackflame"), it("Ring", "Topaz Ring"), it("ExtraRing", "Cracklecreep"), it("Weapon", "The Searing Touch")] },
  { title: "Act 3 - 6", gems: [gem("Radiance", "Ignite II", "Searing Flame II", "Magnified Area I", "Eternal Flame II"), gem("Incinerate", "Searing Flame II", "Ignite II", "Burgeon I", "Considered Casting")],
    gear: [it("Belt", "Solerai's Radiance"), it("Boots", "Monument Greaves"), it("Weapon", "Ashcaller"), it("Ring", "Ring")] },
  { title: "Mid Game", gems: [gem("Radiance", "Fire Mastery", "Swift Affliction II", "Ignite III", "Eternal Flame II", "Searing Flame III"), gem("Incinerate", "Searing Flame III", "Ignite III", "Burgeon II", "Considered Casting", "Ancestral Inferno")],
    gear: [it("Flask", "Ultimate Life Flask"), it("Flask", "Ultimate Mana Flask"), it("Charm", "Thawing Charm")] },
  { title: "T16s", gems: [gem("Radiance", "Scouring Flame", "Swift Affliction II", "Fire Mastery", "Ignite III", "Eternal Flame II")], gear: [] },
];

test("the fullest links from later, the earliest of those", () => {
  const b = bestGems(stages, 0);
  assert.deepEqual([b[0].gem.supports, b[0].from], [["Fire Mastery", "Swift Affliction II", "Ignite III", "Eternal Flame II", "Searing Flame III"], "Mid Game"]);
  assert.deepEqual([b[1].gem.skill, b[1].gem.supports.length, b[1].from], ["Candlemaker's Incinerate", 5, "Mid Game"]);
  assert.deepEqual(b[2], { gem: stages[0].gems[2], from: null });
  assert.deepEqual([b[3].gem.supports, b[3].from], [["Fire Mastery", "Ignite III"], null], "its own links, in the best tier");
});
test("the levels a stage covers, and when a skill can be used", () => {
  const st = ["Act 1", "Act 2", "Act 3 - 6", "Early Maps", "Mid Game", "Easy T15s"].map((title) => ({ title, from: null }));
  assert.deepEqual(stageLevels(st, 1), { from: 16, to: 32 });
  assert.deepEqual(stageLevels(st, 2), { from: 33, to: 64 });
  assert.deepEqual(stageLevels([{ title: "Level 14-51", from: 14 }], 0), { from: 14, to: 100 });
  assert.deepEqual([gemLevel("Elemental Weakness"), gemLevel("Incinerate"), gemLevel("Candlemaker's Incinerate"), gemLevel("Ignite III")], [22, 31, null, null]);
  assert.deepEqual([gearLevel("Igniferis"), gearLevel("Blackflame"), gearLevel("Solerai's Radiance")], [1, 20, 45]);
});
test("every slot has something", () => {
  const m = missingSlots(stages, 0);
  assert.deepEqual(m.map((x) => [x.item.slot, x.item.name, x.from, x.later]), [["Boots", "Monument Greaves", "Act 3 - 6", true], ["Belt", "Solerai's Radiance", "Act 3 - 6", true],
    ["Flask", "Ultimate Life Flask", "Mid Game", true], ["Flask", "Ultimate Mana Flask", "Mid Game", true], ["Charm", "Thawing Charm", "Mid Game", true]]);
  assert.deepEqual(missingSlots(stages, 1).filter((x) => x.item.slot === "Helmet").map((x) => [x.item.name, x.later]), [["Radiant Grief", false]]);
  // At level 16 Solerai's (45) and the endgame flasks (60) can't be worn: what you can wear comes first.
  const act1 = { title: "Act 1", gems: [], gear: [it("Belt", "Linen Belt"), it("Flask", "Medium Life Flask")] };
  const lv: Record<string, number> = { "Solerai's Radiance": 45, "Ultimate Life Flask": 60, "Ultimate Mana Flask": 60, "Monument Greaves": 54 };
  const low = missingSlots([act1, ...stages], 1, (n) => lv[n] ?? 1, 16);
  const belt = low.find((x) => x.item.slot === "Belt")!;
  assert.deepEqual([belt.item.name, belt.ready, belt.next], ["Linen Belt", true, { name: "Solerai's Radiance", level: 45 }]);
  assert.deepEqual(low.filter((x) => x.item.slot === "Flask").map((x) => [x.item.name, x.ready]), [["Medium Life Flask", true], ["Ultimate Life Flask", false]]);
  assert.deepEqual(low.filter((x) => x.item.slot === "Boots").map((x) => [x.item.name, x.ready, x.level]), [["Monument Greaves", false, 54]]);
  assert.deepEqual(missingSlots(stages, 3), [], "a stage with no gear stays as the writer left it");
});
