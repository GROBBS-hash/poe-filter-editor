//! Our windows over the game remember where you put them (and how big you made them),
//! all the same way: saved in windows.json in the data folder half a second after a move
//! or resize, put back (and pulled fully onto a screen) each time they're shown.
//!
//! - "build" (F6) and "atlas" (F7): place and size; they have a resize grip.
//! - "trades", "earnings" and "batch": place only (they size themselves to what they show).
//! - Play windows (22 Nov): "sheet" and "notes" place and size; "tracker" and "searches" place only.
//! - "level" (F8): place and size since 17 Dec 2026 (his screenshot: "I can't make it longer. I can't make it shorter").

use super::*;
use std::collections::HashMap;

/// Windows whose size is remembered too.
const SIZED: [&str; 5] = ["build", "atlas", "sheet", "notes", "level"];
/// Windows whose place is remembered.
const PLACED: [&str; 17] = ["shoptab", "build", "atlas", "trades", "earnings", "batch", "level", "tracker", "searches", "sheet", "notes", "splits", "challenges", "next", "merc", "pricesearch", "tradepin"];

#[derive(Serialize, serde::Deserialize, Clone, Copy, PartialEq)]
struct Place { x: i32, y: i32, w: u32, h: u32 }

static PLACES: Mutex<Option<HashMap<String, Place>>> = Mutex::new(None);
/// Bumped on every move/resize; the save waits until it settles (no file write per pixel dragged).
static GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
/// While we place a window ourselves, that doesn't count as you moving it.
static PLACING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

fn path(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("windows.json") }

fn with_places<T>(app: &AppHandle, f: impl FnOnce(&mut HashMap<String, Place>) -> T) -> T {
    let mut g = PLACES.lock().unwrap();
    let map = g.get_or_insert_with(|| {
        let dir = app.state::<AppState>().data_dir.clone();
        let mut m: HashMap<String, Place> = std::fs::read_to_string(path(app)).ok()
            .and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        // The atlas window kept its own file before 21 Nov.
        if !m.contains_key("atlas") {
            if let Some(p) = std::fs::read_to_string(dir.join("atlas_window.json")).ok().and_then(|t| serde_json::from_str(&t).ok()) {
                m.insert("atlas".into(), p);
            }
        }
        m
    });
    f(map)
}

/// Moved or resized by hand: remember it.
pub fn on_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if let tauri::WindowEvent::Focused(focused) = event {
        if window.label() == "main" { beat_as(window.app_handle(), Some(*focused)); }
        return;
    }
    if !matches!(event, tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_)) { return; }
    let label = window.label().to_string();
    if label == "main" { back_maximised(window); save_main_soon(window.app_handle()); return; }
    if !PLACED.contains(&label.as_str()) { return; }
    if PLACING.load(Ordering::Relaxed) || !window.is_visible().unwrap_or(false) || window.is_minimized().unwrap_or(false) { return; }
    let (Ok(p), Ok(s)) = (window.outer_position(), window.outer_size()) else { return };
    if s.width < 60 || s.height < 40 { return; }
    let app = window.app_handle().clone();
    with_places(&app, |m| { m.insert(label, Place { x: p.x, y: p.y, w: s.width, h: s.height }); });
    let gen = GEN.fetch_add(1, Ordering::Relaxed) + 1;
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(500));
        if GEN.load(Ordering::Relaxed) != gen { return; }
        let text = with_places(&app, |m| serde_json::to_string_pretty(m).ok());
        if let Some(text) = text { let _ = std::fs::write(path(&app), text); }
    });
}

static MAIN_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// The main window's place: its normal (not maximised) rectangle, in Windows' own terms, and whether it's maximised.
#[derive(Serialize, serde::Deserialize, Clone, Copy, Debug)]
struct MainPlace { l: i32, t: i32, r: i32, b: i32, max: bool }

fn main_path(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("main_window.json") }

/// Smaller than the main window can really be (its least is 760 x 520 at 100%): not a place to keep or go back to.
/// (19 Dec: 284 x 248 got saved around the Buy freeze, and every restart opened the editor that small.)
fn too_small(p: &MainPlace) -> bool { p.r - p.l < 600 || p.b - p.t < 400 }

/// The main window's place, saved now. Windows' own placement (GetWindowPlacement) keeps the normal rectangle even
/// while the window is maximised or minimised, so a window maximised on the other screen comes back there (10 Dec:
/// the window-state plugin put it back on his main screen after updates, as it only saves on a normal quit and loses
/// the screen of a maximised window).
/// Minimised or in the tray, a window isn't maximised as far as Windows says, so then the saved answer stays: he can't
/// have changed it meanwhile. (19 Dec: a restart behind the game minimises the editor, that minimise was saved as "not
/// maximised", and every restart after opened it at its smaller normal size.)
pub fn save_main(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    let Some((mut p, says_max)) = read_main(&w) else { return };
    if too_small(&p) { return; }
    if !says_max { p.max = saved_main(app).map_or(p.max, |s| s.max); }
    if let Ok(t) = serde_json::to_string(&p) { let _ = std::fs::write(main_path(app), t); }
}

fn saved_main(app: &AppHandle) -> Option<MainPlace> {
    serde_json::from_str(&std::fs::read_to_string(main_path(app)).ok()?).ok()
}

/// Its place now, and whether that tells if it's maximised (only while it's on screen and not minimised).
#[cfg(windows)]
fn read_main(w: &tauri::WebviewWindow) -> Option<(MainPlace, bool)> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowPlacement, IsIconic, IsWindowVisible, IsZoomed, WINDOWPLACEMENT};
    let h = HWND(w.hwnd().ok()?.0 as _);
    let mut wp = WINDOWPLACEMENT { length: std::mem::size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
    unsafe { GetWindowPlacement(h, &mut wp).ok()? };
    let r = wp.rcNormalPosition;
    let (shown, min, max) = unsafe { (IsWindowVisible(h).as_bool(), IsIconic(h).as_bool(), IsZoomed(h).as_bool()) };
    Some((MainPlace { l: r.left, t: r.top, r: r.right, b: r.bottom, max }, shown && !min))
}
#[cfg(not(windows))]
fn read_main(_: &tauri::WebviewWindow) -> Option<(MainPlace, bool)> { None }

/// Puts the (still hidden) main window back where it was. The first time, takes the old plugin file's spot.
/// Returns whether it should be maximised once shown.
fn restore_main(app: &AppHandle, w: &tauri::WebviewWindow) -> bool {
    let saved: Option<MainPlace> = std::fs::read_to_string(main_path(app)).ok().and_then(|t| serde_json::from_str(&t).ok())
        .or_else(|| {
            let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(app.state::<AppState>().data_dir.join(".window-state.json")).ok()?).ok()?;
            let m = &v["main"];
            let (x, y, wd, ht) = (m["x"].as_i64()? as i32, m["y"].as_i64()? as i32, m["width"].as_i64()? as i32, m["height"].as_i64()? as i32);
            let max = m["maximized"].as_bool().unwrap_or(false);
            // A maximised save keeps its screen in prev_x/prev_y.
            let (x, y) = if max { (m["prev_x"].as_i64().unwrap_or(x as i64) as i32, m["prev_y"].as_i64().unwrap_or(y as i64) as i32) } else { (x, y) };
            Some(MainPlace { l: x, t: y, r: x + wd, b: y + ht, max })
        });
    let Some(p) = saved.filter(|p| !too_small(p)) else { return false };
    // Only onto a screen that's still there (a monitor unplugged: let it open as usual).
    let on_screen = w.available_monitors().unwrap_or_default().iter().any(|m| {
        let (mx, my) = (m.position().x, m.position().y);
        let (mw, mh) = (m.size().width as i32, m.size().height as i32);
        p.l < mx + mw && p.r > mx && p.t < my + mh && p.b > my
    });
    if !on_screen { return false; }
    place_main(w, &p);
    p.max
}

#[cfg(windows)]
fn place_main(w: &tauri::WebviewWindow, p: &MainPlace) {
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::UI::WindowsAndMessaging::{SetWindowPlacement, SW_HIDE, WINDOWPLACEMENT, WINDOWPLACEMENT_FLAGS, WPF_RESTORETOMAXIMIZED};
    let Ok(h) = w.hwnd() else { return };
    let wp = WINDOWPLACEMENT {
        length: std::mem::size_of::<WINDOWPLACEMENT>() as u32,
        flags: if p.max { WPF_RESTORETOMAXIMIZED } else { WINDOWPLACEMENT_FLAGS(0) },
        showCmd: SW_HIDE.0 as u32,
        rcNormalPosition: RECT { left: p.l, top: p.t, right: p.r, bottom: p.b },
        ..Default::default()
    };
    unsafe { let _ = SetWindowPlacement(HWND(h.0 as _), &wp); }
}
#[cfg(not(windows))]
fn place_main(w: &tauri::WebviewWindow, p: &MainPlace) {
    let _ = w.set_position(PhysicalPosition::new(p.l, p.t));
    let _ = w.set_size(tauri::PhysicalSize::new((p.r - p.l) as u32, (p.b - p.t) as u32));
}

/// Saved a second after the main window stops moving or resizing.
fn save_main_soon(app: &AppHandle) {
    let gen = MAIN_GEN.fetch_add(1, Ordering::Relaxed) + 1;
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(1000));
        if MAIN_GEN.load(Ordering::Relaxed) == gen { save_main(&app); }
    });
}

/// Puts a window back where it was (and its size, for the resizable ones), fully on a screen.
/// Returns false when it has never been placed (the caller may pick a first spot).
pub fn restore(app: &AppHandle, w: &tauri::WebviewWindow) -> bool {
    let label = w.label().to_string();
    let Some(pl) = with_places(app, |m| m.get(&label).copied()) else { return false };
    let sized = SIZED.contains(&label.as_str());
    let (pw, ph) = if sized { (pl.w, pl.h) } else {
        w.outer_size().map(|s| (s.width, s.height)).unwrap_or((pl.w, pl.h))
    };
    let Some((mx, my, mw, mh)) = monitor_at(w, pl.x as f64 + pw as f64 / 2.0, pl.y as f64 + ph as f64 / 2.0) else { return false };
    let (ww, hh) = (pw.min(mw as u32), ph.min(mh as u32));
    let x = pl.x.clamp(mx, (mx + mw - ww as i32).max(mx));
    let y = pl.y.clamp(my, (my + mh - hh as i32).max(my));
    placing();
    // Move first, then size: his two screens have different scaling (4 Dec 2026), and Windows rescales a window that
    // crosses to the other screen, so sizing before the move left the build window at two thirds of its size.
    let _ = w.set_position(PhysicalPosition::new(x, y));
    if sized {
        let _ = w.set_size(tauri::PhysicalSize::new(ww, hh));
        // The rescale can land a moment later: size it again once it has (still inside placing()'s quiet time).
        let w = w.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(200));
            if w.outer_size().is_ok_and(|s| s.width != ww || s.height != hh) {
                let _ = w.set_position(PhysicalPosition::new(x, y));
                let _ = w.set_size(tauri::PhysicalSize::new(ww, hh));
            }
        });
    }
    true
}

/// We're about to move a window ourselves: don't remember that as his choice.
pub fn placing() {
    PLACING.store(true, Ordering::Relaxed);
    thread::spawn(|| { thread::sleep(Duration::from_millis(400)); PLACING.store(false, Ordering::Relaxed); });
}

/// Shows one of our windows over the game where it was last, leaving the game in front.
pub fn show_over_game(app: &AppHandle, w: &tauri::WebviewWindow) {
    if !w.is_visible().unwrap_or(false) { restore(app, w); }
    let front = game_in_front();
    let _ = w.show();
    if front { focus_game(); }
}

/// The main window when the editor starts. Restarts (a dev rebuild, or "Restart to update") used to pop the
/// editor up in the middle of the screen while he was playing or working on something else. So: started within
/// 30 minutes of the last run (a restart), it comes back the way it was: in front if it was the window he was
/// using, quietly minimised to the taskbar (no focus) if it was open behind other things, still in the tray if
/// he'd closed it. A normal start opens it as usual.
/// A small heartbeat file ("alive.txt": time and front/shown/hidden) is how a restart is told from a start.
pub fn start_main(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    let max = restore_main(app, &w);
    reopen(app);
    let file = alive_path(app);
    let last = std::fs::read_to_string(&file).unwrap_or_default();
    let mut parts = last.split_whitespace();
    let at: u64 = parts.next().and_then(|t| t.parse().ok()).unwrap_or(0);
    let state = parts.next().unwrap_or("shown");
    // A rebuild can take minutes (it ran over 45s on 21 Nov and the editor popped up mid-game): anything within
    // half an hour of the last run counts as a restart. A start after a longer break opens as usual.
    // Maximised before (12 Dec: after a restart behind the game or from the tray it came back at its smaller normal
    // size, so a different size and place): minimised it restores maximised, and from the tray it's maximised the
    // first time it's brought up.
    match (unix_now().saturating_sub(at) < 30 * 60, state) {
        (false, _) | (true, "front") => { let _ = w.show(); if max { let _ = w.maximize(); } let _ = w.set_focus(); }
        (true, "hidden") => MAX_ON_SHOW.store(max, Ordering::Relaxed),
        (true, _) => { MAX_ON_SHOW.store(max, Ordering::Relaxed); show_minimised_quietly(&w, max) }
    }
    let app = app.clone();
    thread::spawn(move || loop {
        beat(&app);
        keep_open(&app);
        play_app::keep_live(&app);
        thread::sleep(Duration::from_secs(5));
    });
}

/// The editor was maximised before a restart that left it in the tray or minimised: maximise it when it's brought up.
static MAX_ON_SHOW: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// The main window has been minimised since it was last up.
static MAIN_WAS_MIN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Brought back from the taskbar after a restart that minimised it: maximised again if it was before. Windows is told
/// that when it's minimised (show_minimised_quietly), but on 19 Dec it came back at its smaller normal size anyway.
/// Only on the way back from minimised, so it never pops up over the game by itself.
fn back_maximised(window: &tauri::Window) {
    if window.is_minimized().unwrap_or(false) { MAIN_WAS_MIN.store(true, Ordering::Relaxed); return; }
    if !window.is_visible().unwrap_or(false) || !MAIN_WAS_MIN.swap(false, Ordering::Relaxed) { return; }
    if MAX_ON_SHOW.swap(false, Ordering::Relaxed) && !window.is_maximized().unwrap_or(false) { let _ = window.maximize(); }
}

/// Brings the editor up (tray "Open", a second start, "Open the editor" from a window over the game), maximised if it
/// was before the restart.
pub fn bring_up(app: &AppHandle) -> Option<tauri::WebviewWindow> {
    let w = app.get_webview_window("main")?;
    let _ = w.unminimize();
    let _ = w.show();
    if MAX_ON_SHOW.swap(false, Ordering::Relaxed) && !w.is_maximized().unwrap_or(false) { let _ = w.maximize(); }
    let _ = w.set_focus();
    Some(w)
}

/// Windows over the game that open again after a relaunch, where they were.
const REOPEN: [&str; 11] = ["tracker", "level", "sheet", "notes", "searches", "splits", "challenges", "next", "build", "atlas", "earnings"];
/// The last run's list has been read: from now on it's kept up to date.
static REOPENED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[derive(Serialize, serde::Deserialize, Default)]
struct Open { at: u64, open: Vec<String> }

fn open_path(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("open.json") }

/// Remembers which windows are open now.
fn keep_open(app: &AppHandle) {
    if !REOPENED.load(Ordering::Relaxed) { return; }
    let open = REOPEN.iter().filter(|l| app.get_webview_window(l).is_some_and(|w| w.is_visible().unwrap_or(false)) || (**l == "tracker" && play_app::under_panel())).map(|l| l.to_string()).collect();
    if let Ok(t) = serde_json::to_string(&Open { at: unix_now(), open }) { let _ = std::fs::write(open_path(app), t); }
}

/// The windows that were open when the editor closed (within 12 hours), shown again without taking the keyboard from
/// whatever is in front.
fn reopen(app: &AppHandle) {
    let o: Open = std::fs::read_to_string(open_path(app)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    if unix_now().saturating_sub(o.at) < 12 * 3600 {
        for label in play_app::reopen_hidden(app) {
            if !o.open.contains(&label) && !play_app::still_hidden(app, &label) { open_quietly(app, &label); }
        }
        for label in &o.open { if REOPEN.contains(&label.as_str()) { open_quietly(app, label); } }
    }
    REOPENED.store(true, Ordering::Relaxed);
}

fn open_quietly(app: &AppHandle, label: &str) {
    let Some(w) = app.get_webview_window(label) else { return };
    restore(app, &w);
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, SetForegroundWindow};
        let front = unsafe { GetForegroundWindow() };
        let _ = w.show();
        unsafe { if !front.is_invalid() && GetForegroundWindow() != front { let _ = SetForegroundWindow(front); } }
    }
    #[cfg(not(windows))]
    { let _ = w.show(); }
}

fn alive_path(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("alive.txt") }
fn unix_now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }

/// Writes the heartbeat now: "front" when the main window is the one he's using, "shown" when it's open behind
/// other windows or minimised, "hidden" when it's in the tray. Also called when the main window gains or loses
/// focus, and just before "Restart to update", so a restart sees how things really were.
pub fn beat(app: &AppHandle) { beat_as(app, None) }

/// A restart he asked for (tray "Restart editor", an update): the editor comes back in front afterwards.
pub fn mark_front(app: &AppHandle) {
    save_main(app);
    let _ = std::fs::write(alive_path(app), format!("{} front", unix_now()));
    keep_open(app);
    play_app::keep_live(app);
}

/// Quitting: what's open now, for the next start.
pub fn on_quit(app: &AppHandle) { save_main(app); keep_open(app); play_app::keep_live(app); }

/// focused: what a focus event just said (asking the window right then can still give the old answer).
fn beat_as(app: &AppHandle, focused: Option<bool>) {
    let Some(w) = app.get_webview_window("main") else { return };
    let state = if !w.is_visible().unwrap_or(false) { "hidden" }
        else if focused.unwrap_or_else(|| w.is_focused().unwrap_or(false)) && !w.is_minimized().unwrap_or(false) { "front" }
        else { "shown" };
    let _ = std::fs::write(alive_path(app), format!("{} {state}", unix_now()));
}

#[cfg(windows)]
fn show_minimised_quietly(w: &tauri::WebviewWindow, max: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowPlacement, SetWindowPlacement, ShowWindow, SW_SHOWMINNOACTIVE, WINDOWPLACEMENT, WPF_RESTORETOMAXIMIZED};
    match w.hwnd() {
        Ok(h) => unsafe {
            let h = HWND(h.0 as _);
            // Minimised, not taking the keyboard; restoring it from the taskbar brings it back maximised if it was.
            let mut wp = WINDOWPLACEMENT { length: std::mem::size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
            if max && GetWindowPlacement(h, &mut wp).is_ok() {
                wp.showCmd = SW_SHOWMINNOACTIVE.0 as u32;
                wp.flags |= WPF_RESTORETOMAXIMIZED;
                let _ = SetWindowPlacement(h, &wp);
            } else { let _ = ShowWindow(h, SW_SHOWMINNOACTIVE); }
        },
        Err(_) => { let _ = w.minimize(); let _ = w.show(); }
    }
}

#[cfg(not(windows))]
fn show_minimised_quietly(w: &tauri::WebviewWindow, _max: bool) { let _ = w.minimize(); let _ = w.show(); }

#[cfg(test)]
mod tests {
    /// 26 Dec 2026: a restart mid-game put eight hidden windows in front of the game, one after another, for five
    /// seconds: the ones without `"focus": false`. Windows hands the keyboard to a window as it's made otherwise.
    #[test]
    fn no_window_takes_the_keyboard_as_it_is_made() {
        let c: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        for w in c["app"]["windows"].as_array().unwrap() { assert_eq!(w["focus"], false, "{}", w["label"]); }
    }
}
