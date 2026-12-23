// node --test tools/guideBest.test.ts (src/guideBest.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import { bestGems, missingSlots } from "../src/guideBest.ts";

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
test("every slot has something", () => {
  const m = missingSlots(stages, 0);
  assert.deepEqual(m.map((x) => [x.item.slot, x.item.name, x.from, x.later]), [["Boots", "Monument Greaves", "Act 3 - 6", true], ["Belt", "Solerai's Radiance", "Act 3 - 6", true],
    ["Flask", "Ultimate Life Flask", "Mid Game", true], ["Flask", "Ultimate Mana Flask", "Mid Game", true], ["Charm", "Thawing Charm", "Mid Game", true]]);
  assert.deepEqual(missingSlots(stages, 1).filter((x) => x.item.slot === "Helmet").map((x) => [x.item.name, x.later]), [["Radiant Grief", false]]);
  assert.deepEqual(missingSlots(stages, 3), [], "a stage with no gear stays as the writer left it");
});
