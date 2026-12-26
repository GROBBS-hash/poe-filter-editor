//! Web tools (11 Dec 2026): websites he uses next to the game, shown inside Lodestone so he never alt-tabs out.
//! Solved Exile (a PoE 1 & 2 build planner) and the official trade site; add more sites to `SITES` (and to
//! `src/webTools.ts`). Docked sites must look exactly like the real website (his rule): the real page, full size.
//!
//! Why not an <iframe>: Solved Exile and pathofexile.com refuse to be framed (Solved Exile: X-Frame-Options DENY, CSP
//! frame-ancestors 'none', checked 11 Dec). Why not a second webview inside the main window (Tauri's "unstable"
//! multi-webview): once the main window holds two webviews, Tauri stops treating it as a webview window, so
//! `get_webview_window("main")` (used all over the app) returns None. So each site gets its own borderless window,
//! owned by the main window (always just above it, hidden with it when minimised), that the Web tools page keeps laid
//! exactly over its page area: it looks and moves like part of the page. Pop-ups the site opens (sign-in, payments)
//! open as normal windows.
//!
//! Storage: Solved Exile uses the editor's own browser storage (its sign-in kept between restarts, like the
//! pathofexile.com login window). The trade site uses a browser storage of its own (`WebTools` in the local app data
//! folder) with browser extensions switched on: WebView2 only allows that per storage folder, and every window sharing
//! a folder must agree, so turning extensions on for the editor's own folder would mean every window of the app.
//! Your website login (POESESSID, from "Log in with pathofexile.com") is copied into it each time it opens.
//!
//! Extensions (trade site only): unpacked Chrome extensions kept in `extensions/` in the data folder, listed in
//! `extensions.json`. Added from a folder, a .zip/.crx file, or a Chrome Web Store link (the .crx is fetched from
//! Google's public update address, the one Chrome itself uses). WebView2 has no toolbar, so an extension's own pop-up
//! and options pages can't be opened; extensions that change the page work.

use super::*;
use std::sync::atomic::AtomicU64;
use std::collections::HashMap;

struct Site {
    id: &'static str,
    name: &'static str,
    /// Home page in PoE 1 and in PoE 2 (the same for a site covering both).
    poe1: &'static str,
    poe2: &'static str,
    /// Its own browser storage, with extensions (see the top of this file).
    own_browser: bool,
}

const SITES: &[Site] = &[
    Site { id: "solvedexile", name: "Solved Exile", poe1: "https://app.solvedexile.com/", poe2: "https://app.solvedexile.com/", own_browser: false },
    Site { id: "mobalytics", name: "Mobalytics", poe1: "https://mobalytics.gg/poe/builds", poe2: "https://mobalytics.gg/poe-2/builds", own_browser: false },
    Site { id: "trade", name: "Trade site", poe1: "https://www.pathofexile.com/trade", poe2: "https://pathofexile2.com/trade", own_browser: true },
];

fn site(id: &str) -> Result<&'static Site, String> {
    SITES.iter().find(|s| s.id == id).ok_or_else(|| format!("No web tool called {id}"))
}

fn home(s: &Site, game: Game) -> &'static str { if game == Game::Poe2 { s.poe2 } else { s.poe1 } }

fn label(id: &str) -> String { format!("webtool-{id}") }

// ---------- trade site tabs (19 Dec 2026) ----------
// He asked for buy links to open in Lodestone instead of Chrome, as tabs like a browser ("then we can open and close
// as many as we like"; design A of mockups/buy-tabs.html). Each tab is its own window of the trade site's browser
// storage (same login, same extensions), laid over the page like the single window was; only the chosen one shows.

#[derive(Serialize, Clone)]
pub struct TradeTab {
    pub key: u32,
    pub title: String,
    /// A picture for the tab (the item's art), when the caller has one; the page looks one up by title otherwise.
    pub icon: Option<String>,
}

#[derive(Serialize, Clone)]
pub struct TradeTabs { pub tabs: Vec<TradeTab>, pub active: u32 }

static TABS: Mutex<Option<TradeTabs>> = Mutex::new(None);
static NEXT_TAB: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(1);

fn home_tab(key: u32) -> TradeTab { TradeTab { key, title: "Trade site".into(), icon: None } }

fn edit_tabs<T>(f: impl FnOnce(&mut TradeTabs) -> T) -> T {
    let mut g = TABS.lock().unwrap();
    f(g.get_or_insert_with(|| TradeTabs { tabs: vec![home_tab(0)], active: 0 }))
}

pub(crate) fn tab_label(key: u32) -> String { if key == 0 { label("trade") } else { format!("webtool-trade-t{key}") } }
/// Is this trade tab still open? (A live hit's tab may have been closed since.)
pub(crate) fn has_tab(key: u32) -> bool { edit_tabs(|t| t.tabs.iter().any(|x| x.key == key)) }

/// A trade tab's name: a Buy button's tab is called after its wishlist row.
pub(crate) fn tab_title(key: u32) -> Option<String> { edit_tabs(|t| t.tabs.iter().find(|x| x.key == key).map(|x| x.title.clone())) }

/// The window a site shows in: the trade site's chosen tab, or the site's only window.
fn win_label(id: &str) -> String { if id == "trade" { tab_label(edit_tabs(|t| t.active)) } else { label(id) } }

fn tabs_changed(app: &AppHandle) { let _ = app.emit("webtool-tabs", edit_tabs(|t| t.clone())); }

#[tauri::command(async)]
pub fn webtool_tabs() -> TradeTabs { edit_tabs(|t| t.clone()) }

/// Shows a tab (its window is made if it isn't yet, on the trade site's start page).
#[tauri::command]
pub async fn webtool_tab_select(app: AppHandle, key: u32) -> Result<(), String> {
    if !edit_tabs(|t| t.tabs.iter().any(|x| x.key == key)) { return Ok(()); }
    edit_tabs(|t| t.active = key);
    tabs_changed(&app);
    window_at(&app, "trade", active_game(&app.state::<AppState>()), tab_label(key), None)?;
    place(&app);
    Ok(())
}

/// A new tab on the trade site's start page.
#[tauri::command]
pub async fn webtool_tab_new(app: AppHandle) -> Result<(), String> {
    let key = NEXT_TAB.fetch_add(1, Ordering::Relaxed);
    edit_tabs(|t| { t.tabs.push(home_tab(key)); t.active = key; });
    tabs_changed(&app);
    window_at(&app, "trade", active_game(&app.state::<AppState>()), tab_label(key), None)?;
    place(&app);
    Ok(())
}

/// Closes a tab (its window goes). The last one closing leaves a fresh start-page tab.
#[tauri::command]
pub async fn webtool_tab_close(app: AppHandle, key: u32) -> Result<(), String> {
    let next = edit_tabs(|t| {
        let Some(i) = t.tabs.iter().position(|x| x.key == key) else { return None };
        t.tabs.remove(i);
        if t.tabs.is_empty() { t.tabs.push(home_tab(NEXT_TAB.fetch_add(1, Ordering::Relaxed))); }
        if t.active == key { t.active = t.tabs[i.min(t.tabs.len() - 1)].key; }
        Some(t.active)
    });
    let Some(active) = next else { return Ok(()) };
    if let Some(w) = app.get_webview_window(&tab_label(key)) { let _ = w.destroy(); }
    tabs_changed(&app);
    if DOCK.lock().unwrap().as_ref().is_some_and(|(d, _)| d == "trade") {
        window_at(&app, "trade", active_game(&app.state::<AppState>()), tab_label(active), None)?;
    }
    place(&app);
    Ok(())
}

/// A trade site link: PoE 2's pathofexile2.com/trade or PoE 1's pathofexile.com/trade.
pub fn is_trade_link(url: &str) -> bool {
    let Ok(u) = url.parse::<tauri::Url>() else { return false };
    let path = u.path();
    match u.host_str() {
        Some("pathofexile2.com" | "www.pathofexile2.com") => path == "/trade" || path.starts_with("/trade/"),
        Some("www.pathofexile.com" | "pathofexile.com") => path == "/trade" || path.starts_with("/trade/") || path.starts_with("/trade2"),
        _ => false,
    }
}

/// A short name for a trade link's tab: the item's name or base from the search in it, else what kind of item.
pub fn trade_title(url: &str) -> String {
    let Ok(u) = url.parse::<tauri::Url>() else { return "Trade search".into() };
    let parts: Vec<&str> = u.path_segments().map(|s| s.collect()).unwrap_or_default();
    let exchange = parts.contains(&"exchange");
    let q = u.query_pairs().find(|(k, _)| k == "q").and_then(|(_, v)| serde_json::from_str::<serde_json::Value>(&v).ok())
        .or_else(|| parts.last().filter(|p| p.starts_with("H4sI")).and_then(|p| filter_core::trade_link::unpack(p)));
    let Some(q) = q else { return if exchange { "Bulk exchange".into() } else { "Trade search".into() } };
    let q = if q["query"].is_object() { &q["query"] } else if q["exchange"].is_object() { &q["exchange"] } else { &q };
    let text = |v: &serde_json::Value| v.as_str().map(String::from).or_else(|| v["option"].as_str().map(String::from));
    if exchange {
        let want = q["want"].as_array().and_then(|w| w.first()).and_then(|w| w.as_str()).unwrap_or("");
        let nice: String = want.split('-').map(|w| { let mut c = w.chars(); c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default() }).collect::<Vec<_>>().join(" ");
        return if nice.is_empty() { "Bulk exchange".into() } else { format!("{nice} (bulk)") };
    }
    if let Some(n) = text(&q["name"]).filter(|n| !n.is_empty()) { return n; }
    if let Some(t) = text(&q["type"]).filter(|t| !t.is_empty()) { return t; }
    if let Some(c) = q["filters"]["type_filters"]["filters"]["category"]["option"].as_str() {
        let kind = c.rsplit('.').next().unwrap_or(c);
        let mut ch = kind.chars();
        if let Some(f) = ch.next() { return f.to_uppercase().collect::<String>() + ch.as_str(); }
    }
    "Trade search".into()
}

/// A buy link opened in a new tab of the trade page, and Lodestone brought up on it.
pub fn open_trade_tab(app: &AppHandle, url: String, title: Option<String>, icon: Option<String>) -> Result<(), String> {
    let key = add_trade_tab(app, url, title, icon)?;
    open_editor(app.clone(), Some("trade".into()));
    crate::freeze_watch::note(format!("open_trade_tab t{key}: editor up"));
    Ok(())
}

/// The new tab only: Lodestone stays where it is, also behind the game (ask_app.rs needs that).
pub fn add_trade_tab(app: &AppHandle, url: String, title: Option<String>, icon: Option<String>) -> Result<u32, String> {
    let to: tauri::Url = url.parse().map_err(err)?;
    let title = title.map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).unwrap_or_else(|| trade_title(&url));
    let key = NEXT_TAB.fetch_add(1, Ordering::Relaxed);
    crate::freeze_watch::note(format!("open_trade_tab t{key}"));
    edit_tabs(|t| { t.tabs.push(TradeTab { key, title, icon }); t.active = key; });
    tabs_changed(app);
    let app2 = app.clone();
    // Windows are made on the async runtime (building one in a plain command deadlocks on Windows; see `poe_login`).
    tauri::async_runtime::spawn(async move {
        let _ = window_at(&app2, "trade", active_game(&app2.state::<AppState>()), tab_label(key), Some(to));
        place(&app2);
        crate::freeze_watch::note(format!("open_trade_tab t{key}: placed"));
    });
    Ok(key)
}

/// The trade page's side wishlist (19 Dec 2026): its item in a new tab, whatever "Buy links open" says (you're on the
/// trade page already). Off the main thread (`async`): a plain command runs inside the page's request on the main
/// thread, and the editor froze there on Buy (19 Dec, 5:10 pm, "Not Responding" for good).
#[tauri::command(async)]
pub fn webtool_tab_open(app: AppHandle, url: String, title: Option<String>, icon: Option<String>) -> Result<(), String> {
    if !is_trade_link(&url) { return Err("Not a trade site link".into()); }
    open_trade_tab(&app, url, title, icon)
}

/// Where the page wants the site: logical pixels inside the main window's page.
#[derive(Clone, Copy, PartialEq, serde::Deserialize, Debug)]
pub struct Area { pub x: f64, pub y: f64, pub w: f64, pub h: f64 }

/// The site shown and where, or None when no Web tools page is open.
static DOCK: Mutex<Option<(String, Area)>> = Mutex::new(None);
/// The newest call from the page wins (show and hide can arrive out of order).
static SEQ: AtomicU64 = AtomicU64::new(0);
/// The last place we put the window (physical x, y, w, h), so a tick that changes nothing does nothing.
static LAST: Mutex<Option<(i32, i32, u32, u32)>> = Mutex::new(None);
static WATCHING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static POPUPS: AtomicU64 = AtomicU64::new(0);
/// The game each open site's window was last pointed at (the trade site has a page per game).
static GAME_OF: Mutex<Option<HashMap<String, Game>>> = Mutex::new(None);

/// The window for a site laid over its area; every other site's window hidden. Hides it while the main window is
/// hidden (in the tray) or minimised.
pub fn place(app: &AppHandle) {
    let dock = DOCK.lock().unwrap().clone();
    let docked = dock.as_ref().map(|(d, _)| win_label(d));
    for (l, w) in app.webview_windows() {
        if !l.starts_with("webtool-") || l.starts_with("webtool-pop-") || docked.as_deref() == Some(l.as_str()) { continue; }
        if w.is_visible().unwrap_or(false) { let _ = w.hide(); }
    }
    let Some((id, a)) = dock else { *LAST.lock().unwrap() = None; return };
    let (Some(main), Some(w)) = (app.get_webview_window("main"), app.get_webview_window(&win_label(&id))) else { return };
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
    if window.label() != "main" { return; }
    if matches!(event, tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged { .. }) {
        place(window.app_handle());
    }
}

/// Checks five times a second that the site shown still sits on the page (the main window going to the tray or coming back
/// sends no event). With none shown it goes on, once a second: Windows brings a site's window back by itself when Lodestone
/// is restored, and a late show can cross with a hide; either left the trade page over Home for good (26 Dec 2026).
fn watch(app: &AppHandle) {
    if WATCHING.swap(true, Ordering::Relaxed) { return; }
    let app = app.clone();
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(if DOCK.lock().unwrap().is_some() { 200 } else { 1000 }));
        place(&app);
    });
}

fn own_browser_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(err)?.join("WebTools"))
}

/// Only one call builds a site's window (the page's first calls come together; two builds at once froze the app).
static BUILDING: Mutex<()> = Mutex::new(());

fn window(app: &AppHandle, id: &str, game: Game) -> Result<tauri::WebviewWindow, String> {
    window_at(app, id, game, win_label(id), None)
}

/// A site's window by its label (a trade tab has its own), made if needed; a new one opens on `start`, else the
/// site's start page.
fn window_at(app: &AppHandle, id: &str, game: Game, lbl: String, start: Option<tauri::Url>) -> Result<tauri::WebviewWindow, String> {
    if let Some(w) = app.get_webview_window(&lbl) { return Ok(w); }
    let _one = BUILDING.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(w) = app.get_webview_window(&lbl) { return Ok(w); }
    let s = site(id)?;
    let main = app.get_webview_window("main").ok_or("The main window isn't open")?;
    let first: tauri::Url = match (&start, s.own_browser) {
        (_, true) => "about:blank".parse().map_err(err)?,
        (Some(u), false) => u.clone(),
        (None, false) => home(s, game).parse().map_err(err)?,
    };
    let app2 = app.clone();
    let app3 = app.clone();
    let id3 = id.to_string();
    let mut b = tauri::WebviewWindowBuilder::new(app, lbl.clone(), tauri::WebviewUrl::External(first))
        .title(format!("{} · PoE Lodestone", s.name))
        .decorations(false)
        .shadow(false)
        .skip_taskbar(true)
        .resizable(false)
        .visible(false)
        .focused(false)
        .parent(&main).map_err(err)?
        .on_page_load(move |w, p| if p.event() == tauri::webview::PageLoadEvent::Finished { after_load(&app3, &id3, &w, p.url()); })
        // Sign-in and payment pop-ups: a normal window of the same browser storage, so the site can talk to it.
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
        });
    if s.own_browser {
        b = b.data_directory(own_browser_dir(app)?).browser_extensions_enabled(true);
    }
    // Lodestone's own trade helper (prices in exalted, tiers, searched mods): before the site's own script.
    if s.id == "trade" { b = b.initialization_script(crate::trade_helper::SCRIPT); }
    crate::freeze_watch::note(format!("window_at {lbl}: building"));
    let w = b.build().map_err(err)?;
    crate::freeze_watch::note(format!("window_at {lbl}: built"));
    remember_passwords(&w);
    if s.own_browser {
        clear_copied_poe2(app, &w);
        copy_login(app, &w, false);
        crate::freeze_watch::note(format!("window_at {lbl}: logins copied"));
        sync_extensions(app, &w, false);
        let _ = w.navigate(match start { Some(u) => u, None => home(s, game).parse().map_err(err)? });
    }
    GAME_OF.lock().unwrap().get_or_insert_with(HashMap::new).insert(lbl, game);
    Ok(w)
}

/// Your pathofexile.com login copied into the trade site's own browser, before its first page loads. Taken from the
/// editor's own browser (where "Log in with pathofexile.com" signed you in; the saved POESESSID can be older, it was
/// refused on 11 Dec), else the saved one. Only when it changed since the last copy, so signing in on the trade page
/// itself isn't undone at the next start.
/// Lodestone's pathofexile.com logins: the editor's own browser's, then the saved one (either may be missing).
fn our_logins(app: &AppHandle) -> (Option<String>, Option<String>) {
    let site: tauri::Url = "https://www.pathofexile.com/".parse().unwrap();
    let live = app.get_webview_window("main").and_then(|m| m.cookies_for_url(site).ok())
        .and_then(|c| c.into_iter().find(|c| c.name() == "POESESSID").map(|c| c.value().to_string()));
    let saved = app.state::<AppState>().store.lock().unwrap().settings.poesessid.trim().to_string();
    (live.filter(|s| !s.is_empty()), Some(saved).filter(|s| !s.is_empty()))
}

/// Takes away a pathofexile.com login copied onto pathofexile2.com before 19 Dec (see copy_login): that site gives
/// out its own, and ours in its place kept its sign-in from sticking.
fn clear_copied_poe2(app: &AppHandle, w: &tauri::WebviewWindow) {
    let (live, saved) = our_logins(app);
    let Ok(site) = "https://pathofexile2.com/".parse::<tauri::Url>() else { return };
    let Ok(cookies) = w.cookies_for_url(site) else { return };
    for c in cookies {
        if c.name() == "POESESSID" && (live.as_deref() == Some(c.value()) || saved.as_deref() == Some(c.value())) {
            let _ = w.delete_cookie(c);
        }
    }
}

/// The trade browser's own pathofexile.com logins (the site gives every visitor one, signed in or not).
fn trade_logins(w: &tauri::WebviewWindow) -> Vec<tauri::webview::Cookie<'static>> {
    let site: tauri::Url = "https://www.pathofexile.com/".parse().unwrap();
    w.cookies_for_url(site).unwrap_or_default().into_iter().filter(|c| c.name() == "POESESSID").collect()
}

/// Copy Lodestone's login in when it's a new one, or when the trade browser has none at all: the copy only lives until
/// Lodestone closes, so going by "already copied once" left him signed out after every restart (26 Dec 2026).
fn copy_needed(copied_before: Option<&str>, print: &str, has_one: bool) -> bool { !has_one || copied_before != Some(print) }

fn copy_login(app: &AppHandle, w: &tauri::WebviewWindow, force: bool) -> bool {
    let (live, saved) = our_logins(app);
    // Straight after the login window the saved one is the one just checked with the site.
    let Some(sess) = (if force { saved.or(live) } else { live.or(saved) }) else { return false };
    // A fingerprint of the last one copied (not the login itself).
    let mark = own_browser_dir(app).map(|d| d.join("login-copied.txt"));
    let print = { use std::hash::{Hash, Hasher}; let mut h = std::collections::hash_map::DefaultHasher::new(); sess.hash(&mut h); h.finish().to_string() };
    let old = trade_logins(w);
    let before = mark.as_ref().ok().and_then(|m| std::fs::read_to_string(m).ok());
    if !force && !copy_needed(before.as_deref(), &print, !old.is_empty()) { return false; }
    // Any there go first: given two, the site reads only the first, and a signed-out one there means signed out
    // (checked with my-account, 26 Dec 2026).
    let had = old.len();
    // Only pathofexile.com. PoE 2's trade site moved to pathofexile2.com (19 Dec 2026), which has a sign-in of its own
    // (a code hand-off that ends in the page's own storage) and a POESESSID of its own: copying ours there overwrote
    // the one its sign-in had just made, and he was sent back to "Sign in" every time.
    #[cfg(windows)]
    {
        let sess = sess.clone();
        let put = w.with_webview(move |wv| {
            let done = unsafe { wv.controller().CoreWebView2().and_then(|c| put_login(&c, &sess)) };
            if let Err(e) = done { eprintln!("[trade-login] {e}"); }
        });
        if put.is_err() { return false; }
    }
    // Setting one isn't answered: read it back, so a page isn't opened before it's in.
    let mut now = 0;
    let mut ours = false;
    for _ in 0..10 {
        let got = trade_logins(w);
        now = got.len();
        ours = now == 1 && got[0].value() == sess;
        if ours { break; }
        thread::sleep(Duration::from_millis(100));
    }
    login_note(app, &format!("copied: had {had}, now {now}, ours in: {ours}"));
    if ours { if let Ok(m) = mark { let _ = std::fs::write(m, print); } }
    ours
}

/// The login into a browser's storage, the way the site itself sets it: for pathofexile.com and everything under it.
/// Straight to WebView2, because the window's own `set_cookie` drops the dot before the name (`Cookie::domain` strips
/// it) and WebView2 then keeps the login for the bare pathofexile.com only: www.pathofexile.com never got it, which is
/// why "Sign in with your saved login" had never worked (found 26 Dec 2026 from `trade_login.log`). `delete_cookie` has
/// the same fault.
#[cfg(windows)]
unsafe fn put_login(core: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2, sess: &str) -> windows_core::Result<()> {
    use webview2_com::{GetCookiesCompletedHandler, Microsoft::Web::WebView2::Win32::{ICoreWebView2_2, COREWEBVIEW2_COOKIE_SAME_SITE_KIND_LAX}};
    use windows_core::{Interface, HSTRING};
    let all = core.cast::<ICoreWebView2_2>()?.CookieManager()?;
    let ours = all.CreateCookie(&HSTRING::from("POESESSID"), &HSTRING::from(sess), &HSTRING::from(".pathofexile.com"), &HSTRING::from("/"))?;
    ours.SetIsSecure(true)?;
    ours.SetIsHttpOnly(true)?;
    ours.SetSameSite(COREWEBVIEW2_COOKIE_SAME_SITE_KIND_LAX)?;
    let all2 = all.clone();
    // The ones there are taken out as the browser hands them over: asked for by name, one can be missed.
    all.GetCookies(&HSTRING::from("https://www.pathofexile.com/"), &GetCookiesCompletedHandler::create(Box::new(move |_, list| {
        if let Some(list) = list {
            let mut n = 0;
            list.Count(&mut n)?;
            for i in 0..n {
                let c = list.GetValueAtIndex(i)?;
                let mut name = windows_core::PWSTR::null();
                c.Name(&mut name)?;
                if webview2_com::take_pwstr(name) != "POESESSID" { continue; }
                all2.DeleteCookie(&c)?;
                // DeleteCookie leaves one kept for www.pathofexile.com alone; running it out takes that too.
                c.SetExpires(1.0)?;
                all2.AddOrUpdateCookie(&c)?;
            }
        }
        all2.AddOrUpdateCookie(&ours)
    })))
}

/// `trade_login.log` in the data folder: what happened at each sign-in, never the login itself.
fn login_note(app: &AppHandle, what: &str) {
    use std::io::Write;
    let file = app.state::<AppState>().data_dir.join("trade_login.log");
    if std::fs::metadata(&file).is_ok_and(|m| m.len() > 100_000) { let _ = std::fs::remove_file(&file); }
    let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(file) { let _ = writeln!(f, "{at} {what}"); }
}

/// Where a trade tab goes once the login is copied in. The sign-in page knows the search it came from (`redir`), so it
/// is opened again and passes straight on to it; other pages stay; None = nothing to do.
fn after_sign_in(url: &tauri::Url) -> Option<tauri::Url> {
    if url.host_str() != Some("www.pathofexile.com") || !url.path().starts_with("/login") { return None; }
    url.query_pairs().any(|(k, v)| k == "redir" && v.starts_with('/')).then(|| url.clone())
}

/// When the login was last copied in by the button: a sign-in page again within seconds means the site refused it.
static RELOGIN_AT: Mutex<Option<std::time::Instant>> = Mutex::new(None);

/// The trade page's "Sign in with your saved login" (11 Dec: its own sign-in box didn't fill in his password, so he
/// couldn't sign in): after Lodestone's own login window (`poe_login`, which has his saved password) signs in, its
/// login is copied into the trade page and every tab waiting at the sign-in page goes on to its own search.
#[tauri::command]
pub async fn webtool_relogin(app: AppHandle) -> Result<(), String> {
    let s = site("trade")?;
    let shown = win_label("trade");
    let w = app.get_webview_window(&shown).ok_or("Open Web tools > Trade site first")?;
    let (live, saved) = our_logins(&app);
    if live.is_none() && saved.is_none() { return Err("Lodestone has no pathofexile.com login yet: sign in in its login window first".into()); }
    if !copy_login(&app, &w, true) { return Err("Your login couldn't be put into the trade page. Sign in on the page itself this once".into()); }
    *RELOGIN_AT.lock().unwrap() = Some(std::time::Instant::now());
    for (l, t) in app.webview_windows() {
        if l != label("trade") && !l.starts_with("webtool-trade-t") { continue; }
        let on = t.url().ok().and_then(|u| after_sign_in(&u));
        if let Some(to) = on { let _ = t.navigate(to); }
        else if l == shown { let _ = t.navigate(home(s, active_game(&app.state::<AppState>())).parse().map_err(err)?); }
    }
    Ok(())
}

/// The last page each site's window loaded.
static LAST_PATH: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);

/// After signing in, pathofexile.com sends you to its own front page or account page, not back to the trade site
/// (11 Dec: "it doesn't go to trade2 for PoE 2"): straight back to the game's trade page. PoE 2's is on
/// pathofexile2.com since 19 Dec, with its own sign-in pages.
fn after_load(app: &AppHandle, id: &str, w: &tauri::WebviewWindow, url: &tauri::Url) {
    let Ok(s) = site(id) else { return };
    let path = url.path().to_string();
    let prev = LAST_PATH.lock().unwrap().get_or_insert_with(HashMap::new).insert(w.label().to_string(), path.clone());
    if s.id != "trade" || url.host_str().is_none_or(|h| !h.ends_with("pathofexile.com") && !h.ends_with("pathofexile2.com")) { return; }
    crate::trade_helper::push(app, w, url);
    // On a sign-in page the bar explains it: on pathofexile.com it offers his saved login (see webtool_relogin); the new
    // pathofexile2.com signs in by itself only, so there the bar just says how.
    let poe2 = url.host_str().is_some_and(|h| h.ends_with("pathofexile2.com"));
    let signing = path.starts_with("/login") || (poe2 && path.starts_with("/oauth"));
    // Back at the sign-in page seconds after the button: the site didn't take the login, so the bar says what to do.
    let again = RELOGIN_AT.lock().unwrap().is_some_and(|t| t.elapsed() < Duration::from_secs(25));
    if again || signing {
        login_note(app, &format!("{} at {}{path}{}", w.label(), url.host_str().unwrap_or(""), if again { ", just after signing in" } else { "" }));
    }
    { use tauri::Emitter; let _ = app.emit("webtool-trade-login", signing.then_some(if poe2 { "poe2" } else if again { "refused" } else { "poe1" })); }
    // pathofexile2.com goes back to the search itself after signing in, and its way back carries a one-time code in
    // the address: sending it to the trade page threw the code away (19 Dec), so only pathofexile.com is sent back.
    if poe2 || url.query_pairs().any(|(k, _)| k == "code") { return; }
    let from_login = prev.is_some_and(|p| p.starts_with("/login") || p.starts_with("/oauth"));
    if from_login && !path.starts_with("/login") && !path.starts_with("/oauth") && !path.starts_with("/trade") {
        if let Ok(to) = home(s, active_game(&app.state::<AppState>())).parse() { let _ = w.navigate(to); }
    }
}

/// Lets a site's sign-in box save and fill in your password like a browser (off by default in Edge's WebView2), as
/// the pathofexile.com login window does. The trade site keeps its own storage, so its password is saved there: type
/// it once on the trade page (11 Dec: he asked why it didn't fill in).
fn remember_passwords(w: &tauri::WebviewWindow) {
    #[cfg(windows)]
    let _ = w.with_webview(|wv| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings4;
        use windows_core::Interface;
        if let Ok(s) = wv.controller().CoreWebView2().and_then(|c| c.Settings()) {
            if let Ok(s4) = s.cast::<ICoreWebView2Settings4>() {
                let _ = s4.SetIsPasswordAutosaveEnabled(true);
                let _ = s4.SetIsGeneralAutofillEnabled(true);
            }
        }
    });
    #[cfg(not(windows))]
    let _ = w;
}

/// Shows a site over the page area (also called when the area moves, or the game was switched). `seq`: the page's
/// call number, newest wins. Must stay `async`: building a window in a plain command deadlocks on Windows (see
/// `poe_login`).
#[tauri::command]
pub async fn webtool_show(app: AppHandle, id: String, area: Area, seq: u64, start: Option<String>) -> Result<(), String> {
    if seq < SEQ.load(Ordering::Relaxed) { return Ok(()); }
    SEQ.store(seq, Ordering::Relaxed);
    let s = site(&id)?;
    let game = active_game(&app.state::<AppState>());
    let fresh = app.get_webview_window(&win_label(&id)).is_none();
    let w = window(&app, &id, game)?;
    // `start`: where to open instead of the start page (Mobalytics: the guide of the build he follows), if it's this site.
    let start = start.and_then(|u| u.parse::<tauri::Url>().ok()).filter(|u| same_site(s, u));
    // Switched game at the top: the site goes to the other game's page (trade, or Mobalytics' PoE 1/PoE 2 builds).
    let was = GAME_OF.lock().unwrap().get_or_insert_with(HashMap::new).insert(win_label(&id), game);
    if was.is_some_and(|g| g != game) && s.poe1 != s.poe2 {
        let to = match start { Some(u) => u, None => home(s, game).parse().map_err(err)? };
        let _ = w.navigate(to);
    } else if fresh { if let Some(u) = start { let _ = w.navigate(u); } }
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
    let s = site(&id)?;
    let w = app.get_webview_window(&win_label(&id)).ok_or("Not open yet")?;
    match what.as_str() {
        "back" => w.eval("history.back()").map_err(err),
        "forward" => w.eval("history.forward()").map_err(err),
        "reload" => w.eval("location.reload()").map_err(err),
        "home" => w.navigate(home(s, active_game(&app.state::<AppState>())).parse().map_err(err)?).map_err(err),
        _ => Err("Unknown".into()),
    }
}

/// The page the site is on now (for Open in browser), or its home page before it's opened.
#[tauri::command(async)]
pub fn webtool_url(app: AppHandle, id: String) -> Result<String, String> {
    let s = site(&id)?;
    let game = active_game(&app.state::<AppState>());
    Ok(app.get_webview_window(&win_label(&id)).and_then(|w| w.url().ok()).map(|u| u.to_string())
        .filter(|u| u.starts_with("https://")).unwrap_or_else(|| home(s, game).to_string()))
}

/// Sends a site's window to a page of that site (My build's "Add guide" with a Mobalytics link). Other sites' pages
/// are refused.
#[tauri::command]
pub async fn webtool_go(app: AppHandle, id: String, url: String) -> Result<(), String> {
    let s = site(&id)?;
    let name = s.name;
    let to: tauri::Url = url.trim().parse().map_err(|_| format!("That isn't a link to {name}"))?;
    if !same_site(s, &to) { return Err(format!("That isn't a link to {name}")); }
    window(&app, &id, active_game(&app.state::<AppState>()))?.navigate(to).map_err(err)
}

/// A https link on the site's own host.
fn same_site(s: &Site, to: &tauri::Url) -> bool {
    let host = |home: &str| home.parse::<tauri::Url>().ok().and_then(|u| u.host_str().map(String::from));
    to.scheme() == "https" && [host(s.poe1), host(s.poe2)].into_iter().flatten().any(|h| to.host_str() == Some(h.as_str()))
}

/// Runs a script in a site's page and gives back what it returns (as JSON).
pub(crate) fn eval_json(w: &tauri::WebviewWindow, js: &str) -> Result<serde_json::Value, String> {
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

/// Re-reads a saved guide without touching the page he may be looking at (12 Dec 2026, he watches the writer update it
/// live on stream): the Mobalytics window fetches the guide's page in the background (same storage, so Mobalytics'
/// human check passes) and the guide is cut out of its `__PRELOADED_STATE__`, like READ_GUIDE does. The window is made
/// (hidden, on Mobalytics' start page) when it isn't open yet.
#[tauri::command]
pub async fn webtool_fetch_guide(app: AppHandle, url: String) -> Result<serde_json::Value, String> {
    let s = site("mobalytics")?;
    let to: tauri::Url = url.trim().parse().map_err(|_| "That isn't a link to Mobalytics".to_string())?;
    if !same_site(s, &to) { return Err("That isn't a link to Mobalytics".into()); }
    let w = window(&app, "mobalytics", active_game(&app.state::<AppState>()))?;
    let link = serde_json::to_string(to.as_str()).map_err(err)?;
    tauri::async_runtime::spawn_blocking(move || {
        // Wait for the window to be on Mobalytics (a new one is still loading its start page).
        let mut started = false;
        for _ in 0..60 {
            if !started {
                let v = eval_json(&w, "(() => ({ ok: location.origin === 'https://mobalytics.gg' && document.readyState === 'complete' }))()")?;
                if v.get("ok").and_then(|x| x.as_bool()) != Some(true) { thread::sleep(Duration::from_millis(500)); continue; }
                let js = format!(r#"(() => {{ window.__lsFetch = {{ busy: true }};
  const link = {link}; const slug = new URL(link).pathname.split('/').filter(Boolean).pop() || '';
  // Mobalytics' cache keeps the page for minutes: a fresh one, so live edits come through.
  fetch(link.split('?')[0] + '?ls=' + Date.now(), {{ cache: 'no-store', credentials: 'include' }}).then(async (r) => {{
    if (!r.ok) {{ window.__lsFetch = {{ error: 'Mobalytics answered ' + r.status }}; return; }}
    const t = await r.text(); const m = 'window.__PRELOADED_STATE__=';
    const a = t.indexOf(m); if (a < 0) {{ window.__lsFetch = {{ error: 'no guide in the page' }}; return; }}
    const b = t.indexOf(';</script>', a); const st = JSON.parse(t.slice(a + m.length, b));
    for (const k of ['poe2State', 'poeState']) {{
      const qs = st[k] && st[k].apollo && st[k].apollo.graphqlV2 && st[k].apollo.graphqlV2.queries;
      if (!qs) continue;
      for (const q of Object.values(qs)) if (String(q.queryHash || '').includes('"' + slug + '"') && q.state && q.state.data) {{
        window.__lsFetch = {{ url: link.split('?')[0], state: {{ [k]: {{ apollo: {{ graphqlV2: {{ queries: {{ 0: q }} }} }} }} }} }}; return; }}
    }}
    window.__lsFetch = {{ error: 'no guide in the page' }};
  }}).catch((e) => {{ window.__lsFetch = {{ error: String(e) }}; }});
  return {{ started: true }}; }})()"#);
                eval_json(&w, &js)?;
                started = true;
            }
            let v = eval_json(&w, "(() => { const r = window.__lsFetch || { busy: true }; if (!r.busy) window.__lsFetch = null; return r; })()")?;
            if v.get("busy").is_some() { thread::sleep(Duration::from_millis(500)); continue; }
            if let Some(e) = v.get("error").and_then(|e| e.as_str()) { return Err(format!("Couldn't check the guide: {e}")); }
            return Ok(v);
        }
        Err("Mobalytics didn't answer in time".to_string())
    }).await.map_err(err)?
}

// ---------- extensions (trade site) ----------

#[derive(Serialize, serde::Deserialize, Clone, Default)]
#[serde(default)]
pub struct Ext {
    /// Its folder inside `extensions/` (where manifest.json is).
    pub dir: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub on: bool,
    /// WebView2's id for it once added.
    pub id: Option<String>,
    /// Why WebView2 wouldn't take it.
    pub error: Option<String>,
    /// The Chrome Web Store id, when it came from there.
    pub store: Option<String>,
}

static EXT_LOCK: Mutex<()> = Mutex::new(());

fn ext_root(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("extensions") }
fn ext_list_path(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("extensions.json") }

fn load_exts(app: &AppHandle) -> Vec<Ext> {
    std::fs::read_to_string(ext_list_path(app)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save_exts(app: &AppHandle, list: &[Ext]) {
    if let Ok(t) = serde_json::to_string_pretty(list) { let _ = std::fs::write(ext_list_path(app), t); }
    let _ = app.emit("webtool-extensions", ());
}

fn edit_exts<T>(app: &AppHandle, f: impl FnOnce(&mut Vec<Ext>) -> T) -> T {
    let _g = EXT_LOCK.lock().unwrap();
    let mut l = load_exts(app);
    let r = f(&mut l);
    save_exts(app, &l);
    r
}

/// Makes the trade site's browser match the list: adds the ones switched on, switches each on or off, removes the
/// ones taken off the list. Reloads the page after a change so it shows.
#[cfg(windows)]
fn sync_extensions(app: &AppHandle, w: &tauri::WebviewWindow, reload: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use webview2_com::*;
    use windows_core::{Interface, HSTRING, PWSTR};
    let app = app.clone();
    let root = ext_root(&app);
    let list = load_exts(&app);
    let _ = w.with_webview(move |wv| unsafe {
        let Ok(core) = wv.controller().CoreWebView2() else { return };
        let Ok(profile) = core.cast::<ICoreWebView2_13>().and_then(|c| c.Profile()).and_then(|p| p.cast::<ICoreWebView2Profile7>()) else {
            edit_exts(&app, |l| for e in l.iter_mut() { e.error = Some("This Windows' Edge WebView2 is too old for extensions".into()); });
            return;
        };
        let core2 = core.clone();
        let profile2 = profile.clone();
        let handler = ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |_, installed| {
            let mut seen: Vec<String> = Vec::new();
            if let Some(installed) = installed {
                let mut n = 0u32;
                let _ = installed.Count(&mut n);
                for i in 0..n {
                    let Ok(x) = installed.GetValueAtIndex(i) else { continue };
                    let mut p = PWSTR::null();
                    let id = if x.Id(&mut p).is_ok() { take_pwstr(p) } else { continue };
                    match list.iter().find(|e| e.id.as_deref() == Some(id.as_str())) {
                        Some(e) => {
                            seen.push(e.dir.clone());
                            let _ = x.Enable(e.on, &BrowserExtensionEnableCompletedHandler::create(Box::new(|_| Ok(()))));
                        }
                        None => { let _ = x.Remove(&BrowserExtensionRemoveCompletedHandler::create(Box::new(|_| Ok(())))); }
                    }
                }
            }
            for e in list.iter().filter(|e| e.on && !seen.contains(&e.dir)) {
                let path = HSTRING::from(root.join(&e.dir).as_path());
                let app2 = app.clone();
                let dir = e.dir.clone();
                let done = ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move |res, ext| {
                    let mut id = None;
                    if let Some(ext) = ext {
                        let mut p = PWSTR::null();
                        if ext.Id(&mut p).is_ok() { id = Some(take_pwstr(p)); }
                    }
                    let error = match (&res, &id) {
                        (Ok(()), Some(_)) => None,
                        (Err(e), _) => Some(format!("Edge's WebView2 wouldn't load it ({})", e.message())),
                        _ => Some("Edge's WebView2 wouldn't load it".into()),
                    };
                    edit_exts(&app2, |l| if let Some(x) = l.iter_mut().find(|x| x.dir == dir) { x.id = id.clone(); x.error = error.clone(); });
                    Ok(())
                }));
                if let Err(err) = profile2.AddBrowserExtension(&path, &done) {
                    let dir = e.dir.clone();
                    edit_exts(&app, |l| if let Some(x) = l.iter_mut().find(|x| x.dir == dir) { x.error = Some(format!("Couldn't add it ({})", err.message())); });
                }
            }
            if reload { let _ = core2.Reload(); }
            Ok(())
        }));
        let _ = profile.GetBrowserExtensions(&handler);
    });
}

#[cfg(not(windows))]
fn sync_extensions(_app: &AppHandle, _w: &tauri::WebviewWindow, _reload: bool) {}

fn resync(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(&win_label("trade")) { sync_extensions(app, &w, true); }
}

#[tauri::command(async)]
pub fn webtool_ext_list(app: AppHandle) -> Vec<Ext> { load_exts(&app) }

/// Reads manifest.json's name, version and description (resolving "__MSG_x__" from _locales).
fn read_manifest(dir: &Path) -> Result<(String, String, String), String> {
    let text = std::fs::read_to_string(dir.join("manifest.json")).map_err(|_| "No manifest.json in it: not a Chrome extension".to_string())?;
    let text = text.trim_start_matches('\u{feff}');
    let m: serde_json::Value = serde_json::from_str(text).map_err(|e| format!("Its manifest.json can't be read ({e})"))?;
    let locale = m["default_locale"].as_str().unwrap_or("en").to_string();
    let msgs: serde_json::Value = ["en", locale.as_str()].iter().rev()
        .find_map(|l| std::fs::read_to_string(dir.join("_locales").join(l).join("messages.json")).ok())
        .and_then(|t| serde_json::from_str(t.trim_start_matches('\u{feff}')).ok()).unwrap_or_default();
    let tr = |v: &serde_json::Value| -> String {
        let s = v.as_str().unwrap_or("").to_string();
        match s.strip_prefix("__MSG_").and_then(|x| x.strip_suffix("__")) {
            Some(key) => msgs.as_object().and_then(|o| o.iter().find(|(k, _)| k.eq_ignore_ascii_case(key)))
                .and_then(|(_, v)| v["message"].as_str()).unwrap_or(key).to_string(),
            None => s,
        }
    };
    let name = tr(&m["name"]);
    Ok((if name.is_empty() { "Extension".into() } else { name }, m["version"].as_str().unwrap_or("").to_string(), tr(&m["description"])))
}

/// The folder with manifest.json: the folder itself, or its only subfolder (zips often wrap one).
fn manifest_dir(dir: &Path) -> Option<PathBuf> {
    if dir.join("manifest.json").is_file() { return Some(dir.to_path_buf()); }
    let subs: Vec<PathBuf> = std::fs::read_dir(dir).ok()?.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
    subs.into_iter().find(|p| p.join("manifest.json").is_file())
}

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for e in std::fs::read_dir(from)? {
        let e = e?;
        let p = e.path();
        if p.is_dir() { copy_dir(&p, &to.join(e.file_name()))?; } else { std::fs::copy(&p, to.join(e.file_name()))?; }
    }
    Ok(())
}

/// A new empty folder in `extensions/` for one extension.
fn new_dir(app: &AppHandle, hint: &str) -> Result<(PathBuf, String), String> {
    let root = ext_root(app);
    std::fs::create_dir_all(&root).map_err(err)?;
    let base: String = hint.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect();
    let base = base.trim_matches('-').chars().take(40).collect::<String>();
    let base = if base.is_empty() { "extension".to_string() } else { base };
    for n in 0..1000 {
        let name = if n == 0 { base.clone() } else { format!("{base}-{n}") };
        if !root.join(&name).exists() { std::fs::create_dir_all(root.join(&name)).map_err(err)?; return Ok((root.join(&name), name)); }
    }
    Err("Too many extensions".into())
}

/// The zip inside a Chrome .crx file (or the bytes themselves when they're a zip).
pub fn crx_zip(b: &[u8]) -> Result<&[u8], String> {
    if b.starts_with(b"PK") { return Ok(b); }
    if !b.starts_with(b"Cr24") || b.len() < 16 { return Err("Not a .crx or .zip file".into()); }
    let u = |i: usize| u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]) as usize;
    let start = match u(4) {
        3 => 12 + u(8),
        2 => 16 + u(8) + u(12),
        v => return Err(format!("Unknown .crx version {v}")),
    };
    b.get(start..).filter(|z| z.starts_with(b"PK")).ok_or_else(|| "The .crx file is damaged".to_string())
}

/// Unpacks a .zip/.crx into a new folder and lists it (on).
fn add_from_bytes(app: &AppHandle, bytes: &[u8], hint: &str, store: Option<String>) -> Result<Ext, String> {
    let zip = crx_zip(bytes)?;
    let (dir, name) = new_dir(app, hint)?;
    let res = (|| -> Result<Ext, String> {
        let mut a = zip::ZipArchive::new(std::io::Cursor::new(zip)).map_err(|e| format!("Couldn't open it ({e})"))?;
        a.extract(&dir).map_err(|e| format!("Couldn't unpack it ({e})"))?;
        add_listed(app, &dir, &name, store)
    })();
    if res.is_err() { let _ = std::fs::remove_dir_all(&dir); }
    res
}

/// PoE 2's trade site moved from pathofexile.com/trade2 to pathofexile2.com/trade (19 Dec 2026), and many extensions
/// only list the old address. The page's trade app is the same code, so the new site is added wherever an extension
/// asks for the old one (or for all of pathofexile.com). A PoE 1-only pattern (`/trade/…`) isn't copied: the new
/// site is PoE 2 only. Unpacked extensions aren't checked against the store's signature, so editing is fine.
fn new_site_pattern(p: &str) -> Option<String> {
    let (scheme, rest) = p.split_once("://")?;
    let (host, path) = rest.split_once('/').map(|(h, r)| (h, format!("/{r}")))?;
    if !matches!(host, "pathofexile.com" | "www.pathofexile.com" | "*.pathofexile.com") { return None; }
    let path = if let Some(r) = path.strip_prefix("/trade2") { format!("/trade{r}") }
        else if let Some(r) = path.strip_prefix("/api/trade2") { format!("/api/trade{r}") }
        else if path.starts_with("/*") || path == "/trade*" { path }
        else { return None };
    Some(format!("{scheme}://pathofexile2.com{path}"))
}

/// Adds the new site's patterns to a manifest; true when it changed.
fn widen_manifest(m: &mut serde_json::Value) -> bool {
    fn widen(list: Option<&mut serde_json::Value>) -> bool {
        let Some(list) = list.and_then(|l| l.as_array_mut()) else { return false };
        let have: Vec<String> = list.iter().filter_map(|v| v.as_str().map(String::from)).collect();
        let mut add: Vec<String> = have.iter().filter_map(|p| new_site_pattern(p)).filter(|n| !have.contains(n)).collect();
        add.dedup();
        let changed = !add.is_empty();
        list.extend(add.into_iter().map(serde_json::Value::String));
        changed
    }
    let mut changed = false;
    for key in ["host_permissions", "optional_host_permissions", "permissions", "optional_permissions"] {
        changed |= widen(m.get_mut(key));
    }
    for key in ["content_scripts", "web_accessible_resources"] {
        if let Some(items) = m.get_mut(key).and_then(|v| v.as_array_mut()) {
            for it in items { changed |= widen(it.get_mut("matches")); changed |= widen(it.get_mut("exclude_matches")); }
        }
    }
    if let Some(ec) = m.get_mut("externally_connectable") { changed |= widen(ec.get_mut("matches")); }
    changed
}

fn widen_dir(dir: &Path) {
    let path = dir.join("manifest.json");
    let Ok(text) = std::fs::read_to_string(&path) else { return };
    let Ok(mut m) = serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}')) else { return };
    if widen_manifest(&mut m) { if let Ok(t) = serde_json::to_string_pretty(&m) { let _ = std::fs::write(&path, t); } }
}

fn add_listed(app: &AppHandle, dir: &Path, name: &str, store: Option<String>) -> Result<Ext, String> {
    let at = manifest_dir(dir).ok_or("No manifest.json in it: not a Chrome extension")?;
    widen_dir(&at);
    let (title, version, description) = read_manifest(&at)?;
    let rel = at.strip_prefix(ext_root(app)).map(|p| p.to_string_lossy().replace('\\', "/")).unwrap_or_else(|_| name.to_string());
    let e = Ext { dir: rel, name: title, version, description, on: true, id: None, error: None, store };
    edit_exts(app, |l| l.push(e.clone()));
    resync(app);
    Ok(e)
}

/// Adds an unpacked extension folder (copied into the data folder, so the original can go).
#[tauri::command]
pub async fn webtool_ext_add_folder(app: AppHandle, path: String) -> Result<Ext, String> {
    let from = PathBuf::from(&path);
    let src = manifest_dir(&from).ok_or("No manifest.json in that folder: pick the folder that has manifest.json in it")?;
    let hint = src.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let (dir, name) = new_dir(&app, &hint)?;
    if let Err(e) = copy_dir(&src, &dir) { let _ = std::fs::remove_dir_all(&dir); return Err(format!("Couldn't copy it ({e})")); }
    add_listed(&app, &dir, &name, None).inspect_err(|_| { let _ = std::fs::remove_dir_all(&dir); })
}

/// Adds a .zip or .crx file.
#[tauri::command]
pub async fn webtool_ext_add_file(app: AppHandle, path: String) -> Result<Ext, String> {
    let p = PathBuf::from(&path);
    let bytes = std::fs::read(&p).map_err(err)?;
    let hint = p.file_stem().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    add_from_bytes(&app, &bytes, &hint, None)
}

/// The 32-letter extension id in a Chrome Web Store link (or the id itself).
pub fn store_id(link: &str) -> Option<String> {
    link.split(|c: char| !c.is_ascii_alphanumeric()).find(|w| w.len() == 32 && w.chars().all(|c| ('a'..='p').contains(&c))).map(str::to_string)
}

/// Fetches an extension from a Chrome Web Store link, the way Chrome does (Google's public update address).
#[tauri::command]
pub async fn webtool_ext_add_store(app: AppHandle, link: String) -> Result<Ext, String> {
    let id = store_id(&link).ok_or("That isn't a Chrome Web Store link (it should have a 32-letter id at the end)")?;
    if load_exts(&app).iter().any(|e| e.store.as_deref() == Some(id.as_str())) { return Err("That extension is already added".into()); }
    let url = format!("https://clients2.google.com/service/update2/crx?response=redirect&prodversion=131.0.0.0&acceptformat=crx2,crx3&x=id%3D{id}%26uc");
    let resp = ureq::get(&url).set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .timeout(Duration::from_secs(60)).call().map_err(|e| format!("Couldn't download it from the Chrome Web Store ({e})"))?;
    let mut bytes = Vec::new();
    std::io::Read::read_to_end(&mut std::io::Read::take(resp.into_reader(), 64 << 20), &mut bytes).map_err(err)?;
    if bytes.is_empty() { return Err("The Chrome Web Store sent nothing (the extension may be gone or not public)".into()); }
    let slug = link.split('/').rev().find(|w| !w.is_empty() && *w != id && !w.contains('?')).unwrap_or("extension").to_string();
    add_from_bytes(&app, &bytes, &slug, Some(id))
}

/// Switches an extension on or off (the trade page reloads).
#[tauri::command]
pub fn webtool_ext_set(app: AppHandle, dir: String, on: bool) -> Result<(), String> {
    edit_exts(&app, |l| if let Some(e) = l.iter_mut().find(|e| e.dir == dir) { e.on = on; if on { e.error = None; } });
    resync(&app);
    Ok(())
}

/// Takes an extension off the list (removed from the trade page's browser and its files deleted).
#[tauri::command]
pub fn webtool_ext_remove(app: AppHandle, dir: String) -> Result<(), String> {
    edit_exts(&app, |l| l.retain(|e| e.dir != dir));
    resync(&app);
    let top = dir.split('/').next().unwrap_or("").to_string();
    if !top.is_empty() && !load_exts(&app).iter().any(|e| e.dir.split('/').next() == Some(top.as_str())) {
        let path = ext_root(&app).join(&top);
        // The browser may still hold its files for a moment.
        thread::spawn(move || { thread::sleep(Duration::from_secs(3)); let _ = std::fs::remove_dir_all(path); });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_login_goes_in_again_after_a_restart() {
        assert!(copy_needed(Some("1"), "1", false), "copied before, but the browser forgot it when Lodestone closed");
        assert!(!copy_needed(Some("1"), "1", true), "a sign-in done on the trade page stays");
        assert!(copy_needed(Some("1"), "2", true), "a new login goes in");
        assert!(copy_needed(None, "2", true));
    }

    /// A made-up login into a real WebView2 with an empty folder and no window at all (its parent is Windows' "messages
    /// only" one, so nothing shows and nothing can take the keyboard):
    /// `cargo test -p poe-filter-editor the_login_reaches_www -- --ignored --nocapture`
    #[test]
    #[ignore]
    #[cfg(windows)]
    fn the_login_reaches_www() {
        use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
        use windows_core::{Interface, HSTRING, PCWSTR, PWSTR};
        #[link(name = "ole32")]
        extern "system" { fn CoInitializeEx(p: *const std::ffi::c_void, how: u32) -> i32; }
        let dir = std::env::temp_dir().join(format!("lodestone-login-test-{}", std::process::id()));
        unsafe {
            CoInitializeEx(std::ptr::null(), 2);
            let (tx, rx) = std::sync::mpsc::channel();
            CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), &HSTRING::from(dir.to_str().unwrap()), None,
                &CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |_, e| { let _ = tx.send(e); Ok(()) }))).unwrap();
            let env = wait_with_pump(rx).unwrap().expect("no WebView2");
            let (tx, rx) = std::sync::mpsc::channel();
            env.CreateCoreWebView2Controller(std::mem::transmute(-3isize), // HWND_MESSAGE
                &CreateCoreWebView2ControllerCompletedHandler::create(Box::new(move |_, c| { let _ = tx.send(c); Ok(()) }))).unwrap();
            let ctl = wait_with_pump(rx).unwrap().expect("no controller");
            let core = ctl.CoreWebView2().unwrap();
            let all = core.cast::<ICoreWebView2_2>().unwrap().CookieManager().unwrap();
            let at_www = || {
                let (tx, rx) = std::sync::mpsc::channel();
                all.GetCookies(&HSTRING::from("https://www.pathofexile.com/login"), &GetCookiesCompletedHandler::create(Box::new(move |_, l| {
                    let l = l.unwrap();
                    let mut n = 0;
                    l.Count(&mut n)?;
                    let mut out = vec![];
                    for i in 0..n { let mut v = PWSTR::null(); l.GetValueAtIndex(i)?.Value(&mut v)?; out.push(take_pwstr(v)); }
                    let _ = tx.send(out);
                    Ok(())
                }))).unwrap();
                wait_with_pump(rx).unwrap()
            };
            let set = |domain: &str, v: &str| {
                let c = all.CreateCookie(&HSTRING::from("POESESSID"), &HSTRING::from(v), &HSTRING::from(domain), &HSTRING::from("/")).unwrap();
                c.SetIsSecure(true).unwrap();
                all.AddOrUpdateCookie(&c).unwrap();
            };
            // The old way: what the window's `set_cookie` hands on.
            let old = tauri::webview::Cookie::build(("POESESSID", "x")).domain(".pathofexile.com").build();
            set(old.domain().unwrap(), "old-way");
            assert_eq!(at_www(), Vec::<String>::new(), "the old way never reached www");
            // The signed-out ones the site gives every visitor, then ours over them.
            set(".pathofexile.com", "signed-out");
            set("www.pathofexile.com", "signed-out-too");
            assert_eq!(at_www().len(), 2);
            put_login(&core, "his").unwrap();
            let _ = at_www(); // the answer after ours: put_login has run by then
            assert_eq!(at_www(), vec!["his".to_string()]);
            ctl.Close().unwrap();
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn after_signing_in_each_tab_goes_on_to_its_search() {
        let u = |s: &str| s.parse::<tauri::Url>().unwrap();
        let login = u("https://www.pathofexile.com/login?redir=%2Foauth%2Fauthorize%3Fclient_id%3Dinternal%26state%3Dx");
        assert_eq!(after_sign_in(&login), Some(login.clone()));
        assert_eq!(after_sign_in(&u("https://www.pathofexile.com/login")), None);
        assert_eq!(after_sign_in(&u("https://pathofexile2.com/trade/search/poe2/Standard")), None);
        assert_eq!(after_sign_in(&u("https://www.pathofexile.com/login?redir=https%3A%2F%2Felsewhere.com")), None);
    }

    #[test]
    fn trade_tab_titles() {
        let q = serde_json::json!({ "query": { "status": { "option": "securable" }, "name": "Thunderstep", "type": "Cultist Greathammer" } });
        assert_eq!(trade_title(&filter_core::trade_link::poe2_search("Standard", &q)), "Thunderstep");
        let rings = serde_json::json!({ "query": { "filters": { "type_filters": { "filters": { "category": { "option": "accessory.ring" } } } } } });
        assert_eq!(trade_title(&filter_core::trade_link::poe2_search("Standard", &rings)), "Ring");
        let ex = serde_json::json!({ "exchange": { "status": { "option": "online" }, "have": ["exalted"], "want": ["greater-exalted-orb"] } });
        assert_eq!(trade_title(&filter_core::trade_link::poe2_exchange("Standard", &ex)), "Greater Exalted Orb (bulk)");
        let p1 = format!("https://www.pathofexile.com/trade/search/Standard?q={}", "%7B%22query%22%3A%7B%22type%22%3A%22Leather%20Cap%22%7D%7D");
        assert_eq!(trade_title(&p1), "Leather Cap");
        assert_eq!(trade_title("https://pathofexile2.com/trade/search/poe2/Standard/abc123"), "Trade search");
        assert!(is_trade_link("https://pathofexile2.com/trade/search/poe2/Standard/abc"));
        assert!(is_trade_link("https://www.pathofexile.com/trade/exchange/Standard/x"));
        assert!(!is_trade_link("https://pathofexile2.com/forum"));
        assert!(!is_trade_link("https://poe.ninja/poe2/economy"));
    }

    #[test]
    fn old_trade_site_patterns_get_the_new_one() {
        assert_eq!(new_site_pattern("https://www.pathofexile.com/trade2/*").as_deref(), Some("https://pathofexile2.com/trade/*"));
        assert_eq!(new_site_pattern("*://*.pathofexile.com/trade2*").as_deref(), Some("*://pathofexile2.com/trade*"));
        assert_eq!(new_site_pattern("https://www.pathofexile.com/*").as_deref(), Some("https://pathofexile2.com/*"));
        assert_eq!(new_site_pattern("https://www.pathofexile.com/trade*").as_deref(), Some("https://pathofexile2.com/trade*"));
        assert_eq!(new_site_pattern("https://www.pathofexile.com/api/trade2/*").as_deref(), Some("https://pathofexile2.com/api/trade/*"));
        assert_eq!(new_site_pattern("https://www.pathofexile.com/trade/*"), None);
        assert_eq!(new_site_pattern("https://poe.ninja/*"), None);
        assert_eq!(new_site_pattern("<all_urls>"), None);
        let mut m = serde_json::json!({ "manifest_version": 3, "host_permissions": ["https://www.pathofexile.com/api/trade2/*", "https://poe.ninja/*"],
            "permissions": ["storage"],
            "content_scripts": [{ "matches": ["https://www.pathofexile.com/trade2/*"], "js": ["a.js"] }],
            "web_accessible_resources": [{ "resources": ["x.png"], "matches": ["https://www.pathofexile.com/*"] }] });
        assert!(widen_manifest(&mut m));
        assert_eq!(m["content_scripts"][0]["matches"], serde_json::json!(["https://www.pathofexile.com/trade2/*", "https://pathofexile2.com/trade/*"]));
        assert_eq!(m["host_permissions"][2], "https://pathofexile2.com/api/trade/*");
        assert_eq!(m["web_accessible_resources"][0]["matches"][1], "https://pathofexile2.com/*");
        assert_eq!(m["permissions"], serde_json::json!(["storage"]));
        assert!(!widen_manifest(&mut m), "a second pass changes nothing");
    }

    #[test]
    fn store_links() {
        assert_eq!(store_id("https://chromewebstore.google.com/detail/tft-trade-extension/bikeebdigkompjnpcljicocidefgbhgl").as_deref(), Some("bikeebdigkompjnpcljicocidefgbhgl"));
        assert_eq!(store_id("https://chromewebstore.google.com/detail/x/bikeebdigkompjnpcljicocidefgbhgl?hl=en").as_deref(), Some("bikeebdigkompjnpcljicocidefgbhgl"));
        assert_eq!(store_id("bikeebdigkompjnpcljicocidefgbhgl").as_deref(), Some("bikeebdigkompjnpcljicocidefgbhgl"));
        assert_eq!(store_id("https://example.com/hello"), None);
    }

    /// A real .crx: `CRX_FILE=<path> cargo test -p poe-filter-editor real_crx -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn real_crx() {
        let bytes = std::fs::read(std::env::var("CRX_FILE").unwrap()).unwrap();
        let dir = std::env::temp_dir().join("lodestone-crx-test");
        let _ = std::fs::remove_dir_all(&dir);
        zip::ZipArchive::new(std::io::Cursor::new(crx_zip(&bytes).unwrap())).unwrap().extract(&dir).unwrap();
        let (name, version, _) = read_manifest(&manifest_dir(&dir).unwrap()).unwrap();
        println!("{name} {version}");
        assert!(!name.is_empty() && !name.starts_with("__MSG_"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn crx_headers() {
        let mut v3 = b"Cr24".to_vec();
        v3.extend(3u32.to_le_bytes());
        v3.extend(4u32.to_le_bytes());
        v3.extend([0u8; 4]);
        v3.extend(b"PK\x03\x04rest");
        assert!(crx_zip(&v3).unwrap().starts_with(b"PK"));
        assert!(crx_zip(b"PK\x03\x04").is_ok());
        assert!(crx_zip(b"hello there, not a crx").is_err());
    }
}
