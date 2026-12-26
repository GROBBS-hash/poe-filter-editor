/** "Immortal Squire Knight (ours)" (25 Dec 2026, he said yes to it): one guide from level 1 twink gear to BigWingz's
 *  finished character, put together from five players. The trees are theirs (src/data/squireTrees.json: Lazy Exile's
 *  two Agnar stages, Jorgen's Act 6 and Day 3 stages, BigWingz's live character on poe.ninja, 25 Dec: his whole tree at the
 *  end, and the first 102 points of it for Whirling Assault. He follows BigWingz: the others only fill the stages BigWingz doesn't show). The full list of
 *  what to buy, with prices, is the wishlist SQUIRE_KNIGHT; the gear here is what to wear at each stage. */
import { GUIDE_READ, type Guide, type GuideGear, type GuideGem, type GuideStage, type GuideTree, type Line } from "./mobaGuide";
import { CHAYULA_ART, SQ_ART, RG_ART } from "./wishlistGuides";
import { gemArt } from "./gemInfo";
import TREES from "./data/squireTrees.json";

export const SQUIRE_URL = "own:immortal-squire-knight";

const GEMS = "https://cdn.mobalytics.gg/assets/poe-2/images/game/Art/2DItems/Gems/New/";
const SUP = "NewSupport/";
const GEM_ART: Record<string, string> = {
  "Charged Slash": "DuelistLightningAssaultGem", "Bloodied Blade": "DuelistBloodyChannelledDash", "Engage": "DuelistEngageGem", "Herald of Thunder": "HeraldofThunderSkillGem",
  "War Banner": "WarBannerSkillGem", "Dread Banner": "DreadBannerSkillGem", "Defiance Banner": "DefianceBannerSkillGem", "Resonating Shield": "ResonatingShieldSkillGem",
  "Blasphemy": "WitchBlasphemySkillGem", "Elemental Weakness": "ElementalWeaknessSkillGem", "Intimidate": "DuelistInsultingCryGem", "Earthshatter": "EarthshatterSkillGem", "Infernal Cry": "InfernalCrySkillGem",
  "Sunder": "SunderSkillGem", "Molten Forge": "AnvilofFaithSkillGem", "Whirling Assault": "WhirlingAssaultSkillGem", "Tempest Bell": "TempestBellSkillGem",
  "Ancestral Advantage": SUP + "ConsumeParryEmpowerSupportGem", "Cadence": SUP + "MeasuredSpeedSupportGem", "Charge Profusion II": SUP + "MultipleChargesSupportGem", "Charged Mark": SUP + "ChargedMarkSupportGem", "Close Combat II": SUP + "CloseCombatSupportGem",
  "Cold Mastery": SUP + "ColdMasterySupportGem", "Concentrated Area": SUP + "ConcentratedEffectSupportGem", "Embitter": SUP + "EmbitterSupportGem", "Eternal Mark": SUP + "UndeterredSupportGem", "Heightened Charges": SUP + "PotencySupportGem", "Ice Bite II": SUP + "IceBiteSupportGem",
  "Mark of Siphoning II": SUP + "MarkedForDrainSupportGem", "Raging Cry": SUP + "RagingCrySupportGem", "Tireless": SUP + "TirelessSupportGem",
  "Skittering Stone II": SUP + "SkitteringStoneSupportGem", "Lightning Attunement": SUP + "AddedLightningDamageSupportGem", "Elemental Armament II": SUP + "WeaponElementalDamageSupportGem",
  "Rapid Attacks II": SUP + "FasterAttackSupportGem", "Ancestral Call II": SUP + "AncestralCallSupportGem", "Rage III": SUP + "RageSupportGem", "Fire Attunement": SUP + "AddedFireDamageSupportGem",
  "Magnified Area II": SUP + "IncreasedAreaOfEffectSupportGem", "Prolonged Duration II": SUP + "MoreDurationSupportGem", "Steadfast II": SUP + "ChannellingAilmentThresholdSupportGem",
  "Efficiency II": SUP + "InspirationSupportGem", "Rapid Casting II": SUP + "FasterCastSupportGem", "Fire Mastery": SUP + "FireMasterySupportGem", "Expanse": SUP + "ExecrateSupportGem",
  "Feeding Frenzy II": SUP + "FeedingFrenzySupportGem", "Vorana's Siege": SUP + "Lineage/VoranasSiege", "Ritualistic Curse": SUP + "RitualisticCurseSupportGem", "Uruk's Smelting": SUP + "Lineage/LineageArmourBreak",
};
const PIC = "https://cdn.mobalytics.gg/assets/poe-2/images/game/Art/2DArt/SkillIcons/";
const PICS: Record<string, string> = { "Eviscerate": "DuelistKillZone", "Freezing Mark": "FreezingMarkSkill", "Herald of Ice": "HeraldOfIceSkill" };
const art = (n: string) => (PICS[n] ? `${PIC}${PICS[n]}.webp` : n === "Holyflame Link" ? "https://cdn.mobalytics.gg/assets/poe-2/images/game/Art/2DItems/Gems/FlameLinkGem.webp" : GEM_ART[n] ? `${GEMS}${GEM_ART[n]}.webp` : gemArt(n) ?? null);
const gem = (skill: string, ...supports: string[]): GuideGem => ({ skill, icon: art(skill), supports, supportIcons: supports.map(art), set: null });

const uni = (slot: string, name: string, icon: string | null = null, ...mods: string[]): GuideGear => ({ slot, name, unique: true, icon, mods });
/** A rare by its plain base: clicking it searches for the base with these mods (buy_guide_gear). */
const rare = (slot: string, base: string, ...mods: string[]): GuideGear => ({ slot, name: base, unique: false, icon: null, mods });

const said = (who: string, what: string): Line => ({ list: true, parts: [{ t: `${who}: `, kind: "source" }, { t: what }] });
const head = (t: string): Line => ({ list: false, parts: [{ t: `${t}:` }] });

type Raw = { nodes: number[]; set1: number[]; set2: number[]; asc: number[]; order: (string | number)[][]; ascOrder: (string | number)[][] };
const pick = (o: (string | number)[][]) => o.map(([id, name]) => ({ id: Number(id), name: String(name), icon: null }));
const tree = (k: keyof typeof TREES): GuideTree => {
  const t = TREES[k] as Raw;
  return { nodes: [...t.nodes], set1: [...t.set1], set2: [...t.set2], asc: [...t.asc], order: pick(t.order), ascOrder: pick(t.ascOrder), attrs: [] };
};
const stage = (title: string, from: number, to: number | null, t: GuideTree, gems: GuideGem[], gear: GuideGear[], squire: GuideGear[], notes: Line[]): GuideStage =>
  ({ title, from, to, notes, gear, squire, gearNotes: [], gems, gemNotes: [], searches: [], tree: t });

const A = SQ_ART, R = RG_ART;
const STEP = uni("Boots", "Seven-League Step", null, "40% increased Movement Speed");
const TABULA = uni("Body armour", "Tabula Rasa", null, "Jewels with attack speed and movement speed");
const SIGIL = uni("Amulet", "Surefooted Sigil", R.surefooted, "From 8, with Honed Blade on it: 50% increased damage to rares and bosses");
const ASTRA = uni("Amulet", "Astramentis", A.astra, "+(50-97) to all Attributes");
const HONOUR = gem("Honourbound Blade", "Magnified Area II", "Elemental Armament II");
/** A skill that only goes on one weapon set: tagged I or II in the Gems panel and in the game's planner. */
const onSet = (set: 1 | 2, g: GuideGem): GuideGem => ({ ...g, set });
const ENGAGE = onSet(2, gem("Engage", "Rapid Attacks II", "Ancestral Advantage", "Ancestral Call II", "Charge Profusion II"));
const EVISCERATE = onSet(1, gem("Eviscerate", "Elemental Armament II", "Ice Bite II", "Close Combat II", "Heightened Charges"));
const SETS = [
  said("Your swords", "Agnar in weapon set 1, a Greentusk in each hand in weapon set 2. In your inventory, click II above your weapons to put them in."),
  said("Tell each skill its set", "press G and open it with its arrow. Engage: untick set 1. Eviscerate: untick set 2. Leave both ticked on the rest: Herald of Ice, Freezing Mark and Infernal Cry."),
  said("Passives", "none of them are split between weapon sets here. Take them the normal way and they work with both."),
];
const link = gem("Holyflame Link", "Efficiency II", "Rapid Casting II", "Fire Mastery");
const legacy = gem("Enduring Legacy", "Dread Banner", "Defiance Banner", "War Banner", "Expanse");

/** BigWingz's own supports, read from his character on 26 Dec 2026. */
const BLADE = gem("Honourbound Blade", "Magnified Area II", "Armour Implosion", "Maim");

export function makeSquireGuide(): Guide {
  return {
    source: "own", url: SQUIRE_URL, title: "Immortal Squire Knight (ours)", author: "You", updated: new Date().toISOString(), game: "Poe2",
    cls: "Duelist", asc: "Knight", read: GUIDE_READ, pob: null, rewards: [], sources: ["Lazy Exile", "BigWingz", "Jorgen", "Ruetoo", "a comment on BigWingz's video"],
    notes: [{ title: "Where this build comes from", lines: [
      said("BigWingz", "the end goal: his video of 24 Dec (youtu.be/VR8RbBdIR9c) and his live character Slay_nerfed."),
      said("Comment", "\"Just get squire after first lab, buy some high phys weapons until lvl 46, at lvl 46 equip 2 brutus lead sprinklers and start stacking strength on rare gear.\""),
      said("Lazy Exile", "the campaign: his Agnar sword guide for the Duelist, 22 Dec (mobalytics.gg/poe-2/builds/lazy-exile-duelist-alt-leveling). He did it in 3 hours 30 on a Sorceress."),
      said("Jorgen", "the tree and gems for the two Brutus maces."),
      said("Ruetoo", "the tree for the swap to Whirling Assault."),
      said("Note", "not checked in Path of Building. Prices and every item to buy are in the wishlist: press Buy gear for this build."),
    ] }],
    stages: [
      stage("Levels 1 to 19", 1, 19, tree("agnar"),
        [gem("Bloodied Blade", "Elemental Armament II", "Rapid Attacks II", "Cadence", "Rage III"), gem("Charged Slash", "Rapid Attacks II", "Elemental Armament II", "Cadence", "Concentrated Area"), gem("Herald of Ice", "Cold Mastery", "Embitter", "Elemental Armament II", "Magnified Area II")],
        [uni("Weapon", "Redbeak", A.redbeak, "One in each hand until 9"), uni("Weapon", "Agnar", A.agnar, "From 9, two-handed"), uni("Helmet", "Wings of Caelyn", A.caelyn, "Until 5"), uni("Helmet", "Greymake", R.greymake, "From 5"), TABULA, uni("Gloves", "Northpaw", A.northpaw, "Until 6"), uni("Gloves", "Jarngreipr", A.jarn, "From 6 to 15"), uni("Gloves", "Lochtonial Caress", A.loch, "From 16"), STEP,
          uni("Belt", "Midnight Braid", R.braid), SIGIL, uni("Ring", "Blackheart", R.blackheart), uni("Ring", "Blackheart", R.blackheart, "Until 12"), uni("Ring", "Polcirkeln", A.polcirkeln, "From 12")],
        [], [
          head("Two buttons"),
          said("Lazy Exile", "dash with Bloodied Blade, and hold Charged Slash while you're still dashing. That hides its slow start."),
          said("Good to know", "Bloodied Blade doesn't have to hit anything. Dash into thin air and Charged Slash is ready."),
          said("Buttons", "he has Bloodied Blade on left click and Charged Slash on right click."),
          said("Cadence", "this support has a limit on repeating a skill. Keep alternating the two and you never reach it."),
          said("Level 9", "swap both Redbeaks for Agnar. You keep it for the whole campaign."),
          said("Level 12", "Polcirkeln goes on in place of one Blackheart. With Herald of Ice, whole packs chain-explode."),
          said("Before you start", "buy level 5 uncut support gems and Greater Jeweller's Orbs. Supports need attributes, not levels."),
          said("Tree", "attack speed matters most early. This is his tree at 40, so take the notables in the order listed."),
        ]),
      stage("Levels 20 to 40", 20, 40, tree("agnar"),
        [gem("Bloodied Blade", "Elemental Armament II", "Rapid Attacks II", "Cadence", "Rage III"), gem("Charged Slash", "Rapid Attacks II", "Elemental Armament II", "Cadence", "Concentrated Area"), gem("Herald of Ice", "Cold Mastery", "Embitter", "Elemental Armament II", "Magnified Area II"), gem("Freezing Mark", "Charged Mark", "Mark of Siphoning II", "Eternal Mark", "Prolonged Duration II"), gem("Summon Squire", "Earthshatter", "Infernal Cry", "Skittering Stone II"), HONOUR],
        [uni("Weapon", "Agnar", A.agnar), uni("Helmet", "Greymake", R.greymake, "Until 27"), uni("Helmet", "Thrillsteel", A.thrill, "From 27"), TABULA, uni("Gloves", "Lochtonial Caress", A.loch), STEP, uni("Belt", "Midnight Braid", R.braid), SIGIL, uni("Ring", "Blackheart", R.blackheart), uni("Ring", "Polcirkeln", A.polcirkeln)],
        [uni("Weapon", "Trephina", A.trephina, "Until you're 29"), uni("Weapon", "Shyaba", A.shyaba, "When you're 29"), uni("Weapon", "Quecholli", A.quecholli, "When you're 39"), uni("Helmet", "Wings of Caelyn", A.caelyn, "Your old one"), uni("Gloves", "Jarngreipr", A.jarn, "Your old ones"), uni("Body armour", "Foxshade", CHAYULA_ART.foxshade, "20% faster while his life is full"), uni("Boots", "Trampletoe", A.trample, "When you're 28")], [
          head("Get the Squire"),
          said("Level 20", "buy a fourth trial carry: all 8 points at once. Take Esteemed Mentor first, it gives you Summon Squire."),
          said("His sockets", "two now, a third at 36, a fourth at 64 and a fifth at 90. Before 22 he uses Boneshatter in place of Earthshatter."),
          said("Squire", "he's only a helper for now. Give him the biggest two-handed mace he can hold. He's always one level below you."),
          said("Level 22", "Freezing Mark on bosses."),
          said("Level 27", "Thrillsteel on, Greymake off (sell it)."),
          said("Extra speed", "Foxshade in place of Tabula Rasa: 20% faster while your life is full. Agnar's leech keeps it full."),
          said("Flasks and charms", "new life and mana flasks from the vendor every act. A Stone Charm, and an Antidote Charm from 24."),
          said("Get ready for 41", "keep an uncut skill gem of level 11 or higher for Eviscerate."),
          said("Tip", "he can't hold a weapon? Swap a gem in Summon Squire: each one adds 25 of what it needs, or 50 if it needs only one attribute."),
        ]),
      stage("Levels 41 to 47: the Eviscerate swap", 41, 47, tree("sisters"),
        [ENGAGE, EVISCERATE, gem("Herald of Ice", "Cold Mastery", "Embitter", "Elemental Armament II", "Magnified Area II"), gem("Freezing Mark", "Charged Mark", "Mark of Siphoning II", "Eternal Mark", "Prolonged Duration II"), gem("Infernal Cry", "Tireless", "Raging Cry"), gem("Summon Squire", "Earthshatter", "Infernal Cry", "Skittering Stone II"), HONOUR],
        [uni("Weapon", "Agnar", A.agnar, "Weapon set 1"), uni("Weapon", "Greentusk", A.greentusk, "Weapon set 2"), uni("Off hand", "Greentusk", A.greentusk, "Weapon set 2"), uni("Helmet", "Thrillsteel", A.thrill), TABULA, uni("Gloves", "Lochtonial Caress", A.loch), STEP, uni("Belt", "Midnight Braid", R.braid), SIGIL,
          rare("Ring", "Sapphire Ring", "Adds 10 to 15 Cold Damage to Attacks"), uni("Ring", "Polcirkeln", A.polcirkeln)],
        [uni("Weapon", "Quecholli", A.quecholli), uni("Boots", "Trampletoe", A.trample)], [
          head("Engage, then Eviscerate"),
          ...SETS,
          said("How it plays", "Engage swaps to the Greentusks and gives you frenzy charges. Eviscerate swaps back to Agnar and spends them."),
          said("Bosses", "Freezing Mark and Infernal Cry before Eviscerate."),
          said("Tree", "nine points: Lunaris' Despair, Solaris' Wrath and Viridi's Will, then Aspect of the Sisters. The game only shows Aspect of the Sisters once you have the other three."),
          said("Out of mana?", "upgrade your mana flask. A viewer's fix: Mana Remnants (30 spirit, so once you have 60 with Herald of Ice). You pick the mana up while you Eviscerate."),
          said("After that", "take back the four small passives on the way to Solaris and Viridi. The next stage shows which."),
        ]),
      stage("Level 48 to the end of the campaign", 48, 60, tree("eviscerate"),
        [ENGAGE, EVISCERATE, gem("Herald of Ice", "Cold Mastery", "Embitter", "Elemental Armament II", "Magnified Area II"), gem("Freezing Mark", "Charged Mark", "Mark of Siphoning II", "Eternal Mark", "Prolonged Duration II"), gem("Infernal Cry", "Tireless", "Raging Cry"), gem("Summon Squire", "Earthshatter", "Infernal Cry", "Skittering Stone II"), HONOUR],
        [uni("Weapon", "Agnar", A.agnar, "Weapon set 1"), uni("Weapon", "Greentusk", A.greentusk, "Weapon set 2"), uni("Off hand", "Greentusk", A.greentusk, "Weapon set 2"), uni("Helmet", "Thrillsteel", A.thrill), TABULA, uni("Gloves", "Lochtonial Caress", A.loch), STEP, uni("Belt", "Midnight Braid", R.braid), SIGIL,
          rare("Ring", "Sapphire Ring", "Adds 10 to 15 Cold Damage to Attacks"), uni("Ring", "Polcirkeln", A.polcirkeln)],
        [uni("Weapon", "Quecholli", A.quecholli), uni("Boots", "Trampletoe", A.trample)], [
          head("Same buttons, more damage"),
          ...SETS,
          said("How it plays", "Engage swaps to the Greentusks and gives you frenzy charges. Eviscerate swaps back to Agnar and spends them."),
          said("Bosses", "Freezing Mark and Infernal Cry before Eviscerate."),
          said("Tree", "first take back the four small passives you only needed to reach Solaris and Viridi. Then follow the route."),
          said("Dying near the end?", "swap Tabula Rasa and a unique or two for rares with life and resistances."),
        ]),
      stage("Campaign done: the Brutus switch", 61, 64, tree("brutus"),
        [gem("Summon Squire", "Sunder", "Molten Forge", "Rage III", "Rapid Attacks II", "Fire Attunement"), gem("War Banner", "Prolonged Duration II", "Magnified Area II"), gem("Resonating Shield", "Rapid Attacks II", "Rage III", "Steadfast II"), gem("Blasphemy", "Elemental Weakness", "Magnified Area II")],
        [rare("Weapon", "Shrine Sceptre", "Allies in your Presence deal 60% increased Damage"), rare("Off hand", "Bulwark Tower Shield", "+20 to Strength", "+80 to maximum Life"), rare("Helmet", "Warrior Greathelm", "+20 to Strength", "+60 to maximum Life"), uni("Body armour", "Titanrot Cataphract", A.titanrot),
          rare("Gloves", "Plate Gauntlets", "+20 to Strength", "+60 to maximum Life"), STEP, uni("Belt", "Meginord's Girdle", A.meginord), ASTRA, rare("Ring", "Ruby Ring", "+25 to Strength", "+60 to maximum Life"), rare("Ring", "Topaz Ring", "+25 to Strength", "+60 to maximum Life")],
        [uni("Weapon", "Brutus' Lead Sprinkler", A.brutus, "5 to 10 Added Attack Fire Damage per 25 Strength"), uni("Off hand", "Brutus' Lead Sprinkler", A.brutus), uni("Helmet", "Crown of Eyes", A.crown), uni("Body armour", "Irongrasp", A.irongrasp, "+100 to Strength", "Iron Will"), rare("Gloves", "Titan Mitts", "+2 to Level of all Melee Skills"), uni("Boots", "Trampletoe", A.trample)], [
          head("He takes over"),
          said("When", "after the campaign. You can do it from 46 or 47 if Agnar slows down."),
          said("Comment", "two Brutus' Lead Sprinklers, then Strength on every piece you wear. \"This will be sufficient until the most juiced content.\""),
          said("How it works", "Irongrasp turns Strength into spell damage, and Crown of Eyes makes spell damage count for his attacks. They only work together."),
          said("You", "swords off, sceptre and shield on. Walk around and let him work."),
        ]),
      stage("Early maps", 65, 74, tree("maps"),
        [gem("Summon Squire", "Sunder", "Molten Forge", "Rage III", "Rapid Attacks II", "Fire Attunement"), link, gem("War Banner", "Prolonged Duration II", "Magnified Area II"), gem("Resonating Shield", "Rapid Attacks II", "Rage III", "Steadfast II"), gem("Blasphemy", "Elemental Weakness", "Magnified Area II")],
        [rare("Weapon", "Chronal Sceptre", "Allies in your Presence deal 70% increased Damage", "Allies in your Presence have 10% increased Attack Speed"), uni("Off hand", "Aegis Aurora", A.aegis), uni("Helmet", "The Hallowed Monarch", A.monarch), uni("Body armour", "Geofri's Sanctuary", A.geofri, "From 65"),
          rare("Gloves", "Titan Mitts", "+25 to Strength", "+80 to maximum Life"), rare("Boots", "Reefsteel Greaves", "30% increased Movement Speed", "+25 to Strength"), rare("Belt", "Heavy Belt", "+30 to Strength", "+100 to maximum Life"), ASTRA, rare("Ring", "Ruby Ring", "+30 to Strength", "+80 to maximum Life"), rare("Ring", "Topaz Ring", "+30 to Strength", "+80 to maximum Life")],
        [uni("Weapon", "Brutus' Lead Sprinkler", A.brutus), uni("Off hand", "Brutus' Lead Sprinkler", A.brutus), uni("Helmet", "Crown of Eyes", A.crown), uni("Body armour", "Irongrasp", A.irongrasp), rare("Gloves", "Titan Mitts", "+2 to Level of all Melee Skills"), uni("Boots", "Trampletoe", A.trample)], [
          head("Cheap and very tanky"),
          said("Every map", "cast Holyflame Link on the Squire first. Without it he gets nothing from Hallowed Monarch."),
          said("Jorgen", "Geofri's Sanctuary makes energy shield from Strength, and Aegis Aurora refills it when you block."),
          said("BigWingz", "if the Squire suddenly does no damage, the link has dropped: cast it again."),
        ]),
      stage("Whirling Assault", 75, 89, tree("whirl"),
        [gem("Summon Squire", "Whirling Assault", "Tempest Bell", "Feeding Frenzy II", "Ancestral Call II", "Vorana's Siege"), legacy, link, BLADE, gem("Blasphemy", "Elemental Weakness", "Magnified Area II", "Ritualistic Curse", "Heightened Curse"), gem("Resonating Shield", "Steadfast II", "Break Posture", "Efficiency II", "Break Endurance"), gem("Barkskin", "Prolonged Duration II"), gem("Magma Barrier", "Charge Profusion II"), gem("Charge Regulation"), gem("Transience")],
        [rare("Weapon", "Chronal Sceptre", "Allies in your Presence deal 70% increased Damage", "Allies in your Presence have 12% increased Attack Speed"), uni("Off hand", "Aegis Aurora", A.aegis), uni("Helmet", "The Hallowed Monarch", A.monarch), uni("Body armour", "The Fallen Formation", A.fallen),
          rare("Gloves", "Titan Mitts", "+25 to Strength", "+100 to maximum Life"), rare("Boots", "Tasalian Greaves", "Immune to Chill", "30% increased Movement Speed"), rare("Belt", "Heavy Belt", "+30 to Strength", "+120 to maximum Life"), ASTRA, rare("Ring", "Prismatic Ring", "+30 to Strength", "+100 to maximum Life"), rare("Ring", "Prismatic Ring", "+30 to Strength", "+100 to maximum Life"), uni("Charm", "For Utopia", A.utopia)],
        [uni("Weapon", "Duality", A.duality), uni("Helmet", "Crown of Eyes", A.crown), uni("Body armour", "Irongrasp", A.irongrasp), rare("Gloves", "Massive Mitts", "+2 to Level of all Melee Skills"), uni("Boots", "Kaom's Roots", A.roots, "For Expedition; Trampletoe clears better")], [
          head("Now it's zero buttons"),
          said("Buy first", "The Fallen Formation (about 27 div on 25 Dec). It keeps all three banners up without placing them."),
          said("Try it", "compare Whirling Assault with the two Brutus maces before you sell them."),
          said("Tree", "BigWingz's own, the first 102 points of it, the Squire's passives first. It's a big respec from the early maps tree, so save some gold. The rest of his points are on the last stage."),
          said("Ascendancy", "BigWingz's too: keep Esteemed Mentor and Righteous Bastion, and take Honourbound and Oathsworn instead of Bannerlord and Lead the Crusade."),
          said("Careful", "a commenter on Ruetoo's guide says Ancestral Call II in Summon Squire crashes the game. If yours does, take it out."),
        ]),
      stage("Immortal (BigWingz)", 90, null, tree("immortal"),
        [gem("Summon Squire", "Whirling Assault", "Tempest Bell", "Feeding Frenzy II", "Ancestral Call II", "Vorana's Siege"), gem("Enduring Legacy", "Dread Banner", "Defiance Banner", "War Banner", "Uhtred's Omen", "Expanse"), link, BLADE, gem("Blasphemy", "Elemental Weakness", "Magnified Area II", "Ritualistic Curse", "Her Declaration", "Heightened Curse"), gem("Resonating Shield", "Steadfast II", "Break Posture", "Efficiency II", "Uruk's Smelting", "Break Endurance"), gem("Barkskin", "Prolonged Duration II"), gem("Magma Barrier", "Charge Profusion II"), gem("Charge Regulation"), gem("Transience")],
        [rare("Weapon", "Chronal Sceptre", "Allies in your Presence deal 70% increased Damage", "Allies in your Presence have 14% increased Attack Speed", "Aura Skills have 17% increased Magnitudes"), uni("Off hand", "Aegis Aurora", A.aegis), uni("Helmet", "The Hallowed Monarch", A.monarch, "Gigantic Following from a Raven-Touched Shard: put it in before you corrupt"), uni("Body armour", "The Fallen Formation", A.fallen),
          rare("Gloves", "Massive Mitts", "+30 to Strength", "17% increased Rarity of Items found"), rare("Boots", "Sekhema Sandals", "Immune to Chill", "35% increased Movement Speed", "+55 to maximum Energy Shield"), uni("Belt", "Mageblood", A.mageblood, "Gold, Quicksilver, Basalt, Bismuth"), rare("Amulet", "Gold Amulet", "+87 to maximum Energy Shield", "+38 to Strength", "17% increased Rarity of Items found"),
          rare("Ring", "Gold Ring", "15% increased Rarity of Items found", "+36 to Strength"), uni("Ring", "Kalandra's Touch", A.kalandra), uni("Flask", "Lavianga's Spirits", A.lavianga), uni("Charm", "For Utopia", A.utopia), uni("Charm", "Rite of Passage", A.rite, "Spirit of the Ox"),
          uni("Jewel", "Heroic Tragedy", A.tragedy, "Vorana"), uni("Jewel", "Flesh Crucible", A.crucible, "Chaos Inoculation"), uni("Jewel", "Pale Sovereign's Demand", A.pale, "Greater Aegis Affinity"), uni("Jewel", "Against the Darkness", A.dark, "increased Strength"), uni("Jewel", "Megalomaniac", A.megalo, "Iron Slippers")],
        [uni("Weapon", "Duality", A.duality, "Runemastered, as many sockets as you can"), uni("Helmet", "Crown of Eyes", A.crown), uni("Body armour", "Irongrasp", A.irongrasp), uni("Gloves", "The Master's Reach", A.reach), uni("Boots", "Kaom's Roots", A.roots)], [
          head("The end goal"),
          said("BigWingz", "\"Don't try to copy my gear. It's not worth it.\" Match what each piece does, not his rolls."),
          said("Order", "the cheap jewels first (Heroic Tragedy, then Chaos Inoculation once you have several thousand energy shield), then the rares, then the dear uniques."),
          said("How it works", "Strength multiplies energy shield about six times, and every block refills it. More monsters means more blocks."),
          said("In trouble", "hold Resonating Shield: it blocks every hit while you channel."),
        ]),
    ],
  };
}

/** Raise this when the guide's stages change: a copy he already has is then swapped for the new one, once. */
const SQUIRE_VERSION = "8";

/** Puts the guide at the end of your guides once, by itself (you're not moved off the one you're on), and brings an older
 *  copy up to date. Null when there's nothing to do, or no guides read (never write over a store that didn't load). */
export function offerSquire<S extends { list: Guide[] }>(s: S): S | null {
  const KEY = "ownguide.offered.squire";
  try {
    const had = localStorage.getItem(KEY);
    if (had === SQUIRE_VERSION || !s.list.length) return null;
    localStorage.setItem(KEY, SQUIRE_VERSION);
    if (s.list.some((x) => x.url === SQUIRE_URL)) return { ...s, list: s.list.map((x) => (x.url === SQUIRE_URL ? makeSquireGuide() : x)) };
    return had ? null : { ...s, list: [...s.list, makeSquireGuide()] };
  } catch { return null; }
}
