//! Lodestone's trade helper (19 Dec 2026, plan in TRADE_HELPER_PLAN.md): the script put into every trade-site window
//! (`trade_helper.js`, before the page's own script) and the data Lodestone pushes into it after each page load. The
//! script only reads what the page itself fetched, so it never asks GGG for anything; the data is local (the hourly
//! poe.ninja file and the trade site's currency list, kept on disk).

use super::*;
use filter_core::compare::{self, Comparison};
use filter_core::pob::Gear;
use filter_core::prices::{price_of, unique_price, unit_item, PriceFile};
use filter_core::worn::Worn;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::sync::Arc;

pub const SCRIPT: &str = include_str!("trade_helper.js");

fn round(v: f64) -> f64 { if v >= 100.0 { v.round() } else { (v * 100.0).round() / 100.0 } }

/// What the page's script needs for one game: each currency's worth in the price file's unit (by the trade site's
/// own currency id, "divine", "greater-exalted-orb"...), a Divine Orb's worth, the two orb pictures, and the uniques
/// poe.ninja prices ("name|base" and "name|" -> [cheapest version, dearest version if they differ]).
pub fn data(file: &PriceFile, statics: &Value, icons: &HashMap<String, String>) -> Value {
    let mut rates = Map::new();
    for group in statics["result"].as_array().into_iter().flatten() {
        for e in group["entries"].as_array().into_iter().flatten() {
            let (Some(id), Some(text)) = (e["id"].as_str(), e["text"].as_str()) else { continue };
            if rates.contains_key(id) { continue; }
            if let Some(v) = price_of(file, None, text, "Currency").filter(|v| *v > 0.0) { rates.insert(id.into(), json!(v)); }
        }
    }
    let unit_id = if file.unit == "chaos" { "chaos" } else { "exalted" };
    rates.insert(unit_id.into(), json!(1.0));
    let mut uniques = Map::new();
    for i in file.items.iter().filter(|i| i.cat.starts_with("Unique")) {
        for (key, base) in [(format!("{}|{}", i.name, i.base), i.base.as_str()), (format!("{}|", i.name), "")] {
            if uniques.contains_key(&key) { continue; }
            if let Some(u) = unique_price(file, &i.name, base, None) {
                uniques.insert(key, json!([round(u.value), u.high.map(round)]));
            }
        }
    }
    json!({
        "unit": unit_id,
        "unitShort": if unit_id == "chaos" { "c" } else { "ex" },
        "divine": price_of(file, None, "Divine Orb", "Currency").unwrap_or(0.0),
        "rates": rates,
        "icons": { "unit": icons.get(unit_item(&file.unit)), "divine": icons.get("Divine Orb") },
        "orbs": { "chaos": icons.get("Chaos Orb"), "exalted": icons.get("Exalted Orb"), "divine": icons.get("Divine Orb") },
        "uniques": uniques,
    })
}

/// After a trade page loads: hands the script this game's data (in the background: the currency list may need
/// fetching once a day). PoE 2 is pathofexile2.com or pathofexile.com/trade2.
pub fn push(app: &AppHandle, w: &tauri::WebviewWindow, url: &tauri::Url) {
    let poe2 = url.host_str().is_some_and(|h| h.ends_with("pathofexile2.com")) || url.path().starts_with("/trade2");
    watch(app, w.label().to_string());
    let (app, w) = (app.clone(), w.clone());
    std::thread::spawn(move || {
        let game = if poe2 { Game::Poe2 } else { Game::Poe1 };
        let state = app.state::<AppState>();
        let Ok(statics) = crate::trade_api::static_data(&state.data_dir, poe2) else { return };
        let icons = state.icons.lock().unwrap().get(&game).cloned().unwrap_or_default();
        let mut d = { let prices = state.prices.lock().unwrap(); let Some(file) = prices.get(&game) else { return }; data(file, &statics, &icons) };
        d["marks"] = page_marks(&marks_for(&state, poe2), poe2);
        let _ = w.eval(&format!("window.__lodestone && window.__lodestone.set({d})"));
    });
}

// ---- Step 2: each listing against your gear, and your wishlist (19 Dec 2026). The page hands over the listings it
// fetched (`drain`), Lodestone answers with what to draw (`answer`). Polled about once a second, only while the
// trade tab is on screen.

/// The trade site's gear kinds: its category id, the word PoE 2 puts first on the item ("Boots"), the item class.
/// (Categories as the PoE 2 site's own filter list names them, checked 19 Dec.)
pub(crate) const KINDS: &[(&str, &str, &str)] = &[
    ("armour.helmet", "Helmet", "Helmets"), ("armour.chest", "Body Armour", "Body Armours"), ("armour.gloves", "Gloves", "Gloves"),
    ("armour.boots", "Boots", "Boots"), ("armour.quiver", "Quiver", "Quivers"), ("armour.focus", "Focus", "Foci"),
    ("armour.buckler", "Buckler", "Bucklers"), ("armour.towershield", "Tower Shield", "Tower Shields"), ("armour.targe", "Targe", "Targes"),
    ("armour.crestshield", "Crest Shield", "Crest Shields"), ("armour.shield", "Shield", "Shields"),
    ("accessory.amulet", "Amulet", "Amulets"), ("accessory.belt", "Belt", "Belts"), ("accessory.ring", "Ring", "Rings"),
    ("weapon.claw", "Claw", "Claws"), ("weapon.dagger", "Dagger", "Daggers"), ("weapon.onesword", "One Hand Sword", "One Hand Swords"),
    ("weapon.oneaxe", "One Hand Axe", "One Hand Axes"), ("weapon.onemace", "One Hand Mace", "One Hand Maces"), ("weapon.spear", "Spear", "Spears"),
    ("weapon.flail", "Flail", "Flails"), ("weapon.twosword", "Two Hand Sword", "Two Hand Swords"), ("weapon.twoaxe", "Two Hand Axe", "Two Hand Axes"),
    ("weapon.twomace", "Two Hand Mace", "Two Hand Maces"), ("weapon.warstaff", "Quarterstaff", "Quarterstaves"), ("weapon.talisman", "Talisman", "Talismans"),
    ("weapon.bow", "Bow", "Bows"), ("weapon.crossbow", "Crossbow", "Crossbows"), ("weapon.wand", "Wand", "Wands"),
    ("weapon.sceptre", "Sceptre", "Sceptres"), ("weapon.staff", "Staff", "Staves"),
];

/// "[Resistances|Fire Resistance]" -> "Fire Resistance".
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

/// A listing's item class ("Boots") and trade category ("armour.boots"), from its text (PoE 1 bases), the word PoE 2
/// puts first on it, PoE 2's base list, or the base's last word (rings, amulets, belts).
fn kind_of(item: &Value, text: &str) -> (String, Option<String>) {
    let mut class = text.lines().find_map(|l| l.trim().strip_prefix("Item Class: ")).map(|c| c.trim().to_string()).unwrap_or_default();
    let base = item["baseType"].as_str().or(item["typeLine"].as_str()).unwrap_or("");
    if class.is_empty() {
        let first = &item["properties"][0];
        if first["values"].as_array().map_or(true, |v| v.is_empty()) {
            let word = unlink(first["name"].as_str().unwrap_or(""));
            if let Some(k) = KINDS.iter().find(|k| k.1.eq_ignore_ascii_case(word.trim())) { class = k.2.into(); }
        }
    }
    if class.is_empty() {
        if let Some(b) = filter_core::base_picks::poe2_bases().iter().find(|b| b.n == base) { class = b.c.clone(); }
    }
    if class.is_empty() {
        for (end, c) in [(" Ring", "Rings"), (" Amulet", "Amulets"), (" Belt", "Belts"), (" Sash", "Belts"), (" Quiver", "Quivers")] {
            if base.ends_with(end) { class = c.into(); break; }
        }
    }
    let cat = filter_core::trade::category(&class).map(String::from).or_else(|| KINDS.iter().find(|k| k.2 == class).map(|k| k.0.to_string()));
    (class, cat)
}

/// Whether a listing of category `cat` is in the search's category `want` ("armour" holds "armour.boots"; "Any Shield"
/// holds tower shields, targes, crest shields and bucklers; "Any One-Handed Melee Weapon"...).
fn in_category(cat: &str, want: &str) -> bool {
    if cat == want || cat.starts_with(&format!("{want}.")) { return true; }
    let kind = cat.split('.').nth(1).unwrap_or("");
    match want {
        "armour.shield" => matches!(kind, "towershield" | "targe" | "crestshield" | "buckler" | "shield"),
        "weapon.onemelee" => matches!(kind, "claw" | "dagger" | "runedagger" | "onesword" | "oneaxe" | "onemace" | "spear" | "flail"),
        "weapon.twomelee" => matches!(kind, "twosword" | "twoaxe" | "twomace" | "warstaff" | "talisman" | "staff"),
        "weapon.ranged" => matches!(kind, "bow" | "crossbow"),
        "weapon.caster" => matches!(kind, "wand" | "sceptre" | "staff"),
        _ => false,
    }
}

/// One wishlist item with its trade searches (from the trade page's wishlist column, the active list's items still to get).
#[derive(Debug, Clone, serde::Deserialize, PartialEq)]
pub struct Wish {
    pub name: String,
    /// The wishlist item and its list (step 6: "Bought it?" ticks it).
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub list: String,
    #[serde(default)]
    pub art: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    /// Trade queries (the wishlist Buy buttons' `q`).
    #[serde(default)]
    pub q: Vec<Value>,
}

static WISHES: Mutex<(u64, Vec<(bool, Vec<Wish>)>)> = Mutex::new((0, Vec::new()));

/// Step 6: the wishlist item a whispered item is, by name ("Hypnotic Grinder, Omen Sceptre" is "Hypnotic Grinder"),
/// for a whisper only the game's log saw (no item data to check against the searches).
pub(crate) fn wish_named(poe2: bool, item: &str) -> Value {
    let item = item.to_lowercase();
    let w = WISHES.lock().unwrap();
    let Some((_, list)) = w.1.iter().find(|(g, _)| *g == poe2) else { return Value::Null };
    list.iter().filter(|x| x.name.len() >= 4 && item.starts_with(&x.name.to_lowercase())).max_by_key(|x| x.name.len())
        .map(|x| json!({ "name": x.name, "id": x.id, "list": x.list, "art": x.art })).unwrap_or(Value::Null)
}

/// The wishlist row a listing was bought for when it meets no row's search in full: the row whose Buy button opened the
/// tab, if it's the same sort of item (25 Dec 2026: his Emeralds, attack speed but no movement speed, bought in the
/// Tabula jewels' tab, weren't ticked and asked for a price). `tab` is the tab's title, the row's name.
pub(crate) fn wish_of_tab(poe2: bool, tab: &str, item: &Value) -> Value {
    let w = WISHES.lock().unwrap();
    let Some((_, list)) = w.1.iter().find(|(g, _)| *g == poe2) else { return Value::Null };
    for_tab(list, tab, item)
}

fn for_tab(list: &[Wish], tab: &str, item: &Value) -> Value {
    let (_, cat) = kind_of(item, &filter_core::wealth::item_text(item));
    let sort = |q: &Value| match same_sort(q, item, cat.as_deref()) {
        Some(named) => named || q["filters"]["type_filters"]["filters"]["category"]["option"].is_string(),
        None => false,
    };
    list.iter().find(|x| x.name == tab && x.q.iter().any(sort))
        .map(|x| json!({ "name": x.name, "id": x.id, "list": x.list, "art": x.art })).unwrap_or(Value::Null)
}

/// The trade page's wishlist column sends the items still to get, so listings that meet one get a gold edge.
#[tauri::command(async)]
pub fn trade_helper_wishes(poe2: bool, wishes: Vec<Wish>) {
    let mut w = WISHES.lock().unwrap();
    let wishes: Vec<Wish> = wishes.into_iter().filter(|x| !x.q.is_empty()).collect();
    if w.1.iter().any(|(g, l)| *g == poe2 && *l == wishes) { return; }
    w.1.retain(|(g, _)| *g != poe2);
    w.1.push((poe2, wishes));
    w.0 += 1;
}

/// A stat's value on a listing: its number, not there, or something we can't tell (a stat chosen from a list).
#[derive(Debug, PartialEq)]
enum Stat { Val(f64), Absent, Unknown }

/// The value the trade site would compare for one stat line: the number, or the middle of "Adds 10 to 20".
fn line_value(line: &str) -> f64 {
    let (t, v) = filter_core::trade::template(line);
    if t.contains("# to #") && v.len() >= 2 { (v[0] + v[1]) / 2.0 } else { v.first().copied().unwrap_or(1.0) }
}

/// The stat `id` ("explicit.stat_123", "pseudo.pseudo_total_life") on a listing. Totals come from Lodestone's own
/// adding up (the same as the upgrade finder's), mods from the listing: PoE 2 sends each mod with its stat id, PoE 1
/// a list of stat ids in the same order as the mod lines.
fn stat_on(it: &Value, id: &str, totals: &HashMap<&'static str, f64>) -> Stat {
    if let Some(p) = id.strip_prefix("pseudo.") {
        let g = |k: &str| totals.get(k).copied().unwrap_or(0.0);
        let v = match p {
            "pseudo_total_elemental_resistance" => g("Fire res") + g("Cold res") + g("Lightning res"),
            "pseudo_total_resistance" => g("Fire res") + g("Cold res") + g("Lightning res") + g("Chaos res"),
            _ => match totals.keys().find(|k| filter_core::upgrade::pseudo(k) == Some(id)) { Some(k) => g(k), None => return Stat::Unknown },
        };
        return if v > 0.0 { Stat::Val(v) } else { Stat::Absent };
    }
    let (kind, rest) = id.split_once('.').unwrap_or(("", id));
    // An explicit stat can also be on the item as a fractured or desecrated mod.
    let kinds: &[&str] = if kind == "explicit" { &["explicit", "fractured", "desecrated"] } else { std::slice::from_ref(&kind) };
    let line = |m: &Value| m.as_str().map(String::from).or_else(|| m["description"].as_str().map(String::from));
    let mut known = false;
    for k in kinds {
        let (want, mods) = (format!("{k}.{rest}"), it[format!("{k}Mods")].as_array());
        for m in mods.into_iter().flatten() {
            let Some(h) = m["hash"].as_str() else { continue };
            known = true;
            if h.strip_prefix("stat.") == Some(want.as_str()) { if let Some(l) = line(m) { return Stat::Val(line_value(&unlink(&l))); } }
        }
        if let (Some(mods), Some(hashes)) = (mods, it["extended"]["hashes"][*k].as_array()) {
            known = true;
            if let Some(i) = hashes.iter().position(|h| h[0].as_str() == Some(want.as_str())) {
                if let Some(l) = mods.get(i).and_then(line) { return Stat::Val(line_value(&unlink(&l))); }
            }
        }
    }
    if known { Stat::Absent } else { Stat::Unknown }
}

/// Whether a listing is the sort of item a search is for: the same name / base / category / rarity, whatever its mods.
/// None when it isn't; else whether the search named it (a name or a base, not only a category).
fn same_sort(q: &Value, it: &Value, cat: Option<&str>) -> Option<bool> {
    let eq = |a: &str, b: &str| a.trim().eq_ignore_ascii_case(b.trim());
    let name = unlink(it["name"].as_str().unwrap_or(""));
    let base = it["baseType"].as_str().or(it["typeLine"].as_str()).unwrap_or("").to_string();
    let type_line = it["typeLine"].as_str().unwrap_or("").to_string();
    let unique = it["frameType"].as_u64() == Some(3) || it["rarity"].as_str() == Some("Unique");
    let mut sure = false;
    if let Some(n) = q["name"].as_str() { if !eq(n, &name) { return None; } sure = true; }
    if let Some(t) = q["type"].as_str() { if !eq(t, &base) && !eq(t, &type_line) { return None; } sure = true; }
    if let Some(t) = q["term"].as_str() { if !eq(t, &name) && !eq(t, &base) && !eq(t, &type_line) { return None; } sure = true; }
    let tf = &q["filters"]["type_filters"]["filters"];
    if let Some(o) = tf["category"]["option"].as_str() { if !cat.is_some_and(|c| in_category(c, o)) { return None; } }
    match tf["rarity"]["option"].as_str() {
        Some("nonunique") if unique => return None,
        Some("unique") if !unique => return None,
        Some(r @ ("rare" | "magic" | "normal")) if !eq(r, it["rarity"].as_str().unwrap_or("")) => return None,
        _ => {}
    }
    Some(sure)
}

/// Whether a listing meets one wishlist search: the same sort of item, and every stat it asks for at its minimum (or
/// one of a "count" group's). Searches we can't check (weights, stats picked from a list) never match.
fn meets(q: &Value, it: &Value, cat: Option<&str>, totals: &HashMap<&'static str, f64>) -> bool {
    let Some(mut sure) = same_sort(q, it, cat) else { return false };
    for k in ["ar", "ev", "es"] {
        let Some(min) = q["filters"]["armour_filters"]["filters"][k]["min"].as_f64() else { continue };
        match it["extended"][k].as_f64() { Some(v) if v >= min => {}, _ => return false }
    }
    let ok = |f: &Value| -> Option<bool> {
        let id = f["id"].as_str()?;
        let v = &f["value"];
        if !v["option"].is_null() { return None; }
        match stat_on(it, id, totals) {
            Stat::Unknown => None,
            Stat::Absent => Some(false),
            Stat::Val(x) => Some(v["min"].as_f64().map_or(true, |m| x >= m) && v["max"].as_f64().map_or(true, |m| x <= m)),
        }
    };
    for g in q["stats"].as_array().into_iter().flatten() {
        if g["disabled"].as_bool() == Some(true) { continue; }
        let fs: Vec<&Value> = g["filters"].as_array().into_iter().flatten().filter(|f| f["disabled"].as_bool() != Some(true)).collect();
        if fs.is_empty() { continue; }
        match g["type"].as_str().unwrap_or("and") {
            "and" => { for f in &fs { if ok(f) != Some(true) { return false; } } }
            "not" => { for f in &fs { if ok(f) != Some(false) { return false; } } }
            "count" => {
                let need = g["value"]["min"].as_f64().unwrap_or(1.0);
                if (fs.iter().filter(|f| ok(f) == Some(true)).count() as f64) < need { return false; }
            }
            "if" => continue,
            _ => return false,
        }
        sure = true;
    }
    sure
}

/// Whose gear the listings are held against, newest first: what you wear in this game (read from pathofexile.com,
/// PoE 1 only, or told with "I'm wearing this"), or your character pasted from Path of Building (on the trade page, or
/// on an own guide's Best gains); else the gear of the build shown on My build (its shown stage).
struct Mine {
    worn: Option<Worn>,
    gear: Vec<Gear>,
    whose: &'static str,
    who: String,
    /// "worn", "pob", "build" or "" (nothing known).
    source: &'static str,
    /// When that gear was read or pasted (unix seconds).
    at: Option<i64>,
}

static MINE: Mutex<Option<(String, Arc<Mine>)>> = Mutex::new(None);

fn modified(p: &std::path::Path) -> u128 {
    std::fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis())
}

pub(crate) fn unix_now() -> i64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) }

/// "2026-12-15T10:20:30.000Z" -> unix seconds.
pub(crate) fn iso_secs(s: &str) -> Option<i64> {
    let n = |a: usize, b: usize| s.get(a..b)?.parse::<i64>().ok();
    let (y, m, d) = (n(0, 4)?, n(5, 7)?, n(8, 10)?);
    let (hh, mm, ss) = (n(11, 13).unwrap_or(0), n(14, 16).unwrap_or(0), n(17, 19).unwrap_or(0));
    // Days from 1970-01-01 (Howard Hinnant's days_from_civil).
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some((era * 146097 + doe - 719468) * 86400 + hh * 3600 + mm * 60 + ss)
}

/// Your character from Path of Building, pasted on the trade page: my_gear.json, one per game.
#[derive(Debug, Clone, Default, Serialize, serde::Deserialize)]
struct Pasted { code: String, at: i64, title: String }
#[derive(Debug, Default, Serialize, serde::Deserialize)]
struct MyGear { #[serde(default)] poe1: Option<Pasted>, #[serde(default)] poe2: Option<Pasted> }

fn my_gear_path(st: &AppState) -> std::path::PathBuf { st.data_dir.join("my_gear.json") }

/// The newest Path of Building paste of your character for this game: the trade page's, or an own guide's (Best gains).
fn pasted(st: &AppState, poe2: bool) -> Option<Pasted> {
    let mine: MyGear = std::fs::read_to_string(my_gear_path(st)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    let mut best = if poe2 { mine.poe2 } else { mine.poe1 };
    let guides: Value = std::fs::read_to_string(st.data_dir.join("guides.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Null);
    for g in guides["list"].as_array().into_iter().flatten() {
        if (g["game"].as_str() == Some("Poe2")) != poe2 { continue; }
        let c = &g["charPob"];
        let (Some(code), Some(at)) = (c["code"].as_str(), c["at"].as_str().and_then(iso_secs)) else { continue };
        if best.as_ref().map_or(true, |b| at > b.at) {
            best = Some(Pasted { code: code.into(), at, title: c["title"].as_str().unwrap_or("").into() });
        }
    }
    best
}

/// A pasted Path of Building code's gear (the item set PoB had open).
fn pob_gear(code: &str) -> Option<(Vec<Gear>, filter_core::pob::Build)> {
    let b = filter_core::pob::parse(&filter_core::pob::decode(code).ok()?).ok()?;
    let gear = b.stages.get(b.active.min(b.stages.len().saturating_sub(1)))?.gear.clone();
    (!gear.is_empty()).then_some((gear, b))
}

/// Changes whenever the answers would: your gear, your build or its stage, the wishlist, the on/off switch.
fn fingerprint(app: &AppHandle, poe2: bool) -> String {
    let st = app.state::<AppState>();
    // The game first: `active_game` takes the store's lock itself, so asking it while holding that lock waited forever
    // and froze the whole editor whenever the trade page opened (19 to 22 Dec).
    let game = active_game(&st);
    let (vs, stage) = { let s = st.store.lock().unwrap(); (s.settings.trade_vs, s.settings.pob_stage) };
    let wishes = WISHES.lock().unwrap().0;
    format!("{poe2}|{vs}|{stage:?}|{game:?}|{}|{}|{}|{}|{wishes}", modified(&crate::worn_app::path_of(&st.data_dir, poe2)), modified(&pob_file(&st)),
        modified(&my_gear_path(&st)), modified(&st.data_dir.join("guides.json")))
}

fn mine(app: &AppHandle, poe2: bool) -> Arc<Mine> {
    let key = fingerprint(app, poe2);
    if let Some((k, m)) = MINE.lock().unwrap().as_ref() { if *k == key { return m.clone(); } }
    let st = app.state::<AppState>();
    let none = || Mine { worn: None, gear: vec![], whose: "", who: String::new(), source: "", at: None };
    let worn: Option<Worn> = std::fs::read_to_string(crate::worn_app::path_of(&st.data_dir, poe2)).ok().and_then(|t| serde_json::from_str(&t).ok())
        .filter(|w: &Worn| w.poe2 == poe2 && !w.pieces.is_empty());
    let paste = pasted(&st, poe2).and_then(|p| pob_gear(&p.code).map(|(g, _)| (p, g)));
    let m = match (worn, paste) {
        (Some(w), p) if p.as_ref().map_or(true, |(p, _)| w.at >= p.at) => {
            let who = if w.by_hand { "Your gear: the pieces you told Lodestone about with Ctrl+D".to_string() } else { format!("Your gear: {}, read from pathofexile.com", w.character) };
            Mine { gear: vec![], whose: "your", who, source: "worn", at: Some(w.at), worn: Some(w) }
        }
        (_, Some((p, gear))) => Mine { gear, whose: "your", source: "pob", at: Some(p.at), worn: None,
            who: format!("Your gear: {}from Path of Building", if p.title.is_empty() { String::new() } else { format!("{}, ", p.title) }) },
        _ if (active_game(&st) == Game::Poe2) == poe2 => {
            // The build's code is the shown build of the game Lodestone is on.
            match std::fs::read_to_string(pob_file(&st)).ok().and_then(|c| filter_core::pob::decode(&c).ok()).and_then(|x| filter_core::pob::parse(&x).ok()) {
                Some(b) => {
                    let i = st.store.lock().unwrap().settings.pob_stage.unwrap_or(b.active).min(b.stages.len().saturating_sub(1));
                    let stage = b.stages.get(i);
                    let gear = stage.map(|s| s.gear.clone()).unwrap_or_default();
                    if gear.is_empty() { none() } else {
                        Mine { gear, whose: "your build's", source: "build", at: None, worn: None,
                            who: format!("Your build's gear: My build, {}", stage.map(|s| s.title.as_str()).unwrap_or("")) }
                    }
                }
                None => none(),
            }
        }
        _ => none(),
    };
    let m = Arc::new(m);
    *MINE.lock().unwrap() = Some((key, m.clone()));
    m
}

/// Where the trade page's comparisons get your gear from, for its bar.
#[derive(Serialize)]
pub struct GearView { source: &'static str, who: String, at: Option<i64>, poe2: bool }

#[tauri::command(async)]
pub fn trade_gear(app: AppHandle) -> GearView {
    let poe2 = active_game(&app.state::<AppState>()) == Game::Poe2;
    let m = mine(&app, poe2);
    GearView { source: m.source, who: m.who.clone(), at: m.at, poe2 }
}

/// "Your gear" on the trade page: your character's Path of Building code (PoB: import it from your account, Copy).
#[tauri::command(async)]
pub fn trade_gear_paste(app: AppHandle, code: String) -> Result<GearView, String> {
    let st = app.state::<AppState>();
    let poe2 = active_game(&st) == Game::Poe2;
    let (gear, b) = pob_gear(code.trim()).ok_or("That isn't a Path of Building code with gear in it. In Path of Building: Import/Export Build, import your character, then Copy.")?;
    let title = format!("{} level {}", if b.ascendancy.is_empty() { &b.class } else { &b.ascendancy }, b.level);
    let path = my_gear_path(&st);
    let mut all: MyGear = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    let p = Some(Pasted { code: code.trim().into(), at: unix_now(), title: format!("{title}, {} pieces", gear.len()) });
    if poe2 { all.poe2 = p } else { all.poe1 = p }
    std::fs::write(&path, serde_json::to_string(&all).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    drop(st);
    Ok(trade_gear(app))
}

/// "+94 Life", "−10% Movement speed".
fn chip(stat: &str, d: f64) -> String {
    let pct = stat.ends_with(" res") || matches!(stat, "Movement speed" | "Spell suppression" | "Attack speed" | "Cast speed"
        | "Crit multiplier" | "Spell damage" | "Crit chance" | "Block");
    let v = d.abs();
    let n = if v < 20.0 { format!("{}", (v * 100.0).round() / 100.0) } else { format!("{}", v.round()) };
    format!("{}{n}{} {stat}", if d > 0.0 { "+" } else { "−" }, if pct { "%" } else { "" })
}

/// The listing against the gear in the slot it would go in (the better slot for rings), as the page draws it.
fn versus(mine: &Mine, text: &str, class: &str, lines: &[String], icons: &HashMap<String, String>) -> Option<Value> {
    let score = |c: &Comparison| c.rows.iter().map(|r| if r.this > r.now { 1 } else { -1 }).sum::<i32>();
    let list = match &mine.worn {
        Some(w) => w.compare(text, class),
        None => {
            let mut l = compare::compare_slots(lines, text, compare::slots_for(class), &mine.gear);
            l.sort_by_key(|c| -score(c));
            for c in &mut l {
                let g = mine.gear.iter().find(|g| g.slot == c.slot);
                c.icon = g.and_then(|g| icons.get(&g.name).or_else(|| icons.get(&g.base))).cloned().unwrap_or_default();
            }
            l
        }
    };
    let c = list.into_iter().next()?;
    let mut rows: Vec<&compare::Row> = c.rows.iter().collect();
    rows.sort_by(|a, b| (b.this > b.now).cmp(&(a.this > a.now)));
    Some(json!({
        "whose": mine.whose, "who": mine.who, "slot": c.slot, "current": c.current, "icon": c.icon,
        "up": c.rows.iter().filter(|r| r.this > r.now).count(), "down": c.rows.iter().filter(|r| r.this < r.now).count(),
        "rows": rows.iter().map(|r| json!({ "t": chip(&r.stat, r.this - r.now), "up": r.this > r.now, "now": r.now, "this": r.this })).collect::<Vec<_>>(),
        "gain": c.gain, "lose": c.lose, "note": c.note,
        "resists": c.resists.iter().map(|r| format!("{} {} → {}%", r.name, r.now, r.after)).collect::<Vec<_>>(),
    }))
}

/// What a listing's mods and numbers add up to, for the line under it (23 Dec, he asked by voice: "pseudo total elemental
/// resistance, total life, total armor … at the bottom of each listing"): [what, how much, what it's made of]. Life and mana
/// are their own mods only: Strength and Intelligence have the attributes' total.
fn sums(text: &str, lines: &[String]) -> Vec<Value> {
    let mut out = vec![];
    let whole = |v: f64| if v.fract().abs() < 0.05 || v.abs() >= 100.0 { format!("{}", v.round()) } else { format!("{v:.1}") };
    let of = |words: &[&str]| lines.iter().map(|l| { let (t, v) = filter_core::trade::template(l); if words.contains(&t.to_lowercase().as_str()) { v.first().copied().unwrap_or(0.0) } else { 0.0 } }).sum::<f64>();
    let props = compare::properties(text);
    for (n, v) in &props {
        let name = match *n { "Weapon DPS" => "DPS", "Physical DPS" => "physical DPS", "Crit chance" | "Block" => continue, n => n };
        if *v > 0.0 { out.push(json!([name, whole(*v), ""])); }
    }
    let mut add = |name: &str, v: f64, unit: &str, tip: String| if v.abs() >= 0.05 { out.push(json!([name, format!("{}{}{unit}", if v > 0.0 { "+" } else { "" }, whole(v)), tip])) };
    add("total life", of(&["+# to maximum life"]), "", String::new());
    // Rings, belts, amulets; an item's own defences already have the mods on them.
    for (own, name, words) in [("Energy Shield", "total energy shield", "+# to maximum energy shield"), ("Armour", "total armour", "+# to armour"), ("Evasion", "total evasion", "+# to evasion rating")] {
        if !props.iter().any(|p| p.0 == own) { add(name, of(&[words]), "", String::new()); }
    }
    add("total mana", of(&["+# to maximum mana"]), "", String::new());
    let r = compare::resists(lines);
    let made = |parts: &[(&str, f64)], unit: &str| parts.iter().filter(|p| p.1.abs() >= 0.05).map(|p| format!("{} {}{unit}", p.0, whole(p.1))).collect::<Vec<_>>().join(", ");
    add("total elemental resistance", r[0] + r[1] + r[2], "%", made(&[("fire", r[0]), ("cold", r[1]), ("lightning", r[2])], "%"));
    add("total chaos resistance", r[3], "%", String::new());
    let t = compare::totals(lines);
    let a = ["Strength", "Dexterity", "Intelligence"].map(|n| t.get(n).copied().unwrap_or(0.0));
    add("total attributes", a.iter().sum(), "", made(&[("Strength", a[0]), ("Dexterity", a[1]), ("Intelligence", a[2])], ""));
    add("spirit", of(&["+# to spirit"]), "", String::new());
    add("movement speed", of(&["#% increased movement speed"]), "%", String::new());
    // A weapon's own attack speed is in its DPS.
    if !props.iter().any(|p| p.0 == "Weapon DPS") { add("attack speed", of(&["#% increased attack speed"]), "%", String::new()); }
    add("cast speed", of(&["#% increased cast speed"]), "%", String::new());
    add("item rarity", of(&["#% increased rarity of items found"]), "%", String::new());
    out
}

/// What to draw on each listing the page handed over: { id: { vs, wish, sum } }.
pub(crate) fn answer(app: &AppHandle, poe2: bool, list: &[Value]) -> Value {
    let st = app.state::<AppState>();
    let vs_on = st.store.lock().unwrap().settings.trade_vs;
    let icons = st.icons.lock().unwrap().get(&if poe2 { Game::Poe2 } else { Game::Poe1 }).cloned().unwrap_or_default();
    let mine = mine(app, poe2);
    let wishes: Vec<Wish> = WISHES.lock().unwrap().1.iter().find(|(g, _)| *g == poe2).map(|(_, l)| l.clone()).unwrap_or_default();
    answer_with(list, &mine, &wishes, &icons, vs_on)
}

fn answer_with(list: &[Value], mine: &Mine, wishes: &[Wish], icons: &HashMap<String, String>, vs_on: bool) -> Value {
    let mut out = Map::new();
    for r in list {
        let (Some(id), item) = (r["id"].as_str(), &r["item"]) else { continue };
        let text = filter_core::wealth::item_text(item);
        let (class, cat) = kind_of(item, &text);
        let lines: Vec<String> = filter_core::trade::mods(&text).into_iter().map(|m| m.text).collect();
        let vs = if vs_on && !mine.whose.is_empty() { versus(mine, &text, &class, &lines, icons) } else { None };
        let totals = compare::totals(&lines);
        // Its own row before another row that also has a button for it (23 Dec: his Solerai's Radiance went to "Belt until 45").
        let fits = |w: &&Wish| w.q.iter().any(|q| meets(q, item, cat.as_deref(), &totals));
        let own = item["name"].as_str().filter(|n| !n.is_empty()).and_then(|n| wishes.iter().filter(|w| w.name == n).find(fits));
        let wish = own.or_else(|| wishes.iter().find(fits))
            .map(|w| json!({ "name": w.name, "id": w.id, "list": w.list, "art": w.art.clone().or_else(|| w.icon.as_ref().and_then(|i| icons.get(i).cloned())) }));
        out.insert(id.into(), json!({ "vs": vs, "wish": wish, "text": text, "sum": sums(&text, &lines) }));
    }
    Value::Object(out)
}

// ---- Step 3: the buttons on each listing (19 Dec 2026). Pins and ignored sellers are kept by Lodestone
// (trade_marks.json, one set per game; the side list's tabs will show them too) and handed to every trade window;
// "+ Wishlist" goes to the wishlist, wiki and PoEDB links open in your browser. Copy for Path of Building, the mod
// buttons and folding happen in the page itself.

#[derive(Debug, Clone, Default, Serialize, serde::Deserialize)]
struct Marks {
    #[serde(default)]
    pins: Vec<Value>,
    #[serde(default)]
    ignored: Vec<Value>,
    /// Sellers tagged "Friend" in price checks (22 Dec).
    #[serde(default)]
    friends: Vec<Value>,
    /// Step 4: every search he ran, newest first ({id, label, league, body, total, at}).
    #[serde(default)]
    recent: Vec<Value>,
    /// Step 4: searches he saved ({id, label, folder, league, body, at}).
    #[serde(default)]
    saved: Vec<Value>,
    /// Step 5: each live search's alert settings, by search id: {alert, sound, game} (all on when missing).
    #[serde(default)]
    live_set: Map<String, Value>,
    /// Step 5: the alert sound (the sound picker's value; the game's own "Exalted" drop sound when missing).
    #[serde(default)]
    live_sound: Value,
    /// Step 6: sellers he whispered or travelled to, by account ("@Character" when only the game's log knew them):
    /// {char, w: whispered, a: answered, s: didn't answer in two minutes, b: bought from, last}.
    #[serde(default)]
    sellers: Map<String, Value>,
}

/// Account names ignore upper and lower case.
fn same_account(v: &Value, a: &str) -> bool { v.as_str().is_some_and(|x| x.eq_ignore_ascii_case(a)) }

/// A live search's switch: alert / sound / only while he plays. On unless he turned it off.
fn live_on(m: &Marks, id: &str, field: &str) -> bool { m.live_set.get(id).and_then(|s| s[field].as_bool()).unwrap_or(true) }
fn live_sound(m: &Marks) -> Value {
    if m.live_sound.is_object() { m.live_sound.clone() } else { json!({ "kind": "Builtin", "id": "ShExalted", "volume": 220 }) }
}

/// The live searches running in the trade tabs now: (poe2, {id, label, tab, url, body}).
static RUNNING: Mutex<Vec<(bool, Value)>> = Mutex::new(Vec::new());
/// The newest live hit that popped up in game, for the "Open the newest live hit" key: {tab, id, url}.
static LAST_ALERT: Mutex<Option<Value>> = Mutex::new(None);

/// What the pages need: the pins, the ignore list, sellers he contacted and the whispers going on now (the searches
/// stay with Lodestone).
fn page_marks(m: &Marks, poe2: bool) -> Value {
    let sellers: Map<String, Value> = m.sellers.iter().filter(|(k, _)| !k.starts_with('@')).map(|(k, v)| (k.clone(), v.clone())).collect();
    json!({ "pins": m.pins, "ignored": m.ignored, "sellers": sellers, "contacts": crate::trade_buy::page_contacts(poe2) })
}

/// Step 6: a seller's record. `what`: "w" whispered (or travelled to), "a" answered, "s" didn't answer in time,
/// "b" bought from them; "-s" takes back a "didn't answer" (they answered late). Keyed by account; a seller only the
/// game's log knew ("@Character") joins their account's record once the trade page names it.
pub(crate) fn note_seller(app: &AppHandle, poe2: bool, account: &str, char_name: &str, what: &str) {
    if account.is_empty() && char_name.is_empty() { return; }
    let st = app.state::<AppState>();
    let lock = MARKS_LOCK.lock().unwrap();
    let mut all = load_marks(&st);
    let m = if poe2 { &mut all.poe2 } else { &mut all.poe1 };
    let by_char = format!("@{char_name}");
    let key = if !account.is_empty() { account.to_string() }
        else { m.sellers.iter().find(|(k, v)| !k.starts_with('@') && v["char"] == char_name).map(|(k, _)| k.clone()).unwrap_or(by_char.clone()) };
    let mut e = m.sellers.remove(&key).unwrap_or_else(|| json!({}));
    if !account.is_empty() && !char_name.is_empty() {
        if let Some(old) = m.sellers.remove(&by_char) {
            for k in ["w", "a", "s", "b"] { e[k] = json!(e[k].as_u64().unwrap_or(0) + old[k].as_u64().unwrap_or(0)); }
        }
    }
    match what.strip_prefix('-') {
        Some(k) => e[k] = json!(e[k].as_u64().unwrap_or(0).saturating_sub(1)),
        None => e[what] = json!(e[what].as_u64().unwrap_or(0) + 1),
    }
    if !char_name.is_empty() { e["char"] = json!(char_name.chars().take(60).collect::<String>()); }
    e["last"] = json!(unix_now());
    m.sellers.insert(key, e);
    // The newest 400 sellers are plenty.
    if m.sellers.len() > 400 {
        let mut by_age: Vec<(String, i64)> = m.sellers.iter().map(|(k, v)| (k.clone(), v["last"].as_i64().unwrap_or(0))).collect();
        by_age.sort_by_key(|x| x.1);
        for (k, _) in by_age.into_iter().take(m.sellers.len() - 400) { m.sellers.remove(&k); }
    }
    if let Ok(t) = serde_json::to_string(&all) { let _ = std::fs::write(marks_path(&st), t); }
    drop(lock);
    let _ = app.emit("trade-lists", json!({ "poe2": poe2 }));
    push_marks(app);
}

/// One file for every window's thread: read, change, write under one lock.
static MARKS_LOCK: Mutex<()> = Mutex::new(());

/// The recent search the side list is opening (Back / Forward): when it runs it keeps its place in the list.
static OPENING: Mutex<Option<(String, std::time::Instant)>> = Mutex::new(None);

/// Live search hits from every trade tab, merged (kept while Lodestone runs; newest first).
static LIVE: Mutex<Vec<(bool, Value)>> = Mutex::new(Vec::new());
#[derive(Debug, Default, Serialize, serde::Deserialize)]
struct AllMarks {
    #[serde(default)]
    poe1: Marks,
    #[serde(default)]
    poe2: Marks,
}

fn marks_path(st: &AppState) -> std::path::PathBuf { st.data_dir.join("trade_marks.json") }
fn load_marks(st: &AppState) -> AllMarks { std::fs::read_to_string(marks_path(st)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default() }
fn marks_for(st: &AppState, poe2: bool) -> Marks { let a = load_marks(st); if poe2 { a.poe2 } else { a.poe1 } }

/// Only what a pin needs, each piece cut to a sane length (the page is someone else's site: its data isn't trusted).
fn clean_pin(p: &Value) -> Option<Value> {
    let s = |k: &str, max: usize| -> Value { json!(p[k].as_str().unwrap_or("").chars().take(max).collect::<String>()) };
    let id = p["id"].as_str().filter(|i| !i.is_empty() && i.len() <= 100)?;
    let url = p["url"].as_str().filter(|u| u.starts_with("https://")).unwrap_or("");
    let art = p["art"].as_str().filter(|u| u.starts_with("https://")).unwrap_or("");
    let mods: Vec<String> = p["mods"].as_array().into_iter().flatten().filter_map(|m| m.as_str()).take(16).map(|m| m.chars().take(200).collect()).collect();
    Some(json!({ "id": id, "name": s("name", 120), "base": s("base", 120), "price": s("price", 60), "seller": s("seller", 80),
        "art": art.chars().take(600).collect::<String>(), "url": url.chars().take(6000).collect::<String>(), "mods": mods,
        "at": p["at"].as_f64().unwrap_or(0.0) }))
}

/// Wiki and PoEDB pages open in your browser; nothing else may (the page can't send you anywhere).
fn may_open(url: &str) -> bool {
    url.parse::<tauri::Url>().is_ok_and(|u| u.scheme() == "https" && u.host_str().is_some_and(|h|
        ["poe2db.tw", "poedb.tw", "www.poewiki.net", "poewiki.net", "www.poe2wiki.net", "poe2wiki.net"].contains(&h)))
}

/// A few words from the page, safe for a log line.
fn short(v: &serde_json::Value) -> String { v.as_str().unwrap_or("").chars().filter(|c| !c.is_control()).take(80).collect() }

/// The trade tab a window shows (webtools: "webtool-trade" is tab 0, "webtool-trade-t5" tab 5).
fn tab_key(label: &str) -> Option<u32> {
    if label == "webtool-trade" { return Some(0); }
    label.strip_prefix("webtool-trade-t").and_then(|k| k.parse().ok())
}

/// A stat's words by its trade id ("explicit.stat_3299347043" -> "+# to maximum Life"), from the site's own list.
fn stat_words(st: &AppState, poe2: bool, id: &str) -> Option<String> {
    static WORDS: Mutex<Option<HashMap<(bool, String), String>>> = Mutex::new(None);
    {
        let g = WORDS.lock().unwrap();
        if let Some(m) = g.as_ref() { if m.keys().any(|(p, _)| *p == poe2) { return m.get(&(poe2, id.to_string())).cloned(); } }
    }
    let v = crate::trade_api::stats_json(&st.data_dir, poe2).ok()?;
    let mut g = WORDS.lock().unwrap();
    let m = g.get_or_insert_with(HashMap::new);
    for group in v["result"].as_array().into_iter().flatten() {
        for e in group["entries"].as_array().into_iter().flatten() {
            if let (Some(i), Some(t)) = (e["id"].as_str(), e["text"].as_str()) {
                m.entry((poe2, i.to_string())).or_insert_with(|| t.split('\n').next().unwrap_or(t).to_string());
            }
        }
    }
    m.entry((poe2, String::new())).or_default();
    m.get(&(poe2, id.to_string())).cloned()
}

/// A search in a few words, for the side list: "Boots · 20+% increased Movement Speed, 70+ to maximum Life".
fn search_label(st: &AppState, poe2: bool, body: &Value) -> String { label_with(body, |id| stat_words(st, poe2, id)) }

fn label_with(body: &Value, words: impl Fn(&str) -> Option<String>) -> String {
    let q = &body["query"];
    let word = |v: &Value| v.as_str().map(String::from).or_else(|| v["option"].as_str().map(String::from)).filter(|s| !s.trim().is_empty());
    let mut head: Vec<String> = Vec::new();
    for k in ["name", "type", "term"] { if let Some(w) = word(&q[k]) { if !head.contains(&w) { head.push(w); } } }
    let tf = &q["filters"]["type_filters"]["filters"];
    if let Some(c) = tf["category"]["option"].as_str() {
        let w = KINDS.iter().find(|k| k.0 == c).map(|k| k.2.to_string()).unwrap_or_else(|| {
            let last = c.rsplit('.').next().unwrap_or(c);
            let mut ch = last.chars();
            ch.next().map(|f| f.to_uppercase().collect::<String>() + ch.as_str()).unwrap_or_default()
        });
        if head.is_empty() || !head.iter().any(|h| h.contains(&w)) { head.push(w); }
    }
    if let Some(r) = tf["rarity"]["option"].as_str().filter(|r| *r != "any") {
        let r = match r { "nonunique" => "Not unique", "unique" => "Unique", "rare" => "Rare", "magic" => "Magic", "normal" => "Normal", o => o };
        if !head.iter().any(|h| h == r) && q["name"].is_null() { head.insert(0, r.to_string()); }
    }
    let mut mods: Vec<String> = Vec::new();
    let mut more = 0;
    for g in q["stats"].as_array().into_iter().flatten() {
        if g["disabled"].as_bool() == Some(true) { continue; }
        let not = g["type"] == "not";
        for f in g["filters"].as_array().into_iter().flatten() {
            if f["disabled"].as_bool() == Some(true) { continue; }
            let Some(id) = f["id"].as_str() else { continue };
            if mods.len() >= 3 { more += 1; continue; }
            let Some(t) = words(id) else { more += 1; continue };
            let t = match f["value"]["min"].as_f64() {
                Some(min) => { let n = if min.fract() == 0.0 { format!("{}", min as i64) } else { format!("{min}") }; t.replacen("+#", &format!("{n}+"), 1).replacen('#', &format!("{n}+"), 1) }
                None => t,
            };
            mods.push(if not { format!("not {t}") } else { t });
        }
    }
    if more > 0 { mods.push(format!("{more} more")); }
    let mut out = head.join(" · ");
    if !mods.is_empty() { if !out.is_empty() { out.push_str(" · "); } out.push_str(&mods.join(", ")); }
    if out.is_empty() { out = "Any item".into(); }
    out.chars().take(160).collect()
}

/// A search's own id: the same search run twice is one entry.
fn search_id(body: &Value) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    body["query"].to_string().hash(&mut h);
    format!("{:016x}", h.finish())
}

/// Only a search body ({query, sort}), cut to a sane size, from someone else's page.
fn clean_body(b: &Value) -> Option<Value> {
    let q = b["query"].as_object()?;
    let body = json!({ "query": q, "sort": b["sort"].as_object().cloned().map(Value::Object).unwrap_or(json!({ "price": "asc" })) });
    (body.to_string().len() <= 20_000).then_some(body)
}

/// A league from a page (letters, numbers, spaces and a few marks).
fn clean_league(l: &Value) -> String {
    l.as_str().unwrap_or("").chars().filter(|c| c.is_alphanumeric() || " -()'_".contains(*c)).take(80).collect()
}

/// Leagues that stay: a search saved in one of them keeps it.
fn lasting(league: &str) -> bool {
    let l = league.to_lowercase();
    l.is_empty() || l == "standard" || l == "hardcore" || l.starts_with("solo self-found") || l.starts_with("ssf standard") || l == "ssf hardcore" || l.starts_with("hardcore ssf")
}

/// A saved or recent search as a trade site link, in `now` (the league he plays) when it was made in an old one.
fn search_link(poe2: bool, saved: &str, now: Option<&str>, body: &Value) -> String {
    let league = match now.filter(|n| !n.is_empty() && !lasting(saved)) { Some(n) => n, None => saved };
    let league = if league.is_empty() { "Standard" } else { league };
    if poe2 { return filter_core::trade_link::poe2_search(league, body); }
    let enc = |s: &str| s.bytes().map(|b| match b {
        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
        _ => format!("%{b:02X}"),
    }).collect::<String>();
    format!("https://www.pathofexile.com/trade/search/{}?q={}", enc(league), enc(&body.to_string()))
}

/// The side list's tabs: pins, ignore list, recent and saved searches, live hits.
fn lists_view(st: &AppState, poe2: bool) -> Value {
    let m = marks_for(st, poe2);
    let live: Vec<Value> = LIVE.lock().unwrap().iter().filter(|(p, _)| *p == poe2).map(|(_, v)| v.clone()).collect();
    let strip = |v: &Vec<Value>| v.iter().map(|x| { let mut x = x.clone(); if let Some(o) = x.as_object_mut() { o.remove("body"); } x }).collect::<Vec<_>>();
    let searches: Vec<Value> = RUNNING.lock().unwrap().iter().filter(|(p, _)| *p == poe2).map(|(_, r)| {
        let id = r["id"].as_str().unwrap_or("");
        json!({ "id": id, "label": r["label"], "tab": r["tab"], "alert": live_on(&m, id, "alert"), "sound": live_on(&m, id, "sound"), "game": live_on(&m, id, "game") })
    }).collect();
    // Step 6: sellers who didn't answer more often than they did (his own list; the trade page marks them).
    let mut silent: Vec<Value> = m.sellers.iter().filter(|(_, v)| v["s"].as_u64().unwrap_or(0) > v["a"].as_u64().unwrap_or(0) + v["b"].as_u64().unwrap_or(0))
        .map(|(k, v)| json!({ "account": k.trim_start_matches('@'), "key": k, "char": v["char"], "s": v["s"], "a": v["a"], "w": v["w"], "last": v["last"] })).collect();
    silent.sort_by_key(|v| std::cmp::Reverse(v["last"].as_i64().unwrap_or(0)));
    json!({ "pins": m.pins, "ignored": m.ignored, "recent": strip(&m.recent), "saved": strip(&m.saved), "live": live,
        "searches": searches, "sound": live_sound(&m), "silent": silent })
}

/// The trade site's requests left, by its tightest limit, counting Ctrl+D's and the trade page's own (the side
/// list's meter).
#[tauri::command(async)]
pub fn trade_room() -> Value {
    let one = |k: &'static str| { let (left, of, window, blocked) = crate::trade_api::room(k); json!({ "left": left, "of": of, "window": window, "blocked": blocked }) };
    json!({ "search": one("search"), "fetch": one("fetch") })
}

/// The bar at the bottom of the price window (22 Dec): searches left, and seconds until the next one could go.
#[tauri::command(async)]
pub fn search_room() -> Value {
    let (left, of, window, wait) = crate::trade_api::search_room();
    json!({ "left": left, "of": of, "window": window, "wait": wait })
}

/// Sellers you know (22 Dec): you, friends, and the ones to avoid. Avoid is the trade page's own ignored list, so
/// marking a seller in one place does it in both; both games share the marks (it's the same account).
#[tauri::command(async)]
pub fn known_sellers(app: AppHandle) -> Value {
    let st = app.state::<AppState>();
    let all = load_marks(&st);
    let names = |a: &[Value], b: &[Value]| {
        let mut out: Vec<String> = Vec::new();
        for n in a.iter().chain(b).filter_map(|x| x["account"].as_str()) {
            if !out.iter().any(|o| o.eq_ignore_ascii_case(n)) { out.push(n.to_string()); }
        }
        out
    };
    let s = st.store.lock().unwrap();
    json!({ "me": s.settings.poe_account.trim(), "hide": s.settings.hide_avoided,
        "friends": names(&all.poe1.friends, &all.poe2.friends), "avoid": names(&all.poe1.ignored, &all.poe2.ignored) })
}

/// Marks a seller "friend" or "avoid", or takes the mark off (None).
#[tauri::command(async)]
pub fn mark_seller(app: AppHandle, account: String, tag: Option<String>) -> Result<Value, String> {
    let a = account.trim();
    if a.is_empty() || a.chars().count() > 60 || a.chars().any(char::is_control) { return Err("Type the seller's account name first".into()); }
    // The site always lists the number too, and the trade page matches the whole name.
    let numbered = a.rsplit_once('#').is_some_and(|(n, d)| !n.trim().is_empty() && !d.is_empty() && d.chars().all(|c| c.is_ascii_digit()));
    if tag.is_some() && !numbered { return Err("Add the number at the end too, like Name#1234".into()); }
    for poe2 in [false, true] {
        let mut ev = vec![json!({ "t": "unignore", "account": a }), json!({ "t": "unfriend", "account": a })];
        match tag.as_deref() { Some("friend") => ev.push(json!({ "t": "friend", "account": a })), Some("avoid") => ev.push(json!({ "t": "ignore", "account": a })), _ => {} }
        handle(&app, poe2, "", &ev);
    }
    Ok(known_sellers(app))
}

// The side list's commands run off the main thread (`async`): `handle` waits on the trade windows (`push_marks`), and
// a page's watch loop can be in `handle` waiting on the main thread at the same moment (19 Dec: Buy froze the editor).
#[tauri::command(async)]
pub fn trade_lists(app: AppHandle, poe2: bool) -> Value { lists_view(&app.state::<AppState>(), poe2) }

/// What the side list's tabs change: unpin, stop ignoring, save / unsave / rename / move a search, clear a list.
#[tauri::command(async)]
pub fn trade_lists_edit(app: AppHandle, poe2: bool, op: Value) -> Value {
    handle(&app, poe2, "", std::slice::from_ref(&op));
    lists_view(&app.state::<AppState>(), poe2)
}

/// A recent or saved search's link (opened by the side list in a trade tab). `league`: the one he plays now.
#[tauri::command(async)]
pub fn trade_search_url(app: AppHandle, poe2: bool, id: String, league: Option<String>) -> Result<String, String> {
    let m = marks_for(&app.state::<AppState>(), poe2);
    let e = m.saved.iter().chain(m.recent.iter()).find(|x| x["id"] == id.as_str()).ok_or("That search isn't kept any more")?;
    Ok(search_link(poe2, e["league"].as_str().unwrap_or(""), league.as_deref(), &e["body"]))
}

/// A live search's new listings in the Trades box over the game (the same box as saved searches' live hits), with
/// each item's picture, whether it beats what you wear, a sound, and "Open in Lodestone".
fn alert(app: &AppHandle, poe2: bool, search: &str, url: &str, tab: Option<u32>, fresh: &[(Value, Value)], sound: Option<Value>, travel: bool) {
    let rates = currency_rates(app);
    let raws: Vec<Value> = fresh.iter().filter(|(_, r)| r["item"].is_object()).map(|(p, r)| json!({ "id": p["id"], "item": r["item"] })).collect();
    let answers = if raws.is_empty() { json!({}) } else { answer(app, poe2, &raws) };
    let mut listings = Vec::new();
    let mut items = Vec::new();
    for (p, raw) in fresh.iter().take(5) {
        let Some(mut l) = filter_core::trade::listings(&json!({ "result": [raw] }), &rates).into_iter().next() else { continue };
        // Travel to Hideout goes through pathofexile.com's login; a token from the new PoE 2 site may not work there,
        // so those listings show "Instant" and Open in Lodestone (the site's own Travel button) instead.
        if !travel && url.contains("pathofexile2.com") { l.travel = None; }
        let a = &answers[p["id"].as_str().unwrap_or("")];
        items.push(json!({ "id": p["id"], "name": p["name"], "base": p["base"], "art": p["art"], "vs": a["vs"], "wish": a["wish"] }));
        listings.push(l);
    }
    if listings.is_empty() { return; }
    let first = &items[0];
    *LAST_ALERT.lock().unwrap() = Some(json!({ "tab": tab, "id": first["id"], "url": url }));
    let Some(w) = app.get_webview_window("trades") else { return };
    let _ = w.emit("live-hit", json!({ "search": search, "listings": listings, "url": url, "items": items, "tab": tab, "sound": sound, "lodestone": true }));
    if !w.is_visible().unwrap_or(false) { win_place::show_over_game(app, &w); }
}

/// A wishlist item listed at your price or less (wish_live.rs): the same box and sound. Its Travel button works: these
/// were read with pathofexile.com's login.
pub(crate) fn alert_wish(app: &AppHandle, poe2: bool, search: &str, url: &str, fresh: &[(Value, Value)]) {
    let sound = live_sound(&marks_for(&app.state::<AppState>(), poe2));
    {
        // And on the side list's Live tab, with the other live searches' hits.
        let mut live = LIVE.lock().unwrap();
        for (p, raw) in fresh {
            if live.iter().any(|(_, x)| x["id"] == p["id"]) { continue; }
            let (pr, text) = (&raw["listing"]["price"], |v: &Value| v.as_str().unwrap_or("").to_string());
            let mut h = p.clone();
            h["price"] = json!(format!("{} {}", pr["amount"], text(&pr["currency"])));
            h["seller"] = json!(text(&raw["listing"]["account"]["name"]));
            h["mods"] = raw["item"]["explicitMods"].clone();
            h["url"] = json!(url);
            let Some(mut h) = clean_pin(&h) else { continue };
            h["tab"] = Value::Null;
            h["search"] = json!(search);
            h["at"] = json!(unix_now());
            live.insert(0, (poe2, h));
        }
        live.truncate(150);
    }
    let _ = app.emit("trade-lists", json!({ "poe2": poe2 }));
    alert(app, poe2, search, url, None, fresh, Some(sound), true);
}

/// "Open in Lodestone" on a live hit (or its key): the trade page in front, on the tab the hit came in on (or its
/// search in a new tab), scrolled to the listing.
#[tauri::command(async)]
pub fn trade_live_open(app: AppHandle, tab: Option<u32>, id: String, url: String) {
    // Off the main thread, and on a thread of its own: it waits for the tab's window and page (see freeze_watch).
    std::thread::spawn(move || open_hit(&app, tab, &id, url));
}

fn open_hit(app: &AppHandle, tab: Option<u32>, id: &str, url: String) {
    let Ok(id) = serde_json::to_string(id) else { return };
    open_and_run(app, tab, url, &format!("window.__lodestone ? window.__lodestone.focus({id}) : false"));
}

/// The trade page in front on tab `tab` (or `url` in a new tab), then `js` run on it until it answers true (the
/// page may still be loading). Waits on windows: only ever from a thread of its own.
pub(crate) fn open_and_run(app: &AppHandle, tab: Option<u32>, url: String, js: &str) {
    open_editor(app.clone(), Some("trade".into()));
    let label = match tab.filter(|k| crate::webtools::has_tab(*k)) {
        Some(k) => { let _ = tauri::async_runtime::block_on(crate::webtools::webtool_tab_select(app.clone(), k)); crate::webtools::tab_label(k) }
        None => {
            if !crate::webtools::is_trade_link(&url) || crate::webtools::open_trade_tab(app, url, None, None).is_err() { return; }
            crate::webtools::tab_label(crate::webtools::webtool_tabs().active)
        }
    };
    // The window may still be loading: ask it a few times.
    for _ in 0..20 {
        std::thread::sleep(std::time::Duration::from_millis(500));
        let Some(w) = app.get_webview_window(&label) else { continue };
        if crate::webtools::eval_json(&w, js).ok().is_some_and(|v| v.as_bool() == Some(true) || v.is_string()) { break; }
    }
}

/// The "Open the newest live hit" key.
pub fn open_last(app: &AppHandle) {
    let Some(a) = LAST_ALERT.lock().unwrap().clone() else { return };
    let app = app.clone();
    std::thread::spawn(move || open_hit(&app, a["tab"].as_u64().map(|k| k as u32), a["id"].as_str().unwrap_or(""), a["url"].as_str().unwrap_or("").to_string()));
}

/// Gives every trade window its game's pins and ignored sellers.
pub(crate) fn push_marks(app: &AppHandle) {
    let st = app.state::<AppState>();
    let all = load_marks(&st);
    for (label, w) in app.webview_windows() {
        if !label.starts_with("webtool-trade") { continue; }
        let Ok(url) = w.url() else { continue };
        let poe2 = url.host_str().is_some_and(|h| h.ends_with("pathofexile2.com")) || url.path().starts_with("/trade2");
        let m = page_marks(if poe2 { &all.poe2 } else { &all.poe1 }, poe2);
        let _ = w.eval(&format!("window.__lodestone && window.__lodestone.setMarks({m})"));
    }
}

/// What the listing buttons and the side list asked for: pin / unpin, ignore / unignore a seller, add to the
/// wishlist, open a wiki page; a search run (Recent), saved, renamed, moved or removed (Favourites); live hits.
/// `label`: the trade window it came from ("" for the side list).
fn handle(app: &AppHandle, poe2: bool, label: &str, events: &[Value]) {
    let st = app.state::<AppState>();
    // Held only while the file is read and written: never while waiting on a window (push_marks), see below.
    let lock = MARKS_LOCK.lock().unwrap();
    let mut all = load_marks(&st);
    let m = if poe2 { &mut all.poe2 } else { &mut all.poe1 };
    let mut changed = false; // pins or ignore list: the pages need them
    let mut lists = false;   // only the side list shows it
    // Live hits to pop up over the game: shown after the lock is let go (showing a window waits on the main thread).
    let mut alerts: Vec<(String, String, Option<u32>, Vec<(Value, Value)>, Option<Value>)> = Vec::new();
    let mut contacts: Vec<(&str, Value, String, Option<u32>)> = Vec::new();
    // Step 7 (paste an item, tiers): answered after the lock too.
    let mut helpers: Vec<&Value> = Vec::new();
    for e in events {
        match e["t"].as_str().unwrap_or("") {
            "pin" => if let Some(p) = clean_pin(&e["pin"]) {
                m.pins.retain(|x| x["id"] != p["id"]);
                m.pins.insert(0, p);
                m.pins.truncate(60);
                changed = true;
            },
            "unpin" => { let n = m.pins.len(); m.pins.retain(|x| x["id"] != e["id"]); changed |= n != m.pins.len(); }
            "ignore" => if let Some(a) = e["account"].as_str().filter(|a| !a.is_empty() && a.len() <= 80) {
                m.friends.retain(|x| !same_account(&x["account"], a));
                if !m.ignored.iter().any(|x| x["account"] == a) {
                    m.ignored.insert(0, json!({ "account": a, "at": unix_now() }));
                    changed = true;
                }
            },
            "unignore" => { let n = m.ignored.len(); m.ignored.retain(|x| !same_account(&x["account"], e["account"].as_str().unwrap_or(""))); changed |= n != m.ignored.len(); }
            "friend" => if let Some(a) = e["account"].as_str().filter(|a| !a.is_empty() && a.len() <= 80) {
                m.friends.insert(0, json!({ "account": a, "at": unix_now() }));
                changed = true;
            },
            "unfriend" => { let n = m.friends.len(); m.friends.retain(|x| !same_account(&x["account"], e["account"].as_str().unwrap_or(""))); changed |= n != m.friends.len(); }
            "wish" => { let _ = app.emit("trade-wish-add", json!({ "poe2": poe2, "item": e["item"] })); }
            "open" => if let Some(u) = e["url"].as_str().filter(|u| may_open(u)) { let _ = in_browser(u); },
            "search" => if let Some(body) = clean_body(&e["body"]) {
                let id = search_id(&body);
                let label = search_label(&st, poe2, &body);
                let opening = OPENING.lock().unwrap().take().filter(|(o, t)| *o == id && t.elapsed().as_secs() < 60).is_some();
                if opening {
                    if let Some(x) = m.recent.iter_mut().find(|x| x["id"] == id.as_str()) {
                        if let Some(n) = e["total"].as_u64() { x["total"] = json!(n); }
                        lists = true;
                        continue;
                    }
                }
                m.recent.retain(|x| x["id"] != id.as_str());
                m.recent.insert(0, json!({ "id": id, "label": label, "league": clean_league(&e["league"]), "body": body,
                    "total": e["total"].as_u64(), "at": unix_now() }));
                m.recent.truncate(50);
                lists = true;
            },
            "save" => {
                // From the page (its search now) or from the side list's Recent tab (by id).
                let from = match clean_body(&e["body"]) {
                    Some(body) => Some(json!({ "id": search_id(&body), "label": search_label(&st, poe2, &body), "league": clean_league(&e["league"]), "body": body })),
                    None => m.recent.iter().find(|x| x["id"] == e["id"]).cloned(),
                };
                if let Some(r) = from {
                    if !m.saved.iter().any(|x| x["id"] == r["id"]) {
                        m.saved.insert(0, json!({ "id": r["id"], "label": r["label"], "folder": "", "league": r["league"], "body": r["body"], "at": unix_now() }));
                        m.saved.truncate(200);
                        lists = true;
                    }
                }
            }
            "unsave" => { let n = m.saved.len(); m.saved.retain(|x| x["id"] != e["id"]); lists |= n != m.saved.len(); }
            "rename" | "folder" => {
                let (k, max) = if e["t"] == "rename" { ("label", 120) } else { ("folder", 40) };
                let v: String = e["name"].as_str().unwrap_or("").trim().chars().take(max).collect();
                if k == "label" && v.is_empty() { continue; }
                if let Some(x) = m.saved.iter_mut().find(|x| x["id"] == e["id"]) { x[k] = json!(v); lists = true; }
            }
            "opening" => if let Some(id) = e["id"].as_str() { *OPENING.lock().unwrap() = Some((id.to_string(), std::time::Instant::now())); },
            "clear_recent" => { lists |= !m.recent.is_empty(); m.recent.clear(); }
            "live" => {
                let key = tab_key(label);
                let url = e["url"].as_str().filter(|u| u.starts_with("https://")).unwrap_or("");
                let body = clean_body(&e["body"]);
                let search = body.as_ref().map(|b| search_label(&st, poe2, b)).unwrap_or_default();
                let sid = body.as_ref().map(search_id).unwrap_or_default();
                let mut fresh = Vec::new();
                {
                    let mut live = LIVE.lock().unwrap();
                    for h in e["hits"].as_array().into_iter().flatten().take(20) {
                        let Some(mut p) = clean_pin(h) else { continue };
                        if live.iter().any(|(_, x)| x["id"] == p["id"]) { continue; }
                        p["url"] = json!(url.chars().take(6000).collect::<String>());
                        p["tab"] = json!(key);
                        p["search"] = json!(search);
                        p["at"] = json!(unix_now());
                        live.insert(0, (poe2, p.clone()));
                        fresh.push((p, h["raw"].clone()));
                    }
                    live.truncate(150);
                }
                if !fresh.is_empty() && live_on(m, &sid, "alert") && (!live_on(m, &sid, "game") || game_in_front()) {
                    alerts.push((search, url.to_string(), key, fresh, live_on(m, &sid, "sound").then(|| live_sound(m))));
                }
                lists = true;
            }
            "live_on" => {
                let body = clean_body(&e["body"]);
                let id = body.as_ref().map(search_id).unwrap_or_default();
                let label_ = body.as_ref().map(|b| search_label(&st, poe2, b)).unwrap_or_else(|| "A live search".into());
                let mut r = RUNNING.lock().unwrap();
                r.retain(|(_, x)| x["tab"] != json!(tab_key(label)));
                r.push((poe2, json!({ "id": id, "label": label_, "tab": tab_key(label) })));
                lists = true;
            }
            "live_off" => { RUNNING.lock().unwrap().retain(|(_, x)| x["tab"] != json!(tab_key(label))); lists = true; }
            "live_set" => if let (Some(id), Some(f), Some(on)) = (e["id"].as_str(), e["field"].as_str(), e["on"].as_bool()) {
                if ["alert", "sound", "game"].contains(&f) && id.len() <= 40 {
                    let s = m.live_set.entry(id.to_string()).or_insert_with(|| json!({}));
                    s[f] = json!(on);
                    lists = true;
                }
            },
            "live_sound" => if e["sound"].is_object() && e["sound"].to_string().len() < 600 { m.live_sound = e["sound"].clone(); lists = true; },
            "limits" => {
                if let (Some(k), Some(r), Some(s)) = (e["kind"].as_str(), e["rules"].as_str(), e["state"].as_str()) { crate::trade_api::note_page(k, r, s); }
                if let (Some(k), Some(r), Some(s)) = (e["kind"].as_str(), e["arules"].as_str(), e["astate"].as_str()) { crate::trade_api::note_page(k, r, s); }
            }
            // Its time is read as a float: the browser writes big numbers as 1798004921000.0 (every line said 10:00:00).
            "asked" if e["got"].is_number() => crate::trade_api::log_asked((e["at"].as_f64().unwrap_or(0.0) / 1000.0) as u64, &format!("{} answered {} for {}, the site's count {}", tab_key(label).unwrap_or(0),
                e["got"].as_f64().unwrap_or(0.0) as u64, short(&e["id"]), short(&e["count"]))),
            "asked" => crate::trade_api::log_asked((e["at"].as_f64().unwrap_or(0.0) / 1000.0) as u64, &format!("{} \"{}\"{} ({} {} ms after its page opened, {})", tab_key(label).unwrap_or(0),
                e["what"].as_str().unwrap_or("").chars().filter(|c| !c.is_control()).take(80).collect::<String>(),
                e["held"].as_u64().filter(|h| *h > 0).map(|h| format!(", held back {h} ms")).unwrap_or_default(),
                if e["how"] == "new" { "new search".into() } else { format!("by its id {}", short(&e["id"])) }, e["since"].as_u64().unwrap_or(0), e["page"].as_str().unwrap_or("").chars().take(20).collect::<String>())),
            "clear_live" => { LIVE.lock().unwrap().retain(|(p, _)| *p != poe2); lists = true; }
            // Step 6: the page's own Whisper or Travel to Hideout went through (after the lock, like alerts).
            "contact" => if e["raw"].is_object() {
                let how = if e["how"] == "travel" { "travel" } else { "whisper" };
                let url = e["url"].as_str().filter(|u| u.starts_with("https://")).unwrap_or("").chars().take(6000).collect::<String>();
                contacts.push((how, e["raw"].clone(), url, tab_key(label)));
            },
            "forget_seller" => if let Some(k) = e["key"].as_str() { lists |= m.sellers.remove(k).is_some(); changed = true; },
            "paste" | "paste_clip" | "tiers" => helpers.push(e),
            _ => {}
        }
    }
    if changed || lists {
        if !(lists && !changed && events.iter().all(|e| ["live", "clear_live", "live_on", "live_off", "limits", "asked", "contact"].contains(&e["t"].as_str().unwrap_or("")))) {
            if let Ok(t) = serde_json::to_string(&all) { let _ = std::fs::write(marks_path(&st), t); }
        }
    }
    // Let go before telling the windows: push_marks waits on each trade window (the main thread), and a side-list
    // command waiting for this lock on the main thread would then wait for ever.
    drop(lock);
    if changed || lists { let _ = app.emit("trade-lists", json!({ "poe2": poe2 })); }
    if changed { push_marks(app); }
    for (search, url, key, fresh, sound) in alerts { alert(app, poe2, &search, &url, key, &fresh, sound, false); }
    for (how, raw, url, tab) in contacts { crate::trade_buy::from_page(app, poe2, how, &raw, &url, tab); }
    for e in helpers { crate::trade_search::on_event(app, poe2, label, e); }
}

static WATCHED: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// One quiet loop per trade window: while it's on screen, collects the listings its page fetched and answers them;
/// when the answers would change (gear, build, wishlist), the page asks again for every listing it shows.
fn watch(app: &AppHandle, label: String) {
    { let mut w = WATCHED.lock().unwrap(); if w.contains(&label) { return; } w.push(label.clone()); }
    let app = app.clone();
    std::thread::spawn(move || {
        let mut seen = String::new();
        loop {
            std::thread::sleep(std::time::Duration::from_millis(900));
            let Some(w) = app.get_webview_window(&label) else { break };
            let Ok(url) = w.url() else { continue };
            let poe2 = url.host_str().is_some_and(|h| h.ends_with("pathofexile2.com")) || url.path().starts_with("/trade2");
            // A tab in the background still runs its live search: take its events (searches, live hits), nothing more.
            if !w.is_visible().unwrap_or(false) {
                std::thread::sleep(std::time::Duration::from_millis(1500));
                if let Ok(ev) = crate::webtools::eval_json(&w, "window.__lodestone ? window.__lodestone.drainEvents() : []") {
                    if let Some(ev) = ev.as_array().filter(|e| !e.is_empty()) { handle(&app, poe2, &label, ev); }
                }
                continue;
            }
            let fp = fingerprint(&app, poe2);
            if fp != seen {
                if !seen.is_empty() { let _ = crate::webtools::eval_json(&w, "window.__lodestone ? (window.__lodestone.resend(), 1) : 0"); }
                seen = fp;
            }
            let Ok(v) = crate::webtools::eval_json(&w, "window.__lodestone ? window.__lodestone.drain() : {}") else { continue };
            if let Some(ev) = v["events"].as_array().filter(|e| !e.is_empty()) { handle(&app, poe2, &label, ev); }
            let Some(list) = v["items"].as_array().filter(|l| !l.is_empty()) else { continue };
            let a = answer(&app, poe2, list);
            let _ = w.eval(&format!("window.__lodestone && window.__lodestone.answer({a})"));
        }
        WATCHED.lock().unwrap().retain(|l| *l != label);
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use filter_core::prices::PriceItem;

    fn item(name: &str, base: &str, cat: &str, value: f64) -> PriceItem {
        PriceItem { name: name.into(), base: base.into(), cat: cat.into(), value, variant: None, listings: None, trend: None, change: None, volume: None }
    }

    #[test]
    fn rates_by_the_sites_own_ids() {
        let file = PriceFile { game: "poe2".into(), league: "L".into(), league_name: None, updated: "now".into(), unit: "exalted".into(), bases: vec![],
            items: vec![item("Divine Orb", "Divine Orb", "Currency", 272.9), item("Chaos Orb", "Chaos Orb", "Currency", 13.8),
                item("Exalted Orb", "Exalted Orb", "Currency", 0.9998), item("Seven-League Step", "Rawhide Boots", "UniqueArmours", 410.0)] };
        let statics = json!({ "result": [{ "id": "Currency", "entries": [
            { "id": "divine", "text": "Divine Orb" }, { "id": "chaos", "text": "Chaos Orb" }, { "id": "exalted", "text": "Exalted Orb" },
            { "id": "mirror", "text": "Mirror of Kalandra" } ] }] });
        let mut icons = HashMap::new();
        icons.insert("Divine Orb".to_string(), "div.png".to_string());
        let d = data(&file, &statics, &icons);
        assert_eq!(d["unit"], "exalted");
        assert_eq!(d["rates"]["divine"], 272.9);
        assert_eq!(d["rates"]["chaos"], 13.8);
        assert_eq!(d["rates"]["exalted"], 1.0, "the unit orb is exactly 1");
        assert!(d["rates"].get("mirror").is_none(), "no price, no rate");
        assert_eq!(d["divine"], 272.9);
        assert_eq!(d["icons"]["divine"], "div.png");
        assert_eq!(d["uniques"]["Seven-League Step|Rawhide Boots"], json!([410.0, null]));
        assert_eq!(d["uniques"]["Seven-League Step|"], json!([410.0, null]));
    }

    /// One real PoE 2 listing (pathofexile.com/api/trade2/fetch, 19 Dec 2026), trimmed.
    fn wrath_tread() -> Value {
        json!({ "name": "Wrath Tread", "typeLine": "Dragonscale Boots", "baseType": "Dragonscale Boots", "rarity": "Rare", "frameType": 2, "ilvl": 80,
            "properties": [{ "name": "Boots", "values": [], "displayMode": 0, "type": 109 }, { "name": "[Evasion|Evasion Rating]", "values": [["368", 1]], "displayMode": 0, "type": 17 }],
            "explicitMods": [
                { "description": "25% increased Movement Speed", "hash": "stat.explicit.stat_2250533757", "mods": [{ "name": "Gazelle's", "tier": "P3", "magnitudes": [{ "min": "25", "max": "25" }] }] },
                { "description": "+78 to maximum Life", "hash": "stat.explicit.stat_3299347043", "mods": [{ "name": "Stout", "tier": "P5", "magnitudes": [{ "min": "60", "max": "79" }] }] },
                { "description": "+39% to [Resistances|Fire Resistance]", "hash": "stat.explicit.stat_3372524247", "mods": [{ "name": "of Magma", "tier": "S2", "magnitudes": [{ "min": "36", "max": "40" }] }] } ],
            "extended": { "ev": 442, "hashes": { "explicit": [["explicit.stat_2250533757", [2]], ["explicit.stat_3299347043", [1]], ["explicit.stat_3372524247", [0]]] } } })
    }

    fn q(v: Value) -> Value { v }

    #[test]
    fn poe2_listings_read_like_items() {
        let it = wrath_tread();
        let text = filter_core::wealth::item_text(&it);
        assert!(text.contains("+39% to Fire Resistance") && text.contains("Evasion Rating: 368"), "no link markup: {text}");
        assert_eq!(kind_of(&it, &text), ("Boots".to_string(), Some("armour.boots".to_string())));
        let ring = json!({ "baseType": "Prismatic Ring", "typeLine": "Prismatic Ring", "properties": [] });
        assert_eq!(kind_of(&ring, "").0, "Rings");
        let staff = json!({ "baseType": "Wrapped Quarterstaff", "properties": [{ "name": "Quarterstaff", "values": [] }] });
        assert_eq!(kind_of(&staff, ""), ("Quarterstaves".to_string(), Some("weapon.warstaff".to_string())));
    }

    #[test]
    fn wishlist_searches_a_listing_meets() {
        let it = wrath_tread();
        let text = filter_core::wealth::item_text(&it);
        let lines: Vec<String> = filter_core::trade::mods(&text).into_iter().map(|m| m.text).collect();
        let t = compare::totals(&lines);
        let cat = Some("armour.boots");
        let boots = |stats: Value| q(json!({ "filters": { "type_filters": { "filters": { "category": { "option": "armour.boots" }, "rarity": { "option": "nonunique" } } } }, "stats": stats }));
        let and = |fs: Value| json!([{ "type": "and", "filters": fs }]);
        // Ky's boots: life, movement speed, elemental resistance.
        assert!(meets(&boots(and(json!([{ "id": "pseudo.pseudo_total_life", "value": { "min": 50 } }, { "id": "pseudo.pseudo_increased_movement_speed", "value": { "min": 25 } },
            { "id": "pseudo.pseudo_total_elemental_resistance", "value": { "min": 30 } }]))), &it, cat, &t));
        assert!(!meets(&boots(and(json!([{ "id": "pseudo.pseudo_total_life", "value": { "min": 80 } }]))), &it, cat, &t), "78 life is under 80");
        assert!(meets(&boots(and(json!([{ "id": "explicit.stat_3299347043", "value": { "min": 70 } }]))), &it, cat, &t), "the mod's own stat id");
        assert!(!meets(&boots(and(json!([{ "id": "explicit.stat_1" }]))), &it, cat, &t), "a mod it doesn't have");
        assert!(!meets(&boots(json!([{ "type": "not", "filters": [{ "id": "explicit.stat_2250533757" }] }])), &it, cat, &t));
        assert!(meets(&boots(json!([{ "type": "count", "value": { "min": 1 }, "filters": [{ "id": "explicit.stat_1" }, { "id": "explicit.stat_3372524247" }] }])), &it, cat, &t));
        assert!(!meets(&boots(json!([{ "type": "weight", "filters": [{ "id": "pseudo.pseudo_total_life", "value": { "weight": 1 } }] }])), &it, cat, &t), "can't tell: no match");
        assert!(!meets(&boots(json!([])), &it, cat, &t), "a category alone would light up every pair of boots");
        assert!(!meets(&q(json!({ "filters": { "type_filters": { "filters": { "category": { "option": "armour.gloves" } } } },
            "stats": [{ "type": "and", "filters": [{ "id": "pseudo.pseudo_total_life", "value": { "min": 10 } }] }] })), &it, cat, &t));
        assert!(meets(&q(json!({ "type": "Dragonscale Boots" })), &it, cat, &t));
        assert!(!meets(&q(json!({ "name": "Seven-League Step", "type": "Dragonscale Boots" })), &it, cat, &t));
        assert!(!meets(&q(json!({ "type": "Dragonscale Boots", "filters": { "armour_filters": { "filters": { "ev": { "min": 500 } } } } })), &it, cat, &t));
        assert!(in_category("armour.buckler", "armour.shield") && in_category("weapon.spear", "weapon.onemelee") && !in_category("armour.boots", "armour.shield"));
    }

    #[test]
    fn a_jewel_bought_in_its_rows_tab_is_that_rows() {
        // His Rapture Pause (25 Dec): attack speed, no movement speed.
        let gem = json!({ "name": "Rapture Pause", "typeLine": "Emerald", "baseType": "Emerald", "rarity": "Rare", "frameType": 2,
            "explicitMods": [{ "description": "4% increased Attack Speed", "hash": "stat.explicit.stat_681332047" }] });
        let wish = |name: &str, id: &str, q: Value| Wish { name: name.into(), id: id.into(), list: "squire".into(), art: None, icon: None, q: vec![q] };
        let both = json!([{ "type": "and", "filters": [{ "id": "explicit.stat_681332047" }, { "id": "explicit.stat_2250533757" }] }]);
        let list = vec![wish("Emeralds for the Tabula", "jewel", q(json!({ "type": "Emerald", "stats": both }))),
            wish("Boots", "boots", q(json!({ "filters": { "type_filters": { "filters": { "category": { "option": "armour.boots" } } } } }))),
            wish("Anything", "any", q(json!({})))];
        assert!(!meets(&list[0].q[0], &gem, None, &HashMap::new()), "the whole search isn't met");
        assert_eq!(for_tab(&list, "Emeralds for the Tabula", &gem)["id"], "jewel");
        assert!(for_tab(&list, "Trade site", &gem).is_null(), "another tab");
        assert!(for_tab(&list, "Boots", &gem).is_null() && for_tab(&list, "Anything", &gem).is_null(), "another sort of item");
        let ruby = json!({ "name": "X", "typeLine": "Ruby", "baseType": "Ruby", "rarity": "Rare", "frameType": 2 });
        assert!(for_tab(&list, "Emeralds for the Tabula", &ruby).is_null(), "the search was changed in that tab");
        assert_eq!(for_tab(&list, "Boots", &wrath_tread())["id"], "boots");
    }

    #[test]
    fn a_listing_against_what_you_wear() {
        let it = wrath_tread();
        let text = filter_core::wealth::item_text(&it);
        let (class, _) = kind_of(&it, &text);
        let lines: Vec<String> = filter_core::trade::mods(&text).into_iter().map(|m| m.text).collect();
        let worn = Worn { character: "Ky".into(), at: 0, poe2: true, by_hand: true, pieces: vec![filter_core::worn::Piece {
            slot: "Boots".into(), rarity: "rare".into(), name: "Old Path".into(), base: "Dragonscale Boots".into(), class: "Boots".into(), icon: "old.png".into(),
            text: "Item Class: Boots\nRarity: Rare\nOld Path\nDragonscale Boots\n--------\nEvasion Rating: 200\n--------\nItem Level: 70\n--------\n+40 to maximum Life\n30% increased Movement Speed".into() }] };
        let mine = Mine { worn: Some(worn), gear: vec![], whose: "your", who: "Ky's gear".into(), source: "worn", at: None };
        let v = versus(&mine, &text, &class, &lines, &HashMap::new()).expect("boots go in the boots slot");
        assert_eq!(v["slot"], "Boots");
        assert_eq!(v["current"], "Old Path");
        let chips: Vec<&str> = v["rows"].as_array().unwrap().iter().map(|r| r["t"].as_str().unwrap()).collect();
        assert!(chips.contains(&"+38 Life") && chips.contains(&"+39% Fire res") && chips.contains(&"−5% Movement speed"), "{chips:?}");
        assert!(chips.iter().position(|c| c.starts_with('−')) > chips.iter().position(|c| c.starts_with('+')), "better first: {chips:?}");
        assert_eq!(v["down"], 1);
        // Nothing worn in that slot: no box.
        assert!(versus(&mine, &text, "Gloves", &lines, &HashMap::new()).is_none());
        assert_eq!(chip("Weapon DPS", 120.4), "+120 Weapon DPS");
        assert_eq!(chip("Crit chance", -0.5), "−0.5% Crit chance");
        assert_eq!(iso_secs("2026-12-15T10:20:30.000Z"), Some(1797330030));
        assert_eq!(iso_secs("1970-01-01T00:00:00Z"), Some(0));
    }

    /// For the stand-in trade page: answers for real listings against a real build's gear.
    /// TRADE_FETCH=<fetch answer .json> TRADE_POB=<pob.txt> TRADE_OUT=<file> cargo test -p poe-filter-editor --lib answers_for_the_test_page -- --ignored
    #[test]
    #[ignore]
    fn answers_for_the_test_page() {
        let fetch: Value = serde_json::from_str(&std::fs::read_to_string(std::env::var("TRADE_FETCH").unwrap()).unwrap()).unwrap();
        // TRADE_BOOTS=<an item's text>: worn boots, told by hand; else TRADE_POB=<a PoB code>'s gear.
        let mine = if let Ok(f) = std::env::var("TRADE_BOOTS") {
            let text = std::fs::read_to_string(f).unwrap();
            let mut w = Worn { character: "Test".into(), poe2: true, by_hand: true, ..Default::default() };
            w.wear(&text, "Boots", "Old Path", "Dragonscale Boots", "Rare", 0);
            Mine { worn: Some(w), gear: vec![], whose: "your", who: "Your gear: the pieces you told Lodestone about with Ctrl+D".into(), source: "worn", at: Some(0) }
        } else {
            let code = std::fs::read_to_string(std::env::var("TRADE_POB").unwrap()).unwrap();
            let (gear, b) = pob_gear(&code).expect("a PoB code with gear");
            Mine { worn: None, gear, whose: "your", who: format!("Your gear: {} level {}", b.class, b.level), source: "pob", at: None }
        };
        let wishes = vec![Wish { name: "Boots: life, speed, resistance".into(), id: "boots".into(), list: "ky".into(), art: None, icon: None,
            q: vec![json!({ "filters": { "type_filters": { "filters": { "category": { "option": "armour.boots" } } } },
                "stats": [{ "type": "and", "filters": [{ "id": "pseudo.pseudo_total_life", "value": { "min": 100 } }, { "id": "pseudo.pseudo_increased_movement_speed", "value": { "min": 30 } }] }] })] }];
        let a = answer_with(fetch["result"].as_array().unwrap(), &mine, &wishes, &HashMap::new(), true);
        println!("{}", serde_json::to_string_pretty(&a).unwrap());
        std::fs::write(std::env::var("TRADE_OUT").unwrap(), a.to_string()).unwrap();
    }

    #[test]
    fn what_a_listing_adds_up_to() {
        let of = |text: &str, l: &[&str]| sums(text, &l.iter().map(|s| s.to_string()).collect::<Vec<_>>()).iter().map(|v| format!("{} {}", v[1].as_str().unwrap(), v[0].as_str().unwrap())).collect::<Vec<_>>();
        let ring = ["+12% to Fire and Cold Resistances", "+30% to Lightning Resistance", "+7% to all Elemental Resistances", "+13% to Chaos Resistance", "+50 to maximum Life", "+22 to maximum Life", "+10 to all Attributes", "+15 to Strength", "14% increased Rarity of Items found"];
        assert_eq!(of("Rarity: Rare\nLoop\nRuby Ring", &ring), ["+72 total life", "+75% total elemental resistance", "+13% total chaos resistance", "+45 total attributes", "+14% item rarity"]);
        let s = sums("", &ring.map(String::from));
        assert_eq!((s[1][2].as_str().unwrap(), s[3][2].as_str().unwrap()), ("fire 19%, cold 19%, lightning 37%", "Strength 25, Dexterity 10, Intelligence 10"));
        assert_eq!(of("Rarity: Rare\nBoots\nX\n--------\nArmour: 120\nEnergy Shield: 40 (augmented)", &["+20 to maximum Energy Shield", "30% increased Movement Speed"]), ["120 Armour", "40 Energy Shield", "+30% movement speed"]);
        assert_eq!(of("Rarity: Rare\nMind Bane\nParrying Dagger\n--------\nPhysical Damage: 20-80\nElemental Damage: 5-15\nAttacks per Second: 2.00", &["21% increased Attack Speed"]), ["120 DPS", "100 physical DPS"]);
        assert_eq!(of("Rarity: Rare\nHonour Coil\nTopaz Ring", &["+162 to Evasion Rating"]), ["+162 total evasion"]);
        assert!(of("Rarity: Unique\nX", &["Historic"]).is_empty());
    }

    /// Dev check: SALES=<sales_poe2.json>, what each adds up to.
    #[test]
    #[ignore]
    fn real_items_added_up() {
        let all: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(std::env::var("SALES").unwrap()).unwrap()).unwrap();
        for s in all.iter().filter(|s| s["text"].as_str().is_some_and(|t| !t.is_empty())) {
            let text = s["text"].as_str().unwrap();
            let lines: Vec<String> = filter_core::trade::mods(text).into_iter().map(|m| m.text).collect();
            println!("## {} | {} || {}", s["name"], sums(text, &lines).iter().map(|v| format!("{} {} [{}]", v[1].as_str().unwrap(), v[0].as_str().unwrap(), v[2].as_str().unwrap())).collect::<Vec<_>>().join(", "), lines.join("; "));
        }
    }

    #[test]
    fn listing_buttons_are_kept_in_bounds() {
        assert!(may_open("https://poe2db.tw/us/Dragonscale_Boots") && may_open("https://www.poewiki.net/wiki/Seven-League_Step"));
        assert!(!may_open("https://evil.example/poe2db.tw") && !may_open("http://poe2db.tw/us/x") && !may_open("file:///C:/x"));
        let p = clean_pin(&json!({ "id": "abc", "name": "Wrath Tread", "url": "javascript:alert(1)", "art": "https://web.poecdn.com/x.png",
            "mods": ["+78 to maximum Life"], "extra": "dropped" })).unwrap();
        assert_eq!(p["url"], "", "only web links");
        assert_eq!(p["art"], "https://web.poecdn.com/x.png");
        assert!(p.get("extra").is_none());
        assert!(clean_pin(&json!({ "name": "no id" })).is_none());
    }

    #[test]
    fn saved_searches_follow_the_league() {
        let body = json!({ "query": { "type": "Dragonscale Boots" }, "sort": { "price": "asc" } });
        let old = search_link(true, "Rise of the Abyssal", Some("Conquerors of Wraeclast"), &body);
        assert!(old.starts_with("https://pathofexile2.com/trade/search/poe2/Conquerors%20of%20Wraeclast/"), "{old}");
        let std = search_link(true, "Standard", Some("Conquerors of Wraeclast"), &body);
        assert!(std.contains("/poe2/Standard/"), "{std}");
        let p1 = search_link(false, "Keepers", None, &body);
        assert!(p1.starts_with("https://www.pathofexile.com/trade/search/Keepers?q=%7B"), "{p1}");
        assert_eq!(search_id(&body), search_id(&json!({ "query": { "type": "Dragonscale Boots" } })), "the sort doesn't make it another search");
        assert_eq!(tab_key("webtool-trade"), Some(0));
        assert_eq!(tab_key("webtool-trade-t7"), Some(7));
        assert_eq!(tab_key("webtool-mobalytics"), None);
        assert!(clean_body(&json!({ "query": "nope" })).is_none());
        assert_eq!(clean_league(&json!("Conquerors of Wraeclast<script>")), "Conquerors of Wraeclastscript");
    }

    #[test]
    fn searches_get_names_in_words() {
        let words = |id: &str| match id {
            "explicit.stat_2250533757" => Some("#% increased Movement Speed".to_string()),
            "explicit.stat_3299347043" => Some("+# to maximum Life".to_string()),
            "explicit.stat_3372524247" => Some("+#% to Fire Resistance".to_string()),
            _ => None,
        };
        let boots = json!({ "query": { "filters": { "type_filters": { "filters": { "category": { "option": "armour.boots" } } } },
            "stats": [{ "type": "and", "filters": [{ "id": "explicit.stat_2250533757", "value": { "min": 25 } }, { "id": "explicit.stat_3299347043", "value": { "min": 70 } }] },
                      { "type": "not", "filters": [{ "id": "explicit.stat_3372524247" }] }] } });
        assert_eq!(label_with(&boots, words), "Boots · 25+% increased Movement Speed, 70+ to maximum Life, not +#% to Fire Resistance");
        let unique = json!({ "query": { "name": "Demon Road", "type": "Dragonscale Boots", "filters": { "type_filters": { "filters": { "rarity": { "option": "unique" } } } } } });
        assert_eq!(label_with(&unique, words), "Demon Road · Dragonscale Boots");
        assert_eq!(label_with(&json!({ "query": { "status": { "option": "online" } } }), words), "Any item");
        let many = json!({ "query": { "stats": [{ "type": "and", "filters": [{ "id": "explicit.stat_2250533757" }, { "id": "explicit.stat_3299347043" },
            { "id": "explicit.stat_3372524247" }, { "id": "explicit.stat_1" }, { "id": "explicit.stat_2", "disabled": true }] }] } });
        assert_eq!(label_with(&many, words), "#% increased Movement Speed, +# to maximum Life, +#% to Fire Resistance, 1 more");
    }

    #[test]
    fn the_script_only_runs_on_the_trade_sites() {
        assert!(SCRIPT.contains("pathofexile2?\\.com$"));
        assert!(SCRIPT.contains("window.__lodestone"));
    }
}
