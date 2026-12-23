//! "Is this an upgrade?": an item you price check against the gear in the same
//! slot of your Path of Building build. Adds up the stats people compare by
//! (life, resistances, attributes, speeds…) on both and shows what changes, plus
//! the mods only one of them has. Not a full PoB calculation: a quick read.

use crate::pob::Gear;
use crate::trade::template;
use serde::Serialize;

/// (what to call it, mod templates in lower case with how much each point counts).
const STATS: &[(&str, &[(&str, f64)])] = &[
    ("Life", &[("+# to maximum life", 1.0), ("+# to strength", 0.5), ("+# to all attributes", 0.5),
        ("+# to strength and intelligence", 0.5), ("+# to strength and dexterity", 0.5)]),
    ("Energy Shield", &[("+# to maximum energy shield", 1.0)]),
    ("Mana", &[("+# to maximum mana", 1.0), ("+# to intelligence", 0.5), ("+# to all attributes", 0.5),
        ("+# to strength and intelligence", 0.5), ("+# to dexterity and intelligence", 0.5)]),
    ("Fire res", &[("+#% to fire resistance", 1.0), ("+#% to all elemental resistances", 1.0), ("+#% to all resistances", 1.0),
        ("+#% to fire and cold resistances", 1.0), ("+#% to fire and lightning resistances", 1.0), ("+#% to fire and chaos resistances", 1.0)]),
    ("Cold res", &[("+#% to cold resistance", 1.0), ("+#% to all elemental resistances", 1.0), ("+#% to all resistances", 1.0),
        ("+#% to fire and cold resistances", 1.0), ("+#% to cold and lightning resistances", 1.0), ("+#% to cold and chaos resistances", 1.0)]),
    ("Lightning res", &[("+#% to lightning resistance", 1.0), ("+#% to all elemental resistances", 1.0), ("+#% to all resistances", 1.0),
        ("+#% to fire and lightning resistances", 1.0), ("+#% to cold and lightning resistances", 1.0), ("+#% to lightning and chaos resistances", 1.0)]),
    ("Chaos res", &[("+#% to chaos resistance", 1.0), ("+#% to all resistances", 1.0), ("+#% to fire and chaos resistances", 1.0),
        ("+#% to cold and chaos resistances", 1.0), ("+#% to lightning and chaos resistances", 1.0)]),
    ("Strength", &[("+# to strength", 1.0), ("+# to all attributes", 1.0), ("+# to strength and intelligence", 1.0), ("+# to strength and dexterity", 1.0)]),
    ("Dexterity", &[("+# to dexterity", 1.0), ("+# to all attributes", 1.0), ("+# to strength and dexterity", 1.0), ("+# to dexterity and intelligence", 1.0)]),
    ("Intelligence", &[("+# to intelligence", 1.0), ("+# to all attributes", 1.0), ("+# to strength and intelligence", 1.0), ("+# to dexterity and intelligence", 1.0)]),
    ("Movement speed", &[("#% increased movement speed", 1.0)]),
    ("Spell suppression", &[("+#% chance to suppress spell damage", 1.0)]),
    ("Attack speed", &[("#% increased attack speed", 1.0)]),
    ("Cast speed", &[("#% increased cast speed", 1.0)]),
    ("Crit multiplier", &[("+#% to global critical strike multiplier", 1.0)]),
    ("Spell damage", &[("#% increased spell damage", 1.0)]),
];

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Row {
    pub stat: String,
    /// On your current gear in that slot.
    pub now: f64,
    /// On the item you're checking.
    pub this: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Comparison {
    /// PoB's slot ("Ring 1"), and the item there now.
    pub slot: String,
    pub current: String,
    pub rows: Vec<Row>,
    /// Mods only the checked item has (not counted above), and ones you'd lose.
    pub gain: Vec<String>,
    pub lose: Vec<String>,
    /// Against what you're wearing (not the gear in your build guide).
    pub worn: bool,
    /// Picture of the item there now.
    pub icon: String,
    /// Something to know before swapping ("Needs both hands…").
    pub note: String,
    /// Your whole gear's resistances that change (worn gear only).
    pub resists: Vec<Resist>,
}

/// One resistance from all your gear, before and after the swap.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Resist { pub name: String, pub now: f64, pub after: f64 }

pub const RESISTS: [&str; 4] = ["Fire", "Cold", "Lightning", "Chaos"];

/// Those four added up over these mod lines.
pub fn resists(lines: &[String]) -> [f64; 4] {
    let (t, _) = add_up(lines);
    RESISTS.map(|n| STATS.iter().position(|(s, _)| *s == format!("{n} res")).map_or(0.0, |i| t[i]))
}

/// What the item's own numbers (not its mods) come to: weapon damage a second, armour, evasion, energy shield, block.
/// As written on it, so quality counts.
pub fn properties(text: &str) -> Vec<(&'static str, f64)> {
    let field = |name: &str| text.lines().find_map(|l| l.trim().strip_prefix(name)?.strip_prefix(':').map(|v| v.replace("(augmented)", "").trim().to_string()));
    let num = |s: &str| s.trim().trim_start_matches('+').trim_end_matches('%').split_whitespace().next().unwrap_or("").replace(',', "").parse::<f64>().ok();
    // "50-150, 10-20" (several elements) adds up to its average hit.
    let hit = |s: &str| s.split(',').filter_map(|r| { let (a, b) = r.trim().split_once(['-', '–'])?; Some((num(a)? + num(b)?) / 2.0) }).sum::<f64>();
    let mut out = vec![];
    if let Some(aps) = field("Attacks per Second").and_then(|v| num(&v)) {
        let part = |n: &str| field(n).map_or(0.0, |v| hit(&v)) * aps;
        let phys = part("Physical Damage");
        let rest: f64 = ["Elemental Damage", "Fire Damage", "Cold Damage", "Lightning Damage", "Chaos Damage"].iter().map(|n| part(n)).sum();
        out.push(("Weapon DPS", phys + rest));
        if phys > 0.0 && rest > 0.0 { out.push(("Physical DPS", phys)); }
        if let Some(c) = field("Critical Strike Chance").and_then(|v| num(&v)) { out.push(("Crit chance", c)); }
    }
    for (n, keys) in [("Armour", &["Armour"][..]), ("Evasion", &["Evasion Rating", "Evasion"]), ("Energy Shield", &["Energy Shield"]),
        ("Ward", &["Ward"]), ("Block", &["Chance to Block"])] {
        if let Some(v) = keys.iter().find_map(|k| field(k)).and_then(|v| num(&v)) { out.push((n, v)); }
    }
    out
}

/// A mod already counted in the item's damage or defences (so it isn't listed again as gained or lost).
fn in_properties(template: &str, weapon: bool, armour: bool) -> bool {
    (weapon && ((template.starts_with("adds # to #") && !template.contains("spells") && !template.contains("attacks"))
        || template == "#% increased physical damage" || template == "#% increased critical strike chance"))
        || (armour && ((template.starts_with('+') && (template.ends_with("to armour") || template.ends_with("to evasion rating")))
            || template == "#% increased energy shield" || template == "#% increased evasion rating"
            || template.starts_with("#% increased armour") || template.starts_with("#% increased evasion and")))
}

/// PoB slots an item of this class goes in.
pub fn slots_for(item_class: &str) -> &'static [&'static str] {
    match item_class {
        "Helmets" => &["Helmet"], "Body Armours" => &["Body Armour"], "Gloves" => &["Gloves"], "Boots" => &["Boots"],
        "Belts" => &["Belt"], "Amulets" => &["Amulet"], "Rings" => &["Ring 1", "Ring 2"],
        "Shields" | "Tower Shields" | "Crest Shields" | "Targes" | "Quivers" | "Bucklers" | "Foci" => &["Weapon 2"],
        "Wands" | "Sceptres" | "Staves" | "Warstaves" | "Daggers" | "Rune Daggers" | "Claws" | "Bows" | "One Hand Swords"
        | "Thrusting One Hand Swords" | "Two Hand Swords" | "One Hand Axes" | "Two Hand Axes" | "One Hand Maces" | "Two Hand Maces"
        // PoE 2's own kinds.
        | "Quarterstaves" | "Crossbows" | "Spears" | "Flails" | "Talismans" => &["Weapon 1"],
        _ => &[],
    }
}

/// Lines that are item details, not mods ("Quality: 20", "Sockets: R-G").
fn is_mod_line(l: &str) -> bool {
    let l = l.trim();
    !l.is_empty() && l.chars().any(|c| c.is_ascii_digit() || c.is_alphabetic())
        && !(l.contains(": ") && !l.contains('%') && l.split(": ").next().map(|k| !k.contains(' ') || k.len() < 20).unwrap_or(false))
}

/// Each tracked stat's total over these mod lines, and the lines no stat counted.
fn add_up(lines: &[String]) -> (Vec<f64>, Vec<String>) {
    let mut totals = vec![0.0; STATS.len()];
    let mut other = Vec::new();
    for l in lines.iter().filter(|l| is_mod_line(l)) {
        let (t, v) = template(l);
        let t = t.to_lowercase();
        let mut used = false;
        for (i, (_, srcs)) in STATS.iter().enumerate() {
            if let Some((_, times)) = srcs.iter().find(|(s, _)| *s == t) {
                totals[i] += v.first().copied().unwrap_or(0.0) * times;
                used = true;
            }
        }
        if !used { other.push(l.trim().to_string()); }
    }
    (totals, other)
}

/// Each tracked stat's total over these mod lines, by name ("Life", "Fire res"…), for the upgrade finder's score.
pub fn totals(lines: &[String]) -> std::collections::HashMap<&'static str, f64> {
    let (t, _) = add_up(lines);
    STATS.iter().zip(t).map(|((n, _), v)| (*n, v)).collect()
}

/// The checked item's mod lines against the gear in each slot it could go in.
pub fn compare(this_lines: &[String], item_class: &str, gear: &[Gear]) -> Vec<Comparison> {
    compare_slots(this_lines, "", slots_for(item_class), gear)
}

/// The same for these slots; with the item's whole text, its damage and defences are compared too.
pub fn compare_slots(this_lines: &[String], text: &str, slots: &[&'static str], gear: &[Gear]) -> Vec<Comparison> {
    let (mine, my_other) = add_up(this_lines);
    let my_props = properties(text);
    slots.iter().filter_map(|slot| {
        let g = gear.iter().find(|g| g.slot == *slot)?;
        let (now, their_other) = add_up(&g.lines);
        let their_props = if text.is_empty() { vec![] } else { properties(&g.copy) };
        let of = |p: &[(&'static str, f64)], n: &str| p.iter().find(|x| x.0 == n).map_or(0.0, |x| x.1);
        let mut names: Vec<&'static str> = vec![];
        for (n, _) in my_props.iter().chain(their_props.iter()) { if !names.contains(n) { names.push(n); } }
        let round = |v: f64| if v < 20.0 { (v * 100.0).round() / 100.0 } else { v.round() };
        let mut rows: Vec<Row> = names.iter().map(|n| Row { stat: n.to_string(), now: round(of(&their_props, n)), this: round(of(&my_props, n)) })
            .filter(|r| (r.this - r.now).abs() >= 0.05).collect();
        // The item's own energy shield / attack speed already counts the mods that raise it.
        let (weapon, armour) = (names.contains(&"Weapon DPS"), !names.is_empty() && !names.contains(&"Weapon DPS"));
        let counted = |n: &str| (n == "Energy Shield" && names.contains(&"Energy Shield")) || (n == "Attack speed" && weapon);
        rows.extend(STATS.iter().enumerate()
            .filter(|(i, (n, _))| (mine[*i] - now[*i]).abs() >= 0.5 && !counted(n))
            .map(|(i, (name, _))| Row { stat: name.to_string(), now: now[i].floor(), this: mine[i].floor() }));
        let tmpl = |s: &String| template(s).0.to_lowercase();
        let only = |from: &[String], other: &[String]| from.iter()
            .filter(|l| !in_properties(&tmpl(l), weapon, armour) && !other.iter().any(|o| tmpl(o) == tmpl(l))).cloned().collect();
        Some(Comparison { slot: slot.to_string(), current: if g.rarity == "unique" || g.name != g.base { g.name.clone() } else { g.base.clone() },
            rows, gain: only(&my_other, &their_other), lose: only(&their_other, &my_other),
            worn: false, icon: String::new(), note: String::new(), resists: vec![] })
    }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gear(slot: &str, name: &str, lines: &[&str]) -> Gear {
        Gear { slot: slot.into(), rarity: "rare".into(), name: name.into(), base: "Two-Stone Ring".into(), lines: lines.iter().map(|s| s.to_string()).collect(), copy: String::new() }
    }

    #[test]
    fn ring_against_both_rings() {
        let gear = vec![
            gear("Ring 1", "Old Loop", &["+12% to Fire and Cold Resistances", "+50 to maximum Life", "+30 to Strength", "Quality: 20"]),
            gear("Ring 2", "Other Loop", &["+70 to maximum Life", "Adds 5 to 10 Fire Damage to Attacks"]),
            gear("Helmet", "Hat", &["+90 to maximum Life"]),
        ];
        let this = vec!["+16% to Fire and Cold Resistances".to_string(), "+80 to maximum Life".into(), "+40% to Lightning Resistance".into(),
            "Adds 5 to 10 Fire Damage to Attacks".into()];
        let c = compare(&this, "Rings", &gear);
        assert_eq!(c.len(), 2);
        let r1 = &c[0];
        assert_eq!(r1.slot, "Ring 1");
        let row = |c: &Comparison, s: &str| c.rows.iter().find(|r| r.stat == s).map(|r| (r.now, r.this));
        assert_eq!(row(r1, "Life"), Some((65.0, 80.0))); // 50 + 30 Str / 2
        assert_eq!(row(r1, "Fire res"), Some((12.0, 16.0)));
        assert_eq!(row(r1, "Lightning res"), Some((0.0, 40.0)));
        assert_eq!(row(r1, "Strength"), Some((30.0, 0.0)));
        assert_eq!(r1.gain, ["Adds 5 to 10 Fire Damage to Attacks"]);
        assert!(r1.lose.is_empty(), "Quality line isn't a mod");
        assert!(c[1].gain.is_empty());
        assert!(compare(&this, "Jewels", &gear).is_empty());
    }
}
