/** The tests Claude asks GROBBS to do (Tests page, 15 Dec 2026). Add new ones at the top of their group, with the date.
 *  `fields`: what to write down each run (a row per run); the page keeps the runs, a tick, notes and a verdict. */
export type TestDef = {
  id: string; group: string; title: string; added: string;
  why: string; steps: string[]; fields?: string[];
  /** A picture for the row (item or gem art). */ icon?: string;
};

const INNER = "https://web.poecdn.com/gen/image/WzI1LDE0LHsiZiI6IjJESXRlbXMvR2Vtcy9OZXcvTmV3U3VwcG9ydC9EZWF0aHNGdXJ5U3VwcG9ydEdlbSIsInciOjEsImgiOjEsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/2986428036/DeathsFurySupportGem.png";
const IRE = "https://assets.poe.ninja/poe2/items/supportskillgem/lineagetacati.webp";

export const TESTS: TestDef[] = [
  {
    id: "eclipse-vs-ire", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec", icon: IRE,
    title: "Eclipse as now vs Eclipse + Tacati's Ire (no Inner Rage)",
    why: "Tacati's Ire makes poison 2% faster per Rage. Without Inner Rage it shouldn't eat the Darkness Eclipse runs on. Does it make bosses die faster?",
    steps: [
      "Pick one tanky boss you can repeat (same map, same map mods).",
      "Do 3 runs your normal way: opener, Ethereal Knives, Viper Strike, Viper's Bite, then Eclipse and the rotation.",
      "Put Tacati's Ire on Viper's Bite (nothing else changed) and do 3 more runs.",
      "Record the fights if you can, so you can pause and read the numbers.",
    ],
    fields: ["Setup", "Time to kill (s)", "Peak Necrotic stacks", "Eclipse lasted (s)"],
  },
  {
    id: "inner-rage", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec", icon: INNER,
    title: "Then add Inner Rage on Viper Strike",
    why: "Inner Rage turns spent Darkness into Rage, but Rage pushes Darkness out, which could end Eclipse early. Or, since Eclipse hits count as spending all your Darkness, it might give lots of Rage. Only a test tells.",
    steps: ["Same boss as the test above.", "Add Inner Rage to Viper Strike and do 3 runs.", "Watch the Rage and Darkness bars: does Eclipse end sooner?"],
    fields: ["Time to kill (s)", "Peak Necrotic stacks", "Eclipse lasted (s)", "Rage reached"],
  },
  {
    id: "poison-count", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec",
    title: "More poisons before Viper's Bite = more Necrotic stacks?",
    why: "Your idea: Necrotic poison has no stack limit, but Viper's Bite only converts the normal poisons on the target, and those have a limit. So raising how many normal poisons can sit on a target (Escalating Poison, the +1 poison coin) could be the biggest multiplier.",
    steps: [
      "Same boss. Before each Viper's Bite, note how many normal poisons the target shows.",
      "Note the Necrotic stacks right after the Bite.",
      "Try with and without Escalating Poison (or the +1 poison coin) to see the difference.",
    ],
    fields: ["Setup", "Poisons before Bite", "Necrotic after Bite", "Time to kill (s)"],
  },
  {
    id: "conceal-rage", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec",
    title: "Does Conceal knock your Rage down?",
    why: "The game says Rage and Darkness push each other out \"if there isn't space for both\", but not how much space there is. If your Rage stays, a bigger Darkness pool is fine.",
    steps: ["Get to full Rage (hit things for a few seconds).", "Use Conceal.", "Look at your Rage straight after."],
    fields: ["Rage before", "Rage after", "Darkness after"],
  },
  {
    id: "clear-feel", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec",
    title: "Which clears maps better?",
    why: "Your rule: if both kill bosses about as fast, pick the one that clears faster and feels better (movement speed, attack speed, poison spreading through packs).",
    steps: ["Run 2 or 3 similar maps each way.", "Note how long each map takes to clear to the boss, and how it feels."],
    fields: ["Setup", "Map", "Minutes to boss", "Feel (1-5)"],
  },
  {
    id: "pob2-update", group: "Lodestone (new in 0.2.214)", added: "15 Dec",
    title: "Update Path of Building for PoE 2, then Best gains first",
    why: "Your PoE 2 Path of Building is 0.24 and can't read 1.0 builds. 0.26 can. Then Best gains first can measure on your character.",
    steps: [
      "Open Path of Building for PoE 2 and accept the update.",
      "Import your Assassin from your account, then Import/Export Build, Copy.",
      "My build, your own build, Best gains first: paste the code, Save, Work it out.",
      "Compare a couple of the numbers with Path of Building itself.",
    ],
  },
  {
    id: "tree-planner", group: "Lodestone (new in 0.2.214)", added: "15 Dec",
    title: "Plan your tree in My build",
    why: "Make our build, then Edit tree: click passives, the shortest way is taken; the route says what to take next.",
    steps: [
      "My build: Make our build. On Your tree now, fix the tree to match your character (or Start from your PoB code).",
      "Rage setup: Edit tree, click Fast Acting Toxins (about 14 points away), Save to My build.",
      "Does the route show the right next step? Do the ticks stay?",
      "Endgame: Edit tree, Start from, paste Blakeu's Path of Building code from poe.ninja.",
    ],
  },
];
