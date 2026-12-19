//! Trade helper, step 7: search helpers on the trade page (TRADE_HELPER_PLAN.md).
//! - **Paste an item**: Ctrl+C an item in game, Ctrl+V on the trade page, and the page searches for it with the stats
//!   and minimums Ctrl+D would pick (`trade::setup` + `trade_query`, the same search as the price window).
//! - **Tiers on stat filters** (TierFill's main feature): the page asks for the tiers of each stat filter it shows
//!   ("+# to maximum Life" on body armour); they come from Lodestone's crafting data for both games
//!   (`craft::tier_lists`, `craft2::tier_lists`), and the page offers T1, T2… that fill in the minimum.
//! Both answer the page with `eval`, after the marks lock is let go (`trade_helper::handle`). No trade-site requests:
//! the search runs when the page loads it, as if he'd clicked Search.
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};
use tauri_plugin_clipboard_manager::ClipboardExt;

/// One of the page's step 7 events, after the lock: "paste" (item text from a paste), "paste_clip" (Ctrl+V outside a
/// text box: read the clipboard here) or "tiers".
pub(crate) fn on_event(app: &AppHandle, poe2: bool, label: &str, e: &Value) {
    match e["t"].as_str().unwrap_or("") {
        "paste" => paste(app, poe2, label, e["text"].as_str().map(|t| t.chars().take(20_000).collect())),
        "paste_clip" => paste(app, poe2, label, None),
        "tiers" => tiers(app, poe2, label, &e["ctx"], &e["stats"]),
        _ => {}
    }
}

fn run(app: &AppHandle, label: &str, js: &str) {
    if let Some(w) = app.get_webview_window(label) { let _ = w.eval(js); }
}

fn say(app: &AppHandle, label: &str, text: &str) {
    run(app, label, &format!("window.__lodestone && window.__lodestone.say({})", json!(text)));
}

/// Copied item text, as the game writes it.
fn looks_like_item(text: &str) -> bool {
    let t = text.trim_start();
    (t.starts_with("Item Class:") || t.starts_with("Rarity:")) && t.contains("--------")
}

fn paste(app: &AppHandle, poe2: bool, label: &str, text: Option<String>) {
    let text = text.unwrap_or_else(|| app.clipboard().read_text().unwrap_or_default());
    if !looks_like_item(&text) {
        say(app, label, "Nothing to search for: hold the mouse over an item in game, press Ctrl+C, then Ctrl+V here");
        return;
    }
    let dir = app.state::<crate::AppState>().data_dir.clone();
    let index = crate::trade_api::stats(&dir, poe2).unwrap_or_default();
    let Some(setup) = filter_core::trade::setup(&text, &index) else { say(app, label, "Couldn't read that item"); return };
    let q = crate::trade_api::for_game(poe2, &crate::trade_query(app, poe2, &setup));
    let it = &setup.item;
    let name = it.name.clone().filter(|n| !n.is_empty()).unwrap_or_else(|| it.base_type.clone());
    let picked = setup.filters.iter().filter(|f| f.enabled).count();
    let note = if picked > 0 { format!("Searching for {name}: {picked} of its stats, at least what yours rolled (as Ctrl+D would)") } else { format!("Searching for {name}") };
    run(app, label, &format!("window.__lodestone && window.__lodestone.go({q}, {})", json!(note)));
}

// ---------- tiers ----------

#[derive(Debug, Clone, Serialize, PartialEq)]
pub(crate) struct Tier {
    /// 1 is the best.
    t: u32,
    /// Item level it needs.
    lvl: u32,
    /// The search value of its lowest and highest roll (the average for "Adds # to #").
    min: f64,
    max: f64,
}

type Table = HashMap<String, Vec<Tier>>;

/// "(80-89)" -> "80" (`hi` false) or "89"; other text is kept.
fn ranged(text: &str, hi: bool) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(i) = rest.find('(') {
        out.push_str(&rest[..i]);
        let after = &rest[i + 1..];
        let Some(j) = after.find(')') else { out.push_str(&rest[i..]); return out };
        let inner = &after[..j];
        // The dash between the two numbers: not a minus sign at the start of either.
        let split = inner.char_indices().skip(1).find(|(k, c)| *c == '-' && inner[..*k].ends_with(|x: char| x.is_ascii_digit())).map(|(k, _)| k);
        match split.map(|k| (inner[..k].trim().parse::<f64>(), inner[k + 1..].trim().parse::<f64>())) {
            Some((Ok(a), Ok(b))) => out.push_str(&fmt(if hi { a.max(b) } else { a.min(b) })),
            _ => { out.push('('); out.push_str(inner); out.push(')'); }
        }
        rest = &after[j + 1..];
    }
    out.push_str(rest);
    out
}

fn fmt(v: f64) -> String { if v.fract() == 0.0 { format!("{}", v as i64) } else { format!("{v}") } }

/// A stat's words as the trade site lists them, made comparable: "+# to maximum Life", "(Local)" dropped.
pub(crate) fn norm(t: &str) -> String {
    let t = t.trim().to_lowercase();
    t.strip_suffix("(local)").map(|x| x.trim_end().to_string()).unwrap_or(t)
}

/// The value the trade site searches a line with ("Adds 10 to 20" -> 15).
fn value(line: &str) -> Option<(String, f64)> {
    let (t, vals) = filter_core::trade::template(line);
    let v = if vals.len() == 2 && t.to_lowercase().contains("# to #") { (vals[0] + vals[1]) / 2.0 } else { *vals.first()? };
    Some((norm(&t), v))
}

/// One base's mods as tier lists, keyed by the stat's words.
fn add_base(out: &mut Table, lists: Vec<(bool, Vec<(u32, u32, String)>)>) {
    for (_, tiers) in lists {
        if tiers.iter().any(|(_, _, t)| t.contains('\n')) { continue; } // two-stat mods: their tiers don't fit one filter
        let mut key = None;
        let mut rows = Vec::new();
        for (t, lvl, text) in &tiers {
            let (Some((k, lo)), Some((_, hi))) = (value(&ranged(text, false)), value(&ranged(text, true))) else { continue };
            if key.get_or_insert_with(|| k.clone()) != &k { continue; }
            rows.push(Tier { t: *t, lvl: *lvl, min: lo, max: hi });
        }
        let Some(k) = key else { continue };
        if rows.is_empty() { continue; }
        // The same stat from another base (or mod family): the longer list, else the one that rolls higher.
        let better = match out.get(&k) { None => true, Some(o) => rows.len() > o.len() || (rows.len() == o.len() && rows[0].max > o[0].max) };
        if better { out.insert(k, rows); }
    }
}

/// The trade site's category for a crafting-data class.
fn category_of(class: &str) -> Option<&'static str> {
    let k = class.replace([' ', '-'], "").to_lowercase();
    const EXTRA: &[(&str, &str)] = &[("abyssjewel", "jewel.abyss"), ("jewel", "jewel.base"), ("runedagger", "weapon.runedagger"),
        ("thrustingonehandsword", "weapon.onesword"), ("warstaff", "weapon.warstaff"), ("crestshield", "armour.crestshield"),
        ("towershield", "armour.towershield")];
    if let Some((_, c)) = EXTRA.iter().find(|(n, _)| *n == k) { return Some(c) }
    crate::trade_helper::KINDS.iter().find(|(_, w, c)| w.replace(' ', "").to_lowercase() == k || c.replace(' ', "").to_lowercase() == k).map(|(c, ..)| *c)
}

/// The category the page's "Item Category" box shows ("Body Armour", "Any Armour", "One Hand Sword").
fn category_named(words: &str) -> Option<String> {
    let w = words.trim().to_lowercase();
    if w.is_empty() || w == "any" { return None }
    if let Some(g) = w.strip_prefix("any ") {
        return ["armour", "weapon", "accessory", "jewel"].iter().find(|x| g.starts_with(*x)).map(|x| x.to_string());
    }
    let w = w.replace("one-handed", "one hand").replace("two-handed", "two hand");
    if w == "base jewel" { return Some("jewel.base".into()) }
    category_of(&w).or_else(|| category_of(w.trim_end_matches('s'))).map(String::from)
}

/// Bases whose tiers count for this page: the searched base, else every base of the category (a group like
/// "armour": every armour piece).
fn bases_for(poe2: bool, base: &str, category: &str) -> Vec<String> {
    let names = if poe2 { filter_core::craft2::base_names() } else { filter_core::craft::base_names() };
    let class = |b: &str| if poe2 { filter_core::craft2::base_class(b) } else { filter_core::craft::base_class(b) };
    if !base.is_empty() && names.iter().any(|n| n == base) { return vec![base.to_string()]; }
    if category.is_empty() { return vec![]; }
    names.into_iter().filter(|b| class(b).as_deref().and_then(category_of).is_some_and(|c| c == category || c.starts_with(&format!("{category}.")))).collect()
}

static TABLES: Mutex<Vec<((bool, String), Arc<Table>)>> = Mutex::new(Vec::new());

fn table(poe2: bool, base: &str, category: &str) -> Arc<Table> {
    let key = (poe2, format!("{base}|{category}"));
    if let Some((_, t)) = TABLES.lock().unwrap().iter().find(|(k, _)| *k == key) { return t.clone(); }
    let mut out = Table::new();
    for b in bases_for(poe2, base, category) {
        add_base(&mut out, if poe2 { filter_core::craft2::tier_lists(&b) } else { filter_core::craft::tier_lists(&b) });
    }
    let t = Arc::new(out);
    let mut all = TABLES.lock().unwrap();
    all.push((key, t.clone()));
    if all.len() > 40 { all.remove(0); }
    t
}

/// What the page knows: `catText` (the Item Category box now), `category` and `type` (the last search's).
fn resolve(ctx: &Value) -> (String, String) {
    let s = |k: &str| ctx[k].as_str().unwrap_or("").chars().take(120).collect::<String>();
    let base = s("type");
    let category = category_named(&s("catText")).or_else(|| Some(s("category")).filter(|c| !c.is_empty())).unwrap_or_default();
    (base, category)
}

fn tiers(app: &AppHandle, poe2: bool, label: &str, ctx: &Value, stats: &Value) {
    let (base, category) = resolve(ctx);
    let t = table(poe2, &base, &category);
    let mut out = serde_json::Map::new();
    for s in stats.as_array().into_iter().flatten().take(60) {
        let (kind, text) = (s["kind"].as_str().unwrap_or(""), s["text"].as_str().unwrap_or(""));
        // Tiers are for the item's own random mods: not implicits, enchants, crafted or pseudo totals.
        let rows = if ["explicit", "fractured", "desecrated", ""].contains(&kind) { t.get(&norm(text)).cloned().unwrap_or_default() } else { vec![] };
        out.insert(format!("{kind}|{text}"), json!(rows));
    }
    // In words, for the tier list's heading: the base, else "Body Armour", "any armour".
    let what = if !base.is_empty() && bases_for(poe2, &base, "").len() == 1 { base.clone() } else {
        crate::trade_helper::KINDS.iter().find(|(c, ..)| *c == category).map(|(_, w, _)| w.to_string())
            .or_else(|| (!category.is_empty() && !category.contains('.')).then(|| format!("any {category}")))
            .unwrap_or_else(|| category.replace("jewel.base", "jewels").replace("jewel.abyss", "abyss jewels"))
    };
    run(app, label, &format!("window.__lodestone && window.__lodestone.setTiers({}, {}, {})", ctx["key"], Value::Object(out), json!(what)));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranges_become_their_lowest_and_highest_roll() {
        assert_eq!(ranged("+(80-89) to maximum Life", false), "+80 to maximum Life");
        assert_eq!(ranged("+(80-89) to maximum Life", true), "+89 to maximum Life");
        assert_eq!(ranged("Adds (10-15) to (20-25) Physical Damage", false), "Adds 10 to 20 Physical Damage");
        assert_eq!(ranged("(-10--5)% to Cold Resistance", true), "-5% to Cold Resistance");
        assert_eq!(value("Adds 10 to 20 Physical Damage").unwrap().1, 15.0);
        assert_eq!(norm("#% increased Evasion Rating (Local)"), "#% increased evasion rating");
    }

    /// The answer the stand-in trade page (.local/trade-helper-test.html) uses: `cargo test ... tiers_for_the_test_page -- --ignored`.
    #[test]
    #[ignore]
    fn tiers_for_the_test_page() {
        let t = table(false, "", "armour.chest");
        let v = json!({ "explicit|+# to maximum Life": t.get("+# to maximum life"), "explicit|#% increased Evasion Rating (Local)": t.get("#% increased evasion rating"),
            "pseudo|+#% total to Fire Resistance": [] });
        std::fs::write("../.local/fixtures/tiers.json", v.to_string()).unwrap();
    }

    #[test]
    fn life_tiers_on_body_armour_and_rings() {
        let chest = table(false, "", "armour.chest");
        let life = chest.get("+# to maximum life").expect("life on body armour");
        assert_eq!(life[0].t, 1);
        assert!(life[0].min > life[1].min, "{life:?}");
        assert!(life.len() >= 10, "{}", life.len());
        let ring = table(false, "", "accessory.ring");
        let rl = ring.get("+# to maximum life").expect("life on rings");
        assert!(rl[0].max < life[0].max, "rings roll less life than body armour: {rl:?}");
        // A base the page searched for: only its own mods (evasion % on an evasion base, not armour %).
        let b = table(false, "Zodiac Leather", "");
        assert!(b.get("#% increased evasion rating").is_some(), "{:?}", b.keys().filter(|k| k.contains("evasion")).collect::<Vec<_>>());
        assert!(b.get("#% increased armour").is_none());
        // PoE 2 too.
        let p2 = table(true, "", "armour.boots");
        assert!(p2.get("#% increased movement speed").is_some(), "{:?}", p2.keys().take(20).collect::<Vec<_>>());
        assert_eq!(category_named("Body Armour").as_deref(), Some("armour.chest"));
        assert_eq!(category_named("Any Armour").as_deref(), Some("armour"));
        assert_eq!(category_named("Ring").as_deref(), Some("accessory.ring"));
        assert!(!table(false, "", "armour").is_empty());
    }
}
