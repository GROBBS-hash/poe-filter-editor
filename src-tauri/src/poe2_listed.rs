//! PoE 2 "your items for sale" (7 Dec, he asked, after poe2stash): the website login can't read PoE 2 stashes, but the
//! PoE 2 trade site lists everything you have up for sale under your account name, no login needed. This searches it
//! (so many results a search: 100 until December, 50 since; so it pages up by price when there are more), fetches the listings, and puts poe.ninja's
//! price next to your asking price. Only listed items: unpriced and private tabs stay out of sight.

use super::*;
use serde_json::{json, Value};

/// Searches at most this many times per read (the trade site allows 15 a minute and 30 in five minutes, else it shuts you out for
/// half an hour; Ctrl+D shares it).
const MAX_SEARCHES: usize = 16;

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

/// The search: everything this account lists, or what it asks one kind of orb for (from, up to), of one kind.
pub fn query(account: &str, price: Option<(&str, f64, Option<f64>)>, kind: Option<(&str, &str)>) -> Value {
    let mut q = json!({ "query": { "status": { "option": "any" },
        "filters": { "trade_filters": { "filters": { "account": { "input": account } } } } }, "sort": { "price": "asc" } });
    if let Some((orb, min, max)) = price {
        let mut p = json!({ "option": orb, "min": round(min) });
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
                #[cfg(test)]
                println!("waiting: {e}");
                let secs: u64 = e.rsplit("try again in ").next().and_then(|x| x.trim_end_matches('s').parse().ok()).unwrap_or(10);
                thread::sleep(Duration::from_secs(secs.clamp(1, 60) + 1));
            }
            #[cfg(test)]
            Err(e) => { println!("gave up: {e}"); return Err(e); }
            r => return r,
        }
    }
    Err("The trade site is busy: try again in a few minutes".into())
}

fn round(x: f64) -> f64 { (x * 100.0).round() / 100.0 }

/// The orbs shops ask for, dearest first.
const ORBS: [&str; 3] = ["divine", "chaos", "exalted"];

/// What `read_ids` asks: a search (its id, the ids it gave, how many there are), and a listing's price.
trait Site {
    fn search(&self, q: &Value) -> Result<(String, Vec<String>, u64), String>;
    fn price(&self, search: &str, id: &str) -> Result<Option<f64>, String>;
}

struct Live<'a> { poe2: bool, league: &'a str }
impl Site for Live<'_> {
    fn search(&self, q: &Value) -> Result<(String, Vec<String>, u64), String> { patient(|| trade_api::search(self.poe2, self.league, q)) }
    fn price(&self, search: &str, id: &str) -> Result<Option<f64>, String> {
        let v = patient(|| trade_api::fetch(self.poe2, &[id.to_string()], search))?;
        Ok(v["result"][0]["listing"]["price"]["amount"].as_f64())
    }
}

/// The searches so far, and every id once.
#[derive(Default)]
struct Pages { out: Vec<(String, Vec<String>)>, seen: std::collections::HashSet<String>, searches: usize }
impl Pages {
    fn ask(&mut self, site: &dyn Site, q: &Value, progress: &dyn Fn(String)) -> Result<(String, Vec<String>, u64), String> {
        if self.searches > 0 { progress(format!("Reading your listings ({} so far)", self.seen.len())); }
        self.searches += 1;
        let (id, ids, total) = site.search(q)?;
        let new: Vec<String> = ids.iter().filter(|i| self.seen.insert((*i).clone())).cloned().collect();
        if !new.is_empty() { self.out.push((id.clone(), new)); }
        Ok((id, ids, total))
    }
}

/// Reads your listings' ids, each once. A search gives only the cheapest so many, and says how many there are (27 Dec:
/// the site went from 100 to 50 a search, and a set 100 here took the first 50 of his 148 for all of them: no uniques,
/// no boots). When there are more it goes through them one orb at a time, up by price: the next search starts at the
/// last one's price. Within one orb no rate is needed; with all of them together it had to turn chaos into exalted, and
/// the site's rate was over 5% off poe.ninja's, which skipped 39 at 2 chaos. When a whole page shares one price, that
/// price is read by itself, newest and oldest, then split by rarity and kind.
fn read_ids(site: &dyn Site, account: &str, progress: &dyn Fn(String)) -> Result<(u64, Vec<(String, Vec<String>)>), String> {
    let mut p = Pages::default();
    let (_, _, all) = p.ask(site, &query(account, None, None), progress)?;
    // The last search is kept for the dearest ones, below.
    let left = |p: &Pages| (p.seen.len() as u64) < all && p.searches < MAX_SEARCHES - 1;
    for orb in ORBS {
        let mut from = 0.0;
        while left(&p) {
            let (id, ids, here) = p.ask(site, &query(account, Some((orb, from, None)), None), progress)?;
            if ids.len() as u64 >= here || !left(&p) { break; }
            let Some(last) = ids.last() else { break };
            let Some(amount) = site.price(&id, last)? else { break };
            if amount > from { from = amount; continue; }
            // It starts and ends at one price: read those by themselves, then go on above.
            let mut pile: std::collections::HashSet<String> = Default::default();
            let mut many = u64::MAX;
            'pile: for kind in std::iter::once(None).chain(KINDS.into_iter().map(Some)) {
                let mut q = query(account, Some((orb, amount, Some(amount))), kind);
                for way in ["desc", "asc"] {
                    if !left(&p) { break 'pile; }
                    q["sort"] = json!({ "indexed": way });
                    let (_, got, n) = p.ask(site, &q, progress)?;
                    if kind.is_none() { many = n; }
                    let whole = got.len() as u64 >= n;
                    pile.extend(got);
                    if pile.len() as u64 >= many { break 'pile; }
                    if whole { break; }
                }
            }
            from = amount + 0.01;
        }
    }
    // Still short (another orb, too many at one price): the dearest ones are the last to leave out.
    if (p.seen.len() as u64) < all {
        let mut q = query(account, None, None);
        q["sort"] = json!({ "price": "desc" });
        p.ask(site, &q, progress)?;
    }
    Ok((all, p.out))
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
        let (total, pages) = read_ids(&Live { poe2, league: &league }, &account, &tell)?;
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
        let q = query("Someone#1234", None, None);
        assert_eq!(q["query"]["filters"]["trade_filters"]["filters"]["account"]["input"], "Someone#1234");
        assert!(q["query"]["filters"]["trade_filters"]["filters"]["price"].is_null());
        assert!(q["query"]["filters"]["type_filters"].is_null());
        let q = query("A#1", Some(("chaos", 3.0, Some(9.333))), Some(("rarity", "rare")));
        assert_eq!(q["query"]["filters"]["trade_filters"]["filters"]["price"], json!({ "option": "chaos", "min": 3.0, "max": 9.33 }));
        assert_eq!(q["query"]["filters"]["type_filters"]["filters"]["rarity"]["option"], "rare");
    }

    /// A made-up trade site: `page` results a search.
    struct Shop { page: usize, items: Vec<(f64, &'static str, &'static str)>, asked: std::cell::Cell<usize> }
    impl Shop {
        fn new(page: usize, piles: &[(usize, f64, &'static str, &'static str)]) -> Shop {
            Shop { page, items: piles.iter().flat_map(|p| vec![(p.1, p.2, p.3); p.0]).collect(), asked: Default::default() }
        }
        fn worth(&self, i: usize) -> f64 { let (a, c, _) = self.items[i]; a * match c { "exalted" => 1.0, "chaos" => 13.0, "divine" => 500.0, _ => 1e6 } }
    }
    impl Site for Shop {
        fn search(&self, q: &Value) -> Result<(String, Vec<String>, u64), String> {
            self.asked.set(self.asked.get() + 1);
            let f = &q["query"]["filters"];
            let (pr, kind) = (&f["trade_filters"]["filters"]["price"], f["type_filters"]["filters"]["rarity"]["option"].as_str());
            let mut hit: Vec<usize> = (0..self.items.len()).filter(|&i| {
                let (a, c, k) = self.items[i];
                let v = if pr["option"].is_string() { if pr["option"] != c { return false; } a } else { self.worth(i) };
                pr["min"].as_f64().is_none_or(|m| v >= m) && pr["max"].as_f64().is_none_or(|m| v <= m)
                    && f["type_filters"]["filters"]["category"].is_null() && kind.is_none_or(|x| x == k)
            }).collect();
            if q["sort"]["price"].is_string() { hit.sort_by(|a, b| self.worth(*a).total_cmp(&self.worth(*b))); }
            if q["sort"]["price"] == "desc" || q["sort"]["indexed"] == "desc" { hit.reverse(); }
            let n = hit.len() as u64;
            Ok((format!("s{}", self.asked.get()), hit.into_iter().take(self.page).map(|i| i.to_string()).collect(), n))
        }
        fn price(&self, _: &str, id: &str) -> Result<Option<f64>, String> {
            Ok(Some(self.items[id.parse::<usize>().unwrap()].0))
        }
    }
    fn read(s: &Shop) -> Vec<usize> {
        let (total, pages) = read_ids(s, "A#1", &|_| ()).unwrap();
        assert_eq!(total as usize, s.items.len());
        assert!(s.asked.get() <= MAX_SEARCHES, "{} searches", s.asked.get());
        let ids: Vec<usize> = pages.iter().flat_map(|p| p.1.iter().map(|i| i.parse().unwrap())).collect();
        assert_eq!(ids.iter().collect::<std::collections::HashSet<_>>().len(), ids.len(), "each once");
        ids
    }

    /// 27 Dec: 148 for sale, 50 a search. Only the coins and a few jewels came, none of the dear ones.
    const HIS: [(usize, f64, &str, &str); 9] = [(41, 3.0, "exalted", "magic"), (35, 2.0, "chaos", "magic"), (30, 55.0, "exalted", "rare"),
        (36, 55.0, "exalted", "magic"), (1, 63.0, "exalted", "rare"), (2, 10.0, "chaos", "rare"), (1, 22.0, "chaos", "unique"), (1, 2.0, "divine", "rare"), (1, 5.0, "divine", "unique")];

    #[test]
    fn reads_his_whole_shop_however_long_a_page_is() {
        for page in [50, 100, 40, 148, 200] {
            let s = Shop::new(page, &HIS);
            assert_eq!(read(&s).len(), 148, "{page} a search");
            println!("{page} a search: {} searches", s.asked.get());
        }
        assert_eq!({ let s = Shop::new(200, &HIS); read(&s); s.asked.get() }, 1, "all in one: nothing more is asked");
        assert!(read(&Shop::new(50, &[])).is_empty());
    }

    #[test]
    fn piles_at_one_price() {
        // 120 of one kind at one price, in exalted and in chaos: newest and oldest reach 100, and what is dearer still comes.
        for cur in ["exalted", "chaos"] {
            let got = read(&Shop::new(50, &[(5, 1.0, "exalted", "magic"), (80, 4.0, cur, "rare"), (30, 4.0, cur, "magic"), (3, 5.0, "divine", "unique")]));
            assert_eq!(got.len(), 118, "{cur}");
        }
        // Too many to get them all: the dearest are never the ones left out.
        let s = Shop::new(50, &[(400, 4.0, "chaos", "rare"), (3, 5.0, "divine", "unique")]);
        let got = read(&s);
        assert!((400..403).all(|i| got.contains(&i)) && got.len() < 403);
        // An orb that isn't one of the three: still the dear ones.
        let got = read(&Shop::new(50, &[(60, 3.0, "exalted", "magic"), (60, 1.0, "mirror", "unique")]));
        assert!((110..120).all(|i| got.contains(&i)));
    }

    /// Live, on request: POE_ACCOUNT=Name#1234 cargo test -p poe-filter-editor --lib live_listed -- --ignored --nocapture
    #[test]
    #[ignore]
    fn live_listed() {
        let account = std::env::var("POE_ACCOUNT").expect("POE_ACCOUNT");
        let league = std::env::var("POE_LEAGUE").unwrap_or_else(|_| "Runes of Aldur".into());
        let (total, pages) = read_ids(&Live { poe2: true, league: &league }, &account, &|s| println!("{s}")).unwrap();
        let ids: Vec<(String, String)> = pages.iter().flat_map(|(id, ids)| ids.iter().map(move |i| (id.clone(), i.clone()))).collect();
        println!("total {total}, searches with something new {}, ids read {}", pages.len(), ids.len());
        let (qid, first) = (&ids[0].0, ids.iter().take(10).map(|x| x.1.clone()).collect::<Vec<_>>());
        let v = patient(|| trade_api::fetch(true, &first, qid)).unwrap();
        let rates = std::collections::HashMap::from([("exalted".to_string(), 1.0 / 92.7), ("divine".to_string(), 492.0 / 92.7)]);
        let look = |_: Option<&str>, _: &str, _: &str| None;
        let items: Vec<ListedItem> = v["result"].as_array().unwrap().iter().filter_map(|r| to_item(r, &rates, &look)).collect();
        for it in &items { println!("{} | {} | {} {} | asking {:?}c", it.name, it.tab, it.amount, it.currency, it.asking); }
        assert!(total == 0 || !items.is_empty());
        assert_eq!(ids.len() as u64, total);
    }
}
