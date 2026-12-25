//! Best gains first (15 Dec 2026, he picked option E from mockups/best-gains-first.html): "what do I do next for the
//! biggest gain for the least time or money". The page (src/BestGains.tsx) makes the list of changes (route steps,
//! gem links, wishlist gear); here Path of Building for PoE 2 scores them on his character, and the trade site gives
//! the cheapest listings of a wishlist item to try.

use crate::{trade_api, AppState};
use filter_core::prices::{chaos_per_unit, price_of};
use filter_core::profiles::Game;
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager};

/// What each change does to the build (`xml`: his character, PoB for PoE 2's XML). See pob_worker::gains.
#[tauri::command(async)]
pub fn pob2_gains(app: AppHandle, xml: String, changes: Value) -> Result<Value, String> {
    crate::pob_worker::gains(&app.state::<AppState>().data_dir, &xml, &changes)
}

/// Is Path of Building for PoE 2 installed? (The page says where to get it when not.)
#[tauri::command]
pub fn pob2_found() -> bool { crate::pob_worker::find_pob2().is_some() }

#[derive(Serialize)]
pub struct GainListing {
    /// The item as Path of Building reads it.
    text: String,
    name: String,
    amount: f64,
    currency: String,
    /// Its price in divines, when the currency's value is known.
    div: Option<f64>,
    mods: Vec<String>,
}

/// PoE 2 currency values in chaos (whichever game is showing).
fn rates_poe2(app: &AppHandle) -> std::collections::HashMap<String, f64> {
    let state = app.state::<AppState>();
    let prices = state.prices.lock().unwrap();
    let f = prices.get(&Game::Poe2);
    let k = f.map_or(1.0, chaos_per_unit);
    filter_core::trade::rates(|name| f.and_then(|f| price_of(f, None, name, "Currency")).map(|v| v * k))
}

/// The cheapest `n` (up to 10) PoE 2 listings for a wishlist item's search, cheapest first, as Path of Building items.
/// One search and one fetch, through the same rate limits as every trade search.
#[tauri::command(async)]
pub fn gain_listings(app: AppHandle, query: Value, league: String, n: Option<usize>) -> Result<Vec<GainListing>, String> {
    let mut q = query;
    if q.get("query").is_none() { q = serde_json::json!({ "query": q }); }
    q["sort"] = serde_json::json!({ "price": "asc" });
    if q["query"].get("status").is_none() { q["query"]["status"] = serde_json::json!({ "option": "securable" }); }
    let (id, ids, _) = trade_api::search(true, &league, &q)?;
    let take: Vec<String> = ids.into_iter().take(n.unwrap_or(5).min(10)).collect();
    let fetched = trade_api::fetch(true, &take, &id)?;
    let rates = rates_poe2(&app);
    let div = rates.get("divine").copied();
    let found = filter_core::trade::listings(&fetched, &rates);
    let items = fetched["result"].as_array().cloned().unwrap_or_default();
    Ok(items.iter().zip(found).filter_map(|(r, l)| {
        let item = &r["item"];
        let text = crate::pob_worker::listing_text(item)?;
        let name = [item["name"].as_str().unwrap_or(""), item["typeLine"].as_str().unwrap_or("")].iter().filter(|s| !s.is_empty()).cloned().collect::<Vec<_>>().join(" ");
        Some(GainListing { text, name, amount: l.amount, currency: l.currency.clone(), div: l.chaos.zip(div).map(|(c, d)| c / d), mods: l.mods.clone() })
    }).collect())
}

/// What a wishlist item really costs on the trade site now (17 Dec 2026: the wishlist's prices, written from poe.ninja,
/// were half the real ones; Tabula Rasa said ~70 ex, trade said 22 chaos = ~150 ex). All money in chaos of that game.
#[derive(Serialize)]
pub struct WishPrice {
    /// How many listings match.
    total: u64,
    /// The cheapest seller, and what it sells for (the 3rd cheapest seller, as Ctrl+D price checks count it).
    low: Option<f64>,
    typical: Option<f64>,
    /// Chaos per divine and per exalted, to show the price in the money the trade site uses.
    divine: Option<f64>,
    exalted: Option<f64>,
}

/// Currency values in chaos for one game.
pub(crate) fn rates_for(app: &AppHandle, poe2: bool) -> std::collections::HashMap<String, f64> {
    let state = app.state::<AppState>();
    let prices = state.prices.lock().unwrap();
    let f = prices.get(if poe2 { &Game::Poe2 } else { &Game::Poe1 });
    let k = f.map_or(1.0, chaos_per_unit);
    filter_core::trade::rates(|name| f.and_then(|f| price_of(f, None, name, "Currency")).map(|v| v * k))
}

/// One wishlist item's live price: one search and one fetch (or, for currency and soul cores, `ex`: one bulk exchange
/// search), only when the trade site's limits have room to spare for your own price checks (Ctrl+D); otherwise "busy"
/// and the page asks again later.
#[tauri::command(async)]
pub fn wish_price(app: AppHandle, query: Option<Value>, ex: Option<String>, name: Option<String>, league: String, poe2: bool) -> Result<WishPrice, String> {
    // PoE 2: bought on the game's own Currency Exchange, whose price poe.ninja has (no trade search used).
    if let Some(p) = name.filter(|_| poe2 && ex.is_some()).and_then(|n| in_game_price(&app, &n)) { return Ok(p); }
    if let Some(want) = ex { return wish_bulk_price(&app, &want, &league, poe2); }
    if !trade_api::has_half("search") || !trade_api::has_half("fetch") { return Err("busy".into()); }
    let mut q = query.ok_or("Nothing to search for")?;
    if q.get("query").is_none() { q = serde_json::json!({ "query": q }); }
    q["sort"] = serde_json::json!({ "price": "asc" });
    if q["query"].get("status").is_none() { q["query"]["status"] = serde_json::json!({ "option": "securable" }); }
    let (id, ids, total) = trade_api::search(poe2, &league, &q)?;
    let take: Vec<String> = ids.into_iter().take(10).collect();
    let rates = rates_for(&app, poe2);
    let found = if take.is_empty() { Vec::new() } else { filter_core::trade::listings(&trade_api::fetch(poe2, &take, &id)?, &rates) };
    let s = filter_core::trade::summary(&found);
    Ok(WishPrice { total, low: s.map(|x| x.0), typical: s.map(|x| x.1), divine: rates.get("divine").copied(), exalted: rates.get("exalted").copied() })
}

/// Currency, soul cores and other things sold in bulk (17 Dec 2026, "do the soul cores and currency prices too"): the
/// same bulk exchange search as the Buy button (people online selling it for exalted, chaos or divines; chaos or divines in
/// PoE 1), each seller counted once at their cheapest, and the 3rd cheapest seller is what it sells for.
fn in_game_price(app: &AppHandle, name: &str) -> Option<WishPrice> {
    let each = {
        let st = app.state::<AppState>();
        let prices = st.prices.lock().unwrap();
        let f = prices.get(&Game::Poe2)?;
        price_of(f, None, name, "Currency")? * chaos_per_unit(f)
    };
    let rates = rates_for(app, true);
    Some(WishPrice { total: 1, low: Some(each), typical: Some(each), divine: rates.get("divine").copied(), exalted: rates.get("exalted").copied() })
}

fn wish_bulk_price(app: &AppHandle, want: &str, league: &str, poe2: bool) -> Result<WishPrice, String> {
    if !trade_api::has_half("exchange") { return Err("busy".into()); }
    let have: &[&str] = if poe2 { &["exalted", "chaos", "divine"] } else { &["chaos", "divine"] };
    let q = serde_json::json!({ "query": { "status": { "option": "online" }, "have": have, "want": [want] }, "sort": { "have": "asc" }, "engine": "new" });
    let (_, v) = trade_api::exchange(poe2, league, &q)?;
    let rates = rates_for(app, poe2);
    let mut by_seller: Vec<(String, f64)> = Vec::new();
    for o in filter_core::trade::offers(&v) {
        let Some(c) = rates.get(&o.pay_currency).map(|r| r * o.each) else { continue };
        match by_seller.iter_mut().find(|(a, _)| *a == o.account) {
            Some(s) => if c < s.1 { s.1 = c },
            None => by_seller.push((o.account.clone(), c)),
        }
    }
    let mut each: Vec<f64> = by_seller.into_iter().map(|(_, c)| c).collect();
    each.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let typical = if each.len() >= 5 { Some(each[2]) } else { each.get(each.len() / 2).copied() };
    Ok(WishPrice { total: v["total"].as_u64().unwrap_or(each.len() as u64), low: each.first().copied(), typical,
        divine: rates.get("divine").copied(), exalted: rates.get("exalted").copied() })
}
