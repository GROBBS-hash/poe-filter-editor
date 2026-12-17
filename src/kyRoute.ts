/** Ky's poison Blade Vortex Pathfinder as a twink route (17 Dec 2026, "make a process from level 1 onwards easier, from the
 *  twink part onto the actual build"). One of our own guides (My build → Build guides): stages from "buy it on your main"
 *  through the twink campaign to Blade Vortex and endgame, with levels on the campaign stages so the levelling window (F8)
 *  and "you're here" follow the character. Trees, gems, gear and quest rewards come from Ky's own Mobalytics guide when it's
 *  saved; the twink gear and the jewels are ours (prices poe.ninja 17 Dec, 1 divine = about 214 exalted). */
import type { Guide, GuideGear, GuideGem, GuideSearch, GuideStage, GuideTree, Line } from "./mobaGuide";
import { GUIDE_READ } from "./mobaGuide";

export const KY_GUIDE_URL = "https://mobalytics.gg/poe-2/builds/acidic-concoction-pathfinder";
export const KY_ROUTE_URL = "own:ky-twink-pathfinder";
export const isKyGuide = (g: Guide) => g.source === "mobalytics" && g.url.includes("acidic-concoction-pathfinder");

const P2ART = "https://web.poecdn.com/gen/image/";
const P2DB = "https://cdn.poe2db.tw/image/Art/2DItems/";
const ICON = {
  tabula: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb2R5QXJtb3Vycy9VbmlxdWVzL1RhYnVsYVJhc2EiLCJ3IjoyLCJoIjozLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/8b21a046ec/TabulaRasa.png",
  seven: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL1NldmVuTGVhZ3VlU3RlcCIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/e9b4c7a81a/SevenLeagueStep.png",
  wanderlust: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9Cb290cy9VbmlxdWVzL1dhbmRlcmx1c3QiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/3a2a185e0f/Wanderlust.png",
  goldrim: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9IZWxtZXRzL1VuaXF1ZXMvR29sZHJpbSIsInciOjIsImgiOjIsInNjYWxlIjoxLCJyZWFsbSI6InBvZTIifV0/0e0b09916b/Goldrim.png",
  plaguefinger: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQXJtb3Vycy9HbG92ZXMvVW5pcXVlcy9QbGFndWVmaW5nZXIiLCJ3IjoyLCJoIjoyLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/f88ef1cca5/Plaguefinger.png",
  axe: P2ART + "WzI1LDE0LHsiZiI6IjJESXRlbXMvQ2hhcm1zL1VuaXF1ZXMvU2lsdmVyVW5pcXVlQ2hhcm0iLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwicmVhbG0iOiJwb2UyIn1d/b1ede8589d/SilverUniqueCharm.png",
  amulet: P2DB + "Amulets/Basetypes/BloodstoneAmulet.webp",
  bow: P2DB + "Weapons/TwoHandWeapons/Bows/Basetypes/Bow02.webp",
  quiver: P2DB + "Quivers/Basetypes/QuiverPrimed.webp",
  ring: P2DB + "Rings/Basetypes/RubyRing.webp",
  emerald: P2DB + "Jewels/EmeraldJewel.webp",
  wanderer: P2DB + "Armours/BodyArmours/Uniques/TheWanderer.webp",
  blackheart: P2DB + "Rings/Uniques/Blackheart.webp",
  braid: P2DB + "Belts/Uniques/MidnightBraid.webp",
};

const plain = (t: string, list = true): Line => ({ list, parts: [{ t }] });
const said = (who: string, what: string): Line => ({ list: true, parts: [{ t: `${who}: `, kind: "source" }, { t: what }] });
const head = (t: string): Line => ({ list: false, parts: [{ t: `${t}:` }] });
const gear = (slot: string, name: string, unique: boolean, mods: string[], icon: string | null): GuideGear => ({ slot, name, unique, mods, icon });
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** The twink's gear, the same for every campaign stage. */
const TWINK_GEAR: GuideGear[] = [
  gear("Body", "Tabula Rasa", true, ["Level 1", "6 jewel sockets: put the six Emeralds in", "~70 ex (Foxshade ~1 ex instead)"], ICON.tabula),
  gear("Boots", "Seven-League Step", true, ["40% movement speed from level 1", "~1 div (Wanderlust ~3 ex: 20%, level 11)"], ICON.seven),
  gear("Gloves", "Plaguefinger", true, ["20-30% chance to poison", "All hit damage counts for poison", "~7 ex"], ICON.plaguefinger),
  gear("Helmet", "Goldrim", true, ["Level 10", "+25-35% to all elemental resistances", "~60 ex"], ICON.goldrim),
  gear("Amulet", "Bloodstone Amulet", false, ["+2 to Level of all Projectile Skills"], ICON.amulet),
  gear("Weapon", "Shortbow", false, ["Attack speed", "Adds fire, cold, lightning or physical damage"], ICON.bow),
  gear("Quiver", "Primed Quiver", false, ["Adds elemental damage", "Attack speed"], ICON.quiver),
  gear("Rings", "Two rings", false, ["Adds flat damage", "Resistances"], ICON.ring),
  gear("Jewels", "6 Emeralds", false, ["3 with 1-2% movement speed + two damage mods", "3 with poison/ailment magnitude + projectile or bow damage"], ICON.emerald),
  gear("Rings (cheap option)", "Blackheart x2", true, ["Level 1", "Adds physical and chaos damage to attacks: more for Plaguefinger to poison with", "Redvile's twink rings"], ICON.blackheart),
  gear("Belt", "Midnight Braid", true, ["Level 1", "+10-15% to all elemental resistances", "1-3 charm slots"], ICON.braid),
  gear("Body (other option)", "The Wanderer", true, ["Level 1", "20% more experience (1% less every 5 levels)", "Redvile: 1% elemental resistance per waypoint you unlock", "No jewel sockets: take Tabula Rasa if damage is low"], ICON.wanderer),
  gear("Charm", "The Fall of the Axe (optional)", true, ["Onslaught while active", "~5 div: a luxury"], ICON.axe),
];

const gem = (skill: string, supports: string[], set: number | null = null): GuideGem => ({ skill, icon: null, supports, set });
const TWINK_GEMS: GuideGem[] = [
  gem("Poisonburst Arrow", ["Pierce III", "Deadly Poison II", "Escalating Poison", "Swift Affliction II"]),
  gem("Toxic Growth", ["Concentrated Area", "Deadly Poison II", "Escalating Poison", "Swift Affliction II"]),
  gem("Acidic Concoction", ["Prolonged Duration III", "Magnified Area II", "Rapid Attacks II"]),
  gem("Vine Arrow", ["Multishot II", "Swift Affliction II", "Prolonged Duration III"]),
  gem("Plague Bearer", []),
  gem("Herald of Plague", []),
];

const stage = (title: string, from: number | null, to: number | null, notes: Line[], o: Partial<GuideStage> = {}): GuideStage =>
  ({ title, from, to, notes, gear: [], gearNotes: [], gems: [], gemNotes: [], searches: [], tree: null, ...o });

/** "Ky's Pathfinder: twink route (ours)", from Ky's saved guide when there is one (its trees, gems, gear and quest rewards). */
export function makeKyRoute(base: Guide | undefined): Guide {
  const find = (re: RegExp) => base?.stages.find((s) => re.test(s.title));
  const twink = find(/twink/i), post = find(/post-campaign/i), swap = find(/bv swap/i), step2 = find(/bv step 2/i);
  const tree = (s: GuideStage | undefined): GuideTree | null => (s?.tree ? copy(s.tree) : null);
  // Ky's gems carry pictures; ours are used when his guide isn't saved.
  const twinkGems = twink?.gems.length ? copy(twink.gems) : TWINK_GEMS;
  // The vendor searches Ky gives in his campaign stages ("copy+paste vendor search").
  const searches: GuideSearch[] = [];
  for (const s of base?.stages ?? []) for (const q of s.searches) if (!searches.some((x) => x.text === q.text)) searches.push(q);
  const from = (s: GuideStage | undefined, extra: Line[], fallback: Line[]) => ({
    tree: tree(s), gems: s ? copy(s.gems) : [], gear: s ? copy(s.gear) : [], gearNotes: s ? copy(s.gearNotes) : [],
    gemNotes: s ? copy(s.gemNotes) : [], searches: s ? copy(s.searches) : [], notes: [...extra, ...(s ? copy(s.notes) : fallback)],
  });

  const missing = [plain("Add Ky's guide (My build → Build guides) to see his gems, gear and tree for this stage.")];
  const later = (title: string, s: GuideStage | undefined, extra: Line[], lv: number | null = null) => { const f = from(s, extra, missing); return stage(title, lv, null, f.notes, f); };
  // One stage per act: the twink gear, gems and tree, Ky's vendor searches, and what 1.0 guides say to do and skip.
  const act = (title: string, lo: number, hi: number | null, notes: Line[]) =>
    stage(title, lo, hi, notes, { gear: TWINK_GEAR, gems: twinkGems, tree: tree(twink), searches });
  const stages: GuideStage[] = [
    stage("1. Buy on your main", null, null, [
      head("Before you make the Ranger"),
      plain("On your main character, buy everything under Gear and put it in your stash: the Ranger is in the same league, so it can take it all at level 1."),
      plain("Wishlist → Ky's Blade Vortex Pathfinder has a Buy button for every piece, with the jewel mods filled in. About 2 divines without the charm; well under 1 divine with Wanderlust and Foxshade."),
      head("The six Tabula Rasa jewels (Emeralds, no level needed)"),
      plain("Three speed jewels: 1-2% movement speed plus two of poison magnitude, ailment magnitude, projectile damage, bow damage, attack speed."),
      plain("Three damage jewels: poison and ailment magnitude first, then projectile or bow damage, then attack speed or 'damaging ailments deal damage faster'."),
      plain("Also buy the gems under Gems as uncut gems if you have spares: the first ones to cut are Poisonburst Arrow and its supports. Have about 16 uncut support gems ready (Redvile)."),
      head("Cheap extras"),
      plain("Two Blackheart rings and a Midnight Braid belt (all level 1). Redvile wears The Wanderer instead of Tabula Rasa: 20% more experience and resistance from every waypoint, but no jewels. Pick one."),
      head("Game settings (once)"),
      plain("Always highlight items, screen shake off, a key for portals, and Lodestone's filter from the first zone. Hold Shift on character select to log straight into town."),
    ], { gear: TWINK_GEAR, gems: twinkGems, tree: tree(twink) }),
    act("2. Act 1 · level 1-13", 1, 13, [
      head("Start"),
      plain("Make a Ranger and put everything on from the stash. Cut Poisonburst Arrow and its supports (under Gems) as soon as your level allows. Shoot into packs and keep moving: with Plaguefinger your bow's flat damage feeds the poison."),
      plain("Level 10: Goldrim. Check vendors at levels 5 and 10 (the searches below), and buy a bigger life and mana flask each time a new one unlocks (levels 4 and 10)."),
      head("Worth doing (permanent rewards)"),
      plain("Clearfell: the Rotten Pack boss, Beira (+10% cold resistance) · Hunting Grounds: Crowbell (2 passive points) · Una's Lute (2 points) · Freythorn rituals and the King in the Mists (+30 Spirit) · Candlemass (+20 life)."),
      head("Skip"),
      plain("Devourer, Brambleghast, the Rotten Druid and the Mud Burrow, unless they're on your way."),
      head("Faster"),
      plain("Run straight through the Riverbank; clear the Red Vale (good experience). One big town visit at the Manor Ramparts. Take a Thawing Charm for Count Geonor."),
      plain("Be level 13-14 for Count Geonor."),
    ]),
    act("3. Act 2 · level 14-28", 14, 28, [
      head("Pathfinder points"),
      plain("Trial of the Sekhemas: Overwhelming Toxicity (twice as many poisons on each enemy). You also get Acidic Concoction: throw it on bosses to turn the poisons Necrotic."),
      head("Worth doing"),
      plain("Kabala and the Sun Clan relic (an extra charm slot) · the Final Letter (2 points) · the Sisters of Garukhan shrine in the Spires of Deshar (+10% lightning resistance)."),
      head("Skip"),
      plain("The Ninth Treasure of Keth, Rootdredge and Narag."),
      head("Faster"),
      plain("Mawdun Mine: respawn at the checkpoint instead of riding the lift. Bone Pits: kill Iktab before Ekbab. Level 16: bigger flasks."),
      plain("Most runs fall behind here: be level 28-29 by the end. Behind? Reset the Dreadnought's last checkpoint and kill its blue packs again."),
      plain("If Poisonburst feels slow: Conquest Capped's 1.0 Ranger guide moves to Gas Arrow with Toxic Growth after this trial."),
    ]),
    act("4. Act 3 · level 29-41", 29, 41, [
      head("Pathfinder points"),
      plain("Trial of Chaos (from the Chimeral Wetlands): Relentless Pursuit (slows don't affect you)."),
      head("Worth doing"),
      plain("Azak Bog: Ignagduk (+30 Spirit: now run Plague Bearer and Herald of Plague) · Silverfist, then the Venom Crypts (the choice there is permanent) · the fire resistance reward (+10%) · the Sacrificial Heart (2 points) · the Jungle Ruins boss."),
      head("Skip"),
      plain("The Molten Vault is a timed damage check: leave it until later if your damage is low."),
      head("Faster"),
      plain("Temple of Kopec: open a portal to town as soon as Alva says 'Wait!' (skips the rest of the scene). Level 30: bigger flasks."),
      plain("Be about level 41 by the end."),
    ]),
    act("5. Act 4 · level 42-48", 42, 48, [
      head("Worth doing"),
      plain("Whakapanu Island first (it unlocks trading). The other islands in any order, Arastas and Ngakanu last. Shark Fin · the Prison statue (flask recovery) · Eye of Hinekora (+5% mana) · the three tattoos and the Halls of the Dead · Kedge Bay (2 points)."),
      head("Faster"),
      plain("Shrike Island: kill the Scourge and leave. Level 40: bigger flasks."),
      plain("Be about level 48 by the end."),
    ]),
    act("6. Act 5 · level 49-55", 49, 55, [
      head("Worth doing"),
      plain("The Grand Arena from the Plaza of Patrons (2 points) · the Den of Pleasure (2 points) · Dear Veronica (2 points) · the Blighted Crypt from the Hallowed Tombs (+40 Spirit, the act's only Spirit) · the +5% life reward (guides disagree where it is: Waterwheel or Cisterns)."),
      head("Skip"),
      plain("The Profane Colossus, Phanos, Caelus, Ursea, the Cisterns' secret rooms and the Gardens mini-boss."),
      head("Faster"),
      plain("The Slums have no waypoint: go through to the Cisterns in one go. Level 50: bigger flasks."),
      plain("Be level 54-55 by the end."),
    ]),
    act("7. Act 6 · level 56-64", 56, null, [
      head("Before you start"),
      plain("Act 6 gives no resistances or Spirit: get fire, cold and lightning to 75% from gear first."),
      head("Worth doing"),
      plain("Edge of Oblivion (two books of points) · Oriana (2 points) · then talk to Doryani at the Ziggurat Refuge for the last 2 points: people often miss these."),
      head("Faster"),
      plain("The three dreams (Asala, Doryani, Tavakai) go in any order. Take each dream's waypoint; after each boss, portal to town and waypoint to the next dream instead of walking back."),
      plain("Be at least level 58. The campaign ends around 64."),
    ]),
    later("8. Campaign done: save up", post, [
      head("From the bow to daggers"),
      plain("Keep the twink gear for now. Save a little currency and gather the 'Swap to Blade Vortex' list (next stage, and in the Wishlist)."),
      plain("Pathfinder points 3 and 4 come from the endgame trials: Running Assault (move fast while using skills), then Enduring Elixirs (the life flask keeps running)."),
    ], 65),
    later("9. Swap to Blade Vortex", swap, [
      head("Swap when you have all of these"),
      plain("Blade Vortex with 4+ sockets and 20% quality · two Cinquedea daggers with about 170-180 physical DPS · life gained on hit (Rune of Accumulation in the gloves) · Repulsion (buy on trade) in Blasphemy with Impale · about 600 Runic Ward from runeforging · Ravenous Swarm with Impale."),
    ]),
    later("10. Endgame", step2, [
      head("In this order"),
      plain("Ward body armour on a Sleek Jacket → Defiance of Destiny (~4 div) → Shavronne's Satchel (~14 ex) → mid dagger craft with a Bloodvial of Komaki (want Toxic Pustule; sell it if it lands Engulf in Darkness) → Heart of the Well."),
    ]),
  ];

  return {
    source: "own", url: KY_ROUTE_URL, title: "Ky's Pathfinder: twink route (ours)", author: "You", updated: new Date().toISOString(),
    game: "Poe2", cls: "Ranger", asc: "Pathfinder", read: GUIDE_READ, pob: null, rewards: base ? copy(base.rewards) : [],
    sources: ["Ky", "You"],
    notes: [{ title: "Speed rules for the whole campaign", lines: [
      plain("Sprint between fights: hold the dodge key and the roll turns into a run (a skill or bumping into something stops it)."),
      plain("Run through empty zones, clear the busy ones. Don't walk back for a side boss: rewards don't go away, and you can come back later."),
      plain("One town trip per act, or when a new flask, bow or boots tier unlocks. Ctrl+click the Hooded One to identify everything; only rares are worth it."),
      plain("Click a checkpoint to jump to any other checkpoint in that zone. Respawning at a checkpoint resets the zone (skips scenes, moves lost quest items). Ctrl+click a door for a fresh copy of the zone."),
      plain("Stay near the area level: more than 3 levels under (4 from level 16, 5 from level 32) costs experience. Dying in the campaign costs no experience."),
      plain("League battles (Conquerors): open the supply caches you pass, don't go out of your way. Skip the Blood Basin quests (no reward)."),
      plain("From 1.0 guides dated 11-17 Dec (Conquest Capped, Maxroll, insanebuild, Redvile), checked against each other but not tested in game."),
    ] }, { title: "How this route works", lines: [
      said("You", "a second character, levelled as a twink: Poisonburst Arrow with bought gear through the campaign, then Ky's Blade Vortex build in maps."),
      said("Ky", "the campaign trees, the Blade Vortex gems, gear and trees, and the quest rewards come from his guide."),
      plain("The campaign stages have levels, so the levelling window (F8) and 'you're here' follow your character. The gear with Buy buttons is in Wishlist → Ky's Blade Vortex Pathfinder."),
    ] }],
    stages,
  };
}
