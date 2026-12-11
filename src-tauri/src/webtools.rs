//! Web tools (11 Dec 2026): fan websites he uses next to the game, shown inside Lodestone so he never alt-tabs out.
//! Solved Exile (app.solvedexile.com, a PoE 1 & 2 build planner) first; add more sites to `SITES` (and to
//! `src/webTools.ts`).
//!
//! Why not an <iframe>: Solved Exile refuses to be framed (X-Frame-Options: DENY, CSP frame-ancestors 'none',
//! checked 11 Dec). Why not a second webview inside the main window (Tauri's "unstable" multi-webview): once the main
//! window holds two webviews, Tauri stops treating it as a webview window, so `get_webview_window("main")` (used all
//! over the app) returns None. So each site gets its own borderless window, owned by the main window (always just above
//! it, hidden with it when minimised), that the Web tools page keeps laid exactly over its page area: it looks and
//! moves like part of the page. It uses the editor's own browser storage, so a site's sign-in is kept between restarts
//! (same as the pathofexile.com login window). Pop-ups the site opens (sign-in, payments) open as normal windows.

use super::*;
use std::sync::atomic::AtomicU64;

/// The sites (id, home page). Only these can be opened.
const SITES: &[(&str, &str, &str)] = &[
    ("solvedexile", "https://app.solvedexile.com/", "Solved Exile"),
];

fn site(id: &str) -> Result<&'static (&'static str, &'static str, &'static str), String> {
    SITES.iter().find(|s| s.0 == id).ok_or_else(|| format!("No web tool called {id}"))
}

fn label(id: &str) -> String { format!("webtool-{id}") }

/// Where the page wants the site: logical pixels inside the main window's page.
#[derive(Clone, Copy, PartialEq, serde::Deserialize, Debug)]
pub struct Area { pub x: f64, pub y: f64, pub w: f64, pub h: f64 }

/// The site shown and where, or None when the Web tools page isn't open.
static DOCK: Mutex<Option<(String, Area)>> = Mutex::new(None);
/// The newest call from the page wins (show and hide can arrive out of order).
static SEQ: AtomicU64 = AtomicU64::new(0);
/// The last place we put the window (physical x, y, w, h), so a tick that changes nothing does nothing.
static LAST: Mutex<Option<(i32, i32, u32, u32)>> = Mutex::new(None);
static WATCHING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static POPUPS: AtomicU64 = AtomicU64::new(0);

/// The window for a site laid over its area; every other site's window hidden. Hides it while the main window is
/// hidden (in the tray) or minimised.
pub fn place(app: &AppHandle) {
    let dock = DOCK.lock().unwrap().clone();
    for (id, _, _) in SITES {
        if dock.as_ref().is_some_and(|(d, _)| d == id) { continue; }
        if let Some(w) = app.get_webview_window(&label(id)) { if w.is_visible().unwrap_or(false) { let _ = w.hide(); } }
    }
    let Some((id, a)) = dock else { *LAST.lock().unwrap() = None; return };
    let (Some(main), Some(w)) = (app.get_webview_window("main"), app.get_webview_window(&label(&id))) else { return };
    let up = main.is_visible().unwrap_or(false) && !main.is_minimized().unwrap_or(false);
    if !up || a.w < 20.0 || a.h < 20.0 {
        if w.is_visible().unwrap_or(false) { let _ = w.hide(); }
        *LAST.lock().unwrap() = None;
        return;
    }
    let (Ok(p), Ok(sf)) = (main.inner_position(), main.scale_factor()) else { return };
    let to = (p.x + (a.x * sf).round() as i32, p.y + (a.y * sf).round() as i32, (a.w * sf).round() as u32, (a.h * sf).round() as u32);
    let shown = w.is_visible().unwrap_or(false);
    if shown && *LAST.lock().unwrap() == Some(to) { return; }
    let _ = w.set_position(tauri::PhysicalPosition::new(to.0, to.1));
    let _ = w.set_size(tauri::PhysicalSize::new(to.2, to.3));
    if !shown { let _ = w.show(); }
    *LAST.lock().unwrap() = Some(to);
}

/// The main window moved or changed size: follow it straight away (the watcher catches the rest).
pub fn on_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if window.label() != "main" || DOCK.lock().unwrap().is_none() { return; }
    if matches!(event, tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged { .. }) {
        place(window.app_handle());
    }
}

/// While a site is shown: checks five times a second that it still sits on the page (the main window going to the
/// tray or coming back sends no event).
fn watch(app: &AppHandle) {
    if WATCHING.swap(true, Ordering::Relaxed) { return; }
    let app = app.clone();
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(200));
        if DOCK.lock().unwrap().is_none() { WATCHING.store(false, Ordering::Relaxed); place(&app); return; }
        place(&app);
    });
}

fn window(app: &AppHandle, id: &str) -> Result<tauri::WebviewWindow, String> {
    if let Some(w) = app.get_webview_window(&label(id)) { return Ok(w); }
    let (_, home, name) = site(id)?;
    let main = app.get_webview_window("main").ok_or("The main window isn't open")?;
    let url: tauri::Url = home.parse().map_err(err)?;
    let app2 = app.clone();
    let name = name.to_string();
    let w = tauri::WebviewWindowBuilder::new(app, label(id), tauri::WebviewUrl::External(url))
        .title(format!("{name} · PoE Lodestone"))
        .decorations(false)
        .shadow(false)
        .skip_taskbar(true)
        .resizable(false)
        .visible(false)
        .focused(false)
        .parent(&main).map_err(err)?
        // Sign-in and payment pop-ups: a normal window of the editor's browser, so the site can talk to it.
        .on_new_window(move |url, features| {
            let n = POPUPS.fetch_add(1, Ordering::Relaxed);
            let b = tauri::WebviewWindowBuilder::new(&app2, format!("webtool-pop-{n}"), tauri::WebviewUrl::External("about:blank".parse().unwrap()))
                .title(format!("{} · PoE Lodestone", url.host_str().unwrap_or("Web tool")))
                .inner_size(560.0, 760.0)
                .center()
                .window_features(features)
                .on_document_title_changed(|w, t| { let _ = w.set_title(&format!("{t} · PoE Lodestone")); });
            match b.build() {
                Ok(window) => tauri::webview::NewWindowResponse::Create { window },
                Err(_) => tauri::webview::NewWindowResponse::Allow,
            }
        })
        .build()
        .map_err(err)?;
    Ok(w)
}

/// Shows a site over the page area (also called when the area moves). `seq`: the page's call number, newest wins.
/// Must stay `async`: building a window in a plain command deadlocks on Windows (see `poe_login`).
#[tauri::command]
pub async fn webtool_show(app: AppHandle, id: String, area: Area, seq: u64) -> Result<(), String> {
    if seq < SEQ.load(Ordering::Relaxed) { return Ok(()); }
    SEQ.store(seq, Ordering::Relaxed);
    site(&id)?;
    window(&app, &id)?;
    if seq < SEQ.load(Ordering::Relaxed) { return Ok(()); }
    *DOCK.lock().unwrap() = Some((id, area));
    place(&app);
    watch(&app);
    Ok(())
}

/// Leaving the page (or something covers it, like Search): the site's window hides but keeps its page.
#[tauri::command]
pub async fn webtool_hide(app: AppHandle, seq: u64) -> Result<(), String> {
    if seq < SEQ.load(Ordering::Relaxed) { return Ok(()); }
    SEQ.store(seq, Ordering::Relaxed);
    *DOCK.lock().unwrap() = None;
    place(&app);
    Ok(())
}

/// Back, Forward, Reload or Home in a site.
#[tauri::command]
pub async fn webtool_nav(app: AppHandle, id: String, what: String) -> Result<(), String> {
    let (_, home, _) = site(&id)?;
    let w = app.get_webview_window(&label(&id)).ok_or("Not open yet")?;
    match what.as_str() {
        "back" => w.eval("history.back()").map_err(err),
        "forward" => w.eval("history.forward()").map_err(err),
        "reload" => w.eval("location.reload()").map_err(err),
        "home" => w.navigate(home.parse().map_err(err)?).map_err(err),
        _ => Err("Unknown".into()),
    }
}

/// The page the site is on now (for Open in browser), or its home page before it's opened.
#[tauri::command]
pub fn webtool_url(app: AppHandle, id: String) -> Result<String, String> {
    let (_, home, _) = site(&id)?;
    Ok(app.get_webview_window(&label(&id)).and_then(|w| w.url().ok()).map(|u| u.to_string())
        .filter(|u| u.starts_with("https://")).unwrap_or_else(|| home.to_string()))
}
