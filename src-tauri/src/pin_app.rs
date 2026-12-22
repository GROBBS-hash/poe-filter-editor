//! Pinned price (22 Dec 2026, from GoOrb; he picked the mock-up): "Pin" in the price window leaves a small copy of that
//! price check over the game, so the next Ctrl+D can be read beside it. One at a time; pinning another replaces it.
//! The window ("tradepin") is made the first time it's needed, sizes itself, and remembers where you drag it.

use super::*;

static PINNED: Mutex<Option<serde_json::Value>> = Mutex::new(None);
const LABEL: &str = "tradepin";

/// What's pinned (the small window asks when it opens, the price window to show "Pinned").
#[tauri::command]
pub fn trade_pinned() -> Option<serde_json::Value> { PINNED.lock().unwrap().clone() }

/// Pins this price check: {title, base, colour, sub, stats, column, setup, res, at}. `quiet`: its Refresh got new
/// prices, so only remember them.
#[tauri::command(async)]
pub fn trade_pin(app: AppHandle, data: serde_json::Value, quiet: Option<bool>) -> Result<(), String> {
    *PINNED.lock().unwrap() = Some(data.clone());
    let _ = app.emit("trade-pinned", &data);
    if quiet.unwrap_or(false) { return Ok(()); }
    let w = match app.get_webview_window(LABEL) {
        Some(w) => w,
        None => tauri::WebviewWindowBuilder::new(&app, LABEL, tauri::WebviewUrl::App("index.html".into()))
            .title("Pinned price").inner_size(352.0, 330.0).decorations(false).transparent(true).always_on_top(true)
            .skip_taskbar(true).resizable(false).shadow(false).focused(false).visible(false).build().map_err(err)?,
    };
    if !w.is_visible().unwrap_or(false) && !win_place::restore(&app, &w) { beside_price_window(&app, &w); }
    let _ = w.show();
    // The price window closes (its small copy is up now) and the game gets the keyboard back.
    if let Some(t) = app.get_webview_window("trade") { hide_trade(&t); }
    focus_game();
    Ok(())
}

/// The first time: next to the price window, on whichever side has room.
fn beside_price_window(app: &AppHandle, w: &tauri::WebviewWindow) {
    let Some(t) = app.get_webview_window("trade") else { return };
    let (Ok(p), Ok(s), Ok(own)) = (t.outer_position(), t.outer_size(), w.outer_size()) else { return };
    let Some((mx, my, mw, mh)) = monitor_at(&t, p.x as f64 + 1.0, p.y as f64 + 1.0) else { return };
    let (ow, oh) = (own.width as i32, own.height as i32);
    let left = p.x - ow - 12;
    let x = if left >= mx { left } else { (p.x + s.width as i32 + 12).min(mx + mw - ow) };
    win_place::placing();
    let _ = w.set_position(PhysicalPosition::new(x, p.y.clamp(my, (my + mh - oh).max(my))));
}

#[tauri::command(async)]
pub fn trade_unpin(app: AppHandle) {
    *PINNED.lock().unwrap() = None;
    let _ = app.emit("trade-pinned", serde_json::Value::Null);
    let Some(w) = app.get_webview_window(LABEL) else { return };
    let ours = w.is_focused().unwrap_or(false);
    let _ = w.hide();
    if ours { focus_game(); }
}

/// The game gets the keyboard back after a click in the pinned window.
#[tauri::command(async)]
pub fn trade_pin_done() { focus_game(); }

/// The price window just lost focus: was it to the pinned one? Then it stays open.
#[tauri::command(async)]
pub fn trade_pin_clicked(app: AppHandle) -> bool {
    let Some(w) = app.get_webview_window(LABEL).filter(|w| w.is_visible().unwrap_or(false)) else { return false };
    // Windows moves the focus a moment after the old window hears it lost it.
    thread::sleep(Duration::from_millis(40));
    w.is_focused().unwrap_or(false)
}

/// Is this point (screen pixels) on the pinned window?
#[cfg(windows)]
pub fn covers(app: &AppHandle, x: i32, y: i32) -> bool {
    let Some(w) = app.get_webview_window(LABEL).filter(|w| w.is_visible().unwrap_or(false)) else { return false };
    let (Ok(o), Ok(s)) = (w.outer_position(), w.outer_size()) else { return false };
    x >= o.x && x < o.x + s.width as i32 && y >= o.y && y < o.y + s.height as i32
}
