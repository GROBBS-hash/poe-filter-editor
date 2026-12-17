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
    id: "gold-rares-prices", group: "Rares for gold (PoE 2)", added: "17 Dec", icon: "https://web.poecdn.com/image/Art/2DItems/Currency/Ruthless/CoinPileTier3.png",
    title: "Do rares sell for the gold we worked out?",
    why: "Rares for gold picks which yellow items to show from the game's own price tables and a selling formula fans worked out from the game files. Nobody has checked it against the vendor yet. If the gold the vendor offers is close to our guess, the switch shows the right items. If it's far off, tell Claude and the numbers get fixed.",
    steps: [
      "In a map (item level 75 or more), switch Rares for gold on: the switch on Home, or Alt+G in game.",
      "Pick up a few of the rares it shows, and one or two big ones it doesn't (a two-hand mace, a sceptre).",
      "At the vendor, identify them (the vendor does the whole bag in one click), put each one in the sell window and write down the gold it offers.",
      "Our guesses for item level 75-82, identified: any rare ring about 1,250-1,300 · amulet about 1,650-1,800 · Fine Belt about 1,350-1,500 · Ritual Dagger about 3,000 · Assassin Garb about 3,750-4,000 · Ancestral Tiara about 2,400-2,500 · Emerald jewel about 1,600 · Ruination Maul about 3,800 (8 squares, so it doesn't make the cut) · sceptres about 700-800.",
      "Mods change it a lot: a single item can be 30% above or below the guess. What matters is whether the average is close.",
    ],
    fields: ["Item (base)", "Item level", "Gold offered", "Our guess"],
  },
  {
    id: "gold-rares-switch", group: "Rares for gold (PoE 2)", added: "17 Dec", icon: "https://web.poecdn.com/image/Art/2DItems/Currency/Ruthless/CoinPileTier3.png",
    title: "Alt+G turns Rares for gold on and off in game",
    why: "One key should switch it on, load the filter and say so at the top of the screen. Press it again and those rares hide again.",
    steps: [
      "In a map, press Alt+G. A small note at the top of the screen should say \"Rares for gold: ON · filter reloaded\", and the game's chat shows the filter loading.",
      "Rares that sell well (rings, amulets, newest daggers, body armours) now drop with a gold label and a small yellow circle on the minimap.",
      "Rares NeverSink already showed keep his look. Big low-value ones (two-hand maces, sceptres) stay hidden.",
      "Press Alt+G again: the note says off, and those extra rares are hidden again.",
    ],
    fields: ["Note showed?", "Gold-label rares seen", "Turned off again?"],
  },
  {
    id: "pure-eclipse", group: "Rage or Eclipse (poison Assassin)", added: "16 Dec", icon: IRE,
    title: "Pure Eclipse: no Rage, Shades and Darkness instead",
    why: "Rage and Darkness share one space (poe2db: gaining one pushes the other out), so it's Rage OR Eclipse, not both. 352 poison Assassins on the ladder run Eclipse. Eclipse itself can't run forever: the drain doubles every second, so one press lasts about 5½ seconds at 50 Darkness and about 6¼ at 100. 'Perma Eclipse' means refilling Glory fast and pressing it again. They do it with Glorious Carnage on Eclipse (Glory on every kill, so maps feel endless) and Darkness gain: Grim Bargain (3 a second after a crit), Dark Fortune (3 a second), Blade of Night remnants (3 each) and Conceal. MasterT's trick (16 Dec video): the Winter's Bite dagger freezes a full-life boss and impales it 5 times a hit, and every impale on an Engulfed enemy gives 1 Darkness, so Glory fills almost at once at the start of a fight. Winter's Bite only deals cold damage, so it can't poison: for you it would only be a Glory filler on weapon set 2. What decides it is how long a boss fight goes between Eclipses. The big find (16 Dec): Meginord's Girdle makes Glory refill in about 7 seconds instead of 17-33.",
    steps: [
      "Take Inner Rage off Viper Strike (Tacati's Ire does nothing without Rage, so swap it for Deadly Poison II or Swift Affliction II).",
      "Put Glorious Carnage on Eclipse and Conceal on Shroud. Keep Blade of Night.",
      "Wear Meginord's Girdle (about 1 exalt) and drink a life flask every 3-4 seconds: while you've used one in the last 4 seconds, it fills Glory 10-12 a second. With Dark Fortune (3 a second) that's about 7 seconds to full Glory, against about 6 seconds of Eclipse.",
      "Try pressing Eclipse again the moment it ends, even with 0 Darkness: if it still runs its 3 free seconds, it can chain almost nonstop.",
      "Before the boss: make Shades (Shroud, Into the Shadows) so they're up when you press Eclipse.",
      "Press Eclipse the moment Glory is full and hit with Viper Strike. Press it again every time Glory refills.",
      "Record with OBS. Count how many seconds Eclipse is on and off across the whole fight.",
      "Compare with Zekoa on Rage only: 9.5 seconds.",
    ],
    fields: ["Boss", "Time to kill (s)", "Seconds to first Eclipse", "Eclipse lasted (s)", "Seconds until Glory full again", "Eclipse presses in the fight", "Belt on? (Meginord's)", "Recast at 0 Darkness worked?", "Peak Shades", "Peak Necrotic stacks", "Peak Wither stacks"],
  },
  {
    id: "heavy-swing", group: "Rage or Eclipse (poison Assassin)", added: "16 Dec", icon: IRE,
    title: "Heavy Swing or Ancestral Call on Viper Strike?",
    why: "Spud the King (16 Dec): Ancestral Call's copies hit at half power, so their poisons are weak and bosses die slower. Heavy Swing (35% more physical, 10% slower attacks) took his off-hand poison from 33k to 42k. DarthMicrotransaction calls Ancestral Call a must for clearing. Check both on your character.",
    steps: [
      "Viper Strike with Ancestral Call: hover the skill and note the poison damage, then kill the same map boss and time it.",
      "Swap Ancestral Call for Heavy Swing: note the poison damage again and kill the same kind of boss.",
      "Do a few maps with each and note which clears more comfortably.",
    ],
    fields: ["Poison damage with Ancestral Call", "Poison damage with Heavy Swing", "Boss kill (s) Ancestral Call", "Boss kill (s) Heavy Swing", "Which clears better?"],
  },
  {
    id: "blade-vortex", group: "Rage or Eclipse (poison Assassin)", added: "17 Dec", icon: IRE,
    title: "Try the Blade Vortex version (Ky's Pathfinder idea)",
    why: "Ky's poison Blade Vortex: blades pulled out of poisoned enemies poison with 500% more magnitude, and Viper's Bite turns all the poisons Necrotic so they stack on bosses. It's all gems, so it works on Assassin. 114 Assassins on the ladder already use Blade Vortex. Try it before you respec for good.",
    steps: [
      "Note your current boss kill time and poison damage with Viper Strike first.",
      "Put Blade Vortex on set 1 with Excision, Durability II, Deadly Poison II, Tacati's Ire and Escalating Poison (Ky uses Magnified Area II, but he has Pathfinder's double poison limit and you don't).",
      "Put Viper's Bite on set 2. Use Ethereal Knives to impale (or Ravenous Swarm + Impale so you don't need to press it).",
      "In a map, poison one enemy, then channel Blade Vortex near impaled enemies: the blades should start poisoning on their own.",
      "On a map boss, hold Viper's Bite and watch the Necrotic poison count. Time the kill.",
    ],
    fields: ["Boss kill (s) Viper Strike", "Boss kill (s) Blade Vortex", "Most Necrotic poisons seen", "Mana OK?", "Which feels better to play?"],
  },
  {
    id: "stealth-es", group: "Rage or Eclipse (poison Assassin)", added: "16 Dec",
    title: "Tanky: Energy Shield refills straight after a hit (Stealth trick)",
    why: "UncoveringExile (16 Dec video): Teachings of the Brotherhood takes 1 second off the Energy Shield wait every time you enter Stealth. Energy Shield normally waits 4 seconds after a hit before refilling. Into the Shadows puts you in Stealth when you're hit, and Shroud does it on every press, so the wait drops to almost nothing. In his video the Energy Shield starts refilling the instant he's hit. It only helps if you have a decent amount of Energy Shield.",
    steps: [
      "On the tree, take Oath of the Brotherhood, then Teachings of the Brotherhood in the hidden group it opens.",
      "Make sure you have Into the Shadows (Assassin ascendancy) and Shroud with two uses. Set Shroud to gem level 1 to save mana.",
      "Optional: Ghost Dance (30 Spirit) for instant Energy Shield back when you're hit.",
      "In a map, let a pack hit you. Watch the blue bar: does it start refilling straight away, or wait?",
      "Then press Shroud right after a hit and watch again.",
      "Note your Energy Shield and life numbers, and whether you feel tankier on a tier 15 boss.",
    ],
    fields: ["Max Energy Shield", "Max life", "Refills straight after a hit? (yes/no)", "With Shroud pressed? (yes/no)", "Mana problems gone with level 1 Shroud? (yes/no)", "Deaths in 5 maps before", "Deaths in 5 maps after"],
  },
  {
    id: "rage-then-eclipse", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec", icon: IRE,
    title: "Rage first, then Eclipse as a burst",
    why: "You pressed Eclipse halfway through a Rage fight and the damage jumped. Eclipse makes every hit count as spending your MAXIMUM Darkness, even when you have none left, and it always gets 3 free seconds before it starts draining. So after the opener (Darkness 0, Rage full), Eclipse should still give about 3 seconds where every hit is an Ambush with the full Darkness bonus (about 2% more per point), Blighted Blade's Wither and Shade copies, on top of your Rage. If that holds, the plan is Rage all the time plus Eclipse whenever Glory is full.",
    steps: [
      "Keep your Rage setup as it is (Inner Rage + Tacati's Ire on Viper Strike).",
      "On a map boss, do your normal opener first and get Rage to full.",
      "As soon as the Glory for Eclipse is full, press Eclipse, then keep hitting Viper Strike and Viper's Bite.",
      "Record with OBS. Watch whether Rage stays up while Eclipse runs, and how long Eclipse lasts.",
      "Compare with Zekoa on Rage only: 9.5 seconds, 3.5 seconds after Rage hit 40.",
    ],
    fields: ["Boss", "Time to kill (s)", "Rage when Eclipse pressed", "Eclipse lasted (s)", "Rage while Eclipse ran", "Shades when Eclipse pressed", "Seconds until Glory full again", "Peak Necrotic stacks", "Peak Wither stacks"],
  },
  {
    id: "rage-check", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec", icon: IRE,
    title: "First: do you get any Rage at all right now?",
    why: "Rage shows as text by your mana globe, under Darkness ('Rage x/30'). Path of Building (your own character, 15 Dec) says nothing in your build gives Rage. Tacati's Ire only speeds poison per Rage, so on its own it would do nothing. Inner Rage is what makes the Rage.",
    steps: [
      "Fight a pack or a boss for 10 seconds your normal way.",
      "Look for a Rage number or bar near your life globe.",
      "If it stays at 0, skip the Tacati's Ire-only test: go straight to the next one.",
    ],
    fields: ["Rage seen"],
  },
  {
    id: "eclipse-rage3", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec", icon: IRE,
    title: "Eclipse + Shades + Rage III (no Inner Rage): can you have both?",
    why: "Inner Rage spends your Darkness, and that ends Eclipse. Rage III gives 5 Rage on every melee hit with no Darkness, so Rage can fill while Eclipse keeps running. Your Shades then copy every Viper Strike (that's where your 37-38 Necrotic came from), and the Craving Slaughter passive adds 15 max Rage after you use Eclipse. Unknown: Rage and Darkness may share space, so gaining Rage could push Darkness out and still end Eclipse early.",
    steps: [
      "On Viper Strike, swap Inner Rage for Rage III. Keep Tacati's Ire.",
      "Build Glory and Darkness as you did on the Eclipse setup, then fight a tier 3 or 4 map boss: Eclipse, then Viper Strike and Viper's Bite.",
      "Watch the Darkness and Rage lines by the mana globe: does Rage climb while Darkness holds? Save the fight with OBS.",
      "Compare with Zekoa on the Rage setup: 9.5 seconds, full 40 Rage, 14 Necrotic.",
    ],
    fields: ["Boss", "Time to kill (s)", "Eclipse lasted (s)", "Rage reached", "Peak Shades", "Peak Necrotic stacks"],
  },
  {
    id: "eclipse-full-darkness", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec",
    title: "Cast Eclipse with full Darkness, before the opener",
    why: "In both your boss videos, Darkness was 0 when you cast Eclipse (your opener had just spent it), and Eclipse ends when Darkness runs out. So it probably lasted only 2 or 3 seconds. Cast with full Darkness, it should last much longer. With Inner Rage, every Eclipse hit 'counts as spending all your Darkness', which might mean lots of Rage.",
    steps: [
      "Darkness goes when your Stealth breaks, so build it and cast Eclipse inside one Stealth.",
      "Shroud in, then throw Ethereal Knives from Stealth. On Manassa your Darkness went 16, 25, 36, 46 in 1.5 seconds doing this.",
      "Still in Stealth with high Darkness, cast Eclipse, then Viper Strike and the rotation.",
      "Watch the Darkness and Rage lines by the mana globe. Save the fight with OBS.",
    ],
    fields: ["Setup", "Boss", "Eclipse lasted (s)", "Rage reached", "Peak Necrotic stacks", "Time to kill (s)"],
  },
  {
    id: "eclipse-vs-ire", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec", icon: IRE,
    title: "Eclipse as now vs Eclipse + Inner Rage and Tacati's Ire",
    why: "Inner Rage turns spent Darkness into Rage, and Tacati's Ire turns Rage into faster poison. Path of Building says 30 Rage with Tacati's Ire on Viper Strike gives about 73% more poison damage per second (5,500 to 9,500). But Rage pushes Darkness out, so Eclipse might end sooner. Only the game can tell.",
    steps: [
      "Pick one tanky boss you can repeat (same map, same map mods).",
      "Do 3 runs your normal way: opener, Ethereal Knives, Viper Strike, Viper's Bite, then Eclipse and the rotation.",
      "Put Inner Rage and Tacati's Ire on Viper Strike (take out Ancestral Call II and Swift Affliction II), then do 3 more runs.",
      "Save each fight with OBS (replay buffer) so Claude can go through it frame by frame.",
    ],
    fields: ["Setup", "Boss", "Time to kill (s)", "Peak Necrotic stacks", "Eclipse lasted (s)", "Rage reached", "Peak Shades"],
  },
  {
    id: "inner-rage", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec", icon: INNER,
    title: "Tacati's Ire on Viper's Bite or on Viper Strike?",
    why: "Top players put it on Viper's Bite. But in Path of Building, Viper's Bite makes no poison of its own, so the Ire there does nothing. On Viper Strike it does. In game, the Bite's supports might still reach the poisons it turns Necrotic. Only a test tells.",
    steps: ["Same boss as above, Inner Rage on Viper Strike both times.", "3 runs with Tacati's Ire on Viper Strike, 3 runs with it on Viper's Bite.", "Save the fights with OBS."],
    fields: ["Ire on", "Time to kill (s)", "Peak Necrotic stacks", "Eclipse lasted (s)"],
  },
  {
    id: "poison-count", group: "Rage or Eclipse (poison Assassin)", added: "15 Dec",
    title: "More poisons before Viper's Bite = more Necrotic stacks?",
    why: "Your idea: Necrotic poison has no stack limit, but Viper's Bite only converts the normal poisons on the target, and those have a limit. So raising how many normal poisons can sit on a target (Escalating Poison, the +1 poison coin) could be the biggest multiplier. Path of Building says your Viper Strike can keep only 2 normal poisons on a target right now (with Escalating Poison).",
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
    id: "shroud-reset", group: "Shroud and Stealth (poison Assassin)", added: "16 Dec",
    title: "Why Shroud comes back slowly after a kill",
    why: "16 Dec: your PC isn't the cause. 349 key presses (9 of them Q) all reached the game with no delay, even while the editor was rebuilding, and your connection is 15 ms. It's the game's rule: 'Killing an enemy resets this Skill's Cooldown if it has no uses available and you are not in Stealth' (poe2db). So kills while you're still hidden don't count, and with two uses, kills don't count until both are spent. On top of that, since the 12 Dec hotfix Shroud's own blast can't kill anything (GGG says that's temporary). Before that, the blast often killed the weak monsters by your old spot and gave you Shroud back at once. That's likely the crisp feeling you remember.",
    steps: [
      "Look at the Shroud button on your skill bar. If it shows a small 2, you have two uses (from the Energy Shield trick). Kills only bring it back once both are used.",
      "After Shrouding, open with Viper Strike, not Ethereal Knives. Knives don't break Stealth, so their kills don't count.",
      "Watch for this: when one Viper Strike from Stealth kills something outright, does Shroud come back, or only on the next kill?",
      "Do one map with Shroud on one use (take off whatever gives the second use) and one map with two. Which chains better?",
    ],
    fields: ["Uses on Shroud (1 or 2)", "One-hit kill from Stealth gives Shroud back? (yes/no)", "Chains better with 1 use or 2?", "Still feels delayed? (yes/no)"],
  },
  {
    id: "shroud-detection", group: "Shroud and Stealth (poison Assassin)", added: "15 Dec",
    title: "Smaller enemy detection circles after Shroud",
    why: "Blind shrinks enemy detection range a lot. Shroud only Blinds enemies near the Shade it leaves where you STARTED, not where you land. So Shrouding into a pack leaves them with big circles.",
    steps: [
      "Walk up next to a pack (don't sprint: sprinting gets you spotted straight away).",
      "Shroud from right beside or inside the pack, dashing out. Look at the circle size.",
      "Now Shroud from far away INTO a similar pack. Compare the circles.",
    ],
    fields: ["How you Shrouded", "Circles (small/medium/big)", "Spotted?"],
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
