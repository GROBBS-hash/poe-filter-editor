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
}

#[derive(Serialize, Clone)]
struct PanelView { rows: Vec<RowView>, divine: Option<f64> }

pub fn start(app: AppHandle) {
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
            let rows = {
                let prices = state.prices.lock().unwrap();
                let Some(file) = prices.get(&Game::Poe2) else { continue };
                price_rows(&g.lines, file)
            };
            let Some(rows) = rows.filter(|r| !r.is_empty()) else { continue };
            let divine = state.prices.lock().unwrap().get(&Game::Poe2)
                .and_then(|f| f.items.iter().find(|i| i.name == "Divine Orb").map(|i| i.value));
            let icons = state.icons.lock().unwrap().get(&Game::Poe2).cloned().unwrap_or_default();
            show(&w, &rows, g.x, g.y, u, divine, &icons);
            shown = true;
        }
    });
}

fn show(w: &tauri::WebviewWindow, rows: &[Row], gx: i32, gy: i32, u: f32, divine: Option<f64>, icons: &std::collections::HashMap<String, String>) {
    let right = rows.iter().map(|r| r.area[0] + r.area[2]).fold(0.0f32, f32::max);
    let top = rows.iter().map(|r| r.area[1]).fold(f32::MAX, f32::min) - 0.02 * u;
    let bottom = rows.iter().map(|r| r.area[1] + r.area[3]).fold(0.0f32, f32::max) + 0.02 * u;
    let (wx, wy) = (gx + (right + 0.025 * u) as i32, gy + top as i32);
    let view = PanelView {
        rows: rows.iter().map(|r| RowView {
            y: r.area[1] + r.area[3] / 2.0 - top, h: (0.016 * u).max(12.0), text: r.text.clone(), value: r.value, high: r.high,
            thin: r.thin, best: r.best, icon: icons.get(&r.name).cloned(),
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
        let rows = filter_core::runeshape::price_rows(&lines, &file).unwrap();
        for r in &rows { println!("{} {:?} {:?}", r.text, r.value, r.area); }
        assert!(rows.len() >= 8, "{}", rows.len());
        assert!(rows.iter().any(|r| r.best && r.text == "2x Chaos Orb"));
    }
}
