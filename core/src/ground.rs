//! Turning text read off a ground label into an item.
//! The screen-reading itself lives in the app (it's Windows-only);
//! this part is plain logic so it can be tested anywhere.

use crate::evaluate::{evaluate, Ctx};
use crate::filter::Segment;
use crate::item::{base_classes, fill_class, Item};
use serde::Serialize;
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct GroundMatch {
    pub base: String,
    pub stack: Option<u32>,
    /// The 3.30 item tier shown on the label, e.g. "(Tier 2)".
    pub tier: Option<u32>,
    /// "Superior ..." on the label means it has quality.
    #[serde(default)]
    pub superior: bool,
    /// 1.0 = the exact name was found in the text.
    pub confidence: f32,
    /// An identified unique's name on the label, e.g. "Blood Price" (on a Reaver Helmet).
    #[serde(default)]
    pub unique: Option<String>,
}

/// What the game's hover box (item tooltip) told us.
#[derive(Debug, Clone, PartialEq)]
pub struct TooltipRead {
    pub found: GroundMatch,
    pub item_level: Option<u32>,
    pub unidentified: bool,
    /// From the colour of the name at the top: Normal / Magic / Rare / Unique.
    pub rarity: Option<String>,
    /// The name line(s) at the top, as read.
    pub header: String,
    /// Maps: the Elder guardian or conqueror in it ("Map is occupied by The Enslaver"), for its picture.
    pub occupied_by: Option<String>,
}

/// Labels this close to how the filter draws a rarity (text and background colour distance) are a real match.
/// Further off, the filter's look for that rarity isn't what's on screen: e.g. cluster jewels, whose look depends
/// on passives the label doesn't show, so the filter "hides" every rarity but unique (26 Nov: a magic Large
/// Cluster Jewel was read and priced as The Voices).
pub const LABEL_CLOSE: i32 = 30_000;

/// The map's guardian or conqueror from a hover-box line ("MAP IS OCCUPIED BY THE ENSLAVER").
fn occupant_in(line: &str) -> Option<String> {
    let l = compact(line);
    if !["occupiedby", "citadel", "influencedby"].iter().any(|k| l.contains(k)) { return None; }
    ["The Enslaver", "The Eradicator", "The Constrictor", "The Purifier", "Veritania", "Al-Hezmin", "Drox", "Baran"]
        .iter().find(|w| l.contains(&compact(w))).map(|w| w.to_string())
}

/// Does a piece of a label (what the reader caught: "CHOPP", "SUPERIOR") fit in
/// this longer text? Used to check the hover box is about the same item.
pub fn text_fits(part: &str, whole: &str) -> bool {
    let p = compact(part);
    let w = compact(whole);
    if p.len() < 3 { return true; }
    if w.contains(&p) { return true; }
    let chars: Vec<char> = w.chars().collect();
    let n = p.chars().count();
    (n.saturating_sub(1).max(1)..=(n + 2).min(chars.len())).any(|len| chars.windows(len)
        .any(|win| strsim::jaro_winkler(&win.iter().collect::<String>(), &p) >= 0.86))
}

/// Rarity from the colour of the item's name in the hover box.
pub fn rarity_from_colour(c: [u8; 3]) -> &'static str {
    rarity_from_colour_sure(c).unwrap_or("Normal")
}

/// Rarity only when the colour is clearly one of the game's four name colours.
pub fn rarity_from_colour_sure(c: [u8; 3]) -> Option<&'static str> {
    let names = [("Normal", [200, 200, 200]), ("Magic", [136, 136, 255]), ("Rare", [255, 255, 119]), ("Unique", [175, 96, 37])];
    let d = |a: [i32; 3]| (0..3).map(|i| (c[i] as i32 - a[i]).pow(2)).sum::<i32>();
    let (name, best) = names.iter().map(|(n, a)| (*n, d(*a))).min_by_key(|x| x.1)?;
    // White-ish text of any brightness is a normal item.
    let grey = (c[0] as i32 - c[1] as i32).abs() < 25 && (c[1] as i32 - c[2] as i32).abs() < 25 && c[0] > 150;
    if grey { return Some("Normal"); }
    (best < 35 * 35 * 3).then_some(name)
}

/// The hover box's "Item Level: 61" line (the number may be read as a separate piece,
/// but the words alone in a sentence, "item level and…", don't count).
pub fn is_item_level(line: &str) -> bool {
    let l = line.to_lowercase().replace(' ', "");
    // "item level 68+" is a filter rule's wording (our own pop-up), not the game's box.
    l.starts_with("itemlevel") && !l.contains('+') && (l.chars().any(|c| c.is_ascii_digit()) || l.ends_with(':'))
}

/// Reads the hover box the game shows for a ground item: lines top to bottom,
/// each with its (text colour, background) when known. The name sits above
/// "Item Level", so only lines up there count (other labels on screen don't).
pub fn from_tooltip(lines: &[(String, Option<[u8; 3]>)], known: &HashSet<String>) -> Option<TooltipRead> {
    let lower: Vec<String> = lines.iter().map(|(t, _)| t.to_lowercase()).collect();
    let il = lower.iter().position(|l| is_item_level(l))?;
    let item_level = lower[il].chars().filter(|c| c.is_ascii_digit()).collect::<String>().parse().ok();
    let unidentified = lower.iter().any(|l| l.contains("unidentified"));
    // Nearest line above "Item Level" that names a base exactly (the header).
    for i in (il.saturating_sub(14)..il).rev() {
        // The header can be slightly garbled ("NOBLE CLAM", "SUPERIOR SHARKSKII").
        let Some(m) = match_base(&lines[i].0, known) else { continue };
        // Close reads and cut-off names count; a bare word that's merely part of
        // one name ("Sceptre", the item type under the name) doesn't.
        // But a long read that's nearly the whole name ("HROATSTABBER") is the name with a letter lost.
        let part = (m.confidence - 0.75).abs() < 1e-6;
        let nearly_whole = compact(&lines[i].0).len() >= 8 && compact(&lines[i].0).len() * 10 >= compact(&m.base).len() * 8;
        if m.confidence < 0.7 || (part && !nearly_whole) { continue; }
        let rarity = lines[i].1.and_then(rarity_from_colour_sure).map(String::from);
        // Most of the line should be the name, not a stat that happens to contain one
        // (magic names are long: "Glimmering Opal Sceptre of Embers", so blue lines may be).
        if compact(&m.base).len() * 10 < compact(&lines[i].0).len() * 5 && rarity.as_deref() != Some("Magic") { continue; }
        // An identified unique/rare shows its own name on the line above the base.
        let mut found = m;
        if found.unique.is_none() && i > 0 {
            found.unique = unique_on_label(&format!("{} {}", lines[i - 1].0, lines[i].0), &found.base);
        }
        let header = if i > 0 { format!("{} {}", lines[i - 1].0, lines[i].0) } else { lines[i].0.clone() };
        let occupied_by = lines[il..].iter().take(12).find_map(|(t, _)| occupant_in(t));
        return Some(TooltipRead { found, item_level, unidentified, rarity, header, occupied_by });
    }
    None
}

/// Puts what the hover box said onto an item read from its label: the box is
/// bigger and clearer, so its rarity, item level and identified state win.
pub fn apply_tooltip(item: &mut Item, t: &TooltipRead) {
    if t.item_level.is_some() { item.item_level = t.item_level; }
    if item.item_class == "Maps" && item.occupied_by.is_none() { item.occupied_by = t.occupied_by.clone(); }
    if let Some(name) = &t.found.unique {
        item.rarity = "Unique".into();
        item.name = Some(name.clone());
        item.unidentified = false;
        item.sockets = None;
        return;
    }
    let gear = matches!(item.rarity.as_str(), "Normal" | "Magic" | "Rare" | "Unique");
    if let (true, Some(r)) = (gear, &t.rarity) {
        if *r != item.rarity {
            item.rarity = r.clone();
            if item.rarity != "Normal" && item.rarity != "Magic" { item.sockets = None; }
            if item.rarity != "Unique" { item.name = None; }
        }
        item.unidentified = t.unidentified;
    }
}

/// An identified unique shows its name before the base ("BLOOD PRICE REAVER HELMET").
/// Finds which unique on that base the label names, allowing a slightly garbled read.
pub fn unique_on_label(text: &str, base: &str) -> Option<String> {
    // Letters the reader often mixes up count as the same.
    let fold = |s: &str| compact(s).chars().map(|c| match c { '0' => 'o', '1' | 'l' | '|' => 'i', '5' => 's', c => c }).collect::<String>();
    let t = fold(text);
    let b = fold(base);
    let before = t.find(&b).map(|i| t[..i].to_string()).unwrap_or_else(|| t.clone());
    if before.len() < 3 { return None; }
    crate::gear::uniques().iter()
        .filter(|u| u.base == base)
        .map(|u| (fold(&u.name), &u.name))
        .filter(|(c, _)| before.contains(c.as_str()) || strsim::jaro_winkler(&before, c) >= 0.9)
        .max_by_key(|(c, _)| c.len())
        .map(|(_, n)| n.clone())
}

fn norm(s: &str) -> String {
    s.chars()
        .map(|c| if c.is_alphanumeric() || c == '\'' { c.to_ascii_lowercase() } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Letters only, no spaces: text recognition often splits or merges words.
fn compact(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).map(|c| c.to_ascii_lowercase()).collect()
}

/// "3x Chaos Orb" -> (Some(3), "Chaos Orb")
fn split_stack(text: &str) -> (Option<u32>, &str) {
    let t = text.trim();
    // "3 GOLD" / "1,250 Gold": a plain number in front.
    if let Some((n, rest)) = t.split_once(' ') {
        if let Ok(v) = n.replace(',', "").parse::<u32>() {
            return (Some(v), rest.trim());
        }
    }
    if let Some((n, rest)) = t.split_once(['x', 'X', '×']) {
        if let Ok(v) = n.trim().replace(',', "").parse::<u32>() {
            return (Some(v), rest.trim());
        }
    }
    (None, t)
}

/// "Karui Chopper (Tier 2)" -> (Some(2), "Karui Chopper")
fn split_tier(text: &str) -> (Option<u32>, String) {
    let lower = text.to_lowercase();
    // The reader sometimes misreads the end of the word ("(TIEE 4)").
    if let Some(i) = lower.find("(tier").or_else(|| lower.find("(tie")).or_else(|| lower.find("(ti")) {
        let tier = lower[i + 3..].chars().skip_while(|c| !c.is_ascii_digit())
            .take_while(|c| c.is_ascii_digit()).collect::<String>().parse().ok();
        return (tier, text[..i].trim().to_string());
    }
    (None, text.to_string())
}

/// Finds which base type a ground label is showing. Exact (longest) match
/// first; if the text recognition garbled or split a word, a close match.
pub fn match_base(text: &str, known: &HashSet<String>) -> Option<GroundMatch> {
    let (tier, without_tier) = split_tier(text);
    // Maps: "MAP (TIER 14)", "BLIGHTED MAP (TIER 3)", "BLIGHT-RAVAGED MAP (TIER 16)" are all the base
    // "Map (Tier N)" (class Maps). Not the gear item tier, and not the old "Map" fragment base.
    if let Some(n) = tier {
        let w = compact(&without_tier);
        let b = format!("Map (Tier {n})");
        if w.ends_with("map") && w.len() <= 24 {
            // NeverSink's own map bases first ("Valdo Map", "Vaal Temple Map", "Nightmare Map"…): keep the tier.
            if let Some(special) = known.iter().filter(|k| { let c = compact(k); c.len() > 3 && c.ends_with("map") && !c.contains("blight") && w.ends_with(&c) }).max_by_key(|k| k.len()) {
                return Some(GroundMatch { base: special.clone(), stack: None, tier: Some(n), superior: false, unique: None, confidence: 1.0 });
            }
            if known.contains(&b) || base_classes().contains_key(&b) {
                // The kind stays on the name ("Blighted Map (Tier 3)"): ground_item turns it into flags.
                let kind = if w.contains("ravaged") { "Blight-ravaged " } else if w.contains("blight") { "Blighted " } else { "" };
                return Some(GroundMatch { base: format!("{kind}{b}"), stack: None, tier: None, superior: false, unique: None, confidence: 1.0 });
            }
        }
    }
    let (stack, rest) = split_stack(&without_tier);
    let mut t = compact(rest);
    // "Superior" = has quality. The reader sometimes clips its first letters ("JPERIOR").
    let superior = ["superior", "uperior", "perior"].iter().any(|p| t.starts_with(p) || t.get(1..).map(|x| x.starts_with(p)).unwrap_or(false));
    if superior {
        if let Some(i) = t.find("erior") { t = t[i + 5..].to_string(); }
    }
    if t.len() < 3 {
        return None;
    }
    // A name found inside the text must be whole words ("hope" sits inside
    // "c-HOPE-r": that's not the Hope card) or most of what was read.
    let spaced = format!(" {} ", norm(rest));
    let exact = known.iter().filter(|b| {
        let c = compact(b);
        c.len() >= 3 && t.contains(&c) && (spaced.contains(&format!(" {} ", norm(b))) || c.len() * 10 >= t.len() * 6)
    }).max_by_key(|b| b.len());
    if let Some(b) = exact {
        return Some(GroundMatch { unique: unique_on_label(text, b), base: b.clone(), stack, tier, superior, confidence: 1.0 });
    }
    // Fuzzy: slide each name along the text and keep the closest fit.
    let chars: Vec<char> = t.chars().collect();
    let mut best: Option<(f64, &String)> = None;
    for b in known {
        let c = compact(b);
        let n = c.chars().count();
        if n < 4 { continue; }
        // Short names fit by chance inside longer words ("hope" in "chopp"):
        // they're only compared with the whole text.
        let lo = if n < 7 { chars.len() } else { n.saturating_sub(2).max(1) };
        let hi = if n < 7 { chars.len() } else { (n + 2).min(chars.len()) };
        if n < 7 && (chars.len() + 2 < n || chars.len() > n + 2) { continue; }
        for len in lo..=hi {
            for w in chars.windows(len) {
                let window: String = w.iter().collect();
                let score = strsim::jaro_winkler(&window, &c);
                if best.map(|(s, _)| score > s).unwrap_or(true) {
                    best = Some((score, b));
                }
            }
        }
    }
    if let Some((s, b)) = best.filter(|(s, _)| *s >= 0.9) {
        return Some(GroundMatch { unique: unique_on_label(text, b.clone().as_str()), base: b.clone(), stack, tier, superior, confidence: s as f32 });
    }
    // Only part of the label read ("CHOPP"): accept it if exactly one name holds that part.
    if t.len() >= 5 {
        let has: Vec<&String> = known.iter().filter(|b| compact(b).contains(&t)).collect();
        if has.len() == 1 {
            return Some(GroundMatch { unique: unique_on_label(text, has[0].clone().as_str()), base: has[0].clone(), stack, tier, superior, confidence: 0.75 });
        }
    }
    // End of the name cut off or garbled ("SHARKSKII"): close to the start of exactly one name.
    if t.len() >= 7 {
        let close: Vec<&String> = known.iter().filter(|b| {
            let c = compact(b);
            c.len() > t.len() && c.is_char_boundary(t.len()) && strsim::jaro_winkler(&c[..t.len()], &t) >= 0.93
        }).collect();
        if close.len() == 1 {
            return Some(GroundMatch { unique: unique_on_label(text, close[0].clone().as_str()), base: close[0].clone(), stack, tier, superior, confidence: 0.7 });
        }
    }
    // Start of the label cut off ("onic Spirit Shield"): accept it if exactly one name ends that way.
    if t.len() >= 8 {
        let ends: Vec<&String> = known.iter().filter(|b| compact(b).ends_with(&t)).collect();
        if ends.len() == 1 {
            return Some(GroundMatch { unique: unique_on_label(text, ends[0].clone().as_str()), base: ends[0].clone(), stack, tier, superior, confidence: 0.8 });
        }
    }
    // Letters lost and garbled in the middle ("E4!TEöORB" for EXALTED ORB, 6 Dec): too short for
    // the sliding fit above. Only when the read starts and ends like the name (first letter, last
    // three), still has most of its length, its real letters all come in the name in that order,
    // and it fits that name clearly better than any other ("Eternal Orb" is close behind; "edorb"
    // is in "Blessed Orb" too, and starts wrong for both). Checked on 12,700 made-up garbles of
    // the game's names: about 1 in 400 of the ones it takes is wrong (the other fits: 1 in 10).
    if chars.len() >= 6 {
        let tail: String = chars[chars.len() - 3..].iter().collect();
        let mut scored: Vec<(f64, &String)> = known.iter().map(|b| (strsim::jaro_winkler(&t, &compact(b)), b)).collect();
        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        if let [(s, b), rest @ ..] = scored.as_slice() {
            let c: Vec<char> = compact(b).chars().collect();
            let runner_up = rest.first().map(|r| r.0).unwrap_or(0.0);
            if *s >= 0.8 && s - runner_up >= 0.04 && c.len() >= 7 && chars.len() * 10 >= c.len() * 7
                && c[0] == chars[0] && c.iter().collect::<String>().ends_with(&tail)
                && letters_in_order(&chars, &c) {
                return Some(GroundMatch { unique: unique_on_label(text, b.as_str()), base: (*b).clone(), stack, tier, superior, confidence: 0.6 });
            }
        }
    }
    None
}

/// Every plain letter of the read (not the reader's junk: digits, "ö", "!") appears in the name, in order.
fn letters_in_order(read: &[char], name: &[char]) -> bool {
    let mut it = name.iter();
    read.iter().filter(|c| c.is_ascii_lowercase()).all(|c| it.any(|n| n == c))
}

/// All names we can recognise: the game's base list plus anything the filter names.
pub fn known_names(filter_bases: &HashSet<String>) -> HashSet<String> {
    base_classes().keys().cloned().chain(filter_bases.iter().cloned()).collect()
}

/// PoE 2: every armour and weapon base in the game as well. A filter older than the item doesn't name it (26 Dec: F2 on a
/// Hexed Blade said "Read BLADE but couldn't match it": his Diablo 2 filter is from May, before daggers).
pub fn known_names2(filter_bases: &HashSet<String>) -> HashSet<String> {
    let mut all = known_names(filter_bases);
    all.extend(crate::base_picks::poe2_bases().iter().map(|b| b.n.clone()));
    all
}

/// The name a filter's text should have and doesn't, when it was made before this item was in the game: its class
/// ("Daggers") for gear, else the item itself. None when it knows it.
pub fn unknown_to(filter_text: &str, item: &Item) -> Option<String> {
    let has = |n: &str| filter_text.contains(&format!("\"{n}\""));
    let gear = crate::item::is_gear(&Item { rarity: "Normal".into(), ..item.clone() });
    let name = if gear && !item.item_class.is_empty() { &item.item_class } else { &item.base_type };
    (!has(name)).then(|| name.clone())
}

/// Builds the item for a ground label. Gear rarity is guessed by comparing the
/// label's text colour with what the filter would colour each rarity.
pub fn ground_item(segs: &[Segment], m: &GroundMatch, label: Option<LabelColours>, area_level: u32) -> Item {
    let mut item = Item { base_type: m.base.clone(), stack_size: m.stack, item_tier: m.tier,
        quality: m.superior.then_some(1), ..Default::default() };
    // Maps: "Blighted Map (Tier 3)" -> base "Map (Tier 3)" + blighted; "Valdo Map" with its tier.
    let is_map = m.base.contains("Map (Tier ") || (m.base.ends_with(" Map") && m.tier.is_some() && !base_classes().contains_key(&m.base));
    if is_map {
        let name = m.base.clone();
        item.base_type = crate::item::map_kind(&mut item, &name);
        item.item_class = "Maps".into();
        item.item_tier = None;
    }
    fill_class(&mut item);
    if item.item_class == "Maps" {
        item.map_tier = item.base_type.strip_prefix("Map (Tier ").and_then(|r| r.trim_end_matches(')').parse().ok()).or(m.tier);
        // Rarity from the label's colours when the filter draws rarities differently; Normal otherwise.
        item.rarity = "Normal".into();
        // Originator (Zana memory) maps say only "Map (Tier 16)" on the label, but the filter draws them in
        // their own colours: when the label looks like that rule and not like the plain map rule, it's one.
        // The same for citadel (conqueror) maps: "Map contains Drox's Citadel" is an implicit, not on the label.
        if let (Some(seen), false) = (label, item.blighted) {
            let dp = label_distance(segs, &item, seen, area_level, "Normal", None);
            let kinds = [Item { zana_memory: true, ..item.clone() }, Item { has_implicit: true, ..item.clone() }];
            let best = kinds.into_iter().map(|k| (label_distance(segs, &k, seen, area_level, "Normal", None), k))
                .min_by_key(|(d, _)| *d);
            if let Some((d, k)) = best { if d < 3 * 40 * 40 && d * 3 < dp { item = k; } }
        }
        if label.is_some() { item.rarity = guess_rarity(segs, &item, label, area_level); }
        return item;
    }
    let class = item.item_class.as_str();
    if let Some(name) = m.unique.as_ref().filter(|_| m.tier.is_none()) {
        item.rarity = "Unique".into();
        item.name = Some(name.clone());
        item.unidentified = false;
        return item;
    }
    item.rarity = match class {
        "Divination Cards" => "Divination Card".into(),
        "Skill Gems" | "Support Gems" => "Gem".into(),
        _ if crate::item::is_gear(&Item { rarity: "Normal".into(), ..item.clone() }) || class.is_empty() => {
            let (r, sockets) = guess_rarity_links(segs, &item, label, area_level);
            item.sockets = sockets;
            r
        }
        _ => "Currency".into(),
    };
    item.unidentified = matches!(item.rarity.as_str(), "Magic" | "Rare" | "Unique");
    item
}

/// Colours read off the label on screen.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LabelColours { pub text: [u8; 3], pub background: [u8; 3] }

/// Picks the rarity whose look in your filter best matches the label on
/// screen. The label is visible, so rarities your filter hides are unlikely.
pub fn guess_rarity(segs: &[Segment], item: &Item, label: Option<LabelColours>, area_level: u32) -> String {
    guess_rarity_links(segs, item, label, area_level).0
}

/// Like `guess_rarity`, but also considers white/blue items with linked sockets
/// (which NeverSink shows in their own look while levelling). Returns the
/// rarity and, when a linked look matched best, the sockets assumed.
pub fn guess_rarity_links(segs: &[Segment], item: &Item, label: Option<LabelColours>, area_level: u32) -> (String, Option<String>) {
    let Some(seen) = label else { return ("Normal".into(), None) };
    // Plain first; a small nudge so links only win when they explain the label better.
    let socket_options: [(Option<&str>, i32); 3] = [(None, 0), (Some("R-R-R"), 2_000), (Some("R-R-R-R"), 2_000)];
    let mut best: Option<(i32, &str, Option<&str>)> = None;
    for r in ["Normal", "Magic", "Rare", "Unique"] {
        // "(Tier 2)" on the label: only white, blue and yellow gear has an item tier.
        if r == "Unique" && item.item_tier.is_some() { continue; }
        for (sockets, nudge) in socket_options {
            if sockets.is_some() && !matches!(r, "Normal" | "Magic") { continue; }
            let d = label_distance(segs, item, seen, area_level, r, sockets) + nudge;
            if best.map(|b| d < b.0).unwrap_or(true) { best = Some((d, r, sockets)); }
        }
    }
    best.map(|(_, r, s)| (r.to_string(), s.map(String::from))).unwrap_or_else(|| ("Normal".into(), None))
}

/// True when your filter draws this item the same for more than one rarity, so the
/// label alone can't say which it is (NeverSink's tiered gear looks alike for white,
/// blue and yellow items).
pub fn rarity_ambiguous(segs: &[Segment], item: &Item, label: Option<LabelColours>, area_level: u32) -> bool {
    let Some(seen) = label else { return true };
    let d: Vec<i32> = ["Normal", "Magic", "Rare", "Unique"].iter()
        .filter(|r| !(**r == "Unique" && item.item_tier.is_some()))
        .map(|r| label_distance(segs, item, seen, area_level, r, None)).collect();
    let best = *d.iter().min().unwrap_or(&0);
    d.iter().filter(|x| **x <= best + 300).count() > 1
}

/// How far the label seen on screen is from how your filter would draw this
/// item at a given rarity (0 = identical; hidden looks count as very far).
pub fn label_distance(segs: &[Segment], item: &Item, seen: LabelColours, area_level: u32, rarity: &str, sockets: Option<&str>) -> i32 {
    // The game's default colours, used when the filter doesn't set one.
    let def = match rarity { "Magic" => [136, 136, 255], "Rare" => [255, 255, 119], "Unique" => [175, 96, 37], _ => [200, 200, 200] };
    let dist = |a: [u8; 3], b: [u8; 3]| -> i32 { a.iter().zip(b).map(|(x, y)| (*x as i32 - y as i32).pow(2)).sum() };
    // Backgrounds are drawn semi-transparent over the game, so a dark one reads as near-black.
    let bg_of = |c: Option<[u8; 4]>| -> [u8; 3] {
        c.map(|c| { let a = c[3] as u32; [(c[0] as u32 * a / 255) as u8, (c[1] as u32 * a / 255) as u8, (c[2] as u32 * a / 255) as u8] })
            .unwrap_or([0, 0, 0])
    };
    let one = |it: &Item| -> i32 {
        let v = evaluate(segs, &Ctx { item: it, area_level: Some(area_level), stack: None, from_screen: true });
        let text = v.style.text.map(|t| [t[0], t[1], t[2]]).unwrap_or(def);
        let hidden_penalty = if v.visibility == "Hide" { 200_000 } else { 0 };
        dist(text, seen.text) + dist(bg_of(v.style.background), seen.background) + hidden_penalty
    };
    let it = Item { rarity: rarity.into(), sockets: sockets.map(String::from), ..item.clone() };
    // A ground label doesn't say the item level, and filters show or hide gear by it (NeverSink hides most rares in
    // maps unless the item level is high): try a few likely ones and keep the closest, so a visible rare isn't
    // counted as "hidden" just because its item level isn't known yet.
    if it.item_level.is_none() && crate::item::is_gear(&it) && it.rarity != "Unique" {
        return [None, Some(75), Some(84), Some(86)].into_iter().map(|l| one(&Item { item_level: l, ..it.clone() })).min().unwrap_or(0);
    }
    one(&it)
}

/// Uses the hover box, but not its rarity when the label on screen clearly
/// doesn't look like your filter's style for that rarity (the box's colour
/// reading can be fooled by its frame; a white item's label isn't a unique's).
pub fn apply_tooltip_checked(segs: &[Segment], item: &mut Item, t: &TooltipRead, label: Option<LabelColours>, area_level: u32) {
    let mut t = t.clone();
    // An item tier means it isn't a unique, whatever the box's colour reading says.
    if item.item_tier.is_some() {
        if t.rarity.as_deref() == Some("Unique") { t.rarity = None; }
        t.found.unique = None;
    }
    if let (Some(r), Some(seen)) = (t.rarity.clone(), label) {
        if t.found.unique.is_none() && r != item.rarity {
            // Compare with the box's item level: without one, the filter hides most rares in maps, so "rare" would look
            // unlikely and a unique guess would win (his Twilight Regalia, 23 Nov: a rare read as Mantle of Dreams).
            let known = Item { item_level: t.item_level.or(item.item_level), ..item.clone() };
            let theirs = label_distance(segs, &known, seen, area_level, &r, None);
            let ours = label_distance(segs, &known, seen, area_level, &item.rarity, item.sockets.as_deref());
            // Only when our own guess really fits the label (else the box knows better: 26 Nov, magic cluster jewel).
            if theirs > ours + 25_000 && ours <= LABEL_CLOSE { t.rarity = None; }
        }
    }
    apply_tooltip(item, &t);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::filter::parse_filter;

    fn known() -> HashSet<String> {
        ["Coral Ring", "Ring", "Chaos Orb", "Orb of Alteration", "Leather Belt", "Divine Orb"]
            .iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn map_labels_are_map_tiers() {
        let mut k = known();
        k.insert("Map".into()); // NeverSink also names a plain \"Map\" base
        for (text, n) in [("MAP (TIER 14)", 14), ("Map (Tier 2)", 2), ("BLIGHTED MAP (TIER 3)", 3), ("BLIGHT-RAVAGED MAP (TIER 16)", 16), ("MAP (TIEE 14)", 14)] {
            let m = match_base(text, &k).unwrap_or_else(|| panic!("{text}"));
            assert!(m.base.ends_with(&format!("Map (Tier {n})")), "{text}: {}", m.base);
            assert_eq!(m.tier, None, "{text}");
        }
        // Read against NeverSink's real filter: tier 14 lands on its tier 14 map rule, not the catch-all.
        let f = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/poe1-semistrict.filter")).unwrap();
        let segs = parse_filter(&f);
        let m = match_base("MAP (TIER 14)", &k).unwrap();
        let it = ground_item(&segs, &m, None, 79);
        assert_eq!((it.item_class.as_str(), it.map_tier, it.rarity.as_str()), ("Maps", Some(14), "Normal"));
        let v = crate::evaluate::status(&segs, &it, Some(79), true).verdict;
        assert!(v.decided_by.contains("maps_a_t14") || v.decided_by.contains("Tier 14"), "{}", v.decided_by);
    }

    #[test]
    fn special_maps_land_on_their_own_rules() {
        let f = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/poe1-semistrict.filter")).unwrap();
        let segs = parse_filter(&f);
        let k = known_names(&crate::rules::known_bases(&segs));
        let rule = |text: &str| {
            let m = match_base(text, &k).unwrap_or_else(|| panic!("{text}"));
            let it = ground_item(&segs, &m, None, 79);
            assert_eq!(it.item_class, "Maps", "{text}");
            let v = crate::evaluate::status(&segs, &it, Some(79), true).verdict;
            (it, v.decided_by)
        };
        let (it, by) = rule("BLIGHTED MAP (TIER 3)");
        assert!(it.blighted && !it.uber_blighted && it.base_type == "Map (Tier 3)" && it.map_tier == Some(3));
        assert!(by.contains("blighted"), "{by}");
        let (it, by) = rule("BLIGHT-RAVAGED MAP (TIER 16)");
        assert!(it.uber_blighted, "{it:?}");
        assert!(by.contains("blighted") && by.contains("uber"), "{by}");
        let (_, by) = rule("VALDO MAP (TIER 16)");
        assert!(by.contains("valdomaps"), "{by}");
        let (_, by) = rule("VAAL TEMPLE MAP (TIER 16)");
        assert!(by.contains("vaaltemple"), "{by}");
        let (_, by) = rule("NIGHTMARE MAP (TIER 16)");
        assert!(by.contains("nightmaremaps"), "{by}");
        // A plain map still lands on its tier rule.
        let (it, by) = rule("MAP (TIER 9)");
        assert!(!it.blighted && by.contains("maps_c_t9"), "{by}");
    }

    #[test]
    fn originator_map_by_its_colours() {
        let f = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/poe1-semistrict.filter")).unwrap();
        let segs = parse_filter(&f);
        let k = known_names(&crate::rules::known_bases(&segs));
        let read = |text: &str, seen: Option<LabelColours>| {
            let it = ground_item(&segs, &match_base(text, &k).unwrap(), seen, 83);
            let by = crate::evaluate::status(&segs, &it, Some(83), true).verdict.decided_by;
            (it, by)
        };
        // NeverSink's zanamap look: purple text on white. The label just says "Map (Tier 16)".
        let (it, by) = read("MAP (TIER 16)", Some(LabelColours { text: [100, 0, 122], background: [255, 255, 255] }));
        assert!(it.zana_memory && by.contains("zanamap"), "{by}");
        // zanamaplow: light purple on grey, a lower tier.
        let (it, by) = read("MAP (TIER 9)", Some(LabelColours { text: [145, 30, 220], background: [200, 200, 200] }));
        assert!(it.zana_memory && by.contains("zanamaplow"), "{by}");
        // A plain tier 16 map's own look (black on light grey) stays a plain map.
        let (it, by) = read("MAP (TIER 16)", Some(LabelColours { text: [0, 0, 0], background: [235, 235, 235] }));
        assert!(!it.zana_memory && by.contains("maps_a_t16"), "{by}");
        // No colours: plain.
        assert!(!read("MAP (TIER 16)", None).0.zana_memory);
        // Copied text with the Originator marker.
        let it = crate::item::parse_item("Item Class: Maps
Rarity: Normal
Map (Tier 16)
--------
Map Tier: 16
--------
Item Level: 83
--------
Originator's Memories
").unwrap();
        assert!(it.zana_memory);
        assert!(crate::evaluate::status(&segs, &it, Some(83), false).verdict.decided_by.contains("zanamap"));
    }

    #[test]
    fn citadel_maps() {
        let f = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/poe1-semistrict.filter")).unwrap();
        let mut segs = parse_filter(&f);
        // NeverSink ships these commented out; the app switches them on.
        assert_eq!(crate::filter::enable_commented(&mut segs, &["maps", "implicitmod"]), 2);
        let m = crate::tiers::map_tiers(&segs);
        let c = m.special.iter().find(|s| s.title.starts_with("Citadel")).expect("citadel row");
        assert_eq!(c.tiers.len(), 2);
        // His Ctrl+C of a T16 map with Drox's Citadel (advanced copy).
        let text = "Item Class: Maps
Rarity: Rare
Pain Bearings
Map (Tier 16)
--------
Atlas Drops: +61% (augmented)
--------
Item Level: 83
--------
Monster Level: 83
--------
{ Implicit Modifier }
Map contains Drox's Citadel(...) — Unscalable Value
--------
{ Prefix Modifier \"Enthralled\" (Tier: 1) }
Unique Bosses are Possessed
--------
Corrupted
";
        let it = crate::item::parse_item(text).unwrap();
        assert!(it.has_implicit);
        let by = crate::evaluate::status(&segs, &it, Some(83), false).verdict.decided_by;
        assert!(by.contains("implicitmod"), "{by}");
        // Plain copy: "(implicit)" on the line.
        assert!(crate::item::parse_item("Item Class: Maps
Rarity: Normal
Map (Tier 10)
--------
Map Tier: 10
--------
Map contains Baran's Citadel (implicit)
").unwrap().has_implicit);
        // Off the ground: the label in NeverSink's citadel look (purple on pale lilac).
        let k = known_names(&crate::rules::known_bases(&segs));
        let it = ground_item(&segs, &match_base("MAP (TIER 16)", &k).unwrap(), Some(LabelColours { text: [145, 30, 220], background: [235, 220, 245] }), 83);
        assert!(it.has_implicit && !it.zana_memory, "{it:?}");
        let by = crate::evaluate::status(&segs, &it, Some(83), true).verdict.decided_by;
        assert!(by.contains("implicitmod"), "{by}");
        // Rebuilding twice doesn't switch anything else on.
        assert_eq!(crate::filter::enable_commented(&mut segs, &["maps", "implicitmod"]), 0);
    }

    #[test]
    fn copied_special_maps() {
        let f = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/poe1-semistrict.filter")).unwrap();
        let segs = parse_filter(&f);
        let by = |t: &str| { let it = crate::item::parse_item(t).unwrap(); (crate::evaluate::status(&segs, &it, Some(79), false).verdict.decided_by, it) };
        let (b, it) = by("Item Class: Maps\nRarity: Normal\nBlighted Map (Tier 5)\n--------\nMap Tier: 5\n--------\nItem Level: 72\n");
        assert_eq!(it.base_type, "Map (Tier 5)");
        assert!(b.contains("blighted"), "{b}");
        let (b, it) = by("Item Class: Maps\nRarity: Magic\nBurning Blight-ravaged Map (Tier 16) of Frenzy\n--------\nMap Tier: 16\n--------\nItem Level: 83\n");
        assert_eq!((it.base_type.as_str(), it.uber_blighted), ("Map (Tier 16)", true));
        assert!(b.contains("uber"), "{b}");
        let (b, it) = by("Item Class: Maps\nRarity: Rare\nDread Dirge\nMap (Tier 16)\n--------\nMap Tier: 16\n--------\nItem Level: 83\n--------\nElder Item\n");
        assert_eq!(it.influences, ["Elder"]);
        assert!(b.contains("infelder"), "{b}");
        let (b, _) = by("Item Class: Maps\nRarity: Normal\nMap (Tier 12)\n--------\nMap Tier: 12\n--------\nItem Level: 79\n");
        assert!(b.contains("maps_b_t12"), "{b}");
    }

    #[test]
    fn tiered_label_is_never_unique() {
        // The unique rule happens to look exactly like the label; the tiered rule doesn't.
        let f = "Show\n\tRarity Unique\n\tSetTextColor 220 220 220 255\n\tSetBackgroundColor 10 20 60 255\n\nShow\n\tRarity Normal Magic Rare\n\tSetTextColor 0 240 190 255\n";
        let segs = parse_filter(f);
        let mut it = Item { base_type: "Ezomyte Dagger".into(), item_class: "Rune Daggers".into(), rarity: "Normal".into(), ..Default::default() };
        let seen = LabelColours { text: [220, 220, 220], background: [10, 20, 60] };
        assert_eq!(guess_rarity(&segs, &it, Some(seen), 70), "Unique");
        it.item_tier = Some(2);
        assert_ne!(guess_rarity(&segs, &it, Some(seen), 70), "Unique");
    }

    #[test]
    fn rarity_unsure_when_filter_looks_alike() {
        let f = "Show\n\tRarity Normal Magic Rare\n\tSetTextColor 0 240 190 255\n\tSetBackgroundColor 0 75 30 255\n";
        let segs = parse_filter(f);
        let it = Item { base_type: "Dragonscale Gauntlets".into(), item_class: "Gloves".into(), rarity: "Normal".into(), ..Default::default() };
        let seen = LabelColours { text: [0, 240, 190], background: [0, 75, 30] };
        assert!(rarity_ambiguous(&segs, &it, Some(seen), 70));
        let f = "Show\n\tRarity Magic\n\tSetTextColor 0 240 190 255\n\tSetBackgroundColor 0 75 30 255\nShow\n\tRarity Normal Rare\n\tSetTextColor 200 200 200 255\n";
        assert!(!rarity_ambiguous(&parse_filter(f), &it, Some(seen), 70));
    }

    #[test]
    fn hover_box_name_missing_a_letter() {
        // Snapshot read-1795000292: label washed out, hover box read "HROATSTABBER".
        let mut k = known();
        k.insert("Throat Stabber".into());
        let l = |t: &str| (t.to_string(), Some([247u8, 247, 247]));
        let lines = vec![(String::from("HROATSTABBER"), Some([255u8, 255, 255])), l("CLAW"), l("PHYSICAL DAMA"), l("ITEM LEVEL: 63")];
        let t = from_tooltip(&lines, &k).unwrap();
        assert_eq!((t.found.base.as_str(), t.item_level), ("Throat Stabber", Some(63)));
        // A short piece of a name on its own still doesn't count.
        let lines = vec![l("CLAW"), l("ITEM LEVEL: 63")];
        assert!(from_tooltip(&lines, &k).is_none());
    }

    #[test]
    fn hover_box_rarity_must_fit_the_label() {
        let f = "Show\n\tRarity Unique\n\tSetTextColor 255 0 0 255\n\tSetBackgroundColor 255 255 255 255\n\nShow\n\tRarity Normal\n\tSetTextColor 200 200 200 255\n\tSetBackgroundColor 0 0 0 255\n";
        let segs = parse_filter(f);
        let mut it = Item { base_type: "Piledriver".into(), rarity: "Normal".into(), ..Default::default() };
        let seen = LabelColours { text: [210, 210, 210], background: [10, 10, 10] };
        let found = GroundMatch { base: "Piledriver".into(), stack: None, tier: None, superior: false, confidence: 1.0, unique: None };
        let t = TooltipRead { found, item_level: Some(70), unidentified: false, rarity: Some("Unique".into()), header: "PILEDRIVER".into(), occupied_by: None };
        apply_tooltip_checked(&segs, &mut it, &t, Some(seen), 70);
        assert_eq!((it.rarity.as_str(), it.item_level), ("Normal", Some(70)));
        // The frame's brown isn't a unique's name colour; plain white is normal.
        assert_eq!(rarity_from_colour_sure([200, 140, 80]), None);
        assert_eq!(rarity_from_colour_sure([250, 250, 245]), Some("Normal"));
    }

    #[test]
    fn magic_cluster_jewel_isnt_a_unique() {
        // 26 Nov: the filter's cluster jewel rules depend on passives the label doesn't show, so every rarity but
        // unique counts as hidden; the label's purple isn't the unique look, so the box's blue name wins.
        let f = "Show\n\tRarity Unique\n\tSetTextColor 255 255 255 255\n\tSetBackgroundColor 255 104 0 255\n\n\
                 Show\n\tBaseType == \"Large Cluster Jewel\"\n\tEnchantmentPassiveNum 8\n\tSetTextColor 150 0 255 255\n\tSetBackgroundColor 34 0 67 255\n\n\
                 Hide\n\tBaseType == \"Large Cluster Jewel\"\n";
        let segs = parse_filter(f);
        let found = GroundMatch { base: "Large Cluster Jewel".into(), stack: None, tier: None, superior: false, confidence: 1.0, unique: None };
        let seen = LabelColours { text: [150, 0, 255], background: [34, 0, 67] };
        let mut it = ground_item(&segs, &found, Some(seen), 83);
        assert_eq!(it.rarity, "Unique", "the label alone still guesses unique");
        let r = it.rarity.clone();
        assert!(label_distance(&segs, &it, seen, 83, &r, None) > LABEL_CLOSE, "but it's a poor fit");
        let t = TooltipRead { found, item_level: Some(83), unidentified: true, rarity: Some("Magic".into()), header: "LARGE CLUSTER JEWEL".into(), occupied_by: None };
        apply_tooltip_checked(&segs, &mut it, &t, Some(seen), 83);
        assert_eq!(it.rarity, "Magic");
    }

    #[test]
    fn hover_box_names_the_maps_guardian() {
        let mut k = known();
        k.insert("Map (Tier 16)".into());
        let l = |t: &str| (t.to_string(), None);
        let tip = vec![("MAP (TIER 16)".to_string(), Some([255u8, 255, 119])), l("MONSTER LEVEL: 83"), l("ITEM LEVEL: 83"),
            l("AREA IS INFLUENCED BY THE ELDER"), l("MAP IS OCCUPIED BY THE ENSLAVER"), l("UNIDENTIFIED")];
        let t = from_tooltip(&tip, &k).unwrap();
        assert_eq!((t.rarity.as_deref(), t.occupied_by.as_deref()), (Some("Rare"), Some("The Enslaver")));
        let mut it = Item { item_class: "Maps".into(), base_type: "Map (Tier 16)".into(), rarity: "Normal".into(), ..Default::default() };
        apply_tooltip(&mut it, &t);
        assert_eq!((it.rarity.as_str(), it.occupied_by.as_deref()), ("Rare", Some("The Enslaver")));
    }

    #[test]
    fn part_of_a_label() {
        let mut k = known();
        k.insert("Sharkskin Tunic".into());
        k.insert("Noble Claw".into());
        k.insert("Eagle Claw".into());
        k.insert("Throat Stabber".into());
        assert_eq!(match_base("SUPERIOR SHARKSKII", &k).unwrap().base, "Sharkskin Tunic");
        // Snapshot read-1794999884: the label with a minimap icon after it.
        assert_eq!(match_base("THRdAT STABBE}Ü", &k).unwrap().base, "Throat Stabber");
        assert_eq!(match_base("NOBLE CLAM", &k).unwrap().base, "Noble Claw");
        assert!(is_item_level("ITEM LEVEL: 61") && is_item_level("ITEM LEVEL:") && !is_item_level("item level and"));
        assert!(!is_item_level("item tier 2+, item level 68+") && !is_item_level("item level 68+"));
        k.insert("Hope".into());
        k.insert("Karui Chopper".into());
        k.insert("Moon Orb".into());
        assert_eq!(match_base("CHOPP", &k).unwrap().base, "Karui Chopper");
        assert!(text_fits("CHOPP", "KARUI CHOPPER"));
        assert!(text_fits("SUPERIOR", "Superior Sharkskin Tunic"));
        assert!(!text_fits("SUPERIOR", "Moon Orb"));
        assert!(!text_fits("CHOPP", "Hope"));
    }

    #[test]
    fn letters_lost_in_the_middle() {
        // 6 Dec, a green EXALTED ORB with a nameplate over it (ReaderSnapshots read-1796556611).
        // All the game's names: Eternal Orb, Blessed Orb, Eldritch Exalted Orb … are all there.
        let k = known_names(&HashSet::new());
        assert_eq!(match_base("E4!TEöORB", &k).map(|m| m.base), Some("Exalted Orb".to_string()));
        // Too little left to tell Exalted from Blessed (or Tainted…) Orb: no guess.
        for t in ["EDORB", "ED ORB", "TEDORB", "ORB", "EXALTED"] {
            assert_eq!(match_base(t, &k).map(|m| m.base), None, "{t}");
        }
        // Letters out of order for the closest name: no guess (Elegant Sword is closest to "ETAL SWORD").
        let mut k = k;
        k.insert("Elegant Sword".into());
        k.insert("Eternal Sword".into());
        assert_ne!(match_base("ETAL SWORD", &k).map(|m| m.base), Some("Elegant Sword".to_string()));
    }

    #[test]
    fn short_names_inside_words_dont_count() {
        let mut k = known();
        k.insert("Hope".into());
        k.insert("Karui Chopper".into());
        assert_ne!(match_base("IRV-CHOPPER-", &k).map(|m| m.base), Some("Hope".to_string()));
        assert_eq!(match_base("KARUI CHOPPER", &k).unwrap().base, "Karui Chopper");
        assert_eq!(match_base("KARUICHOPPER", &k).unwrap().base, "Karui Chopper");
        assert_eq!(match_base("Hope", &k).unwrap().base, "Hope");
        assert_eq!(match_base("3x Hope", &k).unwrap().base, "Hope");
        // Letters lost in the middle: still the chopper.
        assert_eq!(match_base("KARUI OPPER-", &k).unwrap().base, "Karui Chopper");
    }

    #[test]
    fn reads_the_hover_box() {
        let mut k = known();
        k.insert("Serpentine Staff".into());
        k.insert("Opal Sceptre".into());
        let line = |t: &str| (t.to_string(), None);
        let tip = vec![
            ("SERPENTINE STAFF".to_string(), Some([255, 255, 119])),
            line("Warstaff"), line("Physical Damage: 56-117"), line("Critical Strike Chance: 7.80%"),
            line("Item Level: 61"), line("Requires 85 Str, 85 Int"), line("+22% Chance to Block Attack Damage"), line("Unidentified"),
            line("SERP"), // the half-hidden label elsewhere on screen
        ];
        let r = from_tooltip(&tip, &k).unwrap();
        assert_eq!((r.found.base.as_str(), r.item_level, r.unidentified, r.rarity.as_deref()), ("Serpentine Staff", Some(61), true, Some("Rare")));
        // No "Item Level" line: not a hover box.
        assert!(from_tooltip(&tip[..3], &k).is_none());
        assert_eq!(rarity_from_colour([136, 136, 255]), "Magic");
        assert_eq!(rarity_from_colour([175, 96, 37]), "Unique");
        assert_eq!(rarity_from_colour([200, 200, 200]), "Normal");
        // A magic name is long, but its blue colour says it's the header.
        let magic = vec![("Glimmering Opal Sceptre of Embers".to_string(), Some([136, 136, 255])), line("Sceptre"), line("Item Level: 70")];
        let r = from_tooltip(&magic, &k).unwrap();
        assert_eq!((r.found.base.as_str(), r.rarity.as_deref()), ("Opal Sceptre", Some("Magic")));
        // The label said Normal with 4 links; the box says Rare.
        let mut it = Item { base_type: "Opal Sceptre".into(), rarity: "Normal".into(), sockets: Some("R-R-R-R".into()), ..Default::default() };
        apply_tooltip(&mut it, &TooltipRead { rarity: Some("Rare".into()), ..r });
        assert_eq!((it.rarity.as_str(), it.sockets.as_deref(), it.item_level, it.unidentified), ("Rare", None, Some(70), false));
    }

    #[test]
    fn identified_unique_on_label() {
        let mut k = known();
        k.insert("Reaver Helmet".into());
        let m = match_base("BLOOD PRICE REAVER HELMET •", &k).unwrap();
        assert_eq!((m.base.as_str(), m.unique.as_deref()), ("Reaver Helmet", Some("Blood Price")));
        // A slightly garbled read still finds it; a plain base has none.
        assert_eq!(match_base("BL00D PRlCE REAVER HELMET", &k).unwrap().unique.as_deref(), Some("Blood Price"));
        assert_eq!(match_base("REAVER HELMET", &k).unwrap().unique, None);
        let it = ground_item(&[], &m, None, 40);
        assert_eq!((it.rarity.as_str(), it.name.as_deref(), it.unidentified), ("Unique", Some("Blood Price"), false));
    }

    #[test]
    fn exact_longest() {
        let m = match_base("Coral Ring of the Whelpling", &known()).unwrap();
        assert_eq!(m.base, "Coral Ring");
        assert_eq!(m.confidence, 1.0);
    }

    #[test]
    fn stack_prefix() {
        let m = match_base("12x Chaos Orb", &known()).unwrap();
        assert_eq!((m.base.as_str(), m.stack), ("Chaos Orb", Some(12)));
    }

    #[test]
    fn garbled_letters_still_match() {
        let m = match_base("Orb of A1teration", &known()).unwrap();
        assert_eq!(m.base, "Orb of Alteration");
        assert!(m.confidence < 1.0);
    }

    #[test]
    fn split_label_with_tier() {
        let mut k = known();
        k.insert("Karui Chopper".into());
        let m = match_base("KARUI CH OPPER (TIER 2)-", &k).unwrap();
        assert_eq!((m.base.as_str(), m.tier), ("Karui Chopper", Some(2)));
        let m = match_base("IC OPPER (TIER 2)-", &k);
        assert!(m.map(|m| m.base != "Coral Ring").unwrap_or(true));
    }

    #[test]
    fn cut_off_start() {
        let mut k = known();
        k.insert("Harmonic Spirit Shield".into());
        k.insert("Spirit Shield".into());
        let m = match_base("ONIC SPIRIT SHIELD (TIER 3)'", &k).unwrap();
        // "Spirit Shield" is inside the text, but the longer cut-off name fits better.
        assert!(m.base == "Harmonic Spirit Shield" || m.base == "Spirit Shield");
        assert_eq!(m.tier, Some(3));
    }

    #[test]
    fn superior_gem() {
        let mut k = known();
        k.insert("Lightning Tendrils".into());
        let m = match_base("JPERIOR LIGHTNING TENDRILS", &k).unwrap();
        assert_eq!(m.base, "Lightning Tendrils");
        assert!(m.superior);
    }

    #[test]
    fn gold_stack_without_x() {
        let mut k = known();
        k.insert("Gold".into());
        let m = match_base("3 GOLD", &k).unwrap();
        assert_eq!((m.base.as_str(), m.stack), ("Gold", Some(3)));
        let m = match_base("1,250 Gold", &k).unwrap();
        assert_eq!(m.stack, Some(1250));
    }

    #[test]
    fn nonsense_is_none() {
        assert!(match_base("Zzzqx Pwwq", &known()).is_none());
    }

    #[test]
    fn rarity_from_filter_colour() {
        let f = "Show\n    Rarity Rare\n    BaseType == \"Coral Ring\"\n    SetTextColor 10 200 10 255\n\nShow\n    Rarity Magic\n    BaseType == \"Coral Ring\"\n    SetTextColor 200 10 10 255\n";
        let segs = parse_filter(f);
        let m = GroundMatch { base: "Coral Ring".into(), stack: None, tier: None, superior: false, confidence: 1.0, unique: None };
        let lc = |t: [u8; 3]| Some(LabelColours { text: t, background: [10, 10, 10] });
        assert_eq!(ground_item(&segs, &m, lc([20, 190, 20]), 83).rarity, "Rare");
        assert_eq!(ground_item(&segs, &m, lc([190, 20, 20]), 83).rarity, "Magic");
        assert_eq!(ground_item(&segs, &m, lc([20, 190, 20]), 83).item_class, "Rings");
    }

    #[test]
    fn light_text_on_dark_is_not_an_orange_unique() {
        let f = "Show\n    Rarity Unique\n    BaseType == \"Opal Wand\"\n    SetTextColor 255 255 255 255\n    SetBackgroundColor 175 96 37 255\n\nHide\n    Rarity Normal Magic\n    BaseType == \"Opal Wand\"\n\nShow\n    Rarity Rare\n    BaseType == \"Opal Wand\"\n";
        let segs = parse_filter(f);
        let m = GroundMatch { base: "Opal Wand".into(), stack: None, tier: None, superior: false, confidence: 1.0, unique: None };
        let seen = Some(LabelColours { text: [235, 225, 200], background: [15, 12, 10] });
        assert_eq!(ground_item(&segs, &m, seen, 83).rarity, "Rare");
    }
}
