//! PoE 2 "Rares for gold" (17 Dec 2026, design A on Tiers › Gold plus a Home switch, which he picked; its Alt+G key went on 19 Dec):
//! when you're short on gold, show the rares that sell to a vendor for the most gold per bag square, and turn it off
//! again with one button.
//!
//! What a rare sells for (tools/build_gold_rares.py, from the game's own price tables): its base's price plus a price
//! per mod, doubled once identified, times 11%. Size doesn't count, so small items pay most per square. The endgame
//! vendor identifies the whole bag in one click (he said, 17 Dec), so every number here is for an identified rare.
//!
//! The blocks go just above the first block of the filter that would hide those rares (NeverSink's "hidelayer
//! raresendgame"), not at the top: rares NeverSink already shows keep his look, and only the ones he'd hide show up.
//! PoE 1 vendors pay shards, not gold, so this is PoE 2 only.

use crate::filter::{Block, Segment};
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
    static T: std::sync::OnceLock<GoldTable> = std::sync::OnceLock::new();
    T.get_or_init(|| serde_json::from_str(include_str!("../data/poe2_gold_rares.json"))
        .unwrap_or(GoldTable { bands: vec![], bases: vec![] }))
}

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

/// One "Key op values" line of a block, split up.
fn cond<'a>(b: &'a Block, key: &str) -> Option<(String, Vec<String>, &'a str)> {
    let line = b.lines.iter().map(|l| l.trim()).find(|l| {
        !l.starts_with('#') && l.split_whitespace().next().is_some_and(|k| k.eq_ignore_ascii_case(key))
    })?;
    let rest = line[key.len()..].trim_start();
    let op: String = rest.chars().take_while(|c| matches!(c, '=' | '!' | '<' | '>')).collect();
    let vals = rest[op.len()..].trim();
    let quoted = crate::filter::quoted_values(line);
    let list = if quoted.is_empty() { vals.split_whitespace().map(str::to_string).collect() } else { quoted };
    Some((op, list, line))
}

fn num_ok(op: &str, have: i64, want: i64) -> bool {
    match op { "<" => have < want, "<=" => have <= want, ">" => have > want, ">=" => have >= want, "!" | "!=" => have != want, _ => have == want }
}

/// Could this block hide a rare we want to show? A Hide (or Minimal) block whose rarity takes rares, whose class or
/// name list (if any) takes one of ours, and whose area level can be one we show in (`areas`). Other conditions are
/// ignored, so in doubt it counts (our blocks then sit a little higher, which is safe).
fn hides_ours(b: &Block, names: &[&str], classes: &[&str], areas: std::ops::RangeInclusive<u32>) -> bool {
    let kw = b.visibility.as_str();
    if kw != "Hide" && kw != "Minimal" { return false; }
    if let Some((op, vals, _)) = cond(b, "Rarity") {
        let rank = |v: &str| ["normal", "magic", "rare", "unique"].iter().position(|x| x.eq_ignore_ascii_case(v)).map(|x| x as i64);
        let rare = 2;
        let ok = if op.is_empty() || op == "==" || op == "=" { vals.iter().any(|v| rank(v) == Some(rare)) }
            else { vals.iter().filter_map(|v| rank(v)).any(|w| num_ok(&op, rare, w)) };
        if !ok { return false; }
    }
    let takes = |key: &str, ours: &[&str]| -> bool {
        let Some((op, vals, _)) = cond(b, key) else { return true };
        if op.starts_with('!') { return true; }
        let exact = op == "==";
        ours.iter().any(|o| vals.iter().any(|v| if exact { v.eq_ignore_ascii_case(o) } else { o.to_lowercase().contains(&v.to_lowercase()) }))
    };
    if !takes("Class", classes) || !takes("BaseType", names) { return false; }
    if let Some((op, vals, _)) = cond(b, "AreaLevel") {
        let Some(want) = vals.first().and_then(|v| v.parse::<i64>().ok()) else { return true };
        // Any area level we show in that passes?
        if !areas.clone().any(|a| num_ok(&op, a as i64, want)) { return false; }
    }
    true
}

/// Puts the blocks in: each base just above the first block that would hide it, so a base NeverSink shows (rare jewels,
/// good rings) keeps his look and only the ones he'd hide show up in yours. Returns how many bases went in (0 when it's
/// off, nothing makes the cut, or nothing hides them).
pub fn insert(segs: &mut Vec<Segment>, o: &GoldRares, known: &dyn Fn(&str) -> bool, nl: &str) -> usize {
    if !o.on { return 0; }
    let class_of = |n: &str| table().bases.iter().find(|b| b.name() == n).map(|b| b.class()).unwrap_or("");
    let mut count = 0;
    // The campaign's set, then the maps' (each with its own number and area levels; they never both take an item).
    for campaign in [true, false] {
        let picked = picks_in(o, known, campaign);
        if picked.is_empty() { continue; }
        let names: Vec<&str> = picked.iter().map(|(n, _)| *n).collect();
        let mut classes: Vec<&str> = names.iter().map(|n| class_of(n)).collect();
        classes.sort();
        classes.dedup();
        let areas = if campaign { 1..=MAPS_FROM - 1 } else { MAPS_FROM..=100 };
        // After the editor's own section (your edits win over this).
        let start = segs.iter().position(|s| matches!(s, Segment::Raw(r) if r.contains(crate::rules::END))).map(|i| i + 1).unwrap_or(0);
        // The blocks that could hide any of them, then for each base the first of those that hides it.
        let hides: Vec<usize> = (start..segs.len()).filter(|&i| matches!(&segs[i], Segment::Block(b) if hides_ours(b, &names, &classes, areas.clone()))).collect();
        let mut at: std::collections::BTreeMap<usize, Vec<(&str, u32)>> = Default::default();
        for (n, lvl) in &picked {
            let first = hides.iter().copied().find(|&i| matches!(&segs[i], Segment::Block(b) if hides_ours(b, &[n], &[class_of(n)], areas.clone())));
            if let Some(i) = first { at.entry(i).or_default().push((n, *lvl)); }
        }
        count += at.values().map(Vec::len).sum::<usize>();
        // From the bottom up, so the places found stay right.
        for (i, group) in at.into_iter().rev() {
            segs.insert(i, Segment::Raw(blocks_for(o, &group, nl, campaign)));
        }
    }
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

    const NS: &str = "Show # $type->ut->rare $tier->j5a\n\tRarity Rare\n\tBaseType == \"Solar Amulet\"\n\tAreaLevel >= 65\n\tSetFontSize 40\n\n\
Show # $type->decorators->rareeg $tier->basicraredecorator\n\tRarity Rare\n\tAreaLevel >= 65\n\tSetFontSize 30\n\tContinue\n\n\
Hide # $type->hidelayer $tier->outdatedlevelflaska\n\tQuality 0\n\tClass == \"Life Flasks\"\n\tAreaLevel >= 15\n\n\
Hide # $type->hidelayer $tier->raresendgame\n\tRarity Rare\n\tClass == \"Amulets\" \"Rings\" \"Body Armours\"\n\tAreaLevel >= 65\n\tSetFontSize 18\n\n\
Hide # $type->leveling->rare->remaining $tier->any\n\tRarity Rare\n\tAreaLevel <= 64\n\n";

    #[test]
    fn goes_above_the_rare_hide_not_the_top() {
        let o = GoldRares { on: true, ..GoldRares::default() };
        let mut segs = parse_filter(NS);
        assert!(insert(&mut segs, &o, &any, "\n") > 0);
        let text = render_filter(&segs);
        let gold = text.find("Show # Rares for gold").unwrap();
        assert!(gold > text.find("basicraredecorator").unwrap(), "NeverSink's earlier rares keep their look");
        assert!(gold > text.find("outdatedlevelflaska").unwrap(), "a flask hide isn't a rare hide");
        assert!(gold < text.find("raresendgame").unwrap());
        assert!(text.contains("    Rarity Rare\n    BaseType == "));
        assert!(text.contains("SetTextColor 232 182 84 255"));
        // Maps' blocks say so; the campaign's are further down, above the levelling hide (19 Dec: two numbers).
        let maps = text.find("gold a square in maps").unwrap();
        assert!(text[maps..text.find("raresendgame").unwrap()].contains("AreaLevel >= 65"));
        let camp = text.find("gold a square in the campaign").unwrap();
        assert!(camp > text.find("raresendgame").unwrap() && camp < text.find("leveling->rare->remaining").unwrap());
        assert!(text[camp..].contains("AreaLevel < 65"));
        // Off: nothing changes.
        let mut segs = parse_filter(NS);
        assert_eq!(insert(&mut segs, &GoldRares::default(), &any, "\n"), 0);
        assert_eq!(render_filter(&segs), NS);
    }

    #[test]
    fn bases_neversink_shows_keep_his_look() {
        // Rare jewels aren't in his rare hide; they're shown further down and only the last "final" hide takes them.
        let f = "Hide # $type->hidelayer $tier->raresendgame\n\tRarity Rare\n\tClass == \"Rings\" \"Daggers\"\n\tAreaLevel >= 65\n\n\
Show # $type->jewels->generic $tier->anyrare\n\tRarity Rare\n\tClass == \"Jewels\"\n\n\
Hide # $type->hidelayer $tier->final\n\tClass == \"Rings\" \"Daggers\" \"Jewels\"\n\n";
        let mut segs = parse_filter(f);
        let n = insert(&mut segs, &GoldRares { on: true, ..GoldRares::default() }, &any, "\n");
        let text = render_filter(&segs);
        let end = text.find("raresendgame").unwrap();
        let first = &text[..end];
        assert!(first.contains("\"Gold Ring\"") && first.contains("\"Ritual Dagger\"") && !first.contains("\"Emerald\""));
        // Jewels go above the final hide, where NeverSink's own jewel block has already shown them.
        let fin = text.find("$tier->final").unwrap();
        assert!(text[text.find("anyrare").unwrap()..fin].contains("\"Emerald\""));
        assert!(n > 10);
    }

    #[test]
    fn campaign_hides_count_too() {
        // Everywhere since 19 Dec: the campaign's rare hide is the first that can hide the campaign's set.
        let f = "Hide # $type->leveling->rare->remaining $tier->any\n\tRarity Rare\n\tAreaLevel <= 64\n\n\
Hide # $type->hidelayer $tier->raresendgame\n\tRarity Rare\n\tAreaLevel >= 65\n\n";
        let mut segs = parse_filter(f);
        assert!(insert(&mut segs, &GoldRares { on: true, ..GoldRares::default() }, &any, "\n") > 0);
        let text = render_filter(&segs);
        assert!(text.find("in the campaign").unwrap() < text.find("remaining").unwrap());
        assert!(text.find("in maps").unwrap() > text.find("remaining").unwrap() && text.find("in maps").unwrap() < text.find("raresendgame").unwrap());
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
    fn rarity_and_class_checks() {
        let one = |s: &str| match parse_filter(s).into_iter().find(|x| matches!(x, Segment::Block(_))) { Some(Segment::Block(b)) => b, _ => panic!() };
        let n = ["Gold Ring"];
        let c = ["Rings"];
        let m = || 65..=100;
        assert!(hides_ours(&one("Hide\n\tRarity <= Rare\n\n"), &n, &c, m()));
        assert!(!hides_ours(&one("Hide\n\tRarity Normal Magic\n\n"), &n, &c, m()));
        assert!(!hides_ours(&one("Hide\n\tRarity < Rare\n\n"), &n, &c, m()));
        assert!(!hides_ours(&one("Hide\n\tClass == \"Boots\"\n\n"), &n, &c, m()));
        assert!(hides_ours(&one("Hide\n\tClass \"Ring\"\n\n"), &n, &c, m()));
        assert!(!hides_ours(&one("Show\n\tRarity Rare\n\n"), &n, &c, m()));
        assert!(hides_ours(&one("Minimal\n\tRarity Rare\n\n"), &n, &c, m()));
        assert!(!hides_ours(&one("Hide\n\tBaseType == \"Iron Ring\"\n\n"), &n, &c, m()));
        // Area levels: a campaign hide doesn't count for maps, and the other way round.
        assert!(!hides_ours(&one("Hide\n\tRarity Rare\n\tAreaLevel <= 64\n\n"), &n, &c, m()));
        assert!(hides_ours(&one("Hide\n\tRarity Rare\n\tAreaLevel <= 64\n\n"), &n, &c, 1..=64));
        assert!(!hides_ours(&one("Hide\n\tRarity Rare\n\tAreaLevel >= 65\n\n"), &n, &c, 1..=64));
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
