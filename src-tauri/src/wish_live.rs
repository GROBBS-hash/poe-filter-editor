//! Live searches from the wishlist (23 Dec 2026, he asked by voice: "build a wish list where you can like live search for
//! a mage blood or a headhunter or whatever you want"): an item, the most you'd pay, and a box over the game with a sound
//! when one is listed for that or less.
//!
//! They share the live-search loop with the saved searches (lib.rs `start_live_searches`): the first three of all of
//! them get the trade site's own feed (instant with the login, else every 90 seconds); any more take turns, one of them
//! every 90 seconds, because the site allows about 600 searches in 6 hours and Ctrl+D needs most of those.

use super::*;
use serde::Deserialize;
use serde_json::{json, Value};

/// How many get a feed (or a check every 90 seconds) of their own.
pub const FIRST: usize = 3;
const MOST: usize = 12;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct WishLive {
    pub id: u64,
    /// "listId|itemId" on the wishlist.
    pub key: String,
    pub name: String,
    /// The Buy button's search: { query, sort }.
    pub query: Value,
    /// The most to pay.
    pub n: f64,
    pub cur: String,
}

/// What the live loop looks after: a saved search of the price window, or a wishlist item.
#[derive(Clone)]
pub enum Ask { Saved(filter_core::trade::TradeSetup), Wish(WishLive) }
#[derive(Clone)]
pub struct Live { pub id: u64, pub name: String, pub ask: Ask }

type Rates = std::collections::HashMap<String, f64>;

impl WishLive {
    /// The search with the price in it. A little over (15%): the site turns prices into exalted (PoE 1: chaos) its own
    /// way, and a feed keeps the search it started with; `fits` then holds each listing to the real limit.
    fn search(&self, poe2: bool, rates: &Rates) -> Value {
        let mut q = self.query.clone();
        let unit = if poe2 { rates.get("exalted").copied() } else { Some(1.0) };
        q["query"]["filters"]["trade_filters"]["filters"]["price"] = match (rates.get(&self.cur), unit) {
            (Some(c), Some(u)) if u > 0.0 => json!({ "max": (self.n * c / u * 1.15).ceil() }),
            _ => json!({ "option": self.cur, "max": self.n }),
        };
        q["sort"] = json!({ "price": "asc" });
        if q["query"].get("status").is_none() { q["query"]["status"] = json!({ "option": "securable" }); }
        q
    }
    fn fits(&self, l: &filter_core::trade::Listing, rates: &Rates) -> bool {
        if l.currency == self.cur { return l.amount <= self.n; }
        match (l.chaos, rates.get(&self.cur)) { (Some(c), Some(r)) => c <= self.n * r * 1.001, _ => false }
    }
}

impl Live {
    pub fn query(&self, app: &AppHandle, poe2: bool) -> Value {
        match &self.ask { Ask::Saved(s) => trade_query(app, poe2, s), Ask::Wish(w) => w.search(poe2, &currency_rates(app)) }
    }
    /// Changes when the search does, so its feed starts again.
    pub fn mark(&self) -> String {
        match &self.ask { Ask::Saved(s) => serde_json::to_string(s).unwrap_or_default(), Ask::Wish(w) => format!("{}|{}|{}", w.query, w.n, w.cur) }
    }
    /// New listings, as the site sent them: the box over the game.
    pub fn show(&self, app: &AppHandle, poe2: bool, url: &str, fetched: &[Value]) {
        let rates = currency_rates(app);
        match &self.ask {
            Ask::Saved(_) => {
                let listings: Vec<_> = fetched.iter().flat_map(|f| filter_core::trade::listings(f, &rates)).collect();
                if listings.is_empty() { return; }
                let Some(w) = app.get_webview_window("trades") else { return };
                let _ = w.emit("live-hit", LiveHit { search: self.name.clone(), listings, url: url.to_string() });
                if !w.is_visible().unwrap_or(false) { win_place::show_over_game(app, &w); }
            }
            Ask::Wish(wish) => {
                let new = wanted(wish, fetched, &rates);
                if !new.is_empty() { trade_helper::alert_wish(app, poe2, &format!("{} for {} {} or less", wish.name, wish.n, wish.cur), url, &new); }
            }
        }
    }
}

/// The listings at his price or under, with what the box shows of each.
fn wanted(w: &WishLive, fetched: &[Value], rates: &Rates) -> Vec<(Value, Value)> {
    fetched.iter().flat_map(|f| f["result"].as_array().into_iter().flatten()).filter(|r| {
        filter_core::trade::listings(&json!({ "result": [r] }), rates).first().is_some_and(|l| w.fits(l, rates))
    }).map(|r| {
        let it = &r["item"];
        let base = it["baseType"].as_str().or(it["typeLine"].as_str()).unwrap_or("");
        let name = it["name"].as_str().filter(|n| !n.is_empty()).unwrap_or(base);
        (json!({ "id": r["id"], "name": name, "base": base, "art": it["icon"] }), r.clone())
    }).collect()
}

static LOCK: Mutex<()> = Mutex::new(());
fn path(st: &AppState) -> PathBuf { game_dir(st).join("wish_live.json") }
fn read(st: &AppState) -> Vec<WishLive> { filter_core::keep::load(&path(st)).unwrap_or_default() }

/// Everything live now, the price window's saved searches first.
pub fn all(st: &AppState) -> Vec<Live> {
    let mut v: Vec<Live> = st.saved.lock().unwrap().list.iter().filter(|s| s.live)
        .map(|s| Live { id: s.id, name: s.name.clone(), ask: Ask::Saved(s.setup.clone()) }).collect();
    v.extend(read(st).into_iter().map(|w| Live { id: w.id, name: w.name.clone(), ask: Ask::Wish(w) }));
    v
}

#[derive(Serialize)]
pub struct Shown { key: String, name: String, n: f64, cur: String, query: Value,
    /// "instant", "often" (every 90 seconds) or "turns" (one of these every 90 seconds).
    how: &'static str }

#[tauri::command]
pub fn wish_live_get(state: State<AppState>) -> Vec<Shown> {
    all(&state).into_iter().enumerate().filter_map(|(i, l)| {
        let Ask::Wish(w) = l.ask else { return None };
        let how = if live_feed::is_open(w.id) { "instant" } else if i < FIRST { "often" } else { "turns" };
        Some(Shown { key: w.key, name: w.name, n: w.n, cur: w.cur, query: w.query, how })
    }).collect()
}

/// Puts one in the list, or changes its price or search (keeping its place).
fn put(list: &mut Vec<WishLive>, key: String, name: String, query: Value, n: f64, cur: String) -> Result<(), String> {
    if !(n > 0.0 && n.is_finite()) || !["chaos", "exalted", "divine"].contains(&cur.as_str()) { return Err("Say the most you'd pay first".into()); }
    if !query["query"].is_object() { return Err("There's no search for this one".into()); }
    if let Some(w) = list.iter_mut().find(|w| w.key == key) { (w.name, w.query, w.n, w.cur) = (name, query, n, cur); return Ok(()); }
    if list.len() >= MOST { return Err(format!("{MOST} at once is the most: turn one off first")); }
    // Far from the saved searches' own numbers: they share what has been seen.
    let id = list.iter().map(|w| w.id).max().unwrap_or(1_000_000) + 1;
    list.push(WishLive { id, key, name, query, n, cur });
    Ok(())
}

#[tauri::command]
pub fn wish_live_set(state: State<AppState>, poe2: bool, key: String, name: String, query: Value, n: f64, cur: String) -> Result<Vec<Shown>, String> {
    if poe2 != (active_game(&state) == Game::Poe2) { return Err("Lodestone is in the other game now".into()); }
    {
        let _l = LOCK.lock().unwrap();
        let mut list = read(&state);
        put(&mut list, key, name, query, n, cur)?;
        filter_core::keep::save(&path(&state), &list, true).map_err(err)?;
    }
    Ok(wish_live_get(state))
}

#[tauri::command]
pub fn wish_live_off(state: State<AppState>, poe2: bool, keys: Vec<String>) -> Result<Vec<Shown>, String> {
    if poe2 == (active_game(&state) == Game::Poe2) {
        let _l = LOCK.lock().unwrap();
        let (gone, list): (Vec<_>, Vec<_>) = read(&state).into_iter().partition(|w| keys.contains(&w.key));
        if !gone.is_empty() {
            filter_core::keep::save(&path(&state), &list, true).map_err(err)?;
            let mut s = state.saved.lock().unwrap();
            for w in gone { s.remove(w.id); }
        }
    }
    Ok(wish_live_get(state))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rates() -> Rates { [("chaos", 1.0), ("exalted", 0.2), ("divine", 60.0)].into_iter().map(|(k, v)| (k.to_string(), v)).collect() }
    fn head(n: f64, cur: &str) -> WishLive {
        WishLive { id: 1, key: "l|i".into(), name: "Headhunter".into(), query: json!({ "query": { "status": { "option": "securable" }, "name": "Headhunter", "type": "Heavy Belt" } }), n, cur: cur.into() }
    }

    #[test]
    fn the_price_goes_in_the_search() {
        let price = |q: Value| q["query"]["filters"]["trade_filters"]["filters"]["price"].clone();
        let q = head(300.0, "divine").search(true, &rates());
        assert_eq!(price(q.clone()), json!({ "max": 103500.0 }), "300 divine in exalted, and 15%");
        assert_eq!((q["query"]["name"].as_str(), q["sort"]["price"].as_str()), (Some("Headhunter"), Some("asc")));
        assert_eq!(price(head(10.0, "divine").search(false, &rates())), json!({ "max": 690.0 }), "PoE 1 counts in chaos");
        assert_eq!(price(head(10.0, "divine").search(true, &Rates::new())), json!({ "option": "divine", "max": 10.0 }), "no prices yet");
        // What the search already asked for stays.
        let mut w = head(5.0, "exalted");
        w.query["query"]["filters"] = json!({ "misc_filters": { "filters": { "corrupted": { "option": "false" } } }, "trade_filters": { "filters": { "sale_type": { "option": "priced" } } } });
        let f = w.search(true, &rates())["query"]["filters"].clone();
        assert_eq!((f["misc_filters"]["filters"]["corrupted"]["option"].as_str(), f["trade_filters"]["filters"]["sale_type"]["option"].as_str()), (Some("false"), Some("priced")));
    }

    #[test]
    fn only_at_his_price_or_under() {
        let sold = |id: &str, n: f64, cur: &str| json!({ "id": id, "listing": { "price": { "amount": n, "currency": cur }, "account": { "name": id }, "whisper": "", "indexed": "2026-12-23T00:00:00Z" },
            "item": { "name": "Headhunter", "typeLine": "Heavy Belt", "baseType": "Heavy Belt", "icon": "https://web.poecdn.com/x.png", "ilvl": 80 } });
        let got = [json!({ "result": [sold("a", 300.0, "divine"), sold("b", 301.0, "divine"), sold("c", 17000.0, "chaos"), sold("d", 91000.0, "exalted"), sold("e", 1.0, "mirror")] }), json!({ "result": [sold("f", 250.0, "divine")] })];
        let ids: Vec<_> = wanted(&head(300.0, "divine"), &got, &rates()).iter().map(|(p, _)| p["id"].as_str().unwrap().to_string()).collect();
        assert_eq!(ids, ["a", "c", "f"]);
        let (p, _) = &wanted(&head(300.0, "divine"), &got, &rates())[0];
        assert_eq!((p["name"].as_str(), p["base"].as_str()), (Some("Headhunter"), Some("Heavy Belt")));
    }

    #[test]
    fn one_place_each() {
        let mut l = vec![];
        let q = || json!({ "query": { "term": "x" } });
        put(&mut l, "a|1".into(), "One".into(), q(), 5.0, "divine".into()).unwrap();
        put(&mut l, "a|2".into(), "Two".into(), q(), 5.0, "divine".into()).unwrap();
        put(&mut l, "a|1".into(), "One".into(), q(), 9.0, "divine".into()).unwrap();
        assert_eq!(l.iter().map(|w| (w.id, w.n)).collect::<Vec<_>>(), [(1_000_001, 9.0), (1_000_002, 5.0)]);
        assert!(put(&mut l, "a|3".into(), "".into(), q(), 0.0, "divine".into()).is_err());
        assert!(put(&mut l, "a|3".into(), "".into(), json!({}), 1.0, "divine".into()).is_err());
        for i in 3..=MOST { put(&mut l, format!("a|{i}"), "".into(), q(), 1.0, "chaos".into()).unwrap(); }
        assert!(put(&mut l, "b".into(), "".into(), q(), 1.0, "chaos".into()).is_err());
    }
}
