//! PoE 2's sections on the Tiers page (15 Dec 2026): NeverSink's PoE 2 filter (1.0) reuses many of PoE 1's section
//! names ("exoticbases", "chancing", "rr") for different things, and has its own (item tiers, runes, charms...).
//! Each one's name and a one-line "what it catches", checked against the conditions in his 1.0 filter and poe2db.

use crate::filter::Segment;

/// Is this NeverSink's PoE 2 filter? (Its waystones, item-tier and socketable sections exist only there.)
pub fn is_poe2(segs: &[Segment]) -> bool {
    segs.iter().any(|s| matches!(s, Segment::Block(b) if b.type_path.first().is_some_and(|p| p == "waystones" || p == "ut" || p == "sockets")))
}

/// PoE 2 sections: (type path, group, title, what it catches). Order here is the order shown.
pub const KNOWN2: &[(&str, &str, &str, &str)] = &[
    // Currency.
    ("currency", "Currency", "Currency", "Orbs and other stackable currency, best tier at the top."),
    ("gold", "Currency", "Gold", ""),
    ("currency->omen", "Currency", "Omens", "Omens change what your next orb does. The top ones are worth a lot."),
    ("currency->catalysts", "Currency", "Catalysts", "Breach catalysts add quality to rings and amulets that boosts one kind of mod."),
    ("currency->emotions", "Currency", "Distilled emotions", "Delirium's emotions: used to anoint amulets and for Delirium crafting."),
    ("currency->essence", "Currency", "Essences", "Essences make or improve a rare with one sure mod."),
    ("specialcurrency->wombgifts", "Currency", "Wombgifts", "Wombgifts hatch into items at the Genesis Tree."),
    ("xenotiering", "Currency", "Forgemark materials (iron, hide, gold, bloodvials)", "This league's crafting materials: each one swaps a mod you pick for a Forgemark. Best tier at the top."),
    ("verisium", "Currency", "Verisium", "Verisium for the Verisium Anvil (runeforging gear), by pile size."),
    ("currency->splinter", "Fragments", "Breach and Simulacrum splinters", "Splinters by stack size: enough of them make a Breachstone or a Simulacrum."),
    ("fragments->generic", "Fragments", "Fragments", "Boss and pinnacle fragments, best tier at the top."),
    ("maplike->special", "Fragments", "Keys and logbooks", "Reliquary keys, pinnacle keys and Expedition logbooks."),
    ("miscmapitemsextra", "Fragments", "Trial keys (Barya and Ultimatum)", "Keys to the Trial of the Sekhemas (Barya) and the Trial of Chaos (Inscribed Ultimatum). Higher item level = harder trial, better rewards."),
    // Runes, soul cores, idols.
    ("sockets->general", "Runes and soul cores", "Runes, soul cores and idols", "Things you socket into gear (Augments): runes, soul cores, talismans and idols. Best tier at the top."),
    // Gems.
    ("gems->uncut", "Gems", "Uncut gems", "Uncut skill, spirit and support gems by level. Level 19–20 ones are the valuable ones."),
    ("gems->lineage", "Gems", "Lineage supports", "Lineage support gems: rare, powerful supports. Best tier at the top."),
    ("gems->special", "Gems", "Special gems", "Other gems NeverSink ranks by value."),
    ("gems", "Gems", "Other gems", "Gems already cut and levelled, or improved twice."),
    // Uniques.
    ("uniques", "Uniques", "Uniques", ""),
    // Gear: rares and special items, most valuable first.
    ("ut->rare", "Gear", "Rare gear by item tier",
        "Unidentified magic and rare gear shows an item tier from 1 to 5. Each tier above 1 promises at least one mod of a matching high tier, so tier 5 on a good base can be worth a fortune."),
    ("ut->magic", "Gear", "Magic gear by item tier",
        "The same item tier on unidentified magic gear: a tier 4–5 magic item can hold one top mod worth crafting on."),
    ("exoticbases", "Gear", "Rare and special bases",
        "Bases worth picking up whatever their mods: very rare drops, rings and amulets with extra prefix or suffix slots, and bases with a built-in bonus (e.g. Biostatic Ring: +1% to all maximum resistances)."),
    ("exotic->exceptional", "Gear", "Extra quality or sockets",
        "Gear with more quality or sockets than it can normally drop with. Good bases first."),
    ("exotic->state", "Gear", "Twice-corrupted gear", "Gear corrupted a second time with an Architect's Orb, so it holds two corruption enchantments."),
    ("exoticmods", "Gear", "Identified gear with a top mod",
        "Identified gear that rolled a top-tier mod for its type (the mod names are on each step), e.g. Hellion's movement speed on boots. Each PoE 2 mod has tiers, T1 the best roll: hold Alt in game to see them."),
    ("rr", "Gear", "Rare gear by base",
        "Rares by how wanted the base is (tier 1 = best bases) and their item level: higher item level can roll better mods."),
    ("rr->jewelleryeg", "Gear", "Rare rings, amulets and belts (item level 82+)", "Rare jewellery that can roll every top mod, best bases first."),
    ("rr->jewellery", "Gear", "Rare rings, amulets and belts", "Rare jewellery in maps, best bases first."),
    ("decorators->rareeg", "Gear", "Rare gear: extra borders",
        "These only add a touch (a border, a size) to rares in maps; the rare's own step still decides if it shows. Item level 82+ and corrupted ones get marked."),
    ("rare->salvagable", "Gear", "Rares to salvage (quality or sockets)",
        "Rares with quality or sockets: the Salvage Bench turns quality into quality currency shards and sockets into Artificer's shards."),
    // Crafting bases (white and magic).
    ("endgame->normalcraft->economy", "Crafting bases", "White bases worth money",
        "White (normal) bases players buy to craft on: best bases at item level 79–82+."),
    ("endgame->normalcraft->any", "Crafting bases", "White and magic bases by base",
        "White and magic gear by how wanted the base is; at item level 82+ they can roll every top mod."),
    ("endgame->normalcraft->extra", "Crafting bases", "Top wands", "The best wand bases at item level 81+."),
    ("endgame->jewellery", "Crafting bases", "White and magic rings, amulets and belts", "Jewellery to craft on, best bases first; item level 82+ rolls every top mod."),
    ("chancing", "Crafting bases", "Bases to chance",
        "White bases whose unique is worth a lot: an Orb of Chance can turn them into that unique (Headhunter on a Heavy Belt, Mageblood on a Utility Belt...)."),
    ("endgame->salvagable", "Crafting bases", "White and magic items to salvage",
        "Low item-tier white and magic items with quality or sockets: salvage them for quality shards and Artificer's shards."),
    // Flasks and charms.
    ("endgame->flasks", "Flasks and charms", "Flasks", "Ultimate life and mana flasks in maps, by item level and quality."),
    ("endgame->charms", "Flasks and charms", "Charms", "Charms in maps, by base, item level and quality."),
    // Jewels.
    ("jewels->generic", "Jewels", "Jewels",
        "PoE 2's jewels: Ruby (strength), Emerald (dexterity), Sapphire (intelligence), and Time-Lost jewels that change passives in a radius. Diamonds are under Rare and special bases."),
    // League items.
    ("relics->generic", "League items", "Relics (Trial of the Sekhemas)", "Relics you place in the Trial of the Sekhemas for bonuses."),
    // Campaign.
    ("currency->leveling", crate::tiers::LEVELLING, "Campaign currency", ""),
    ("leveling->flasks->life", crate::tiers::LEVELLING, "Life flasks", ""),
    ("leveling->flasks->mana", crate::tiers::LEVELLING, "Mana flasks", ""),
    ("leveling->charms", crate::tiers::LEVELLING, "Charms while levelling", ""),
    ("leveling->normalmagicremarkable", crate::tiers::LEVELLING, "Jewellery and early boots", "White and magic jewellery, and boots in the first acts (movement speed)."),
    ("leveling->normalmagic->armours", crate::tiers::LEVELLING, "White and magic armour", "Armour of your defence type while levelling."),
    ("leveling->normalmagic->weapons", crate::tiers::LEVELLING, "White and magic weapons", "Weapon upgrades while levelling, one step per weapon type."),
    ("leveling->magic->remaining", crate::tiers::LEVELLING, "Other magic items", ""),
    ("leveling->rare->universal", crate::tiers::LEVELLING, "Rare jewellery", ""),
    ("leveling->rare->armours", crate::tiers::LEVELLING, "Rare armour", "Rare armour while levelling, one step per defence type."),
    ("leveling->rare->weapons", crate::tiers::LEVELLING, "Rare weapons", "Rare weapons while levelling, one step per weapon type."),
    ("leveling->rare->remaining", crate::tiers::LEVELLING, "Other rares", ""),
    ("leveling->decorators->rare", crate::tiers::LEVELLING, "Rares by size", "Only a touch on rares while levelling: big ones get a smaller label."),
    ("decorators->leveling->magic", crate::tiers::LEVELLING, "Magic items by size", "Only a touch on magic items while levelling."),
    ("leveling->progressivehide", crate::tiers::LEVELLING, "Hiding old white and magic gear", "As you go through the acts, white and magic gear from earlier areas gets hidden, step by step."),
    ("leveling->salvagable", crate::tiers::LEVELLING, "Items to salvage while levelling", "Quality or sockets: worth salvaging for shards."),
];

/// NeverSink's letter tiers (S best).
fn letter(t: &str) -> Option<&'static str> {
    Some(match t {
        "s" => "Tier S · the very best", "a" => "Tier A · very valuable", "b" => "Tier B · valuable", "c" => "Tier C · decent",
        "d" => "Tier D · cheap", "e" => "Tier E · cheapest", _ => return None,
    })
}

/// "gear5a" -> "Item tier 5+ · best bases", "j4b" -> "Item tier 4+ · good rings, amulets and belts".
fn item_tier_step(t: &str) -> Option<String> {
    if let Some(rest) = t.strip_prefix("anyremaining") {
        let n: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
        let what = if rest.ends_with('j') { "any other ring, amulet or belt" } else { "any other gear" };
        return Some(format!("Item tier {n}+ · {what}"));
    }
    let (jewellery, rest) = if let Some(r) = t.strip_prefix("gear") { (false, r) } else if let Some(r) = t.strip_prefix('j') { (true, r) } else { return None };
    let mut c = rest.chars();
    let n = c.next()?.to_digit(10)?;
    let rank = match c.as_str() { "a" => "best", "b" => "good", "c" => "decent", _ => return None };
    Some(format!("Item tier {n}+ · {rank} {}", if jewellery { "rings, amulets and belts" } else { "bases" }))
}

/// "t1_top" -> "Tier 1 bases · item level 82+": NeverSink's base rank, then an item-level band.
fn rr_step(t: &str) -> Option<String> {
    let (tier, band) = t.strip_prefix('t')?.split_once('_')?;
    let n: u32 = tier.parse().ok()?;
    let rank = match n { 1 => "Best bases", 2 => "Good bases", 3 => "Decent bases", 4 => "Other bases", _ => "Any other base" };
    let lvl = match band { "top" => "item level 82+", "a1" => "item level 75+", "a2" => "item level 70+", "other" => "item level 65+", _ => return None };
    Some(format!("{rank} · {lvl}"))
}

/// A step's name in a PoE 2 section, when it needs its own words (else PoE 1's naming applies).
pub fn step_name2(key: &str, t: &str) -> Option<String> {
    let s = |x: &str| Some(x.to_string());
    if t == "exhide" { return s("Hidden extras (cheap, not shown)"); }
    if t == "restex" { return s("New items, not tiered yet"); }
    match key {
        "ut->rare" | "ut->magic" => return item_tier_step(t),
        "rr" => return rr_step(t),
        "rr->jewelleryeg" | "rr->jewellery" => {
            let n: u32 = t.strip_prefix('t')?.parse().ok()?;
            return s(match n { 1 => "Tier 1 · best bases", 2 => "Tier 2 · good bases", 3 => "Tier 3 · decent bases", _ => "Tier 4 · other bases" });
        }
        "exoticbases" => return s(match t {
            "superexoticbases" => "Very rare bases (top drops)",
            "kalandrabases" => "Rings and amulets with extra prefix or suffix slots (Dusk, Gloam, Penumbra, Tenebrous)",
            "assassincoins" => "Prospero's Coins (Assassin only)",
            "pseudocrafts1" => "Top special bases (Grasping Mail, Absent Amulet, Refined Breach Ring)",
            "pseudocrafts2" => "Rings, amulets and belts with a built-in bonus (max resistance, life, cast speed…)",
            "commonexoticbaseshigh" => "Breach Rings, item level 82+",
            "commonexoticbases" => "Breach Rings",
            _ => return None,
        }),
        "exotic->exceptional" => return s(match t {
            "overqual1q1" => "Best bases with 27%+ quality",
            "oversockt1s3" => "Best big bases with 3+ sockets",
            "oversockt1s2" => "Best small bases with 2+ sockets",
            "chancingoverqual" => "Bases to chance with 24%+ quality",
            "chancingoversocket3" => "Big bases to chance with 3+ sockets",
            "chancingoversocket2" => "Small bases to chance with 2+ sockets",
            "oversockt2s3" => "Any big item with 3+ sockets",
            "oversockt2s2" => "Any small item with 2+ sockets",
            "overqual1q2" => "Anything with 21%+ quality",
            _ => return None,
        }),
        "exotic->state" => return s(match t { "twicecorruptedrare" => "Twice-corrupted rares", "twicecorruptedmagic" => "Twice-corrupted white and magic items", _ => return None }),
        "exoticmods" => return s(match t {
            "cmboots" => "Boots with top movement speed", "cmamulets" => "Amulets with a top mod", "cmcasterweapons" => "Wands and staves with a top spell mod",
            "cmsceptres" => "Sceptres with a top mod", "cmranged" => "Bows and crossbows with a top mod", "cmspears" => "Spears with a top mod",
            "cm2handed" => "Two-handed weapons with a top mod", _ => return None,
        }),
        "decorators->rareeg" => return s(match t {
            "basicraredecorator" => "Every rare in maps (the base look)", "largerares" => "Big rares", "mediumrares1" | "mediumrares2" => "Medium rares",
            "tinyrares" => "Small rares (rings, amulets, belts)", "ilvl80" => "Item level 80+", "ilvl82" => "Item level 82+",
            "ilvl81caster" => "Caster weapons, item level 81+", "corruptedrares" => "Corrupted rares", "corruptedraresimplicit" => "Corrupted rares with an enchantment",
            _ => return None,
        }),
        "rare->salvagable" | "endgame->salvagable" | "leveling->salvagable" => return s(match t {
            "quality2martialany" => "Weapons, 10%+ quality", "quality2casterany" => "Caster weapons, 10%+ quality", "quality2armorany" => "Armour, 10%+ quality",
            "quality2flask" => "Flasks and charms, 10%+ quality", "qualitymartialany" => "Weapons with some quality", "qualitycasterany" => "Caster weapons with some quality",
            "qualityarmorany" => "Armour with some quality", "qualityflask" => "Flasks and charms with some quality",
            "socketssmall1" | "socketssmall2" => "Small items with sockets", "socketsothers" => "Other items with sockets", _ => return None,
        }),
        "endgame->normalcraft->economy" => return s(match t {
            "group1t1" => "Best bases, item level 82+", "group1t2" => "Good bases, item level 82+", "group2t1" => "Best bases, item level 81+",
            "group2t2" => "Good bases, item level 81+", "group3t1" => "Best bases, item level 79+", "group3t2" => "Good bases, item level 79+", _ => return None,
        }),
        "endgame->normalcraft->any" => return s(match t {
            "t1ideallevel" => "Best bases, item level 82+", "t2ideallevel" => "Good bases, item level 82+", "t3ideallevel" => "Decent bases, item level 82+",
            "minionsceptresoptional" => "Minion sceptres, item level 81+", "t1" => "Best bases", "t2onlevel" => "Good bases (early maps)",
            "t3onlevel" => "Decent bases (early maps)", _ => return None,
        }),
        "endgame->normalcraft->extra" => return s(match t { "wands" => "Best wands, item level 81+", _ => return None }),
        "endgame->jewellery" => {
            let (n, high) = match t.strip_prefix("jt")?.strip_suffix("ideallevel") { Some(n) => (n, true), None => (t.strip_prefix("jt")?, false) };
            let rank = match n { "1" => "Best", "2" => "Good", "3" => "Decent", _ => "Other" };
            return Some(format!("{rank} bases{}", if high { ", item level 82+" } else { "" }));
        }
        "chancing" => return s(match t { "chances" => "Top bases to chance", "chancea" => "Best bases to chance", "chanceany" => "Other bases to chance", _ => return None }),
        "jewels->generic" => return s(match t {
            "anytimelost" => "Time-Lost jewels", "anycorruptedmod" => "Corrupted, with a corruption mod", "any5modded" => "Corrupted, with 5+ mods",
            "lvlmagic" => "White and magic jewels (campaign)", "anyrare" => "Rare jewels", "anymagic" => "White and magic jewels", _ => return None,
        }),
        "endgame->flasks" => return s(match t {
            "toplevelqualityflasks" => "Top item level, with quality", "toplevelflasks" => "Top item level", "earlymappinglifemana" => "Early maps", _ => return None,
        }),
        "endgame->charms" => return s(match t {
            "topqualitycharms" => "18%+ quality, item level 82+", "hight1charms" => "Best charms, item level 83+", "highothercharms" => "Other charms, item level 83+",
            "qualitycharms" => "Charms with quality", "earlymappingcharms" => "Good charms (early maps)", "anycharm" => "Any other charm", _ => return None,
        }),
        "gems->uncut" => {
            let kind = |w: &str| match w { "spirit" => "Spirit", "skill" => "Skill", _ => "Support" };
            for w in ["spirit", "skill", "support"] {
                if let Some(rest) = t.strip_prefix(w) {
                    if let Ok(n) = rest.parse::<u32>() { return Some(format!("{} gems, level {n}", kind(w))); }
                    if let Some(n) = rest.strip_prefix("gemprogression").and_then(|n| n.parse::<u32>().ok()) { return Some(format!("{} gems, level {n} (until you outlevel it)", kind(w))); }
                    return s(match rest { "campaign" => match w { "spirit" => "Spirit gems (campaign)", "skill" => "Skill gems (campaign)", _ => "Support gems (campaign)" },
                        "earlymaps" => "Support gems (early maps)", _ => return None });
                }
            }
            return s(match t { "otherspiriteg" => "Other spirit gems", "othersupporteg" => "Other support gems", "otherskilleg" => "Other skill gems", _ => return None });
        }
        "gems" => return s(match t { "upgradedgemstwice" => "Gems improved twice", "upgradedgemslevel" => "Gems above their normal level", "any" => "Any other gem", _ => return None }),
        "sockets->general" => return s(match t { "socketleveling1" | "socketleveling2" => "Runes while levelling", "supplylow" => "Cheap runes", _ => return letter(t).map(String::from) }),
        "currency->splinter" => {
            let n: u32 = t.strip_prefix('t')?.parse().ok()?;
            return Some(format!("Tier {n}"));
        }
        "currency" => return s(match t { "supplymagic" => "Crafting basics (augmentations, shards)", "supplieslow" => "Cheapest supplies (wisdom scrolls, shards)", _ => return letter(t).map(String::from) }),
        "currency->leveling" => return s(match t {
            "jewellers" => "Jeweller's Orbs", "rare" => "Valuable orbs", "magic" => "Transmutation and Augmentation", "wisdomstart" => "Wisdom scrolls (first areas)",
            "wisdom" => "Wisdom scrolls", _ => return None,
        }),
        "verisium" => return s(match t { "massive" => "Massive piles (1000+)", "huge" => "Huge piles (150+)", "large" => "Large piles (30+)", "any" => "Any other pile", _ => return None }),
        "miscmapitemsextra" => return s(match t {
            "trialkeyultimatumreward" => "Ultimatum reward keys", "trialkeysanctumtop" => "Djinn Barya, item level 80+", "trialkeysanctum3" => "Djinn Barya, item level 60+",
            "trialkeysanctum2" => "Djinn Barya, item level 45+", "trialkeysanctum1" => "Djinn Barya, low level", "trialspecial" => "Special Barya (Tests)",
            "trialkeyultimatumtop" => "Inscribed Ultimatum, item level 80+", "trialkeyultimatumhigh" => "Inscribed Ultimatum, item level 75+",
            "trialkeyultimatumlow" => "Inscribed Ultimatum, low level", "relickeyssafe" => "Vault keys", _ => return None,
        }),
        "maplike->special" => return s(match t { "vaultkeysrare" => "Rare reliquary keys", "vaultkeys" => "Twilight Reliquary Keys", "superkeys" => "Pinnacle keys", "logbookshigh" => "Expedition logbooks", _ => return None }),
        "relics->generic" => return s(match t { "any" => "Any relic", "relicminimal" => "Relics (small label)", _ => return None }),
        "uniques" => return s(match t {
            "sekhemaring" => "Ring with a socket (Sekhema's)", "twicecorrupteduniques" => "Twice-corrupted uniques", "vaalmodunique" => "Uniques with a Vaal mod",
            "overqualityuniques" => "Uniques with 21%+ quality", "oversocketuniques1" => "Big uniques with 3+ sockets", "oversocketuniques2" => "Small uniques with 2+ sockets",
            "loreweaverecipe" => "Rings for the Loreweave recipe", "vaaltypeuniques" => "Vaal uniques", _ => return None,
        }),
        "leveling->rare->universal" => return s(match t { "jewellery" => "Jewellery", "highertier4" => "Item tier 4+", "highertier3" => "Item tier 3+", _ => return None }),
        "leveling->rare->armours" | "leveling->normalmagic->armours" => return s(match t {
            "ar" => "Armour bases", "ev" => "Evasion bases", "es" => "Energy shield bases", "arev" => "Armour/evasion bases", "ares" => "Armour/energy shield bases",
            "eves" => "Evasion/energy shield bases", _ => return None,
        }),
        "leveling->rare->weapons" | "leveling->normalmagic->weapons" => return s(match t {
            "wands" => "Wands", "foci" => "Foci", "shieldsar" => "Armour shields", "shieldsarev" => "Armour/evasion shields", "shieldsares" => "Armour/energy shield shields",
            "sceptres" => "Sceptres", "staves" => "Staves", "bows" => "Bows", "quivers" => "Quivers", "crossbows" => "Crossbows", "spears" => "Spears", "bucklers" => "Bucklers",
            "onehandmaces" => "One-hand maces", "twohandmaces" => "Two-hand maces", "talismans" => "Talismans", "quarterstaves" => "Quarterstaves",
            "onehandswords" => "One-hand swords", "twohandswords" => "Two-hand swords", "daggers" => "Daggers", "traps" => "Traps", _ => return None,
        }),
        "leveling->rare->remaining" => return s(match t { "anythingact1" => "Any rare in act 1", "anythingact2" => "Any rare in act 2", "any" => "Any other rare", _ => return None }),
        "leveling->normalmagicremarkable" => return s(match t { "jewellery" => "Jewellery", "earlyboots" => "Boots (early acts)", _ => return None }),
        "leveling->charms" => return s(match t { "selected" => "Good charms", "any" => "Any other charm", _ => return None }),
        "decorators->leveling->magic" => return s(match t { "largemagic" => "Big magic items", _ => return None }),
        "leveling->progressivehide" => {
            let (rar, n) = if let Some(n) = t.strip_prefix("normal") { ("white", n) } else { ("magic", t.strip_prefix("magic")?) };
            return Some(format!("Step {n}: older {rar} gear"));
        }
        _ => {}
    }
    letter(t).map(String::from)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn poe2_names() {
        assert_eq!(step_name2("ut->rare", "gear5a").as_deref(), Some("Item tier 5+ · best bases"));
        assert_eq!(step_name2("ut->magic", "j4c").as_deref(), Some("Item tier 4+ · decent rings, amulets and belts"));
        assert_eq!(step_name2("ut->rare", "anyremaining5j").as_deref(), Some("Item tier 5+ · any other ring, amulet or belt"));
        assert_eq!(step_name2("rr", "t2_a1").as_deref(), Some("Good bases · item level 75+"));
        assert_eq!(step_name2("chancing", "chancea").as_deref(), Some("Best bases to chance"));
        assert_eq!(step_name2("endgame->jewellery", "jt2ideallevel").as_deref(), Some("Good bases, item level 82+"));
        assert_eq!(step_name2("currency->omen", "s").as_deref(), Some("Tier S · the very best"));
        assert_eq!(step_name2("gems->uncut", "spiritgemprogression17").as_deref(), Some("Spirit gems, level 17 (until you outlevel it)"));
        assert_eq!(step_name2("leveling->progressivehide", "magic3").as_deref(), Some("Step 3: older magic gear"));
    }

    #[test]
    fn off_rows_listed_and_tickable() {
        // Uber Strict ships the lower rare rows commented out: they're listed as Off, and ticking one switches it on.
        let f = "Show # $type->waystones $tier->waystone_t15\n\tClass == \"Waystones\"\n\n\
                 Show # $type->rr $tier->t1_top\n\tItemLevel >= 82\n\tRarity Rare\n\tBaseType == \"Adherent Cuffs\"\n\n\
                 #Show # $type->rr $tier->t2_top\n#\tItemLevel >= 82\n#\tRarity Rare\n#\tBaseType == \"Acrid Wand\"\n\n\
                 Show # $type->rr $tier->t3_top\n\tRarity Rare\n\tBaseType == \"Adorned Coat\"\n";
        let segs = crate::filter::parse_filter(f);
        assert!(is_poe2(&segs));
        let sec = crate::tiers::sections(&segs).into_iter().find(|s| s.type_path == ["rr"]).unwrap();
        let rows: Vec<(&str, &str)> = sec.tiers.iter().map(|t| (t.tier.as_str(), t.visibility.as_str())).collect();
        assert_eq!(rows, [("t1_top", "Show"), ("t2_top", "Off"), ("t3_top", "Show")]);
        assert_eq!(sec.tiers[1].bases, ["Acrid Wand"]);
        assert_eq!(sec.title, "Rare gear by base");
        let mut segs = segs;
        let tick = crate::rules::Rule::Tier { type_path: vec!["rr".into()], tier: "t2_top".into(), show: Some(true), actions: None,
            min_stack: None, min_item_tier: None, conds: None, off: false, look: None };
        crate::rules::apply_with_extra(&mut segs, &[tick], "", "\n");
        let out = crate::filter::render_filter(&segs);
        assert!(out.contains("Show # $type->rr $tier->t2_top\n\tItemLevel >= 82"), "{out}");
        assert!(!out.contains("#Show # $type->rr $tier->t2_top"), "{out}");
    }
}
