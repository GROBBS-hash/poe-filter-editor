//! Talks to the official trade site for price checks, keeping well inside its
//! rate limits (it tells us the limits in every answer; we follow them and stop
//! early rather than get timed out).

use filter_core::trade::StatIndex;
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime};

pub(crate) const UA: &str = "OAuth poe-filter-editor/0.1 (contact: https://github.com/GROBBS-hash/poe-filter-editor)";

pub fn api_base(poe2: bool) -> &'static str {
    if poe2 { "https://www.pathofexile.com/api/trade2" } else { "https://www.pathofexile.com/api/trade" }
}

/// PoE 2's trade site moved to pathofexile2.com (19 Dec 2026), whose links carry the search itself, packed
/// (`filter_core::trade_link`). The searches the app made lately, by id, so `site_url` / `exchange_url` can write them
/// into the link. Searches themselves still go to pathofexile.com's API (the new site's API needs its login).
static MADE: Mutex<Vec<(String, Value)>> = Mutex::new(Vec::new());

fn remember(id: &str, body: &Value) {
    if id.is_empty() { return; }
    let mut m = MADE.lock().unwrap();
    m.retain(|(i, _)| i != id);
    m.push((id.to_string(), body.clone()));
    if m.len() > 200 { m.remove(0); }
}

fn made(id: &str) -> Option<Value> {
    MADE.lock().unwrap().iter().rev().find(|(i, _)| i == id).map(|(_, q)| q.clone())
}

/// The trade site page for a search the app made.
pub fn site_url(poe2: bool, league: &str, id: &str) -> String {
    if poe2 {
        return match made(id) {
            Some(q) => filter_core::trade_link::poe2_search(league, &q),
            None => filter_core::trade_link::poe2_search_id(league, id),
        };
    }
    format!("https://www.pathofexile.com/trade/search/{}/{id}", enc(league))
}

pub fn enc(s: &str) -> String {
    s.bytes().map(|b| match b {
        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
        _ => format!("%{b:02X}"),
    }).collect()
}

/// Requests made per kind ("search", "fetch") and the limits the site last told us.
#[derive(Default)]
struct Limiter {
    sent: HashMap<&'static str, Vec<Instant>>,
    /// (max requests, window seconds)
    rules: HashMap<&'static str, Vec<(u32, u64)>>,
    blocked_until: HashMap<&'static str, Instant>,
    /// What the trade site's own pages in Lodestone used (trade helper, 19 Dec 2026): their answers carry the same
    /// limit headers, (max, window, used) per rule and when they were read. Counted with ours, so Ctrl+D doesn't run
    /// into a limit the trade page used up.
    page: HashMap<&'static str, (Vec<(u32, u64, u32)>, Instant)>,
    /// The site's own count in its last answer to us, the same way (23 Dec 2026). It knows what we don't: requests from
    /// before a restart, or from your browser. For the background checks and the "searches left" bar.
    told: HashMap<&'static str, (Vec<(u32, u64, u32)>, Instant)>,
}

// ---------- kept over a restart (23 Dec 2026: "we've been rate limited again and I've only made like 6 purchases") ----------
// The count lived in memory only, so each restart (an update restarts the editor) began from nothing: the wishlist's
// price checks then used up to half of every limit again on top of what the site still remembered.

static KEPT: OnceLock<std::path::PathBuf> = OnceLock::new();
const KINDS: [&str; 9] = ["search", "fetch", "exchange", "poeprices", "stash", "chars", "items", "whisper", "history"];

fn unix() -> u64 { SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }

/// At the start: what was sent (up to 6 hours back) and any "slow down" still running, from trade_use.json.
pub fn keep_in(data_dir: &Path) {
    let path = data_dir.join("trade_use.json");
    if let Some(v) = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
        restore(&mut limiter().lock().unwrap(), &v, unix(), Instant::now());
    }
    let _ = KEPT.set(path);
}

fn restore(l: &mut Limiter, v: &Value, at: u64, now: Instant) {
    for kind in KINDS {
        for t in v["sent"][kind].as_array().into_iter().flatten().filter_map(|t| t.as_u64()) {
            let age = at.saturating_sub(t);
            if age > 21_600 { continue; }
            // None: the PC itself started after it was sent.
            if let Some(i) = now.checked_sub(Duration::from_secs(age)) { l.sent.entry(kind).or_default().push(i); }
        }
        if let Some(until) = v["blocked"][kind].as_u64().filter(|u| *u > at) {
            l.blocked_until.insert(kind, now + Duration::from_secs((until - at).min(7200)));
        }
    }
}

fn kept(l: &Limiter, at: u64, now: Instant) -> Value {
    let sent: serde_json::Map<String, Value> = l.sent.iter().map(|(k, s)| (k.to_string(), s.iter()
        .map(|t| now.saturating_duration_since(*t).as_secs()).filter(|a| *a <= 21_600).map(|a| Value::from(at.saturating_sub(a))).collect())).collect();
    let blocked: serde_json::Map<String, Value> = l.blocked_until.iter().filter(|(_, u)| **u > now)
        .map(|(k, u)| (k.to_string(), Value::from(at + (*u - now).as_secs() + 1))).collect();
    serde_json::json!({ "sent": sent, "blocked": blocked })
}

fn save_use() {
    let Some(path) = KEPT.get() else { return };
    let v = kept(&limiter().lock().unwrap(), unix(), Instant::now());
    let _ = std::fs::write(path, v.to_string());
}

/// Every search the trade page's tabs send, in trade_asked.log (the last 200): to see which one asks twice (23 Dec).
pub fn log_asked(at: u64, what: &str) {
    let Some(path) = KEPT.get().map(|p| p.with_file_name("trade_asked.log")) else { return };
    let t = at as i64 + crate::play_app::utc_offset();
    let old = std::fs::read_to_string(&path).unwrap_or_default();
    let mut lines: Vec<&str> = old.lines().collect();
    if lines.len() > 199 { lines.drain(..lines.len() - 199); }
    let new = format!("{:02}:{:02}:{:02} tab {what}", t / 3600 % 24, t / 60 % 60, t % 60);
    lines.push(&new);
    let _ = std::fs::write(&path, lines.join("\n") + "\n");
}

/// The site said "slow down": what was used then, by whom, in trade_limits.log (the last 200 lines). `who`: "app" (our
/// own requests) or "page" (the trade page in Lodestone).
fn log_limit(l: &mut Limiter, who: &str, kind: &'static str, secs: u64, said: &str) {
    let Some(path) = KEPT.get().map(|p| p.with_file_name("trade_limits.log")) else { return };
    let now = Instant::now();
    let rules = l.rules.get(kind).cloned().unwrap_or_else(|| default_rules(kind));
    let ours: Vec<String> = rules.iter().map(|(max, w)| {
        let n = l.sent.get(kind).map_or(0, |s| s.iter().filter(|t| now.saturating_duration_since(**t) < Duration::from_secs(*w)).count());
        format!("{n} of {max} in {w}s")
    }).collect();
    let t = unix() as i64 + crate::play_app::utc_offset();
    let old = std::fs::read_to_string(&path).unwrap_or_default();
    let mut lines: Vec<String> = old.lines().map(String::from).collect();
    if lines.len() > 199 { lines.drain(..lines.len() - 199); }
    lines.push(format!("{:02}:{:02}:{:02} {who} {kind}: wait {secs}s. Sent by the app itself: {}. The site: {said}", t / 3600 % 24, t / 60 % 60, t % 60, ours.join(", ")));
    let _ = std::fs::write(&path, lines.join("\n") + "\n");
    let (mins, what) = (secs.div_ceil(60), match kind { "search" => "searches", "fetch" => "reading listings", "exchange" => "the currency exchange", k => k });
    let at = format!("{:02}:{:02}", t / 3600 % 24, t / 60 % 60);
    // On its own: the limiter is locked here.
    std::thread::spawn(move || crate::health::trouble("trade-pause", "The trade site made Lodestone wait", &format!("{mins} min for {what}, at {at}")));
}

impl Limiter {
    /// Requests counted in a window: ours, or what the trade page last reported (the site's count, ours up to then
    /// included, while it can still be in the window) and what we sent since, if that's more. 22 Dec 2026: ours since
    /// weren't added, so the wishlist's price checks and his own searches together ran into the limit.
    fn used(&mut self, kind: &'static str, window: u64, now: Instant) -> usize {
        let own = self.sent.entry(kind).or_default().iter().filter(|t| now.duration_since(**t) < Duration::from_secs(window)).count();
        let since = |at: Instant| self.sent.get(kind).map_or(0, |s| s.iter().filter(|t| **t > at).count());
        let page = self.page.get(kind).filter(|(_, at)| now.duration_since(*at) < Duration::from_secs(window))
            .and_then(|(r, at)| r.iter().filter(|x| x.1 == window).map(|x| x.2).max().map(|n| n as usize + since(*at))).unwrap_or(0);
        let told = self.told.get(kind).filter(|(_, at)| now.duration_since(*at) < Duration::from_secs(window))
            .and_then(|(r, at)| r.iter().filter(|x| x.1 == window).map(|x| x.2).max().map(|n| n as usize + since(*at))).unwrap_or(0);
        own.max(page).max(told)
    }
}

/// The trade page's limit headers (X-Rate-Limit-Ip / -State, and -Account), for "search" or "fetch".
pub fn note_page(kind: &str, rules: &str, state: &str) {
    let kind: &'static str = match kind { "search" => "search", "fetch" => "fetch", _ => return };
    let mut l = limiter().lock().unwrap();
    let mut out = Vec::new();
    for ((max, window), st) in parse_rules(rules).into_iter().zip(state.split(',')) {
        let mut p = st.split(':');
        let used: u32 = p.next().and_then(|x| x.trim().parse().ok()).unwrap_or(0);
        let _ = p.next();
        let penalty: u64 = p.next().and_then(|x| x.trim().parse().ok()).unwrap_or(0);
        if penalty > 0 {
            if l.blocked_until.get(kind).is_none_or(|u| *u <= Instant::now()) { log_limit(&mut l, "page", kind, penalty, &format!("{rules} / {state}")); }
            l.blocked_until.insert(kind, Instant::now() + Duration::from_secs(penalty));
        }
        else if used >= max { l.blocked_until.insert(kind, Instant::now() + Duration::from_secs(window.min(60))); }
        out.push((max, window, used));
    }
    if out.is_empty() { return; }
    // The page's rules are the site's real ones: ours follow them until our own answers say otherwise.
    l.rules.entry(kind).or_insert_with(|| out.iter().map(|r| (r.0, r.1)).collect());
    // The page sends its two limits (per IP and per account) one after the other: keep both (23 Dec: the second used to
    // replace the first).
    let now = Instant::now();
    if let Some((had, at)) = l.page.get(kind) {
        if now.duration_since(*at) < Duration::from_millis(500) { out.extend(had.iter().filter(|h| !out.iter().any(|o| o.0 == h.0 && o.1 == h.1)).copied().collect::<Vec<_>>()); }
    }
    l.page.insert(kind, (out, now));
    drop(l);
    save_use();
}

/// How much is left for a kind of request, by its tightest limit: (left, of, window seconds, seconds blocked).
pub fn room(kind: &'static str) -> (u32, u32, u64, u64) {
    let mut l = limiter().lock().unwrap();
    let now = Instant::now();
    let blocked = l.blocked_until.get(kind).filter(|u| **u > now).map(|u| (*u - now).as_secs() + 1).unwrap_or(0);
    let rules = l.rules.get(kind).cloned().unwrap_or_else(|| default_rules(kind));
    let mut best = (u32::MAX, 0, 0);
    for (max, window) in rules {
        let left = max.saturating_sub(1).saturating_sub(l.used(kind, window, now) as u32);
        if left < best.0 { best = (left, max.saturating_sub(1), window); }
    }
    if best.0 == u32::MAX { best = (0, 0, 0); }
    (best.0, best.1, best.2, blocked)
}

/// For the bar at the bottom of the price window (22 Dec): searches left as (left, of, window seconds) by the tightest
/// limit of a minute or more (the few-seconds one fills and empties by itself), and how many seconds until the next
/// price check could go, counting the listings it has to fetch too.
pub fn search_room() -> (u32, u32, u64, u64) {
    let mut l = limiter().lock().unwrap();
    let now = Instant::now();
    let mut wait = 0;
    for kind in ["search", "fetch"] {
        let blocked = l.blocked_until.get(kind).filter(|u| **u > now).map(|u| (*u - now).as_secs() + 1).unwrap_or(0);
        wait = wait.max(blocked).max(wait_for(&mut l, kind, now).as_secs_f64().ceil() as u64);
    }
    let rules = l.rules.get("search").cloned().unwrap_or_else(|| default_rules("search"));
    let long: Vec<_> = rules.iter().copied().filter(|r| r.1 >= 60).collect();
    let mut best: Option<(u32, u32, u64)> = None;
    for (max, window) in if long.is_empty() { rules } else { long } {
        let of = max.saturating_sub(1);
        let left = of.saturating_sub(l.used("search", window, now) as u32);
        if best.is_none_or(|b| left < b.0) { best = Some((left, of, window)); }
    }
    let (left, of, window) = best.unwrap_or((0, 0, 60));
    (left, of, window, wait)
}

fn limiter() -> &'static Mutex<Limiter> {
    static L: OnceLock<Mutex<Limiter>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(Limiter::default()))
}

fn default_rules(kind: &str) -> Vec<(u32, u64)> {
    // Careful guesses until the site tells us its real numbers.
    match kind {
        "search" | "exchange" => vec![(4, 10), (12, 60), (40, 300)],
        "poeprices" => vec![(3, 10), (20, 300)],
        // Your stash on pathofexile.com: slow and steady.
        "stash" => vec![(8, 10), (30, 60)],
        // Character lists and a character's items (checked live 22 Nov: 10/60s + 50/30min, and 30/60s + 100/30min).
        "chars" => vec![(10, 60), (50, 1800)],
        "items" => vec![(30, 60), (100, 1800)],
        // Travel to Hideout: one per click, so a gentle guess.
        "whisper" => vec![(5, 10), (20, 60)],
        // What you sold (read live 23 Dec 2026): few, and an hour's lockout past 15 in 3 hours.
        "history" => vec![(5, 60), (10, 600), (15, 10_800)],
        _ => vec![(8, 4), (12, 10)],
    }
}

/// "8:10:60,15:60:300" -> [(8, 10), (15, 60)]
fn parse_rules(h: &str) -> Vec<(u32, u64)> {
    h.split(',').filter_map(|r| {
        let mut p = r.split(':');
        Some((p.next()?.trim().parse().ok()?, p.next()?.trim().parse().ok()?))
    }).collect()
}

/// How long until a request of this kind fits under every limit (nothing: now). Not the site's own "slow down".
fn wait_for(l: &mut Limiter, kind: &'static str, now: Instant) -> Duration {
    let rules = l.rules.get(kind).cloned().unwrap_or_else(|| default_rules(kind));
    let sent = l.sent.entry(kind).or_default();
    // Kept as long as the longest limit (the site's 6-hour one: 600 searches in 21600s), so it's counted too
    // (17 Dec: only 30 minutes were kept, and three live searches could use up the 6 hours unseen).
    let longest = rules.iter().map(|r| r.1).max().unwrap_or(1800).max(1800);
    sent.retain(|t| now.duration_since(*t) < Duration::from_secs(longest));
    let mut wait = Duration::ZERO;
    let mut page_full = 0u64;
    for (max, window) in rules.iter().copied() {
        let win = Duration::from_secs(window);
        let recent: Vec<&Instant> = sent.iter().filter(|t| now.duration_since(**t) < win).collect();
        // Keep one request spare under every limit.
        let allowed = max.saturating_sub(1).max(1) as usize;
        if recent.len() >= allowed {
            let oldest = recent[recent.len() - allowed];
            wait = wait.max(win.saturating_sub(now.duration_since(*oldest)));
        }
    }
    // The trade page's own use: if it filled a window, wait for that window (we don't know its oldest request).
    // Only its own count: ours is timed exactly above (22 Dec: a limit we filled ourselves always waited the whole
    // window, so a price check could be refused for 10 seconds when 2 would do).
    if let Some((page, at)) = l.page.get(kind) {
        let since = l.sent.get(kind).map_or(0, |s| s.iter().filter(|t| **t > *at).count()) as u32;
        for (max, window) in rules {
            let full = page.iter().any(|r| r.1 == window && r.2 > 0 && r.2 + since >= max.saturating_sub(1).max(1));
            if full { page_full = page_full.max(window.saturating_sub(now.duration_since(*at).as_secs())); }
        }
    }
    wait.max(Duration::from_secs(page_full))
}

/// Waits (briefly) until a request of this kind is safe, or says how long to wait.
/// Pages of listings go at least this far apart. 23 Dec 2026: reading his shop took five in a second, inside every limit the
/// site states, and it still shut him out of trade for ten minutes.
const APART: Duration = Duration::from_millis(1500);
fn breather(since: Duration) -> Duration { APART.saturating_sub(since) }

#[test]
fn pages_of_listings_are_spaced_out() {
    assert_eq!(breather(Duration::ZERO), APART);
    assert_eq!(breather(Duration::from_millis(1000)), Duration::from_millis(500));
    assert_eq!(breather(Duration::from_secs(60)), Duration::ZERO);
}

fn wait_turn(kind: &'static str) -> Result<(), String> {
    let wait = {
        let mut l = limiter().lock().unwrap();
        let now = Instant::now();
        if let Some(until) = l.blocked_until.get(kind) {
            if *until > now { return Err(format!("The trade site asked us to slow down: try again in {}s", (*until - now).as_secs() + 1)); }
        }
        let gap = if kind == "fetch" { l.sent.get(kind).and_then(|s| s.last()).map_or(Duration::ZERO, |t| breather(now.saturating_duration_since(*t))) } else { Duration::ZERO };
        wait_for(&mut l, kind, now).max(gap)
    };
    if wait > Duration::from_secs(6) {
        return Err(format!("Waiting on the trade site's limit: try again in {}s", wait.as_secs() + 1));
    }
    std::thread::sleep(wait);
    limiter().lock().unwrap().sent.entry(kind).or_default().push(Instant::now());
    Ok(())
}

/// Were you searching on the trade page in the last two minutes? Then the wishlist's own price checks wait (22 Dec).
pub fn page_in_use() -> bool {
    limiter().lock().unwrap().page.values().any(|(_, at)| at.elapsed() < Duration::from_secs(120))
}

/// For the wishlist's own price checks (22 Dec: they went on until 4 searches were left, and his next few hit the
/// site's limit): never while you use the trade page, and at most half of every limit, the rest is yours.
pub fn has_half(kind: &'static str) -> bool { !page_in_use() && has_room(kind, usize::MAX) }

/// For background checks (live searches): is there room for a request of this kind
/// right now, leaving `spare` requests free under every limit for your own price checks?
pub fn has_room(kind: &'static str, spare: usize) -> bool {
    let mut l = limiter().lock().unwrap();
    let now = Instant::now();
    if l.blocked_until.get(kind).map(|u| *u > now).unwrap_or(false) { return false; }
    let rules = l.rules.get(kind).cloned().unwrap_or_else(|| default_rules(kind));
    rules.iter().all(|(max, window)| {
        let recent = l.used(kind, *window, now);
        let allowed = (*max as usize).saturating_sub(1);
        // Limits of an hour or more (a 1-hour lockout if broken): background checks use at most half, the rest is yours.
        let keep = if *window >= 3600 { allowed / 2 } else { spare.min(allowed / 2) };
        recent + keep < allowed
    })
}

fn learn(kind: &'static str, resp: &ureq::Response) {
    let mut l = limiter().lock().unwrap();
    // Limits per IP and (for your own stash) per account: follow both.
    let mut rules: Vec<(u32, u64)> = Vec::new();
    for h in ["X-Rate-Limit-Ip", "X-Rate-Limit-Account"] {
        if let Some(r) = resp.header(h) { rules.extend(parse_rules(r)); }
    }
    if !rules.is_empty() { l.rules.insert(kind, rules); }
    let mut told = Vec::new();
    // The site's own count: if it says we're at a limit, stop until that window passes.
    for (rh, sh) in [("X-Rate-Limit-Ip", "X-Rate-Limit-Ip-State"), ("X-Rate-Limit-Account", "X-Rate-Limit-Account-State")] {
    if let (Some(r), Some(s)) = (resp.header(rh), resp.header(sh)) {
        for ((max, window), state) in parse_rules(r).into_iter().zip(s.split(',')) {
            let mut p = state.split(':');
            let used: u32 = p.next().and_then(|x| x.trim().parse().ok()).unwrap_or(0);
            let _ = p.next();
            let penalty: u64 = p.next().and_then(|x| x.trim().parse().ok()).unwrap_or(0);
            told.push((max, window, used));
            if penalty > 0 { l.blocked_until.insert(kind, Instant::now() + Duration::from_secs(penalty)); }
            else if used >= max { l.blocked_until.insert(kind, Instant::now() + Duration::from_secs(window)); }
        }
    }
    }
    if !told.is_empty() { l.told.insert(kind, (told, Instant::now())); }
}

fn call(kind: &'static str, req: ureq::Request, body: Option<&Value>) -> Result<Value, String> {
    wait_turn(kind)?;
    let req = req.set("User-Agent", UA).set("Accept", "application/json").timeout(Duration::from_secs(15));
    let res = match body { Some(b) => req.send_json(b.clone()), None => req.call() };
    save_use();
    match res {
        Ok(resp) => {
            learn(kind, &resp);
            resp.into_json::<Value>().map_err(|e| format!("The trade site sent something unexpected: {e}"))
        }
        Err(ureq::Error::Status(429, resp)) => {
            let secs: u64 = resp.header("Retry-After").and_then(|v| v.parse().ok()).unwrap_or(60);
            {
                let said = ["X-Rate-Limit-Ip", "X-Rate-Limit-Ip-State", "X-Rate-Limit-Account", "X-Rate-Limit-Account-State"].iter()
                    .filter_map(|h| resp.header(h)).collect::<Vec<_>>().join(" / ");
                let mut l = limiter().lock().unwrap();
                l.blocked_until.insert(kind, Instant::now() + Duration::from_secs(secs));
                log_limit(&mut l, "app", kind, secs, &said);
            }
            save_use();
            Err(format!("The trade site asked us to slow down: try again in {secs}s"))
        }
        Err(ureq::Error::Status(code, resp)) => {
            learn(kind, &resp);
            let msg = resp.into_json::<Value>().ok().and_then(|v| v["error"]["message"].as_str().map(String::from)).unwrap_or_default();
            Err(format!("Trade site error {code}{}", if msg.is_empty() { String::new() } else { format!(": {msg}") }))
        }
        Err(e) => Err(format!("Couldn't reach the trade site: {e}")),
    }
}

/// PoE 2's trade site has one "equipment_filters" group where PoE 1 has "weapon_filters" and "armour_filters"
/// (12 Dec 2026: every PoE 2 search with DPS or armour ticked failed with "Unknown filter group: weapon_filters").
/// Takes a search body ({query, sort}) or a bare query.
pub fn for_game(poe2: bool, q: &Value) -> Value {
    let mut q = q.clone();
    if !poe2 { return q; }
    // get_mut, not q["query"]["filters"]: indexing a missing key adds it as null, and the site then refuses the whole
    // search with "filters must be an object" (14 Dec: Prospero's Coins, whose search has no filters at all).
    let root = if q["query"].is_object() { q.get_mut("query") } else { Some(&mut q) };
    let Some(f) = root.and_then(|r| r.get_mut("filters")).and_then(|f| f.as_object_mut()) else { return q };
    for old in ["weapon_filters", "armour_filters"] {
        let Some(group) = f.remove(old) else { continue };
        if let Some(list) = group["filters"].as_object() {
            let eq = f.entry("equipment_filters").or_insert_with(|| serde_json::json!({ "filters": {} }));
            for (k, v) in list { eq["filters"][k] = v.clone(); }
        }
    }
    q
}

/// Searches; returns (search id, listing ids cheapest first, how many in total).
pub fn search(poe2: bool, league: &str, query: &Value) -> Result<(String, Vec<String>, u64), String> {
    let url = format!("{}/search/{}", api_base(poe2), enc(league));
    let body = for_game(poe2, query);
    let v = call("search", ureq::post(&url), Some(&body))?;
    let id = v["id"].as_str().ok_or("The trade site didn't return a search")?.to_string();
    if poe2 { remember(&id, &body); }
    let ids = v["result"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)).collect();
    Ok((id, ids, v["total"].as_u64().unwrap_or(0)))
}

/// The same, logged in with your POESESSID: the site only runs weighted-sum searches ("Query is too complex") for
/// logged-in users. Same rate limits as any search.
pub fn search_logged_in(poe2: bool, league: &str, query: &Value, sessid: &str) -> Result<(String, Vec<String>, u64), String> {
    let url = format!("{}/search/{}", api_base(poe2), enc(league));
    let req = ureq::post(&url).set("Cookie", &format!("POESESSID={}", sessid.trim()));
    let body = for_game(poe2, query);
    let v = call("search", req, Some(&body))?;
    let id = v["id"].as_str().ok_or("The trade site didn't return a search")?.to_string();
    if poe2 { remember(&id, &body); }
    let ids = v["result"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)).collect();
    Ok((id, ids, v["total"].as_u64().unwrap_or(0)))
}

/// Details for listings from a logged-in search.
pub fn fetch_logged_in(poe2: bool, ids: &[String], search_id: &str, sessid: &str) -> Result<Value, String> {
    if ids.is_empty() { return Ok(serde_json::json!({ "result": [] })); }
    let url = format!("{}/fetch/{}?query={}", api_base(poe2), ids[..ids.len().min(10)].join(","), search_id);
    call("fetch", ureq::get(&url).set("Cookie", &format!("POESESSID={}", sessid.trim())), None)
}

/// The trade site's live feed for a search (a websocket; needs the website login).
pub fn live_url(poe2: bool, league: &str, id: &str) -> String {
    if poe2 { format!("wss://www.pathofexile.com/api/trade2/live/poe2/{}/{id}", enc(league)) }
    else { format!("wss://www.pathofexile.com/api/trade/live/{}/{id}", enc(league)) }
}

/// Travel to Hideout (17 Dec, from Arbiter): the trade site's own button for an instant buyout, one press per click.
/// `token` is the listing's hideout token; when the site says the item is in demand it answers with a `continue`
/// token, sent back with a second click to go anyway.
pub fn travel(poe2: bool, token: &str, cont: Option<&str>, referer: &str, sessid: &str) -> Result<Value, String> {
    let url = format!("{}/whisper", api_base(poe2));
    let mut body = serde_json::json!({ "token": token });
    if let Some(c) = cont { body["continue"] = serde_json::json!(c); }
    let req = ureq::post(&url).set("Cookie", &format!("POESESSID={}", sessid.trim())).set("X-Requested-With", "XMLHttpRequest")
        .set("Origin", "https://www.pathofexile.com").set("Referer", referer);
    call("whisper", req, Some(&body))
}

/// What you sold in a league, newest first (the trade site's Merchant History: name, price, time), signed in with your
/// POESESSID. 23 Dec 2026: pathofexile.com's login reads it for both games.
pub fn sales(poe2: bool, league: &str, sessid: &str) -> Result<Value, String> {
    let url = format!("{}/history/{}{}", api_base(poe2), if poe2 { "poe2/" } else { "" }, enc(league));
    call("history", ureq::get(&url).set("Cookie", &format!("POESESSID={}", sessid.trim())), None)
}

/// Details (price, seller…) for up to 10 listings.
pub fn fetch(poe2: bool, ids: &[String], search_id: &str) -> Result<Value, String> {
    if ids.is_empty() { return Ok(serde_json::json!({ "result": [] })); }
    let url = format!("{}/fetch/{}?query={}", api_base(poe2), ids[..ids.len().min(10)].join(","), search_id);
    call("fetch", ureq::get(&url), None)
}

/// One of the trade site's data lists ("stats", "static"), kept on disk for a day.
fn data(data_dir: &Path, poe2: bool, kind: &str) -> Result<std::sync::Arc<Value>, String> {
    static CACHE: OnceLock<Mutex<HashMap<(bool, String), std::sync::Arc<Value>>>> = OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    if let Some(v) = cache.lock().unwrap().get(&(poe2, kind.to_string())) { return Ok(v.clone()); }
    let path = data_dir.join(format!("trade_{kind}_{}.json", if poe2 { "poe2" } else { "poe1" }));
    let fresh = std::fs::metadata(&path).and_then(|m| m.modified()).ok()
        .and_then(|t| SystemTime::now().duration_since(t).ok()).map(|age| age < Duration::from_secs(86_400)).unwrap_or(false);
    let v: Value = if fresh {
        serde_json::from_str(&std::fs::read_to_string(&path).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?
    } else {
        match call("data", ureq::get(&format!("{}/data/{kind}", api_base(poe2))), None) {
            Ok(v) => { let _ = std::fs::write(&path, v.to_string()); v }
            // Offline: an old copy is better than none.
            Err(e) => serde_json::from_str(&std::fs::read_to_string(&path).map_err(|_| e)?).map_err(|e| e.to_string())?,
        }
    };
    let v = std::sync::Arc::new(v);
    cache.lock().unwrap().insert((poe2, kind.to_string()), v.clone());
    Ok(v)
}

/// The trade site's "static" list as it is (currency ids and names), for the trade helper.
pub fn static_data(data_dir: &Path, poe2: bool) -> Result<std::sync::Arc<Value>, String> { data(data_dir, poe2, "static") }

/// The trade site's stat list as it is (ids and words), for the trade helper's search names.
pub fn stats_json(data_dir: &Path, poe2: bool) -> Result<std::sync::Arc<Value>, String> { data(data_dir, poe2, "stats") }

/// The trade site's stat list.
pub fn stats(data_dir: &Path, poe2: bool) -> Result<StatIndex, String> {
    Ok(StatIndex::from_json(&*data(data_dir, poe2, "stats")?))
}

/// Every line a map can carry, from the same list (Maps page, "Must have").
pub fn map_stats(data_dir: &Path, poe2: bool) -> Result<Vec<filter_core::mapregex::MapExtra>, String> {
    Ok(filter_core::mapregex::map_stats(&*data(data_dir, poe2, "stats")?))
}

/// The trade site's bulk-exchange item ids.
pub fn statics(data_dir: &Path, poe2: bool) -> Result<filter_core::trade::StaticIndex, String> {
    Ok(filter_core::trade::StaticIndex::from_json(&*data(data_dir, poe2, "static")?))
}

/// The trade site's item list (for transfigured gems' search names).
pub fn item_types(data_dir: &Path, poe2: bool) -> Result<filter_core::trade::ItemTypes, String> {
    Ok(filter_core::trade::ItemTypes::from_json(&*data(data_dir, poe2, "items")?))
}

/// Every gem the trade site sells, as it writes them ("Fragments Of The Past"), for gem rows read off the screen.
pub fn gem_names(data_dir: &Path, poe2: bool) -> Vec<String> {
    let Ok(v) = data(data_dir, poe2, "items") else { return Vec::new() };
    v["result"].as_array().into_iter().flatten().filter(|g| g["id"] == "gem")
        .flat_map(|g| g["entries"].as_array().into_iter().flatten())
        .filter(|e| e.get("name").is_none()).filter_map(|e| e["type"].as_str().map(String::from)).collect()
}

/// Bulk exchange search; returns (search id, answer).
pub fn exchange(poe2: bool, league: &str, query: &Value) -> Result<(String, Value), String> {
    let url = format!("{}/exchange/{}", api_base(poe2), enc(league));
    let v = call("exchange", ureq::post(&url), Some(query))?;
    let id = v["id"].as_str().unwrap_or("").to_string();
    if poe2 { remember(&id, query); }
    Ok((id, v))
}

pub fn exchange_url(poe2: bool, league: &str, id: &str) -> String {
    if poe2 {
        return match made(id) {
            Some(q) => filter_core::trade_link::poe2_exchange(league, &q),
            None => filter_core::trade_link::poe2_exchange_id(league, id),
        };
    }
    format!("https://www.pathofexile.com/trade/exchange/{}/{id}", enc(league))
}

#[cfg(test)]
mod for_game_tests {
    #[test]
    fn poe2_moves_weapon_and_armour_filters() {
        let q = serde_json::json!({ "query": { "filters": { "weapon_filters": { "filters": { "dps": { "min": 92.9 } } },
            "armour_filters": { "filters": { "es": { "min": 100 } } }, "type_filters": { "filters": {} } } }, "sort": {} });
        let p2 = super::for_game(true, &q);
        let f = &p2["query"]["filters"];
        assert_eq!(f["equipment_filters"]["filters"]["dps"]["min"], 92.9);
        assert_eq!(f["equipment_filters"]["filters"]["es"]["min"], 100);
        assert!(f.get("weapon_filters").is_none() && f.get("armour_filters").is_none() && f.get("type_filters").is_some());
        assert_eq!(super::for_game(false, &q), q);
    }
}

#[cfg(test)]
mod tests {
    /// 22 Dec: five requests allowed in 10 s (we use four), all four made 8 s ago: 2 seconds to go, not the whole 10.
    #[test]
    fn a_limit_we_filled_ourselves_waits_only_for_the_oldest() {
        use std::time::{Duration, Instant};
        let mut l = super::Limiter::default();
        let now = Instant::now() + Duration::from_secs(100);
        l.rules.insert("whisper", vec![(5, 10)]);
        l.sent.insert("whisper", vec![now - Duration::from_secs(8); 4]);
        assert_eq!(super::wait_for(&mut l, "whisper", now), Duration::from_secs(2));
        // The trade page filled it: we don't know when its oldest one was, so the whole window from what it told us.
        l.page.insert("whisper", (vec![(5, 10, 4)], now - Duration::from_secs(3)));
        assert_eq!(super::wait_for(&mut l, "whisper", now), Duration::from_secs(7));
    }

    #[test]
    fn the_trade_pages_use_counts_with_ours() {
        // "fetch" here: no other test sends fetches (the limiter is shared by the whole test run).
        super::note_page("fetch", "12:4:10,16:12:300", "11:4:0,2:12:0");
        let (left, of, window, blocked) = super::room("fetch");
        assert_eq!((left, of, window, blocked), (0, 11, 4, 0), "the page used 11 of 12 in 4 s: none left with one spare");
        assert!(!super::has_room("fetch", 0));
        super::note_page("fetch", "12:4:10", "3:4:60");
        assert!(super::room("fetch").3 > 50, "a penalty from the site blocks Lodestone too");
        super::note_page("bogus", "1:1:1", "1:1:1");
    }

    /// 23 Dec: the count survives a restart, and so does a "slow down".
    #[test]
    fn the_count_survives_a_restart() {
        use std::time::{Duration, Instant};
        let now = Instant::now() + Duration::from_secs(100_000);
        let mut l = super::Limiter::default();
        l.sent.insert("search", vec![now - Duration::from_secs(30_000), now - Duration::from_secs(200), now - Duration::from_secs(5)]);
        l.blocked_until.insert("fetch", now + Duration::from_secs(60));
        let v = super::kept(&l, 1_000_000, now);
        let mut l2 = super::Limiter::default();
        super::restore(&mut l2, &v, 1_000_020, now + Duration::from_secs(20));
        let later = now + Duration::from_secs(20);
        assert_eq!((l2.used("search", 300, later), l2.used("search", 60, later), l2.used("search", 21600, later)), (2, 1, 2));
        assert!(l2.blocked_until["fetch"] > later + Duration::from_secs(35));
        // The site knows of more than we do (your browser): that counts.
        l2.told.insert("search", (vec![(30, 300, 12)], later));
        assert_eq!(l2.used("search", 300, later), 12);
    }

    #[test]
    fn ours_after_the_pages_report_are_added() {
        use std::time::{Duration, Instant};
        let mut l = super::Limiter::default();
        let now = Instant::now() + Duration::from_secs(1000);
        l.rules.insert("search", vec![(30, 300)]);
        // The page reported 20 used 100 s ago; we sent 3 before that (in the 20) and 6 since: 26.
        l.page.insert("search", (vec![(30, 300, 20)], now - Duration::from_secs(100)));
        let mut sent = vec![now - Duration::from_secs(150); 3];
        sent.extend(vec![now - Duration::from_secs(50); 6]);
        l.sent.insert("search", sent);
        assert_eq!(l.used("search", 300, now), 26);
        assert_eq!(super::wait_for(&mut l, "search", now), Duration::ZERO);
        l.sent.get_mut("search").unwrap().extend(vec![now - Duration::from_secs(10); 3]);
        assert_eq!(super::wait_for(&mut l, "search", now), Duration::from_secs(200), "29 of 30: waits");
    }

    #[test]
    fn poe2_search_without_filters_gets_no_null_filters() {
        // A Prospero's Coin search: a base and two stats, no filters. The site refuses "filters": null.
        let q = serde_json::json!({ "query": { "type": "Prospero's Coin", "stats": [] }, "sort": { "price": "asc" } });
        assert_eq!(super::for_game(true, &q), q);
        let q = serde_json::json!({ "query": { "filters": { "weapon_filters": { "filters": { "dps": { "min": 100 } } } } } });
        assert_eq!(super::for_game(true, &q)["query"]["filters"]["equipment_filters"]["filters"]["dps"]["min"], 100);
    }

    #[test]
    fn rules_from_headers() {
        assert_eq!(super::parse_rules("8:10:60,15:60:300"), vec![(8, 10), (15, 60)]);
        assert!(super::site_url(false, "Standard", "abc").ends_with("/trade/search/Standard/abc"));
        // PoE 2: the new site, with the search the app made packed in; an id it doesn't know stays an id.
        let body = serde_json::json!({ "query": { "type": "Diamond" }, "sort": { "price": "asc" } });
        super::remember("p2test", &body);
        let url = super::site_url(true, "Standard", "p2test");
        assert!(url.starts_with("https://pathofexile2.com/trade/search/poe2/Standard/H4sI"), "{url}");
        assert_eq!(filter_core::trade_link::unpack(url.rsplit('/').next().unwrap()).unwrap(), body["query"]);
        assert_eq!(super::site_url(true, "Standard", "zzz"), "https://pathofexile2.com/trade/search/poe2/Standard/zzz");
        assert_eq!(super::exchange_url(true, "Standard", "zzz"), "https://pathofexile2.com/trade/exchange/poe2/Standard/zzz");
    }

    #[test]
    fn account_name_from_profile_page() {
        let page = "<!DOCTYPE html><html lang=\"en\">\n<head>\n<title>View Profile - Path of Exile - Some_Name#1234</title><meta x>";
        assert_eq!(super::account_from_page(page).as_deref(), Some("Some_Name#1234"));
        assert_eq!(super::account_from_page("<title>Login - Path of Exile</title>"), None);
        assert_eq!(super::account_from_page("no title"), None);
    }
}

// ---------- your stash (wealth tracker) ----------

/// One page of your stash from pathofexile.com, signed in with your POESESSID
/// (it only ever goes to pathofexile.com). Waits out the rate limit instead of failing,
/// since a full stash scan is many requests.
pub fn stash_tab(account: &str, sessid: &str, league: &str, poe2: bool, index: usize, with_tabs: bool) -> Result<Value, String> {
    stash_page("get-stash-items", account, sessid, league, poe2, index, with_tabs)
}

/// One page of your guild's stash (same sign-in, same limits). Errors when you're not in a guild or can't view it.
pub fn guild_stash_tab(account: &str, sessid: &str, league: &str, poe2: bool, index: usize, with_tabs: bool) -> Result<Value, String> {
    stash_page("get-guild-stash-items", account, sessid, league, poe2, index, with_tabs)
}

/// Your characters (name, league, class, level, experience) from pathofexile.com, signed in with your POESESSID.
/// The map tracker reads your level from it (the site no longer sends experience, Nov 2026).
pub fn characters(account: &str, sessid: &str, poe2: bool) -> Result<Value, String> {
    let url = format!("https://www.pathofexile.com/character-window/get-characters?accountName={}&realm={}",
        enc(account), if poe2 { "poe2" } else { "pc" });
    let req = ureq::get(&url).set("Cookie", &format!("POESESSID={}", sessid.trim()));
    // The site counts character lists apart from stash tabs (its own limit: 10 a minute, 50 in 30 minutes).
    match call("chars", req, None) {
        Ok(v) if v.get("error").is_some() => Err(stash_error(&v["error"]["message"].as_str().unwrap_or("").to_string())),
        Ok(v) => Ok(v),
        Err(e) => Err(e),
    }
}

/// Whose website login this POESESSID is: "Name#1234", or None when it isn't logged in. (pathofexile.com/my-account
/// answers 401 to a logged-out session; logged in, its page title is "View Profile - Path of Exile - Name#1234".
/// The old get-account-name call is gone, checked 22 Nov 2026.)
pub fn account_for_session(sessid: &str) -> Result<Option<String>, String> {
    let req = ureq::get("https://www.pathofexile.com/my-account")
        .set("Cookie", &format!("POESESSID={}", sessid.trim())).set("User-Agent", UA).timeout(Duration::from_secs(15));
    match req.call() {
        Ok(r) => Ok(account_from_page(&r.into_string().unwrap_or_default())),
        Err(ureq::Error::Status(401 | 403, _)) => Ok(None),
        Err(e) => Err(format!("Couldn't reach pathofexile.com: {e}")),
    }
}

/// The account name in the "View Profile" page's title.
pub fn account_from_page(html: &str) -> Option<String> {
    let start = html.find("<title>")? + 7;
    let title = &html[start..start + html[start..].find("</title>")?];
    let name = title.trim().strip_prefix("View Profile - Path of Exile - ")?.trim();
    (!name.is_empty()).then(|| name.to_string())
}

/// One character's items (what it wears and its bags) plus `character` (name, level, lastLoginTime = its last zone
/// change, when the site saved it). The map tracker reads it before and after each map visit.
pub fn character_items(account: &str, sessid: &str, character: &str, poe2: bool) -> Result<Value, String> {
    let url = format!("https://www.pathofexile.com/character-window/get-items?accountName={}&realm={}&character={}",
        enc(account), if poe2 { "poe2" } else { "pc" }, enc(character));
    let req = ureq::get(&url).set("Cookie", &format!("POESESSID={}", sessid.trim()));
    match call("items", req, None) {
        Ok(v) if v.get("error").is_some() => Err(stash_error(&v["error"]["message"].as_str().unwrap_or("").to_string())),
        Ok(v) => Ok(v),
        Err(e) => Err(e),
    }
}

fn stash_page(kind: &str, account: &str, sessid: &str, league: &str, poe2: bool, index: usize, with_tabs: bool) -> Result<Value, String> {
    let url = format!("https://www.pathofexile.com/character-window/{kind}?accountName={}&realm={}&league={}&tabs={}&tabIndex={}",
        enc(account), if poe2 { "poe2" } else { "pc" }, enc(league), if with_tabs { 1 } else { 0 }, index);
    let mut tries = 0;
    loop {
        tries += 1;
        let req = ureq::get(&url).set("Cookie", &format!("POESESSID={}", sessid.trim()));
        match call("stash", req, None) {
            Ok(v) if v.get("error").is_some() => return Err(stash_error(&v["error"]["message"].as_str().unwrap_or("").to_string())),
            Ok(v) => return Ok(v),
            Err(e) if tries < 6 && (e.contains("slow down") || e.contains("limit")) => {
                let secs: u64 = e.split("in ").last().and_then(|x| x.trim_end_matches('s').parse().ok()).unwrap_or(10);
                std::thread::sleep(Duration::from_secs(secs.min(90) + 1));
            }
            Err(e) => return Err(stash_error(&e)),
        }
    }
}

fn stash_error(e: &str) -> String {
    if e.contains("403") || e.to_lowercase().contains("forbidden") {
        "Your pathofexile.com login has expired: press \"Log in again\" (or \"Log in with pathofexile.com\" in Settings → Map tracker).".into()
    } else if e.contains("404") || e.to_lowercase().contains("not found") {
        "pathofexile.com couldn't find that account or league: check your account name (with its #1234) and league.".into()
    } else { e.replace("trade site", "pathofexile.com") }
}

#[cfg(test)]
mod guide_tests {
    /// The clicks on his guide's body armour and boots, asked live (two searches, or a few more when nothing is for sale):
    /// `GUIDE_STATS=<trade_stats_poe2.json> GUIDE_LIVE=1 cargo test -p poe-filter-editor guide_gear_live -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn guide_gear_live() {
        let index = filter_core::trade::StatIndex::from_json(&serde_json::from_str(&std::fs::read_to_string(std::env::var("GUIDE_STATS").unwrap()).unwrap()).unwrap());
        let m = |l: &[&str]| l.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        for (slot, base, mods) in [
            ("Body armour", "Runeforged Sleek Jacket", m(&["+198 to maximum Life", "+55 to Spirit", "+25% to Lightning Resistance", "54% reduced Duration of Bleeding on You", "+16% to Cold and Chaos Resistances", "28% increased Runic Ward"])),
            ("Boots", "Daggerfoot Shoes", m(&["+120 to maximum Life", "+26% to Cold Resistance", "+36% to Lightning Resistance", "+31 to Dexterity", "35% increased Movement Speed", "24% increased Runic Ward", "Grants Skill: Decompose"])),
        ] {
            for (q, of, need) in filter_core::trade::guide_queries(slot, base, &mods, &index) {
                println!("{base}: {need} of {of}: {}", q["query"]["stats"]);
                if std::env::var("GUIDE_LIVE").is_err() { continue; }
                let r = super::search(true, "Conquerors of Wraeclast", &q);
                println!("  -> {:?}", r.as_ref().map(|x| x.2));
                if r.map(|x| x.2 > 0).unwrap_or(true) { break; }
                std::thread::sleep(std::time::Duration::from_secs(8));
            }
        }
    }

    /// Rings up to 3 chaos, highest total elemental resistance first, with that total not among the filters (two calls):
    /// `SORT_OUT=<file.json> cargo test -p poe-filter-editor sort_by_a_total_live -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn sort_by_a_total_live() {
        let q = serde_json::json!({ "query": { "status": { "option": "securable" },
            "stats": [{ "type": "and", "filters": [{ "id": "pseudo.pseudo_total_life", "value": { "min": 60 } }] }],
            "filters": { "type_filters": { "filters": { "category": { "option": "accessory.ring" } } }, "trade_filters": { "filters": { "price": { "max": 3, "option": "chaos" } } } } },
            "sort": { "stat.pseudo.pseudo_total_elemental_resistance": "desc" } });
        let (id, ids, n) = super::search(true, "Conquerors of Wraeclast", &q).unwrap();
        let v = super::fetch(true, &ids[..ids.len().min(10)], &id).unwrap();
        println!("{n} found");
        for r in v["result"].as_array().into_iter().flatten() {
            let lines = |k: &str| r["item"][k].as_array().into_iter().flatten().map(|m| m["description"].as_str().or(m.as_str()).unwrap_or("?").to_string()).collect::<Vec<_>>();
            println!("{} {}: {:?} {:?} {:?}", r["listing"]["price"]["amount"], r["listing"]["price"]["currency"], lines("implicitMods"), lines("explicitMods"), lines("pseudoMods"));
        }
        if let Ok(f) = std::env::var("SORT_OUT") { std::fs::write(f, serde_json::to_string(&v).unwrap()).unwrap(); }
    }
}
