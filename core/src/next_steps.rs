//! "What do I do now?" (22 Dec 2026, he picked looks C and D of mockups/whats-next.html): the next few things worth
//! doing for the character you play, worked out from the gear you wear. Shown on My build and over the game (Alt+N).
//!
//! Resistances: gear alone misses the passive tree, jewels and the story's penalty, so no resistance is called low until
//! you've typed in your character sheet's four numbers ([`Sheet`]). From then on, swapping gear moves them by itself.

use crate::compare::{resists, slots_for, RESISTS};
use crate::pob::Gear;
use crate::trade::{category, template};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;

const CAP: i64 = 75;
/// The most one piece is asked for: more is rare and dear, so the rest goes on another piece.
const ONE_PIECE: i64 = 35;
/// Where a resistance goes, the easiest to swap first.
const CARRY: [&str; 8] = ["Ring 1", "Ring 2", "Amulet", "Belt", "Gloves", "Boots", "Helmet", "Body Armour"];

/// The character sheet's fire, cold, lightning and chaos, and what each piece gave when they were typed in.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Sheet { pub values: [i64; 4], pub base: BTreeMap<String, [f64; 4]>, pub character: String }

/// A piece's mod lines, runes included (the copy marks those "(rune)").
fn lines(g: &Gear) -> Vec<String> {
    g.lines.iter().map(|l| l.replace(" (added rune)", "").replace(" (rune)", "")).collect()
}
fn gives(g: &Gear) -> [f64; 4] { if g.slot.starts_with("Charm") { [0.0; 4] } else { resists(&lines(g)) } }

impl Sheet {
    /// `whole`: the gear is all of it (read from the site), so a slot that isn't there is empty.
    pub fn new(values: [i64; 4], gear: &[Gear], whole: bool, character: &str) -> Sheet {
        let mut s = Sheet { values, character: character.into(), ..Default::default() };
        if whole { for c in CARRY.iter().chain(&["Weapon 1", "Weapon 2"]) { s.base.insert(c.to_string(), [0.0; 4]); } }
        for g in gear { s.base.insert(g.slot.clone(), gives(g)); }
        s
    }
    /// Pieces told about after the numbers were typed in were already counted in them.
    pub fn learn(&mut self, gear: &[Gear]) -> bool {
        let before = self.base.len();
        for g in gear { self.base.entry(g.slot.clone()).or_insert_with(|| gives(g)); }
        self.base.len() != before
    }
    pub fn now(&self, gear: &[Gear]) -> [i64; 4] {
        let mut out = self.values.map(|v| v as f64);
        for (slot, was) in &self.base {
            let is = gear.iter().find(|g| g.slot == *slot).map(gives).unwrap_or([0.0; 4]);
            for i in 0..4 { out[i] += is[i] - was[i]; }
        }
        out.map(|v| v.floor() as i64)
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Step {
    /// Changes with the gear it's about, so one you ticked off comes back for a new piece.
    pub id: String,
    pub slots: Vec<String>,
    pub title: String,
    pub text: String,
    /// "fix" (red) or "up" (gold).
    pub tone: &'static str,
    pub button: String,
    /// Item name for the picture.
    pub art: String,
    /// A trade search, or a currency exchange id.
    pub search: Option<Value>,
    pub ex: Option<String>,
}

fn word(slot: &str) -> &'static str {
    match slot {
        "Ring 1" | "Ring 2" | "Ring 3" => "ring", "Amulet" => "amulet", "Belt" => "belt", "Gloves" => "gloves", "Boots" => "boots",
        "Helmet" => "helmet", "Body Armour" => "body armour", _ => "weapon",
    }
}
fn a(slot: &str) -> String {
    let w = word(slot);
    match w { "gloves" | "boots" => w.into(), "amulet" => "an amulet".into(), _ => format!("a {w}") }
}
fn trade_category(slot: &str) -> Option<&'static str> {
    category(match slot {
        "Ring 1" | "Ring 2" => "Rings", "Amulet" => "Amulets", "Belt" => "Belts", "Gloves" => "Gloves", "Boots" => "Boots",
        "Helmet" => "Helmets", "Body Armour" => "Body Armours", _ => return None,
    })
}
fn search(slot: &str, level: Option<u32>, stats: &[(&str, i64)]) -> Option<Value> {
    let mut f = json!({ "type_filters": { "filters": { "category": { "option": trade_category(slot)? } } } });
    if let Some(l) = level { f["req_filters"] = json!({ "filters": { "lvl": { "max": l } } }); }
    Some(json!({ "filters": f, "stats": [{ "type": "and", "filters": stats.iter().map(|(id, min)| json!({ "id": id, "value": { "min": min } })).collect::<Vec<_>>() }] }))
}
fn sum(g: &Gear, t: &str) -> f64 {
    lines(g).iter().map(|l| template(l)).filter(|(x, _)| x.to_lowercase() == t).filter_map(|(_, v)| v.first().copied()).sum()
}

/// How many charm slots a belt gives ("Has 2 Charm Slots", a rune's or mod's "+1 Charm Slot").
fn charm_slots(belt: &Gear) -> usize {
    lines(belt).iter().map(|l| template(l)).filter(|(t, _)| {
        let t = t.to_lowercase();
        ["has # charm slot", "has # charm slots", "+# charm slot", "+# charm slots"].contains(&t.as_str())
    }).filter_map(|(_, v)| v.first().copied()).sum::<f64>().max(0.0) as usize
}

/// Rune sockets with nothing in them. Two of the same rune copy as one line, so only pieces with no rune at all count.
fn empty_sockets(g: &Gear) -> usize {
    if g.copy.contains("(rune)") || g.copy.contains("(added rune)") || g.copy.lines().any(|l| l.trim() == "Mirrored") { return 0; }
    g.copy.lines().find_map(|l| l.trim().strip_prefix("Sockets:")).map_or(0, |s| s.split_whitespace().filter(|x| *x == "S").count())
}

fn list(words: &[&str]) -> String {
    match words { [] => String::new(), [x] => x.to_string(), [first @ .., last] => format!("{} and {last}", first.join(", ")) }
}

/// The steps, most pressing first. `whole`: read from the site, so a missing piece really is an empty slot.
pub fn steps(gear: &[Gear], poe2: bool, whole: bool, level: Option<u32>, sheet: Option<[i64; 4]>) -> Vec<Step> {
    let mut out = vec![];
    if gear.is_empty() { return out; }
    let at = |s: &str| gear.iter().find(|g| g.slot == s);
    let mut used: Vec<&str> = vec![];
    // Under level 60 or so the story hasn't taken its last bite, but a low number is still worth fixing.
    let mut resist = |i: usize, value: i64, goal: i64, tone: &'static str, out: &mut Vec<Step>| {
        let name = RESISTS[i].to_lowercase();
        let need = goal - value;
        let pick = CARRY.iter().filter(|s| !used.contains(*s)).filter_map(|s| match at(s) {
            Some(g) if g.rarity.eq_ignore_ascii_case("unique") => None,
            Some(g) => Some((*s, gives(g))),
            None => whole.then_some((*s, [0.0; 4])),
        }).min_by(|x, y| (x.1.iter().sum::<f64>()).total_cmp(&y.1.iter().sum::<f64>()));
        let mut s = Step { id: format!("res-{name}"), slots: vec![], title: format!("{} resistance is {value}%", RESISTS[i]), tone, button: String::new(),
            text: String::new(), art: String::new(), search: None, ex: None };
        if let Some((slot, has)) = pick {
            used.push(slot);
            let want = need + has[i] as i64;
            let min = want.min(ONE_PIECE);
            let old = at(slot);
            s.text = if want <= ONE_PIECE { format!("{} with {want}% or more {} you to {goal}%.", capital(&a(slot)), if word(slot).ends_with('s') { "get" } else { "gets" }) }
                else { format!("You need {need}% more. Start with {} that has {min}% or more, then do another piece.", a(slot)) };
            let lost: Vec<String> = (0..4).filter(|k| *k != i && has[*k] >= 1.0).map(|k| format!("{}% {}", has[k] as i64, RESISTS[k].to_lowercase())).collect();
            if !lost.is_empty() { s.text += &format!(" Your old one also gives {}.", list(&lost.iter().map(String::as_str).collect::<Vec<_>>())); }
            s.id += &format!("@{slot}:{}", old.map(|g| g.name.as_str()).unwrap_or(""));
            s.slots = vec![slot.into()];
            s.button = if word(slot).ends_with('s') { format!("Find {}", word(slot)) } else { format!("Find {}", a(slot)) };
            s.art = if word(slot) == "ring" { ["Ruby Ring", "Sapphire Ring", "Topaz Ring", "Amethyst Ring"][i].into() } else { old.map(|g| g.base.clone()).unwrap_or_default() };
            s.search = search(slot, level, &[(&format!("pseudo.pseudo_total_{name}_resistance"), min)]);
        } else {
            s.text = format!("You need {need}% more. The pieces Lodestone knows are uniques, so look at your passive tree, jewels{}.", if poe2 { " and runes" } else { "" });
        }
        out.push(s);
    };
    let mut low: Vec<(usize, i64)> = sheet.into_iter().flat_map(|v| (0..3).map(move |i| (i, v[i]))).filter(|(_, v)| *v < CAP).collect();
    low.sort_by_key(|(_, v)| *v);
    for (i, v) in &low { resist(*i, *v, CAP, "fix", &mut out); }

    if whole {
        for s in CARRY.iter().filter(|s| at(s).is_none()) {
            if out.iter().any(|o| o.slots.iter().any(|x| x == s)) { continue; }
            out.push(Step { id: format!("empty-{s}"), slots: vec![s.to_string()], title: format!("Nothing in your {} slot", word(s)), tone: "fix",
                text: "Even a cheap one adds life and resistances.".into(), button: format!("Find {}", a(s)), art: String::new(),
                search: search(s, level, &[("pseudo.pseudo_total_life", 40)]), ex: None });
        }
    }
    if poe2 {
        if let Some(belt) = at("Belt") {
            let (n, have) = (charm_slots(belt), gear.iter().filter(|g| g.slot.starts_with("Charm")).count());
            if have < n {
                let left = n - have;
                out.push(Step { id: format!("charm-{have}of{n}@{}", belt.name), slots: (have + 1..=n).map(|i| format!("Charm {i}")).collect(), tone: "fix",
                    title: if left == 1 { "Empty charm slot".into() } else { format!("{left} empty charm slots") },
                    text: format!("Your belt holds {n} and Lodestone knows {}.{}", if have == 0 { "none".into() } else { have.to_string() },
                        if whole { "" } else { " Wearing one already? Add it with Ctrl+C." }),
                    button: "Find a charm".into(), art: "Thawing Charm".into(), search: Some(json!({ "type": "Thawing Charm" })), ex: None });
            }
        }
        let open: Vec<(&Gear, usize)> = gear.iter().map(|g| (g, empty_sockets(g))).filter(|(_, n)| *n > 0).collect();
        if !open.is_empty() {
            let n: usize = open.iter().map(|x| x.1).sum();
            let names: Vec<&str> = open.iter().map(|(g, _)| word(&g.slot)).collect();
            let armour = open.iter().any(|(g, _)| !g.slot.starts_with("Weapon"));
            let (rune, ex, why) = match low.first().filter(|_| armour) {
                Some((i, _)) => (["Desert Rune", "Glacial Rune", "Storm Rune"][*i], ["desert-rune", "glacial-rune", "storm-rune"][*i], format!("on armour it adds {} resistance", RESISTS[*i].to_lowercase())),
                None if armour => ("Body Rune", "body-rune", "on armour it adds life".into()),
                None => ("Iron Rune", "iron-rune", "on a weapon it adds damage".into()),
            };
            out.push(Step { id: format!("sockets-{}", open.iter().map(|(g, _)| g.name.as_str()).collect::<Vec<_>>().join("+")),
                slots: open.iter().map(|(g, _)| g.slot.clone()).collect(), tone: "up",
                title: if n == 1 { "1 empty socket".into() } else { format!("{n} empty sockets") },
                text: format!("In your {}. Try a {rune}: {why}.", list(&names)), button: "Buy runes".into(), art: rune.into(), search: None, ex: Some(ex.into()) });
        }
    }
    if let Some(b) = at("Boots").filter(|b| !b.rarity.eq_ignore_ascii_case("unique") && level.map_or(true, |l| l >= 30)) {
        let ms = sum(b, "#% increased movement speed") as i64;
        if ms < 20 {
            out.push(Step { id: format!("speed@{}", b.name), slots: vec!["Boots".into()], tone: "up",
                title: if ms == 0 { "Your boots have no movement speed".into() } else { format!("Your boots only have {ms}% movement speed") },
                text: "20% or more makes every zone and map quicker.".into(), button: "Find boots".into(), art: b.base.clone(),
                search: search("Boots", level, &[("explicit.stat_2250533757", 20)]), ex: None });
        }
    }
    if let Some(v) = sheet.map(|v| v[3]).filter(|v| *v < 0 && level.map_or(true, |l| l >= 65)) { resist(3, v, 0, "up", &mut out); }
    out
}

fn capital(s: &str) -> String { let mut c = s.chars(); c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default() }

/// While you copy in what you wear: the slot this piece goes in, given the ones already done this time.
pub fn next_slot(class: &str, two_handed: bool, done: &[String]) -> Option<String> {
    let free = |s: &&&str| !done.iter().any(|d| d == **s);
    if class == "Charms" { return ["Charm 1", "Charm 2", "Charm 3"].iter().find(free).map(|s| s.to_string()); }
    let slots = slots_for(class);
    if slots == ["Weapon 1"] && !two_handed { return ["Weapon 1", "Weapon 2"].iter().find(free).map(|s| s.to_string()); }
    slots.iter().find(free).map(|s| s.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn g(slot: &str, rarity: &str, name: &str, copy: &str) -> Gear {
        let text = format!("Item Class: X\nRarity: Rare\n{name}\nBase\n--------\n{copy}");
        Gear { slot: slot.into(), rarity: rarity.into(), name: name.into(), base: "Base".into(), copy: text.clone(),
            lines: crate::trade::mods(&text).into_iter().map(|m| m.text).collect() }
    }
    fn gear() -> Vec<Gear> {
        vec![
            g("Ring 1", "rare", "Good", "Item Level: 80\n--------\n+30% to Fire Resistance\n+20% to Cold Resistance\n"),
            g("Ring 2", "rare", "Bad", "Item Level: 80\n--------\n+8% to Lightning Resistance\n+10% to Cold Resistance\n"),
            g("Belt", "unique", "Buckle", "Item Level: 71\n--------\n{ Implicit Modifier — Charm }\nHas 2(1-2) Charm Slots\n"),
            g("Charm 1", "magic", "Ruby", "+25% to Fire Resistance\n--------\nItem Level: 71\n"),
            g("Body Armour", "rare", "Coat", "Sockets: S S \n--------\nItem Level: 71\n--------\n+40% to Fire Resistance\n+30% to Cold Resistance\n"),
            g("Boots", "rare", "Shoes", "Sockets: S \n--------\nItem Level: 71\n--------\n+12% to Lightning Resistance (rune)\n--------\n10% increased Movement Speed\n+30% to Cold Resistance\n"),
        ]
    }

    #[test]
    fn the_list_in_order() {
        let s = steps(&gear(), true, false, Some(84), Some([75, 80, 48, -10]));
        let ids: Vec<&str> = s.iter().map(|x| x.id.as_str()).collect();
        assert_eq!(ids, ["res-lightning@Ring 2:Bad", "charm-1of2@Buckle", "sockets-Coat", "speed@Shoes", "res-chaos@Boots:Shoes"]);
        assert_eq!(s[0].text, "A ring with 35% or more gets you to 75%. Your old one also gives 10% cold.");
        assert_eq!(s[0].search.as_ref().unwrap()["stats"][0]["filters"][0], json!({ "id": "pseudo.pseudo_total_lightning_resistance", "value": { "min": 35 } }));
        assert_eq!(s[1].slots, ["Charm 2"]);
        assert_eq!((s[2].title.as_str(), s[2].ex.as_deref()), ("2 empty sockets", Some("storm-rune")));
        // Without your sheet's numbers no resistance is called low.
        assert!(steps(&gear(), true, false, Some(84), None).iter().all(|x| !x.id.starts_with("res-")));
        assert!(steps(&[], true, false, None, Some([0; 4])).is_empty());
        // PoE 1 has no charms or runes; from the site a missing piece is an empty slot.
        let one = steps(&gear(), false, true, Some(84), None);
        assert!(one.iter().any(|x| x.id == "empty-Helmet") && one.iter().all(|x| !x.id.starts_with("charm") && !x.id.starts_with("sockets")));
    }

    #[test]
    fn sheet_follows_swaps_but_not_late_copies() {
        let all = gear();
        let mut s = Sheet::new([75, 80, 48, -10], &all[..1], false, "");
        assert!(s.learn(&all));
        assert_eq!(s.now(&all), [75, 80, 48, -10], "pieces copied later were already in the numbers");
        let mut swapped = all.clone();
        swapped[1] = g("Ring 2", "rare", "New", "Item Level: 80\n--------\n+38% to Lightning Resistance\n");
        assert!(!s.learn(&swapped));
        assert_eq!(s.now(&swapped), [75, 70, 78, -10]);
        // Read from the site: a ring in a slot that was empty counts.
        let w = Sheet::new([10, 10, 10, 0], &all[..1], true, "");
        assert_eq!(w.now(&all[..2]), [10, 20, 18, 0]);
    }

    #[test]
    fn slots_while_copying() {
        let mut done: Vec<String> = vec![];
        for (class, two, want) in [("Rings", false, Some("Ring 1")), ("Rings", false, Some("Ring 2")), ("Rings", false, None), ("Charms", false, Some("Charm 1")),
            ("Daggers", false, Some("Weapon 1")), ("Daggers", false, Some("Weapon 2")), ("Bows", true, None), ("Life Flasks", false, None)] {
            let s = next_slot(class, two, &done);
            assert_eq!(s.as_deref(), want, "{class}");
            done.extend(s);
        }
    }
}
