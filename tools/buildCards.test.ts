// node --test tools/buildCards.test.ts (My build's character cards, src/buildCards.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cardClass, cardName, classLook } from "../src/buildCards.ts";

test("his guides get short names, and others one from their title", () => {
  const n = (url: string, title: string) => cardName({ url, title });
  assert.equal(n("own:immortal-squire-knight", "Immortal Squire Knight (ours)"), "Immortal Squire");
  assert.equal(n("x", "[1.0] Ky's Lightning Arrow Deadeye Level 1 to Endgame"), "Lightning Arrow");
  assert.equal(n("x", "The BEST Titan Leveling Build"), "The BEST Titan Leveling Build", "nothing left: the title");
});
test("a guide for every class says so", () => {
  assert.equal(cardClass({ url: "", title: "NEW Fastest Twink Campaign ALL CLASSES", cls: "Mercenary", asc: "" }), "Any class");
  assert.equal(cardClass({ url: "", title: "x", cls: "Duelist", asc: "Knight" }), "Knight");
});
test("every portrait is there", () => {
  for (const c of ["Witch", "Ranger", "Duelist", "Shadow", "Warrior", "Sorceress", "Huntress", "Mercenary", "Monk", "Druid", "Knight", "Pathfinder", "Assassin", "Ritualist", "Abyssal Lich", "Shaman", "Gemling Legionnaire"])
    assert.ok(fs.existsSync(`public${classLook(c).img}`), c);
  assert.equal(classLook("Necromancer").img, null);
});
