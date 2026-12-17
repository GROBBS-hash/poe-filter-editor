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
  const later = (title: string, s: GuideStage | undefined, extra: Line[]) => { const f = from(s, extra, missing); return stage(title, null, null, f.notes, f); };
  const stages: GuideStage[] = [
    stage("1. Buy on your main", null, null, [
      head("Before you make the Ranger"),
      plain("On your main character, buy everything under Gear and put it in your stash: the Ranger is in the same league, so it can take it all at level 1."),
      plain("Wishlist → Ky's Blade Vortex Pathfinder has a Buy button for every piece, with the jewel mods filled in. About 2 divines without the charm; well under 1 divine with Wanderlust and Foxshade."),
      head("The six Tabula Rasa jewels (Emeralds, no level needed)"),
      plain("Three speed jewels: 1-2% movement speed plus two of poison magnitude, ailment magnitude, projectile damage, bow damage, attack speed."),
      plain("Three damage jewels: poison and ailment magnitude first, then projectile or bow damage, then attack speed or 'damaging ailments deal damage faster'."),
      plain("Also buy the gems under Gems as uncut gems if you have spares: the first ones to cut are Poisonburst Arrow and its supports."),
    ], { gear: TWINK_GEAR, gems: twinkGems, tree: tree(twink) }),
    stage("2. Level 1-9: twink start", 1, 9, [
      head("Do this"),
      plain("Make a Ranger. Take everything from the stash: Tabula Rasa with the six jewels, Seven-League Step (or Wanderlust at 11), Plaguefinger, the amulet, bow, quiver and rings."),
      plain("Cut Poisonburst Arrow and link Pierce III, Deadly Poison II, Escalating Poison and Swift Affliction II as soon as your level allows."),
      plain("Shoot Poisonburst Arrow into packs and keep moving: with Plaguefinger all your bow's flat damage feeds the poison."),
      said("Ky", "this twink setup is only for speed-levelling a second character, not a league starter."),
    ], { gear: TWINK_GEAR, gems: twinkGems, tree: tree(twink) }),
    stage("3. Level 10+: the campaign", 10, null, [
      head("Gear swaps on the way"),
      plain("Level 10: put on Goldrim (covers most of your resistances). Level 11: Wanderlust, if you didn't buy Seven-League Step."),
      plain("Add Toxic Growth and Vine Arrow when you can; Plague Bearer and Herald of Plague when you get Spirit in Act 3."),
      head("Pathfinder points (ascendancy trials)"),
      plain("1st (Act 2): Overwhelming Toxicity: twice as many poisons on each enemy. You also get Acidic Concoction: use it on bosses to turn the poisons Necrotic."),
      plain("2nd: Relentless Pursuit (slows don't affect you). 3rd: Running Assault (move fast while using skills). 4th: Enduring Elixirs (life flask keeps running)."),
      head("Keep up"),
      plain("Fire, cold and lightning resistance as you go (75% each at the end). Check vendors each act for a better bow and rings, and tick the quest rewards below."),
    ], { gear: TWINK_GEAR, gems: twinkGems, tree: tree(twink), searches }),
    later("4. Campaign done: save up", post, [
      head("From the bow to daggers"),
      plain("Keep the twink gear for now. Save a little currency and gather the 'Swap to Blade Vortex' list (next stage, and in the Wishlist)."),
    ]),
    later("5. Swap to Blade Vortex", swap, [
      head("Swap when you have all of these"),
      plain("Blade Vortex with 4+ sockets and 20% quality · two Cinquedea daggers with about 170-180 physical DPS · life gained on hit (Rune of Accumulation in the gloves) · Repulsion (buy on trade) in Blasphemy with Impale · about 600 Runic Ward from runeforging · Ravenous Swarm with Impale."),
    ]),
    later("6. Endgame", step2, [
      head("In this order"),
      plain("Ward body armour on a Sleek Jacket → Defiance of Destiny (~4 div) → Shavronne's Satchel (~14 ex) → mid dagger craft with a Bloodvial of Komaki (want Toxic Pustule; sell it if it lands Engulf in Darkness) → Heart of the Well."),
    ]),
  ];

  return {
    source: "own", url: KY_ROUTE_URL, title: "Ky's Pathfinder: twink route (ours)", author: "You", updated: new Date().toISOString(),
    game: "Poe2", cls: "Ranger", asc: "Pathfinder", read: GUIDE_READ, pob: null, rewards: base ? copy(base.rewards) : [],
    sources: ["Ky", "You"],
    notes: [{ title: "How this route works", lines: [
      said("You", "a second character, levelled as a twink: Poisonburst Arrow with bought gear through the campaign, then Ky's Blade Vortex build in maps."),
      said("Ky", "the campaign trees, the Blade Vortex gems, gear and trees, and the quest rewards come from his guide."),
      plain("The campaign stages have levels, so the levelling window (F8) and 'you're here' follow your character. The gear with Buy buttons is in Wishlist → Ky's Blade Vortex Pathfinder."),
    ] }],
    stages,
  };
}
