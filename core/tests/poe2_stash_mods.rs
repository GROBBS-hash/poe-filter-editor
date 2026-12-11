//! The Stash searches page's PoE 2 data (core/data/poe2_stash_mods.json, built by tools/build_poe2_searches.mjs):
//! each mod's search piece must find its own mod and no other mod of the same list, so a refresh after a patch
//! can't quietly make one tick light up the wrong items.

use regex::Regex;
use serde_json::Value;

fn data() -> Value {
    serde_json::from_str(include_str!("../data/poe2_stash_mods.json")).expect("poe2_stash_mods.json is JSON")
}

/// A line as it looks on an item: a number where the "#" is. The search box ignores case.
fn sample(line: &str) -> String {
    line.replace('#', "12").to_lowercase()
}

fn check(list: &[Value], text_key: &str, extra: &[&str]) {
    assert!(!list.is_empty());
    let lines: Vec<String> = list.iter().map(|m| m[text_key].as_str().unwrap().to_string()).collect();
    for m in list {
        let own = m[text_key].as_str().unwrap();
        let tok = m["tok"].as_str().unwrap();
        assert!(!tok.is_empty() && tok.len() < 60, "{own}: piece {tok:?}");
        let re = Regex::new(&format!("(?i){tok}")).unwrap_or_else(|e| panic!("{own}: {tok:?} isn't a search: {e}"));
        assert!(re.is_match(&sample(own)), "{own}: {tok:?} doesn't find its own mod");
        for other in lines.iter().filter(|l| l.as_str() != own) {
            assert!(!re.is_match(&sample(other)), "{own}: {tok:?} also finds {other:?}");
        }
        for e in extra {
            assert!(!re.is_match(&sample(e)), "{own}: {tok:?} also finds {e:?}");
        }
    }
}

#[test]
fn waystone_pieces_find_only_their_mod() {
    let d = data();
    let props = ["Waystone (Tier #)", "Item Rarity: +#%", "Monster Pack Size: +#%", "Monster Rarity: +#%", "Monster Effectiveness: +#%",
        "Waystone Drop Chance: +#%", "Revives Available: #", "Item Level: #", "Item Class: Waystones"];
    check(d["waystone"].as_array().unwrap(), "text", &props);
}

#[test]
fn tablet_relic_and_gear_pieces_find_only_their_mod() {
    let d = data();
    check(d["tablet"].as_array().unwrap(), "text", &["Item Class: Tablets"]);
    check(d["tabletTypes"].as_array().unwrap(), "name", &[]);
    check(d["relic"].as_array().unwrap(), "text", &["Item Class: Relics"]);
    check(d["gear"].as_array().unwrap(), "text", &["Item Level: #", "Quality: +#%", "Armour: #", "Energy Shield: #", "Evasion Rating: #"]);
}

#[test]
fn every_list_is_there() {
    let d = data();
    assert!(d["source"].as_str().unwrap().contains("PoE 2"));
    assert!(d["waystone"].as_array().unwrap().len() >= 25);
    assert_eq!(d["tabletTypes"].as_array().unwrap().len(), 8);
    assert!(d["tablet"].as_array().unwrap().len() >= 60);
    assert!(d["relic"].as_array().unwrap().len() >= 30);
    assert!(d["gear"].as_array().unwrap().len() >= 200);
}
