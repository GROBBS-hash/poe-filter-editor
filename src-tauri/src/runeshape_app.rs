//! PoE 2 Runeshape Combinations prices over the game (15 Dec 2026; he asked for a price next to each row, like the
//! RuneshapePriceChecker tool, in Lodestone's style). While PoE 2 is in front, a small strip where the panel's title
//! sits is read twice a second; once "Runeshape Combinations" is there, the panel is read, each row priced
//! (`filter_core::runeshape`) and a see-through, click-through window shows the prices right of the rows.

use filter_core::looks::Looks;
use super::*;
use filter_core::runeshape::{price_rows, title, Row};
use std::time::Instant;

#[derive(Serialize, Clone)]
struct RowView {
    /// Row middle, from the window's top, and the row's text height (pixels): the labels follow the game's UI size.
    y: f32,
    h: f32,
    text: String,
    value: Option<f64>,
    high: Option<f64>,
    thin: bool,
    best: bool,
    icon: Option<String>,
    /// A gem row: its price is the trade site's (3rd cheapest seller), not poe.ninja's.
    gem: bool,
    /// A gem row still waiting for the trade site.
    pending: bool,
}

#[derive(Serialize, Clone)]
struct PanelView { rows: Vec<RowView>, divine: Option<f64>, ex_icon: Option<String>, div_icon: Option<String> }

// ---------- Gem rows ("Skill: Repulsion", 16 Dec): poe.ninja has no price for gems, so the trade site is asked ----------

/// What the trade site said about a gem: (exalted, few listed) or nothing, its picture, and how long that holds.
#[derive(Clone)]
struct GemPrice { value: Option<(f64, bool)>, icon: Option<String>, at: Instant, keep: Duration }

/// A gem and the level the row names (27 Dec: the same gem at level 20 and plain in one panel, each its own price).
type GemKey = (String, Option<u32>);

fn gem_cache() -> &'static Mutex<std::collections::HashMap<GemKey, GemPrice>> {
    static C: std::sync::OnceLock<Mutex<std::collections::HashMap<GemKey, GemPrice>>> = std::sync::OnceLock::new();
    C.get_or_init(Default::default)
}

/// The trade site's gem list, loaded once (may fetch it: call before taking the prices lock).
fn gem_list(data_dir: &Path) -> &'static [String] {
    static NAMES: std::sync::OnceLock<Vec<String>> = std::sync::OnceLock::new();
    NAMES.get_or_init(|| trade_api::gem_names(data_dir, true))
}

/// The gem as read → as the trade site writes it ("Fragments of the Past" → "Fragments Of The Past"), or None when
/// it isn't a gem the site knows (a misread).
fn gem_name(data_dir: &Path, read: &str) -> Option<String> {
    let names = gem_list(data_dir);
    if names.is_empty() { return Some(read.to_string()); }
    filter_core::runeshape::closest(names, read).cloned()
}

/// A gem's price if the trade site has answered recently: Some(answer), or None while it hasn't.
fn gem_known(data_dir: &Path, read: &str, level: Option<u32>) -> Option<GemPrice> {
    let Some(name) = gem_name(data_dir, read) else {
        return Some(GemPrice { value: None, icon: None, at: Instant::now(), keep: Duration::MAX });
    };
    gem_cache().lock().unwrap().get(&(name, level)).filter(|g| g.at.elapsed() < g.keep).cloned()
}

/// Asks the trade site about these gems, one after another in the background (inside its rate limits, shared with
/// Ctrl+D), unless a lookup is already running. Prices are kept an hour; a failed lookup is tried again in 2 minutes.
fn ask_gems(app: &AppHandle, reads: Vec<GemKey>) {
    static BUSY: AtomicBool = AtomicBool::new(false);
    if reads.is_empty() || BUSY.swap(true, Ordering::SeqCst) { return; }
    let app = app.clone();
    thread::spawn(move || {
        let data_dir = app.state::<AppState>().data_dir.clone();
        for (read, level) in reads {
            let Some(name) = gem_name(&data_dir, &read) else { continue };
            let key = (name, level);
            if gem_cache().lock().unwrap().get(&key).is_some_and(|g| g.at.elapsed() < g.keep) { continue; }
            wait_for_room();
            let got = look_up_gem(&app, &key.0, level);
            let g = match got {
                Ok((value, icon)) => GemPrice { value, icon, at: Instant::now(), keep: Duration::from_secs(3600) },
                Err(_) => GemPrice { value: None, icon: None, at: Instant::now(), keep: Duration::from_secs(120) },
            };
            gem_cache().lock().unwrap().insert(key, g);
        }
        BUSY.store(false, Ordering::SeqCst);
    });
}

/// Waits (up to a minute) until the trade site's limits leave a search and a fetch to spare for his own Ctrl+D, so a
/// panel of seven gems paces itself instead of failing after four (16 Dec: "Waiting on the trade site's limit").
fn wait_for_room() {
    let start = Instant::now();
    while !(trade_api::has_room("search", 1) && trade_api::has_room("fetch", 1)) && start.elapsed() < Duration::from_secs(60) {
        thread::sleep(Duration::from_millis(500));
    }
}

/// One gem on the PoE 2 trade site, instant buyout, cheapest first: what the 3rd cheapest seller asks (the Ctrl+D
/// window's "sells for about", so a price fixer or two don't decide it), in exalted, and its picture.
fn look_up_gem(app: &AppHandle, name: &str, level: Option<u32>) -> Result<(Option<(f64, bool)>, Option<String>), String> {
    let state = app.state::<AppState>();
    let league = league_app::trade_league_of(app, Game::Poe2)
        .or_else(|| state.prices.lock().unwrap().get(&Game::Poe2).map(|f| f.league.clone())).ok_or("no league")?;
    let (k, rates) = {
        let prices = state.prices.lock().unwrap();
        let f = prices.get(&Game::Poe2).ok_or("no prices")?;
        let k = filter_core::prices::chaos_per_unit(f);
        (k, filter_core::trade::rates(|n| filter_core::prices::price_of(f, None, n, "Currency").map(|v| v * k)))
    };
    trade_gem_price(&league, name, level, k, &rates)
}

/// `k`: chaos per exalted; `rates`: chaos per trade currency.
fn trade_gem_price(league: &str, name: &str, level: Option<u32>, k: f64, rates: &std::collections::HashMap<String, f64>) -> Result<(Option<(f64, bool)>, Option<String>), String> {
    let mut q = serde_json::json!({ "query": { "type": name, "status": { "option": "securable" } }, "sort": { "price": "asc" } });
    // At least that level: a dearer 21 can't be among the cheapest unless it's worth no more.
    if let Some(l) = level { q["query"]["filters"] = serde_json::json!({ "misc_filters": { "filters": { "gem_level": { "min": l } } } }); }
    let (id, ids, total) = trade_api::search(true, league, &q)?;
    if ids.is_empty() { return Ok((None, None)); }
    let fetched = trade_api::fetch(true, &ids, &id)?;
    let icon = fetched["result"][0]["item"]["icon"].as_str().map(String::from);
    let ls = filter_core::trade::listings(&fetched, rates);
    let value = filter_core::trade::summary(&ls).map(|(_, typical)| (typical / k, total < 10));
    Ok((value, icon))
}

pub fn start(app: AppHandle) {
    start_spoils(app.clone());
    start_favours(app.clone());
    thread::spawn(move || {
        let mut misses = 0u32;
        let mut shown = false;
        let mut last_full = Instant::now() - Duration::from_secs(10);
        loop {
            thread::sleep(Duration::from_millis(500));
            let Some(w) = app.get_webview_window("runeshape") else { continue };
            let hide = |w: &tauri::WebviewWindow| play_app::quiet_hide(w);
            if !IN_POE2.load(Ordering::Relaxed) || !keys_zone(&app) || !play_app::runeshape_on(&app) { if shown { hide(&w); shown = false; } continue; }
            if !game_in_front() { continue; } // one of our small windows is in front: leave the prices as they are
            let Some((x, y, _cw, ch)) = game_client_rect() else { continue };
            let u = ch as f32; // PoE's UI scales with the window's height
            // The title strip (cheap): left of the screen, about a ninth of the way down.
            let strip = screen::grab_and_read(x, y + (0.08 * u) as i32, (0.45 * u) as i32, (0.08 * u) as i32);
            let open = strip.map(|g| title(&g.lines).is_some()).unwrap_or(false);
            if !open {
                misses += 1;
                if misses >= 2 && shown { hide(&w); shown = false; }
                continue;
            }
            misses = 0;
            if shown && last_full.elapsed() < Duration::from_millis(1500) { continue; }
            last_full = Instant::now();
            let Ok(g) = screen::grab_and_read(x, y + (0.08 * u) as i32, (0.58 * u) as i32, (0.80 * u) as i32) else { continue };
            let state = app.state::<AppState>();
            let data_dir = state.data_dir.clone();
            gem_list(&data_dir);
            let rows = {
                let prices = state.prices.lock().unwrap();
                let Some(file) = prices.get(&Game::Poe2) else { continue };
                price_rows(&g.lines, file, |read, level| gem_known(&data_dir, read, level).and_then(|p| p.value))
            };
            let Some(rows) = rows.filter(|r| !r.is_empty()) else { continue };
            ask_gems(&app, rows.iter().filter(|r| r.gem && gem_known(&data_dir, &r.name, r.level).is_none()).map(|r| (r.name.clone(), r.level)).collect());
            let divine = state.prices.lock().unwrap().get(&Game::Poe2)
                .and_then(|f| f.items.iter().find(|i| i.name == "Divine Orb").map(|i| i.value));
            let icons = state.icons.lock().unwrap().get(&Game::Poe2).cloned().unwrap_or_default();
            show(&w, &rows, g.x, g.y, u, divine, &icons, &data_dir);
            shown = true;
        }
    });
}

fn show(w: &tauri::WebviewWindow, rows: &[Row], gx: i32, gy: i32, u: f32, divine: Option<f64>, icons: &std::collections::HashMap<String, String>, data_dir: &Path) {
    let right = rows.iter().map(|r| r.area[0] + r.area[2]).fold(0.0f32, f32::max);
    let top = rows.iter().map(|r| r.area[1]).fold(f32::MAX, f32::min) - 0.02 * u;
    let bottom = rows.iter().map(|r| r.area[1] + r.area[3]).fold(0.0f32, f32::max) + 0.02 * u;
    let (wx, wy) = (gx + (right + 0.025 * u) as i32, gy + top as i32);
    let gems: Vec<Option<GemPrice>> = rows.iter().map(|r| if r.gem { gem_known(data_dir, &r.name, r.level) } else { None }).collect();
    // No star while a gem's price is still coming: it could be the best one.
    let waiting = rows.iter().zip(&gems).any(|(r, g)| r.gem && g.is_none());
    let view = PanelView {
        rows: rows.iter().zip(&gems).map(|(r, g)| RowView {
            y: r.area[1] + r.area[3] / 2.0 - top, h: (0.016 * u).max(12.0), text: r.text.clone(), value: r.value, high: r.high,
            thin: r.thin, best: r.best && !waiting,
            icon: if r.gem { g.as_ref().and_then(|g| g.icon.clone()) } else { icons.get(&r.name).cloned() },
            gem: r.gem, pending: r.gem && g.is_none(),
        }).collect(),
        divine,
        // The orbs' pictures after each price (17 Dec, he asked: "it should probably show the icon of the currency").
        ex_icon: icons.get("Exalted Orb").cloned(),
        div_icon: icons.get("Divine Orb").cloned(),
    };
    win_place::placing();
    let _ = w.set_size(tauri::PhysicalSize::new((0.17 * u) as u32, (bottom - top).max(20.0) as u32));
    let _ = w.set_position(PhysicalPosition::new(wx, wy));
    let _ = w.set_ignore_cursor_events(true);
    let _ = w.emit("runeshape-rows", view);
    if !w.is_visible().unwrap_or(false) {
        play_app::quiet_show(w);
        // Never in screen pictures, so the reader always sees the game under it.
        play_app::keep_out_of_pictures(w);
    }
}

// ---------- War Spoils ("Take 1 item", 15 Dec): its stacks show only pictures ----------

/// One cell of the War Spoils grid, shrunk to 20 x 20 RGB for the window to recognise by picture (src/iconMatch.ts).
/// `deferred`: the game's ritual mark is in its bottom right corner (Ritual window: deferred, 19 Dec).
#[derive(Serialize, Clone)]
struct SpoilCell { row: u32, col: u32, px: Vec<u8>, count: Option<u32>, deferred: bool }
// count: the stack size. Windows' reader won't read the small lone number in the corner (tried 15 Dec: cut out, made
// bigger, black on white, side by side: nothing), so it stays None for now and the window prices one of each.

/// `cells`: the filled squares no unique was found in, for the window to match against stackables (only in a grid
/// of 40 squares or fewer: a chest of gear has no stacks, and a rare's squares would be "recognised" as currency).
/// `ex_icon` / `div_icon`: the orbs' pictures, shown after each price (17 Dec, he asked for the currency's icon).
/// `favours`: the Ritual window's grid (19 Dec): gear and stacks mixed, so the window shows only stacks it is sure of.
/// `checked`: Ctrl+D prices for items in it (Ritual window only), which replace the picture's price.
/// `deferred`: squares with the game's ritual mark in their corner (an item he deferred: the mark sits on its bottom
/// right square), for a "Deferred" badge even on items with no price.
#[derive(Serialize, Clone)]
struct SpoilsView { cells: Vec<SpoilCell>, pitch: f32, size: f32, cands: Vec<SpoilCand>, divine: Option<f64>, cols: u32, rows: u32,
    uniques: Vec<SpoilUnique>, ex_icon: Option<String>, div_icon: Option<String>, favours: bool, checked: Vec<Checked>, deferred: Vec<(u32, u32)>,
    looks: Vec<u32>, shapes: Vec<u32>, window: u32,
    /// The empty square under a Ritual item, 20 x 20 RGB (`ITEM_SQUARE`), to tell omens by (src/iconMatch.ts, `matchOnSquare`).
    empty: Vec<u8> }

/// Between two full reads (Ritual window): what each square looks like now (`looks`, row by row; 0 is empty), which have
/// the ritual mark, and where the mouse is in the grid. The window hides a tag whose item is covered and puts back the
/// ones it remembers (src/favourMemory.ts). `shapes`: the same by shape alone, so an item the game turns grey is still
/// known. `window`: goes up with each Ritual window opened.
#[derive(Serialize, Clone)]
struct SpoilsGlance { looks: Vec<u32>, shapes: Vec<u32>, window: u32, deferred: Vec<(u32, u32)>, mouse: Option<(f32, f32)> }

#[derive(Serialize, Clone)]
struct SpoilCand { name: String, icon: String, value: f64 }

/// A unique found in the grid by its picture: its top left square, size in squares, and price (the most-listed one of
/// that name; `more`: another one with the same picture, a Runemastered one, sells for this much). `fell`: poe.ninja's
/// price for it fell this many percent this week (only when it's FELL or worse), so it may already sell for less.
#[derive(Serialize, Clone, Debug)]
struct SpoilUnique { row: u32, col: u32, w: u32, h: u32, name: String, value: f64, more: Option<f64>, sure: bool, fell: Option<f64>, deferred: bool }

/// A week's fall in poe.ninja's price that makes a unique's tag faded with a down arrow (19 Dec: Greentusk was down 91%
/// and poe.ninja still said 27 ex while 10,000 were listed at 1 chaos, 14 ex). poe.ninja follows listings, so after a
/// crash its price runs behind.
const FELL: f64 = -50.0;

/// The grid's size when the close button isn't found (the 8 x 5 grid of stacks, as on his 15 Dec picture).
const SPOIL_COLS: u32 = 8;
const SPOIL_ROWS: u32 = 5;

// ---------- War Spoils gear (17 Dec): uniques told apart by their picture ----------
// He asked: "PoE2 has 3D art on each unique, it should be able to see which icon of the art there is, and it could show
// us a price on each option". A chest of gear opens a bigger grid (12 x 12 on his screen) and each unique has a picture
// of its own; poe.ninja's price list links GGG's pictures (47 px a square, so their size says the item's size).

/// Pixels each way per square, for comparing pictures.
const UN: usize = 10;

/// A unique's picture shrunk to UN px a square, RGBA 0..1 (straight alpha).
struct UniquePic { w: u32, h: u32, px: Vec<f32> }

/// Every unique picture loaded so far, by address. The first War Spoils panel of a session loads them to one side
/// (from disk, downloading any not saved yet), so the first time the prices come a moment later.
fn unique_pics(data_dir: &Path, urls: &[String]) -> std::sync::Arc<std::collections::HashMap<String, UniquePic>> {
    use std::sync::Arc;
    static CACHE: Mutex<Option<Arc<std::collections::HashMap<String, UniquePic>>>> = Mutex::new(None);
    static LOADING: AtomicBool = AtomicBool::new(false);
    static TRIED: Mutex<Option<std::collections::HashSet<String>>> = Mutex::new(None);
    let have = CACHE.lock().unwrap().clone().unwrap_or_default();
    let missing: Vec<String> = {
        let tried = TRIED.lock().unwrap();
        urls.iter().filter(|u| !have.contains_key(*u) && !tried.as_ref().is_some_and(|t| t.contains(*u))).cloned().collect()
    };
    if !missing.is_empty() && !LOADING.swap(true, Ordering::SeqCst) {
        let dir = data_dir.to_path_buf();
        thread::spawn(move || {
            let got = load_unique_pics(&dir, &missing);
            TRIED.lock().unwrap().get_or_insert_with(Default::default).extend(missing);
            let mut all: std::collections::HashMap<String, UniquePic> = std::collections::HashMap::new();
            if let Some(old) = CACHE.lock().unwrap().as_ref() {
                for (k, p) in old.iter() { all.insert(k.clone(), UniquePic { w: p.w, h: p.h, px: p.px.clone() }); }
            }
            all.extend(got);
            *CACHE.lock().unwrap() = Some(Arc::new(all));
            LOADING.store(false, Ordering::SeqCst);
        });
    }
    have
}

/// The pictures at these addresses (GGG's CDN), saved in spoil_pictures/uniques the first time.
fn load_unique_pics(data_dir: &Path, urls: &[String]) -> Vec<(String, UniquePic)> {
    let dir = data_dir.join("spoil_pictures").join("uniques");
    let _ = std::fs::create_dir_all(&dir);
    let mut out = vec![];
    let mut online = true;
    for url in urls {
        // ".../df89e6455f/RunicDiviner.png" → "df89e6455f-RunicDiviner.png"
        let parts: Vec<&str> = url.rsplit('/').take(2).collect();
        if parts.len() < 2 { continue; }
        let name = format!("{}-{}", parts[1], parts[0]);
        if !name.chars().all(|c| c.is_ascii_alphanumeric() || "-_.%".contains(c)) || !name.ends_with(".png") { continue; }
        let file = dir.join(&name);
        if !file.is_file() {
            if !online || !url.starts_with("https://") { continue; }
            match ureq::get(url).set("User-Agent", crate::trade_api::UA).timeout(Duration::from_secs(10)).call() {
                Ok(resp) => {
                    let mut bytes = vec![];
                    if std::io::Read::read_to_end(&mut resp.into_reader(), &mut bytes).is_err() || bytes.is_empty() { continue; }
                    let _ = std::fs::write(&file, &bytes);
                }
                // Too many asks, or no internet: try again next session.
                Err(ureq::Error::Status(429, _)) | Err(ureq::Error::Transport(_)) => { online = false; continue; }
                Err(_) => continue,
            }
            thread::sleep(Duration::from_millis(80));
        }
        let Ok(bytes) = std::fs::read(&file) else { continue };
        let Ok(img) = image::load_from_memory_with_format(&bytes, image::ImageFormat::Png) else { continue };
        let img = img.to_rgba8();
        let (pw, ph) = (((img.width() as f32 / 47.0).round() as u32).max(1), ((img.height() as f32 / 47.0).round() as u32).max(1));
        let px = shrink_rgba(img.as_raw(), img.width() as usize, img.height() as usize, pw as usize * UN, ph as usize * UN);
        let (w, h) = item_size(url).filter(|&(w, h)| w >= pw && h >= ph).unwrap_or((pw, ph));
        out.push((url.clone(), UniquePic { w, h, px: centred(&px, pw as usize * UN, ph as usize * UN, w as usize * UN, h as usize * UN) }));
    }
    out
}

/// How many squares the item takes in the game, from its picture's address (".../image/<base64 of [25,14,{f,w,h,..}]>/...").
/// The picture itself can be narrower: 26 Dec, his read-1798278446, Nazir's Judgement is 2 x 4 with a picture one square
/// wide, so it was never found (17 uniques: slim staves and maces, round shields).
fn item_size(url: &str) -> Option<(u32, u32)> {
    use base64::Engine;
    let b = url.split("/image/").nth(1)?.split('/').next()?.trim_end_matches('=');
    let j: serde_json::Value = serde_json::from_slice(&base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(b).ok()?).ok()?;
    let of = |k: &str| j.get(2)?.get(k)?.as_u64().filter(|n| (1..=4).contains(n)).map(|n| n as u32);
    Some((of("w")?, of("h")?))
}

/// An RGBA picture in the middle of a bigger see-through one, the way the game draws a slim item in its squares.
fn centred(px: &[f32], pw: usize, ph: usize, w: usize, h: usize) -> Vec<f32> {
    let (dx, dy) = ((w - pw) / 2, (h - ph) / 2);
    let mut out = vec![0f32; w * h * 4];
    for y in 0..ph {
        let to = ((y + dy) * w + dx) * 4;
        out[to..to + pw * 4].copy_from_slice(&px[y * pw * 4..(y + 1) * pw * 4]);
    }
    out
}

/// A box filter: an RGBA picture as ow x oh RGBA 0..1, colour averaged by alpha (straight alpha out).
fn shrink_rgba(px: &[u8], pw: usize, ph: usize, ow: usize, oh: usize) -> Vec<f32> {
    let mut out = vec![0f32; ow * oh * 4];
    for j in 0..oh {
        for i in 0..ow {
            let (x0, x1) = (pw * i / ow, (pw * (i + 1)).div_ceil(ow).max(pw * i / ow + 1).min(pw));
            let (y0, y1) = (ph * j / oh, (ph * (j + 1)).div_ceil(oh).max(ph * j / oh + 1).min(ph));
            let (mut s, mut a, mut n) = ([0f32; 3], 0f32, 0f32);
            for y in y0..y1 {
                for x in x0..x1 {
                    let k = (y * pw + x) * 4;
                    let al = px[k + 3] as f32 / 255.0;
                    for c in 0..3 { s[c] += px[k + c] as f32 * al; }
                    a += al;
                    n += 1.0;
                }
            }
            let o = (j * ow + i) * 4;
            for c in 0..3 { out[o + c] = if a > 0.0 { s[c] / a / 255.0 } else { 0.0 }; }
            out[o + 3] = a / n.max(1.0);
        }
    }
    out
}

/// A box filter: the screen box (x, y, w, h) of a BGRA picture as ow x oh RGB 0..1.
#[allow(clippy::too_many_arguments)]
fn shrink_box(px: &[u8], pw: i32, ph: i32, x: f32, y: f32, w: f32, h: f32, ow: usize, oh: usize) -> Vec<f32> {
    let mut out = vec![0f32; ow * oh * 3];
    for j in 0..oh {
        for i in 0..ow {
            let (x0, x1) = (x + w * i as f32 / ow as f32, x + w * (i + 1) as f32 / ow as f32);
            let (y0, y1) = (y + h * j as f32 / oh as f32, y + h * (j + 1) as f32 / oh as f32);
            let (mut s, mut n) = ([0u32; 3], 0u32);
            for yy in (y0 as i32)..(y1.ceil() as i32).max(y0 as i32 + 1) {
                for xx in (x0 as i32)..(x1.ceil() as i32).max(x0 as i32 + 1) {
                    if xx < 0 || yy < 0 || xx >= pw || yy >= ph { continue; }
                    let k = ((yy * pw + xx) * 4) as usize;
                    s[0] += px[k + 2] as u32; s[1] += px[k + 1] as u32; s[2] += px[k] as u32;
                    n += 1;
                }
            }
            for c in 0..3 { out[(j * ow + i) * 3 + c] = s[c] as f32 / n.max(1) as f32 / 255.0; }
        }
    }
    out
}

/// How far a box of the screen (RGB) is from a picture (RGBA) laid over the box's background (its darkest corner),
/// the picture brightened or darkened to fit first (the game draws some items lighter), as src/iconMatch.ts does.
/// Or drawn see-through, whichever fits better: the Ritual window shows some items faded (19 Dec: an Oaksworn shield
/// on his picture, d 0.011 with five other shields within 0.006; as see-through, 0.003 and the next 3x further).
/// `mark`: a deferred item in the Ritual window: the game's ritual mark over its bottom right corner and the white frame
/// some have are left out (19 Dec: a deferred Greentusk wasn't found, the one under it was).
fn pic_distance(cell: &[f32], pic: &[f32], w: usize, h: usize, mark: bool) -> f32 {
    let at = |x: usize, y: usize| { let i = (y * w + x) * 3; [cell[i], cell[i + 1], cell[i + 2]] };
    // The Ritual window's orange corner marks (an item he can pay for) over an item's top left and bottom right, a big
    // share of a one-square item (19 Dec: his Beira's Anguish and Gifts from Above, 0.078 and 0.084 with them, 0.013
    // and 0.019 without). Only orange there is left out: leaving the corners out whatever was in them let near-empty
    // pictures fit a square of a bigger item, and his Greentusks went.
    const CORNER: usize = UN * 2 / 5;
    let orange = |i: usize| { let (r, g, b) = (cell[i * 3], cell[i * 3 + 1], cell[i * 3 + 2]); r > 0.30 && r - b > 0.15 && r >= g };
    let skip = |i: usize| { let (x, y) = (i % w, i / w); (((x < CORNER && y < CORNER) || (x + CORNER >= w && y + CORNER >= h)) && orange(i))
        || mark && (x == 0 || y == 0 || x + 1 == w || y + 1 == h || (x + UN / 2 >= w && y + UN / 2 >= h)) };
    let corners = if mark { vec![at(w - 2, 1), at(1, h - 2), at(1, 1)] } else { vec![at(w - 1, h - 1), at(w - 1, 0), at(0, h - 1), at(0, 0)] };
    let bg = corners.into_iter().min_by(|a, b| (a[0] + a[1] + a[2]).total_cmp(&(b[0] + b[1] + b[2]))).unwrap();
    let (mut num, mut den) = (0f32, 0f32);
    // See-through: background + t x (picture - background) where the picture is, t fitted to the box.
    let (mut fnum, mut fden) = (0f32, 0f32);
    for i in 0..w * h {
        if skip(i) { continue; }
        let a = pic[i * 4 + 3];
        for k in 0..3 {
            let p = pic[i * 4 + k] * a;
            num += p * (cell[i * 3 + k] - bg[k] * (1.0 - a));
            den += p * p;
            let f = a * (pic[i * 4 + k] - bg[k]);
            fnum += f * (cell[i * 3 + k] - bg[k]);
            fden += f * f;
        }
    }
    let g = if den > 0.0 { (num / den).clamp(0.6, 1.8) } else { 1.0 };
    let t = if fden > 0.0 { (fnum / fden).clamp(0.15, 1.2) } else { 1.0 };
    let (mut s, mut sf, mut n) = (0f32, 0f32, 0usize);
    for i in 0..w * h {
        if skip(i) { continue; }
        let a = pic[i * 4 + 3];
        for k in 0..3 {
            s += (cell[i * 3 + k] - ((pic[i * 4 + k] * g).min(1.0) * a + bg[k] * (1.0 - a))).powi(2);
            sf += (cell[i * 3 + k] - (bg[k] + t * a * (pic[i * 4 + k] - bg[k]))).powi(2);
        }
        n += 1;
    }
    s.min(sf) / n.max(1) as f32
}

/// The game's ritual mark on a deferred item's bottom right square (19 Dec, his Ritual window): a white ring with a
/// sign in it, over the square's bottom right (0.58 to 0.98 of it each way), drawn the same on every item. Shrunk to
/// 16 x 16: '#' white in all four he had, '.' dark in all four, ' ' anything (the item shows through).
const MARK: [&str; 16] = [
    "    ... ..... . ",
    " . ..........   ",
    "...... ### .. . ",
    "  ....##.###... ",
    "... #  # # ## . ",
    "...###  #  # #  ",
    ".. # ## # ## ## ",
    "..#  ### ##   # ",
    "..#  ### ### .# ",
    "..#. #     ##.# ",
    "..#  #. #   #.# ",
    ".. # # ###  # # ",
    "...# #. ##. ##  ",
    "... ##..# . # . ",
    "  .. #  #  ##.. ",
    "                ",
];

/// Has the square at (x, y), `s` wide, the ritual mark in its corner? On his five pictures with deferred items the
/// mark's white parts were all bright and 150-172 brighter than its dark parts; nowhere else (15 pictures, every
/// square, white feathers and silver shields included) more than 55.
fn deferred_mark(px: &[u8], pw: i32, ph: i32, x: f32, y: f32, s: f32) -> bool {
    const N: usize = 16;
    let grey = |xx: f32, yy: f32| -> f32 {
        let (xi, yi) = (xx as i32, yy as i32);
        if xi < 0 || yi < 0 || xi >= pw || yi >= ph { return 0.0; }
        let k = ((yi * pw + xi) * 4) as usize;
        (px[k] as f32 + px[k + 1] as f32 + px[k + 2] as f32) / 3.0
    };
    let (mut lit, mut white, mut nw, mut dark, mut nd) = (0usize, 0f32, 0usize, 0f32, 0usize);
    for (j, line) in MARK.iter().enumerate() {
        for (i, ch) in line.bytes().enumerate() {
            if ch == b' ' { continue; }
            let mut v = 0.0;
            for (fx, fy) in [(0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.75, 0.75)] {
                v += grey(x + s * (0.58 + 0.40 * (i as f32 + fx) / N as f32), y + s * (0.58 + 0.40 * (j as f32 + fy) / N as f32)) / 4.0;
            }
            if ch == b'#' { white += v; nw += 1; if v > 130.0 { lit += 1; } } else { dark += v; nd += 1; }
        }
    }
    nw > 0 && nd > 0 && lit * 10 > nw * 8 && white / nw as f32 - dark / nd as f32 > 100.0
}

// The Ritual window's corner ornaments (24 Dec, his read-1798106028 and -115: "the prices are sort of not on the items").
// Every piece of gear has one over its top left square and one over its bottom right, orange when he can pay for it and
// grey when he can't; stacks have none, and a deferred item has the ritual mark at the bottom right instead. So they
// say where each item starts and ends. Without them a faint item (six of them that evening) looked close enough to
// smaller pictures, and parts of it got tags: a 2 x 2 helmet on a 2 x 3 sword, The Last Flame on an omen.
// 12 x 12 brightness (x10, less its average) over the outer 0.24 of a square, averaged from six items.
const ORN_START: [i8; 144] = [
    24, 24, 23, 17, 19, 19, 13, 12, 8, 9, 11, 11,
    21, 20, 24, 21, 19, 14, 12, 11, 13, 2, 3, 6,
    19, 19, 9, 2, -1, 2, -1, -4, 9, 7, -6, -14,
    11, 11, 4, 6, 10, 12, 10, 7, 8, 6, 11, -11,
    8, 6, 1, -2, -5, -6, -4, 1, -4, -9, 6, -11,
    7, 4, -1, 3, -7, -9, -7, -2, 6, -4, -1, -13,
    6, -3, -4, 3, -9, -9, -11, -8, 6, 5, 1, -15,
    5, -6, -9, 5, -1, -10, -11, -6, -2, -5, 8, -15,
    0, -6, -11, -4, 4, 0, 2, -2, -5, -9, 2, -10,
    -5, -8, -9, -11, -14, -9, -9, -11, -6, -5, -1, -10,
    -4, -9, -12, -12, -12, -10, -8, -4, -2, -3, -2, -10,
    -4, -1, -14, -14, -13, -13, -12, -10, -11, -10, -11, -10,
];
const ORN_END: [i8; 144] = [
    -10, -9, -8, -7, -8, -10, -12, -12, -13, 8, 11, 6,
    -7, -2, 0, 2, 7, 4, -3, -13, -13, 9, 12, 8,
    -8, -2, 19, 20, 19, 23, 31, 24, 12, 9, 14, 17,
    -7, -5, 13, 10, 6, 1, -1, 17, 12, -1, 0, 16,
    -8, -8, 13, 14, 10, 11, 13, 20, 22, 5, 4, 14,
    -10, -9, 14, 2, 1, 2, 3, 1, 0, 10, 8, 9,
    -14, -12, 3, -4, 5, 7, -10, -11, -9, -2, 9, 6,
    -14, -16, -10, 0, 7, 3, -12, -11, -11, -10, -1, 10,
    -12, -16, -1, -7, 1, 2, -12, -9, -11, -13, -1, 9,
    -11, -7, 0, -10, -4, 11, -2, -13, -12, -11, -2, 4,
    2, 3, -3, -12, -10, 2, 1, -9, -9, -9, -5, 1,
    -5, -7, -7, -7, -8, -9, -2, 1, -2, -1, -5, 2,
];
const ORN: f32 = 0.24;

/// How much a square's corner looks like the ornament (1 = the same shape, whatever its colour or how faint it is).
/// On his three pictures: top left 0.86-0.99 on items, at most 0.73 anywhere else; bottom right 0.68-0.96, at most 0.44.
#[allow(clippy::too_many_arguments)]
fn ornament(px: &[u8], pw: i32, ph: i32, x: f32, y: f32, s: f32, end: bool) -> f32 {
    const N: usize = 12;
    let grey = |xx: f32, yy: f32| -> f32 {
        let (xi, yi) = ((xx as i32).clamp(0, pw - 1), (yy as i32).clamp(0, ph - 1));
        let k = ((yi * pw + xi) * 4) as usize;
        (px[k] as f32 + px[k + 1] as f32 + px[k + 2] as f32) / 3.0
    };
    let tpl = if end { &ORN_END } else { &ORN_START };
    let tn = tpl.iter().map(|&v| (v as f32).powi(2)).sum::<f32>().sqrt();
    let (x, y) = if end { (x + s * (1.0 - ORN), y + s * (1.0 - ORN)) } else { (x, y) };
    let (st, nudge) = (s * ORN / N as f32, s * 0.02);
    let mut best = -1f32;
    for (dx, dy) in [-1.0f32, 0.0, 1.0].into_iter().flat_map(|a| [-1.0f32, 0.0, 1.0].map(|b| (a * nudge, b * nudge))) {
        let mut q = [0f32; N * N];
        for (i, v) in q.iter_mut().enumerate() {
            let (cx, cy) = ((i % N) as f32, (i / N) as f32);
            for (fx, fy) in [(0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.75, 0.75)] { *v += grey(x + dx + (cx + fx) * st, y + dy + (cy + fy) * st) / 4.0; }
        }
        let m = q.iter().sum::<f32>() / (N * N) as f32;
        let qn = q.iter().map(|v| (v - m).powi(2)).sum::<f32>().sqrt();
        if qn > 1.0 { best = best.max(q.iter().zip(tpl).map(|(v, &t)| (v - m) * t as f32).sum::<f32>() / (qn * tn)); }
    }
    best
}

/// Where the Ritual window's items start and end, square by square.
/// `half`: something like a start, maybe with the item's own picture over it.
/// `s`, `e`: how much each square looks like a start and an end.
struct Edges { start: Vec<bool>, half: Vec<bool>, end: Vec<bool>, s: Vec<f32>, e: Vec<f32>, cols: u32, rows: u32 }

impl Edges {
    /// `marked`: squares with the ritual mark, which sits where the end ornament would be.
    #[allow(clippy::too_many_arguments)]
    fn read(px: &[u8], pw: i32, ph: i32, ox: f32, oy: f32, pitch: f32, size: f32, cols: u32, rows: u32, filled: &[bool], marked: &[bool]) -> Edges {
        let look = |i: usize, end: bool| ornament(px, pw, ph, ox + (i as u32 % cols) as f32 * pitch, oy + (i as u32 / cols) as f32 * pitch, size, end);
        let n = (cols * rows) as usize;
        let starts: Vec<f32> = (0..n).map(|i| if filled[i] { look(i, false) } else { 0.0 }).collect();
        let ends: Vec<f32> = (0..n).map(|i| if filled[i] { look(i, true) } else { 0.0 }).collect();
        Edges { start: starts.iter().map(|&s| s > 0.80).collect(), half: starts.iter().map(|&s| s > 0.55).collect(),
            end: (0..n).map(|i| marked[i] || ends[i] > 0.57).collect(), s: starts, e: ends, cols, rows }
    }
    /// Could an item of this size sit here at all? Its own picture can cover most of its corner marks (27 Dec: Blueflame
    /// Bracers' end 0.54, Arakaali's Gift's start 0.71, Blistering Bond's end 0.39), so this only rules out boxes with
    /// nothing like a corner, or with another item's in them; the picture decides (`find_on_square`).
    fn could_fit(&self, row: u32, col: u32, w: u32, h: u32, marked: &[bool]) -> bool {
        let at = |r: u32, c: u32| (r * self.cols + c) as usize;
        let (first, last) = (at(row, col), at(row + h - 1, col + w - 1));
        (marked[last] || self.e[last] > 0.33 && self.s[first] > 0.5)
            && (row..row + h).all(|r| (col..col + w).all(|c| { let i = at(r, c); (i == first || !self.start[i]) && (i == last || !marked[i] && self.e[i] < 0.75) }))
    }
    /// An item found here by its picture: its corners are where they are, however they looked.
    fn found(&mut self, row: u32, col: u32, w: u32, h: u32) {
        for r in row..row + h { for c in col..col + w { let i = (r * self.cols + c) as usize; self.start[i] = false; self.end[i] = false; } }
        self.start[(row * self.cols + col) as usize] = true;
        self.end[((row + h - 1) * self.cols + col + w - 1) as usize] = true;
    }
    /// Can an item of this size sit here? It ends on an end; it starts on a start, or (deferred: a frame can cover that
    /// corner) has the ritual mark; and no other item starts or ends inside it.
    fn fits(&self, row: u32, col: u32, w: u32, h: u32, marked: &[bool]) -> bool {
        let at = |r: u32, c: u32| (r * self.cols + c) as usize;
        let (first, last) = (at(row, col), at(row + h - 1, col + w - 1));
        self.end[last] && (self.start[first] || marked.get(last).copied().unwrap_or(false))
            && (row..row + h).all(|r| (col..col + w).all(|c| { let i = at(r, c); (i == first || !self.start[i]) && (i == last || !self.end[i]) }))
    }
    /// The same with only half a start (26 Dec, his read-1798278446: The Wicked Quill's tip covers its corner mark, 0.63).
    /// Empty squares' own pattern can look like that too (up to 0.63), so it only counts for a picture beyond doubt.
    fn half_fits(&self, row: u32, col: u32, w: u32, h: u32) -> bool {
        let at = |r: u32, c: u32| (r * self.cols + c) as usize;
        let (first, last) = (at(row, col), at(row + h - 1, col + w - 1));
        self.end[last] && self.half[first] && !self.start[first]
            && (row..row + h).all(|r| (col..col + w).all(|c| { let i = at(r, c); !self.start[i] && (i == last || !self.end[i]) }))
    }
    /// The size (w, h) of the item that starts on this square: up to its nearest end, with no other item starting on the
    /// way (26 Dec, his read-1798279148: a 2 x 3 robe was taken for 1 x 5, down to the charm under it, so the omen between
    /// them was never priced). Nothing is wider than 2 or taller than 4.
    fn size_at(&self, row: u32, col: u32) -> Option<(u32, u32)> {
        if !self.start[(row * self.cols + col) as usize] { return None; }
        let clear = |r1: u32, c1: u32| (row..=r1).all(|r| (col..=c1).all(|c| (r, c) == (row, col) || !self.start[(r * self.cols + c) as usize]));
        (row..self.rows.min(row + 4)).flat_map(|r| (col..self.cols.min(col + 2)).map(move |c| (r, c)))
            .filter(|&(r, c)| self.end[(r * self.cols + c) as usize] && clear(r, c)).map(|(r, c)| (c - col + 1, r - row + 1)).min_by_key(|(w, h)| w * h)
    }
    /// For a tag already up: no other item is in the way. Looser than `fits`, since the mouse over an
    /// item lights a frame over its corners.
    fn may_stay(&self, row: u32, col: u32, w: u32, h: u32) -> bool {
        let at = |r: u32, c: u32| (r * self.cols + c) as usize;
        let (first, last) = (at(row, col), at(row + h - 1, col + w - 1));
        let other = |r: u32, c: u32| self.size_at(r, c).is_some_and(|(iw, ih)| (r, c, iw, ih) != (row, col, w, h)
            && r < row + h && row < r + ih && c < col + w && col < c + iw);
        !(0..self.rows).any(|r| (0..self.cols).any(|c| other(r, c)))
            && (row..row + h).all(|r| (col..col + w).all(|c| { let i = at(r, c); (i == first || !self.start[i]) && (i == last || !self.end[i]) }))
    }
    /// The squares under gear bigger than one square: no stack can be there. `taken`: the squares of uniques already found.
    fn gear(&self, taken: &[bool]) -> Vec<bool> {
        let mut out = vec![false; self.start.len()];
        for i in 0..self.start.len() as u32 {
            if taken[i as usize] { continue; }
            let (row, col) = (i / self.cols, i % self.cols);
            let Some((w, h)) = self.size_at(row, col).filter(|&s| s != (1, 1)) else { continue };
            for r in row..row + h { for c in col..col + w { out[(r * self.cols + c) as usize] = true; } }
        }
        out
    }
}

/// A War Spoils square with something in it (20 x 20 RGB from `shrink`): an empty one is dark grey; an item sits on
/// a coloured square (blue, or red when he can't use it) or is bright itself.
fn spoil_filled(c: &[u8]) -> bool {
    let n = c.len() / 3;
    let (mut br, mut sat, mut bright) = (0u32, 0u32, 0usize);
    for p in c.chunks(3) {
        let (r, g, b) = (p[0] as u32, p[1] as u32, p[2] as u32);
        br += (r + g + b) / 3;
        sat += r.max(g).max(b) - r.min(g).min(b);
        if r + g + b > 306 { bright += 1; }
    }
    sat as f32 / n as f32 > 30.0 || bright * 100 > n * 8 || br as f32 / n as f32 > 51.0
}

/// The empty square the Ritual window draws under an item, at 105 px (one square at 4K): learnt from his read-1798338766
/// (`favours_shot` with SQUARE_PNG).
const ITEM_SQUARE: &[u8] = include_bytes!("../assets/ritual_square.png");

/// The empty square the way `shrink` cuts a square out of the screen.
fn empty_cell() -> Vec<u8> {
    let Ok(sq) = image::load_from_memory(ITEM_SQUARE).map(|i| i.to_rgb8()) else { return vec![] };
    let px: Vec<u8> = sq.pixels().flat_map(|p| [p[2], p[1], p[0], 255]).collect();
    shrink(&px, sq.width() as i32, sq.height() as i32, 0.0, 0.0, sq.width() as f32 * FAV_SIZE / FAV_PITCH)
}

/// Empty squares for a box of w x h, shrunk the way `shrink_box` shrinks the box on screen.
fn empty_box(w: u32, h: u32, gap: f32) -> Vec<f32> {
    static SQUARE: std::sync::OnceLock<image::RgbImage> = std::sync::OnceLock::new();
    let sq = SQUARE.get_or_init(|| image::load_from_memory(ITEM_SQUARE).map(|i| i.to_rgb8()).unwrap_or_else(|_| image::RgbImage::new(105, 105)));
    let n = sq.width();
    let (bw, bh) = (w * n, h * n);
    let mut px = vec![0u8; (bw * bh * 4) as usize];
    for (i, p) in px.chunks_mut(4).enumerate() {
        let c = sq.get_pixel(i as u32 % bw % n, i as u32 / bw % n);
        (p[0], p[1], p[2]) = (c[2], c[1], c[0]);
    }
    shrink_box(&px, bw as i32, bh as i32, 0.0, 0.0, bw as f32 - gap * n as f32, bh as f32 - gap * n as f32, w as usize * UN, h as usize * UN)
}

/// How much of what is in the box this picture leaves unexplained, 0 (it is this picture) to 1 (nothing like it): the
/// box less the empty squares under it, against the picture laid over them, as bright and as see-through as fits best.
/// In colour or in grey, since the window drains an item's colour too (27 Dec: The Brass Dome). `pic_distance` counts the
/// empty squares' own pattern against the picture, so on faint items every picture came as close; here, on his two
/// windows of 27 Dec: the right picture 0.01-0.10 (a faint thin wand 0.29), the next of its size 0.20-0.89 and always
/// over twice as much, and boxes that aren't one whole item at least 0.51.
fn left_over(cell: &[f32], pic: &[f32], empty: &[f32], w: usize, h: usize, mark: bool) -> f32 {
    const CORNER: usize = UN * 2 / 5;
    let skip = |i: usize| { let (x, y) = (i % w, i / w); (x < CORNER && y < CORNER) || (x + CORNER >= w && y + CORNER >= h)
        || mark && (x == 0 || y == 0 || x + 1 == w || y + 1 == h || (x + UN / 2 >= w && y + UN / 2 >= h)) };
    let fit = |grey: bool| -> f32 {
        let col = |i: usize, k: usize| if grey { (pic[i * 4] + pic[i * 4 + 1] + pic[i * 4 + 2]) / 3.0 } else { pic[i * 4 + k] };
        // box - empty = a x (t x picture - s x empty), t (how bright) and s (how much is covered) by least squares.
        let (mut pp, mut pe, mut ee, mut py, mut ey, mut all) = (0f32, 0f32, 0f32, 0f32, 0f32, 0f32);
        for i in (0..w * h).filter(|&i| !skip(i)) {
            let a = pic[i * 4 + 3];
            for k in 0..3 {
                let (y, p, e) = (cell[i * 3 + k] - empty[i * 3 + k], a * col(i, k), -a * empty[i * 3 + k]);
                pp += p * p; pe += p * e; ee += e * e; py += p * y; ey += e * y; all += y * y;
            }
        }
        let det = pp * ee - pe * pe;
        if det <= 1e-6 || all <= 1e-6 { return 1.0; }
        let (t, s) = (((py * ee - ey * pe) / det).clamp(0.02, 2.0), ((ey * pp - py * pe) / det).clamp(0.0, 1.0));
        let mut left = 0f32;
        for i in (0..w * h).filter(|&i| !skip(i)) {
            let a = pic[i * 4 + 3];
            for k in 0..3 { left += (cell[i * 3 + k] - empty[i * 3 + k] - a * (t * col(i, k) - s * empty[i * 3 + k])).powi(2); }
        }
        left / all
    };
    fit(false).min(fit(true))
}

/// The Ritual window's uniques told by `left_over`, the clearest first: (row, col, which candidate, left over, the next
/// of its size's). What this can't tell (a red square: an item he can't use) is left for `find_uniques`' own way.
#[allow(clippy::too_many_arguments)]
fn find_on_square(px: &[u8], pw: i32, ph: i32, ox: f32, oy: f32, pitch: f32, size: f32, cols: u32, rows: u32, filled: &[bool],
    marked: &[bool], edges: &Edges, cands: &[&UniquePic]) -> Vec<(u32, u32, usize, f32, f32)> {
    let mut sizes: Vec<(u32, u32)> = cands.iter().map(|p| (p.w, p.h)).collect();
    sizes.sort_unstable();
    sizes.dedup();
    let mut all = vec![];
    for (w, h) in sizes {
        let empty = empty_box(w, h, (pitch - size) / pitch);
        for (row, col) in (0..(rows + 1).saturating_sub(h)).flat_map(|r| (0..(cols + 1).saturating_sub(w)).map(move |c| (r, c))) {
            if !(row..row + h).all(|r| (col..col + w).all(|c| filled[(r * cols + c) as usize])) || !edges.could_fit(row, col, w, h, marked) { continue; }
            let b = shrink_box(px, pw, ph, ox + col as f32 * pitch, oy + row as f32 * pitch, w as f32 * pitch - (pitch - size), h as f32 * pitch - (pitch - size), w as usize * UN, h as usize * UN);
            let mark = marked[((row + h - 1) * cols + col + w - 1) as usize];
            let mut ds: Vec<(usize, f32)> = cands.iter().enumerate().filter(|(_, p)| (p.w, p.h) == (w, h))
                .map(|(k, p)| (k, left_over(&b, &p.px, &empty, w as usize * UN, h as usize * UN, mark))).collect();
            ds.sort_by(|a, b| a.1.total_cmp(&b.1));
            let next = ds.get(1).map_or(1.0, |x| x.1);
            if let Some(&(k, d)) = ds.first() { if d < 0.35 && next > 1.9 * d && next - d > 0.08 { all.push((row, col, k, d, next)); } }
        }
    }
    all.sort_by(|a, b| a.3.total_cmp(&b.3));
    let mut hits: Vec<(u32, u32, usize, f32, f32)> = vec![];
    for x in all {
        let p = cands[x.2];
        if !hits.iter().any(|y| { let q = cands[y.2]; x.0 < y.0 + q.h && y.0 < x.0 + p.h && x.1 < y.1 + q.w && y.1 < x.1 + p.w }) { hits.push(x); }
    }
    hits
}

/// An item with both its corners, no price, and a unique's picture that nearly fits it (row, col, which candidate): for the
/// problem spotter. A rare's picture fits none of them.
#[allow(clippy::too_many_arguments)]
fn nearly(px: &[u8], pw: i32, ph: i32, ox: f32, oy: f32, pitch: f32, size: f32, cols: u32, taken: &[bool], marked: &[bool], edges: &Edges, cands: &[&UniquePic]) -> Option<(u32, u32, usize)> {
    for i in (0..taken.len() as u32).filter(|&i| !taken[i as usize]) {
        let (row, col) = (i / cols, i % cols);
        let Some((w, h)) = edges.size_at(row, col) else { continue };
        let last = ((row + h - 1) * cols + col + w - 1) as usize;
        let empty = empty_box(w, h, (pitch - size) / pitch);
        let b = shrink_box(px, pw, ph, ox + col as f32 * pitch, oy + row as f32 * pitch, w as f32 * pitch - (pitch - size), h as f32 * pitch - (pitch - size), w as usize * UN, h as usize * UN);
        let best = cands.iter().enumerate().filter(|(_, p)| (p.w, p.h) == (w, h))
            .map(|(k, p)| (k, left_over(&b, &p.px, &empty, w as usize * UN, h as usize * UN, marked[last]))).min_by(|a, b| a.1.total_cmp(&b.1));
        if let Some((k, _)) = best.filter(|x| x.1 < 0.25) { return Some((row, col, k)); }
    }
    None
}

/// Uniques found in the grid: column by column (the game fills it that way), each filled square no item has taken
/// yet is the top left of an item; every unique picture whose size fits there (only filled, untaken squares) is laid
/// over that box and the closest wins, when it is close enough and clearly closer than any other picture its size.
/// `edges` (Ritual window): only boxes that start and end where the window draws an item's corners.
/// Returns each, and the squares taken.
#[allow(clippy::too_many_arguments)]
fn find_uniques(px: &[u8], pw: i32, ph: i32, ox: f32, oy: f32, pitch: f32, size: f32, cols: u32, rows: u32, filled: &[bool],
    marked: &[bool], mut edges: Option<&mut Edges>, cands: &[&UniquePic]) -> (Vec<Hit>, Vec<bool>) {
    let mut taken = vec![false; (cols * rows) as usize];
    let mut hits: Vec<Hit> = vec![];
    // The Ritual window: first by what is on the empty square, which leaves far less doubt (27 Dec).
    if let Some(e) = edges.as_deref_mut() {
        for (row, col, k, d, next) in find_on_square(px, pw, ph, ox, oy, pitch, size, cols, rows, filled, marked, e, cands) {
            let p = cands[k];
            e.found(row, col, p.w, p.h);
            for r in row..row + p.h { for c in col..col + p.w { taken[(r * cols + c) as usize] = true; } }
            hits.push((row, col, k, d, next, d < 0.35 && next > 2.0 * d));
        }
    }
    let edges = edges.as_deref();
    let free = |taken: &[bool], r: u32, c: u32| filled[(r * cols + c) as usize] && !taken[(r * cols + c) as usize];
    for col in 0..cols {
        for row in 0..rows {
            if !free(&taken, row, col) { continue; }
            let mut boxes: std::collections::HashMap<(u32, u32), Vec<f32>> = std::collections::HashMap::new();
            let mut ds: Vec<(usize, f32)> = vec![];
            for (k, p) in cands.iter().enumerate() {
                if col + p.w > cols || row + p.h > rows { continue; }
                if !(row..row + p.h).all(|r| (col..col + p.w).all(|c| free(&taken, r, c))) { continue; }
                let half = edges.is_some_and(|e| !e.fits(row, col, p.w, p.h, marked));
                if half && !edges.is_some_and(|e| e.half_fits(row, col, p.w, p.h)) { continue; }
                let b = boxes.entry((p.w, p.h)).or_insert_with(|| shrink_box(px, pw, ph, ox + col as f32 * pitch, oy + row as f32 * pitch,
                    p.w as f32 * pitch - (pitch - size), p.h as f32 * pitch - (pitch - size), p.w as usize * UN, p.h as usize * UN));
                // The ritual mark sits on a deferred item's bottom right square.
                let mark = marked.get(((row + p.h - 1) * cols + col + p.w - 1) as usize).copied().unwrap_or(false);
                ds.push((k, pic_distance(b, &p.px, p.w as usize * UN, p.h as usize * UN, mark)));
            }
            let Some(&(best, best_d)) = ds.iter().min_by(|a, b| a.1.total_cmp(&b.1)) else { continue };
            let p = cands[best];
            let same_size = |k: usize| cands[k].w == p.w && cands[k].h == p.h;
            let same = ds.iter().filter(|&&(k, _)| k != best && same_size(k)).map(|x| x.1).fold(f32::MAX, f32::min);
            let other = ds.iter().filter(|&&(k, _)| !same_size(k)).map(|x| x.1).fold(f32::MAX, f32::min);
            // Measured 17 Dec on his chest of six: the five uniques 0.009-0.043, each 0.035+ ahead or over 2.5x closer; the
            // rare boots' best was a belt at 0.098. 19 Dec, his Ritual window: the lead is taken over pictures of the same
            // size, since a bigger box over a faded neighbour can come close (Midnight Braid 0.040, the next belt 0.133,
            // but a 2 x 4 sword over the belt and the faded shield under it 0.054); another size must still be 1.2x off.
            let (limit, lead) = if p.w * p.h == 1 { (0.04, 0.04) } else { (0.07, 0.03) };
            // Faded (an item his tribute can't pay for yet), the picture is faint and every picture its size comes closer:
            // 19 Dec, his read-1797678788: Heatshiver 0.021, the next helmet 0.038; Lifesprig 0.0034, the next 0.0066. He
            // found out by deferring the cap ("it showed it and its price") and asked for every item priced. So a close
            // one well ahead (1.6x) counts too, on items of more than one square; its tag gets a "?" (not sure).
            let faint = p.w * p.h > 1 && best_d < 0.035 && same > 1.6 * best_d;
            // Only half a corner mark: the picture itself must leave no doubt (The Wicked Quill 0.012, the next wand 0.086).
            if edges.is_some_and(|e| !e.fits(row, col, p.w, p.h, marked)) && !(best_d < 0.02 && same > 3.0 * best_d) { continue; }
            if best_d < limit && (same - best_d > lead || same > 2.5 * best_d || faint) && other > 1.2 * best_d {
                for r in row..row + p.h { for c in col..col + p.w { taken[(r * cols + c) as usize] = true; } }
                hits.push((row, col, best, best_d, same, best_d < 0.035 && (same - best_d > 0.05 || same > 2.5 * best_d)));
            }
        }
    }
    (hits, taken)
}

/// The grid's width: the panel's round red close button sits just right of its top right corner (his 4K pictures:
/// 8 columns, button 462 px right of the title's middle; 12 columns, 670), so each width from 4 to 16 is tried and the
/// one with the button where it should be wins. `sample` gives the colour at screen points. The button has a dark metal
/// rim: red ground is red there too (28 Dec 2026, his torch-lit red floor passed for a button at 11 columns, so a chest of
/// currency counted as one of gear and got no prices).
fn spoils_cols(tcx: f32, ty: f32, u: f32, sample: impl Fn(&[(i32, i32)]) -> Option<Vec<[u8; 3]>>) -> Option<u32> {
    let (pitch, r) = (0.0492 * u, 0.008 * u);
    let step = (r / 4.0).max(1.0);
    let (mut pts, mut spans) = (vec![], vec![]);
    for c in 4..=16u32 {
        let (xc, yc) = (tcx + c as f32 * pitch / 2.0 + 0.0148 * u, ty + 0.02 * u);
        let start = pts.len();
        let mut dy = -r;
        while dy <= r {
            let mut dx = -r;
            while dx <= r { if dx * dx + dy * dy <= r * r { pts.push(((xc + dx) as i32, (yc + dy) as i32)); } dx += step; }
            dy += step;
        }
        let rim = pts.len();
        for i in 0..32 { let a = i as f32 * std::f32::consts::TAU / 32.0; pts.push(((xc + 1.75 * r * a.cos()) as i32, (yc + 1.75 * r * a.sin()) as i32)); }
        spans.push((c, start, rim, pts.len()));
    }
    let px = sample(&pts)?;
    let red = |p: &[u8; 3]| p[0] > 140 && p[0] as i32 - p[1] as i32 > 60 && p[0] as i32 - p[2] as i32 > 80;
    let part = |a: usize, b: usize| px[a..b].iter().filter(|p| red(p)).count() as f32 / (b - a).max(1) as f32;
    spans.iter().map(|&(c, a, b, e)| (c, part(a, b), part(b, e)))
        .inspect(|_s| { #[cfg(test)] println!("  button at {} columns: {:.2} red, rim {:.2}", _s.0, _s.1, _s.2); })
        .filter(|&(_, f, rim)| f > 0.4 && rim < 0.35).map(|(c, f, rim)| (c, f - rim)).max_by(|a, b| a.1.total_cmp(&b.1)).map(|(c, _)| c)
}

/// The grid's height from where "Take 1 item" is written under it (44 px under the last row at 4K): `take_top` is
/// that line's top, `gy` the grid's top. Without it: the panel sits in the middle of the screen's height (his two
/// 4K pictures), so the title's height says it.
fn spoils_rows(take_top: Option<f32>, gy: f32, title_top: f32, u: f32) -> u32 {
    let pitch = 0.0492 * u;
    let h = match take_top { Some(t) => t - 0.0204 * u - gy, None => 2.0 * (0.4382 * u - title_top) - 0.0743 * u };
    ((h / pitch).round() as i64).clamp(1, 20) as u32
}

/// The price file's uniques by picture: (picture address, [(name, value, listings)]). Several share a picture: the
/// Runemastered ones (rare, worth more) and variants.
fn unique_entries(file: &filter_core::prices::PriceFile, icons: &std::collections::HashMap<String, String>) -> Vec<(String, Vec<(String, f64, u32, Option<f64>)>)> {
    let mut by: Vec<(String, Vec<(String, f64, u32, Option<f64>)>)> = vec![];
    let mut at: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for i in file.items.iter().filter(|i| i.cat.starts_with("Unique")) {
        let Some(icon) = icons.get(&i.name) else { continue };
        let k = match at.get(icon) { Some(&k) => k, None => { by.push((icon.clone(), vec![])); at.insert(icon.clone(), by.len() - 1); by.len() - 1 } };
        by[k].1.push((i.name.clone(), i.value, i.listings.unwrap_or(0), i.change));
    }
    by
}
/// Kinds of stackable things War Spoils can hold (price-file groups).
const SPOIL_CATS: [&str; 13] = ["Currency", "Fragments", "Essences", "SoulCores", "Runes", "Ritual", "Expedition", "Delirium", "Breach", "Verisium", "Abyss", "Idols", "Forgemarks"];

/// Things War Spoils can hold that have no poe.ninja price (15 Dec: three tier 10 waystones were "recognised" as
/// Weathered Crisis Fragments, x10, and priced as those): waystones and uncut gems, plus anything else in the trade
/// site's lists the price file lacks. Each picture is downloaded once (web.poecdn.com doesn't let the page read its
/// pictures) and given as a data URL. A cell that looks most like one of these shows no price.
fn spoil_unpriced(data_dir: &Path, priced: &std::collections::HashSet<String>) -> Vec<SpoilCand> {
    static CACHE: Mutex<Option<Vec<SpoilCand>>> = Mutex::new(None);
    static LOADING: AtomicBool = AtomicBool::new(false);
    if let Some(v) = CACHE.lock().unwrap().as_ref() { return v.clone(); }
    // The first time downloads the pictures: done to one side, so the prices don't wait (they're added once ready).
    if LOADING.swap(true, Ordering::SeqCst) { return vec![]; }
    let (d, p) = (data_dir.to_path_buf(), priced.clone());
    thread::spawn(move || { let v = load_unpriced(&d, &p); *CACHE.lock().unwrap() = Some(v); });
    vec![]
}

fn load_unpriced(data_dir: &Path, priced: &std::collections::HashSet<String>) -> Vec<SpoilCand> {
    use base64::Engine;
    let dir = data_dir.join("spoil_pictures");
    let _ = std::fs::create_dir_all(&dir);
    let mut out = vec![];
    // Precursor Tablets (his three "waystones" were Precursor Tablets): not in the trade site's lists, pictures from poe2db.
    for n in ["Generic", "Abyss", "Boss", "Breach", "Delirium", "Expedition", "Incursion", "MasteredDomain", "Ritual", "Overseer",
        "GenericUnique1", "GenericUnique3", "AbyssUnique1", "BreachUnique1", "DeliriumUnique1", "RitualUnique1", "OverseerUnique1", "OverseerUnique2"] {
        let file = dir.join(format!("tablet-{n}.webp"));
        if !file.is_file() {
            let url = format!("https://cdn.poe2db.tw/image/Art/2DItems/Currency/PrecursorTablets/PrecursorTablet{n}.webp");
            let Ok(resp) = ureq::get(&url).set("User-Agent", crate::trade_api::UA).timeout(Duration::from_secs(10)).call() else { continue };
            let mut bytes = vec![];
            if std::io::Read::read_to_end(&mut resp.into_reader(), &mut bytes).is_err() || bytes.is_empty() { continue; }
            let _ = std::fs::write(&file, &bytes);
            thread::sleep(Duration::from_millis(100));
        }
        let Ok(bytes) = std::fs::read(&file) else { continue };
        let icon = format!("data:image/webp;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes));
        out.push(SpoilCand { name: format!("Precursor Tablet ({n})"), icon, value: -1.0 });
    }
    let Ok(text) = std::fs::read_to_string(data_dir.join("trade_static_poe2.json")) else { return out };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else { return out };
    for g in json["result"].as_array().into_iter().flatten() {
        let gid = g["id"].as_str().unwrap_or("");
        for e in g["entries"].as_array().into_iter().flatten() {
            let (Some(id), Some(name), Some(img)) = (e["id"].as_str(), e["text"].as_str(), e["image"].as_str()) else { continue };
            if name.is_empty() || priced.contains(name) { continue; }
            if gid != "Waystones" && gid != "UncutGems" && !SPOIL_CATS.contains(&gid) && gid != "Vaal" && gid != "Forgemarks" { continue; }
            if !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') { continue; }
            let file = dir.join(format!("{id}.png"));
            if !file.is_file() {
                let url = if img.starts_with("http") { img.to_string() } else { format!("https://web.poecdn.com{img}") };
                let Ok(resp) = ureq::get(&url).set("User-Agent", crate::trade_api::UA).timeout(Duration::from_secs(10)).call() else { continue };
                let mut bytes = vec![];
                if std::io::Read::read_to_end(&mut resp.into_reader(), &mut bytes).is_err() || bytes.is_empty() { continue; }
                let _ = std::fs::write(&file, &bytes);
                thread::sleep(Duration::from_millis(100));
            }
            let Ok(bytes) = std::fs::read(&file) else { continue };
            let icon = format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes));
            out.push(SpoilCand { name: name.to_string(), icon, value: -1.0 });
        }
    }
    out
}

fn is_spoils_title(t: &str) -> bool {
    let l: String = t.to_lowercase().chars().filter(|c| c.is_alphabetic()).collect();
    l.contains("warspoil")
}

/// A box filter: the cell at (x, y, s, s) of a BGRA picture as 20 x 20 RGB.
fn shrink(px: &[u8], pw: i32, ph: i32, x: f32, y: f32, s: f32) -> Vec<u8> {
    const N: usize = 20;
    let mut out = vec![0u8; N * N * 3];
    for j in 0..N {
        for i in 0..N {
            let (x0, y0) = (x + s * i as f32 / N as f32, y + s * j as f32 / N as f32);
            let (x1, y1) = (x + s * (i + 1) as f32 / N as f32, y + s * (j + 1) as f32 / N as f32);
            let mut sum = [0u32; 3];
            let mut n = 0u32;
            for yy in (y0 as i32)..(y1.ceil() as i32).max(y0 as i32 + 1) {
                for xx in (x0 as i32)..(x1.ceil() as i32).max(x0 as i32 + 1) {
                    if xx < 0 || yy < 0 || xx >= pw || yy >= ph { continue; }
                    let k = ((yy * pw + xx) * 4) as usize;
                    sum[0] += px[k + 2] as u32; sum[1] += px[k + 1] as u32; sum[2] += px[k] as u32;
                    n += 1;
                }
            }
            for c in 0..3 { out[(j * N + i) * 3 + c] = (sum[c] / n.max(1)) as u8; }
        }
    }
    out
}

/// Tops of the shorter strips "WAR SPOILS" is looked for in when the whole one reads nothing of it (28 Dec 2026: bright
/// ground and gold labels behind the chest, only "49 GOO" came back; any strip of this height read it).
const SPOIL_STRIPS: [f32; 3] = [0.26, 0.15, 0.04];

fn start_spoils(app: AppHandle) {
    thread::spawn(move || {
        let mut misses = 0u32;
        let mut shown = false;
        let mut last_full = Instant::now() - Duration::from_secs(10);
        // The grid's size for the panel open now: (title middle, title top, columns, rows).
        let mut layout: Option<(f32, f32, u32, u32)> = None;
        // The last grid read and the uniques found in it, so an unchanged grid isn't compared again.
        let mut last: Option<GridSeen> = None;
        let mut pic: Option<GridPic> = None;
        // Which of the shorter strips is looked at next (`SPOIL_STRIPS`).
        let mut slice = 0usize;
        loop {
            thread::sleep(Duration::from_millis(600));
            let Some(w) = app.get_webview_window("warspoils") else { continue };
            let hide = |w: &tauri::WebviewWindow| play_app::quiet_hide(w);
            if !IN_POE2.load(Ordering::Relaxed) || !keys_zone(&app) || !play_app::runeshape_on(&app) { if shown { hide(&w); shown = false; } continue; }
            if !game_in_front() { continue; } // one of our small windows is in front: leave the prices as they are
            let Some((x, y, cw, ch)) = game_client_rect() else { continue };
            let u = ch as f32;
            // Its title sits higher the more rows the grid has (the panel is centred on the screen's height): 4K
            // "WAR SPOILS" at 1146,600 over 8 x 5 stacks, at 1145,232 over a 12 x 12 chest of gear (17 Dec). The strip is
            // kept narrow: a wide, tall one of game ground made Windows' reader read nothing on his 8 x 5 picture.
            let (sx, sy) = (x + (0.4 * u) as i32, y + (0.04 * u) as i32);
            let sw = ((0.4 * u) as i32).min(cw - (0.4 * u) as i32);
            let look = |top: i32, h: i32| screen::grab_and_read(sx, top, sw, h).ok()
                .and_then(|g| g.lines.iter().find(|(t, _)| is_spoils_title(t)).map(|(_, b)| (g.x as f32 + b[0] + b[2] / 2.0, g.y as f32 + b[1])));
            // Nothing in the whole strip: a shorter one, another each time, and the one that finds it is kept.
            let found = look(sy, (0.36 * u) as i32).or_else(|| {
                let f = look(y + (SPOIL_STRIPS[slice] * u) as i32, (0.14 * u) as i32);
                if f.is_none() { slice = (slice + 1) % SPOIL_STRIPS.len(); }
                f
            });
            let Some((tcx, ty)) = found else {
                misses += 1;
                if misses >= 2 && shown {
                    if hold(&app, "War Spoils", misses, pic.as_ref()) { continue; }
                    hide(&w); shown = false; layout = None;
                }
                continue;
            };
            misses = 0;
            // The reader sometimes puts a title's top too low (up to 18 px in the Ritual window, 27 Dec), never too high: the
            // same panel keeps the highest one read, so its grid doesn't slide.
            let (tcx, ty) = match layout.as_mut() {
                Some(l) if (l.0 - tcx).abs() < 6.0 && (l.1 - ty).abs() < 0.012 * u => { l.1 = l.1.min(ty); (l.0, l.1) }
                _ => (tcx, ty),
            };
            if shown && last_full.elapsed() < Duration::from_millis(2000) { continue; }
            last_full = Instant::now();
            // Squares of 103 px every 106.3 px at 4K; the grid is centred under the title, its top 77 px under the title's top.
            let (pitch, size) = (0.0492 * u, 0.0477 * u);
            let gy = ty + 0.0356 * u;
            let (cols, rows) = match layout {
                Some((lx, ly, c, r)) if (lx - tcx).abs() < 6.0 && (ly - ty).abs() < 6.0 => (c, r),
                _ => {
                    let cols = spoils_cols(tcx, ty, u, |p| screen::sample_points(p).ok()).unwrap_or(SPOIL_COLS);
                    let take = screen::grab_and_read((tcx - 0.09 * u) as i32, gy as i32, (0.18 * u) as i32, (y + ch) - gy as i32).ok()
                        .and_then(|g| g.lines.iter().find(|(t, _)| t.to_lowercase().chars().filter(|c| c.is_alphabetic()).collect::<String>().starts_with("take"))
                            .map(|(_, b)| g.y as f32 + b[1]));
                    let rows = if take.is_none() && cols == SPOIL_COLS { SPOIL_ROWS } else { spoils_rows(take, gy, ty - y as f32, u) };
                    layout = Some((tcx, ty, cols, rows));
                    (cols, rows)
                }
            };
            let gx = tcx - cols as f32 * pitch / 2.0 + 0.002 * u;
            // Stacks are matched by the window, in grids of stacks only.
            let small = cols * rows <= SPOIL_COLS * SPOIL_ROWS;
            if !price_grid(&app, &w, Grid { gx, gy, pitch, size, cols, rows, stacks: small, favours: false }, &mut last, &mut pic, None) { continue; }
            shown = true;
        }
    });
}

/// A grid of item squares on screen: the first square's top left, squares of `size` every `pitch`, and whether the
/// window should match stacks in it (`stacks`) and only show the sure ones (`favours`: the Ritual window, 19 Dec).
struct Grid { gx: f32, gy: f32, pitch: f32, size: f32, cols: u32, rows: u32, stacks: bool, favours: bool }

/// A unique found: row, col, which candidate, distance, the next picture of its size's distance, and whether it's sure.
type Hit = (u32, u32, usize, f32, f32, bool);
/// The last grid read and the uniques found in it, so an unchanged grid isn't compared again.
type GridSeen = (u64, Vec<Hit>, Vec<bool>, Vec<String>);

/// The grid as last priced: where it is and its squares (20 x 20 each), to tell a title the reader missed from a window
/// that closed.
struct GridPic { gx: f32, gy: f32, pitch: f32, size: f32, cols: u32, rows: u32, px: Vec<Vec<u8>> }

/// The title wasn't read `misses` times in a row while the tags are up: keep them if the grid is still on screen.
/// 19 Dec, he saw the Ritual and War Spoils prices "coming up, going away": they hid after two missed reads of the
/// title, which an item's box or the price window covers (his read-1797676099: "FAVOURS" half under the price window)
/// and the reader sometimes misses anyway. Up to about 6 s; a hide is noted in overlays.log.
fn hold(app: &AppHandle, what: &str, misses: u32, pic: Option<&GridPic>) -> bool {
    let there = misses < 10 && pic.is_some_and(grid_still_there);
    if !there { overlay_log(app, &format!("{what} prices hidden: title not read {misses} times in a row, grid {}", if misses < 10 { "gone" } else { "kept too long" })); }
    there
}

fn grid_still_there(p: &GridPic) -> bool {
    let (gw, gh) = ((p.pitch * p.cols as f32) as i32, (p.pitch * p.rows as f32) as i32);
    let Ok(g) = screen::grab(p.gx as i32, p.gy as i32, gw, gh) else { return false };
    same_grid(&g.px, g.w, g.h, p.gx - g.x as f32, p.gy - g.y as f32, p)
}

/// Do the grid's squares still look as they did? Measured 19 Dec on his Ritual pictures (squares within 12 of 255 on
/// average): the same window 0.97 of them, 0.58 with the price window over a third of it, another page 0.74 (its empty
/// squares); game ground and other screens at most 0.06. Four in ten is the line.
fn same_grid(px: &[u8], pw: i32, ph: i32, ox: f32, oy: f32, p: &GridPic) -> bool {
    let mut same = 0;
    for row in 0..p.rows {
        for col in 0..p.cols {
            let Some(old) = p.px.get((row * p.cols + col) as usize) else { continue };
            let now = shrink(px, pw, ph, ox + col as f32 * p.pitch, oy + row as f32 * p.pitch, p.size);
            let d = now.iter().zip(old).map(|(a, b)| (*a as i32 - *b as i32).unsigned_abs()).sum::<u32>() as f32 / now.len().max(1) as f32;
            if d < 12.0 { same += 1; }
        }
    }
    same * 10 >= p.px.len() * 4
}

/// A quick look at the grid already priced, for the window (`SpoilsGlance`): no pictures are matched, so it can come a
/// few times a second.
fn glance(w: &tauri::WebviewWindow, p: &GridPic, eyes: &mut Eyes) {
    let (gw, gh) = ((p.pitch * p.cols as f32) as i32, (p.pitch * p.rows as f32) as i32);
    let Ok(g) = screen::grab(p.gx as i32, p.gy as i32, gw, gh) else { return };
    let (ox, oy) = (p.gx - g.x as f32, p.gy - g.y as f32);
    let at = |i: u32| (ox + (i % p.cols) as f32 * p.pitch, oy + (i / p.cols) as f32 * p.pitch);
    let cells: Vec<Vec<u8>> = (0..p.cols * p.rows).map(|i| { let (x, y) = at(i); shrink(&g.px, g.w, g.h, x, y, p.size) }).collect();
    let filled: Vec<bool> = cells.iter().map(|c| spoil_filled(c)).collect();
    let deferred = (0..p.cols * p.rows).filter(|&i| filled[i as usize] && { let (x, y) = at(i); deferred_mark(&g.px, g.w, g.h, x, y, p.size) })
        .map(|i| (i / p.cols, i % p.cols)).collect();
    let mouse = cursor().map(|(x, y)| (x as f32 - p.gx, y as f32 - p.gy));
    let (looks, shapes) = (eyes.looks.read(&cells, &filled), eyes.shapes.read(&cells, &filled));
    eyes.steady = looks == eyes.now;
    eyes.now.clone_from(&looks);
    let _ = w.emit("warspoils-glance", SpoilsGlance { looks, shapes, window: eyes.window, deferred, mouse });
}

/// What the Ritual window's squares looked like: in colour, and by shape alone. `full`: at the last full read; `now`: at
/// the last glance; `window`: how many windows were opened.
struct Eyes { looks: Looks, shapes: Looks, full: Vec<u32>, now: Vec<u32>, steady: bool, window: u32 }

impl Eyes {
    fn new() -> Eyes { Eyes { looks: Looks::default(), shapes: Looks::shapes(), full: vec![], now: vec![], steady: false, window: 0 } }
    /// Something changed since the last full read, and has stayed so for two glances: worth reading right away.
    fn changed(&self) -> bool { self.steady && self.now != self.full }
}

/// The tag window's note of tags that came or went (src/Runeshape.tsx), for overlays.log.
#[tauri::command]
pub fn overlay_note(app: AppHandle, text: String) { overlay_log(&app, &text.chars().take(300).collect::<String>()); }

/// A line in overlays.log (the app's data folder; the last 200 kept), to see afterwards why tags went away.
fn overlay_log(app: &AppHandle, what: &str) {
    let path = app.state::<AppState>().data_dir.join("overlays.log");
    let old = std::fs::read_to_string(&path).unwrap_or_default();
    let mut lines: Vec<&str> = old.lines().collect();
    if lines.len() > 200 { lines.drain(..lines.len() - 200); }
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) + crate::play_app::utc_offset();
    let now = format!("{:02}:{:02}:{:02}", t / 3600 % 24, t / 60 % 60, t % 60);
    let text = format!("{}{now} {what}\n", lines.iter().map(|l| format!("{l}\n")).collect::<String>());
    let _ = std::fs::write(&path, text);
}

/// Cuts the grid into squares, finds the uniques in it by picture, puts the window over it and sends both (the window
/// matches the other filled squares against stackables, src/Runeshape.tsx). War Spoils and the Ritual window both
/// come here. False when the screen couldn't be read or there are no prices yet.
fn price_grid(app: &AppHandle, w: &tauri::WebviewWindow, gr: Grid, last: &mut Option<GridSeen>, pic: &mut Option<GridPic>, mut eyes: Option<&mut Eyes>) -> bool {
    let Grid { gx, gy, pitch, size, cols, rows, stacks, favours } = gr;
    let (gw, gh) = ((pitch * cols as f32) as i32, (pitch * rows as f32) as i32);
    let Ok(g) = screen::grab(gx as i32, gy as i32, gw, gh) else { return false };
    let (ox, oy) = (gx - g.x as f32, gy - g.y as f32);
    let mut cells = vec![];
    for row in 0..rows {
        for col in 0..cols {
            let (cx, cy) = (ox + col as f32 * pitch, oy + row as f32 * pitch);
            cells.push(SpoilCell { row, col, px: shrink(&g.px, g.w, g.h, cx, cy, size), count: None,
                deferred: favours && deferred_mark(&g.px, g.w, g.h, cx, cy, size) });
        }
    }
    let state = app.state::<AppState>();
    let icons = state.icons.lock().unwrap().get(&Game::Poe2).cloned().unwrap_or_default();
    let (mut cands, divine, priced, uniq) = {
        let prices = state.prices.lock().unwrap();
        let Some(file) = prices.get(&Game::Poe2) else { return false };
        (file.items.iter().filter(|i| SPOIL_CATS.contains(&i.cat.as_str()) && i.variant.is_none())
            .filter_map(|i| icons.get(&i.name).map(|ic| SpoilCand { name: i.name.clone(), icon: ic.clone(), value: i.value })).collect::<Vec<_>>(),
         file.items.iter().find(|i| i.name == "Divine Orb").map(|i| i.value),
         file.items.iter().map(|i| i.name.clone()).collect::<std::collections::HashSet<_>>(),
         unique_entries(file, &icons))
    };
    // Uniques by picture (the pictures load to one side the first time: until then, none are found).
    let urls: Vec<String> = uniq.iter().map(|u| u.0.clone()).collect();
    let pics = unique_pics(&state.data_dir, &urls);
    let have: Vec<usize> = (0..uniq.len()).filter(|&i| pics.contains_key(&uniq[i].0)).collect();
    let filled: Vec<bool> = cells.iter().map(|c| spoil_filled(&c.px)).collect();
    let (looks, shapes) = eyes.as_mut().map(|e| {
        let px: Vec<Vec<u8>> = cells.iter().map(|c| c.px.clone()).collect();
        (e.looks.read(&px, &filled), e.shapes.read(&px, &filled))
    }).unwrap_or_default();
    let key = {
        use std::hash::{Hash, Hasher};
        let mut hs = std::collections::hash_map::DefaultHasher::new();
        (cols, rows, have.len()).hash(&mut hs);
        // The Ritual window by how its squares look, not dot by dot: its light shimmers, so every round was matched from
        // the start (over a second, with no glances meanwhile).
        if looks.is_empty() { for c in &cells { c.px.hash(&mut hs); } }
        else { looks.hash(&mut hs); cells.iter().for_each(|c| c.deferred.hash(&mut hs)); }
        hs.finish()
    };
    let (hits, taken, names) = match last.as_ref() {
        // The same window is still matched three times: one that was missed for a flicker of light gets another go.
        Some((k, h, t, n)) if *k == key && eyes.as_mut().is_none_or(|e| e.looks.again(key) >= 3) => (h.clone(), t.clone(), n.clone()),
        _ => {
            let refs: Vec<&UniquePic> = have.iter().map(|&i| &pics[&uniq[i].0]).collect();
            let marked: Vec<bool> = cells.iter().map(|c| c.deferred).collect();
            let mut edges = favours.then(|| Edges::read(&g.px, g.w, g.h, ox, oy, pitch, size, cols, rows, &filled, &marked));
            let (mut h, mut t) = find_uniques(&g.px, g.w, g.h, ox, oy, pitch, size, cols, rows, &filled, &marked, edges.as_mut(), &refs);
            let n: Vec<String> = have.iter().map(|&i| uniq[i].0.clone()).collect();
            // A unique found last time and missed now stays while its box still looks like it, by a looser measure (19 Dec:
            // he saw tags come and go; the light changes, and the mouse over an item lights its box).
            if let Some((_, ph, _, pn)) = last.as_ref() {
                for &(row, col, k, d0, same, sure) in ph {
                    let Some(nk) = n.iter().position(|x| *x == pn[k]) else { continue };
                    let p = refs[nk];
                    if h.iter().any(|x| x.0 == row && x.1 == col) || col + p.w > cols || row + p.h > rows { continue; }
                    if (row..row + p.h).any(|r| (col..col + p.w).any(|c| t[(r * cols + c) as usize])) { continue; }
                    let b = shrink_box(&g.px, g.w, g.h, ox + col as f32 * pitch, oy + row as f32 * pitch,
                        p.w as f32 * pitch - (pitch - size), p.h as f32 * pitch - (pitch - size), p.w as usize * UN, p.h as usize * UN);
                    let mark = marked[((row + p.h - 1) * cols + col + p.w - 1) as usize];
                    let limit = if p.w * p.h == 1 { 0.04 } else { 0.07 };
                    if edges.as_ref().is_some_and(|e| !e.may_stay(row, col, p.w, p.h)) { continue; }
                    let far = |x: &UniquePic| pic_distance(&b, &x.px, x.w as usize * UN, x.h as usize * UN, mark);
                    let d = far(p);
                    // In the Ritual window it must still be the closest picture of its size: on a faint item nearly every
                    // picture is within the limit, so seven wrong tags once up never went (24 Dec, his overlays.log).
                    let closest = !favours || refs.iter().filter(|x| x.w == p.w && x.h == p.h).all(|x| far(x) >= d * 0.9);
                    if d < 1.5 * limit && closest {
                        for r in row..row + p.h { for c in col..col + p.w { t[(r * cols + c) as usize] = true; } }
                        h.push((row, col, nk, d0, same, sure));
                    }
                }
            }
            // An item here that is nearly one of the uniques and still got no price (27 Dec: Blueflame Bracers, the Brass Dome).
            if let Some(e) = &edges {
                if let Some(near) = nearly(&g.px, g.w, g.h, ox, oy, pitch, size, cols, &t, &marked, e, &refs) {
                    let name = uniq.iter().find(|u| u.0 == n[near.2]).and_then(|u| u.1.first()).map(|x| x.0.clone()).unwrap_or_default();
                    if crate::health::steady("ritual-missed", "A Ritual item got no price", &format!("Looks like {name} (row {}, column {})", near.0 + 1, near.1 + 1), 3) {
                        thread::spawn(|| crate::health::picture("ritual-missed"));
                    }
                }
            }
            // Rares' squares aren't matched against stacks.
            if let Some(e) = &edges { for (i, g) in e.gear(&t).into_iter().enumerate() { t[i] |= g; } }
            *last = Some((key, h.clone(), t.clone(), n.clone()));
            (h, t, n)
        }
    };
    let uniques: Vec<SpoilUnique> = hits.iter().filter_map(|&(row, col, k, _, _, sure)| {
        let (_, entries) = uniq.iter().find(|u| u.0 == names[k])?;
        let p = &pics[&names[k]];
        let main = entries.iter().max_by_key(|e| e.2)?;
        let more = entries.iter().map(|e| e.1).fold(0.0f64, f64::max);
        Some(SpoilUnique { row, col, w: p.w, h: p.h, name: main.0.clone(), value: main.1,
            more: (more > main.1 * 1.5).then_some(more), sure,
            fell: main.3.filter(|c| *c <= FELL), deferred: cells[((row + p.h - 1) * cols + col + p.w - 1) as usize].deferred })
    }).collect();
    let deferred: Vec<(u32, u32)> = cells.iter().filter(|c| c.deferred).map(|c| (c.row, c.col)).collect();
    *pic = Some(GridPic { gx, gy, pitch, size, cols, rows, px: cells.iter().map(|c| c.px.clone()).collect() });
    let checked = if favours { fav_checked(&uniques) } else { vec![] };
    let cells: Vec<SpoilCell> = cells.into_iter().enumerate().filter(|(i, _)| stacks && filled[*i] && !taken[*i]).map(|(_, c)| c).collect();
    if stacks { cands.extend(spoil_unpriced(&state.data_dir, &priced)); } else { cands.clear(); }
    // Moved and sized only when that changed: doing it every round (1.5-2 s) can make a see-through window blink
    // (19 Dec, he saw the prices go "on, off, on, off" with the window itself staying up).
    let (want_size, want_at) = (tauri::PhysicalSize::new(gw as u32, gh as u32), PhysicalPosition::new(gx as i32, gy as i32));
    if w.inner_size().ok() != Some(want_size) || w.outer_position().ok() != Some(want_at) {
        win_place::placing();
        let _ = w.set_size(want_size);
        let _ = w.set_position(want_at);
    }
    let _ = w.set_ignore_cursor_events(true);
    let _ = w.emit("warspoils-cells", SpoilsView { cells, pitch, size, cands, divine, cols, rows, uniques,
        ex_icon: icons.get("Exalted Orb").cloned(), div_icon: icons.get("Divine Orb").cloned(), favours, checked, deferred,
        looks: looks.clone(), shapes, window: eyes.as_ref().map_or(0, |e| e.window), empty: if favours { empty_cell() } else { vec![] } });
    if let Some(e) = eyes { e.full = looks; }
    if !w.is_visible().unwrap_or(false) {
        overlay_log(app, &if favours { "Ritual prices shown".to_string() } else { format!("War Spoils prices shown ({cols} x {rows}, {} filled)", filled.iter().filter(|f| **f).count()) });
        play_app::quiet_show(w);
        play_app::keep_out_of_pictures(w);
    }
    true
}

// ---------- Ritual "Favours" (PoE 2, 19 Dec): the reward window's items priced like War Spoils ----------
// He pressed Alt+R in a Ritual reward window and asked where its price checker was. The window ("FAVOURS",
// "1,437 TRIBUTE") is a 12 x 10 grid of uniques, rares and stacks (omens), shown only as pictures, so War Spoils'
// matching prices it: uniques here by their 3D art, stacks in the window. It uses the War Spoils window (never both open).

/// Measured on his 4K picture (read-1797666594, inventory open): "FAVOURS" read at 1152,288, 189 wide; gold lines
/// every 105.36 px from 613.5,532.6, squares 102.9 px inside them; the grid is centred under the title. As shares of
/// the screen's height (PoE's UI scales with it):
const FAV_COLS: u32 = 12;
const FAV_ROWS: u32 = 10;
const FAV_PITCH: f32 = 0.048778;
const FAV_SIZE: f32 = 0.047620;
/// The first square's top left from the title's middle and top (615, 534.5), and the gold lines' (613.5, 532.6).
const FAV_LEFT: f32 = 0.292361;
const FAV_TOP: f32 = 0.114120;
const FAV_LINE_LEFT: f32 = 0.293056;
const FAV_LINE_TOP: f32 = 0.113241;

/// "FAVOURS" (one letter misread allowed), not the trade and stash tabs' "FAVOURITES".
fn is_favours_title(t: &str) -> bool {
    const T: &str = "FAVOURS";
    let l: String = t.to_uppercase().chars().filter(|c| c.is_ascii_alphabetic()).collect();
    (l.len() == 7 && l.chars().zip(T.chars()).filter(|(a, b)| a != b).count() <= 1)
        || (l.len() == 6 && (0..7).any(|i| { let mut s = T.to_string(); s.remove(i); s == l }))
}

/// Are the Favours grid's gold lines still where they were? Its title can be covered by an item's box while he hovers
/// one, so this keeps the prices up. Samples each inner line between rows, mid-square: a thin gold line, brighter than
/// the squares 6 px (at 4K) above and below it. Just "gold" wasn't enough: warm game ground passed it (19 Dec, up to
/// 0.67 of the spots on his other pictures); this way his Favours grid shows 0.92 and the same spot on seven other
/// pictures at most 0.08. `sample` gives the colour at screen points.
fn favours_lines(tcx: f32, ty: f32, u: f32, sample: impl Fn(&[(i32, i32)]) -> Option<Vec<[u8; 3]>>) -> bool {
    let (lx, ly, pitch) = (tcx - FAV_LINE_LEFT * u, ty + FAV_LINE_TOP * u, FAV_PITCH * u);
    let off = (0.0028 * u).round() as i32;
    let mut pts = vec![];
    for r in 1..FAV_ROWS {
        for c in 0..FAV_COLS {
            let (x, y) = ((lx + (c as f32 + 0.5) * pitch) as i32, (ly + r as f32 * pitch) as i32);
            for dy in -2..=2 { pts.extend([(x, y + dy), (x, y + dy - off), (x, y + dy + off)]); }
        }
    }
    // And the lines between columns: when the inventory opens or closes the window moves sideways only, and the lines
    // between rows are still at the same heights (27 Dec, the title isn't read each round any more).
    let rows_spots = pts.len() / 15;
    for c in 1..FAV_COLS {
        for r in 0..FAV_ROWS {
            let (x, y) = ((lx + c as f32 * pitch) as i32, (ly + (r as f32 + 0.5) * pitch) as i32);
            for dx in -2..=2 { pts.extend([(x + dx, y), (x + dx - off, y), (x + dx + off, y)]); }
        }
    }
    let Some(px) = sample(&pts) else { return false };
    let br = |p: &[u8; 3]| p[0] as i32 + p[1] as i32 + p[2] as i32;
    let line = |t: &[[u8; 3]]| t[0][0] as i32 - t[0][2] as i32 > 30 && br(&t[0]) > br(&t[1]) + 40 && br(&t[0]) > br(&t[2]) + 40;
    let seen: Vec<bool> = px.chunks(15).map(|spot| spot.chunks(3).any(line)).collect();
    seen.len() > rows_spots && [&seen[..rows_spots], &seen[rows_spots..]].iter().all(|v| v.iter().filter(|&&s| s).count() * 100 >= v.len() * 40)
}

/// The title's place, moved so the grid sits on the window's own gold lines. 27 Dec, he saw the prices "still
/// flickering" and missing: on four pictures of one window that didn't move, Windows read the top of "FAVOURS" at 288,
/// 299 and 306. The grid hung from it, so it slid by up to 18 of a square's 105 px, and other items matched each time.
/// None when the lines aren't there to go by (too much of the grid covered).
fn favours_snap(tcx: f32, ty: f32, u: f32) -> Option<(f32, f32)> {
    let (lx, ly, m) = (tcx - FAV_LINE_LEFT * u, ty + FAV_LINE_TOP * u, 0.02 * u);
    let (w, h) = (FAV_PITCH * u * FAV_COLS as f32 + 2.0 * m, FAV_PITCH * u * FAV_ROWS as f32 + 2.0 * m);
    let g = screen::grab((lx - m) as i32, (ly - m) as i32, w as i32, h as i32).ok()?;
    let (dx, dy) = grid_shift(&g.px, g.w, g.h, lx - g.x as f32, ly - g.y as f32, u)?;
    Some((tcx + dx, ty + dy))
}

/// How far the gold lines are from where they should be: the first one's corner at (lx, ly) in this picture. Every shift
/// up to 0.018 of the height each way is tried (39 px at 4K; squares are 105), and the one with a gold line at the most
/// spots wins: the lines between rows for up and down, the ones between columns for left and right.
fn grid_shift(px: &[u8], pw: i32, ph: i32, lx: f32, ly: f32, u: f32) -> Option<(f32, f32)> {
    let (pitch, off, reach) = (FAV_PITCH * u, (0.0028 * u).round().max(2.0) as i32, (0.018 * u) as i32);
    let at = |x: i32, y: i32| -> [i32; 3] {
        if x < 0 || y < 0 || x >= pw || y >= ph { return [0; 3]; }
        let k = ((y * pw + x) * 4) as usize;
        [px[k + 2] as i32, px[k + 1] as i32, px[k] as i32]
    };
    let br = |c: [i32; 3]| c[0] + c[1] + c[2];
    // How gold and how much brighter than both sides a spot is, 0 when it isn't a line.
    let line = |x: i32, y: i32, up: bool| -> i32 {
        let (c, (a, b)) = (at(x, y), if up { (at(x, y - off), at(x, y + off)) } else { (at(x - off, y), at(x + off, y)) });
        let lead = br(c) - br(a).max(br(b));
        if c[0] - c[2] > 30 && lead > 40 { lead.min(150) } else { 0 }
    };
    let best = |up: bool, other: i32| -> Option<i32> {
        let (lines, across) = if up { (FAV_ROWS, FAV_COLS) } else { (FAV_COLS, FAV_ROWS) };
        let spots: Vec<(f32, f32)> = (1..lines).flat_map(|l| (0..across).flat_map(move |c| [0.35f32, 0.5, 0.65].map(|f| (l as f32, c as f32 + f)))).collect();
        let score = |d: i32| -> (usize, i32) {
            let v: Vec<i32> = spots.iter().map(|&(l, c)| if up { line((lx + c * pitch) as i32 + other, (ly + l * pitch).round() as i32 + d, true) }
                else { line((lx + l * pitch).round() as i32 + d, (ly + c * pitch) as i32 + other, false) }).collect();
            (v.iter().filter(|&&x| x > 0).count(), v.iter().sum())
        };
        let (d, (n, _)) = (-reach..=reach).map(|d| (d, score(d))).max_by_key(|&(d, (_, sum))| (sum, -d.abs()))?;
        // A line is a few pixels thick, and rounding puts some spots a pixel off: a third of them is plenty.
        (n * 100 >= spots.len() * 30).then_some(d)
    };
    let dy = best(true, 0)?;
    let dx = best(false, dy)?;
    Some((dx as f32, dy as f32))
}

/// Starts loading the uniques' pictures. False while the prices or the pictures' addresses aren't there yet.
fn load_pics_early(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    let icons = state.icons.lock().unwrap().get(&Game::Poe2).cloned().unwrap_or_default();
    let uniq = { let prices = state.prices.lock().unwrap(); prices.get(&Game::Poe2).map(|f| unique_entries(f, &icons)).unwrap_or_default() };
    if uniq.is_empty() { return false; }
    let _ = unique_pics(&state.data_dir, &uniq.into_iter().map(|u| u.0).collect::<Vec<_>>());
    true
}

fn start_favours(app: AppHandle) {
    thread::spawn(move || {
        let mut loaded = false;
        let mut misses = 0u32;
        let mut shown = false;
        let mut last_full = Instant::now() - Duration::from_secs(10);
        // Where the title was last read (middle, top).
        let mut at: Option<(f32, f32)> = None;
        let mut last: Option<GridSeen> = None;
        let mut pic: Option<GridPic> = None;
        let mut eyes = Eyes::new();
        loop {
            // While the prices are up the grid is glanced at in between, so a price goes when the game's item box covers it
            // and is back as soon as the mouse moves on (26 Dec, he asked for them to be remembered).
            for _ in 0..3 {
                thread::sleep(Duration::from_millis(200));
                if shown && keys_zone(&app) { if let (Some(w), Some(p)) = (app.get_webview_window("warspoils"), pic.as_ref()) { glance(&w, p, &mut eyes); } }
            }
            let Some(w) = app.get_webview_window("warspoils") else { continue };
            let hide = |w: &tauri::WebviewWindow| play_app::quiet_hide(w);
            // The uniques' pictures, before the first window needs them (27 Dec: its uniques came two seconds after its omens).
            if !loaded && IN_POE2.load(Ordering::Relaxed) { loaded = load_pics_early(&app); }
            if !IN_POE2.load(Ordering::Relaxed) || !keys_zone(&app) || !play_app::runeshape_on(&app) {
                if shown { overlay_log(&app, "Ritual prices hidden: the game isn't in front"); hide(&w); shown = false; }
                at = None;
                continue;
            }
            if !game_in_front() { continue; } // one of our small windows is in front: leave the prices as they are
            let Some((x, y, cw, ch)) = game_client_rect() else { continue };
            let u = ch as f32;
            // The window sits in the middle, or in the middle of what the inventory leaves: the map tracker's box for it
            // (journey::ritual_boxes), cut down to a strip round the title (288 at 4K) so the reader sees little else.
            let [(bx, _, bw, _), _] = filter_core::journey::ritual_boxes((x, y, cw, ch));
            // Once the grid is found it stays where it is for as long as its lines are there: the title is only read to find it.
            let title = at.filter(|&(tcx, ty)| favours_lines(tcx, ty, u, |p| screen::sample_points(p).ok())).or_else(|| {
                let (tcx, ty) = screen::grab_and_read(bx, y + (0.10 * u) as i32, bw, (0.08 * u) as i32).ok()
                    .and_then(|g| g.lines.iter().find(|(t, _)| is_favours_title(t)).map(|(_, b)| (g.x as f32 + b[0] + b[2] / 2.0, g.y as f32 + b[1])))?;
                // Mostly covered (an item's box): where it was, or else the title as read.
                favours_snap(tcx, ty, u).or_else(|| at.filter(|p| (p.0 - tcx).abs() < 0.03 * u)).or(Some((tcx, ty)))
            });
            let Some((tcx, ty)) = title else {
                misses += 1;
                if misses >= 2 && shown {
                    if hold(&app, "Ritual", misses, pic.as_ref()) { continue; }
                    hide(&w); shown = false; at = None; eyes.window += 1;
                }
                // Gone for about 4 s with the game in front (not just hidden for a moment under an item's box or the
                // price window): the Ctrl+D prices were for that window's items.
                if misses == 7 { *FAV_GRID.lock().unwrap() = None; FAV_CHECKED.lock().unwrap().clear(); }
                continue;
            };
            misses = 0;
            at = Some((tcx, ty));
            if shown && last_full.elapsed() < Duration::from_millis(1500) && !eyes.changed() { continue; }
            last_full = Instant::now();
            let gr = Grid { gx: tcx - FAV_LEFT * u, gy: ty + FAV_TOP * u, pitch: FAV_PITCH * u, size: FAV_SIZE * u,
                cols: FAV_COLS, rows: FAV_ROWS, stacks: true, favours: true };
            let grid = (gr.gx, gr.gy, gr.pitch);
            if !price_grid(&app, &w, gr, &mut last, &mut pic, Some(&mut eyes)) { continue; }
            // What it looks like by now: matching took a moment, and the mouse may have moved on.
            if let Some(p) = pic.as_ref() { glance(&w, p, &mut eyes); }
            *FAV_GRID.lock().unwrap() = Some(grid);
            shown = true;
        }
    });
}

// ---------- A Ctrl+D price in the Favours window (19 Dec) ----------
// He Ctrl+D'd a Greentusk the tags priced at poe.ninja's 27 ex: the trade site said 1 chaos (14 ex) for one with its
// mods, and he wanted the tag to say so. The tags only see pictures, so the price window's "sells for about" for the
// item under the mouse takes the picture's price, until the window closes. Rares Ctrl+D'd there get a tag this way too.

/// The Favours grid on screen (first square's top left, distance between squares) while its window is open.
static FAV_GRID: Mutex<Option<(f32, f32, f32)>> = Mutex::new(None);
/// The last Ctrl+D: where the mouse was, the text the game copied, and the Favours grid then.
static LAST_COPY: Mutex<Option<(i32, i32, String, Option<(f32, f32, f32)>)>> = Mutex::new(None);
/// Ctrl+D prices for squares of the Favours window open now.
static FAV_CHECKED: Mutex<Vec<Checked>> = Mutex::new(vec![]);

/// A Ctrl+D price for the square the mouse was on, in exalted.
#[derive(Serialize, Clone, Debug)]
struct Checked { row: u32, col: u32, name: String, value: f64 }

/// Ctrl+D just copied this item (lib.rs price_check): where the mouse is now.
pub fn note_copy(text: &str) {
    let Some((x, y)) = cursor() else { return };
    let grid = *FAV_GRID.lock().unwrap();
    *LAST_COPY.lock().unwrap() = Some((x, y, text.to_string(), grid));
}

/// The trade site priced a copied item (lib.rs trade_search, also "Search again"): copied in the Favours window, its
/// square gets that price. `typical`: "sells for about", in chaos.
pub fn checked_price(app: &AppHandle, raw: &str, name: &str, typical: f64) {
    let Some((x, y, text, Some((gx, gy, pitch)))) = LAST_COPY.lock().unwrap().clone() else { return };
    if raw.is_empty() || text != raw || pitch <= 0.0 { return; }
    let (fc, fr) = ((x as f32 - gx) / pitch, (y as f32 - gy) / pitch);
    if fc < 0.0 || fr < 0.0 || fc >= FAV_COLS as f32 || fr >= FAV_ROWS as f32 { return; }
    let k = app.state::<AppState>().prices.lock().unwrap().get(&Game::Poe2).map(filter_core::prices::chaos_per_unit);
    let Some(k) = k.filter(|k| *k > 0.0) else { return };
    let (row, col) = (fr as u32, fc as u32);
    let mut c = FAV_CHECKED.lock().unwrap();
    c.retain(|e| (e.row, e.col) != (row, col));
    c.push(Checked { row, col, name: name.to_string(), value: typical / k });
}

/// The Ctrl+D prices still meant for this grid: one under a unique the app is sure is another one (the window's items
/// changed) is dropped.
fn fav_checked(uniques: &[SpoilUnique]) -> Vec<Checked> {
    let mut c = FAV_CHECKED.lock().unwrap();
    c.retain(|e| !uniques.iter().any(|u| u.sure && (u.row..u.row + u.h).contains(&e.row) && (u.col..u.col + u.w).contains(&e.col)
        && !u.name.eq_ignore_ascii_case(&e.name)));
    c.clone()
}

#[cfg(windows)]
fn cursor() -> Option<(i32, i32)> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
    let mut p = POINT::default();
    unsafe { GetCursorPos(&mut p) }.ok()?;
    Some((p.x, p.y))
}
#[cfg(not(windows))]
fn cursor() -> Option<(i32, i32)> { None }

#[cfg(test)]
mod tests {
    /// His Alt+R picture (32-bit BMP) read the way the watcher reads the screen: the title strip, then the panel.
    /// `RUNE_BMP=<read-*.bmp> cargo test -p poe-filter-editor runeshape_shot -- --ignored --nocapture`
    #[test]
    #[ignore]
    #[cfg(windows)]
    fn runeshape_shot() {
        let Ok(path) = std::env::var("RUNE_BMP") else { return };
        let b = std::fs::read(path).unwrap();
        let le = |i: usize| i32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
        let (off, w, h, bpp) = (le(10) as usize, le(18), le(22), u16::from_le_bytes([b[28], b[29]]));
        assert_eq!(bpp, 32);
        let (hh, flip) = (h.abs(), h > 0);
        let crop = |x: i32, y: i32, cw: i32, ch: i32| -> Vec<u8> {
            let mut out = Vec::with_capacity((cw * ch * 4) as usize);
            for row in y..y + ch {
                let r = if flip { hh - 1 - row } else { row };
                let s = off + ((r * w + x) * 4) as usize;
                out.extend_from_slice(&b[s..s + (cw * 4) as usize]);
            }
            out
        };
        let u = hh as f32;
        let (sy, sw, sh) = ((0.08 * u) as i32, (0.45 * u) as i32, (0.08 * u) as i32);
        let strip = super::screen::imp::read_bgra(crop(0, sy, sw, sh), sw, sh).unwrap();
        println!("strip: {:?}", strip.iter().map(|l| &l.0).collect::<Vec<_>>());
        assert!(filter_core::runeshape::title(&strip).is_some(), "title found in the strip");
        let (pw, ph) = ((0.58 * u) as i32, (0.80 * u) as i32);
        let lines = super::screen::imp::read_bgra(crop(0, sy, pw, ph), pw, ph).unwrap();
        let file: filter_core::prices::PriceFile = serde_json::from_value(serde_json::json!({ "game": "poe2", "league": "x", "updated": "", "unit": "exalted",
            "items": [{ "name": "Chaos Orb", "base": "Chaos Orb", "cat": "Currency", "value": 5.3 }, { "name": "Exalted Orb", "base": "Exalted Orb", "cat": "Currency", "value": 1.0 }] })).unwrap();
        let rows = filter_core::runeshape::price_rows(&lines, &file, |_, _| None).unwrap();
        for r in &rows { println!("{} {:?} {:?}", r.text, r.value, r.area); }
        assert!(rows.len() >= 8, "{}", rows.len());
        if rows.iter().any(|r| r.gem) {
            // 16 Dec's remnant: a Verisium Pile and seven gems. 27 Dec's: six more at level 20 (four plain ones in sight).
            let at20 = rows.iter().filter(|r| r.level == Some(20)).count();
            assert_eq!((rows.len(), rows.iter().filter(|r| r.gem).count(), at20), if at20 > 0 { (11, 10, 6) } else { (8, 7, 0) });
        } else {
            assert!(rows.iter().any(|r| r.best && r.text == "2x Chaos Orb"));
        }
    }

    /// A gem's price from the live PoE 2 trade site, with his price file's exchange rates (2 calls to the site).
    /// `cargo test -p poe-filter-editor gem_price_live -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn gem_price_live() {
        let dir = std::path::PathBuf::from(std::env::var("APPDATA").unwrap()).join("com.grobbs.poefiltereditor");
        let f: filter_core::prices::PriceFile = serde_json::from_str(&std::fs::read_to_string(dir.join("prices_poe2.json")).unwrap()).unwrap();
        let k = filter_core::prices::chaos_per_unit(&f);
        let rates = filter_core::trade::rates(|n| filter_core::prices::price_of(&f, None, n, "Currency").map(|v| v * k));
        let names = super::trade_api::gem_names(&dir, true);
        assert!(names.len() > 500, "{}", names.len());
        let name = filter_core::runeshape::closest(&names, "Fragments of the Past").unwrap();
        assert_eq!(name, "Fragments Of The Past");
        let (value, icon) = super::trade_gem_price(&f.league, "Eternal March", None, k, &rates).unwrap();
        println!("Eternal March: {value:?} ex, picture {icon:?}");
        let (v, _) = value.expect("priced");
        assert!(v > 0.1 && v < 1000.0, "{v}");
        assert!(icon.is_some_and(|i| i.starts_with("https://")));
        // RUNE_ALL=1: every gem of his 16 Dec remnant (14 calls, paced by the site's limits); or RUNE_ALL=Gem A,Gem B.
        if let Ok(list) = std::env::var("RUNE_ALL") {
            let all = ["Concussive Runes", "Conductive Runes", "Repulsion", "Frostflame Nova", "Fragments Of The Past", "Detonate Living"];
            let gems: Vec<&str> = if list == "1" { all.to_vec() } else { list.split(',').map(str::trim).collect() };
            let level = std::env::var("RUNE_LEVEL").ok().and_then(|l| l.parse().ok());
            for g in gems {
                super::wait_for_room();
                match super::trade_gem_price(&f.league, g, level, k, &rates) { Ok((value, icon)) => println!("{g}: {value:?} {}", icon.unwrap_or_default()), Err(e) => println!("{g}: {e}") }
            }
        }
    }

    /// His War Spoils picture read the way the watcher reads the screen: the title, the grid's size, the filled squares
    /// and the uniques found by picture (from his app's saved pictures).
    /// `SPOILS_BMP=<read-*.bmp> cargo test -p poe-filter-editor spoils_grid_shot -- --ignored --nocapture`
    /// 17 Dec: read-1797493684 (8 x 5, six Precursor Tablets) and read-1797494194 (12 x 12, five uniques and rare boots).
    #[test]
    #[ignore]
    #[cfg(windows)]
    fn spoils_grid_shot() {
        let Ok(path) = std::env::var("SPOILS_BMP") else { return };
        let b = std::fs::read(path).unwrap();
        let le = |i: usize| i32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
        let (off, w, h) = (le(10) as usize, le(18), le(22));
        let (hh, flip) = (h.abs(), h > 0);
        let crop = |x: i32, y: i32, cw: i32, ch: i32| -> Vec<u8> {
            let mut out = Vec::with_capacity((cw * ch * 4) as usize);
            for row in y..y + ch {
                let r = if flip { hh - 1 - row } else { row };
                let s = off + ((r * w + x) * 4) as usize;
                out.extend_from_slice(&b[s..s + (cw * 4) as usize]);
            }
            out
        };
        let px_at = |x: i32, y: i32| -> [u8; 3] {
            let r = if flip { hh - 1 - y } else { y };
            let s = off + ((r * w + x.clamp(0, w - 1)) * 4) as usize;
            [b[s + 2], b[s + 1], b[s]]
        };
        let u = hh as f32;
        let (sx, sy, sw, sh) = ((0.4 * u) as i32, (0.04 * u) as i32, (0.4 * u) as i32, (0.36 * u) as i32);
        let strip = super::screen::imp::read_bgra(crop(sx, sy, sw, sh), sw, sh).unwrap();
        println!("strip: {:?}", strip.iter().map(|l| &l.0).collect::<Vec<_>>());
        let (sy, strip) = if strip.iter().any(|l| super::is_spoils_title(&l.0)) { (sy, strip) } else {
            super::SPOIL_STRIPS.iter().map(|t| { let (y2, h2) = ((t * u) as i32, (0.14 * u) as i32); (y2, super::screen::imp::read_bgra(crop(sx, y2, sw, h2), sw, h2).unwrap()) })
                .find(|s| s.1.iter().any(|l| super::is_spoils_title(&l.0))).expect("title in a shorter strip")
        };
        let (_, t) = strip.iter().find(|(t, _)| super::is_spoils_title(t)).expect("title");
        let (tcx, ty) = (sx as f32 + t[0] + t[2] / 2.0, sy as f32 + t[1]);
        let (pitch, size) = (0.0492 * u, 0.0477 * u);
        let gy = ty + 0.0356 * u;
        let cols = super::spoils_cols(tcx, ty, u, |p| Some(p.iter().map(|&(x, y)| px_at(x, y)).collect())).expect("close button");
        let (tx, tw) = ((tcx - 0.09 * u) as i32, (0.18 * u) as i32);
        let below = super::screen::imp::read_bgra(crop(tx, gy as i32, tw, hh - gy as i32), tw, hh - gy as i32).unwrap();
        let take = below.iter().find(|(t, _)| t.to_lowercase().chars().filter(|c| c.is_alphabetic()).collect::<String>().starts_with("take")).map(|(_, b)| gy as i32 as f32 + b[1]);
        let rows = super::spoils_rows(take, gy, ty, u);
        println!("title {tcx:.0},{ty:.0}; grid {cols} x {rows} (take line {take:?}; without it {})", super::spoils_rows(None, gy, ty, u));
        let gx = tcx - cols as f32 * pitch / 2.0 + 0.002 * u;
        let (gw, gh) = ((pitch * cols as f32) as i32, (pitch * rows as f32) as i32);
        let px = crop(gx as i32, gy as i32, gw, gh);
        let filled: Vec<bool> = (0..rows).flat_map(|r| (0..cols).map(move |c| (r, c)))
            .map(|(r, c)| super::spoil_filled(&super::shrink(&px, gw, gh, c as f32 * pitch, r as f32 * pitch, size))).collect();
        for r in 0..rows { println!("{}", (0..cols).map(|c| if filled[(r * cols + c) as usize] { '#' } else { '.' }).collect::<String>()); }
        if let Ok(out) = std::env::var("SPOILS_OUT") {
            let cells: Vec<_> = (0..rows * cols).filter(|i| filled[*i as usize]).map(|i| serde_json::json!({ "row": i / cols, "col": i % cols, "px": super::shrink(&px, gw, gh, (i % cols) as f32 * pitch, (i / cols) as f32 * pitch, size) })).collect();
            std::fs::write(out, serde_json::to_string(&cells).unwrap()).unwrap();
        }
        let dir = std::path::PathBuf::from(std::env::var("APPDATA").unwrap()).join("com.grobbs.poefiltereditor");
        let file: filter_core::prices::PriceFile = serde_json::from_str(&std::fs::read_to_string(dir.join("prices_poe2.json")).unwrap()).unwrap();
        let icons: std::collections::HashMap<String, String> = serde_json::from_str(&std::fs::read_to_string(dir.join("icons_poe2.json")).unwrap()).unwrap();
        let uniq = super::unique_entries(&file, &icons);
        let t0 = std::time::Instant::now();
        let pics = super::load_unique_pics(&dir, &uniq.iter().map(|u| u.0.clone()).collect::<Vec<_>>());
        println!("{} unique pictures loaded in {:?}", pics.len(), t0.elapsed());
        let refs: Vec<&super::UniquePic> = pics.iter().map(|p| &p.1).collect();
        let t0 = std::time::Instant::now();
        let (hits, _) = super::find_uniques(&px, gw, gh, 0.0, 0.0, pitch, size, cols, rows, &filled, &vec![false; filled.len()], None, &refs);
        println!("compared in {:?}", t0.elapsed());
        for (r, c, k, d, same, sure) in &hits {
            let names = &uniq.iter().find(|u| u.0 == pics[*k].0).unwrap().1;
            println!("row {r} col {c} {}x{}: {:?}  d {d:.4} next of its size {same:.4} sure {sure}", pics[*k].1.w, pics[*k].1.h, names);
        }
        if cols == 12 { assert_eq!(hits.len(), 5, "five uniques"); }
    }

    /// The close button with its dark rim sets the width, on red ground too (28 Dec 2026: 8 columns read as 11).
    #[test]
    fn spoils_width_on_red_ground() {
        let (u, tcx, ty) = (2160.0f32, 1255.0f32, 600.0f32);
        for cols in [8u32, 12] {
            for ground in [[200u8, 90, 60], [40, 40, 45]] {
                let (bx, by) = (tcx + cols as f32 * 0.0492 * u / 2.0 + 0.0148 * u, ty + 0.02 * u);
                let at = |p: &[(i32, i32)]| Some(p.iter().map(|&(x, y)| {
                    let d = ((x as f32 - bx).powi(2) + (y as f32 - by).powi(2)).sqrt();
                    if d < 22.0 { [210, 50, 20] } else if d < 36.0 { [90, 88, 85] } else { ground }
                }).collect());
                assert_eq!(super::spoils_cols(tcx, ty, u, at), Some(cols));
            }
        }
        // No button at all, only red ground: not known, never a wrong width.
        assert_eq!(super::spoils_cols(tcx, ty, u, |p| Some(vec![[200, 90, 60]; p.len()])), None);
    }

    /// His 15 Dec War Spoils picture: the title found in the strip the watcher reads, and the stack sizes in the grid.
    /// `SPOILS_BMP=<read-*.bmp> cargo test -p poe-filter-editor spoils_shot -- --ignored --nocapture`
    #[test]
    #[ignore]
    #[cfg(windows)]
    fn spoils_shot() {
        let Ok(path) = std::env::var("SPOILS_BMP") else { return };
        let b = std::fs::read(path).unwrap();
        let le = |i: usize| i32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
        let (off, w, h) = (le(10) as usize, le(18), le(22));
        let (hh, flip) = (h.abs(), h > 0);
        let crop = |x: i32, y: i32, cw: i32, ch: i32| -> Vec<u8> {
            let mut out = Vec::with_capacity((cw * ch * 4) as usize);
            for row in y..y + ch {
                let r = if flip { hh - 1 - row } else { row };
                let s = off + ((r * w + x) * 4) as usize;
                out.extend_from_slice(&b[s..s + (cw * 4) as usize]);
            }
            out
        };
        let u = hh as f32;
        let (sx, sy, sw, sh) = ((0.2 * u) as i32, (0.24 * u) as i32, (0.8 * u) as i32, (0.08 * u) as i32);
        let strip = super::screen::imp::read_bgra(crop(sx, sy, sw, sh), sw, sh).unwrap();
        let (_, t) = strip.iter().find(|(t, _)| super::is_spoils_title(t)).expect("title");
        let (tcx, ty) = (sx as f32 + t[0] + t[2] / 2.0, sy as f32 + t[1]);
        let (pitch, size) = (0.0492 * u, 0.0477 * u);
        let (gx, gy) = (tcx - 0.1954 * u, ty + 0.0356 * u);
        println!("grid at {gx:.0},{gy:.0} (measured 833,677)");
        assert!((gx - 833.0).abs() < 8.0 && (gy - 677.0).abs() < 8.0);
        let (gw, gh) = ((pitch * 8.0) as i32, (pitch * 5.0) as i32);
        let px = crop(gx as i32, gy as i32, gw, gh);
        let lines = super::screen::imp::read_bgra(px.clone(), gw, gh).unwrap();
        println!("grid text: {lines:?}");
        let c = super::shrink(&px, gw, gh, 0.0, 0.0, size);
        assert_eq!(c.len(), 1200);
    }

    #[test]
    fn favours_title() {
        for t in ["FAVOURS", "Favours", "FAVOUR5", "FAV0URS", "FAVOURS*"] { assert!(super::is_favours_title(t), "{t}"); }
        for t in ["FAVOURITES", "Favourite", "1,437 TRIBUTE", "OFFER TRIBUTE TO THE KING"] { assert!(!super::is_favours_title(t), "{t}"); }
    }

    /// His Ritual "Favours" picture read the way the watcher reads the screen: the title in the strip, the grid placed
    /// from it, its gold lines seen, and the uniques found by picture (from his app's saved pictures).
    /// `FAVOURS_BMP=<read-*.bmp> cargo test -p poe-filter-editor favours_shot -- --ignored --nocapture`
    /// 19 Dec: read-1797666594 (inventory open; Atziri's Disdain, Midnight Braid, a faded Oaksworn, two omens).
    #[test]
    #[ignore]
    #[cfg(windows)]
    fn favours_shot() {
        let Ok(path) = std::env::var("FAVOURS_BMP") else { return };
        let b = std::fs::read(&path).unwrap();
        let le = |i: usize| i32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
        let (off, w, h) = (le(10) as usize, le(18), le(22));
        let (hh, flip) = (h.abs(), h > 0);
        let crop = |x: i32, y: i32, cw: i32, ch: i32| -> Vec<u8> {
            let mut out = Vec::with_capacity((cw * ch * 4) as usize);
            for row in y..y + ch {
                let r = if flip { hh - 1 - row } else { row };
                let s = off + ((r * w + x) * 4) as usize;
                out.extend_from_slice(&b[s..s + (cw * 4) as usize]);
            }
            out
        };
        let px_at = |x: i32, y: i32| -> [u8; 3] {
            let y = y.clamp(0, hh - 1);
            let r = if flip { hh - 1 - y } else { y };
            let s = off + ((r * w + x.clamp(0, w - 1)) * 4) as usize;
            [b[s + 2], b[s + 1], b[s]]
        };
        let u = hh as f32;
        let [(bx, _, bw, _), _] = filter_core::journey::ritual_boxes((0, 0, w, hh));
        let (sy, sh) = ((0.10 * u) as i32, (0.08 * u) as i32);
        let strip = super::screen::imp::read_bgra(crop(bx, sy, bw, sh), bw, sh).unwrap();
        println!("strip: {:?}", strip.iter().map(|l| &l.0).collect::<Vec<_>>());
        let (_, t) = strip.iter().find(|(t, _)| super::is_favours_title(t)).expect("title");
        let (tcx, ty) = (bx as f32 + t[0] + t[2] / 2.0, sy as f32 + t[1]);
        // The title is read up to 18 px too low (27 Dec): the gold lines put the grid right, from anywhere near.
        let all = crop(0, 0, w, hh);
        let snap = |tcx: f32, ty: f32| super::grid_shift(&all, w, hh, tcx - super::FAV_LINE_LEFT * u, ty + super::FAV_LINE_TOP * u, u).map(|(dx, dy)| (tcx + dx, ty + dy)).expect("gold lines");
        println!("title read at {tcx:.0},{ty:.0}");
        let (tcx, ty) = snap(tcx, ty);
        for (dx, dy) in [(0.0, 18.0), (0.0, -18.0), (20.0, 11.0), (-30.0, -30.0), (30.0, 30.0)] {
            let (x, y) = snap(tcx + dx, ty + dy);
            assert!((x - tcx).abs() <= 1.0 && (y - ty).abs() <= 1.0, "{dx},{dy}: {x},{y} is not {tcx},{ty}");
        }
        let (gx, gy, pitch, size) = (tcx - super::FAV_LEFT * u, ty + super::FAV_TOP * u, super::FAV_PITCH * u, super::FAV_SIZE * u);
        println!("title {tcx:.0},{ty:.0}; first square {gx:.1},{gy:.1} (measured 615,534.5)");
        assert!((gx - 615.0).abs() < 4.0 && (gy - 534.5).abs() < 4.0);
        let sample = |p: &[(i32, i32)]| Some(p.iter().map(|&(x, y)| px_at(x, y)).collect::<Vec<_>>());
        assert!(super::favours_lines(tcx, ty, u, sample), "gold lines");
        // As the app samples the screen: each spot averaged over 3 x 3. And the window moved sideways (the inventory opened or
        // closed: 6.4 squares at 4K) must not pass for it, though the lines between rows are still at the same heights.
        let soft = |p: &[(i32, i32)]| Some(p.iter().map(|&(x, y)| { let mut t = [0u32; 3];
            for (dx, dy) in (-1..=1).flat_map(|a| (-1..=1).map(move |b| (a, b))) { for (t, v) in t.iter_mut().zip(px_at(x + dx, y + dy)) { *t += v as u32; } }
            t.map(|v| (v / 9) as u8) }).collect::<Vec<_>>());
        assert!(super::favours_lines(tcx, ty, u, soft), "gold lines, averaged");
        for d in [-0.312 * u, 0.312 * u, -3.4 * super::FAV_PITCH * u, 2.6 * super::FAV_PITCH * u] { assert!(!super::favours_lines(tcx + d, ty, u, soft), "moved {d:.0} sideways"); }
        // Spots with no lines there (half a square off, or game ground and the inventory) must not count.
        let pitch_half = super::FAV_PITCH * u / 2.0;
        for (dx, dy) in [(0.0, pitch_half), (pitch_half, pitch_half), (0.3 * u, 0.5 * u), (0.0, 0.3 * u)] {
            assert!(!super::favours_lines(tcx + dx, ty + dy, u, sample), "lines at +{dx:.0},+{dy:.0}");
        }
        let (cols, rows) = (super::FAV_COLS, super::FAV_ROWS);
        let (gw, gh) = ((pitch * cols as f32) as i32, (pitch * rows as f32) as i32);
        let px = crop(gx as i32, gy as i32, gw, gh);
        let (ox, oy) = (gx - (gx as i32) as f32, gy - (gy as i32) as f32);
        let filled: Vec<bool> = (0..rows).flat_map(|r| (0..cols).map(move |c| (r, c)))
            .map(|(r, c)| super::spoil_filled(&super::shrink(&px, gw, gh, ox + c as f32 * pitch, oy + r as f32 * pitch, size))).collect();
        for r in 0..rows { println!("{}", (0..cols).map(|c| if filled[(r * cols + c) as usize] { '#' } else { '.' }).collect::<String>()); }
        let dir = std::path::PathBuf::from(std::env::var("APPDATA").unwrap()).join("com.grobbs.poefiltereditor");
        let file: filter_core::prices::PriceFile = serde_json::from_str(&std::fs::read_to_string(dir.join("prices_poe2.json")).unwrap()).unwrap();
        let icons: std::collections::HashMap<String, String> = serde_json::from_str(&std::fs::read_to_string(dir.join("icons_poe2.json")).unwrap()).unwrap();
        let uniq = super::unique_entries(&file, &icons);
        let pics = super::load_unique_pics(&dir, &uniq.iter().map(|u| u.0.clone()).collect::<Vec<_>>());
        let refs: Vec<&super::UniquePic> = pics.iter().map(|p| &p.1).collect();
        let marked: Vec<bool> = (0..rows).flat_map(|r| (0..cols).map(move |c| (r, c)))
            .map(|(r, c)| super::deferred_mark(&px, gw, gh, ox + c as f32 * pitch, oy + r as f32 * pitch, size)).collect();
        println!("deferred: {:?}", (0..rows * cols).filter(|&i| marked[i as usize]).map(|i| (i / cols, i % cols)).collect::<Vec<_>>());
        // The same squares get the same numbers again, and a glance is quick enough for a few a second.
        let mut seen = super::Looks::default();
        let look = |seen: &mut super::Looks, px: &[u8]| seen.read(&(0..rows * cols).map(|i| super::shrink(px, gw, gh, ox + (i % cols) as f32 * pitch, oy + (i / cols) as f32 * pitch, size)).collect::<Vec<_>>(), &filled);
        let first = look(&mut seen, &px);
        let t0 = std::time::Instant::now();
        let dimmer: Vec<u8> = px.iter().map(|&b| (b as f32 * 0.8) as u8).collect();
        let t1 = std::time::Instant::now();
        assert_eq!(first, look(&mut seen, &dimmer));
        println!("glance {} ms (dimming {} ms)", t1.elapsed().as_millis(), (t1 - t0).as_millis());
        let mut edges = super::Edges::read(&px, gw, gh, ox, oy, pitch, size, cols, rows, &filled, &marked);
        let was = super::find_uniques(&px, gw, gh, ox, oy, pitch, size, cols, rows, &filled, &marked, None, &refs).0;
        println!("without corners: {:?}", was.iter().map(|&(r, c, k, ..)| (r, c, uniq.iter().find(|u| u.0 == pics[k].0).unwrap().1[0].0.clone())).collect::<Vec<_>>());
        let t2 = std::time::Instant::now();
        let (hits, taken) = super::find_uniques(&px, gw, gh, ox, oy, pitch, size, cols, rows, &filled, &marked, Some(&mut edges), &refs);
        println!("matched in {} ms", t2.elapsed().as_millis());
        let gear = edges.gear(&taken);
        // Everything told: the problem spotter has nothing to say. With one thing not told, it names it.
        assert!(super::nearly(&px, gw, gh, ox, oy, pitch, size, cols, &taken, &marked, &edges, &refs).is_none());
        if path.contains("1798338804") {
            let mut t = taken.clone();
            for r in 4..7 { for c in 1..3 { t[r * 12 + c] = false; } }
            let near = super::nearly(&px, gw, gh, ox, oy, pitch, size, cols, &t, &marked, &edges, &refs).expect("the Brass Dome");
            assert_eq!(((near.0, near.1), uniq.iter().find(|u| u.0 == pics[near.2].0).unwrap().1[0].0.as_str()), ((4, 1), "The Brass Dome"));
        }
        let mut found = vec![];
        for (r, c, k, d, same, sure) in &hits {
            let names = &uniq.iter().find(|u| u.0 == pics[*k].0).unwrap().1;
            println!("row {r} col {c} {}x{}: {:?}  d {d:.4} next of its size {same:.4} sure {sure}", pics[*k].1.w, pics[*k].1.h, names);
            found.push((*r, *c, names[0].0.clone()));
        }
        // SQUARE_PNG=<file>: save the empty blue square (`ITEM_SQUARE`), the middle value of every dim blue square, point by point.
        if let Ok(file) = std::env::var("SQUARE_PNG") {
        let pn = 105usize;
        let sq = |i: u32| -> Vec<f32> { super::shrink_box(&px, gw, gh, ox + (i % cols) as f32 * pitch, oy + (i / cols) as f32 * pitch, pitch, pitch, pn, pn) };
        let dim: Vec<Vec<f32>> = (0..rows * cols).filter(|&i| filled[i as usize]).map(sq).filter(|v| { let m = v.iter().sum::<f32>() / v.len() as f32; m < 0.20 }).collect();
        let tile: Vec<f32> = (0..pn * pn * 3).map(|k| { let mut q: Vec<f32> = dim.iter().map(|v| v[k]).collect(); q.sort_by(f32::total_cmp); q[q.len() * 2 / 5] }).collect();
        image::RgbImage::from_raw(pn as u32, pn as u32, tile.iter().map(|v| (v * 255.0).round() as u8).collect()).unwrap().save(file).unwrap();
        }
        for i in 0..rows * cols {
            let (r, c) = (i / cols, i % cols);
            let Some((iw, ih)) = edges.size_at(r, c) else { continue };
            if taken[i as usize] { continue; }
            let b = super::shrink_box(&px, gw, gh, ox + c as f32 * pitch, oy + r as f32 * pitch, iw as f32 * pitch - (pitch - size), ih as f32 * pitch - (pitch - size), iw as usize * super::UN, ih as usize * super::UN);
            let mark = marked[((r + ih - 1) * cols + c + iw - 1) as usize];
            let mut ds: Vec<(f32, String)> = pics.iter().filter(|p| p.1.w == iw && p.1.h == ih)
                .map(|p| (super::pic_distance(&b, &p.1.px, iw as usize * super::UN, ih as usize * super::UN, mark), uniq.iter().find(|u| u.0 == p.0).unwrap().1[0].0.clone())).collect();
            ds.sort_by(|a, b| a.0.total_cmp(&b.0));
            println!("NOT FOUND row {r} col {c} {iw}x{ih} mark {mark}: {:?}", ds.iter().take(4).collect::<Vec<_>>());
        }
        let left: Vec<(u32, u32)> = (0..rows * cols).filter(|&i| filled[i as usize] && !taken[i as usize] && !gear[i as usize]).map(|i| (i / cols, i % cols)).collect();
        println!("left for stacks: {left:?}");
        let deferred: Vec<(u32, u32)> = (0..rows * cols).filter(|&i| marked[i as usize]).map(|i| (i / cols, i % cols)).collect();
        // 27 Dec, "still flickering ... not showing prices on all the items still": four pictures of one window whose title was
        // read at three heights, and the next window. Every item is told, the faint and the grey ones too.
        let sorted = |v: &[(u32, u32, String)]| { let mut v = v.to_vec(); v.sort(); v };
        if ["1798338766", "1798338767", "1798338769", "1798338770"].iter().any(|n| path.contains(n)) {
            assert_eq!(sorted(&found), [(0, 0, "Greentusk"), (0, 2, "Gatecrasher"), (3, 1, "Sanguis Heroum"), (4, 1, "Arakaali's Gift"), (5, 1, "Blistering Bond"),
                (7, 0, "Sanguine Diviner"), (7, 1, "Pariah's Embrace")].map(|(r, c, n)| (r, c, n.to_string())));
            assert_eq!(left, vec![(3, 0), (4, 0), (4, 2), (5, 0), (6, 0), (6, 1)]);
        }
        if path.contains("1798338804") {
            assert_eq!(sorted(&found), [(0, 1, "Ming's Heart"), (0, 2, "Fairgraves' Curse"), (1, 0, "Greentusk"), (4, 1, "The Brass Dome"), (7, 1, "Arakaali's Gift"),
                (7, 2, "Bushwhack"), (8, 0, "Blueflame Bracers")].map(|(r, c, n)| (r, c, n.to_string())));
            assert_eq!(left, vec![(0, 0), (4, 0), (4, 3), (5, 0), (5, 3), (6, 0), (7, 0), (9, 2)]);
        }
        // 27 Dec, 15:26: the next window in colour, and one drained to grey after he spent his tribute.
        if path.contains("1798349172") {
            assert_eq!(sorted(&found), [(0, 2, "Bitterbloom"), (1, 0, "Greentusk"), (3, 2, "Calgyra's Arc"), (4, 1, "Grasp of Undeath"), (7, 1, "Arakaali's Gift"),
                (8, 0, "Valako's Vice")].map(|(r, c, n)| (r, c, n.to_string())));
        }
        if path.contains("1798349218") {
            assert_eq!(sorted(&found), [(0, 1, "The Prisoner's Manacles"), (0, 3, "Birth of Fury"), (2, 1, "Demon Stitcher"), (4, 1, "Font of Power"), (5, 0, "Saitha's Spear"),
                (7, 1, "Corona of the Red Sun"), (9, 0, "Rondel of Fragility"), (9, 2, "Polcirkeln")].map(|(r, c, n)| (r, c, n.to_string())));
        }
        if path.contains("1797666594") {
            assert_eq!(found, vec![(0, 0, "Atziri's Disdain".to_string()), (2, 0, "Midnight Braid".to_string()), (3, 0, "Oaksworn".to_string())]);
            // The two omens are left for the window to match as stacks.
            assert_eq!(left, vec![(6, 0), (7, 0)]);
            assert!(deferred.is_empty());
        }
        // 19 Dec, read-1797677519: two Greentusks, one deferred (ritual mark and white frame) and one deferred since
        // (mark only), and a deferred stack. Before, the framed one wasn't found.
        // 19 Dec, read-1797678788 (3,030 tribute): a Heatshiver and a Lifesprig he couldn't pay for yet, drawn grey and
        // faint. Before, neither was found (too little ahead of the next picture).
        if path.contains("1797678788") {
            assert!(found.contains(&(7, 0, "Heatshiver".to_string())) && found.contains(&(2, 2, "Lifesprig".to_string())), "{found:?}");
            // And two one-square uniques he named ("the ring and charm were uniques"), under the corner marks.
            assert!(found.contains(&(9, 0, "Gifts from Above".to_string())) && found.contains(&(0, 1, "Beira's Anguish".to_string())), "{found:?}");
        }
        // 24 Dec, "prices are sort of not on the items": six faint pieces of gear, five deferred items, two omens.
        if path.contains("1798106028") || path.contains("1798106115") {
            let boxes = [(0, 0, 2, 3), (0, 2, 2, 3), (0, 4, 2, 3), (3, 0, 1, 1), (3, 1, 2, 2), (3, 4, 2, 4), (5, 2, 2, 4), (7, 0, 2, 3)];
            for (r, c, k, ..) in &hits { assert!(boxes.contains(&(*r, *c, pics[*k].1.w, pics[*k].1.h)), "not on an item: {r},{c}"); }
            for b in &boxes { assert!(edges.fits(b.0, b.1, b.2, b.3, &marked), "{b:?}"); }
            // The tags his log had up on these items at 19:53 (row, col, w, h): none may stay.
            for (r, c, w, h) in [(4, 1, 2, 2), (0, 2, 2, 2), (2, 2, 2, 2), (6, 2, 2, 2), (3, 4, 2, 2)] { assert!(!edges.may_stay(r, c, w, h), "{r},{c}"); }
            for s in [(5, 1), (6, 1)] { assert!(left.contains(&s), "{left:?}"); }
        }
        // 26 Dec, "isn't showing prices for some of the items": a staff whose picture is slimmer than its squares, and a
        // wand whose tip covers its corner mark.
        if path.contains("1798278446") {
            let want = [(0, 0, "Greentusk"), (4, 0, "Corpsewade"), (6, 0, "Caged Mammoth"), (0, 2, "Nazir's Judgement"), (4, 2, "The Wicked Quill"), (7, 2, "Lifesprig")];
            assert_eq!(found, want.map(|(r, c, n)| (r, c, n.to_string())));
            assert_eq!(left, vec![(3, 0), (8, 0)]);
        }
        // 26 Dec, "the one item that wasn't being shown was 40 exalted": an omen between a robe and a charm.
        if path.contains("1798279148") {
            assert_eq!(left, vec![(0, 2), (1, 2), (3, 0), (3, 1), (7, 0), (9, 0)]);
        }
        if path.contains("1797677519") {
            assert_eq!(deferred, vec![(2, 1), (3, 0), (6, 1)]);
            assert!(found.contains(&(0, 0, "Greentusk".to_string())) && found.contains(&(4, 0, "Greentusk".to_string())), "{found:?}");
        }
    }

    /// Pictures of the Ritual window one after another, as the app numbers their squares (`Looks`), for replaying what the
    /// window shows. `FAVOURS_BMPS=<a.bmp>;<b.bmp> FAVOURS_AT=614,534.5 FAVOURS_OUT=<file.json>`
    #[test]
    #[ignore]
    fn favours_looks() {
        let (Ok(paths), Ok(at), Ok(out)) = (std::env::var("FAVOURS_BMPS"), std::env::var("FAVOURS_AT"), std::env::var("FAVOURS_OUT")) else { return };
        let (gx, gy) = at.split_once(',').map(|(x, y)| (x.parse::<f32>().unwrap(), y.parse::<f32>().unwrap())).unwrap();
        let mut eyes = super::Eyes::new();
        let all: Vec<serde_json::Value> = paths.split(';').map(|path| {
            let im = image::open(path).unwrap().to_rgb8();
            let px: Vec<u8> = im.pixels().flat_map(|p| [p[2], p[1], p[0], 255]).collect();
            let (w, h, u) = (im.width() as i32, im.height() as i32, im.height() as f32);
            let cells: Vec<Vec<u8>> = (0..super::FAV_COLS * super::FAV_ROWS).map(|i| super::shrink(&px, w, h, gx + (i % super::FAV_COLS) as f32 * super::FAV_PITCH * u,
                gy + (i / super::FAV_COLS) as f32 * super::FAV_PITCH * u, super::FAV_SIZE * u)).collect();
            let filled: Vec<bool> = cells.iter().map(|c| super::spoil_filled(c)).collect();
            serde_json::json!({ "looks": eyes.looks.read(&cells, &filled), "shapes": eyes.shapes.read(&cells, &filled), "cells": cells })
        }).collect();
        std::fs::write(out, serde_json::json!({ "shots": all, "empty": super::empty_cell() }).to_string()).unwrap();
    }

    /// The grid check that keeps the tags up through a missed title (19 Dec), on his pictures: the same Ritual window
    /// again, the same with the price window over part of it, and screens without it. Only the newest 15 pictures are kept, so
    /// one that has gone is left out.
    #[test]
    fn grid_still_there_on_his_pictures() {
        let dir = std::path::PathBuf::from(std::env::var("USERPROFILE").unwrap()).join("Documents/My Games/Path of Exile 2/ReaderSnapshots");
        let load = |n: &str| -> Option<(Vec<u8>, i32, i32)> {
            let b = std::fs::read(dir.join(format!("read-{n}.bmp"))).ok()?;
            let le = |i: usize| i32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
            let (off, w, h) = (le(10) as usize, le(18), le(22));
            let (hh, flip) = (h.abs(), h > 0);
            let mut px = Vec::with_capacity((w * hh * 4) as usize);
            for row in 0..hh {
                let r = if flip { hh - 1 - row } else { row };
                let s = off + (r * w * 4) as usize;
                px.extend_from_slice(&b[s..s + (w * 4) as usize]);
            }
            Some((px, w, hh))
        };
        let (gx, gy, pitch, size) = (615.0, 534.5, 105.36, 102.86);
        let pic_of = |n: &str| load(n).map(|(px, w, h)| super::GridPic { gx, gy, pitch, size, cols: 12, rows: 10,
            px: (0..10).flat_map(|r| (0..12).map(move |c| (r, c))).map(|(r, c)| super::shrink(&px, w, h, gx + c as f32 * pitch, gy + r as f32 * pitch, size)).collect() });
        let same = |a: &str, b: &str| -> Option<bool> { let p = pic_of(a)?; let (px, w, h) = load(b)?; Some(super::same_grid(&px, w, h, gx, gy, &p)) };
        let Some(s) = same("1797677489", "1797677519") else { return };
        assert!(s, "same window");
        assert_ne!(same("1797676105", "1797676099"), Some(false), "price window over part of it");
        assert_ne!(same("1797677519", "1797678179"), Some(true), "game ground");
        assert_ne!(same("1797677519", "1797663110"), Some(true), "another screen");
    }

}
