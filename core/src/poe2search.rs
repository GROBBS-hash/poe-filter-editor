//! PoE 2 stash searches (11 Dec 2026, for the 1.0 launch: "add all the stuff we've added for PoE one that's
//! relevant for PoE two"): waystones, precursor tablets and Sanctum relics, the way the Map mods page does PoE 1 maps.
//!
//! The mod lists and each mod's short search code come from poe.re's generated data (credited in the app; see
//! core/data/poere/README.md). The app downloads the current copy once a day; the copy in core/data/poere/poe2 is
//! the fallback. Only the data is used: the search text is made here.

use crate::mapregex::at_least;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// One mod a waystone, tablet or relic can have (a mod that's two lines is joined with " / ").
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Poe2Mod {
    pub id: i64,
    pub text: String,
    /// Short text that only this mod has, for the stash search.
    pub token: String,
    pub prefix: bool,
    /// The magic name it gives ("of Flames"): waystones only, empty otherwise.
    pub name: String,
    /// What it's for: on tablets the league mechanic ("ritual", "breach", "incursion" = Temple, "map_boss" =
    /// Overseer, "default" = any tablet), on waystones how high a tier it rolls on.
    pub tags: Vec<String>,
    /// The trade site's stat id.
    pub trade_id: Option<String>,
}

/// The lists the PoE 2 search page uses.
#[derive(Debug, Clone, Default, Serialize)]
pub struct Poe2Lists {
    pub waystone: Vec<Poe2Mod>,
    pub tablet: Vec<Poe2Mod>,
    pub relic: Vec<Poe2Mod>,
    /// Where the lists came from ("poe.re data, patch 0.5.5.10").
    pub source: String,
}

/// The bundled fallback copies: waystone mods, tablet mods, relic mods, waystone trade ids, tablet trade ids.
pub fn bundled() -> [Value; 5] {
    let p = |s: &str| serde_json::from_str::<Value>(s).unwrap_or_default();
    [p(include_str!("../data/poere/poe2/waystone.json")), p(include_str!("../data/poere/poe2/tablet.json")),
     p(include_str!("../data/poere/poe2/relic.json")), p(include_str!("../data/poere/poe2/waystone_trade_ids.json")),
     p(include_str!("../data/poere/poe2/tablet_trade_ids.json"))]
}

/// Reads a poe.re waystone or tablet file (`{"tokens": [...]}`) and its trade id file, sorted by text.
pub fn load_mods(file: &Value, trade_ids: &Value) -> Vec<Poe2Mod> {
    let mut out: Vec<Poe2Mod> = file["tokens"].as_array().into_iter().flatten().filter_map(|t| {
        let id = t["id"].as_i64()?;
        Some(Poe2Mod {
            id,
            text: t["rawText"].as_str()?.split('|').map(str::trim).collect::<Vec<_>>().join(" / "),
            token: t["regex"].as_str()?.to_string(),
            prefix: t["options"]["prefix"].as_bool().unwrap_or(false),
            name: t["options"]["name"].as_str().unwrap_or("").to_string(),
            tags: t["options"]["tags"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)).collect(),
            trade_id: trade_ids[id.to_string()].as_str().map(String::from),
        })
    }).filter(|m| !m.token.is_empty()).collect();
    out.sort_by(|a, b| a.text.to_lowercase().cmp(&b.text.to_lowercase()));
    out
}

/// Reads poe.re's relic file (a list of `{id, name, regex, affix}`), prefixes first.
pub fn load_relics(file: &Value) -> Vec<Poe2Mod> {
    let mut out: Vec<Poe2Mod> = file.as_array().into_iter().flatten().filter_map(|t| Some(Poe2Mod {
        id: t["id"].as_i64()?,
        text: t["name"].as_str()?.to_string(),
        token: t["regex"].as_str()?.to_string(),
        prefix: t["affix"].as_str() == Some("PREFIX"),
        name: String::new(),
        tags: vec![],
        trade_id: None,
    })).filter(|m| !m.token.is_empty()).collect();
    out.sort_by(|a, b| b.prefix.cmp(&a.prefix).then(a.text.to_lowercase().cmp(&b.text.to_lowercase())));
    out
}

/// What you want from a waystone. Every part is optional; nothing set = no search.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct WaystoneSearch {
    /// Mods you can't (or won't) run: waystones with any of them stay dark.
    pub avoid: Vec<i64>,
    /// Mods you want, and whether a waystone needs all of them (or any one).
    pub want: Vec<i64>,
    pub want_all: bool,
    pub tier_min: Option<u32>,
    pub tier_max: Option<u32>,
    /// "normal", "magic", "rare". None or all three = any.
    pub rarity: Vec<String>,
    /// "yes" = corrupted only, "no" = not corrupted, anything else = either.
    pub corrupted: String,
    /// Only ones with "Players in area are #% Delirious" (Distilled Emotions / delirium waystones).
    pub delirious: bool,
    /// Minimums, in % (what the waystone's own lines show).
    pub item_rarity: Option<u32>,
    pub drop_chance: Option<u32>,
    pub pack_size: Option<u32>,
    pub monster_rarity: Option<u32>,
    pub revives_min: Option<u32>,
}

/// What you want from a precursor tablet.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct TabletSearch {
    pub want: Vec<i64>,
    pub want_all: bool,
    /// Which kinds of tablet ("breach", "ritual"…); none or all = any kind.
    pub kinds: Vec<String>,
    pub rarity: Vec<String>,
    pub uses_min: Option<u32>,
}

/// What you want from a Sanctum relic.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct RelicSearch {
    pub want: Vec<i64>,
    pub want_all: bool,
}

/// All of it, saved per game in the settings (PoE 2's own settings file).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Poe2Searches {
    pub waystone: WaystoneSearch,
    pub tablet: TabletSearch,
    pub relic: RelicSearch,
}

/// The kinds of tablet: the tag poe.re gives their mods, what to call it, and a piece of text only that kind has
/// (its base name, "Breach Precursor Tablet", or the line every one of that kind carries).
pub const TABLET_KINDS: [(&str, &str, &str); 8] = [
    ("default", "Irradiated", "irradiat"), ("breach", "Breach", "breach"), ("delirium", "Delirium", "delirium"),
    ("ritual", "Ritual", "ritual"), ("expedition", "Expedition", "expedition"), ("abyss", "Abyss", "abyss"),
    ("incursion", "Temple", "temple"), ("map_boss", "Overseer", "overseer"),
];

/// The game's search text for rarity ("Rarity: Rare" → "y: r"), or nothing when any rarity is fine.
fn rarity(r: &[String]) -> Option<String> {
    let mut l: Vec<&str> = ["normal", "magic", "rare"].into_iter().filter(|x| r.iter().any(|y| y == x)).map(|x| &x[..1]).collect();
    if l.is_empty() || l.len() == 3 { return None; }
    l.dedup();
    Some(if l.len() == 1 { format!("\"y: {}\"", l[0]) } else { format!("\"y: ({})\"", l.join("|")) })
}

fn digits(a: u32, b: u32) -> String {
    match (a, b) { (0, 9) => r"\d".into(), _ if a == b => a.to_string(), _ if b == a + 1 => format!("[{a}{b}]"), _ => format!("[{a}-{b}]") }
}

/// A regex for any whole number from `lo` to `hi` (both 0..=99), e.g. 5..=16 → "([5-9]|1[0-6])".
pub fn between(lo: u32, hi: u32) -> String {
    let (lo, hi) = (lo.min(99), hi.min(99));
    if lo > hi { return String::new(); }
    let mut alts: Vec<String> = Vec::new();
    let mut t = lo;
    while t <= hi {
        let tens = t / 10;
        let end = hi.min(tens * 10 + 9);
        let ones = digits(t % 10, end % 10);
        alts.push(if tens == 0 { ones } else { format!("{tens}{ones}") });
        t = end + 1;
    }
    if alts.len() == 1 { alts.remove(0) } else { format!("({})", alts.join("|")) }
}

/// The tier part: a waystone's name ends "(Tier 15)", so the number sits between "r " and ")".
fn tier(min: Option<u32>, max: Option<u32>) -> Option<String> {
    let lo = min.filter(|n| *n > 1);
    let hi = max.filter(|n| *n > 0);
    let num = match (lo, hi) {
        (None, None) => return None,
        (Some(a), None) => at_least(a),
        (a, Some(b)) => { let a = a.unwrap_or(1); if a > b { return None; } between(a, b) }
    };
    Some(format!("\"r {num}\\)\""))
}

/// Mod codes, each once, in list order.
fn tokens<'a>(mods: &'a [Poe2Mod], ids: &[i64]) -> Vec<&'a str> {
    let mut out: Vec<&str> = Vec::new();
    for m in mods.iter().filter(|m| ids.contains(&m.id)) { if !out.contains(&m.token.as_str()) { out.push(&m.token); } }
    out
}

/// "a|b" in one pair of quotes (any of them) or "a" "b" (all of them).
fn combine(parts: &[&str], all: bool) -> Option<String> {
    if parts.is_empty() { return None; }
    Some(if all { parts.iter().map(|p| format!("\"{p}\"")).collect::<Vec<_>>().join(" ") } else { format!("\"{}\"", parts.join("|")) })
}

/// The start of each waystone line the search looks for (English client): "Item Rarity: +45%" etc.
const WAYSTONE_LINES: [(&str, &str); 4] = [("item_rarity", "m rar"), ("drop_chance", "p c"), ("pack_size", "k s"), ("monster_rarity", "r rar")];

/// The stash search for waystones: hides any with a mod you can't run, keeps only what you asked for.
pub fn waystone_regex(mods: &[Poe2Mod], w: &WaystoneSearch) -> String {
    let mut parts: Vec<String> = Vec::new();
    parts.extend(rarity(&w.rarity));
    parts.extend(tier(w.tier_min, w.tier_max));
    let bad = tokens(mods, &w.avoid);
    if !bad.is_empty() { parts.push(format!("\"!{}\"", bad.join("|"))); }
    parts.extend(combine(&tokens(mods, &w.want), w.want_all));
    match w.corrupted.as_str() { "yes" => parts.push("\"corr\"".into()), "no" => parts.push("\"!corr\"".into()), _ => {} }
    if w.delirious { parts.push("\"delir\"".into()); }
    for (key, start) in WAYSTONE_LINES {
        let v = match key { "item_rarity" => w.item_rarity, "drop_chance" => w.drop_chance, "pack_size" => w.pack_size, _ => w.monster_rarity };
        if let Some(n) = v.filter(|n| *n > 0) { parts.push(format!("\"{start}.*{}%\"", at_least(n))); }
    }
    // "Revives Available: 3".
    if let Some(n) = w.revives_min.filter(|n| *n > 0) { parts.push(format!("\"le: {}\"", at_least(n))); }
    parts.join(" ")
}

/// The stash search for precursor tablets.
pub fn tablet_regex(mods: &[Poe2Mod], t: &TabletSearch) -> String {
    let mut parts: Vec<String> = Vec::new();
    parts.extend(rarity(&t.rarity));
    let kinds: Vec<&str> = TABLET_KINDS.iter().filter(|k| t.kinds.iter().any(|x| x == k.0)).map(|k| k.2).collect();
    if !kinds.is_empty() && kinds.len() < TABLET_KINDS.len() {
        parts.push(if kinds.len() == 1 { format!("\"{}\"", kinds[0]) } else { format!("\"({})\"", kinds.join("|")) });
    }
    parts.extend(combine(&tokens(mods, &t.want), t.want_all));
    // "10 Uses Remaining".
    if let Some(n) = t.uses_min.filter(|n| *n > 1) { parts.push(format!("\"{} us\"", at_least(n))); }
    parts.join(" ")
}

/// The stash search for relics.
pub fn relic_regex(mods: &[Poe2Mod], r: &RelicSearch) -> String {
    combine(&tokens(mods, &r.want), r.want_all).unwrap_or_default()
}

/// A short name for a waystone search, for the F10 Searches window.
pub fn waystone_name(mods: &[Poe2Mod], w: &WaystoneSearch) -> String {
    let mut bits: Vec<String> = Vec::new();
    match (w.tier_min.filter(|n| *n > 1), w.tier_max) {
        (Some(a), Some(b)) => bits.push(format!("tier {a}-{b}")),
        (Some(a), None) => bits.push(format!("tier {a}+")),
        (None, Some(b)) => bits.push(format!("up to tier {b}")),
        _ => {}
    }
    let n = mods.iter().filter(|m| w.avoid.contains(&m.id)).count();
    if n > 0 { bits.push(format!("no {n} bad mod{}", if n == 1 { "" } else { "s" })); }
    if !w.want.is_empty() { bits.push(format!("{} wanted mod{}", w.want.len(), if w.want.len() == 1 { "" } else { "s" })); }
    if bits.is_empty() { "Waystones".into() } else { format!("Waystones: {}", bits.join(", ")) }
}

/// The waystone mods a pasted search hides that are on our list (its "!a|b" parts), so a guide's search made on
/// poe2.re can be read back into ticks.
pub fn avoid_from_regex(mods: &[Poe2Mod], text: &str) -> Vec<i64> {
    let parts: Vec<&str> = if text.contains('"') { text.split('"').skip(1).step_by(2).collect() } else { text.split_whitespace().collect() };
    let mut out = Vec::new();
    for p in parts {
        let Some(rest) = p.trim().strip_prefix('!') else { continue };
        for piece in rest.split('|').map(str::trim).filter(|x| !x.is_empty()) {
            for m in mods.iter().filter(|m| m.token == piece) { if !out.contains(&m.id) { out.push(m.id); } }
        }
    }
    out
}

/// A mod's words with its numbers and ranges as "#" ("Monsters deal (5-24)% of Damage as Extra Fire" and
/// "Monsters deal #% of Damage as Extra Fire" are the same mod), for matching lists from different places.
pub fn hash_text(t: &str) -> String {
    static NUM: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
    let re = NUM.get_or_init(|| regex::Regex::new(r"\(-?\d+(?:\.\d+)?-\-?\d+(?:\.\d+)?\)|-?\d+(?:\.\d+)?").unwrap());
    re.replace_all(&t.to_lowercase(), "#").split_whitespace().collect::<Vec<_>>().join(" ")
}

/// What the waystone page asks for, to search the trade site with (17 Dec, from Arbiter: "if you'd rather buy rolled
/// maps than roll them yourself"). Minimums are the waystone's own lines, in %; `avoid` is mod text.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct WaystoneTradeAsk {
    pub tier_min: Option<u32>,
    pub item_rarity: Option<u32>,
    pub pack_size: Option<u32>,
    pub drop_chance: Option<u32>,
    pub monster_rarity: Option<u32>,
    pub monster_effect: Option<u32>,
    pub avoid: Vec<String>,
}

/// The trade site search for waystones like that: instant buyout, cheapest first, the tier and minimums as the trade
/// site's waystone filters, and the avoided mods as a "none of these" group. Also says how many avoided mods the trade
/// site has no stat for (they can't be left out there).
pub fn waystone_trade_query(mods: &[Poe2Mod], ask: &WaystoneTradeAsk) -> (Value, usize) {
    let mut map = serde_json::Map::new();
    let mut min = |key: &str, v: Option<u32>, floor: u32| {
        if let Some(n) = v.filter(|n| *n > floor) { map.insert(key.into(), serde_json::json!({ "min": n })); }
    };
    min("map_tier", ask.tier_min, 1);
    min("map_iir", ask.item_rarity, 0);
    min("map_packsize", ask.pack_size, 0);
    min("map_bonus", ask.drop_chance, 0);
    min("map_rare_monsters", ask.monster_rarity, 0);
    min("map_magic_monsters", ask.monster_effect, 0);
    let mut not = Vec::new();
    let mut missing = 0;
    for a in &ask.avoid {
        let want = hash_text(a);
        match mods.iter().find(|m| hash_text(&m.text) == want).and_then(|m| m.trade_id.clone()) {
            Some(id) => if !not.iter().any(|f: &Value| f["id"] == id) { not.push(serde_json::json!({ "id": id })) },
            None => missing += 1,
        }
    }
    let mut filters = serde_json::json!({ "type_filters": { "filters": { "category": { "option": "map.waystone" } } } });
    if !map.is_empty() { filters["map_filters"] = serde_json::json!({ "filters": map }); }
    let stats = if !not.is_empty() { serde_json::json!([{ "type": "not", "filters": not }]) } else { serde_json::json!([{ "type": "and", "filters": [] }]) };
    (serde_json::json!({ "query": { "status": { "option": "securable" }, "stats": stats, "filters": filters }, "sort": { "price": "asc" } }), missing)
}

/// The waystone list in the shape the Ctrl+D map check reads, so it warns about the waystone mods ticked Avoid.
pub fn as_map_mods(mods: &[Poe2Mod]) -> Vec<crate::mapregex::MapModEntry> {
    mods.iter().map(|m| crate::mapregex::MapModEntry { id: m.id, text: m.text.clone(), token: m.token.clone(), scary: 0, nightmare: false,
        trade_id: m.trade_id.clone(), danger: None }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lists() -> (Vec<Poe2Mod>, Vec<Poe2Mod>, Vec<Poe2Mod>) {
        let [w, t, r, wi, ti] = bundled();
        (load_mods(&w, &wi), load_mods(&t, &ti), load_relics(&r))
    }

    /// A tiny stand-in for the game's search: each quoted part must match (or, with "!", must not).
    fn lights(search: &str, item: &str) -> bool {
        let item = item.to_lowercase();
        search.split('"').skip(1).step_by(2).all(|p| {
            let (neg, p) = match p.strip_prefix('!') { Some(x) => (true, x), None => (false, p) };
            let re = regex::RegexBuilder::new(p).case_insensitive(true).multi_line(true).build().unwrap();
            re.is_match(&item) != neg
        })
    }

    #[test]
    fn bundled_lists_load() {
        let (w, t, r) = lists();
        assert!(w.len() >= 25 && t.len() >= 60 && r.len() >= 20, "{} {} {}", w.len(), t.len(), r.len());
        assert!(w.iter().all(|m| !m.name.is_empty()));
        assert!(w.iter().filter(|m| m.trade_id.is_some()).count() > 20);
        assert!(r[0].prefix && !r.last().unwrap().prefix);
        // Two-line mods read as one.
        assert!(w.iter().any(|m| m.text.contains(" / ")));
    }

    #[test]
    fn numbers_between() {
        assert_eq!(between(5, 16), "([5-9]|1[0-6])");
        assert_eq!(between(15, 16), "1[56]");
        assert_eq!(between(10, 10), "10");
        assert_eq!(between(1, 9), "[1-9]");
        for (lo, hi) in [(1, 16), (3, 11), (9, 20), (12, 19), (7, 7), (0, 99)] {
            let re = regex::Regex::new(&format!("^{}$", between(lo, hi))).unwrap();
            for n in 0..120u32 { assert_eq!(re.is_match(&n.to_string()), n >= lo && n <= hi, "{lo}-{hi} {n}"); }
        }
    }

    #[test]
    fn waystone_search_lights_the_right_waystones() {
        let (mods, _, _) = lists();
        let regen = mods.iter().find(|m| m.text.contains("less Recovery Rate")).unwrap();
        let fire = mods.iter().find(|m| m.text.contains("Extra Fire")).unwrap();
        let w = WaystoneSearch { avoid: vec![regen.id], tier_min: Some(15), rarity: vec!["rare".into()], pack_size: Some(20), corrupted: "no".into(), ..Default::default() };
        let s = waystone_regex(&mods, &w);
        assert!(s.len() <= 250, "{s}");
        let good = "Item Class: Waystones\nRarity: Rare\nGrim Path\nWaystone (Tier 15)\n--------\nWaystone Tier: 15\nMonster Pack Size: +25%\nItem Rarity: +40%\n--------\nMonsters deal 10% of Damage as Extra Fire";
        assert!(lights(&s, good), "{s}");
        assert!(!lights(&s, &good.replace("(Tier 15)", "(Tier 14)")), "tier 14 stays dark");
        assert!(!lights(&s, &good.replace("+25%", "+12%")), "pack size too low");
        assert!(!lights(&s, &format!("{good}\nPlayers have 30% less Recovery Rate of Life and Energy Shield")), "bad mod");
        assert!(!lights(&s, &format!("{good}\nCorrupted")), "corrupted");
        assert!(!lights(&s, &good.replace("Rarity: Rare", "Rarity: Magic")), "magic");
        // Wanting a mod: only ones with it.
        let want = waystone_regex(&mods, &WaystoneSearch { want: vec![fire.id], tier_min: Some(5), tier_max: Some(10), ..Default::default() });
        assert!(lights(&want, &good.replace("(Tier 15)", "(Tier 10)")), "{want}");
        assert!(!lights(&want, &good), "tier 15 is over 10");
        assert!(!lights(&want, &good.replace("(Tier 15)", "(Tier 1)")), "tier 1 is under 5");
        // Reads back.
        assert_eq!(avoid_from_regex(&mods, &s), mods.iter().filter(|m| m.token == regen.token).map(|m| m.id).collect::<Vec<_>>());
        assert_eq!(waystone_regex(&mods, &WaystoneSearch::default()), "");
        assert_eq!(waystone_name(&mods, &w), "Waystones: tier 15+, no 1 bad mod");
    }

    #[test]
    fn every_avoid_code_finds_only_its_own_mod() {
        // Each mod's code lights waystones with that mod, and not a waystone that only has some other mod.
        let (mods, _, _) = lists();
        for m in &mods {
            let s = waystone_regex(&mods, &WaystoneSearch { want: vec![m.id], ..Default::default() });
            let own = m.text.replace(" / ", "\n").replace('(', "").replace(')', "");
            assert!(lights(&s, &own), "{} doesn't find {}", m.token, m.text);
            for o in mods.iter().filter(|o| o.token != m.token) {
                let other = o.text.replace(" / ", "\n").replace('(', "").replace(')', "");
                assert!(!lights(&s, &other), "{} ({}) also finds {}", m.token, m.text, o.text);
            }
        }
    }

    #[test]
    fn tablet_and_relic() {
        let (_, tabs, relics) = lists();
        let gold = tabs.iter().find(|m| m.text.contains("Gold found")).unwrap();
        let s = tablet_regex(&tabs, &TabletSearch { want: vec![gold.id], kinds: vec!["breach".into(), "ritual".into()], uses_min: Some(8), ..Default::default() });
        let tab = "Item Class: Tablet\nRarity: Magic\nBreach Precursor Tablet\n--------\n10 Uses Remaining\n--------\n30% increased Gold found in Map";
        assert!(lights(&s, tab), "{s}");
        assert!(!lights(&s, &tab.replace("Breach", "Abyss")), "wrong kind");
        assert!(!lights(&s, &tab.replace("10 Uses", "5 Uses")), "too few uses");
        let life = relics.iter().find(|m| m.text.contains("maximum Life")).unwrap();
        let mv = relics.iter().find(|m| m.text.contains("Movement Speed")).unwrap();
        assert_eq!(relic_regex(&relics, &RelicSearch { want: vec![life.id, mv.id], want_all: false }), format!("\"{}|{}\"", life.token, mv.token));
        assert_eq!(relic_regex(&relics, &RelicSearch::default()), "");
    }

    #[test]
    fn ctrl_d_finds_bad_waystone_mods() {
        let (mods, _, _) = lists();
        let regen = mods.iter().find(|m| m.text.contains("less Recovery Rate")).unwrap();
        let t = "Item Class: Waystones\nRarity: Rare\nGrim Path\nWaystone (Tier 15)\n--------\nWaystone Tier: 15\nMonster Pack Size: +25%\n--------\nItem Level: 79\n--------\nPlayers have 31% less Recovery Rate of Life and Energy Shield\nMonsters deal 20% of Damage as Extra Fire\nArea has patches of Ignited Ground\n";
        let info = crate::maps::map_info_bad(t, &as_map_mods(&mods), &[regen.id]);
        let warned: Vec<&str> = info.mods.iter().filter(|m| m.warn.is_some()).map(|m| m.text.as_str()).collect();
        assert_eq!(warned, ["Players have 31% less Recovery Rate of Life and Energy Shield"], "{:?}", info.mods);
        assert_eq!(info.tier, Some(15));
        let none = crate::maps::map_info_bad(t, &as_map_mods(&mods), &[]);
        assert!(none.mods.iter().all(|m| m.warn.is_none()) && none.mods.len() == 3);
    }

    #[test]
    fn waystone_trade_search_has_the_tier_minimums_and_none_of_the_avoided_mods() {
        let (mods, _, _) = lists();
        assert_eq!(hash_text("Monsters deal (5-24)% of Damage as Extra Fire"), hash_text("Monsters deal #% of Damage as Extra Fire"));
        let fire = mods.iter().find(|m| hash_text(&m.text) == hash_text("Monsters deal #% of Damage as Extra Fire")).unwrap();
        let ask = WaystoneTradeAsk { tier_min: Some(15), item_rarity: Some(100), pack_size: Some(0),
            avoid: vec!["Monsters deal #% of Damage as Extra Fire".into(), "Not a waystone mod".into()], ..Default::default() };
        let (q, missing) = waystone_trade_query(&mods, &ask);
        assert_eq!(q["query"]["filters"]["type_filters"]["filters"]["category"]["option"], "map.waystone");
        assert_eq!(q["query"]["filters"]["map_filters"]["filters"]["map_tier"]["min"], 15);
        assert_eq!(q["query"]["filters"]["map_filters"]["filters"]["map_iir"]["min"], 100);
        assert!(q["query"]["filters"]["map_filters"]["filters"].get("map_packsize").is_none(), "0 means any");
        assert_eq!(q["query"]["stats"][0]["type"], "not");
        assert_eq!(q["query"]["stats"][0]["filters"][0]["id"], fire.trade_id.clone().unwrap().as_str());
        assert_eq!(missing, 1);
        // Nothing asked: just waystones, cheapest first.
        let (plain, _) = waystone_trade_query(&mods, &WaystoneTradeAsk::default());
        assert!(plain["query"]["filters"].get("map_filters").is_none());
        assert_eq!(plain["sort"]["price"], "asc");
    }
}
