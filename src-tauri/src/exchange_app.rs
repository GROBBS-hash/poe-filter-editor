//! Currency Exchange "Convert" (17 Dec 2026, idea from Arbiter): GGG's public hourly digest of the in-game Currency
//! Exchange (no login), the last three published hours added up, and the best routes from one currency to another
//! (core `exchange`). Each hour is 1–3 MB for every league and never changes, so only this league's markets are kept
//! on disk, two days.

use super::*;
use filter_core::exchange::{self, Market, Route};
use std::time::Duration;

/// This league's markets, the newest hour in them, how many hours, and when that was put together.
static CACHE: Mutex<Option<(bool, String, i64, usize, Vec<Market>, i64)>> = Mutex::new(None);

pub(crate) fn unix() -> i64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) }

/// One hour's figures as published, every league. None while that hour isn't out.
pub(crate) fn digest(poe2: bool, h: i64) -> Result<Option<serde_json::Value>, String> {
    let url = if poe2 { format!("https://web.poecdn.com/api/currency-exchange/poe2/{h}") } else { format!("https://web.poecdn.com/api/currency-exchange/{h}") };
    match ureq::get(&url).set("User-Agent", trade_api::UA).timeout(Duration::from_secs(30)).call() {
        Ok(r) => r.into_json().map(Some).map_err(|e| format!("The exchange figures came back unreadable: {e}")),
        Err(ureq::Error::Status(404, _)) => Ok(None),
        Err(e) => Err(format!("Couldn't get the exchange figures: {e}")),
    }
}

/// One hour's markets for this league: from disk, or downloaded (None when GGG hasn't published that hour yet).
fn hour(app: &AppHandle, poe2: bool, league: &str, h: i64) -> Result<Option<Vec<Market>>, String> {
    let dir = app.state::<AppState>().data_dir.join("exchange").join(if poe2 { "poe2" } else { "poe1" });
    let slug: String = league.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
    let file = dir.join(format!("{h}-{slug}.json"));
    if let Ok(s) = std::fs::read_to_string(&file) {
        if let Ok(m) = serde_json::from_str::<Vec<Market>>(&s) { return Ok(Some(m)); }
    }
    let Some(v) = digest(poe2, h)? else { return Ok(None) };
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

// ---------- The helper over the game's Currency Exchange (24 Dec 2026) ----------
// He sells one thing (Auric Gold) and each currency pays differently: "I want to sell it for the most I can get". While
// PoE 2's exchange window is open and something is in "I have", a see-through panel over the window's empty lower half
// ranks Divine, Exalted and Chaos by what the sale is worth, with the gold each costs. The rate of the currency picked
// in the window is read off its "Market ratio" line (and remembered for a while); the others come from the hourly
// figures. A way round through other currencies is only a side note, when it beats the best sale by a lot.

/// Everything is placed from "PLACE ORDER": its middle and top, in window heights (measured on his three 4K pictures).
/// [left, top, width, height] of each part, from there.
type Part = [f32; 4];
const WANT_NAME: Part = [-0.296, -0.0852, 0.150, 0.0315];
const HAVE_NAME: Part = [0.166, -0.0852, 0.142, 0.0315];
const RATIO: Part = [-0.056, -0.1195, 0.112, 0.0215];
const WANT_N: Part = [-0.1185, -0.0790, 0.068, 0.0245];
const HAVE_N: Part = [0.0510, -0.0790, 0.066, 0.0245];
/// The order's own ratio, between the two amounts.
const ORDER_RATIO: Part = [-0.056, -0.0800, 0.112, 0.0235];
const FEE: Part = [-0.058, -0.0320, 0.116, 0.0195];
const ORDERS: Part = [0.300, 0.0060, 0.040, 0.0180];
/// Gold to buy one of these, read off his pictures (48,480 for 404; 6,240 for 39; 9,600 for 12). Others are learnt.
pub(crate) const FEES: [(&str, f64); 3] = [("Exalted Orb", 120.0), ("Chaos Orb", 160.0), ("Divine Orb", 800.0)];

/// What the window says.
#[derive(Debug, Clone, Default, PartialEq)]
struct Seen { want: Option<String>, have: Option<String>, ratio: Option<f64>, want_n: Option<f64>, have_n: Option<f64>, fee: Option<f64>, orders: u32 }

/// Part of the picture as dark letters on white, three times the size: the game's thin italic digits on wood read badly
/// as they are ("404-3 1"), and a lone "1" or a red "7" not at all.
fn clean(px: &[u8], pw: i32, ph: i32, x: i32, y: i32, w: i32, h: i32, copies: i32) -> (Vec<u8>, i32, i32) {
    const K: i32 = 3;
    const PAD: i32 = 24;
    let lum = |xx: i32, yy: i32| -> f32 {
        let i = ((yy.clamp(0, ph - 1) * pw + xx.clamp(0, pw - 1)) * 4) as usize;
        px[i].max(px[i + 1]).max(px[i + 2]) as f32
    };
    let (cw, ch) = (w * K, h * K);
    let (ow, oh) = ((cw + PAD) * copies + PAD, ch + 2 * PAD);
    let mut out = vec![255u8; (ow * oh * 4) as usize];
    for yy in 0..ch {
        for xx in 0..cw {
            let (fx, fy) = (x as f32 + (xx as f32 + 0.5) / K as f32 - 0.5, y as f32 + (yy as f32 + 0.5) / K as f32 - 0.5);
            let (x0, y0) = (fx.floor(), fy.floor());
            let (tx, ty) = (fx - x0, fy - y0);
            let (x0, y0) = (x0 as i32, y0 as i32);
            let v = (lum(x0, y0) * (1.0 - tx) + lum(x0 + 1, y0) * tx) * (1.0 - ty) + (lum(x0, y0 + 1) * (1.0 - tx) + lum(x0 + 1, y0 + 1) * tx) * ty;
            let g = 255.0 - ((v - 110.0) / 90.0).clamp(0.0, 1.0) * 255.0;
            for c in 0..copies {
                let d = (((yy + PAD) * ow + PAD + c * (cw + PAD) + xx) * 4) as usize;
                out[d..d + 3].fill(g as u8);
            }
        }
    }
    (out, ow, oh)
}

fn number(s: &str) -> Option<f64> {
    let s: String = s.chars().filter(|c| c.is_ascii_digit()).collect();
    (!s.is_empty() && s.len() <= 9).then(|| s.parse().ok()).flatten()
}

type Reader<'a> = &'a dyn Fn(Vec<u8>, i32, i32) -> Vec<(String, [f32; 4])>;

/// Reads the window out of a picture of it: `cx`, `py` = the middle and top of "PLACE ORDER" in the picture.
fn read_window(px: &[u8], pw: i32, ph: i32, cx: f32, py: f32, u: f32, names: &[String], read: Reader) -> Seen {
    let text = |p: Part, copies: i32| -> String {
        let (b, w, h) = clean(px, pw, ph, (cx + p[0] * u) as i32, (py + p[1] * u) as i32, (p[2] * u) as i32, (p[3] * u) as i32, copies);
        let mut l = read(b, w, h);
        l.sort_by(|a, b| a.1[0].total_cmp(&b.1[0]));
        let t = l.into_iter().map(|x| x.0).collect::<Vec<_>>().join(" ");
        #[cfg(test)]
        println!("  {p:?}: {t:?}");
        t
    };
    // An amount is read three times side by side (one digit alone isn't seen as text): two that agree are it.
    let amount = |p: Part| -> Option<f64> {
        let t = text(p, 3);
        let n: Vec<f64> = t.split_whitespace().filter_map(number).collect();
        n.iter().find(|a| n.iter().filter(|b| b == a).count() >= 2).copied()
    };
    let name = |p: Part| -> Option<String> {
        let t = text(p, 1);
        if t.trim().len() < 4 { return None; }
        filter_core::runeshape::closest(names, &t).cloned()
    };
    // Coins sit left of the fee: only its last word is the number.
    let fee = text(FEE, 1).split_whitespace().last().and_then(number);
    let orders = text(ORDERS, 1).split('/').next().and_then(number).unwrap_or(0.0) as u32;
    let want_n = amount(WANT_N);
    // A lone "1" or "7" often isn't seen as text at all: then the wanted amount and the order's ratio say it.
    let have_n = amount(HAVE_N).or_else(|| {
        let h = want_n? / exchange::read_ratio(&text(ORDER_RATIO, 1))?;
        (h >= 0.98 && (h / h.round() - 1.0).abs() < 0.02).then(|| h.round())
    });
    Seen { want: name(WANT_NAME), have: name(HAVE_NAME), ratio: exchange::read_ratio(&text(RATIO, 1)), want_n, have_n, fee, orders: orders.min(10) }
}

/// The market's rate from what was read: only when it's believable next to the prices (a misread digit isn't).
fn live_rate(s: &Seen, value: &dyn Fn(&str) -> Option<f64>) -> Option<f64> {
    let r = exchange::exact_ratio(s.ratio?, s.want_n, s.have_n);
    if let (Some(h), Some(w)) = (s.have.as_deref().and_then(value), s.want.as_deref().and_then(value)) {
        if h > 0.0 && w > 0.0 && !(0.1..=10.0).contains(&(r / (h / w))) { return None; }
    }
    Some(r)
}

#[derive(Serialize, Clone, PartialEq)]
struct HelpRow { name: String, icon: Option<String>, n: f64, worth: f64, live: bool, gold: Option<f64>, least: bool }
#[derive(Serialize, Clone, PartialEq)]
struct HelpStep { name: String, icon: Option<String>, n: f64 }
#[derive(Serialize, Clone, PartialEq)]
struct HelpNote { steps: Vec<HelpStep>, worth: f64, more: f64 }
/// `small`: he has orders listed where the panel goes, so only the best sale shows.
#[derive(Serialize, Clone, PartialEq)]
struct HelpView { have: String, qty: f64, rows: Vec<HelpRow>, note: Option<HelpNote>, gold: Option<f64>, small: bool, u: f32 }

fn help_view(markets: &[Market], have: &str, qty: f64, live: &[(String, f64)], fees: &std::collections::HashMap<String, f64>, gold: Option<f64>, orders: u32, u: f32,
    value: &dyn Fn(&str) -> Option<f64>, icon: &dyn Fn(&str) -> Option<String>) -> HelpView {
    let (rows, note) = exchange::sell(markets, have, qty, live, value);
    let costs: Vec<Option<f64>> = rows.iter().map(|r| fees.get(&r.name).map(|f| f * r.n)).collect();
    // Worth pointing out only when all are known and the best sale isn't the cheapest one anyway.
    let least = costs.iter().copied().collect::<Option<Vec<f64>>>().and_then(|c| (0..c.len()).min_by(|a, b| c[*a].total_cmp(&c[*b]))).filter(|i| *i > 0);
    HelpView {
        have: have.into(), qty, gold, small: orders >= 3, u,
        rows: rows.into_iter().zip(costs).enumerate().map(|(i, (r, gold))| HelpRow { icon: icon(&r.name), n: r.n, worth: r.worth, live: r.live, gold, least: least == Some(i), name: r.name }).collect(),
        note: note.map(|n| HelpNote { worth: n.worth, more: n.more, steps: n.steps.into_iter().map(|(name, n)| HelpStep { icon: icon(&name), name, n }).collect() }),
    }
}

/// The figures got lately, however old (a new look is started in the background when they're over 10 minutes old, so the
/// panel never waits for the internet).
fn latest(app: &AppHandle) -> Option<Vec<Market>> {
    static BUSY: AtomicBool = AtomicBool::new(false);
    static NEXT: Mutex<i64> = Mutex::new(0);
    let (poe2, league) = trade_league(app);
    let (m, old) = match CACHE.lock().unwrap().as_ref() {
        Some((g, l, _, _, m, at)) if *g == poe2 && *l == league => (Some(m.clone()), unix() - at >= 600),
        _ => (None, true),
    };
    if old && unix() >= *NEXT.lock().unwrap() && !BUSY.swap(true, Ordering::Relaxed) {
        let app = app.clone();
        thread::spawn(move || {
            let ok = recent(&app).is_ok();
            *NEXT.lock().unwrap() = unix() + if ok { 0 } else { 120 };
            BUSY.store(false, Ordering::Relaxed);
        });
    }
    m
}

fn is_place_order(t: &str) -> bool {
    let t: String = t.to_lowercase().chars().filter(|c| c.is_alphabetic()).collect();
    t.contains("placeorder") || (t.starts_with("place") && t.contains("rder"))
}

/// Where "PLACE ORDER" can be, from the game's corner. The window sits in the middle, or in the middle of what an open
/// panel leaves (0.617 heights): to the left with the inventory open, to the right with only the stash open (28 Dec 2026,
/// his picture: the look stopped short of it, so no panel came up).
fn strip(cw: i32, u: f32) -> (i32, i32, i32, i32) {
    (cw / 2 - (0.40 * u) as i32, (0.27 * u) as i32, (0.80 * u) as i32, (0.05 * u) as i32)
}

/// Rates read off the window count for this long.
const LIVE_FOR: Duration = Duration::from_secs(15 * 60);

pub fn start_helper(app: AppHandle) {
    thread::spawn(move || {
        let (mut shown, mut misses) = (false, 0u32);
        let mut sent: Option<(HelpView, (i32, i32))> = None;
        let mut rates: std::collections::HashMap<(String, String), (f64, std::time::Instant)> = Default::default();
        let mut fees: std::collections::HashMap<String, f64> = FEES.iter().map(|(n, f)| (n.to_string(), *f)).collect();
        let mut fee_seen: Option<(String, f64)> = None;
        let mut gold: Option<f64> = None;
        let mut last_seen: Option<Seen> = None;
        loop {
            thread::sleep(Duration::from_millis(if shown { 700 } else { 900 }));
            let Some(w) = app.get_webview_window("exchange") else { continue };
            if !IN_POE2.load(Ordering::Relaxed) || !keys_zone(&app) || !play_app::runeshape_on(&app) { if shown { play_app::quiet_hide(&w); shown = false; } continue; }
            if !game_in_front() { continue; }
            let Some((x, y, cw, ch)) = game_client_rect() else { continue };
            let u = ch as f32;
            let (sx, sy, sw, sh) = strip(cw, u);
            let found = screen::grab_and_read(x + sx, y + sy, sw, sh).ok()
                .and_then(|g| g.lines.iter().find(|(t, _)| is_place_order(t)).map(|(_, b)| (g.x as f32 + b[0] + b[2] / 2.0, g.y as f32 + b[1])));
            let Some((cx, py)) = found else {
                misses += 1;
                if misses >= 2 { if shown { play_app::quiet_hide(&w); shown = false; } last_seen = None; }
                continue;
            };
            misses = 0;
            let markets = latest(&app).unwrap_or_default();
            let v = values(&app);
            let value = |n: &str| v.get(n).copied();
            let mut names: Vec<String> = v.keys().cloned().collect();
            for m in &markets { for n in [&m.a, &m.b] { if !v.contains_key(n) { names.push(n.clone()); } } }
            names.sort(); names.dedup();
            let (l, t) = ((cx - 0.31 * u) as i32, (py - 0.13 * u) as i32);
            let Ok(g) = screen::grab(l, t, (0.66 * u) as i32, (0.16 * u) as i32) else { continue };
            let seen = read_window(&g.px, g.w, g.h, cx - g.x as f32, py - g.y as f32, u, &names, &|b, w, h| screen::read_bgra(b, w, h).unwrap_or_default());
            // The same twice running, so a half-typed or misread number never sets a price.
            let steady = last_seen.as_ref() == Some(&seen);
            last_seen = Some(seen.clone());
            if !steady { continue; }
            // Nothing to sell yet, or he is buying with the big three themselves: nothing to rank.
            let Some(have) = seen.have.clone().filter(|h| !exchange::SELL_FOR.contains(&h.as_str())) else {
                if shown { play_app::quiet_hide(&w); shown = false; }
                continue;
            };
            if let (Some(want), Some(r)) = (seen.want.clone().filter(|w| *w != have), live_rate(&seen, &value)) {
                rates.insert((have.clone(), want), (r, std::time::Instant::now()));
            }
            rates.retain(|_, r| r.1.elapsed() < LIVE_FOR);
            // What one of a currency costs in gold, once two different readings agree on it.
            if let (Some(want), Some(n), Some(f)) = (&seen.want, seen.want_n, seen.fee) {
                let each = f / n.max(1.0);
                if each >= 1.0 && each.fract() == 0.0 {
                    if fee_seen.as_ref() == Some(&(want.clone(), each)) { fees.insert(want.clone(), each); }
                    fee_seen = Some((want.clone(), each));
                }
            }
            // His own gold, while the inventory is open on the right.
            gold = screen::grab_and_read(x + cw - (0.575 * u) as i32, y + (0.803 * u) as i32, (0.085 * u) as i32, (0.026 * u) as i32).ok()
                .and_then(|g| g.lines.iter().find_map(|(t, _)| number(t))).or(gold);
            let live: Vec<(String, f64)> = rates.iter().filter(|(k, _)| k.0 == have).map(|(k, r)| (k.1.clone(), r.0)).collect();
            let icons = app.state::<AppState>().icons.lock().unwrap().get(&Game::Poe2).cloned().unwrap_or_default();
            let view = help_view(&markets, &have, seen.have_n.unwrap_or(1.0).max(1.0), &live, &fees, gold, seen.orders, u, &value, &|n| icons.get(n).cloned());
            if view.rows.is_empty() { if shown { play_app::quiet_hide(&w); shown = false; } continue; }
            let at = ((cx - 0.338 * u) as i32, (py + 0.215 * u) as i32);
            // "PLACE ORDER" reads a few pixels higher or lower from look to look: that doesn't move the panel.
            let at = sent.as_ref().map(|s| s.1).filter(|o| shown && ((o.0 - at.0).abs().max((o.1 - at.1).abs()) as f32) < 0.008 * u).unwrap_or(at);
            if shown && sent.as_ref().is_some_and(|s| s.0 == view && s.1 == at) { continue; }
            win_place::placing();
            let _ = w.set_size(tauri::PhysicalSize::new((0.676 * u) as u32, (0.365 * u) as u32));
            let _ = w.set_position(PhysicalPosition::new(at.0, at.1));
            let _ = w.set_ignore_cursor_events(true);
            let _ = w.emit("exchange-help", view.clone());
            sent = Some((view, at));
            if !w.is_visible().unwrap_or(false) { play_app::quiet_show(&w); play_app::keep_out_of_pictures(&w); }
            shown = true;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// "PLACE ORDER" is inside the strip wherever the window sits: his 4K pictures' button edges, and the same on 16:10 and ultrawide.
    #[test]
    fn strip_covers_every_place_of_the_window() {
        for (cw, ch) in [(3840, 2160), (2560, 1440), (1920, 1200), (3440, 1440)] {
            let u = ch as f32;
            let (x, _, w, _) = strip(cw, u);
            // Middle, inventory open, stash open; the button is 0.103 heights wide.
            for mid in [0.0, -0.3085, 0.3085] {
                let c = cw as f32 / 2.0 + mid * u;
                assert!(x as f32 <= c - 0.0515 * u && (x + w) as f32 >= c + 0.0515 * u, "{cw}x{ch} at {mid}");
            }
        }
    }

    /// One Alt+R picture: `EXCH_BMP=<bmp> EXCH_PRICES=<poe2.json> EXCH_HOURS=<a;b;c kept in the data folder> cargo test ... exchange_picture -- --ignored --nocapture`
    #[test]
    #[ignore]
    #[cfg(windows)]
    fn exchange_picture() {
        let var = |k: &str| std::env::var(k).unwrap_or_default();
        let hours: Vec<Vec<Market>> = var("EXCH_HOURS").split(';').map(|p| serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()).collect();
        let markets = exchange::combine(&hours);
        let p: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(var("EXCH_PRICES")).unwrap()).unwrap();
        let items = p["items"].as_array().unwrap();
        let chaos = items.iter().find(|i| i["name"] == "Chaos Orb").unwrap()["value"].as_f64().unwrap();
        let v: std::collections::HashMap<String, f64> = items.iter().filter(|i| !i["cat"].as_str().unwrap().starts_with("Unique") && i["cat"] != "SkillGem")
            .map(|i| (i["name"].as_str().unwrap().to_string(), i["value"].as_f64().unwrap() / chaos)).collect();
        let value = |n: &str| v.get(n).copied();
        let names: Vec<String> = v.keys().cloned().collect();
        let b = std::fs::read(var("EXCH_BMP")).unwrap();
        let le = |i: usize| i32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
        let (off, w, h) = (le(10) as usize, le(18), le(22));
        let (hh, flip) = (h.abs(), h > 0);
        let crop = |x: i32, y: i32, cw: i32, ch: i32| -> Vec<u8> {
            (y..y + ch).flat_map(|row| { let r = if flip { hh - 1 - row } else { row }; let s = off + ((r * w + x) * 4) as usize; b[s..s + (cw * 4) as usize].to_vec() }).collect()
        };
        let u = hh as f32;
        let (bx, sy, bw, sh) = strip(w, u);
        let lines = screen::read_bgra(crop(bx, sy, bw, sh), bw, sh).unwrap();
        let (_, t) = lines.iter().find(|l| is_place_order(&l.0)).expect("PLACE ORDER");
        let (cx, py) = (bx as f32 + t[0] + t[2] / 2.0, sy as f32 + t[1]);
        let (l, tp) = ((cx - 0.31 * u) as i32, (py - 0.13 * u) as i32);
        let (gw, gh) = ((0.66 * u) as i32, (0.16 * u) as i32);
        let s = read_window(&crop(l, tp, gw, gh), gw, gh, cx - l as f32, py - tp as f32, u, &names, &|b, w, h| screen::read_bgra(b, w, h).unwrap());
        println!("order at {cx:.0},{py:.0}: {s:?}");
        let live: Vec<(String, f64)> = live_rate(&s, &value).map(|r| (s.want.clone().unwrap(), r)).into_iter().collect();
        let fees = FEES.iter().map(|(n, f)| (n.to_string(), *f)).collect();
        for q in [s.have_n.unwrap_or(1.0), 5.0] {
            println!("{}", serde_json::to_string(&help_view(&markets, s.have.as_deref().unwrap(), q, &live, &fees, None, s.orders, u, &value, &|_| None)).unwrap());
        }
    }

    /// His three Alt+R pictures, read the way the helper reads the screen, and what it would show for them.
    /// `EXCH_BMPS=<a;b;c> EXCH_DIGESTS=<a;b;c> EXCH_PRICES=<poe2.json> cargo test -p poe-filter-editor exchange_shots -- --ignored --nocapture`
    #[test]
    #[ignore]
    #[cfg(windows)]
    fn exchange_shots() {
        let var = |k: &str| std::env::var(k).unwrap_or_default();
        let hours: Vec<Vec<Market>> = var("EXCH_DIGESTS").split(';').map(|p| exchange::markets(&serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap(), "Conquerors of Wraeclast", true)).collect();
        let markets = exchange::combine(&hours);
        let p: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(var("EXCH_PRICES")).unwrap()).unwrap();
        let items = p["items"].as_array().unwrap();
        let chaos = items.iter().find(|i| i["name"] == "Chaos Orb").unwrap()["value"].as_f64().unwrap();
        let v: std::collections::HashMap<String, f64> = items.iter().filter(|i| !i["cat"].as_str().unwrap().starts_with("Unique") && i["cat"] != "SkillGem")
            .map(|i| (i["name"].as_str().unwrap().to_string(), i["value"].as_f64().unwrap() / chaos)).collect();
        let value = |n: &str| v.get(n).copied();
        let names: Vec<String> = v.keys().cloned().collect();
        let mut live = vec![];
        let mut last = Seen::default();
        for path in var("EXCH_BMPS").split(';') {
            let b = std::fs::read(path).unwrap();
            let le = |i: usize| i32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
            let (off, w, h) = (le(10) as usize, le(18), le(22));
            let (hh, flip) = (h.abs(), h > 0);
            let crop = |x: i32, y: i32, cw: i32, ch: i32| -> Vec<u8> {
                (y..y + ch).flat_map(|row| { let r = if flip { hh - 1 - row } else { row }; let s = off + ((r * w + x) * 4) as usize; b[s..s + (cw * 4) as usize].to_vec() }).collect()
            };
            let u = hh as f32;
            let (bx, sy, bw, sh) = strip(w, u);
            let lines = screen::read_bgra(crop(bx, sy, bw, sh), bw, sh).unwrap();
            let (_, t) = lines.iter().find(|l| is_place_order(&l.0)).expect("PLACE ORDER");
            let (cx, py) = (bx as f32 + t[0] + t[2] / 2.0, sy as f32 + t[1]);
            let (l, tp) = ((cx - 0.31 * u) as i32, (py - 0.13 * u) as i32);
            let (gw, gh) = ((0.66 * u) as i32, (0.16 * u) as i32);
            let s = read_window(&crop(l, tp, gw, gh), gw, gh, cx - l as f32, py - tp as f32, u, &names, &|b, w, h| screen::read_bgra(b, w, h).unwrap());
            println!("order at {cx:.0},{py:.0}: {s:?} -> {:?}", live_rate(&s, &value));
            if let Some(r) = live_rate(&s, &value) { live.push((s.want.clone().unwrap(), r)); }
            last = s;
        }
        assert_eq!(live, [("Exalted Orb".to_string(), 404.0), ("Chaos Orb".to_string(), 39.0), ("Divine Orb".to_string(), 12.0 / 7.0)]);
        assert_eq!((last.have.as_deref(), last.have_n, last.want_n, last.fee), (Some("Auric Gold"), Some(7.0), Some(12.0), Some(9600.0)));
        let fees = FEES.iter().map(|(n, f)| (n.to_string(), *f)).collect();
        for (q, l) in [(1.0, &live[..]), (7.0, &live[..]), (7.0, &live[..1]), (7.0, &[][..])] {
            let view = help_view(&markets, "Auric Gold", q, l, &fees, Some(119_540.0), 0, 2160.0, &value, &|_| None);
            println!("{}", serde_json::to_string(&view).unwrap());
        }
        // Does the side note stay quiet for ordinary items? Every item on the exchange, a sale worth a few divines.
        let mut notes = 0;
        let mut all: Vec<&String> = markets.iter().flat_map(|m| [&m.a, &m.b]).filter(|n| v.contains_key(*n)).collect();
        all.sort(); all.dedup();
        for n in &all {
            let q = (3.0 * v["Divine Orb"] / v[*n]).ceil().clamp(1.0, 5000.0);
            if let (rows, Some(r)) = exchange::sell(&markets, n, q, &[], &value) {
                notes += 1;
                println!("note: {q} {n}: {:?} vs {:?}", r, rows.first());
            }
        }
        println!("{notes} notes for {} items", all.len());
    }
}
