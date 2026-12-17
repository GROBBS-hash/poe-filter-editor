// Builds core/data/levelling_poe2.json (the levelling window's PoE 2 campaign route) from Exile UI's PoE 2 leveling
// guide (Lailloken/Exile-UI, MIT: data/english/[leveltracker] default guide 2.json + areas 2.json).
//
//   node tools/build_levelling_poe2.mjs <guide 2.json> <areas 2.json>
//
// Last built from Exile UI commit 1c315bb (16 Dec 2026: Acts 1-6). The files are at
//   https://raw.githubusercontent.com/Lailloken/Exile-UI/<commit>/data/english/%5Bleveltracker%5D%20default%20guide%202.json
//   https://raw.githubusercontent.com/Lailloken/Exile-UI/<commit>/data/english/%5Bleveltracker%5D%20areas%202.json
//
// Same shape as levelling.json (PoE 1, from exile-leveling): areas, steps with (kind, value) parts and hint subs.
// Exile UI's lines are terse notes for its small window, full of icons, e.g.
//   "optional: (img:trans) (color:cc99ff)league || (img:skill) in (img:checkpoint) (color:cc99ff)campfire"
//   "kill (img:checkpoint) beira || enter areaidg1_4 ;; the grelwood"
// `render` turns them into plain English ("Optional: Orb of Transmutation from the league mechanic · skill gem in the
// campfire", "Kill Beira, then enter The Grelwood"). What the markup means:
//   (img:quest_2) name    talk to that NPC (or use that quest object)
//   (img:checkpoint) x    x is by a checkpoint (we drop the icon; alone it is "the checkpoint")
//   (img:skill) …         loot: a skill gem, an Exalted Orb… (LOOT below); "x league" = from the league mechanic
//   arena:name            the boss in that arena; "kill name" names a boss too (both become red "kill" parts)
//   (color:…)word         a highlighted landmark or monster (cc99ff, aqua…): not a name, so it gets "the"
//   (quest:x) / (quest:(x)) a quest item; "(x)" after a kill is what it drops ("for the x")
//   areaid<id> ;; name    a zone; the last one on a line is where the step takes you
//   ||                    next thing to do (", then" before a verb, else " · ")
// Line prefixes: "optional:", "leaguestart:" (league start only), "twinkrun:" (speedruns with twinked gear: left out).
// Lines too odd for the rules have a hand-written version in OVERRIDE. `cargo test` checks the result reads cleanly
// (journey.rs: poe2_route_reads_as_plain_english), so a new guide with new markup shows up there.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [guideFile, areasFile] = process.argv.slice(2);
if (!guideFile || !areasFile) { console.error("usage: node tools/build_levelling_poe2.mjs <guide 2.json> <areas 2.json>"); process.exit(1); }
const guide = JSON.parse(fs.readFileSync(guideFile, "utf8"));
const areasRaw = JSON.parse(fs.readFileSync(areasFile, "utf8"));

const title = (s) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Of|The|To|In|And)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase())
  // Exile UI shortens a few for its small window, and its title case gives "Traitor'S".
  .replace(/\bEncamp\.$/, "Encampment").replace(/^Ard\. /, "Ardura ").replace(/'S\b/g, "'s");
// The guide writes zones out in full after ";;" ("areaidg1_7 ;; cemetery of the eternals"); its areas file shortens
// some ("cemetery of eternals", "manor ramp."). Use the guide's name where the areas file's is a short form of it.
const guideNames = {};
for (const l of guide.flat(2).flatMap((e) => typeof e === "string" ? [e] : e.lines ?? [])) {
  for (const m of l.matchAll(/;;\s*([^|,]+?)\s*(?=\|\||,|$)/g)) {
    const id = [...l.slice(0, m.index).matchAll(/areaid(\w+)/g)].at(-1)?.[1].toLowerCase();
    if (id && m[1].length > (guideNames[id] ?? "").length) guideNames[id] = m[1];
  }
}
const noThe = (n) => n.replace(/\bthe /g, "");
const areas = {};
areasRaw.forEach((list, i) => {
  for (const a of list) {
    const id = a.id.toLowerCase(), g = guideNames[id];
    const full = g && (/\.$/.test(a.name) || noThe(g) === noThe(a.name)) ? g : a.name;
    const lvl = Math.round(Number(a.lvl ?? String(a.recommendation ?? "").split("|")[0])) || 0;
    areas[id] = { n: title(full), a: i + 1, l: lvl, t: a.id.includes("town") };
  }
});

// ---------- turning a guide line into plain English ----------

// Markers while a line is being rewritten (private-use characters, never in the guide).
const Z0 = "\u0001", Z1 = "\u0002"; // zone: Z0 <index into zones> Z1
const B0 = "\u0003", B1 = "\u0004"; // boss: B0 <index into bosses> B1
const HL = "\uE000"; // the next word was highlighted (a landmark or monster, not a name)
const NPC = "\uE010"; // (img:quest_2)
const CP = "\uE011"; // (img:checkpoint)
const LT = "\uE020"; // the next words are loot (they take "a"/"an")
const QI = "\uE021"; // the next word is a quest item (it takes "the")

const LOOT = {
  trans: "Orb of Transmutation", aug: "Orb of Augmentation", exa: "Exalted Orb", regal: "Regal Orb", alch: "Orb of Alchemy",
  jeweller: "Jeweller's Orb", artificer: "Artificer's Orb", gcp: "Gemcutter's Prism", rune: "rune", "b-rune": "rune",
  skill: "skill gem", skill2: "skill gem", support: "support gem", support2: "support gem", spirit: "spirit gem", spirit2: "spirit gem",
  ring: "ring", flasks: "flasks",
};
// Compass directions (a number pad: 7 = top left); 0 = the far end.
const DIRS = { 0: "at the far", 1: "south-west", 2: "south", 3: "south-east", 4: "west", 6: "east", 7: "north-west", 8: "north", 9: "north-east" };
// People you talk to (the guide puts the quest icon in front of them).
const PEOPLE = new Set(["renly", "una", "risu", "zarka", "asala", "halani", "oswald", "servi", "alva", "doryani", "makoru", "matiki", "dannig",
  "tujen", "freya", "rog", "ruhaki", "kaimana", "navali", "farrow", "lorandis", "tavakai", "hooded_one", "finn", "leitis", "elwynian", "cedrus",
  "essie", "innocence", "shambrin", "cassius"]);
// Arena bosses that read better with "the" (the rest are names: Balbala, Kabala, Tor Gul…).
const ARENA = { devourer: "the Devourer", bramble: "the Bramble boss", rotten_druid: "the Rotten Druid", boss_ritual: "the boss ritual",
  beast: "the Beast", vermin_lord: "the Vermin Lord" };
// Kill targets that are "the …".
const THE_BOSS = new Set(["executioner", "crowbell", "chimera", "prisoner", "scourge", "shark", "queen_of_filth"]);
// Quest items that are people (no "the").
const QUEST_NAMES = new Set(["veronica", "dekhara"]);
const VERB = /^(enter|reach|kill|defeat|find|follow|use|portal|waypoint|talk|sail|take|travel|leave|activate|open|get|go|touch|summon|free|pick|clear|break|survive|complete)\b/;
// Exile UI's short forms.
const ABBR = [
  [/\batk weaps?\b/g, "attack weapons"], [/\batk weapon/g, "attack weapon"], [/\bspell weap\b/g, "spell weapon"],
  [/\banc\. /g, "ancient "], [/\bforg\. /g, "forgotten "], [/\belem\. /g, "elemental "], [/\born\. /g, "ornate "], [/\bflaunt\. /g, "flaunted "],
  [/\bgemcut\.\.\./g, "gemcutter's…"], [/\bdmg\b/g, "damage"], [/\bopt\. /g, "optional "], [/\bqual\b/g, "quality"], [/\brng\b/g, "random"],
  [/\bgens\./g, "generators"], [/\bele-res\b/g, "elemental resistance"], [/\ball-res amu\b/g, "all-resistance amulet"], [/\bamu\b/g, "amulet"],
  [/\bblood sacr\b/g, "blood sacrifice"], [/\bnpc\b/g, "NPC"], [/\(t3\)/g, "(tier 3)"], [/\+max hp\b/g, "+max life"], [/\bfire res\b/g, "fire resistance"],
  [/\besc: respawn\b/g, "press Esc and respawn"], [/\besc: char select\.?/g, "press Esc and go to character select"],
  [/\bside-paths?\b/g, (m) => m.replace("-", " ")], [/\bside-areas?\b/g, (m) => m.replace("-", " ")], [/\bcenter-tile\b/g, "centre tile"],
  [/\bcenter\b/g, "centre"], [/\bresist\b/g, "resistance"], [/\bchaos from\b/g, "Chaos Orb from"], [/\bvaal orb\b/g, "Vaal Orb"],
  [/\bchance shard\b/g, "Chance Shard"], [/\.\.\./g, "…"], [/\s&\s/g, " and "], [/\s\+\s/g, " and "],
];

// Lines the rules can't word well, written out by hand (guide markup is still understood here). Keyed by the raw line.
const OVERRIDE = {
  "(color:ff00ff)follow_2: glow-roots for (img:waypoint) ,": "two paths: follow the glow-roots to the (img:waypoint)",
  "(hint)_ (color:aqua)mushrooms: get (img:checkpoint) to areaidg1_6 ;; the grim tangle": "(hint)_ the mushrooms lead to the checkpoint by areaidg1_6",
  "optional: flasks + (img:support) <witch> in (img:checkpoint) (color:cc99ff)hut": "optional: flasks + (img:support) in the witch's hut",
  "optional: (img:support) <knight> in (img:checkpoint) (color:cc99ff)treasure": "optional: (img:support) in the knight's treasure",
  "optional: (img:exa) (color:cc99ff)league || (img:support) <dryad>": "optional: (img:exa) (color:cc99ff)league || (img:support) from the dryad",
  "(img:quest_2) una: (quest:hooded_one)": "talk to Una about the Hooded One",
  "(color:ff00ff)2_tasks along the edge:": "2 tasks along the edge of the zone:",
  "(quest:ascend) (color:ff00ff)early?": "if you're ascending early:",
  "(img:quest_2) zarka: (img:skill) || (quest:ascend) (color:ff00ff)early?:": "(img:quest_2) zarka: (img:skill) · if you're ascending early:",
  "(quest:ascend) (color:ff00ff)late?: find (img:checkpoint) (color:cc99ff)corpses": "if you're ascending late: find the corpses",
  "(quest:ascend) (color:ff00ff)late?: (img:quest_2) zarka": "if you're ascending late: talk to Zarka",
  "(quest:ascension): (img:waypoint) to areaidg3_10_airlock ;; temple of chaos": "for your ascension: (img:waypoint) to areaidg3_10_airlock",
  "follow (img:checkpoint) (color:cc99ff)-edge and (color:ff00ff)kill_2:": "follow the edge past the checkpoints and kill 2:",
  "(color:ff00ff)kill_2 (sand part): (color:cc99ff)serpents (quest:(relic))": "kill 2 in the sand part: serpents drop a relic",
  "find (img:quest_2) (quest:dekhara) near towers": "find Dekhara near the towers",
  "(img:quest_2) (color:cc99ff)sound_the_horn in front": "sound the horn in front",
  "(hint)__ portal = less town-walking": "(hint)_ a portal means less walking in town",
  "(img:quest_2) (color:lime)buff: (img:checkpoint) (color:cc99ff)silent_hall (edge)": "get the buff in the silent hall (edge)",
  "(img:quest_2) totem || kill omniphobia": "use the totem, then kill omniphobia",
  "(hint)__ (img:quest_2) totems: turn in (quest:tattoos)": "(hint)_ turn in the tattoos at the totems",
  "(img:quest_2) navali: (quest:tattoo_of_hinekora)": "talk to Navali for the Tattoo of Hinekora",
  "(img:quest_2) lorandis: follow & leave": "talk to Lorandis, follow him and leave",
  "optional: (color:cc99ff)abyssal depths": "optional: the Abyssal Depths",
  "(color:cc99ff)league: greater (img:jeweller)": "Greater Jeweller's Orb from the league mechanic",
  "optional: 1 full gear-set: (img:checkpoint) (color:cc99ff)cassius": "optional: a full gear set from Cassius",
  "(img:quest_2) sarcoph... || (img:quest_2) innocence": "use the sarcophagus, then talk to Innocence",
  "(img:quest_2) lumerius's loot": "pick up Lumerius's loot",
  "(img:quest_2) the beast's loot || (img:quest_2) doryani": "pick up the Beast's loot, then talk to Doryani",
  "(hint)_ - search (img:6), (img:0), (img:2) of the (img:waypoint)": "(hint)_ search east, south and at the far side of the (img:waypoint)",
  "(hint)_ - save (img:quest_2) asala, (img:quest_2) doryani, (img:quest_2) tavakai": "(hint)_ save Asala, Doryani and Tavakai",
  "(hint)_ - (color:red)wait_for_quest: talk to asala...": "(hint)_ wait for the quest to update, then talk to Asala",
  "(hint)_ - (img:arena) (color:white)+ (img:waypoint) roughly point there": "(hint)_ the arena and the waypoint roughly point there",
  "optional: (color:dd8000)jewelry in (color:cc99ff)statue_puzzle": "optional: jewelry from the statue puzzle",
  "(color:ff00ff)find_2 (img:arena) side-areas (edge)": "find 2 side areas (edge)",
  "(hint)_ - enter (img:arena) side-area_2": "(hint)_ clear side area 2",
  "(hint)_ - (img:in-out2) side-area_1 for (img:waypoint)": "(hint)_ side area 1 has the (img:waypoint)",
  "optional: 3 (img:arena) doors with rng loot": "optional: 3 doors with random loot",
  "(color:ff00ff)2_tasks: activate & kill": "2 tasks, activate and kill:",
  "(color:cc00ff)2_tasks: find + kill": "2 tasks, find and kill:",
  "(img:quest_2) halani: (quest:cinder), (img:quest_2) halani: (quest:essence)": "talk to Halani twice: for the cinder, then the essence",
  "(hint)__ (color:cc99ff)hyenas (quest:(relic)) || arena:ekbab (quest:(tusks))": "(hint)_ the hyenas (relic) and arena:ekbab (tusks)",
  "optional: (color:dd8000)item: (color:cc99ff)league || rib: (color:cc99ff)abyss": "optional: item from the league mechanic · rib from the Abyss",
  "find (quest:core): (color:cc99ff)altar || (quest:2_cores) for:": "find the core at the altar, then 2 more cores for:",
  "(hint)__ (img:spirit2): (color:cc99ff)waterfall between test 2+3": "(hint)_ spirit gem: by the waterfall between tests 2 and 3",
  "(img:quest_2) doryani || (img:quest_2) alva: (color:cc99ff)travel_to...": "talk to Doryani, then to Alva and pick \"Travel to…\"",
  "(img:quest_2) hooded one: (color:cc99ff)follow_the...": "talk to the Hooded One and pick \"Follow the…\"",
  "(img:quest_2) makoru (ship): (color:cc99ff)travel_to...": "talk to Makoru at the ship and pick \"Travel to…\"",
  "(hint)__ plan b: next zone (color:cc99ff)(2nd_half)": "(hint)_ plan B: the next zone (second half)",
  "(hint)__ (color:aqua)search_in_y-shape_from_plaza": "(hint)_ search in a Y shape from the plaza",
  "(hint)_ - (img:checkpoint) (color:cc99ff)sisters_statue: g-pattern": "(hint)_ the sisters' statue: walk a G-shaped path",
  "(hint)__ greater body + mind": "(hint)_ greater runes of body and mind",
  "(hint)_ - element = (color:cc99ff)last golem kill": "(hint)_ its element is that of the last golem you killed",
  "(hint)_ - (color:red)fire / (color:yellow)light resist + mods": "(hint)_ fire or lightning resistance and mods",
  "optional: dmg issues?: (img:waypoint) to (color:fec076)town (img:town2)": "optional: damage issues? Take a waypoint to town",
  "(hint)__ (quest:book): give (quest:letter) to (color:cc99ff)shambrin": "(hint)_ for the book: give the letter to Shambrin",
  "(quest:book): give (quest:letter) to (color:cc99ff)shambrin": "for the book: give the letter to Shambrin",
  "(hint)__ follow (color:aqua)parchment to (img:checkpoint) arena:balbala": "(hint)_ follow the parchment to arena:balbala",
  "(img:quest_2) (color:red)matiki || ship: areaidg4_2_1 ;; kedge bay": "talk to Matiki, then ship: areaidg4_2_1",
  "zone is a (color:cc99ff)large_spiral:": "the zone is a large spiral:",
  "zone is a (color:cc99ff)spiral, reach end:": "the zone is a spiral, reach the end:",
  "(hint)_ - (color:ff8000)skippable_for_later if preferred": "(hint)_ can be left for later if you prefer",
  "(hint)__ (color:ff8000)build-dependent: can be done later": "(hint)_ depends on your build: can be done later",
  "(hint)_ - (img:checkpoint) (color:cc99ff)camp npc can reveal it": "(hint)_ the NPC at the camp can reveal it",
  // Hints split over two lines: said in one ("" drops a line).
  "(hint)__ skip (img:arena) areaidg5_4 if ;; den of pleasure": "(hint)_ skip areaidg5_4 if you find it along the way",
  "(hint)__ you find it along the way": "",
  "(hint)__ check (color:cc99ff)quest-log for": "(hint)_ check the quest log for more people to talk to",
  "(hint)__ additional (img:quest_2) interactions": "",
  "(hint)__ (color:cc99ff)npc reveals the gem's": "(hint)_ an NPC there reveals where the gem is in areaidg5_3_1",
  "(hint)__ location in areaidg5_3_1 ;; the cisterns": "",
  "(hint)__ (color:cc99ff)side-paths with (img:checkpoint) lead to": "(hint)_ side paths with checkpoints lead to optional areas (dead ends)",
  "(hint)__ optional areas (dead ends)": "",
  "(hint)__ (color:cc99ff)esc:_respawn (opt. intro skip)": "(hint)_ press Esc and respawn to skip the intro (optional)",
  "(hint)__ rough zone-layout:": "(hint)_ rough layout: mazes connected by bridges",
  "(hint)__ mazes connected by bridges": "",
  "(hint)__ (color:cc99ff)esc:_respawn when quest says": "(hint)_ optional skip: press Esc and respawn when the quest says \"Speak to the…\"",
  "(hint)__ \"speak to the...\" (opt. skip)": "",
  "(hint)_ - (img:quest_2) oswald: (img:skill2), (img:artificer), (quest:forge_bench)": "(hint)_ then talk to Oswald for a skill gem, an Artificer's Orb and the forge bench",
  "(img:waypoint) to areaidg3_9: arena:mektul ;; the molten vault": "(img:waypoint) to areaidg3_9 and kill arena:mektul",
  "(hint)__ then kill ursea: greater (img:jeweller)": "(hint)_ then kill ursea for a Greater Jeweller's Orb",
  "optional: currency: (img:checkpoint) (color:cc99ff)orn._reserves": "optional: currency in the ornate reserves",
  "(img:in-out2) lightless_passage: (img:waypoint)": "pop into Lightless Passage for the (img:waypoint)",
  "(quest:buff): +30% flask recovery": "get the +30% flask recovery buff:",
  "(hint)__ (color:aqua)spear-lines point to bone passage": "(hint)_ spear lines point to the bone passage",
  "(hint)_ - 1st corridor shows direction": "(hint)_ the first corridor shows the way",
  "(hint)__ check cracks around center": "(hint)_ check the cracks around the centre",
  "(hint)__ war-cry sound leads to her": "(hint)_ follow the sound of her war cry",
  "(hint)__ follow cracks in ground": "(hint)_ follow the cracks in the ground",
  "(color:ff00ff)find_2: (img:quest_2) (quest:map) + (img:quest_2) (quest:fin)": "find 2 things: the map and the fin",
  "follow road: (img:checkpoint) (color:cc99ff)workshop": "follow the road to the workshop",
  "(hint)__ get (quest:tools) + <chest>: (img:artificer) + (img:b-rune)": "(hint)_ get the tools, and from the chest an (img:artificer) and a (img:b-rune)",
  "(hint)__ give to (img:quest_2) rog in areaidg4_town ;; kingsmarch": "(hint)_ give it to Rog in areaidg4_town",
  "optional: <all-res_amu>: (img:checkpoint) (color:cc99ff)clam (quest:(pearl))": "optional: all-resistance amulet: get the pearl from the clam",
  "optional: (img:quest_2) ruhaki (vendor): <atk_weapons>": "optional: Ruhaki (vendor) sells attack weapons",
  "optional: (img:quest_2) kaimana (vendor): <jewelry>": "optional: Kaimana (vendor) sells jewelry",
  "(img:quest_2) doryani: (quest:cut-scene)": "talk to Doryani (cut-scene)",
  "enter the site: (quest:cut-scene)": "enter the site (cut-scene)",
  "enter (img:arena) deserted_post": "enter the Deserted Post",
  "complete 3 (img:checkpoint) (color:cc99ff)tests: (quest:tattoos)": "complete 3 tests for the tattoos",
  "find (img:arena) heart_of_keth: kill azarian": "find the Heart of Keth: kill azarian",
  "find (img:arena) arena below: (img:quest_2) essie": "find the arena below: talk to Essie",
  "(hint)_ - (img:quest_2) (color:cc99ff)flame_ritual points there": "(hint)_ the flame ritual points there",
  "follow (color:cc99ff)stairs: (img:checkpoint) intersection": "follow the stairs to the intersection",
  "road points to (img:checkpoint) (color:cc99ff)home: get (quest:lute)": "the road points to the home: get the (quest:lute)",
  "optional: (img:gcp) (color:cc99ff)league || (img:b-rune) (t3): (img:checkpoint) arena:beast": "optional: (img:gcp) (color:cc99ff)league || (img:b-rune) (t3) from arena:beast",
  "(hint)__ in (color:cc99ff)parts_2+3 of the zone": "(hint)_ in parts 2 and 3 of the zone",
  "areaidg_endgame_town ;; ziggurat refuge": "enter areaidg_endgame_town",
};

const words = (t) => t.replace(/_/g, " ");
/** "the_bloated_miller" → "the Bloated Miller", "tor_gul" → "Tor Gul". */
const name = (t) => words(t).split(" ").map((w, i) => (/^(of|the|and)$/.test(w) && (i > 0 || w === "the")) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const article = (t) => /^[aeiou]/i.test(t) ? "an" : "a";

/** One guide line → { text (markers in), zones, bosses }. */
function rewrite(raw) {
  let s = OVERRIDE[raw.trim()] ?? raw.trim();
  const zones = [], bosses = [];
  const boss = (n) => { bosses.push(n); return `${B0}${bosses.length - 1}${B1}`; };
  s = s.replace(/^\(hint\)_*\s*-?\s*/, "");
  let opt = false;
  s = s.replace(/^optional:\s*/i, () => { opt = true; return ""; });
  // Zones: drop Exile UI's "  ;; display name" notes, then mark the ids.
  s = s.replace(/\s*;;[^|,]*?(?=(\|\||,|$))/g, "");
  s = s.replace(/areaid(\w+)/g, (_, id) => { zones.push(id.toLowerCase()); return `${Z0}${zones.length - 1}${Z1}`; });
  s = s.replace(/hooded one/g, "hooded_one");
  // Item types in angle brackets: "<gloves>: (img:checkpoint) camp" = gloves in the camp.
  s = s.replace(/>:\s*\(img:checkpoint\)\s*(\(color:[^)]+\))?/g, "> in the ");
  s = s.replace(/<([^>]+)>/g, "$1");
  // Colours: red/orange/yellow only stress words; the rest highlight landmarks and monsters.
  s = s.replace(/\(color:([^)]+)\)/g, (_, c) => /^(red|yellow|ff8000|ff8111)$/i.test(c) ? "" : HL);
  // Quest items: "(quest:(book))" after a kill is what it drops.
  s = s.replace(/\s*\(quest:\(([^)]+)\)\)/g, (_, q) => ` for the ${q}`);
  s = s.replace(/^\(quest:book\):\s*/, "for the book, ");
  s = s.replace(/\(quest:((?:[^()]|\([^)]*\))+)\)/g, `${QI}$1`);
  // Pictures.
  s = s.replace(/\(img:in-out2?\)\s*([^:]+?)(?::|\s+for)\s*\(img:waypoint\)/g, "pop into $1 for the waypoint");
  s = s.replace(/\(img:town2?\)/g, "");
  s = s.replace(/\(img:(\d)\)/g, (_, d) => DIRS[d] ?? "");
  s = s.replace(/\(img:waypoint\)(?=\s+to\b)/g, "waypoint");
  s = s.replace(/(the |a )?\(img:waypoint\)/g, (_, art) => (art ?? "the ") + "waypoint");
  s = s.replace(/\benter \(img:portal\)\s*(?=\u0001)/g, "enter the portal to ");
  s = s.replace(/\benter \(img:portal\)/g, "enter the portal");
  s = s.replace(/\(img:portal\)\s*(?=\u0001)/g, "portal to ");
  s = s.replace(/\(img:portal\)(?=\s+(to|out)\b)/g, "portal");
  s = s.replace(/\(img:portal\)/g, "portal out");
  s = s.replace(/\(img:arena\)\s*(?=(entrance|exit|stairs)\b)/g, "the arena ");
  s = s.replace(/\s*\(img:arena\)\s*/g, " ");
  s = s.replace(/\(img:quest_2\)\s*/g, NPC);
  s = s.replace(/\(img:checkpoint\)/g, CP);
  s = s.replace(/\(img:[\w-]+\)(?:\s*\(img:[\w-]+\))+/g, (m) => {
    const ns = [...m.matchAll(/\(img:([\w-]+)\)/g)].map((x) => LOOT[x[1]]);
    return ns.every(Boolean) ? LT + ns.slice(0, -1).join(", ") + " and " + ns.at(-1) : m;
  });
  s = s.replace(/\(img:([\w-]+)\)/g, (_, k) => LOOT[k] !== undefined ? LT + LOOT[k] : words(k));
  s = s.replace(/\b([2-9]) \uE020(.*?)(Orb|gem|rune|Prism|ring)\b/g, "$1 \uE020$2$3s");
  // Bosses: "arena:devourer", "kill beira", "defeat yama".
  s = s.replace(/\barena:([\w.]+)/g, (_, b) => ARENA[b]?.startsWith("the ") ? "the " + boss(ARENA[b].slice(4)) : boss(ARENA[b] ?? name(b)));
  s = s.replace(/\b(kill|defeat)\s+(\uE011\s*)?([a-z][\w']*)/g, (m, v, _cp, t) => {
    if (/^\d/.test(t)) return m;
    if (t.startsWith("the_")) return `${v} the ${boss(name(t.slice(4)))}`;
    return THE_BOSS.has(t) ? `${v} the ${boss(name(t))}` : `${v} ${boss(name(t))}`;
  });
  s = s.replace(/(\u0004):\s*(?=\u0001)/g, "$1, then enter ");
  s = s.replace(/(\uE020[\w' ]+?)\s+(the )?(?=\u0003)/g, (_, l, the) => `${l} from ${the ?? ""}`);
  // Loot from the league mechanic (and the Abyss's bone pieces).
  s = s.replace(/([^|:]*?\S):?\s*\uE000league\b/g, "$1 from the league mechanic");
  s = s.replace(/(\S+):\s*\uE000abyss\b/g, "$1 from the Abyss");
  // Travel.
  s = s.replace(/\uE000?desert_map:\s*/g, "take the desert map to ");
  s = s.replace(/\uE010ship:\s*/g, "take the ship to ");
  s = s.replace(/\bship:\s*/g, "sail to ");
  // People: "(img:quest_2) renly: (img:skill)" = talk to Renly for a skill gem.
  s = s.replace(/\uE010[\uE000\uE021]?([\w'-]+)(\s*\(ship\))?(:\s*)?/g, (m, who, ship, colon, at, all) => {
    const before = all.slice(0, at);
    const person = PEOPLE.has(who);
    const shown = person ? (who === "hooded_one" ? "the Hooded One" : name(who)) : words(who);
    const quiet = /(find|free|save|summon|to|from|activate|,)\s*$/.test(before);
    const lead = quiet ? (person ? shown : `the ${shown}`) : person ? `talk to ${shown}` : shown;
    if (!colon) return lead + " ";
    const rest = all.slice(at + m.length);
    if (rest.startsWith(Z0)) return `${lead} to ${ship ? "sail" : "travel"} to `;
    return `${lead} for `;
  });
  // Checkpoints: alone they are the checkpoint; in front of a place they only say there's one there.
  s = s.replace(/\uE011\s*-?travel\b/g, "use a checkpoint to travel");
  s = s.replace(/^\uE011\s+to\b/, "use a checkpoint to go back to");
  s = s.replace(/\b(get|touch|find|and) \uE011(?=\s*(to\b|\|\||,|$))/g, "$1 the checkpoint");
  s = s.replace(/\bget the checkpoint to\b/g, "get the checkpoint by the way to");
  s = s.replace(/(^|\b(in|from|on|to|find|reach|follow|at|:))\s*\uE011\s*(?=[\uE000\uE021a-z])(?!the\b)/g, (_, a) => (a ? a + " " : "") + "the ");
  s = s.replace(/\s*\uE011\s*/g, " ");
  // Articles: "a skill gem", "the sword", "open the gate".
  s = s.replace(/(\bfor|\band|\+) \uE020(\w)/g, (_, w, c) => `${w} ${article(c)} ${c}`);
  s = s.replace(/(\bfor|\bget|\breturn|\buse|\bfind|\bgive|\bturn in|\bactivate|\bunlock|\band|\+) \uE021(?=[a-z])/g, (m, w, at, all) =>
    QUEST_NAMES.has(all.slice(at + m.length).match(/^[\w-]+/)?.[0]) ? m : `${w} the `);
  s = s.replace(/\b(in|to|on|from|reach|open|use|find|follow|for)\s+\uE000(?!(skip|follow|travel|wait|sound|esc|\d))/g, "$1 the ");
  s = s.replace(/\bfollow (?!(the|and|him|her|it|\d)\b|\uE000?the )/g, "follow the ");
  s = s.replace(/\b(reach|open|use) (?=[a-z])(?!(the|a|an|end:)\b)/g, "$1 the ");
  s = s.replace(/[\uE000\uE010\uE020\uE021]/g, "");
  s = words(s);
  for (const [re, to] of ABBR) s = s.replace(re, to);
  for (const p of [...PEOPLE, ...QUEST_NAMES]) if (p !== "hooded_one") s = s.replace(new RegExp(`\\b${p}\\b`, "g"), name(p));
  // Next things to do: ", then enter …" before a verb, else " · ".
  s = s.split(/\s*\|\|\s*/).map((c, i) => i === 0 ? c : (VERB.test(c) ? ", then " : " · ") + c).join("");
  s = s.replace(/\s+/g, " ").replace(/\s+([,:?])/g, "$1").replace(/[\s,]+$/, "").replace(/,,/g, ",").trim();
  s = opt ? "Optional: " + s : s.replace(/^./, (c) => c.toUpperCase());
  return { s, zones, bosses };
}

/** One guide line → (kind, value) parts: text, the zone it takes you to ("enter"/"waypoint"), bosses ("kill"). */
function render(line) {
  const { s, zones, bosses } = rewrite(line);
  const parts = [];
  let buf = "";
  const flush = () => { if (buf) parts.push(["text", buf]); buf = ""; };
  const last = zones.length - 1;
  for (const piece of s.split(/(\u0001\d+\u0002|\u0003\d+\u0004)/)) {
    const z = piece.match(/^\u0001(\d+)\u0002$/), b = piece.match(/^\u0003(\d+)\u0004$/);
    if (z) {
      const id = zones[+z[1]];
      if (+z[1] === last && areas[id]) {
        // The window says "Waypoint to <zone>" itself.
        const wp = /\bwaypoint to $/i.test(buf);
        if (wp) buf = buf.replace(/\bwaypoint to $/i, "");
        flush();
        parts.push([wp ? "waypoint" : "enter", id]);
      } else buf += areas[id]?.n ?? title(id);
    } else if (b) { flush(); parts.push(["kill", bosses[+b[1]]]); }
    else buf += piece;
  }
  flush();
  return parts;
}

/** A hint line → plain text. */
const plain = (line) => render(line).map((p) => p[0] === "text" || p[0] === "kill" ? p[1] : p[0] === "waypoint" ? `waypoint to ${areas[p[1]].n}` : areas[p[1]]?.n ?? p[1])
  .join("").trim().replace(/^./, (c) => c.toUpperCase());

const steps = [];
guide.forEach((act, ai) => {
  for (const entry of act) {
    // A page is a list of lines, or { condition: ["league-start", "yes"|"no"], lines } for league-start-only pages.
    const page = Array.isArray(entry) ? entry : entry.lines;
    const pageCond = Array.isArray(entry) ? [] : entry.condition[0] === "league-start" ? [entry.condition[1] === "no" ? "!LEAGUE_START" : "LEAGUE_START"] : [];
    let skipHints = false;
    for (const raw of page) {
      let line = raw.trim();
      if (!line) continue;
      const hint = line.startsWith("(hint)");
      // Notes about Exile UI's own settings ("info: optional rewards…") and their hints: not for us.
      // Also its markers ("<guide_is_ready_for_1.0_>", "<the_act-tracker_ends_here>") and "how to:" notes.
      if (/^(\(color:\w+\))?info:/i.test(line) || /^<[^>]*>$/.test(line) || /^how to:/i.test(line)) { skipHints = true; continue; }
      if (hint && skipHints) continue;
      skipHints = false;
      let cond = [...pageCond];
      if (/^twinkrun:/i.test(line)) continue;
      if (/^leaguestart:/i.test(line)) { if (!cond.includes("LEAGUE_START")) cond.push("LEAGUE_START"); line = line.replace(/^leaguestart:\s*/i, ""); }
      if (hint) {
        const text = plain(line);
        if (text && steps.length) steps[steps.length - 1].subs.push(text);
        continue;
      }
      const parts = render(line);
      if (!parts.length) continue;
      const step = { act: ai + 1, parts, subs: [] };
      if (cond.length) step.cond = cond;
      steps.push(step);
    }
  }
});

// PoE 2 1.0 has six acts. Until the guide covers them all, say where the route stops instead of leaving you guessing.
if (guide.length < 6) {
  steps.push({ act: guide.length, parts: [["text", `The route ends here: Act ${guide.length + 1} onwards is new in 1.0 and the guide doesn't cover it yet`]], subs: ["Follow the story; the act timer still counts every act"] });
}

const out = { credit: "PoE 2 route and zones from Exile UI's leveling guide by Lailloken (MIT).", areas, quests: {}, gems: [], steps };
const dest = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "core", "data", "levelling_poe2.json");
fs.writeFileSync(dest, JSON.stringify(out));
console.log(`steps ${steps.length}, areas ${Object.keys(areas).length} -> ${dest}`);
