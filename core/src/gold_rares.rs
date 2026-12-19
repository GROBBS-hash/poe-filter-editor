//! PoE 2 "Rares for gold" (17 Dec 2026, design A on Tiers › Gold plus a Home switch, which he picked; its Alt+G key went on 19 Dec):
//! when you're short on gold, show the rares that sell to a vendor for the most gold per bag square, and turn it off
//! again with one button.
//!
//! What a rare sells for (tools/build_gold_rares.py, from the game's own price tables): its base's price plus a price
//! per mod, doubled once identified, times 11%. Size doesn't count, so small items pay most per square. The endgame
//! vendor identifies the whole bag in one click (he said, 17 Dec), so every number here is for an identified rare.
//!
//! The blocks go at the very top, above your own rules too (19 Dec 2026, he asked: a switch for one job, like needing
//! gold, "should overwrite everything else until it's ticked off"). Until then they went just above the first block
//! that would hide those rares, so NeverSink's shown rares kept his look and his levelling rule "other weapons hidden"
//! still hid a rare Medallion Trap worth ~500 a square. Now every rare worth selling has your look while it's on.
//! PoE 1 vendors pay shards, not gold, so this is PoE 2 only.

use crate::filter::Segment;
use crate::rules::{style_actions, CustomStyle, Minimap, Sound};
use serde::{Deserialize, Serialize};

/// Your settings (one set for every PoE 2 filter: being short on gold isn't about one filter).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct GoldRares {
    pub on: bool,
    /// In maps (area level 65+): show rares that sell for at least this much gold for each bag square they take.
    pub min_per_square: u32,
    /// The same in the campaign (area level 64 and under; 19 Dec 2026). Levelling rares sell for far less (a starter
    /// body armour ~40 a square, boots and gloves 55-140), so the maps number showed only rings and amulets there: he
    /// had 450 and said "there's no rares showing on the ground ... I hold Alt and there's lots of rares".
    pub min_campaign: u32,
    /// Only from this item level (0 = any).
    pub min_ilvl: u32,
    /// Biggest item, in squares each way: 0 = any size, 2 = up to 2x2, 1 = one square only.
    pub max_size: u32,
    /// Not used since 19 Dec 2026: it works everywhere, campaign and maps ("it should be a global rule", he said, after
    /// finding nothing showed in the campaign because this was off). Kept so older settings files still load.
    pub campaign: bool,
    /// The look on the ground (None = the gold look below).
    pub look: Option<CustomStyle>,
}

impl Default for GoldRares {
    fn default() -> Self { Self { on: false, min_per_square: 600, min_campaign: 60, min_ilvl: 0, max_size: 0, campaign: false, look: None } }
}

/// The look when you haven't picked one: gold text and border on a dark brown plate, a small yellow circle on the
/// minimap, no beam and the usual drop sound (it's for filling the bag, not a big drop).
pub fn default_look() -> CustomStyle {
    CustomStyle { font_size: 36, text: [232, 182, 84, 255], border: Some([232, 182, 84, 255]), background: [38, 26, 8, 235],
        beam: None, minimap: Some(Minimap { size: 2, colour: "Yellow".into(), shape: "Circle".into() }), sound: Sound::Default,
        label_hidden: false }
}

/// One base: name, filter class, width, height, and the average gold an identified rare of it sells for at each
/// item level in `GoldTable::bands`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct GoldBase(pub String, pub String, pub u32, pub u32, pub Vec<u32>);

impl GoldBase {
    pub fn name(&self) -> &str { &self.0 }
    pub fn class(&self) -> &str { &self.1 }
    pub fn squares(&self) -> u32 { (self.2 * self.3).max(1) }
    /// Gold a bag square at the highest band at or below this item level.
    pub fn per_square(&self, bands: &[u32], ilvl: u32) -> u32 {
        let i = bands.iter().rposition(|b| *b <= ilvl).unwrap_or(0);
        self.4.get(i).copied().unwrap_or(0) / self.squares()
    }
    fn fits(&self, max_size: u32) -> bool { max_size == 0 || (self.2 <= max_size && self.3 <= max_size) }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GoldTable {
    /// Item levels the gold is worked out at (20, 45, 65, 75, 82).
    pub bands: Vec<u32>,
    pub bases: Vec<GoldBase>,
}

/// Every PoE 2 rare base that drops, with its gold (core/data/poe2_gold_rares.json).
pub fn table() -> &'static GoldTable {
    TABLE.get(|| parse(crate::datafeed::GOLD2).unwrap_or(GoldTable { bands: vec![], bases: vec![] }))
}

/// The table in use: the app's own copy, or a newer one downloaded since (crate::datafeed).
static TABLE: crate::datafeed::Slot<GoldTable> = crate::datafeed::Slot::new();

fn parse(text: &str) -> Result<GoldTable, String> {
    let t: GoldTable = serde_json::from_str(text).map_err(|e| e.to_string())?;
    if t.bands.is_empty() || t.bases.is_empty() { return Err("no bases".into()); }
    Ok(t)
}

pub(crate) fn check(text: &str) -> Result<(), String> { parse(text).map(|_| ()) }
pub(crate) fn install(text: &str) -> Result<(), String> { TABLE.set(parse(text)?); Ok(()) }

/// Maps start at area level 65 in PoE 2.
const MAPS_FROM: u32 = 65;

/// The bases that make the cut in maps, each with the item level it needs: the lowest item level at which it sells for
/// `min_per_square` a square (0 = any, no line needed). Only names the game has (`known`).
pub fn picks(o: &GoldRares, known: &dyn Fn(&str) -> bool) -> Vec<(&'static str, u32)> { picks_in(o, known, false) }

/// The same for the campaign (`min_campaign`, item levels under maps) or for maps.
pub fn picks_in(o: &GoldRares, known: &dyn Fn(&str) -> bool, campaign: bool) -> Vec<(&'static str, u32)> {
    let t = table();
    let bands: Vec<u32> = if campaign { t.bands.iter().copied().filter(|b| *b < MAPS_FROM).collect() } else { t.bands.clone() };
    let min = if campaign { o.min_campaign } else { o.min_per_square }.max(1);
    let Some(&lowest) = bands.first() else { return vec![] };
    let mut out = Vec::new();
    for b in &t.bases {
        if !b.fits(o.max_size) || !known(b.name()) { continue; }
        let Some(need) = bands.iter().copied().find(|l| b.per_square(&t.bands, *l) >= min) else { continue };
        let lvl = if need <= lowest { 0 } else { need };
        out.push((b.name(), lvl.max(o.min_ilvl.min(100))));
    }
    out
}

fn quote(names: &[&str]) -> String {
    names.iter().map(|n| format!("\"{}\"", n.replace('"', ""))).collect::<Vec<_>>().join(" ")
}

/// The filter blocks for these picks: one per item level needed, rares only, in your look; the campaign's for area
/// levels under maps, the maps' from there.
fn blocks_for(o: &GoldRares, picked: &[(&str, u32)], nl: &str, campaign: bool) -> String {
    let mut levels: Vec<u32> = picked.iter().map(|(_, l)| *l).collect();
    levels.sort();
    levels.dedup();
    let look = o.look.clone().unwrap_or_else(default_look);
    let actions = style_actions(&look);
    let (min, where_) = if campaign { (o.min_campaign, "in the campaign") } else { (o.min_per_square, "in maps") };
    let mut out = format!("# Rares for gold (live editor): rares that sell for {min}+ gold a bag square {where_}. Switch it off in the app.{nl}");
    for lvl in levels {
        let mut names: Vec<&str> = picked.iter().filter(|(_, l)| *l == lvl).map(|(n, _)| *n).collect();
        names.sort();
        out.push_str(&format!("Show # Rares for gold: {min}+ gold a square {where_}{}{nl}",
            if lvl > 0 { format!(", item level {lvl}+") } else { String::new() }));
        out.push_str(&format!("    Rarity Rare{nl}"));
        out.push_str(&format!("    BaseType == {}{nl}", quote(&names)));
        if lvl > 0 { out.push_str(&format!("    ItemLevel >= {lvl}{nl}")); }
        out.push_str(&if campaign { format!("    AreaLevel < {MAPS_FROM}{nl}") } else { format!("    AreaLevel >= {MAPS_FROM}{nl}") });
        for a in &actions { out.push_str(&format!("    {a}{nl}")); }
        out.push_str(nl);
    }
    out
}

/// Puts the blocks in at the top of the filter, above the editor's own section (your edits) and everything else, so
/// while it's on every rare that makes the cut has your look, whatever any other rule would do with it. Returns how many
/// bases went in (0 when it's off or nothing makes the cut).
pub fn insert(segs: &mut Vec<Segment>, o: &GoldRares, known: &dyn Fn(&str) -> bool, nl: &str) -> usize {
    if !o.on { return 0; }
    let mut text = String::new();
    let mut count = 0;
    // The campaign's set, then the maps' (each with its own number and area levels; they never both take an item).
    for campaign in [true, false] {
        let picked = picks_in(o, known, campaign);
        if picked.is_empty() { continue; }
        count += picked.len();
        text.push_str(&blocks_for(o, &picked, nl, campaign));
    }
    if count == 0 { return 0; }
    // Just above the editor's own section, else above the first block (the file's header notes stay on top).
    let start = crate::rules::START;
    let at = match segs.iter().position(|s| matches!(s, Segment::Raw(r) if r.contains(start))) {
        Some(i) => {
            // Notes above the section's first line stay above.
            let Segment::Raw(r) = &segs[i] else { unreachable!() };
            let cut = r.find(start).unwrap_or(0);
            if cut > 0 {
                let (head, tail) = (r[..cut].to_string(), r[cut..].to_string());
                segs[i] = Segment::Raw(head);
                segs.insert(i + 1, Segment::Raw(tail));
                i + 1
            } else { i }
        }
        None => segs.iter().position(|s| matches!(s, Segment::Block(_))).unwrap_or(segs.len()),
    };
    segs.insert(at, Segment::Raw(text));
    count
}

/// A full bag (60 squares) of the rares this shows, at a typical item level: the average gold a square of what makes
/// the cut, times 60. Rough: it counts every base the same, and real drops favour some.
pub fn full_bag(o: &GoldRares, known: &dyn Fn(&str) -> bool) -> u32 {
    let t = table();
    let picked = picks(o, known);
    if picked.is_empty() { return 0; }
    let lvl = if o.min_ilvl > 0 { o.min_ilvl } else { MAPS_FROM };
    let sum: u64 = picked.iter().filter_map(|(n, need)| t.bases.iter().find(|b| b.name() == *n).map(|b| b.per_square(&t.bands, lvl.max(*need)) as u64)).sum();
    (sum / picked.len() as u64 * 60) as u32
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::filter::{parse_filter, render_filter};

    fn any(_: &str) -> bool { true }

    #[test]
    fn table_loads_with_the_research_numbers() {
        let t = table();
        assert_eq!(t.bands, vec![20, 45, 65, 75, 82]);
        assert!(t.bases.len() > 800, "{}", t.bases.len());
        let g = |n: &str| t.bases.iter().find(|b| b.name() == n).unwrap_or_else(|| panic!("{n}"));
        // Amulets ~1,800 a square at 82, rings ~1,300, jewels ~1,600; two-handers under 500; sceptres ~130.
        assert!((1600..2000).contains(&g("Solar Amulet").per_square(&t.bands, 82)));
        assert!((1100..1500).contains(&g("Gold Ring").per_square(&t.bands, 82)));
        assert!((1500..1700).contains(&g("Emerald").per_square(&t.bands, 82)));
        assert!(g("Ruination Maul").per_square(&t.bands, 82) < 500);
        assert!(g("Shrine Sceptre").per_square(&t.bands, 82) < 200);
        assert!(!t.bases.iter().any(|b| b.name().starts_with("Runeforged ") || b.class() == "Claws"));
    }

    #[test]
    fn picks_follow_the_settings() {
        let o = GoldRares { on: true, ..GoldRares::default() };
        let p = picks(&o, &any);
        let has = |n: &str| p.iter().find(|(x, _)| *x == n).map(|(_, l)| *l);
        assert_eq!(has("Solar Amulet"), Some(0), "pays 600+ from item level 65: no item level line");
        assert!(has("Ruination Maul").is_none() && has("Shrine Sceptre").is_none());
        // One square only: no daggers (1x3) or body armours; rings and amulets stay.
        let small = picks(&GoldRares { max_size: 1, ..o.clone() }, &any);
        assert!(small.iter().all(|(n, _)| table().bases.iter().any(|b| b.name() == *n && b.2 == 1 && b.3 == 1)));
        assert!(small.iter().any(|(n, _)| *n == "Gold Ring"));
        // Your item level floor is the least it asks for.
        let high = picks(&GoldRares { min_ilvl: 80, ..o.clone() }, &any);
        assert!(high.iter().all(|(_, l)| *l >= 80));
        // Names the game doesn't have are left out.
        let no_rings = picks(&o, &|n: &str| !n.ends_with(" Ring"));
        assert!(!no_rings.iter().any(|(n, _)| n.ends_with(" Ring")));
        // A higher bar shows fewer bases.
        assert!(picks(&GoldRares { min_per_square: 1200, ..o.clone() }, &any).len() < p.len());
    }

    #[test]
    fn goes_above_everything_your_edits_too() {
        // 19 Dec: his "Levelling (Custom): other weapons hidden" rule hid a rare Medallion Trap worth ~500 a square, and
        // NeverSink's shown rares kept his look. While it's on, gold comes first.
        let f = format!("# NeverSink's header\n\n{}\nHide # Levelling (Custom): other weapons hidden\n\tClass == \"Traps\" \"Rings\"\n\tAreaLevel < 65\n\n{}\n\
Show # $type->ut->rare $tier->j5a\n\tRarity Rare\n\tBaseType == \"Solar Amulet\"\n\tAreaLevel >= 65\n\tSetFontSize 40\n\n\
Hide # $type->hidelayer $tier->raresendgame\n\tRarity Rare\n\tAreaLevel >= 65\n\n", crate::rules::START, crate::rules::END);
        let o = GoldRares { on: true, ..GoldRares::default() };
        let mut segs = parse_filter(&f);
        assert!(insert(&mut segs, &o, &any, "\n") > 10);
        let text = render_filter(&segs);
        let gold = text.find("Show # Rares for gold").unwrap();
        assert!(gold > text.find("NeverSink's header").unwrap(), "the file's header notes stay on top");
        assert!(gold < text.find(crate::rules::START).unwrap(), "above your own rules");
        assert!(text.contains("    Rarity Rare\n    BaseType == "));
        assert!(text.contains("SetTextColor 232 182 84 255"));
        // Both sets up there, each for its own area levels; the amulet NeverSink shows gets your look in maps.
        let camp = text.find("gold a square in the campaign").unwrap();
        let maps = text.find("gold a square in maps").unwrap();
        assert!(camp < text.find(crate::rules::START).unwrap() && maps < text.find(crate::rules::START).unwrap());
        assert!(text[camp..maps].contains("AreaLevel < 65") && text[maps..].contains("AreaLevel >= 65"));
        assert!(text[..text.find(crate::rules::START).unwrap()].contains("\"Solar Amulet\""));
        // Off: nothing changes.
        let mut segs = parse_filter(&f);
        assert_eq!(insert(&mut segs, &GoldRares::default(), &any, "\n"), 0);
        assert_eq!(render_filter(&segs), f);
        // No editor section: above the first block.
        let plain = "# header\n\nHide\n\tRarity Rare\n\n";
        let mut segs = parse_filter(plain);
        insert(&mut segs, &o, &any, "\n");
        let text = render_filter(&segs);
        assert!(text.find("# header").unwrap() < text.find("Rares for gold").unwrap() && text.find("Rares for gold").unwrap() < text.find("Hide\n").unwrap());
    }

    #[test]
    fn campaign_has_its_own_number() {
        // 19 Dec: at 450 a square nothing but rings and amulets passed while levelling. The campaign's 60 takes boots
        // and helmets from item level 20, and body armours from 45; the maps' number still decides in maps.
        let o = GoldRares { on: true, min_per_square: 450, ..GoldRares::default() };
        let camp = picks_in(&o, &any, true);
        let need = |n: &str| camp.iter().find(|(x, _)| *x == n).map(|(_, l)| *l);
        assert_eq!(need("Felt Cap"), Some(0));
        assert_eq!(need("Leather Vest"), Some(45));
        assert_eq!(need("Crude Bow"), None, "2x4 starter bows stay hidden");
        assert!(camp.iter().all(|(_, l)| *l < 65));
        assert!(picks_in(&o, &any, false).iter().all(|(n, _)| *n != "Felt Cap"));
        // A higher campaign number shows fewer.
        assert!(picks_in(&GoldRares { min_campaign: 150, ..o.clone() }, &any, true).len() < camp.len());
    }

    #[test]
    fn full_bag_is_in_the_right_range() {
        let o = GoldRares { on: true, ..GoldRares::default() };
        let bag = full_bag(&o, &any);
        assert!((36_000..90_000).contains(&bag), "{bag}");
        let jewellery = full_bag(&GoldRares { min_per_square: 1200, ..o }, &any);
        assert!(jewellery > bag);
    }
}
