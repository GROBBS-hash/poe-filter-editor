//! PoE 2 "Endgame bases" (Presets page, 15 Dec 2026, design A he picked): pick the exact armour and weapon bases you
//! want (an Evasion/ES chest, a dagger...) and they stand out on the ground in a look you choose, with an optional
//! minimum item level and quality. One rule in My edits, kept at the top of the filter so it wins over NeverSink.

use crate::profiles::Game;
use crate::rules::{style_actions, CustomStyle, Rule};
use serde::{Deserialize, Serialize};

/// Label start of the rule (not "Preset: Endgame…": that is the levelling page's endgame layer, which it clears).
pub const PREFIX: &str = "Preset: Wanted bases";

/// One PoE 2 base (core/data/poe2_bases.json, from tools/build_poe2_bases.mjs).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Base {
    /// Name, filter class, required level.
    pub n: String,
    pub c: String,
    pub l: u32,
    #[serde(default)] pub ar: u32,
    #[serde(default)] pub ev: u32,
    #[serde(default)] pub es: u32,
    /// Implicit text ("" = none).
    #[serde(default)] pub imp: String,
    /// Picture path on poe2db's CDN, under Art/2DItems/, without ".webp".
    #[serde(default)] pub img: String,
    /// Weapons: physical damage [min, max], attacks per second x100, crit chance x100.
    #[serde(default, skip_serializing_if = "Option::is_none")] pub dmg: Option<[u32; 2]>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub aps: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub crit: Option<u32>,
}

/// Every PoE 2 1.0 armour and weapon base.
pub fn poe2_bases() -> &'static [Base] { LIST.get(|| parse(crate::datafeed::BASES2).unwrap_or_default()) }

/// The list in use: the app's own copy, or a newer one downloaded since (crate::datafeed).
static LIST: crate::datafeed::Slot<Vec<Base>> = crate::datafeed::Slot::new();

fn parse(text: &str) -> Result<Vec<Base>, String> {
    let v: Vec<Base> = serde_json::from_str(text).map_err(|e| e.to_string())?;
    if v.is_empty() { return Err("no bases".into()); }
    Ok(v)
}

pub(crate) fn check(text: &str) -> Result<(), String> { parse(text).map(|_| ()) }
pub(crate) fn install(text: &str) -> Result<(), String> { LIST.set(parse(text)?); Ok(()) }

/// Your picks (kept with the profile).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct BasePicks {
    pub bases: Vec<String>,
    /// Only from this item level (0 = any).
    pub min_ilvl: u32,
    /// Only with at least this much quality (0 = any).
    pub min_quality: u32,
    /// Rares too (off = only normal and magic, for crafting).
    pub rares: bool,
    /// The look (None = the style passed in).
    pub look: Option<CustomStyle>,
}

impl Default for BasePicks {
    fn default() -> Self { Self { bases: vec![], min_ilvl: 0, min_quality: 0, rares: true, look: None } }
}

fn quote(names: &[&str]) -> String {
    names.iter().map(|n| format!("\"{}\"", n.replace('"', ""))).collect::<Vec<_>>().join(" ")
}

/// The rule for your picks: names the game doesn't have are left out (so the filter always loads); uniques are never
/// touched. PoE 2 only for now (the base list is PoE 2's).
pub fn rules(game: Game, p: &BasePicks, style: &CustomStyle) -> Vec<Rule> {
    if game != Game::Poe2 { return vec![]; }
    let all = poe2_bases();
    let mut picked: Vec<&Base> = all.iter().filter(|b| p.bases.iter().any(|x| *x == b.n)).collect();
    if picked.is_empty() { return vec![]; }
    picked.sort_by(|a, b| a.c.cmp(&b.c).then(a.n.cmp(&b.n)));
    let mut classes: Vec<&str> = picked.iter().map(|b| b.c.as_str()).collect();
    classes.dedup();
    let names: Vec<&str> = picked.iter().map(|b| b.n.as_str()).collect();
    let mut conditions = vec![
        format!("Class == {}", quote(&classes)),
        format!("BaseType == {}", quote(&names)),
        if p.rares { "Rarity <= Rare".to_string() } else { "Rarity <= Magic".to_string() },
    ];
    if p.min_ilvl > 0 { conditions.push(format!("ItemLevel >= {}", p.min_ilvl.min(100))); }
    if p.min_quality > 0 { conditions.push(format!("Quality >= {}", p.min_quality.min(30))); }
    let n = names.len();
    vec![Rule::Override {
        label: format!("{PREFIX}: {n} base{} stand{} out", if n == 1 { "" } else { "s" }, if n == 1 { "s" } else { "" }),
        show: true, conditions, actions: style_actions(p.look.as_ref().unwrap_or(style)), off: false, look: None,
    }]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn style() -> CustomStyle {
        CustomStyle { font_size: 42, text: [255, 211, 107, 255], border: Some([255, 211, 107, 255]), background: [20, 20, 20, 240],
            beam: None, minimap: None, sound: crate::rules::Sound::Default, label_hidden: false }
    }

    #[test]
    fn base_list_is_poe2_1_0() {
        let all = poe2_bases();
        assert!(all.len() > 600, "{}", all.len());
        let garb = all.iter().find(|b| b.n == "Assassin Garb").unwrap();
        assert_eq!((garb.c.as_str(), garb.l, garb.ev, garb.es, garb.ar), ("Body Armours", 73, 285, 87, 0));
        assert!(all.iter().all(|b| !b.n.starts_with("Runeforged ") && !b.img.is_empty()));
        // Every class is one the PoE 2 filter knows (no old "Shields").
        let known = crate::search::weapon_classes(Game::Poe2);
        for b in all {
            assert!(["Body Armours", "Helmets", "Gloves", "Boots"].contains(&b.c.as_str()) || known.contains(&b.c.as_str()), "{}: {}", b.n, b.c);
        }
        let dagger = all.iter().find(|b| b.c == "Daggers" && b.dmg.is_some()).unwrap();
        assert!(dagger.aps.unwrap() > 100);
    }

    #[test]
    fn picks_write_one_rule() {
        let p = BasePicks { bases: vec!["Assassin Garb".into(), "Grinning Mask".into(), "Not A Real Base".into()],
            min_ilvl: 80, min_quality: 0, rares: true, look: None };
        let r = rules(Game::Poe2, &p, &style());
        assert_eq!(r.len(), 1);
        let Rule::Override { label, show, conditions, actions, .. } = &r[0] else { panic!() };
        assert!(*show);
        assert_eq!(label, "Preset: Wanted bases: 2 bases stand out");
        assert_eq!(conditions, &vec![
            "Class == \"Body Armours\" \"Helmets\"".to_string(),
            "BaseType == \"Assassin Garb\" \"Grinning Mask\"".to_string(),
            "Rarity <= Rare".to_string(),
            "ItemLevel >= 80".to_string(),
        ]);
        assert!(actions.contains(&"SetTextColor 255 211 107 255".to_string()));
        assert!(!label.starts_with(crate::search::ENDGAME_PREFIX), "the levelling page clears its own rules by that prefix");
        // White and blue only, with quality; a look of its own.
        let own = CustomStyle { font_size: 30, ..style() };
        let p2 = BasePicks { rares: false, min_ilvl: 0, min_quality: 20, look: Some(own), ..p.clone() };
        let Rule::Override { conditions, actions, .. } = &rules(Game::Poe2, &p2, &style())[0] else { panic!() };
        assert!(conditions.contains(&"Rarity <= Magic".to_string()) && conditions.contains(&"Quality >= 20".to_string()));
        assert!(!conditions.iter().any(|c| c.starts_with("ItemLevel")));
        assert!(actions.contains(&"SetFontSize 30".to_string()));
        // Nothing picked, or PoE 1: no rule.
        assert!(rules(Game::Poe2, &BasePicks::default(), &style()).is_empty());
        assert!(rules(Game::Poe1, &p, &style()).is_empty());
    }
}
