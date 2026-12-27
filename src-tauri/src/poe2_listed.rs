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

fn raw_path(app: &AppHandle) -> PathBuf { path(app).with_file_name("listed_raw.json") }

/// The shop tool is about to change these: the next read fetches them again.
pub fn forget(app: &AppHandle, ids: &[&str]) {
    let raw = raw_path(app);
    let Some(mut k) = filter_core::keep::load::<Kept>(&raw) else { return };
    k.items.retain(|id, _| !ids.contains(&id.as_str()));
    k.whole = false;
    let _ = filter_core::keep::save(&raw, &k, false);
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
/// own Ctrl+D checks go first. Gives up after about two minutes on one request, or when the site's own ten-minute stop is
/// over and it still says no. `say`: told of a long wait (27 Dec: "stuck on reading 124 of 153 for ages", ten minutes of it
/// with nothing said).
fn patient<T>(say: &dyn Fn(String), mut f: impl FnMut() -> Result<T, String>) -> Result<T, String> {
    let mut long = 0;
    for _ in 0..12 {
        let manual = crate::LAST_MANUAL.lock().unwrap().map(|t| t.elapsed() < Duration::from_secs(20)).unwrap_or(false);
        if manual { thread::sleep(Duration::from_secs(5)); continue; }
        match f() {
            Err(e) if e.contains("try again in") => {
                #[cfg(test)]
                println!("waiting: {e}");
                let secs: u64 = e.rsplit("try again in ").next().and_then(|x| x.trim_end_matches('s').parse().ok()).unwrap_or(10);
                if secs > 20 {
                    long += 1;
                    if long > 3 { break; }
                    let t = (now() + secs + 59) as i64 + crate::play_app::utc_offset();
                    say(format!("The trade site makes Lodestone wait until {}:{:02}. It goes on by itself then.", (t / 3600 % 24 + 11) % 12 + 1, t / 60 % 60));
                }
                thread::sleep(Duration::from_secs(secs.clamp(1, 1800) + 1));
            }
            #[cfg(test)]
            Err(e) => { println!("gave up: {e}"); return Err(e); }
            r => return r,
        }
    }
    Err("The trade site is busy: try again in a few minutes. What was read is kept, so it only reads the rest.".into())
}

fn round(x: f64) -> f64 { (x * 100.0).round() / 100.0 }

/// The orbs shops ask for, dearest first.
const ORBS: [&str; 3] = ["divine", "chaos", "exalted"];

/// What a read asks: a search (its id, the ids it gave, how many there are), and up to ten listings.
trait Site {
    fn search(&self, q: &Value) -> Result<(String, Vec<String>, u64), String>;
    fn fetch(&self, search: &str, ids: &[String]) -> Result<Vec<Value>, String>;
}

struct Live<'a> { poe2: bool, league: &'a str, say: &'a dyn Fn(String), last: std::cell::Cell<Option<std::time::Instant>> }
impl Live<'_> {
    /// Two seconds between requests: 30 in 46 seconds, inside every limit the site states, shut him out for ten minutes
    /// (27 Dec), as five in a second did on 23 Dec.
    fn breathe(&self) {
        if let Some(t) = self.last.get() { thread::sleep(Duration::from_secs(2).saturating_sub(t.elapsed())); }
        self.last.set(Some(std::time::Instant::now()));
    }
}
impl Site for Live<'_> {
    fn search(&self, q: &Value) -> Result<(String, Vec<String>, u64), String> { self.breathe(); patient(self.say, || trade_api::search(self.poe2, self.league, q)) }
    fn fetch(&self, search: &str, ids: &[String]) -> Result<Vec<Value>, String> {
        self.breathe();
        let v = patient(self.say, || trade_api::fetch(self.poe2, ids, search))?;
        Ok(v["result"].as_array().into_iter().flatten().filter(|r| r["id"].is_string()).cloned().collect())
    }
}

/// The listings as the site gave them, by id, kept between reads (listed_raw.json), so a read only fetches what is new or
/// has changed. `whole`: the last read got every one. `since`: when it was last read from nothing.
#[derive(Serialize, serde::Deserialize, Clone, Default)]
#[serde(default)]
struct Kept { league: String, account: String, since: u64, whole: bool, items: std::collections::HashMap<String, Value> }
impl Kept {
    fn fetch(&mut self, site: &dyn Site, search: &str, ids: &[String]) -> Result<Vec<Value>, String> {
        let got = site.fetch(search, ids)?;
        for r in &got { if let Some(id) = r["id"].as_str() { self.items.insert(id.to_string(), r.clone()); } }
        Ok(got)
    }
}

/// Reads all you list into `kept`; how many the site has. Newest first: a listing's time changes when it's listed or priced
/// again, so from the first one that hasn't changed the rest are as they were. If the number is right too, that's all.
/// Else the ids are read again (some sold), and only the listings not kept are fetched.
/// `progress`: how many of how many, and what it's doing.
fn read_all(site: &dyn Site, account: &str, kept: &mut Kept, progress: &dyn Fn(usize, usize, String)) -> Result<u64, String> {
    if !kept.items.is_empty() {
        let mut q = query(account, None, None);
        q["sort"] = json!({ "indexed": "desc" });
        let (sid, ids, total) = site.search(&q)?;
        let whole = std::mem::take(&mut kept.whole);
        let before = std::mem::take(&mut kept.items);
        let mut settled = ids.is_empty();
        for chunk in ids.chunks(10) {
            progress(kept.items.len(), ids.len().max(2), "Reading what changed".into());
            // Stopped here: back to what was kept, or the changed ones not reached yet would pass for unchanged next time.
            let got = match kept.fetch(site, &sid, chunk) { Ok(g) => g, Err(e) => { kept.items = before; return Err(e); } };
            settled = got.iter().any(|r| r["id"].as_str().and_then(|i| before.get(i)).is_some_and(|o| o["listing"]["indexed"] == r["listing"]["indexed"]));
            if settled { break; }
        }
        settled |= ids.len() as u64 >= total;
        if settled {
            for (id, r) in before { kept.items.entry(id).or_insert(r); }
            if whole && kept.items.len() as u64 == total && ids.iter().all(|i| kept.items.contains_key(i)) { kept.whole = true; return Ok(total); }
        }
    }
    let (total, pages) = read_ids(site, account, kept, &|s| progress(0, 1, s))?;
    let all: std::collections::HashSet<&String> = pages.iter().flat_map(|p| &p.1).collect();
    kept.items.retain(|id, _| all.contains(id));
    for (sid, ids) in &pages {
        let need: Vec<String> = ids.iter().filter(|i| !kept.items.contains_key(*i)).cloned().collect();
        for chunk in need.chunks(10) {
            progress(kept.items.len(), all.len().max(2), "Reading your listings".into());
            kept.fetch(site, sid, chunk)?;
        }
    }
    kept.whole = kept.items.len() as u64 == total;
    Ok(total)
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
fn read_ids(site: &dyn Site, account: &str, kept: &mut Kept, progress: &dyn Fn(String)) -> Result<(u64, Vec<(String, Vec<String>)>), String> {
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
            // Its page of ten comes with it: they are needed anyway.
            if !kept.items.contains_key(last) {
                let ten: Vec<String> = ids.iter().rev().filter(|i| !kept.items.contains_key(*i)).take(10).cloned().collect();
                kept.fetch(site, &id, &ten)?;
            }
            let Some(amount) = kept.items.get(last).and_then(|r| r["listing"]["price"]["amount"].as_f64()) else { break };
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
        // How far it is, for when it has to say it's waiting.
        let at = std::cell::Cell::new((0usize, 1usize));
        let tell = |done: usize, of: usize, s: String| { at.set((done, of)); let _ = app.emit("wealth-progress", (done, of, s)); };
        let say = |s: String| { let (done, of) = at.get(); let _ = app.emit("wealth-progress", (done, of, s)); };
        let rates = currency_rates(&app);
        let raw = raw_path(&app);
        // Read from nothing once a day, in case the site ever changes one without a new time.
        let mut kept = filter_core::keep::load::<Kept>(&raw).filter(|k| k.league == league && k.account == account && now().saturating_sub(k.since) < 86_400)
            .unwrap_or_else(|| Kept { league: league.clone(), account: account.clone(), since: now(), ..Default::default() });
        let t = std::time::Instant::now();
        let got = read_all(&Live { poe2, league: &league, say: &say, last: Default::default() }, &account, &mut kept, &tell);
        // Kept when it had to stop halfway too: the next read goes on from there.
        let _ = filter_core::keep::save(&raw, &kept, false);
        let total = got.inspect_err(|e| { crate::health::trouble("shop-read", "Your shop wasn't read to the end", e); })?;
        // 27 Dec: 50 of 148 for weeks, and nothing said so. One or two can sell while it reads.
        let read = kept.items.len() as u64;
        if read + 2 < total { crate::health::trouble("shop-short", "Not all your listings were read", &format!("{read} of {total}")); }
        let mut items: Vec<ListedItem> = crate::wealth_app::with_lookup(&app, |look| kept.items.values().filter_map(|r| to_item(r, &rates, look)).collect()).unwrap_or_default();
        let _ = app.emit("wealth-progress", (items.len(), items.len(), String::new()));
        items.sort_by(|a, b| b.market.or(b.asking).unwrap_or(0.0).total_cmp(&a.market.or(a.asking).unwrap_or(0.0)));
        if t.elapsed().as_secs() > 180 { crate::health::trouble("shop-slow", "Reading your shop took long", &format!("{} seconds for {total} listings", t.elapsed().as_secs())); }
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
    struct Shop { page: usize, items: Vec<(f64, &'static str, &'static str)>, time: Vec<u64>, gone: Vec<usize>, asked: std::cell::Cell<usize>, fetched: std::cell::Cell<usize>, stop: usize }
    impl Shop {
        fn new(page: usize, piles: &[(usize, f64, &'static str, &'static str)]) -> Shop {
            let items: Vec<_> = piles.iter().flat_map(|p| vec![(p.1, p.2, p.3); p.0]).collect();
            Shop { page, time: vec![0; items.len()], items, gone: vec![], asked: Default::default(), fetched: Default::default(), stop: usize::MAX }
        }
        fn worth(&self, i: usize) -> f64 { let (a, c, _) = self.items[i]; a * match c { "exalted" => 1.0, "chaos" => 13.0, "divine" => 500.0, _ => 1e6 } }
    }
    impl Site for Shop {
        fn search(&self, q: &Value) -> Result<(String, Vec<String>, u64), String> {
            self.asked.set(self.asked.get() + 1);
            let f = &q["query"]["filters"];
            let (pr, kind) = (&f["trade_filters"]["filters"]["price"], f["type_filters"]["filters"]["rarity"]["option"].as_str());
            let mut hit: Vec<usize> = (0..self.items.len()).filter(|i| !self.gone.contains(i)).filter(|&i| {
                let (a, c, k) = self.items[i];
                let v = if pr["option"].is_string() { if pr["option"] != c { return false; } a } else { self.worth(i) };
                pr["min"].as_f64().is_none_or(|m| v >= m) && pr["max"].as_f64().is_none_or(|m| v <= m)
                    && f["type_filters"]["filters"]["category"].is_null() && kind.is_none_or(|x| x == k)
            }).collect();
            if q["sort"]["price"].is_string() { hit.sort_by(|a, b| self.worth(*a).total_cmp(&self.worth(*b))); }
            if q["sort"]["indexed"].is_string() { hit.sort_by_key(|i| self.time[*i]); }
            if q["sort"]["price"] == "desc" || q["sort"]["indexed"] == "desc" { hit.reverse(); }
            let n = hit.len() as u64;
            Ok((format!("s{}", self.asked.get()), hit.into_iter().take(self.page).map(|i| i.to_string()).collect(), n))
        }
        fn fetch(&self, _: &str, ids: &[String]) -> Result<Vec<Value>, String> {
            assert!(!ids.is_empty() && ids.len() <= 10);
            if self.fetched.get() >= self.stop { return Err("shut out".into()); }
            self.fetched.set(self.fetched.get() + 1);
            Ok(ids.iter().map(|id| { let i = id.parse::<usize>().unwrap();
                json!({ "id": id, "listing": { "indexed": self.time[i], "price": { "amount": self.items[i].0, "currency": self.items[i].1 } } }) }).collect())
        }
    }
    fn read(s: &Shop) -> Vec<usize> {
        let (total, pages) = read_ids(s, "A#1", &mut Kept::default(), &|_| ()).unwrap();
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

    /// 27 Dec, "it's also very slow": reading again only fetches what changed.
    #[test]
    fn reading_again_fetches_only_what_changed() {
        let used = |s: &Shop| { let n = (s.asked.get(), s.fetched.get()); s.asked.set(0); s.fetched.set(0); n };
        let same = |s: &Shop, k: &Kept| { for i in 0..s.items.len() { assert_eq!(k.items.get(&i.to_string()).map(|r| r["listing"]["price"]["amount"].as_f64().unwrap()), (!s.gone.contains(&i)).then_some(s.items[i].0), "{i}"); } };
        let mut s = Shop::new(50, &HIS);
        let mut k = Kept::default();
        let go = |s: &Shop, k: &mut Kept| read_all(s, "A#1", k, &|_, _, _| ());
        go(&s, &mut k).unwrap();
        same(&s, &k);
        let n = used(&s);
        println!("first read {n:?}");
        assert!(n.1 <= 19, "{n:?}");
        // Nothing changed.
        go(&s, &mut k).unwrap();
        assert_eq!(used(&s), (1, 1));
        // Twelve priced again and one new.
        for i in 0..12 { s.items[i].0 = 2.0; s.time[i] = 5; }
        s.items.push((7.0, "chaos", "rare")); s.time.push(6);
        go(&s, &mut k).unwrap();
        same(&s, &k);
        assert_eq!(used(&s), (1, 2));
        // Two sold: searches to find which, one fetch.
        s.gone = vec![3, 140];
        go(&s, &mut k).unwrap();
        same(&s, &k);
        assert_eq!(used(&s).1, 1);
        // One sold and one new: the number alone looks right, the ids don't add up.
        s.gone.push(20); s.items.push((9.0, "exalted", "rare")); s.time.push(8);
        go(&s, &mut k).unwrap();
        same(&s, &k);
        used(&s);
        // More changed than one search shows: read from nothing.
        for i in 30..120 { s.items[i].0 += 1.0; s.time[i] = 9; }
        go(&s, &mut k).unwrap();
        same(&s, &k);
    }

    #[test]
    fn shut_out_halfway_goes_on_from_there() {
        let mut s = Shop::new(50, &HIS);
        s.stop = 12;
        let mut k = Kept::default();
        assert!(read_all(&s, "A#1", &mut k, &|_, _, _| ()).is_err());
        assert!(k.items.len() >= 100 && !k.whole, "{}", k.items.len());
        let had = k.items.len();
        s.stop = usize::MAX; s.fetched.set(0);
        read_all(&s, "A#1", &mut k, &|_, _, _| ()).unwrap();
        assert_eq!(k.items.len(), 148);
        println!("had {had}, {} more fetches", s.fetched.get());
        assert!(s.fetched.get() <= 8);
        // Shut out while looking for what changed: the ones not reached are still found next time.
        for i in 0..25 { s.items[i].0 = 1.0; s.time[i] = 5; }
        s.fetched.set(0); s.stop = 1;
        assert!(read_all(&s, "A#1", &mut k, &|_, _, _| ()).is_err());
        s.stop = usize::MAX;
        read_all(&s, "A#1", &mut k, &|_, _, _| ()).unwrap();
        assert!((0..25).all(|i| k.items[&i.to_string()]["listing"]["price"]["amount"] == 1.0) && k.items.len() == 148);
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
        let (total, pages) = read_ids(&Live { poe2: true, league: &league, say: &|s| println!("{s}"), last: Default::default() }, &account, &mut Kept::default(), &|s| println!("{s}")).unwrap();
        let ids: Vec<(String, String)> = pages.iter().flat_map(|(id, ids)| ids.iter().map(move |i| (id.clone(), i.clone()))).collect();
        println!("total {total}, searches with something new {}, ids read {}", pages.len(), ids.len());
        let (qid, first) = (&ids[0].0, ids.iter().take(10).map(|x| x.1.clone()).collect::<Vec<_>>());
        let v = patient(&|s| println!("{s}"), || trade_api::fetch(true, &first, qid)).unwrap();
        let rates = std::collections::HashMap::from([("exalted".to_string(), 1.0 / 92.7), ("divine".to_string(), 492.0 / 92.7)]);
        let look = |_: Option<&str>, _: &str, _: &str| None;
        let items: Vec<ListedItem> = v["result"].as_array().unwrap().iter().filter_map(|r| to_item(r, &rates, &look)).collect();
        for it in &items { println!("{} | {} | {} {} | asking {:?}c", it.name, it.tab, it.amount, it.currency, it.asking); }
        assert!(total == 0 || !items.is_empty());
        assert_eq!(ids.len() as u64, total);
    }
}
