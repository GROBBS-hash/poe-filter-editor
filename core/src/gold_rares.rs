//! PoE 2 "Rares for gold" (17 Dec 2026, design A on Tiers › Gold plus a Home switch and Alt+G, which he picked):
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
    /// Show rares that sell for at least this much gold for each bag square they take.
    pub min_per_square: u32,
    /// Only from this item level (0 = any).
    pub min_ilvl: u32,
    /// Biggest item, in squares each way: 0 = any size, 2 = up to 2x2, 1 = one square only.
    pub max_size: u32,
    /// Also before maps (the campaign); off = maps only.
    pub campaign: bool,
    /// The look on the ground (None = the gold look below).
    pub look: Option<CustomStyle>,
}

impl Default for GoldRares {
    fn default() -> Self { Self { on: false, min_per_square: 600, min_ilvl: 0, max_size: 0, campaign: false, look: None } }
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

/// The bases that make the cut, each with the item level it needs: the lowest item level at which it sells for
/// `min_per_square` a square (0 = any, no line needed). Only names the game has (`known`).
pub fn picks(o: &GoldRares, known: &dyn Fn(&str) -> bool) -> Vec<(&'static str, u32)> {
    let t = table();
    // Maps start at 65, so without the campaign the lower bands never happen.
    let floor = if o.campaign { 0 } else { MAPS_FROM };
    let bands: Vec<u32> = t.bands.iter().copied().filter(|l| *l >= floor).collect();
    let Some(&lowest) = bands.first() else { return vec![] };
    let mut out = Vec::new();
    for b in &t.bases {
        if !b.fits(o.max_size) || !known(b.name()) { continue; }
        let Some(need) = bands.iter().copied().find(|l| b.per_square(&t.bands, *l) >= o.min_per_square.max(1)) else { continue };
        let lvl = if need <= lowest { 0 } else { need };
        out.push((b.name(), lvl.max(o.min_ilvl.min(100))));
    }
    out
}

fn quote(names: &[&str]) -> String {
    names.iter().map(|n| format!("\"{}\"", n.replace('"', ""))).collect::<Vec<_>>().join(" ")
}

/// The filter blocks for these picks: one per item level needed, rares only, in your look.
fn blocks_for(o: &GoldRares, picked: &[(&str, u32)], nl: &str) -> String {
    let mut levels: Vec<u32> = picked.iter().map(|(_, l)| *l).collect();
    levels.sort();
    levels.dedup();
    let look = o.look.clone().unwrap_or_else(default_look);
    let actions = style_actions(&look);
    let mut out = format!("# Rares for gold (live editor): rares that sell for {}+ gold a bag square. Switch it off in the app or with Alt+G.{nl}", o.min_per_square);
    for lvl in levels {
        let mut names: Vec<&str> = picked.iter().filter(|(_, l)| *l == lvl).map(|(n, _)| *n).collect();
        names.sort();
        out.push_str(&format!("Show # Rares for gold: {}+ gold a square{}{nl}", o.min_per_square,
            if lvl > 0 { format!(", item level {lvl}+") } else { String::new() }));
        out.push_str(&format!("    Rarity Rare{nl}"));
        out.push_str(&format!("    BaseType == {}{nl}", quote(&names)));
        if lvl > 0 { out.push_str(&format!("    ItemLevel >= {lvl}{nl}")); }
        if !o.campaign { out.push_str(&format!("    AreaLevel >= {MAPS_FROM}{nl}")); }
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
/// name list (if any) takes one of ours, and whose area level can be one we show in. Other conditions are ignored, so
/// in doubt it counts (our blocks then sit a little higher, which is safe).
fn hides_ours(b: &Block, names: &[&str], classes: &[&str], area_from: u32) -> bool {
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
        // Any area level we show in (area_from..=100) that passes?
        if !(area_from as i64..=100).any(|a| num_ok(&op, a, want)) { return false; }
    }
    true
}

/// Puts the blocks in: each base just above the first block that would hide it, so a base NeverSink shows (rare jewels,
/// good rings) keeps his look and only the ones he'd hide show up in yours. Returns how many bases went in (0 when it's
/// off, nothing makes the cut, or nothing hides them).
pub fn insert(segs: &mut Vec<Segment>, o: &GoldRares, known: &dyn Fn(&str) -> bool, nl: &str) -> usize {
    if !o.on { return 0; }
    let picked = picks(o, known);
    if picked.is_empty() { return 0; }
    let class_of = |n: &str| table().bases.iter().find(|b| b.name() == n).map(|b| b.class()).unwrap_or("");
    let names: Vec<&str> = picked.iter().map(|(n, _)| *n).collect();
    let mut classes: Vec<&str> = names.iter().map(|n| class_of(n)).collect();
    classes.sort();
    classes.dedup();
    let area_from = if o.campaign { 1 } else { MAPS_FROM };
    // After the editor's own section (your edits win over this).
    let start = segs.iter().position(|s| matches!(s, Segment::Raw(r) if r.contains(crate::rules::END))).map(|i| i + 1).unwrap_or(0);
    // The blocks that could hide any of them, then for each base the first of those that hides it.
    let hides: Vec<usize> = (start..segs.len()).filter(|&i| matches!(&segs[i], Segment::Block(b) if hides_ours(b, &names, &classes, area_from))).collect();
    let mut at: std::collections::BTreeMap<usize, Vec<(&str, u32)>> = Default::default();
    for (n, lvl) in &picked {
        let first = hides.iter().copied().find(|&i| matches!(&segs[i], Segment::Block(b) if hides_ours(b, &[n], &[class_of(n)], area_from)));
        if let Some(i) = first { at.entry(i).or_default().push((n, *lvl)); }
    }
    let count = at.values().map(Vec::len).sum();
    // From the bottom up, so the places found stay right.
    for (i, group) in at.into_iter().rev() {
        segs.insert(i, Segment::Raw(blocks_for(o, &group, nl)));
    }
    count
}

/// A full bag (60 squares) of the rares this shows, at a typical item level: the average gold a square of what makes
/// the cut, times 60. Rough: it counts every base the same, and real drops favour some.
pub fn full_bag(o: &GoldRares, known: &dyn Fn(&str) -> bool) -> u32 {
    let t = table();
    let picked = picks(o, known);
    if picked.is_empty() { return 0; }
    let lvl = if o.min_ilvl > 0 { o.min_ilvl } else if o.campaign { 65 } else { 75 };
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
        assert!(text.contains("    Rarity Rare\n    BaseType == ") && text.contains("    AreaLevel >= 65\n"));
        assert!(text.contains("SetTextColor 232 182 84 255"));
        // With the campaign on, the same first hide is still the spot (it's the first one that can hide ours).
        let mut segs = parse_filter(NS);
        assert!(insert(&mut segs, &GoldRares { campaign: true, ..o.clone() }, &any, "\n") > 0);
        let text = render_filter(&segs);
        assert!(!text[text.find("Show # Rares for gold").unwrap()..text.find("raresendgame").unwrap()].contains("AreaLevel"));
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
    fn campaign_only_hides_need_the_campaign() {
        let f = "Hide # $type->leveling->rare->remaining $tier->any\n\tRarity Rare\n\tAreaLevel <= 64\n\n\
Hide # $type->hidelayer $tier->raresendgame\n\tRarity Rare\n\tAreaLevel >= 65\n\n";
        let mut segs = parse_filter(f);
        assert!(insert(&mut segs, &GoldRares { on: true, ..GoldRares::default() }, &any, "\n") > 0);
        let text = render_filter(&segs);
        assert!(text.find("Show # Rares for gold").unwrap() > text.find("remaining").unwrap(), "maps only: the campaign hide isn't ours");
        let mut segs = parse_filter(f);
        assert!(insert(&mut segs, &GoldRares { on: true, campaign: true, ..GoldRares::default() }, &any, "\n") > 0);
        let text = render_filter(&segs);
        assert!(text.find("Show # Rares for gold").unwrap() < text.find("remaining").unwrap());
    }

    #[test]
    fn rarity_and_class_checks() {
        let one = |s: &str| match parse_filter(s).into_iter().find(|x| matches!(x, Segment::Block(_))) { Some(Segment::Block(b)) => b, _ => panic!() };
        let n = ["Gold Ring"];
        let c = ["Rings"];
        assert!(hides_ours(&one("Hide\n\tRarity <= Rare\n\n"), &n, &c, 65));
        assert!(!hides_ours(&one("Hide\n\tRarity Normal Magic\n\n"), &n, &c, 65));
        assert!(!hides_ours(&one("Hide\n\tRarity < Rare\n\n"), &n, &c, 65));
        assert!(!hides_ours(&one("Hide\n\tClass == \"Boots\"\n\n"), &n, &c, 65));
        assert!(hides_ours(&one("Hide\n\tClass \"Ring\"\n\n"), &n, &c, 65));
        assert!(!hides_ours(&one("Show\n\tRarity Rare\n\n"), &n, &c, 65));
        assert!(hides_ours(&one("Minimal\n\tRarity Rare\n\n"), &n, &c, 65));
        assert!(!hides_ours(&one("Hide\n\tBaseType == \"Iron Ring\"\n\n"), &n, &c, 65));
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
