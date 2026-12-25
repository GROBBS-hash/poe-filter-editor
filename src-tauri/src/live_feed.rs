//! Instant live searches (17 Dec 2026, from Arbiter): the trade site's own live feed, a websocket per live search,
//! instead of searching again every 90 seconds. New listings arrive the moment they're listed, and the feed costs
//! none of the trade site's search allowance (each connect costs one search). It needs the website login (POESESSID,
//! the one Stash worth uses); without it, or while a feed won't connect, the 90-second check carries on as before.
//!
//! Polite to the site, as Arbiter found it must be: no websocket pings (the site closes the feed for them), at most
//! one feed per live search (three at once), and a growing wait before connecting again after a drop.

use super::*;
use std::collections::HashMap;
use std::net::TcpStream;
use std::time::{Duration, Instant};
use tungstenite::{client::IntoClientRequest, stream::MaybeTlsStream, Message};

/// Live searches whose feed is open right now, and which feed (the Saved list says "instant" for them; the 90-second
/// check skips them).
static OPEN: Mutex<Option<HashMap<u64, String>>> = Mutex::new(None);
/// Feeds being looked after (one thread each), with what they were started for, so a change starts them again.
static RUNNING: Mutex<Option<HashMap<u64, String>>> = Mutex::new(None);
/// Feeds that wouldn't connect (not logged in, refused): left to the 90-second check until then.
static RESTING: Mutex<Option<HashMap<u64, Instant>>> = Mutex::new(None);

pub fn is_open(id: u64) -> bool { OPEN.lock().unwrap().as_ref().is_some_and(|s| s.contains_key(&id)) }
/// A feed closing only clears its own mark (a new feed for the same search may already be open).
fn set_open(id: u64, key: &str, on: bool) {
    let mut g = OPEN.lock().unwrap();
    let s = g.get_or_insert_with(HashMap::new);
    if on { s.insert(id, key.to_string()); } else if s.get(&id).is_some_and(|k| k == key) { s.remove(&id); }
}
fn resting(id: u64) -> bool { RESTING.lock().unwrap().as_ref().and_then(|m| m.get(&id)).is_some_and(|t| *t > Instant::now()) }
fn rest(id: u64, secs: u64) { RESTING.lock().unwrap().get_or_insert_with(HashMap::new).insert(id, Instant::now() + Duration::from_secs(secs)); }

pub fn sessid(app: &AppHandle) -> String { app.state::<AppState>().store.lock().unwrap().settings.poesessid.trim().to_string() }

/// Starts a feed for each live search that has none (called every few seconds by the live-search loop). A feed is
/// "for" a search's setup in a league: if either changes, the old one stops and a new one starts.
pub fn keep_feeds(app: &AppHandle, live: &[wish_live::Live]) {
    if sessid(app).is_empty() { return; }
    let (poe2, league) = trade_league(app);
    for l in live {
        let (id, key) = (l.id, format!("{poe2}|{league}|{}", l.mark()));
        {
            let mut g = RUNNING.lock().unwrap();
            let m = g.get_or_insert_with(HashMap::new);
            if m.get(&id) == Some(&key) || resting(id) { continue; }
            m.insert(id, key.clone());
        }
        let (app, l) = (app.clone(), l.clone());
        thread::spawn(move || run_feed(app, l, key));
    }
}

/// Still wanted: the search is live, and the feed is the one for its setup and league.
fn wanted(id: u64, key: &str) -> bool { RUNNING.lock().unwrap().as_ref().and_then(|m| m.get(&id)).is_some_and(|k| k == key) }
fn forget(id: u64, key: &str) {
    let mut g = RUNNING.lock().unwrap();
    if let Some(m) = g.as_mut() { if m.get(&id).is_some_and(|k| k == key) { m.remove(&id); } }
}

/// Stops feeds for searches no longer live (the thread notices within a few seconds and closes).
pub fn drop_others(live: &[u64]) {
    if let Some(m) = RUNNING.lock().unwrap().as_mut() { m.retain(|id, _| live.contains(id)); }
}

fn run_feed(app: AppHandle, l: wish_live::Live, key: String) {
    let id = l.id;
    let mut wait = 20u64;
    while wanted(id, &key) {
        match feed_once(&app, &l, &key) {
            Ok(()) => wait = 20,
            Err(Stop::Rest(secs)) => { rest(id, secs); break; }
            Err(Stop::Retry) => {}
        }
        set_open(id, &key, false);
        if !wanted(id, &key) { break; }
        // A dropped feed comes back after 20s, then 40s… up to 10 minutes; the 90-second check covers the gap.
        for _ in 0..wait { if !wanted(id, &key) { break; } thread::sleep(Duration::from_secs(1)); }
        wait = (wait * 2).min(600);
    }
    set_open(id, &key, false);
    forget(id, &key);
}

enum Stop { Rest(u64), Retry }

fn feed_once(app: &AppHandle, l: &wish_live::Live, key: &str) -> Result<(), Stop> {
    let id = l.id;
    let sess = sessid(app);
    if sess.is_empty() { return Err(Stop::Rest(600)); }
    // One search for the feed's id, only with room to spare for your own price checks.
    while !trade_api::has_room("search", 3) {
        if !wanted(id, key) { return Ok(()); }
        thread::sleep(Duration::from_secs(5));
    }
    let (poe2, league) = trade_league(app);
    let q = l.query(app, poe2);
    let (sid, ids, _) = trade_api::search_logged_in(poe2, &league, &q, &sess).map_err(|_| Stop::Retry)?;
    // What's up already isn't new: remembered, for the now-and-then check while the feed is open (`look_live`).
    app.state::<AppState>().saved.lock().unwrap().already_up(id, &ids);
    let mut req = trade_api::live_url(poe2, &league, &sid).into_client_request().map_err(|_| Stop::Rest(3600))?;
    let h = req.headers_mut();
    let put = |h: &mut tungstenite::http::HeaderMap, k: &'static str, v: String| { if let Ok(v) = v.parse() { h.insert(k, v); } };
    put(h, "Cookie", format!("POESESSID={sess}"));
    put(h, "Origin", "https://www.pathofexile.com".into());
    put(h, "User-Agent", trade_api::UA.into());
    let (mut ws, _) = match tungstenite::connect(req) {
        Ok(x) => x,
        // Not logged in / refused: the 90-second check takes it for half an hour.
        Err(tungstenite::Error::Http(r)) if matches!(r.status().as_u16(), 401 | 403) => return Err(Stop::Rest(1800)),
        Err(_) => return Err(Stop::Retry),
    };
    // Reads wake every few seconds, to notice the search being turned off.
    let tcp: Option<&TcpStream> = match ws.get_ref() {
        MaybeTlsStream::Plain(s) => Some(s),
        MaybeTlsStream::Rustls(s) => Some(s.get_ref()),
        _ => None,
    };
    if let Some(s) = tcp { let _ = s.set_read_timeout(Some(Duration::from_secs(4))); }
    let url = trade_api::site_url(poe2, &league, &sid);
    // Open (and the 90-second check stands down) only once the site says the login is good: {"auth": true}.
    let started = Instant::now();
    let mut authed = false;
    loop {
        if !wanted(id, key) { let _ = ws.close(None); return Ok(()); }
        if !authed && started.elapsed() > Duration::from_secs(20) { let _ = ws.close(None); return Err(Stop::Rest(1800)); }
        let msg = match ws.read() {
            Ok(m) => m,
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => continue,
            Err(_) => return Err(Stop::Retry),
        };
        match msg {
            Message::Text(t) => {
                let v: serde_json::Value = serde_json::from_str(t.as_str()).unwrap_or_default();
                if let Some(ok) = v["auth"].as_bool() {
                    if !ok { let _ = ws.close(None); return Err(Stop::Rest(1800)); }
                    authed = true;
                    set_open(id, key, true);
                }
                let new = announced(&v);
                if !new.is_empty() { show_new(app, l, poe2, &sid, &url, &new, &sess); }
            }
            // Too many feeds open for this account (code 1013): leave it to the 90-second check for a while.
            Message::Close(Some(f)) if u16::from(f.code) == 1013 => return Err(Stop::Rest(1800)),
            Message::Close(_) => return Err(Stop::Retry),
            _ => {}
        }
    }
}

/// The listings a feed message announces. Until December 2026 `{"new": [ids]}`; since then `{"result": token, "count": n}`
/// (25 Dec: seen live on pathofexile.com, and in pathofexile2.com's script): one token for n listings, good for ten seconds, looked up like an id. Reading only
/// the old kind threw every new listing away while the feed looked fine (his: "there's been no live searches").
fn announced(v: &serde_json::Value) -> Vec<String> {
    ["new", "result"].iter().flat_map(|k| match &v[*k] {
        serde_json::Value::String(s) => vec![s.clone()],
        serde_json::Value::Array(a) => a.iter().filter_map(|x| x.as_str().map(String::from)).collect(),
        _ => vec![],
    }).collect()
}

/// Our own look only shows what was listed since `began` (when the search went live, or Lodestone started) and in the last
/// half hour. "Not seen before" isn't enough: the site hands out the first hundred or so, and with many at the same price
/// that's another set each time (25 Dec: emeralds at 1 divine, 23 of 50 different seconds apart; old ones came up as new).
pub fn only_new(got: &mut serde_json::Value, began: i64, now: i64) {
    let since = (began - 60).max(now - 1800);
    if let Some(r) = got["result"].as_array_mut() {
        r.retain(|r| r["listing"]["indexed"].as_str().and_then(trade_helper::iso_secs).is_none_or(|t| t >= since));
    }
}

/// New listings from the feed: fetched logged in (so instant buyouts carry their Travel to Hideout token), then the
/// same pop-up as the 90-second check. Since PoE 2 1.0 one entry can stand for several listings (a long token):
/// those are fetched on their own, plain ids ten at a time.
fn show_new(app: &AppHandle, l: &wish_live::Live, poe2: bool, sid: &str, url: &str, new: &[String], sess: &str) {
    let fresh = app.state::<AppState>().saved.lock().unwrap().unseen(l.id, new);
    if fresh.is_empty() { return; }
    let (tokens, plain): (Vec<String>, Vec<String>) = fresh.into_iter().partition(|x| x.len() > 100);
    let mut groups: Vec<Vec<String>> = tokens.into_iter().map(|t| vec![t]).collect();
    groups.extend(plain.chunks(10).map(|c| c.to_vec()));
    let mut got = Vec::new();
    for g in groups.into_iter().take(3) {
        if !trade_api::has_room("fetch", 3) { break; }
        let Ok(mut f) = trade_api::fetch_logged_in(poe2, &g, sid, sess) else { continue };
        // A token's listings have ids of their own: not shown twice by the 90-second check, or by a reconnect.
        if g[0].len() > 100 {
            let ids: Vec<String> = f["result"].as_array().into_iter().flatten().filter_map(|r| r["id"].as_str().map(String::from)).collect();
            let fresh = app.state::<AppState>().saved.lock().unwrap().unseen(l.id, &ids);
            if let Some(r) = f["result"].as_array_mut() { r.retain(|r| r["id"].as_str().is_some_and(|i| fresh.iter().any(|x| x == i))); }
        }
        got.push(f);
    }
    l.show(app, poe2, url, &got);
}

#[derive(Serialize)]
pub struct Travelled { ok: bool, cont: Option<String>, note: Option<String> }

/// The Travel button on a new listing: the trade site's Travel to Hideout, one press per click (nothing is bought:
/// you go to the seller's hideout and buy it there). Brings the game to the front when it worked.
#[tauri::command(async)]
pub fn trade_travel(app: AppHandle, token: String, cont: Option<String>, url: String) -> Result<Travelled, String> {
    let sess = sessid(&app);
    if sess.is_empty() { return Err("Log in to pathofexile.com in Settings (the Stash worth login) to travel from here".into()); }
    let (poe2, _) = trade_league(&app);
    let v = trade_api::travel(poe2, &token, cont.as_deref(), &url, &sess)?;
    if let Some(c) = v["continue"].as_str() {
        return Ok(Travelled { ok: false, cont: Some(c.to_string()), note: Some("Lots of people want this one: click again to go anyway".into()) });
    }
    if v["success"].as_bool() == Some(false) || v.get("error").is_some() {
        return Ok(Travelled { ok: false, cont: None, note: Some(v["error"]["message"].as_str().unwrap_or("The trade site said no: it may be sold").to_string()) });
    }
    focus_game();
    Ok(Travelled { ok: true, cont: None, note: None })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn both_kinds_of_announcement() {
        assert_eq!(announced(&json!({ "result": "aaa.bbb.ccc", "count": 4 })), ["aaa.bbb.ccc"], "since December 2026");
        assert_eq!(announced(&json!({ "new": ["x", "y"] })), ["x", "y"], "before");
        assert_eq!(announced(&json!({ "result": ["x"], "count": 1 })), ["x"]);
        assert!(announced(&json!({ "auth": true })).is_empty());
    }

    #[test]
    fn old_listings_are_not_new() {
        let at = |s: &str| trade_helper::iso_secs(s).unwrap();
        let left = |began: &str, now: &str| {
            let mut g = json!({ "result": [
                { "id": "yesterday", "listing": { "indexed": "2026-12-24T11:08:49Z" } }, { "id": "before", "listing": { "indexed": "2026-12-25T12:51:19Z" } },
                { "id": "new", "listing": { "indexed": "2026-12-25T13:30:52Z" } }, null] });
            only_new(&mut g, at(began), at(now));
            g["result"].as_array().unwrap().iter().filter_map(|r| r["id"].as_str().map(String::from)).collect::<Vec<_>>()
        };
        assert_eq!(left("2026-12-25T13:26:58Z", "2026-12-25T13:36:58Z"), ["new"]);
        assert_eq!(left("2026-12-23T00:00:00Z", "2026-12-25T13:36:58Z"), ["new"], "live for days: the last half hour");
    }
}
