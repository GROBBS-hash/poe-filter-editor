//! Currency Exchange "Convert" (17 Dec 2026, idea from Arbiter): GGG's public hourly digest of the in-game Currency
//! Exchange (no login), the last three published hours added up, and the best routes from one currency to another
//! (core `exchange`). Each hour is 1–3 MB for every league and never changes, so only this league's markets are kept
//! on disk, two days.

use super::*;
use filter_core::exchange::{self, Market, Route};
use std::time::Duration;

/// This league's markets, the newest hour in them, how many hours, and when that was put together.
static CACHE: Mutex<Option<(bool, String, i64, usize, Vec<Market>, i64)>> = Mutex::new(None);

fn unix() -> i64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) }

/// One hour's markets for this league: from disk, or downloaded (None when GGG hasn't published that hour yet).
fn hour(app: &AppHandle, poe2: bool, league: &str, h: i64) -> Result<Option<Vec<Market>>, String> {
    let dir = app.state::<AppState>().data_dir.join("exchange").join(if poe2 { "poe2" } else { "poe1" });
    let slug: String = league.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
    let file = dir.join(format!("{h}-{slug}.json"));
    if let Ok(s) = std::fs::read_to_string(&file) {
        if let Ok(m) = serde_json::from_str::<Vec<Market>>(&s) { return Ok(Some(m)); }
    }
    let url = if poe2 { format!("https://web.poecdn.com/api/currency-exchange/poe2/{h}") } else { format!("https://web.poecdn.com/api/currency-exchange/{h}") };
    let v: serde_json::Value = match ureq::get(&url).set("User-Agent", trade_api::UA).timeout(Duration::from_secs(30)).call() {
        Ok(r) => r.into_json().map_err(|e| format!("The exchange figures came back unreadable: {e}"))?,
        Err(ureq::Error::Status(404, _)) => return Ok(None),
        Err(e) => return Err(format!("Couldn't get the exchange figures: {e}")),
    };
    let m = exchange::markets(&v, league, poe2);
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::fs::write(&file, serde_json::to_string(&m).unwrap_or_default());
    // Two days is plenty.
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            let old = e.file_name().to_string_lossy().split('-').next().and_then(|x| x.parse::<i64>().ok()).is_some_and(|t| t < h - 48 * 3600);
            if old { let _ = std::fs::remove_file(e.path()); }
        }
    }
    Ok(Some(m))
}

/// The last three published hours, added up (kept for 10 minutes between looks).
fn recent(app: &AppHandle) -> Result<(Vec<Market>, i64, usize), String> {
    let (poe2, league) = trade_league(app);
    if let Some((g, l, newest, n, m, at)) = CACHE.lock().unwrap().as_ref() {
        if *g == poe2 && *l == league && unix() - at < 600 { return Ok((m.clone(), *newest, *n)); }
    }
    let now = unix() / 3600 * 3600;
    let (mut hours, mut newest) = (Vec::new(), 0);
    for back in 1..=7 {
        let h = now - back * 3600;
        if let Some(m) = hour(app, poe2, &league, h)? {
            if newest == 0 { newest = h; }
            if !m.is_empty() { hours.push(m); }
        }
        if hours.len() >= 3 { break; }
    }
    if hours.is_empty() { return Err(format!("No Currency Exchange figures for {league} yet")); }
    let m = exchange::combine(&hours);
    *CACHE.lock().unwrap() = Some((poe2, league, newest, hours.len(), m.clone(), unix()));
    Ok((m, newest, hours.len()))
}

/// Chaos each, from the active game's poe.ninja file.
fn values(app: &AppHandle) -> std::collections::HashMap<String, f64> {
    let state = app.state::<AppState>();
    let game = active_game(&state);
    let prices = state.prices.lock().unwrap();
    let Some(f) = prices.get(&game) else { return Default::default() };
    let k = filter_core::prices::chaos_per_unit(f);
    let mut out: std::collections::HashMap<String, f64> = Default::default();
    for i in f.items.iter().filter(|i| !i.cat.starts_with("Unique") && i.cat != "SkillGem") {
        let e = out.entry(i.name.clone()).or_insert(0.0);
        *e = e.max(i.value * k);
    }
    out.insert("Chaos Orb".into(), 1.0);
    out
}

#[derive(Serialize)]
pub struct ExchangeItems { names: Vec<String>, newest: i64, hours: usize }

/// The Convert pickers: everything traded on the exchange lately, busiest first.
#[tauri::command(async)]
pub fn exchange_items(app: AppHandle) -> Result<ExchangeItems, String> {
    let (m, newest, hours) = recent(&app)?;
    let v = values(&app);
    Ok(ExchangeItems { names: exchange::busiest(&m, &|n| v.get(n).copied()), newest, hours })
}

#[derive(Serialize)]
pub struct Converted { direct: Option<Route>, routes: Vec<Route>, hubs: Vec<String>, newest: i64, hours: usize }

/// The best ways to turn `amount` of `from` into `to`: straight, or through the busiest currencies.
#[tauri::command(async)]
pub fn exchange_convert(app: AppHandle, from: String, to: String, amount: f64) -> Result<Converted, String> {
    if from == to { return Err("Pick two different currencies".into()); }
    let (m, newest, hours) = recent(&app)?;
    let v = values(&app);
    let value = |n: &str| v.get(n).copied();
    let div = value("Divine Orb").unwrap_or(150.0);
    let hubs = exchange::hubs(&m, &value, div, 3);
    let (direct, routes) = exchange::routes(&m, &from, &to, amount.max(0.0), &value, div * 0.5, &hubs, 5);
    Ok(Converted { direct, routes, hubs, newest, hours })
}
