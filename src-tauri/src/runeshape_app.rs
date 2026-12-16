//! PoE 2 Runeshape Combinations prices over the game (15 Dec 2026; he asked for a price next to each row, like the
//! RuneshapePriceChecker tool, in Lodestone's style). While PoE 2 is in front, a small strip where the panel's title
//! sits is read twice a second; once "Runeshape Combinations" is there, the panel is read, each row priced
//! (`filter_core::runeshape`) and a see-through, click-through window shows the prices right of the rows.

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
struct PanelView { rows: Vec<RowView>, divine: Option<f64> }

// ---------- Gem rows ("Skill: Repulsion", 16 Dec): poe.ninja has no price for gems, so the trade site is asked ----------

/// What the trade site said about a gem: (exalted, few listed) or nothing, its picture, and how long that holds.
#[derive(Clone)]
struct GemPrice { value: Option<(f64, bool)>, icon: Option<String>, at: Instant, keep: Duration }

fn gem_cache() -> &'static Mutex<std::collections::HashMap<String, GemPrice>> {
    static C: std::sync::OnceLock<Mutex<std::collections::HashMap<String, GemPrice>>> = std::sync::OnceLock::new();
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
fn gem_known(data_dir: &Path, read: &str) -> Option<GemPrice> {
    let Some(name) = gem_name(data_dir, read) else {
        return Some(GemPrice { value: None, icon: None, at: Instant::now(), keep: Duration::MAX });
    };
    gem_cache().lock().unwrap().get(&name).filter(|g| g.at.elapsed() < g.keep).cloned()
}

/// Asks the trade site about these gems, one after another in the background (inside its rate limits, shared with
/// Ctrl+D), unless a lookup is already running. Prices are kept an hour; a failed lookup is tried again in 2 minutes.
fn ask_gems(app: &AppHandle, reads: Vec<String>) {
    static BUSY: AtomicBool = AtomicBool::new(false);
    if reads.is_empty() || BUSY.swap(true, Ordering::SeqCst) { return; }
    let app = app.clone();
    thread::spawn(move || {
        let data_dir = app.state::<AppState>().data_dir.clone();
        for read in reads {
            let Some(name) = gem_name(&data_dir, &read) else { continue };
            if gem_cache().lock().unwrap().get(&name).is_some_and(|g| g.at.elapsed() < g.keep) { continue; }
            wait_for_room();
            let got = look_up_gem(&app, &name);
            let g = match got {
                Ok((value, icon)) => GemPrice { value, icon, at: Instant::now(), keep: Duration::from_secs(3600) },
                Err(_) => GemPrice { value: None, icon: None, at: Instant::now(), keep: Duration::from_secs(120) },
            };
            gem_cache().lock().unwrap().insert(name, g);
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
fn look_up_gem(app: &AppHandle, name: &str) -> Result<(Option<(f64, bool)>, Option<String>), String> {
    let state = app.state::<AppState>();
    let league = league_app::trade_league_of(app, Game::Poe2)
        .or_else(|| state.prices.lock().unwrap().get(&Game::Poe2).map(|f| f.league.clone())).ok_or("no league")?;
    let (k, rates) = {
        let prices = state.prices.lock().unwrap();
        let f = prices.get(&Game::Poe2).ok_or("no prices")?;
        let k = filter_core::prices::chaos_per_unit(f);
        (k, filter_core::trade::rates(|n| filter_core::prices::price_of(f, None, n, "Currency").map(|v| v * k)))
    };
    trade_gem_price(&league, name, k, &rates)
}

/// `k`: chaos per exalted; `rates`: chaos per trade currency.
fn trade_gem_price(league: &str, name: &str, k: f64, rates: &std::collections::HashMap<String, f64>) -> Result<(Option<(f64, bool)>, Option<String>), String> {
    let q = serde_json::json!({ "query": { "type": name, "status": { "option": "securable" } }, "sort": { "price": "asc" } });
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
    thread::spawn(move || {
        let mut misses = 0u32;
        let mut shown = false;
        let mut last_full = Instant::now() - Duration::from_secs(10);
        loop {
            thread::sleep(Duration::from_millis(500));
            let Some(w) = app.get_webview_window("runeshape") else { continue };
            let hide = |w: &tauri::WebviewWindow| { if w.is_visible().unwrap_or(false) { let _ = w.hide(); } };
            if !IN_POE2.load(Ordering::Relaxed) || !game_in_front() || !play_app::runeshape_on(&app) { if shown { hide(&w); shown = false; } continue; }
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
                price_rows(&g.lines, file, |read| gem_known(&data_dir, read).and_then(|p| p.value))
            };
            let Some(rows) = rows.filter(|r| !r.is_empty()) else { continue };
            ask_gems(&app, rows.iter().filter(|r| r.gem && gem_known(&data_dir, &r.name).is_none()).map(|r| r.name.clone()).collect());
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
    let gems: Vec<Option<GemPrice>> = rows.iter().map(|r| if r.gem { gem_known(data_dir, &r.name) } else { None }).collect();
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
    };
    win_place::placing();
    let _ = w.set_size(tauri::PhysicalSize::new((0.17 * u) as u32, (bottom - top).max(20.0) as u32));
    let _ = w.set_position(PhysicalPosition::new(wx, wy));
    let _ = w.set_ignore_cursor_events(true);
    let _ = w.emit("runeshape-rows", view);
    if !w.is_visible().unwrap_or(false) {
        let front = game_in_front();
        let _ = w.show();
        // Never in screen pictures, so the reader always sees the game under it.
        play_app::keep_out_of_pictures(w);
        if front { focus_game(); }
    }
}

// ---------- War Spoils ("Take 1 item", 15 Dec): its stacks show only pictures ----------

/// One cell of the War Spoils grid, shrunk to 20 x 20 RGB for the window to recognise by picture (src/iconMatch.ts).
#[derive(Serialize, Clone)]
struct SpoilCell { row: u32, col: u32, px: Vec<u8>, count: Option<u32> }
// count: the stack size. Windows' reader won't read the small lone number in the corner (tried 15 Dec: cut out, made
// bigger, black on white, side by side: nothing), so it stays None for now and the window prices one of each.

#[derive(Serialize, Clone)]
struct SpoilsView { cells: Vec<SpoilCell>, pitch: f32, size: f32, cands: Vec<SpoilCand>, divine: Option<f64> }

#[derive(Serialize, Clone)]
struct SpoilCand { name: String, icon: String, value: f64 }

const SPOIL_COLS: u32 = 8;
const SPOIL_ROWS: u32 = 5;
/// Kinds of stackable things War Spoils can hold (price-file groups).
const SPOIL_CATS: [&str; 12] = ["Currency", "Fragments", "Essences", "SoulCores", "Runes", "Ritual", "Expedition", "Delirium", "Breach", "Verisium", "Abyss", "Idols"];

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

fn start_spoils(app: AppHandle) {
    thread::spawn(move || {
        let mut misses = 0u32;
        let mut shown = false;
        let mut last_full = Instant::now() - Duration::from_secs(10);
        loop {
            thread::sleep(Duration::from_millis(600));
            let Some(w) = app.get_webview_window("warspoils") else { continue };
            let hide = |w: &tauri::WebviewWindow| { if w.is_visible().unwrap_or(false) { let _ = w.hide(); } };
            if !IN_POE2.load(Ordering::Relaxed) || !game_in_front() || !play_app::runeshape_on(&app) { if shown { hide(&w); shown = false; } continue; }
            let Some((x, y, cw, ch)) = game_client_rect() else { continue };
            let u = ch as f32;
            // Its title sits about a quarter of the way down (4K: "WAR SPOILS" at 1146,600).
            let (sx, sy) = (x + (0.2 * u) as i32, y + (0.24 * u) as i32);
            let sw = ((0.8 * u) as i32).min(cw - (0.2 * u) as i32);
            let found = screen::grab_and_read(sx, sy, sw, (0.08 * u) as i32).ok()
                .and_then(|g| g.lines.iter().find(|(t, _)| is_spoils_title(t)).map(|(_, b)| (g.x as f32 + b[0] + b[2] / 2.0, g.y as f32 + b[1])));
            let Some((tcx, ty)) = found else {
                misses += 1;
                if misses >= 2 && shown { hide(&w); shown = false; }
                continue;
            };
            misses = 0;
            if shown && last_full.elapsed() < Duration::from_millis(2000) { continue; }
            last_full = Instant::now();
            // The grid, measured on his 4K picture: 8 x 5 cells of 103 px every 106.3 px, its left edge 422 px left of the
            // title's middle and its top 77 px under the title's top.
            let (pitch, size) = (0.0492 * u, 0.0477 * u);
            let (gx, gy) = (tcx - 0.1954 * u, ty + 0.0356 * u);
            let Ok(g) = screen::grab_and_read(gx as i32, gy as i32, (pitch * SPOIL_COLS as f32) as i32, (pitch * SPOIL_ROWS as f32) as i32) else { continue };
            let (ox, oy) = (gx - g.x as f32, gy - g.y as f32);
            let mut cells = vec![];
            for row in 0..SPOIL_ROWS {
                for col in 0..SPOIL_COLS {
                    let (cx, cy) = (ox + col as f32 * pitch, oy + row as f32 * pitch);
                    cells.push(SpoilCell { row, col, px: shrink(&g.px, g.w, g.h, cx, cy, size), count: None });
                }
            }
            let state = app.state::<AppState>();
            let icons = state.icons.lock().unwrap().get(&Game::Poe2).cloned().unwrap_or_default();
            let (mut cands, divine, priced) = {
                let prices = state.prices.lock().unwrap();
                let Some(file) = prices.get(&Game::Poe2) else { continue };
                (file.items.iter().filter(|i| SPOIL_CATS.contains(&i.cat.as_str()) && i.variant.is_none())
                    .filter_map(|i| icons.get(&i.name).map(|ic| SpoilCand { name: i.name.clone(), icon: ic.clone(), value: i.value })).collect::<Vec<_>>(),
                 file.items.iter().find(|i| i.name == "Divine Orb").map(|i| i.value),
                 file.items.iter().map(|i| i.name.clone()).collect::<std::collections::HashSet<_>>())
            };
            cands.extend(spoil_unpriced(&state.data_dir, &priced));
            win_place::placing();
            let _ = w.set_size(tauri::PhysicalSize::new((pitch * SPOIL_COLS as f32) as u32, (pitch * SPOIL_ROWS as f32) as u32));
            let _ = w.set_position(PhysicalPosition::new(gx as i32, gy as i32));
            let _ = w.set_ignore_cursor_events(true);
            let _ = w.emit("warspoils-cells", SpoilsView { cells, pitch, size, cands, divine });
            if !w.is_visible().unwrap_or(false) {
                let front = game_in_front();
                let _ = w.show();
                play_app::keep_out_of_pictures(&w);
                if front { focus_game(); }
            }
            shown = true;
        }
    });
}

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
        let rows = filter_core::runeshape::price_rows(&lines, &file, |_| None).unwrap();
        for r in &rows { println!("{} {:?} {:?}", r.text, r.value, r.area); }
        assert!(rows.len() >= 8, "{}", rows.len());
        if rows.iter().any(|r| r.gem) {
            // 16 Dec's remnant: a Verisium Pile and seven gems.
            assert_eq!(rows.len(), 8);
            assert_eq!(rows.iter().filter(|r| r.gem).count(), 7);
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
        let (value, icon) = super::trade_gem_price(&f.league, "Eternal March", k, &rates).unwrap();
        println!("Eternal March: {value:?} ex, picture {icon:?}");
        let (v, _) = value.expect("priced");
        assert!(v > 0.1 && v < 1000.0, "{v}");
        assert!(icon.is_some_and(|i| i.starts_with("https://")));
        // RUNE_ALL=1: every gem of his 16 Dec remnant (14 calls, paced by the site's limits); or RUNE_ALL=Gem A,Gem B.
        if let Ok(list) = std::env::var("RUNE_ALL") {
            let all = ["Concussive Runes", "Conductive Runes", "Repulsion", "Frostflame Nova", "Fragments Of The Past", "Detonate Living"];
            let gems: Vec<&str> = if list == "1" { all.to_vec() } else { list.split(',').map(str::trim).collect() };
            for g in gems {
                super::wait_for_room();
                match super::trade_gem_price(&f.league, g, k, &rates) { Ok((value, icon)) => println!("{g}: {value:?} {}", icon.unwrap_or_default()), Err(e) => println!("{g}: {e}") }
            }
        }
    }

    /// His War Spoils picture: the title found in the strip the watcher reads, and the stack sizes in the grid.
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

}
