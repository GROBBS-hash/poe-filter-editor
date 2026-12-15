/** Your own build in My build (15 Dec 2026, "we're kind of doing our own thing now, slash following some of the top
 *  guys"): a guide like a Mobalytics one, but ours, put together from several players, each piece saying who it came
 *  from, with trees you plan yourself (TreePlanner). Starts from the guide you followed, so "Your tree now" isn't blank. */
import { GUIDE_READ, type Guide, type GuideGem, type GuideStage, type GuideTree, type Line } from "./mobaGuide";
import { emptyTree } from "./ownTree";

export const isOwn = (g: Guide | null | undefined) => g?.source === "own";
export const RAGE_URL = "own:rage-poison-assassin";
const DROPPED = ["Bloodstalker", "Eclipse"];

const P2ART = "https://web.poecdn.com/gen/image/";
const ICON = {
  ire: "https://assets.poe.ninja/poe2/items/supportskillgem/lineagetacati.webp",
  inner: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvTmV3U3VwcG9ydC9EZWF0aHNGdXJ5U3VwcG9ydEdlbSIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/2986428036/DeathsFurySupportGem.png",
  escalating: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvTmV3U3VwcG9ydC9NdWx0aXBsZVBvaXNvblN1cHBvcnRHZW0iLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/64ad1a6bfc/MultiplePoisonSupportGem.png",
};

/** A line of notes: "Blakeu:" in bold as who said it, then what. */
const said = (who: string, what: string): Line => ({ list: true, parts: [{ t: `${who}: `, kind: "source" }, { t: what }] });
const head = (t: string): Line => ({ list: false, parts: [{ t: `${t}:` }] });

const stage = (title: string, from: number | null, to: number | null, tree: GuideTree | null, gems: GuideGem[], notes: Line[]): GuideStage =>
  ({ title, from, to, notes, gear: [], gearNotes: [], gems, gemNotes: [], searches: [], tree });

/** Gems from the guide you followed, with icons, looked up by name ("Viper Strike" → its picture). */
const iconsFrom = (base: Guide | undefined) => {
  const m = new Map<string, string>();
  for (const s of base?.stages ?? []) for (const g of s.gems) {
    if (g.icon) m.set(g.skill, g.icon);
    g.supports.forEach((n, i) => { const ic = g.supportIcons?.[i]; if (ic) m.set(n, ic); });
  }
  return m;
};

/** "Rage poison Assassin (ours)": your tree now (from the guide you followed: fix it to match yours), the Rage setup
 *  to plan, and an endgame tree to fill from a top player's Path of Building code. */
export function makeRageGuide(base: Guide | undefined): Guide {
  const lastTree = [...(base?.stages ?? [])].reverse().find((s) => s.tree)?.tree ?? null;
  const lastGems = [...(base?.stages ?? [])].reverse().find((s) => s.gems.length)?.gems ?? [];
  const ic = iconsFrom(base);
  const icons = (names: string[]) => names.map((n) => ic.get(n) ?? (n === "Inner Rage" ? ICON.inner : n === "Tacati's Ire" ? ICON.ire : n === "Escalating Poison" ? ICON.escalating : null));
  const gem = (skill: string, supports: string[], set: 1 | 2 | null = null): GuideGem =>
    ({ skill, icon: ic.get(skill) ?? null, supports, supportIcons: icons(supports), set });
  const copy = (t: GuideTree | null) => (t ? JSON.parse(JSON.stringify(t)) as GuideTree : emptyTree());
  const by = base?.author || "the guide you followed";
  const rageGems = [
    gem("Viper Strike", ["Inner Rage", "Tacati's Ire", "Escalating Poison", "Deadly Poison II", "Swift Affliction II"]),
    gem("Viper's Bite", ["Corrosion", "Deadly Poison II", "Brutality II", "Swift Affliction II"]),
    gem("Shroud", ["Conceal", "Rapid Attacks I", "Magnified Area II"]),
    gem("Ethereal Knives", ["Brutality II", "Deliberation", "Ricochet II"], 2),
    // Not Bloodstalker (an ascendancy point he isn't taking) or Eclipse (dropped 15 Dec: Inner Rage spends its Darkness).
    ...lastGems.filter((g) => !["Viper Strike", "Viper's Bite", "Shroud", "Ethereal Knives", ...DROPPED].includes(g.skill)),
  ];
  return {
    source: "own", url: RAGE_URL, title: "Rage poison Assassin (ours)", author: "You", updated: new Date().toISOString(), game: "Poe2",
    cls: base?.cls || "Shadow", asc: base?.asc || "Assassin", read: GUIDE_READ, pob: null, rewards: [],
    sources: ["Blakeu", "Spud the King", "Uncovering", "You"],
    notes: [{ title: "Where this build comes from", lines: [
      said("Blakeu", "the top Rage Assassin on the ladder (level 94, about 291k poison DPS). The gem links come from his character."),
      said("Spud the King", "5 poisons become 10 Necrotic with Escalating Poison and Viper's Bite; Ethereal Knives from Stealth on weapon set 2 for impales."),
      said("Uncovering", "two Prospero's Coins with max Rage; tried Tacati's Ire on Viper Strike with Rage III instead (try both in Path of Building)."),
      said("You", "Eclipse dropped 15 Dec (Inner Rage spends the Darkness Eclipse needs); no Shade scaling, no Lethal Venom, no Bloodstalker. The gear is in the Wishlist: Rage poison Assassin."),
    ] }],
    stages: [
      stage("Your tree now", null, null, copy(lastTree), lastGems.filter((g) => g.skill !== "Bloodstalker").map((g) => ({ ...g })), [
        head("Make this match your character"),
        said("Start", `this is a copy of ${by}'s last tree, the one you were following. Press Edit tree to fix it, or Start from a Path of Building code (poe.ninja, your character, Path of Building export).`),
      ]),
      stage("Rage setup", null, null, copy(lastTree), rageGems, [
        head("What changes"),
        said("You", "take back the Shade and Ambush points (keep the max Darkness ones: 46 Darkness fills 40 Rage), then Honed Blade, Chakra of Thought (attack speed) and Stylebender. Press Edit tree and click them: the shortest way there is taken."),
        said("Plan", "Fast Acting Toxins (12% faster ailments), Prolonged Fury, Battle Trance (+8 max Rage), Unforgiving (+4), Anger Management (+15). They're far (14 to 24 points), so the route shows how many points each one costs."),
        said("Blakeu", "Viper Strike with Inner Rage, Viper's Bite with Tacati's Ire and Corrosion."),
        said("Spud the King", "Ethereal Knives on weapon set 2, from Stealth, with impale points on set 2."),
      ]),
      stage("Endgame", null, null, null, rageGems, [
        head("The tree to aim for"),
        said("Plan", "fill this from a top player: on poe.ninja open Blakeu's character, copy the Path of Building export, then here press Edit tree, Start from, Path of Building code. Change what you like after."),
      ]),
    ],
  };
}
