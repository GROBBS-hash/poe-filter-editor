//! PoE 2 "your items for sale" (7 Dec, he asked, after poe2stash): the website login can't read PoE 2 stashes, but the
//! PoE 2 trade site lists everything you have up for sale under your account name, no login needed. This searches it
//! (100 results a search, so it pages up by price when there are more), fetches the listings, and puts poe.ninja's
//! price next to your asking price. Only listed items: unpriced and private tabs stay out of sight.

use super::*;
use serde_json::{json, Value};

/// Searches at most this many times per read (the trade site allows ~15 a minute; Ctrl+D shares it).
const MAX_SEARCHES: usize = 16;
/// Results the trade site returns per search.
const PAGE: u64 = 100;

#[derive(Serialize, serde::Deserialize, Clone, Default)]
#[serde(default)]
pub struct ListedItem {
    pub name: String,
    pub tab: String,
    pub icon: String,
    pub stack: u32,
    /// "Rare", "Unique", "Currency"…
    pub kind: String,
    /// poe.ninja's price for the stack, in chaos (the app's money; shown as exalted in PoE 2), when it has one.
    pub market: Option<f64>,
    /// Your asking price as listed, and the same in chaos.
    pub amount: f64,
    pub currency: String,
    pub asking: Option<f64>,
    pub instant: bool,
    /// Where it is in the tab and how big (23 Dec, for repricing a shop tab), and when it was listed or last priced.
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
    pub indexed: String,
    pub id: String,
    /// As the game writes it, rolls with their ranges: to see what others ask for one like it (Unsold, 23 Dec).
    pub text: String,
}

#[derive(Serialize, serde::Deserialize, Clone, Default)]
#[serde(default)]
pub struct Listed {
    pub time: u64,
    pub league: String,
    pub account: String,
    /// How many the trade site has, and how many were read (fewer when it couldn't split them finely enough).
    pub total: u64,
    pub items: Vec<ListedItem>,
}

fn path(app: &AppHandle) -> PathBuf { crate::game_dir(&app.state::<AppState>()).join("listed.json") }

fn now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }

/// Ways to split a pile of listings that all share one price (his "~price 15 exalted" tab had 156).
const KINDS: [(&str, &str); 6] = [("rarity", "normal"), ("rarity", "magic"), ("rarity", "rare"), ("rarity", "unique"),
    ("category", "gem"), ("category", "currency")];

/// The search: everything this account lists, in a price range (exalted equivalent; None = open), of one kind.
pub fn query(account: &str, min: Option<f64>, max: Option<f64>, kind: Option<(&str, &str)>) -> Value {
    let mut q = json!({ "query": { "status": { "option": "any" },
        "filters": { "trade_filters": { "filters": { "account": { "input": account } } } } }, "sort": { "price": "asc" } });
    if min.is_some() || max.is_some() {
        let mut p = json!({});
        if let Some(m) = min { p["min"] = json!(round(m)); }
        if let Some(m) = max { p["max"] = json!(round(m)); }
        q["query"]["filters"]["trade_filters"]["filters"]["price"] = p;
    }
    if let Some((f, o)) = kind { q["query"]["filters"]["type_filters"] = json!({ "filters": { f: { "option": o } } }); }
    q
}

/// Runs a trade-site request, waiting out its limit instead of failing (a read is many requests), and letting your
/// own Ctrl+D checks go first. Gives up after about two minutes on one request.
fn patient<T>(mut f: impl FnMut() -> Result<T, String>) -> Result<T, String> {
    for _ in 0..12 {
        let manual = crate::LAST_MANUAL.lock().unwrap().map(|t| t.elapsed() < Duration::from_secs(20)).unwrap_or(false);
        if manual { thread::sleep(Duration::from_secs(5)); continue; }
        match f() {
            Err(e) if e.contains("try again in") => {
                let secs: u64 = e.rsplit("try again in ").next().and_then(|x| x.trim_end_matches('s').parse().ok()).unwrap_or(10);
                thread::sleep(Duration::from_secs(secs.clamp(1, 60) + 1));
            }
            r => return r,
        }
    }
    Err("The trade site is busy: try again in a few minutes".into())
}

fn round(x: f64) -> f64 { (x * 100.0).round() / 100.0 }

/// Reads your listings' ids. A search gives the cheapest 100, so it pages up by price: the next search starts at the
/// 100th's price. When 100+ share one price, that price is read again split by rarity and kind. `to_ex` turns a
/// listed price into exalted (the trade site's price filter is in exalted equivalent).
fn read_ids(poe2: bool, league: &str, account: &str, to_ex: &dyn Fn(f64, &str) -> Option<f64>, progress: &dyn Fn(String))
    -> Result<(u64, Vec<(String, Vec<String>)>), String> {
    let mut out: Vec<(String, Vec<String>)> = Vec::new();
    let search = |min: Option<f64>, max: Option<f64>, kind| patient(|| trade_api::search(poe2, league, &query(account, min, max, kind)));
    let (mut id, mut ids, total) = search(None, None, None)?;
    let mut searches = 1;
    let mut lo: Option<f64> = None;
    loop {
        let full = ids.len() as u64 >= PAGE;
        if !full { out.push((id, ids)); break; }
        // The cheapest and the 100th listing's prices.
        let v = patient(|| trade_api::fetch(poe2, &[ids[0].clone(), ids[ids.len() - 1].clone()], &id))?;
        let price = |want: &str| v["result"].as_array().into_iter().flatten().find(|r| r["id"] == want)
            .and_then(|r| Some((r["listing"]["price"]["amount"].as_f64()?, r["listing"]["price"]["currency"].as_str()?.to_string())));
        let (first, last) = (price(&ids[0]), price(&ids[ids.len() - 1]));
        out.push((id, ids));
        let Some((amount, ref cur)) = last else { break };
        let Some(ex) = to_ex(amount, cur) else { break };
        let next = if first == last {
            // 100+ at one price: read that price by kind, then go on above it.
            for kind in KINDS {
                if searches >= MAX_SEARCHES { break; }
                progress(format!("Reading your listings ({} so far)", out.iter().map(|o| o.1.len()).sum::<usize>()));
                let (pid, pids, _) = if cur == "exalted" { search(Some(amount), Some(amount), Some(kind)) } else {
                    let q = query(account, None, None, Some(kind));
                    let mut q = q; q["query"]["filters"]["trade_filters"]["filters"]["price"] = json!({ "option": cur, "min": amount, "max": amount });
                    patient(|| trade_api::search(poe2, league, &q))
                }?;
                searches += 1;
                out.push((pid, pids));
            }
            if cur == "exalted" { amount + 0.01 } else { ex * 1.05 }
        } else if cur == "exalted" { amount } else { ex * 0.95 };
        // Not moving up (prices in another currency, rounding): stop rather than read the same page again.
        if lo.is_some_and(|l| next <= l) || searches >= MAX_SEARCHES { break; }
        lo = Some(next);
        progress(format!("Reading your listings ({} so far)", out.iter().map(|o| o.1.len()).sum::<usize>()));
        (id, ids, _) = search(lo, None, None)?;
        searches += 1;
    }
    Ok((total, out))
}

/// A listing as the stash scan's item, priced with poe.ninja.
fn to_item(r: &Value, rates: &std::collections::HashMap<String, f64>, look: filter_core::wealth::Lookup) -> Option<ListedItem> {
    let l = &r["listing"];
    let mut it = r["item"].clone();
    let tab = l["stash"]["name"].as_str().unwrap_or("").to_string();
    it["x"] = l["stash"]["x"].clone();
    it["y"] = l["stash"]["y"].clone();
    let amount = l["price"]["amount"].as_f64()?;
    let currency = l["price"]["currency"].as_str()?.to_string();
    let valued = filter_core::wealth::value_tab(&json!([it]), &tab, look).into_iter().next();
    let name = it["name"].as_str().filter(|n| !n.is_empty()).map(|n| format!("{n} {}", it["typeLine"].as_str().unwrap_or("")))
        .unwrap_or_else(|| it["typeLine"].as_str().unwrap_or("").to_string());
    Some(ListedItem {
        name: valued.as_ref().map(|v| v.name.clone()).unwrap_or(name),
        tab, icon: it["icon"].as_str().unwrap_or("").to_string(),
        stack: it["stackSize"].as_u64().unwrap_or(1).max(1) as u32,
        kind: it["rarity"].as_str().unwrap_or("").to_string(),
        market: valued.map(|v| v.value),
        asking: rates.get(&currency).map(|r| r * amount),
        instant: l.get("fee").is_some(),
        amount, currency,
        x: l["stash"]["x"].as_u64().unwrap_or(0) as u32, y: l["stash"]["y"].as_u64().unwrap_or(0) as u32,
        w: r["item"]["w"].as_u64().unwrap_or(1) as u32, h: r["item"]["h"].as_u64().unwrap_or(1) as u32,
        indexed: l["indexed"].as_str().unwrap_or("").to_string(), id: r["id"].as_str().unwrap_or("").to_string(),
        text: if ["Unique", "Rare", "Magic"].iter().any(|k| r["item"]["rarity"] == *k) { trade_buy::ranged_text(&r["item"]) } else { String::new() },
    })
}

/// Reads and prices everything you list on the PoE 2 trade site (Stash worth in PoE 2).
#[tauri::command]
pub async fn poe2_listed_read(app: AppHandle) -> Result<Listed, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (poe2, league) = trade_league(&app);
        if !poe2 { return Err("This is for PoE 2: in PoE 1, Stash worth reads your whole stash".into()); }
        let state = app.state::<AppState>();
        if !state.prices.lock().unwrap().contains_key(&Game::Poe2) {
            return Err("PoE 2 prices haven't loaded yet, so the league isn't known: try again in a minute".into());
        }
        let account = state.store.lock().unwrap().settings.poe_account.trim().to_string();
        if account.is_empty() { return Err("Log in with pathofexile.com first (your account name says whose listings to read)".into()); }
        let tell = |s: String| { let _ = app.emit("wealth-progress", (0usize, 1usize, s)); };
        let rates = currency_rates(&app);
        let ex = rates.get("exalted").copied().unwrap_or(0.0);
        let to_ex = |amount: f64, cur: &str| (ex > 0.0).then(|| rates.get(cur).map(|r| r * amount / ex)).flatten();
        let (total, pages) = read_ids(poe2, &league, &account, &to_ex, &tell)?;
        // Each id once (price ranges overlap at their edges).
        let mut seen = std::collections::HashSet::new();
        let pages: Vec<(String, Vec<String>)> = pages.into_iter()
            .map(|(id, ids)| (id, ids.into_iter().filter(|i| seen.insert(i.clone())).collect())).collect();
        let n: usize = pages.iter().map(|p| p.1.len()).sum();
        let mut items = Vec::new();
        let mut done = 0;
        for (id, ids) in &pages {
            for chunk in ids.chunks(10) {
                let _ = app.emit("wealth-progress", (done, n, "Reading your listings".to_string()));
                let v = patient(|| trade_api::fetch(poe2, chunk, id))?;
                let got: Vec<ListedItem> = crate::wealth_app::with_lookup(&app, |look|
                    v["result"].as_array().into_iter().flatten().filter_map(|r| to_item(r, &rates, look)).collect()).unwrap_or_default();
                items.extend(got);
                done += chunk.len();
            }
        }
        let _ = app.emit("wealth-progress", (n, n, String::new()));
        items.sort_by(|a, b| b.market.or(b.asking).unwrap_or(0.0).total_cmp(&a.market.or(a.asking).unwrap_or(0.0)));
        let out = Listed { time: now(), league, account, total, items };
        let _ = filter_core::keep::save(&path(&app), &out, false);
        Ok(out)
    }).await.map_err(err)?
}

/// The last read (None before the first, or in PoE 1).
#[tauri::command]
pub fn poe2_listed_get(app: AppHandle) -> Option<Listed> {
    let (poe2, league) = trade_league(&app);
    if !poe2 { return None; }
    filter_core::keep::load::<Listed>(&path(&app)).filter(|l| l.league == league)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn searches_and_splits() {
        let q = query("Someone#1234", None, None, None);
        assert_eq!(q["query"]["filters"]["trade_filters"]["filters"]["account"]["input"], "Someone#1234");
        assert!(q["query"]["filters"]["trade_filters"]["filters"]["price"].is_null());
        assert!(q["query"]["filters"]["type_filters"].is_null());
        let q = query("A#1", Some(3.0), Some(9.333), Some(("rarity", "rare")));
        assert_eq!(q["query"]["filters"]["trade_filters"]["filters"]["price"], json!({ "min": 3.0, "max": 9.33 }));
        assert_eq!(q["query"]["filters"]["type_filters"]["filters"]["rarity"]["option"], "rare");
    }

    /// Live, on request: POE_ACCOUNT=Name#1234 cargo test -p poe-filter-editor --lib live_listed -- --ignored --nocapture
    #[test]
    #[ignore]
    fn live_listed() {
        let account = std::env::var("POE_ACCOUNT").expect("POE_ACCOUNT");
        let league = std::env::var("POE_LEAGUE").unwrap_or_else(|_| "Runes of Aldur".into());
        let to_ex = |a: f64, c: &str| match c { "exalted" => Some(a), "divine" => Some(a * 500.0), "chaos" => Some(a / 10.0), _ => None };
        let (total, pages) = read_ids(true, &league, &account, &to_ex, &|s| println!("{s}")).unwrap();
        let mut seen = std::collections::HashSet::new();
        let ids: Vec<(String, String)> = pages.iter().flat_map(|(id, ids)| ids.iter().map(move |i| (id.clone(), i.clone())))
            .filter(|(_, i)| seen.insert(i.clone())).collect();
        println!("total {total}, searches {}, ids read {}", pages.len(), ids.len());
        let (qid, first) = (&ids[0].0, ids.iter().take(10).map(|x| x.1.clone()).collect::<Vec<_>>());
        let v = patient(|| trade_api::fetch(true, &first, qid)).unwrap();
        let rates = std::collections::HashMap::from([("exalted".to_string(), 1.0 / 92.7), ("divine".to_string(), 492.0 / 92.7)]);
        let look = |_: Option<&str>, _: &str, _: &str| None;
        let items: Vec<ListedItem> = v["result"].as_array().unwrap().iter().filter_map(|r| to_item(r, &rates, &look)).collect();
        for it in &items { println!("{} | {} | {} {} | asking {:?}c", it.name, it.tab, it.amount, it.currency, it.asking); }
        assert!(total == 0 || !items.is_empty());
    }
}
