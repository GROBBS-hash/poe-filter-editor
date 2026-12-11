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
    ("mobalytics", "https://mobalytics.gg/poe-2/builds", "Mobalytics"),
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

/// Sends a site's window to a page of that site (My build's "Add guide" with a Mobalytics link). Other sites' pages
/// are refused.
#[tauri::command]
pub async fn webtool_go(app: AppHandle, id: String, url: String) -> Result<(), String> {
    let (_, home, name) = site(&id)?;
    let to: tauri::Url = url.trim().parse().map_err(|_| format!("That isn't a link to {name}"))?;
    let host = home.parse::<tauri::Url>().map_err(err)?.host_str().map(String::from);
    if to.scheme() != "https" || to.host_str().map(String::from) != host { return Err(format!("That isn't a link to {name}")); }
    window(&app, &id)?.navigate(to).map_err(err)
}

/// Runs a script in a site's page and gives back what it returns (as JSON).
fn eval_json(w: &tauri::WebviewWindow, js: &str) -> Result<serde_json::Value, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    w.eval_with_callback(js, move |s| { let _ = tx.send(s); }).map_err(err)?;
    let s = rx.recv_timeout(Duration::from_secs(10)).map_err(|_| "The page didn't answer".to_string())?;
    serde_json::from_str(&s).map_err(err)
}

/// Finds the guide in a Mobalytics page: the page keeps it in `window.__PRELOADED_STATE__` (the cached answer for the
/// guide in the address bar; after clicking to another guide inside the site, the cache is the first page's, so it
/// says "stale" and we reload).
const READ_GUIDE: &str = r#"(() => { try {
  const slug = location.pathname.split('/').filter(Boolean).pop() || '';
  const st = window.__PRELOADED_STATE__;
  if (!st || document.readyState !== 'complete') return { wait: true };
  for (const k of ['poe2State', 'poeState']) {
    const qs = st[k] && st[k].apollo && st[k].apollo.graphqlV2 && st[k].apollo.graphqlV2.queries;
    if (!qs) continue;
    for (const q of Object.values(qs)) {
      if (String(q.queryHash || '').includes('"' + slug + '"') && q.state && q.state.data)
        return { url: location.origin + location.pathname, state: { [k]: { apollo: { graphqlV2: { queries: { 0: q } } } } } };
    }
  }
  return { stale: true };
} catch (e) { return { error: String(e) }; } })()"#;

/// My build's "Add guide": reads the build guide open in the Mobalytics web tool. Waits for the page to finish
/// loading (up to 20 seconds); if it shows Mobalytics' "checking you're human" page, that never loads a guide, so
/// it says to open the Mobalytics page and tick the box.
#[tauri::command]
pub async fn webtool_read_guide(app: AppHandle) -> Result<serde_json::Value, String> {
    let w = app.get_webview_window(&label("mobalytics")).ok_or("Open Web tools > Mobalytics first, then open a build guide there")?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut reloaded = false;
        let mut last = serde_json::Value::Null;
        for _ in 0..40 {
            let v = eval_json(&w, READ_GUIDE)?;
            if v.get("state").is_some() { return Ok(v); }
            if let Some(e) = v.get("error").and_then(|e| e.as_str()) { return Err(format!("Couldn't read the page: {e}")); }
            if v.get("stale").is_some() {
                // Not a guide page (or the cache is another page's): reload once, then give up.
                if reloaded { break; }
                let _ = w.eval("location.reload()");
                reloaded = true;
            }
            last = v;
            thread::sleep(Duration::from_millis(500));
        }
        Err(if last.get("wait").is_some() || last.is_null() {
            "The guide page didn't finish loading. Open Web tools > Mobalytics: if it asks you to confirm you're human, tick the box, then press \"Add this guide\" there.".to_string()
        } else {
            "That page isn't a build guide. In Web tools > Mobalytics, open a build guide (its address has /builds/ in it) and press \"Add this guide\".".to_string()
        })
    }).await.map_err(err)?
}
