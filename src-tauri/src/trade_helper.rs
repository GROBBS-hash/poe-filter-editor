//! Lodestone's trade helper (19 Dec 2026, plan in TRADE_HELPER_PLAN.md): the script put into every trade-site window
//! (`trade_helper.js`, before the page's own script) and the data Lodestone pushes into it after each page load. The
//! script only reads what the page itself fetched, so it never asks GGG for anything; the data is local (the hourly
//! poe.ninja file and the trade site's currency list, kept on disk).

use super::*;
use filter_core::prices::{price_of, unique_price, unit_item, PriceFile};
use serde_json::{json, Map, Value};
use std::collections::HashMap;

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
        "uniques": uniques,
    })
}

/// After a trade page loads: hands the script this game's data (in the background: the currency list may need
/// fetching once a day). PoE 2 is pathofexile2.com or pathofexile.com/trade2.
pub fn push(app: &AppHandle, w: &tauri::WebviewWindow, url: &tauri::Url) {
    let poe2 = url.host_str().is_some_and(|h| h.ends_with("pathofexile2.com")) || url.path().starts_with("/trade2");
    let (app, w) = (app.clone(), w.clone());
    std::thread::spawn(move || {
        let game = if poe2 { Game::Poe2 } else { Game::Poe1 };
        let state = app.state::<AppState>();
        let Ok(statics) = crate::trade_api::static_data(&state.data_dir, poe2) else { return };
        let icons = state.icons.lock().unwrap().get(&game).cloned().unwrap_or_default();
        let d = { let prices = state.prices.lock().unwrap(); let Some(file) = prices.get(&game) else { return }; data(file, &statics, &icons) };
        let _ = w.eval(&format!("window.__lodestone && window.__lodestone.set({d})"));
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

    #[test]
    fn the_script_only_runs_on_the_trade_sites() {
        assert!(SCRIPT.contains("pathofexile2?\\.com$"));
        assert!(SCRIPT.contains("window.__lodestone"));
    }
}
