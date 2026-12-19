//! Wealth tracker: what your stash is worth (poe.ninja prices), how that changes
//! over time, valuable items you haven't put up for sale, and "earnings
//! sessions": name a farming strategy, and see chaos / divines per hour.
//! No network here: the app reads the stash and hands the items over.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// A stash tab from the tab list.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Tab {
    pub index: usize,
    pub name: String,
    pub kind: String,
    /// "#rrggbb"
    pub colour: String,
    /// The site's own id: stays the same when the tab is moved or renamed.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub id: String,
}

/// Where tabs moved to when the tab list changed: old index -> new one. By the site's id; lists saved before it was kept
/// (24 Nov) go by name and kind (several tabs can share a name: in order), then by a kind there's only one of.
pub fn moved_tabs(old: &[Tab], new: &[Tab]) -> std::collections::HashMap<usize, usize> {
    let mut out = std::collections::HashMap::new();
    let mut taken = std::collections::HashSet::new();
    let mut go = |o: &Tab, n: Option<&Tab>| if let Some(n) = n { if taken.insert(n.index) { out.insert(o.index, n.index); return true; } false } else { false };
    let mut left: Vec<&Tab> = vec![];
    for o in old {
        if !(!o.id.is_empty() && go(o, new.iter().find(|n| n.id == o.id))) { left.push(o); }
    }
    // With ids, one that isn't there any more is gone.
    left.retain(|o| o.id.is_empty());
    let mut rest: Vec<&Tab> = vec![];
    for o in left {
        let nth = old.iter().filter(|x| x.index < o.index && x.name == o.name && x.kind == o.kind).count();
        if !go(o, new.iter().filter(|n| n.name == o.name && n.kind == o.kind).nth(nth)) { rest.push(o); }
    }
    for o in rest {
        let mut same = new.iter().filter(|n| n.kind == o.kind);
        let (one, two) = (same.next(), same.next());
        if two.is_none() && old.iter().filter(|x| x.kind == o.kind).count() == 1 { go(o, one); }
    }
    out
}

/// Picked tabs (a scan profile, the earnings tabs) after the list changed; ones that are gone drop out.
pub fn move_picked(picked: &[usize], moved: &std::collections::HashMap<usize, usize>) -> Vec<usize> {
    let mut v: Vec<usize> = picked.iter().filter_map(|i| moved.get(i).copied()).collect();
    v.sort_unstable();
    v.dedup();
    v
}

pub fn tabs_from_json(v: &Value) -> Vec<Tab> {
    v["tabs"].as_array().into_iter().flatten().filter(|t| !t["hidden"].as_bool().unwrap_or(false)).map(|t| {
        let c = &t["colour"];
        let ch = |k: &str| c[k].as_u64().unwrap_or(128) as u8;
        Tab {
            index: t["i"].as_u64().unwrap_or(0) as usize,
            name: t["n"].as_str().unwrap_or("").to_string(),
            kind: t["type"].as_str().unwrap_or("").to_string(),
            colour: format!("#{:02x}{:02x}{:02x}", ch("r"), ch("g"), ch("b")),
            id: t["id"].as_str().unwrap_or("").to_string(),
        }
    }).collect()
}

/// Guild stash tabs sit at this index and up in the tab list, so they never clash with your own tabs
/// (guild tab 2 is 1002). Scans, profiles, earnings and "Find in stash" treat them like any other tab.
pub const GUILD_TAB: usize = 1000;

pub fn is_guild(index: usize) -> bool { index >= GUILD_TAB }

/// The guild stash's tab list, moved up to GUILD_TAB and named "Guild · …".
pub fn guild_tabs_from_json(v: &Value) -> Vec<Tab> {
    tabs_from_json(v).into_iter().map(|mut t| { t.index += GUILD_TAB; t.name = format!("Guild · {}", t.name); t }).collect()
}

/// Strips the "<<set:MS>><<set:M>><<set:S>>" markup the stash API puts in names, and PoE 2's links
/// ("+39% to [Resistances|Fire Resistance]" reads "+39% to Fire Resistance").
fn clean(s: &str) -> String { unlink(&unmark(s)) }

/// "[Resistances|Fire Resistance]" -> "Fire Resistance", "[Evasion]" -> "Evasion".
fn unlink(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find('[') {
        let Some(j) = rest[i..].find(']').map(|j| i + j) else { break };
        out.push_str(&rest[..i]);
        let inner = &rest[i + 1..j];
        out.push_str(inner.rsplit('|').next().unwrap_or(inner));
        rest = &rest[j + 1..];
    }
    out.push_str(rest);
    out
}

fn unmark(s: &str) -> String {
    let mut out = String::new();
    let mut depth = 0;
    let b: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < b.len() {
        if b[i] == '<' && b.get(i + 1) == Some(&'<') { depth += 1; i += 2; continue; }
        if b[i] == '>' && b.get(i + 1) == Some(&'>') && depth > 0 { depth -= 1; i += 2; continue; }
        if depth == 0 { out.push(b[i]); }
        i += 1;
    }
    out.trim().to_string()
}

/// How to price one thing: (unique name, base / item name, kind) -> chaos each.
/// kind: "unique" (or "unique|<lines that tell its version>"), "gem" or "" (currency, fragments, cards, maps…).
pub type Lookup<'a> = &'a dyn Fn(Option<&str>, &str, &str) -> Option<f64>;

/// One stash item's worth, if poe.ninja prices it (rares and plain gear aren't).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Valued {
    pub tab: String,
    pub name: String,
    pub stack: u32,
    /// Chaos for the whole stack.
    pub value: f64,
    pub x: u32,
    pub y: u32,
    /// Already up for sale (has a "~price" note).
    pub listed: bool,
    pub icon: String,
    /// "Worth selling" adds up the same item from several stacks / slots: how many places it's in.
    #[serde(default)]
    pub places: u32,
    /// A rare priced from similar listings on the trade site (a rough guess, not poe.ninja).
    #[serde(default)]
    pub rare: bool,
    /// Divination cards: how many make a full set.
    #[serde(default)]
    pub max_stack: Option<u32>,
    /// Its price note ("~price 5 chaos": the item's own, or the tab's name), if listed.
    #[serde(default)]
    pub note: String,
}

/// An item's own lines, as the site sends them (plain strings or { description }).
fn mod_lines(item: &Value) -> String {
    ["implicitMods", "explicitMods"].iter().flat_map(|k| item[*k].as_array().into_iter().flatten())
        .filter_map(|m| m.as_str().or(m["description"].as_str())).collect::<Vec<_>>().join("\n")
}

pub fn value_item(item: &Value, tab: &str, lookup: Lookup) -> Option<Valued> {
    let frame = item["frameType"].as_u64().unwrap_or(0);
    let name = clean(item["name"].as_str().unwrap_or(""));
    let type_line = clean(item["typeLine"].as_str().unwrap_or(""));
    let base = item["baseType"].as_str().map(clean).unwrap_or_else(|| type_line.clone());
    let stack = item["stackSize"].as_u64().unwrap_or(1).max(1) as u32;
    // Maps of a special kind are priced (and listed) apart from plain ones: poe.ninja has "The Eradicator Map (Tier 16)",
    // "Drox Map (Tier 16)" (26 Nov: his Elder and conqueror drops all showed as plain 2c T16s in the map tracker).
    // Originator maps have no price of their own: listed apart, at the plain map's price.
    let is_map = base.contains("Map (Tier ") || base.ends_with(" Map");
    let implicits = || item["implicitMods"].as_array().into_iter().flatten().filter_map(|m| m.as_str().or(m["description"].as_str()));
    let special = if is_map && !matches!(frame, 3 | 9) {
        // Elder maps also say "Area is influenced by The Elder": the guardian line is the one with a price.
        const WHO: [&str; 8] = ["The Enslaver", "The Eradicator", "The Constrictor", "The Purifier", "Veritania", "Al-Hezmin", "Drox", "Baran"];
        implicits().find_map(|m| crate::item::map_occupant(m).filter(|w| WHO.contains(&w.as_str()))).map(|who| format!("{who} {base}"))
            .or_else(|| implicits().any(|m| m.contains("Originator")).then(|| format!("Originator {base}")))
    } else { None };
    if let Some(kind) = &special {
        let each = lookup(None, kind, "").or_else(|| lookup(None, &base, ""))?;
        if each <= 0.0 { return None; }
        return Some(Valued {
            tab: tab.to_string(), name: kind.clone(), stack, value: each * stack as f64,
            x: item["x"].as_u64().unwrap_or(0) as u32, y: item["y"].as_u64().unwrap_or(0) as u32,
            listed: [item["note"].as_str().unwrap_or(""), tab].iter().any(|n| n.starts_with("~price") || n.starts_with("~b/o")),
            icon: item["icon"].as_str().unwrap_or("").to_string(), places: 1, rare: false, max_stack: None,
            note: [item["note"].as_str().unwrap_or(""), tab].iter().find(|n| n.starts_with("~price") || n.starts_with("~b/o")).map(|n| n.to_string()).unwrap_or_default(),
        });
    }
    let each = match frame {
        // Uniques with versions (passives, abyssal sockets, flasks, charges): the lines that tell which, after a bar.
        3 | 9 => match crate::prices::version_lines(&mod_lines(item)) {
            Some(l) => lookup(Some(&name), &base, &format!("unique|{l}"))?,
            None => lookup(Some(&name), &base, "unique")?,
        },
        4 => lookup(None, &type_line, "gem")?,
        0..=2 if item["frameType"].is_number() && is_gear(item) => return None,
        _ => if base == "Chaos Orb" { 1.0 } else { lookup(None, &base, "").or_else(|| lookup(None, &type_line, ""))? },
    };
    if each <= 0.0 { return None; }
    let shown = if name.is_empty() { type_line.clone() } else { format!("{name} {base}") };
    Some(Valued {
        tab: tab.to_string(), name: shown, stack, value: each * stack as f64,
        x: item["x"].as_u64().unwrap_or(0) as u32, y: item["y"].as_u64().unwrap_or(0) as u32,
        // A price note on the item, or on the whole tab (a tab named "~price 5 chaos" prices everything in it).
        listed: [item["note"].as_str().unwrap_or(""), tab].iter().any(|n| n.starts_with("~price") || n.starts_with("~b/o")),
        icon: item["icon"].as_str().unwrap_or("").to_string(), places: 1, rare: false,
        max_stack: (frame == 6).then(|| item["maxStackSize"].as_u64().map(|m| m as u32)).flatten(),
        note: [item["note"].as_str().unwrap_or(""), tab].iter().find(|n| n.starts_with("~price") || n.starts_with("~b/o")).map(|n| n.to_string()).unwrap_or_default(),
    })
}

/// A rare in the stash, kept so "Price rares" can look it up on the trade site later.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Rare {
    /// The stash API's item id (stays the same while the item exists).
    pub id: String,
    pub tab: String,
    pub name: String,
    /// The item as Ctrl+C would copy it, for the price check's search.
    pub text: String,
    pub icon: String,
    pub x: u32,
    pub y: u32,
    pub listed: bool,
}

/// What the trade site said a rare is worth.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RarePrice {
    /// Chaos (0 = nothing like it listed).
    pub chaos: f64,
    /// Unix seconds.
    pub time: u64,
    /// How many similar items were for sale.
    pub found: u64,
}

/// Identified rare gear and jewels in a tab (unidentified ones can't be searched by their mods).
pub fn rares_in_tab(items: &Value, tab: &str) -> Vec<Rare> {
    items.as_array().into_iter().flatten().filter(|it| {
        it["frameType"].as_u64() == Some(2) && it["identified"].as_bool() != Some(false) && is_gear(it) && it["id"].is_string()
    }).map(|it| Rare {
        id: it["id"].as_str().unwrap_or("").to_string(),
        tab: tab.to_string(),
        name: format!("{} {}", clean(it["name"].as_str().unwrap_or("")), clean(it["typeLine"].as_str().unwrap_or(""))).trim().to_string(),
        text: item_text(it),
        icon: it["icon"].as_str().unwrap_or("").to_string(),
        x: it["x"].as_u64().unwrap_or(0) as u32, y: it["y"].as_u64().unwrap_or(0) as u32,
        listed: [it["note"].as_str().unwrap_or(""), tab].iter().any(|n| n.starts_with("~price") || n.starts_with("~b/o")),
    }).collect()
}

/// A rare as a stash entry, at the price the trade site gave it.
pub fn rare_valued(r: &Rare, chaos: f64) -> Valued {
    Valued { tab: r.tab.clone(), name: r.name.clone(), stack: 1, value: chaos, x: r.x, y: r.y, listed: r.listed,
        icon: r.icon.clone(), places: 1, rare: true, max_stack: None, note: String::new() }
}

/// The stash API's item as the game's Ctrl+C text (enough for the price check to read it).
pub fn item_text(it: &Value) -> String {
    const SEP: &str = "--------";
    let mut out: Vec<String> = Vec::new();
    let base = clean(it["baseType"].as_str().or(it["typeLine"].as_str()).unwrap_or(""));
    if let Some(c) = crate::item::base_classes().get(&base) { out.push(format!("Item Class: {c}")); }
    let rarity = match it["frameType"].as_u64() { Some(0) => "Normal", Some(1) => "Magic", Some(3) => "Unique", _ => "Rare" };
    out.push(format!("Rarity: {rarity}"));
    let name = clean(it["name"].as_str().unwrap_or(""));
    if !name.is_empty() { out.push(name); }
    out.push(clean(it["typeLine"].as_str().unwrap_or("")));
    let prop = |p: &Value| -> String {
        let mut n = clean(p["name"].as_str().unwrap_or(""));
        let vals: Vec<String> = p["values"].as_array().into_iter().flatten().filter_map(|v| v[0].as_str().map(String::from)).collect();
        if n.contains("{0}") {
            for (i, v) in vals.iter().enumerate() { n = n.replace(&format!("{{{i}}}"), v); }
            n
        } else if vals.is_empty() { n } else { format!("{n}: {}", vals.join(", ")) }
    };
    let props: Vec<String> = it["properties"].as_array().into_iter().flatten().map(prop).filter(|p| !p.is_empty()).collect();
    if !props.is_empty() { out.push(SEP.into()); out.extend(props); }
    let reqs: Vec<String> = it["requirements"].as_array().into_iter().flatten().map(prop).collect();
    if !reqs.is_empty() { out.push(SEP.into()); out.push("Requirements:".into()); out.extend(reqs); }
    if let Some(socks) = it["sockets"].as_array().filter(|s| !s.is_empty()) {
        let mut s = String::new();
        let mut group = None;
        for k in socks {
            let g = k["group"].as_u64();
            if group.is_some() { s.push(if g == group { '-' } else { ' ' }); }
            s.push_str(k["sColour"].as_str().unwrap_or("W"));
            group = g;
        }
        out.push(SEP.into());
        out.push(format!("Sockets: {s}"));
    }
    out.push(SEP.into());
    out.push(format!("Item Level: {}", it["ilvl"].as_u64().unwrap_or(0)));
    // Mods come as plain strings, or as { description, flags: { crafted, fractured } }.
    let line = |m: &Value, tag: Option<&str>| -> Option<String> {
        let (d, f) = match m { Value::String(s) => (s.clone(), &Value::Null), _ => (m["description"].as_str()?.to_string(), &m["flags"]) };
        let d = d.lines().map(clean).collect::<Vec<_>>().join("\n");
        let tag = tag.or(if f["crafted"].as_bool() == Some(true) { Some("crafted") } else if f["fractured"].as_bool() == Some(true) { Some("fractured") } else { None });
        Some(d.lines().map(|l| match tag { Some(t) => format!("{l} ({t})"), None => l.to_string() }).collect::<Vec<_>>().join("
"))
    };
    let section = |out: &mut Vec<String>, lines: Vec<String>| if !lines.is_empty() { out.push(SEP.into()); out.extend(lines); };
    let list = |k: &str, tag: Option<&str>| -> Vec<String> { it[k].as_array().into_iter().flatten().filter_map(|m| line(m, tag)).collect() };
    section(&mut out, list("enchantMods", Some("enchant")));
    section(&mut out, list("implicitMods", Some("implicit")));
    let mut ex = list("fracturedMods", Some("fractured"));
    ex.extend(list("explicitMods", None));
    ex.extend(list("craftedMods", Some("crafted")));
    section(&mut out, ex);
    let mut tail = Vec::new();
    for (k, n) in [("shaper", "Shaper"), ("elder", "Elder"), ("crusader", "Crusader"), ("redeemer", "Redeemer"), ("hunter", "Hunter"), ("warlord", "Warlord")] {
        if it["influences"][k].as_bool() == Some(true) { tail.push(format!("{n} Item")); }
    }
    if it["searing"].as_bool() == Some(true) { tail.push("Searing Exarch Item".into()); }
    if it["tangled"].as_bool() == Some(true) { tail.push("Eater of Worlds Item".into()); }
    if it["fractured"].as_bool() == Some(true) { tail.push("Fractured Item".into()); }
    if it["synthesised"].as_bool() == Some(true) { tail.push("Synthesised Item".into()); }
    section(&mut out, tail);
    if it["corrupted"].as_bool() == Some(true) { out.push(SEP.into()); out.push("Corrupted".into()); }
    out.join("
")
}

/// Normal/magic/rare gear and jewels (worth what the trade site says, not poe.ninja).
fn is_gear(item: &Value) -> bool {
    // Maps have tiers and item levels too, but poe.ninja prices them.
    // 3.30 names them "Blighted Map (Tier 2)" and gives a "Map Area" line instead of "Map Tier".
    let map = item["typeLine"].as_str().map(|t| t.ends_with(" Map") || t.contains("Map (Tier ") || t.contains("Waystone")).unwrap_or(false)
        || item["properties"].as_array().into_iter().flatten()
            .any(|p| p["name"].as_str().map(|n| n.starts_with("Map Tier") || n == "Map Area").unwrap_or(false));
    if map { return false; }
    item["properties"].as_array().map(|p| !p.is_empty()).unwrap_or(false) && item["stackSize"].is_null()
        || item["ilvl"].as_u64().unwrap_or(0) > 0 && item["stackSize"].is_null() && item["frameType"].as_u64().unwrap_or(0) <= 2
}

/// Everything poe.ninja prices in one tab's items.
pub fn value_tab(items: &Value, tab: &str, lookup: Lookup) -> Vec<Valued> {
    items.as_array().into_iter().flatten().filter_map(|it| value_item(it, tab, lookup)).collect()
}

/// Any item in the stash, for "Find in stash" (like PoeStash's search over every tab).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Found {
    /// Tab index and name (several tabs can share a name, e.g. "~price 5 chaos").
    pub tab_index: usize,
    pub tab: String,
    pub name: String,
    /// "Normal", "Magic", "Rare", "Unique", "Gem", "Currency", "Card"…
    pub kind: String,
    pub stack: u32,
    pub x: u32,
    pub y: u32,
    pub icon: String,
    pub ilvl: u32,
    /// Mods and properties, one per line (searched too, e.g. "maximum life").
    pub mods: String,
    /// The item's price note ("~price 2 chaos"), if any.
    pub note: String,
    /// Chaos for the stack, when the scan priced it.
    pub value: Option<f64>,
}

/// Every item in a tab (and gems socketed in its gear), for searching.
pub fn found_in_tab(items: &Value, tab_index: usize, tab: &str) -> Vec<Found> {
    let mut out = Vec::new();
    for it in items.as_array().into_iter().flatten() {
        out.push(found_item(it, tab_index, tab));
        for g in it["socketedItems"].as_array().into_iter().flatten() {
            let mut f = found_item(g, tab_index, tab);
            f.x = it["x"].as_u64().unwrap_or(0) as u32;
            f.y = it["y"].as_u64().unwrap_or(0) as u32;
            f.note = format!("in {}", clean(it["name"].as_str().filter(|n| !n.is_empty()).or(it["typeLine"].as_str()).unwrap_or("")));
            out.push(f);
        }
    }
    out
}

fn found_item(it: &Value, tab_index: usize, tab: &str) -> Found {
    let name = clean(it["name"].as_str().unwrap_or(""));
    let type_line = clean(it["typeLine"].as_str().unwrap_or(""));
    let kind = match it["frameType"].as_u64().unwrap_or(0) {
        0 => "Normal", 1 => "Magic", 2 => "Rare", 3 | 9 => "Unique", 4 => "Gem", 5 => "Currency", 6 => "Card", 7 => "Quest",
        8 => "Prophecy", _ => "Other",
    };
    let text = item_text(it);
    // The searchable part: everything after the name lines.
    let mods = text.lines().skip_while(|l| !l.starts_with("--------")).filter(|l| !l.starts_with("--------")).collect::<Vec<_>>().join("\n");
    Found {
        tab_index, tab: tab.to_string(),
        name: if name.is_empty() { type_line } else { format!("{name} {type_line}") },
        kind: kind.into(), stack: it["stackSize"].as_u64().unwrap_or(1).max(1) as u32,
        x: it["x"].as_u64().unwrap_or(0) as u32, y: it["y"].as_u64().unwrap_or(0) as u32,
        icon: it["icon"].as_str().unwrap_or("").to_string(), ilvl: it["ilvl"].as_u64().unwrap_or(0) as u32,
        mods, note: it["note"].as_str().unwrap_or("").to_string(), value: None,
    }
}

/// "Find in stash": items whose name, kind, tab or mods hold every word typed (any order, any case).
/// Name matches first, then the most valuable. Words starting with "-" must NOT be there ("ring -unique").
pub fn find<'a>(all: &'a [Found], query: &str) -> Vec<&'a Found> {
    let words: Vec<String> = query.to_lowercase().split_whitespace().map(String::from).collect();
    if words.is_empty() { return vec![]; }
    let mut hits: Vec<(bool, &Found)> = all.iter().filter_map(|f| {
        let name = f.name.to_lowercase();
        let hay = format!("{name}\n{}\n{}\n{}", f.kind.to_lowercase(), f.tab.to_lowercase(), f.mods.to_lowercase());
        let ok = words.iter().all(|w| match w.strip_prefix('-') { Some(n) if !n.is_empty() => !hay.contains(n), _ => hay.contains(w.as_str()) });
        ok.then(|| (words.iter().filter(|w| !w.starts_with('-')).all(|w| name.contains(w.as_str())), f))
    }).collect();
    hits.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.value.unwrap_or(0.0).total_cmp(&a.1.value.unwrap_or(0.0))));
    hits.into_iter().map(|h| h.1).collect()
}

/// One stash scan's total.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Snapshot {
    /// Unix seconds.
    pub time: u64,
    pub league: String,
    pub total: f64,
    /// Chaos per divine then.
    pub divine: Option<f64>,
    pub tabs: Vec<(String, f64)>,
    /// Which scan profile it was ("" = the whole stash).
    #[serde(default)]
    pub profile: String,
    /// "poe1" or "poe2" ("" = from before 7 Dec, PoE 1): both games have a "Standard" league, and their divines differ.
    #[serde(default)]
    pub game: String,
}

/// Is a scan or session of `game` ("poe1" / "poe2", "" for ones from before games were told apart: PoE 1's) from `want`?
pub fn of_game(game: &str, want: &str) -> bool { if game.is_empty() { want == "poe1" } else { game == want } }

pub fn snapshot(time: u64, league: &str, divine: Option<f64>, valued: &[Valued]) -> Snapshot {
    let mut tabs: Vec<(String, f64)> = Vec::new();
    for v in valued {
        match tabs.iter_mut().find(|t| t.0 == v.tab) { Some(t) => t.1 += v.value, None => tabs.push((v.tab.clone(), v.value)) }
    }
    tabs.sort_by(|a, b| b.1.total_cmp(&a.1));
    Snapshot { time, league: league.into(), total: valued.iter().map(|v| v.value).sum(), divine, tabs, profile: String::new(), game: String::new() }
}

/// What a divine was worth around then: the stash scan nearest in time, up to three days off.
pub fn divine_at(snapshots: &[Snapshot], time: i64) -> Option<f64> {
    snapshots.iter().filter_map(|s| Some(((s.time as i64 - time).abs(), s.divine.filter(|d| *d > 0.0)?)))
        .filter(|x| x.0 <= 3 * 86400).min_by_key(|x| x.0).map(|x| x.1)
}

/// Worth selling and not listed yet, most valuable first. The same item in several stacks or tabs is
/// added up first: ten Blight threads together can be worth listing when three alone aren't.
pub fn missed(valued: &[Valued], at_least: f64) -> Vec<Valued> {
    let mut groups: Vec<Valued> = Vec::new();
    for it in valued.iter().filter(|v| !v.listed && v.name != "Chaos Orb") {
        match groups.iter_mut().find(|g| g.name == it.name) {
            Some(g) => {
                g.stack += it.stack;
                g.value += it.value;
                g.places += 1;
                if !g.tab.split(", ").any(|t| t == it.tab) { g.tab = format!("{}, {}", g.tab, it.tab); }
            }
            None => groups.push(Valued { places: 1, ..it.clone() }),
        }
    }
    let mut v: Vec<Valued> = groups.into_iter().filter(|g| g.value >= at_least).collect();
    v.sort_by(|a, b| b.value.total_cmp(&a.value));
    v.truncate(150);
    v
}

/// A named farming run: what the tracked tabs were worth at the start and now.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Session {
    pub name: String,
    pub league: String,
    pub tabs: Vec<usize>,
    pub start: u64,
    pub end: Option<u64>,
    pub start_value: f64,
    pub last_value: f64,
    /// Seconds spent paused (excluded from the hourly rate).
    #[serde(default)]
    pub paused: u64,
    #[serde(default)]
    pub paused_at: Option<u64>,
    /// The atlas tree in use when it started (Atlas page id), so earnings can be compared per tree.
    #[serde(default)]
    pub atlas: Option<u64>,
    /// "poe1" or "poe2" ("" = PoE 1, from before 7 Dec).
    #[serde(default)]
    pub game: String,
}

impl Session {
    pub fn profit(&self) -> f64 { self.last_value - self.start_value }
    pub fn seconds(&self, now: u64) -> u64 {
        let end = self.paused_at.or(self.end).unwrap_or(now);
        end.saturating_sub(self.start).saturating_sub(self.paused)
    }
    /// Chaos per hour (0 for the first minute, it means nothing yet).
    pub fn per_hour(&self, now: u64) -> f64 {
        let s = self.seconds(now);
        if s < 60 { 0.0 } else { self.profit() * 3600.0 / s as f64 }
    }
}

/// Each strategy's average over its finished sessions: (name, sessions, hours, chaos per hour).
pub fn by_strategy(sessions: &[Session]) -> Vec<(String, usize, f64, f64)> {
    let mut out: Vec<(String, usize, f64, f64)> = Vec::new();
    for s in sessions.iter().filter(|s| s.end.is_some()) {
        let hours = s.seconds(0) as f64 / 3600.0;
        match out.iter_mut().find(|o| o.0.eq_ignore_ascii_case(&s.name)) {
            Some(o) => { o.1 += 1; o.2 += hours; o.3 += s.profit(); }
            None => out.push((s.name.clone(), 1, hours, s.profit())),
        }
    }
    for o in &mut out { o.3 = if o.2 > 0.0 { o.3 / o.2 } else { 0.0 }; }
    out.sort_by(|a, b| b.3.total_cmp(&a.3));
    out
}

/// Everything the wealth tracker keeps (wealth.json in the app's data folder).
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct WealthStore {
    pub tabs: Vec<Tab>,
    pub snapshots: Vec<Snapshot>,
    pub sessions: Vec<Session>,
    pub current: Option<Session>,
    pub missed: Vec<Valued>,
    /// Every priced item from the last scan (most valuable first, at most 3000), for the "By tab" breakdown.
    pub last_items: Vec<Valued>,
    /// Named sets of tabs to scan (like WealthyExile's profiles), and the one in use (None = whole stash).
    pub profiles: Vec<ScanProfile>,
    pub active: Option<String>,
    /// Rares from the last scan, and what the trade site said they're worth (by item id).
    pub rares: Vec<Rare>,
    pub rare_prices: std::collections::BTreeMap<String, RarePrice>,
    /// "Count rares in my worth" unticked (rares stay in "Worth selling" and "Find in stash").
    pub skip_rares: bool,
    /// "Include my guild stash": its tabs join the tab list (off by default: guild items aren't always yours).
    pub guild: bool,
    /// The league all of the above is about ("poe1|Covens"), and the same for leagues you've been in before.
    pub league: String,
    pub parked: std::collections::BTreeMap<String, Parked>,
}

/// What belongs to one league's stash (tab numbers mean nothing in another league).
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Parked {
    pub tabs: Vec<Tab>,
    pub current: Option<Session>,
    pub missed: Vec<Valued>,
    pub last_items: Vec<Valued>,
    pub profiles: Vec<ScanProfile>,
    pub active: Option<String>,
    pub rares: Vec<Rare>,
    /// The earnings tabs (kept in the settings).
    pub tracked: Vec<usize>,
}

/// You're in another league now: this one's tabs, scan, profiles and running session (paused) are put by, and the other
/// league's come back as you left them. Returns that league's earnings tabs; None when it's the same league.
pub fn switch_league(s: &mut WealthStore, league: &str, tracked: &[usize], now: u64) -> Option<Vec<usize>> {
    if s.league == league { return None; }
    // From before leagues were kept apart: what's here is taken to be this league's.
    if s.league.is_empty() { s.league = league.into(); return None; }
    if let Some(c) = s.current.as_mut() { c.paused_at.get_or_insert(now); }
    let old = std::mem::replace(&mut s.league, league.into());
    let p = s.parked.remove(league).unwrap_or_default();
    let put = Parked {
        tabs: std::mem::replace(&mut s.tabs, p.tabs), current: std::mem::replace(&mut s.current, p.current),
        missed: std::mem::replace(&mut s.missed, p.missed), last_items: std::mem::replace(&mut s.last_items, p.last_items),
        profiles: std::mem::replace(&mut s.profiles, p.profiles), active: std::mem::replace(&mut s.active, p.active),
        rares: std::mem::replace(&mut s.rares, p.rares), tracked: tracked.to_vec(),
    };
    s.parked.insert(old, put);
    Some(p.tracked)
}

#[derive(Debug, Default, Clone, Serialize, Deserialize, PartialEq)]
pub struct ScanProfile {
    pub name: String,
    pub tabs: Vec<usize>,
}

/// Saves a scan profile. `old` = the one being edited, kept in its place (its history follows a rename); none = a new
/// one, which becomes the one in use. Errs when another profile has that name.
pub fn save_profile(s: &mut WealthStore, name: &str, tabs: Vec<usize>, old: Option<&str>) -> Result<(), ()> {
    if s.profiles.iter().any(|p| p.name == name && Some(name) != old) { return Err(()); }
    let new = ScanProfile { name: name.into(), tabs };
    match old.and_then(|o| s.profiles.iter().position(|p| p.name == o)) {
        Some(i) => {
            let from = std::mem::replace(&mut s.profiles[i], new).name;
            for snap in s.snapshots.iter_mut().filter(|x| x.profile == from) { snap.profile = name.into(); }
            if s.active.as_deref() == Some(&from) { s.active = Some(name.into()); }
        }
        None => { s.profiles.push(new); s.active = Some(name.into()); }
    }
    Ok(())
}

impl WealthStore {
    pub fn load(path: &std::path::Path) -> WealthStore {
        crate::keep::load(path).unwrap_or_default()
    }
    pub fn save(&self, path: &std::path::Path) -> Result<(), String> {
        crate::keep::save(path, self, false).map_err(|e| e.to_string())
    }
    /// Keeps the history from growing forever (newest 400 scans).
    pub fn add_snapshot(&mut self, s: Snapshot) {
        self.snapshots.push(s);
        let n = self.snapshots.len();
        if n > 400 { self.snapshots.drain(..n - 400); }
    }
}

#[cfg(test)]
mod guild_tests {
    use super::*;

    #[test]
    fn guild_tabs_move_up_and_say_guild() {
        // His guild stash (21 Nov): three tabs, normal, currency and quad.
        let v = serde_json::json!({ "numTabs": 3, "tabs": [
            { "n": "1", "i": 0, "type": "PremiumStash", "colour": { "r": 124, "g": 84, "b": 54 } },
            { "n": "Currency", "i": 1, "type": "CurrencyStash", "colour": { "r": 200, "g": 200, "b": 200 } },
            { "n": "Dump", "i": 2, "type": "QuadStash", "hidden": false, "colour": { "r": 0, "g": 0, "b": 0 } } ] });
        let t = guild_tabs_from_json(&v);
        assert_eq!(t.iter().map(|t| (t.index, t.name.as_str())).collect::<Vec<_>>(),
            [(1000, "Guild · 1"), (1001, "Guild · Currency"), (1002, "Guild · Dump")]);
        assert!(is_guild(t[0].index) && !is_guild(28));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The league picker (26 Nov): another league's stash has other tabs, and coming back finds yours as they were.
    #[test]
    fn each_league_keeps_its_own_stash() {
        let tab = |i, n: &str| Tab { index: i, name: n.into(), kind: String::new(), colour: String::new(), id: n.into() };
        let mut s = WealthStore { tabs: vec![tab(4, "Dump")], ..Default::default() };
        save_profile(&mut s, "Dump", vec![4], None).unwrap();
        s.current = Some(Session { name: "Strand".into(), league: "Covens".into(), tabs: vec![4], start: 100, end: None, start_value: 1.0, last_value: 5.0, game: String::new(),
            paused: 0, paused_at: None, atlas: None });
        assert_eq!(switch_league(&mut s, "poe1|Covens", &[4], 100), None); // saved before leagues were kept apart
        assert_eq!(switch_league(&mut s, "poe1|Covens", &[4], 150), None);
        assert_eq!(switch_league(&mut s, "poe1|Standard", &[4], 200), Some(vec![]));
        assert!(s.tabs.is_empty() && s.profiles.is_empty() && s.active.is_none() && s.current.is_none());
        s.tabs = vec![tab(0, "Old stuff")];
        assert_eq!(switch_league(&mut s, "poe1|Covens", &[0], 900), Some(vec![4]));
        assert_eq!((s.tabs[0].name.as_str(), s.active.as_deref()), ("Dump", Some("Dump")));
        // Its session waited, paused.
        assert_eq!(s.current.as_ref().unwrap().seconds(2000), 100);
        assert_eq!(switch_league(&mut s, "poe1|Standard", &[4], 950), Some(vec![0]));
        assert_eq!(s.tabs[0].name, "Old stuff");
    }

    #[test]
    fn editing_a_profile() {
        let mut s = WealthStore::default();
        save_profile(&mut s, "Dump", vec![1], None).unwrap();
        save_profile(&mut s, "Currency", vec![2], None).unwrap();
        assert_eq!(s.active.as_deref(), Some("Currency"));
        s.snapshots.push(Snapshot { profile: "Dump".into(), ..snapshot(0, "L", None, &[]) });
        // Other tabs and a new name: same place, its history comes along, the one in use stays.
        save_profile(&mut s, "Dumps", vec![1, 5], Some("Dump")).unwrap();
        assert_eq!(s.profiles[0], ScanProfile { name: "Dumps".into(), tabs: vec![1, 5] });
        assert_eq!((s.snapshots[0].profile.as_str(), s.active.as_deref()), ("Dumps", Some("Currency")));
        save_profile(&mut s, "Money", vec![2], Some("Currency")).unwrap();
        assert_eq!(s.active.as_deref(), Some("Money"));
        assert!(save_profile(&mut s, "Money", vec![], Some("Dumps")).is_err() && save_profile(&mut s, "Dumps", vec![], None).is_err());
        assert_eq!(s.profiles.len(), 2);
    }

    #[test]
    fn tabs_that_moved() {
        // His lists (24 Nov): the saved one without ids, and the site's now: one tab more before $$$, Blight and Fossil swapped.
        let t = |index: usize, name: &str, kind: &str, id: &str| Tab { index, name: name.into(), kind: kind.into(), colour: String::new(), id: id.into() };
        let old = [t(1, "~price 5 chaos", "QuadStash", ""), t(5, "$$$", "CurrencyStash", ""), t(7, "Frags", "FragmentStash", ""), t(8, "BREACH", "BreachStash", ""),
            t(11, "Div", "DivinationCardStash", ""), t(12, "Fossil", "DelveStash", ""), t(13, "Blight", "BlightStash", ""), t(26, "~price 5 chaos", "UniqueStash", ""), t(28, "TENDY", "PremiumStash", "")];
        let new = [t(0, "~price 55 chaos", "QuadStash", "a"), t(1, "~price 55 chaos", "QuadStash", "b"), t(3, "$$$", "CurrencyStash", "c"), t(8, "Frags", "FragmentStash", "d"),
            t(9, "BREACH", "BreachStash", "e"), t(12, "Div", "DivinationCardStash", "f"), t(13, "Blight", "BlightStash", "g"), t(14, "Fossil", "DelveStash", "h"),
            t(26, "~price 55 chaos", "UniqueStash", "i"), t(28, "TENDY", "PremiumStash", "j")];
        let m = moved_tabs(&old, &new);
        assert_eq!((m[&5], m[&7], m[&8], m[&11], m[&12], m[&13], m[&26], m[&28]), (3, 8, 9, 12, 14, 13, 26, 28));
        assert!(!m.contains_key(&1), "renamed, and there are two of that kind now: not guessed");
        assert_eq!(move_picked(&[1, 7, 11, 12], &m), [8, 12, 14]);
        // With ids: moved and renamed is the same tab, a removed one is gone.
        let mut later = new.to_vec();
        later.remove(0);
        for t in &mut later { t.index += 4; }
        later[4].name = "Cards".into();
        let m = moved_tabs(&new, &later);
        assert_eq!((m.get(&0), m[&12], m[&3]), (None, 16, 7));
        assert_eq!(m.len(), later.len());
    }
    use serde_json::json;

    fn lookup(name: Option<&str>, base: &str, kind: &str) -> Option<f64> {
        match (name, base, kind) {
            (Some("Headhunter"), _, "unique") => Some(30000.0),
            (_, "Divine Orb", "") => Some(210.0),
            (_, "Orb of Alchemy", "") => Some(0.3),
            (_, "Vaal Grace", "gem") => Some(5.0),
            (_, "Strand Map", "") => Some(2.0),
            _ => None,
        }
    }

    #[test]
    fn values_a_tab() {
        let items = json!([
            { "frameType": 5, "typeLine": "Divine Orb", "baseType": "Divine Orb", "stackSize": 3, "x": 0, "y": 0 },
            { "frameType": 5, "typeLine": "Chaos Orb", "baseType": "Chaos Orb", "stackSize": 40, "x": 1, "y": 0 },
            { "frameType": 5, "typeLine": "Orb of Alchemy", "baseType": "Orb of Alchemy", "stackSize": 10, "x": 2, "y": 0 },
            { "frameType": 3, "name": "<<set:MS>><<set:M>><<set:S>>Headhunter", "typeLine": "Leather Belt", "baseType": "Leather Belt", "ilvl": 80, "x": 3, "y": 0, "note": "~price 150 divine" },
            { "frameType": 2, "name": "Doom Loop", "typeLine": "Ruby Ring", "baseType": "Ruby Ring", "ilvl": 84, "x": 4, "y": 0 },
            { "frameType": 0, "typeLine": "Strand Map", "baseType": "Strand Map", "ilvl": 83, "x": 6, "y": 0, "properties": [ { "name": "Map Tier" } ] },
            { "frameType": 4, "typeLine": "Vaal Grace", "baseType": "Vaal Grace", "ilvl": 0, "x": 5, "y": 0, "properties": [ { "name": "Level" } ] },
        ]);
        let f = |n: Option<&str>, b: &str, k: &str| lookup(n, b, k);
        let v = value_tab(&items, "Dump", &f);
        assert_eq!(v.len(), 6, "rare ring not priced, the map is");
        assert_eq!(v[0].value, 630.0);
        assert_eq!(v[1].value, 40.0);
        assert!((v[2].value - 3.0).abs() < 1e-9);
        assert_eq!((v[3].name.as_str(), v[3].listed), ("Headhunter Leather Belt", true));
        // Everything in a tab named "~price 5 chaos" is up for sale.
        let priced_tab = value_tab(&json!([{ "frameType": 5, "typeLine": "Divine Orb", "baseType": "Divine Orb", "stackSize": 1, "x": 0, "y": 0 }]), "~price 5 chaos", &f);
        assert!(priced_tab[0].listed);
        let snap = snapshot(100, "Covens", Some(210.0), &v);
        assert!((snap.total - 30680.0).abs() < 1e-6);
        assert_eq!(snap.tabs, vec![("Dump".to_string(), snap.total)]);
        assert_eq!(divine_at(&[snap.clone(), Snapshot { time: 90_000, divine: Some(150.0), ..snap.clone() }], 80_000), Some(150.0));
        assert_eq!(divine_at(&[snap.clone()], 9_000_000), None, "too long ago to go by");
        // Scans from before games were told apart are PoE 1's (7 Dec).
        assert!(of_game(&snap.game, "poe1") && !of_game(&snap.game, "poe2"));
        assert!(of_game("poe2", "poe2") && !of_game("poe2", "poe1"));
        let m = missed(&v, 10.0);
        assert_eq!(m.iter().map(|x| x.name.as_str()).collect::<Vec<_>>(), ["Divine Orb"], "chaos and listed items aren't 'missed'");
        let tabs = tabs_from_json(&json!({ "tabs": [ { "n": "Dump", "i": 0, "type": "PremiumStash", "colour": { "r": 255, "g": 0, "b": 16 } },
            { "n": "Hidden", "i": 1, "type": "MapStash", "hidden": true, "colour": {} } ] }));
        assert_eq!(tabs, vec![Tab { index: 0, name: "Dump".into(), kind: "PremiumStash".into(), colour: "#ff0010".into(), id: String::new() }]);
    }


    #[test]
    fn elder_and_conqueror_maps_priced_apart() {
        let f = |_: Option<&str>, b: &str, _: &str| match b { "The Eradicator Map (Tier 16)" => Some(5.0), "Drox Map (Tier 16)" => Some(32.0), "Map (Tier 16)" => Some(2.0), _ => None };
        let map = |imp: Value| json!({ "frameType": 2, "identified": false, "typeLine": "Map (Tier 16)", "baseType": "Map (Tier 16)", "implicitMods": imp });
        let elder = value_item(&map(json!(["Area is influenced by The Elder", "Map is occupied by The Eradicator"])), "", &f).unwrap();
        assert_eq!((elder.name.as_str(), elder.value), ("The Eradicator Map (Tier 16)", 5.0));
        let drox = value_item(&map(json!(["Map contains Drox's Citadel"])), "", &f).unwrap();
        assert_eq!((drox.name.as_str(), drox.value), ("Drox Map (Tier 16)", 32.0));
        let orig = value_item(&map(json!(["Area is Influenced by the Originator's Memories"])), "", &f).unwrap();
        assert_eq!((orig.name.as_str(), orig.value), ("Originator Map (Tier 16)", 2.0));
        let plain = value_item(&map(json!([])), "", &f).unwrap();
        assert_eq!(plain.value, 2.0);
    }

    #[test]
    fn rares_become_item_text() {
        // Shape from his real stash (21 Nov): mods as { description, flags }.
        let items = json!([{ "id": "abc", "frameType": 2, "identified": true, "name": "Cataclysm Trail", "typeLine": "Paladin Boots",
            "baseType": "Paladin Boots", "ilvl": 86, "x": 2, "y": 3, "searing": true, "tangled": true,
            "properties": [ { "name": "Quality", "values": [["+20%", 1]] }, { "name": "Armour", "values": [["298", 1]] } ],
            "requirements": [ { "name": "Level", "values": [["84", 0]] } ],
            "sockets": [ { "group": 0, "sColour": "W" }, { "group": 0, "sColour": "G" }, { "group": 1, "sColour": "W" } ],
            "implicitMods": [ { "description": "5% increased Movement Speed" } ],
            "explicitMods": [ { "description": "+35% to Chaos Resistance" }, "15% increased Movement Speed",
                { "description": "60% chance to Avoid Bleeding", "flags": { "crafted": true } } ] },
            { "id": "u", "frameType": 2, "identified": false, "typeLine": "Paladin Boots", "baseType": "Paladin Boots", "ilvl": 86 },
            { "id": "m", "frameType": 2, "identified": true, "name": "Grim Path", "typeLine": "Strand Map", "baseType": "Strand Map", "ilvl": 83,
              "properties": [ { "name": "Map Tier", "values": [["16", 0]] } ] },
            // 3.30's rare blighted maps (his Fossil tab, 21 Nov): no "Map Tier" line.
            { "id": "b", "frameType": 2, "identified": true, "name": "Void Trail", "typeLine": "Blighted Map (Tier 2)",
              "baseType": "Blighted Map (Tier 2)", "ilvl": 70, "properties": [ { "name": "Map Area", "values": [["Armoury", 0]] } ] }]);
        let r = rares_in_tab(&items, "TENDY");
        assert_eq!(r.len(), 1, "unidentified rares and rare maps aren't searched this way");
        assert_eq!((r[0].id.as_str(), r[0].name.as_str()), ("abc", "Cataclysm Trail Paladin Boots"));
        let t = &r[0].text;
        assert!(t.starts_with("Item Class: Boots
Rarity: Rare
Cataclysm Trail
Paladin Boots
--------
Quality: +20%
Armour: 298"), "{t}");
        assert!(t.contains("Sockets: W-G W") && t.contains("Item Level: 86") && t.contains("5% increased Movement Speed (implicit)"), "{t}");
        assert!(t.contains("60% chance to Avoid Bleeding (crafted)") && t.ends_with("Searing Exarch Item
Eater of Worlds Item"), "{t}");
        let s = crate::trade::setup(t, &Default::default()).expect("the price check reads it");
        assert_eq!((s.item.rarity.as_str(), s.item.base_type.as_str(), s.category.as_deref()), ("Rare", "Paladin Boots", Some("armour.boots")));
        let v = rare_valued(&r[0], 40.0);
        assert!(v.rare && !v.listed && v.value == 40.0);
    }

    #[test]
    fn finds_items_in_every_tab() {
        let items = json!([
            { "frameType": 2, "name": "Woe Buckle", "typeLine": "Stygian Vise", "baseType": "Stygian Vise", "ilvl": 84, "x": 1, "y": 2,
              "explicitMods": [ { "description": "+80 to maximum Life" } ], "socketedItems": [] },
            { "frameType": 3, "name": "Headhunter", "typeLine": "Leather Belt", "baseType": "Leather Belt", "ilvl": 80, "x": 3, "y": 0,
              "explicitMods": [ "+55 to maximum Life" ] },
            { "frameType": 2, "name": "Rage Touch", "typeLine": "Paladin Gloves", "baseType": "Paladin Gloves", "ilvl": 85, "x": 5, "y": 0,
              "socketedItems": [ { "frameType": 4, "typeLine": "Vaal Grace", "baseType": "Vaal Grace", "properties": [ { "name": "Level", "values": [["20", 0]] } ] } ] },
            { "frameType": 5, "typeLine": "Divine Orb", "baseType": "Divine Orb", "stackSize": 3, "x": 0, "y": 0, "note": "~price 1 divine" },
        ]);
        let mut all = found_in_tab(&items, 4, "Dump");
        assert_eq!(all.len(), 5, "the socketed gem counts too");
        all[1].value = Some(30000.0);
        let names = |q: &str| find(&all, q).iter().map(|f| f.name.clone()).collect::<Vec<_>>();
        // Name first, then by worth.
        assert_eq!(names("maximum life"), ["Headhunter Leather Belt", "Woe Buckle Stygian Vise"]);
        assert_eq!(names("belt"), ["Headhunter Leather Belt"], "Stygian Vise's 'belt' is only its class, not in the text");
        assert_eq!(names("LIFE -unique"), ["Woe Buckle Stygian Vise"]);
        assert_eq!(names("divine"), ["Divine Orb"]);
        assert_eq!(find(&all, "divine")[0].stack, 3);
        let gem = find(&all, "vaal grace")[0];
        assert_eq!((gem.x, gem.note.as_str(), gem.tab_index), (5, "in Rage Touch", 4));
        assert!(names("  ").is_empty());
    }

    #[test]
    fn worth_selling_adds_up_stacks() {
        let it = |tab: &str, stack: u32, value: f64| Valued { tab: tab.into(), name: "Blighted Thread".into(), stack, value, x: 0, y: 0,
            listed: false, icon: String::new(), places: 1, rare: false, max_stack: None, note: String::new() };
        // 3 + 7 threads at 1.2c each: neither stack reaches 10c, together they do.
        let v = vec![it("Dump 1", 3, 3.6), it("Dump 2", 7, 8.4), it("Dump 2", 0, 0.0)];
        let m = missed(&v, 10.0);
        assert_eq!(m.len(), 1);
        assert_eq!((m[0].stack, m[0].places, m[0].tab.as_str()), (10, 3, "Dump 1, Dump 2"));
        assert!((m[0].value - 12.0).abs() < 1e-9);
        assert!(missed(&v[..1], 10.0).is_empty());
    }
    #[test]
    fn sessions_per_hour() {
        let mut s = Session { atlas: None, game: String::new(), name: "Strand alch & go".into(), league: "Covens".into(), tabs: vec![0], start: 1000, end: None,
            start_value: 500.0, last_value: 500.0, paused: 0, paused_at: None };
        assert_eq!(s.per_hour(1030), 0.0);
        s.last_value = 800.0; // +300 in 30 minutes
        assert_eq!(s.per_hour(1000 + 1800), 600.0);
        s.paused = 600; // 10 of those minutes paused
        assert_eq!(s.per_hour(1000 + 1800), 900.0);
        s.end = Some(1000 + 1800);
        let other = Session { name: "strand ALCH & go".into(), end: Some(1000 + 3600), last_value: 1400.0, paused: 0, ..s.clone() };
        let b = by_strategy(&[s, other]);
        assert_eq!(b.len(), 1);
        assert_eq!(b[0].1, 2);
        // 300 + 900 chaos over 20 min + 60 min.
        assert!((b[0].3 - 900.0).abs() < 1e-6);
    }
}

// ---------- divination card sets and repricing (22 Nov) ----------

/// A divination card you're collecting: how many you have (over every tab) of a full set.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CardSet { pub name: String, pub have: u32, pub set: u32, pub each: f64, pub icon: String }

/// Your divination cards from the last scan, nearest to a full set first (full sets first of all).
pub fn card_sets(items: &[Valued]) -> Vec<CardSet> {
    let mut by: Vec<CardSet> = vec![];
    for v in items.iter().filter(|v| v.max_stack.is_some()) {
        match by.iter_mut().find(|c| c.name == v.name) {
            Some(c) => c.have += v.stack,
            None => by.push(CardSet { name: v.name.clone(), have: v.stack, set: v.max_stack.unwrap_or(1).max(1), each: v.value / v.stack.max(1) as f64, icon: v.icon.clone() }),
        }
    }
    by.sort_by(|a, b| {
        let fa = a.have as f64 / a.set as f64;
        let fb = b.have as f64 / b.set as f64;
        fb.total_cmp(&fa).then(b.each.total_cmp(&a.each))
    });
    by
}

/// A listed item whose price note is well off poe.ninja's value.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Reprice { pub name: String, pub tab: String, pub note: String, pub asking: f64, pub worth: f64, pub high: bool, pub x: u32, pub y: u32 }

/// Listed items priced under 70% or over 150% of poe.ninja (each, in chaos). `rates`: chaos per currency id.
pub fn reprice(items: &[Valued], rates: &std::collections::HashMap<String, f64>) -> Vec<Reprice> {
    let mut out: Vec<Reprice> = items.iter().filter(|v| !v.note.is_empty() && !v.rare).filter_map(|v| {
        let price = v.note.trim_start_matches("~price").trim_start_matches("~b/o").trim();
        let (amount, cur) = crate::whispers::read_price(price)?;
        // "~price 10/20 chaos" style (a price for a part of a stack) isn't read.
        let asking = amount * rates.get(&cur)?;
        let worth = v.value / v.stack.max(1) as f64;
        if worth < 1.0 { return None; }
        let r = asking / worth;
        (r < 0.7 || r > 1.5).then(|| Reprice { name: v.name.clone(), tab: v.tab.clone(), note: v.note.clone(), asking, worth, high: r > 1.5, x: v.x, y: v.y })
    }).collect();
    // Underpriced first (that's money lost), the biggest gap first.
    out.sort_by(|a, b| a.high.cmp(&b.high).then((b.worth - b.asking).abs().total_cmp(&(a.worth - a.asking).abs())));
    out
}

#[cfg(test)]
mod card_tests {
    use super::*;
    fn v(name: &str, stack: u32, value: f64, max: Option<u32>, note: &str) -> Valued {
        Valued { tab: "t".into(), name: name.into(), stack, value, x: 0, y: 0, listed: !note.is_empty(), icon: String::new(), places: 1, rare: false, max_stack: max, note: note.into() }
    }
    #[test]
    fn sets_and_reprices() {
        let items = vec![v("The Apothecary", 3, 3000.0, Some(5), ""), v("The Apothecary", 1, 1000.0, Some(5), ""), v("Rain of Chaos", 2, 2.0, Some(8), ""),
            v("Divine Orb", 2, 360.0, None, "~price 1 chaos"), v("Exalted Orb", 1, 15.0, None, "~price 15 chaos")];
        let c = card_sets(&items);
        assert_eq!((c[0].name.as_str(), c[0].have, c[0].set), ("The Apothecary", 4, 5));
        let rates: std::collections::HashMap<String, f64> = [("chaos".to_string(), 1.0)].into_iter().collect();
        let r = reprice(&items, &rates);
        assert_eq!(r.len(), 1);
        assert!(r[0].name == "Divine Orb" && !r[0].high);
    }
}
