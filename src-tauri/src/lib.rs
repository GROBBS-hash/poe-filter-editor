// The app (core logic lives in ../core; both are rebuilt by `tauri dev`).
mod screen;
mod game_sounds;
mod trade_api;
mod trade_helper;
mod trade_buy;
mod trade_search;
mod wealth_app;
mod poe2_listed;
mod bulk_app;
mod atlas_app;
mod farm_app;
mod play_app;
mod splits_app;
mod challenges_app;
mod webtools;
mod guides_app;
mod merc_app;
mod worn_app;
mod next_app;
mod tonight_app;
mod deaths_app;
mod farming_app;
mod bases_app;
mod dust_app;
mod league_app;
mod phone_app;
mod win_place;
mod updates;
mod price_tick;
mod price_search_app;
mod pob_worker;
mod gains_app;
mod tests_app;
mod runeshape_app;
mod shop_app;
// Click randomness for grid tiles (inventory / shop squares); one place to adjust it.
#[cfg(windows)]
mod jitter;
mod agents_app;
mod health;
mod voice_app;
mod flip_app;
mod live_feed;
mod wish_live;
mod ask_app;
mod exchange_app;
mod planner_app;
mod swap_app;
mod freeze_watch;
mod data_feed;

use filter_core::{
    evaluate::{status_with_fallback, Status},
    filter::{parse_filter, Segment},
    area::{find_log, read_area_level, selected_filter},
    ground::{ground_item, known_names, match_base, LabelColours},
    neversink,
    history::History,
    ask::{claude_tool, plan, read_offline, Plan, Request},
    search::{build_defaults, farm_presets, farm_rules, level_builds, level_rules_opts, search, weapon_classes, Found, LevelOptions, Preset, ARMOUR_TYPES, ENDGAME_PREFIX, LEVEL_PREFIX, VENDOR_RANGES},
    item::{is_stackable, parse_item, resolve_magic_base, Item},
    preview::{preview, PreviewDrop},
    prices::{chaos_per_unit, default_settings, price_of, PriceFile, PriceSettings},
    profiles::{build_with_prices, render_profile, Game, Settings, Store},
    themes::{builtin_themes, Theme},
    rules::{add_rule, shadowed_by, custom_rule, edited_rule, known_bases, locate, quick_rule, rule_detail, Action, CustomStyle, Location, MatchOpts, Rule, RuleDetail, RuleEdit, SavedLook},
};
use serde::Serialize;
use std::{
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
mod keys_check;
mod pin_app;
#[cfg(windows)]
mod key_hook;

// ---------- state ----------

struct AppState {
    store: Mutex<Store>,
    store_path: PathBuf,
    /// Latest prices per game, downloaded hourly from the app's own price cache.
    prices: Mutex<std::collections::HashMap<Game, PriceFile>>,
    data_dir: PathBuf,
    /// Item name -> picture URL, per game (from the price job).
    icons: Mutex<std::collections::HashMap<Game, std::collections::HashMap<String, String>>>,
    /// Every filter's recent changes, for going back.
    history: Mutex<History>,
    history_path: PathBuf,
    /// Registered hotkeys: shortcut id -> what it does.
    hotkeys: Mutex<std::collections::HashMap<u32, HotAction>>,
    /// Saved price searches (some of them live).
    saved: Mutex<filter_core::saved::Saved>,
}

#[derive(Clone, Copy, PartialEq)]
enum HotAction { QuickEdit, Batch, Reload, Cycle, Build, Price, Atlas, Chat(usize), Play(&'static str), Wiki, Read, Find, Editor, LiveHit, Shop, Voice }

/// The in-game keys are only held while Path of Exile (or one of our windows over it) is in front, like Awakened
/// PoE Trade: elsewhere F5 refreshes the browser again (he asked 23 Nov). `KEYS_ON` = they're registered now.
static KEYS_ON: AtomicBool = AtomicBool::new(false);
/// Set while the focus watcher puts the keys back, so a key another program owns doesn't warn on every alt-tab.
static KEYS_QUIET: AtomicBool = AtomicBool::new(false);

/// Where the keys should work: the game, or one of our windows that sits over it (price window, map tracker,
/// F2 panel…), not the editor's main window and not any other program.
#[cfg(windows)]
fn keys_zone(app: &AppHandle) -> bool {
    // Which window is really in front is asked of Windows itself (23 Dec: F6 opened the build window but a second F6
    // didn't close it). `is_focused` on the editor also counts its web page's focus, which can stay "yes" after another
    // of our windows comes forward, and then the keys were let go while the F6 window was in front.
    game_in_front() || (ours_in_front() && !main_in_front(app))
}
/// Is the editor's main window the one in front?
#[cfg(windows)]
fn main_in_front(app: &AppHandle) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    let front = unsafe { GetForegroundWindow() }.0 as isize;
    app.get_webview_window("main").and_then(|w| w.hwnd().ok()).is_some_and(|h| h.0 as isize == front)
}
#[cfg(not(windows))]
fn main_in_front(_app: &AppHandle) -> bool { false }
#[cfg(not(windows))]
fn keys_zone(_app: &AppHandle) -> bool { true }

/// Registers the keys from the saved settings when the game comes in front, and lets them go when it doesn't.
fn start_hotkey_focus_watcher(app: AppHandle) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(150));
        let want = keys_zone(&app);
        if want == KEYS_ON.load(Ordering::Relaxed) { continue; }
        if want {
            let s = app.state::<AppState>().store.lock().unwrap().settings.clone();
            KEYS_QUIET.store(true, Ordering::Relaxed);
            let r = register_hotkeys_now(&app, &s);
            KEYS_QUIET.store(false, Ordering::Relaxed);
            // 7 Dec, PoE 2: "ctrl+d moves me, cant price check". A failed try used to count as done, so the keys stayed
            // off until the game went to the back and came forward again. Now it lets go and tries again in 2 seconds.
            if let Err(e) = r {
                key_log(&app, &format!("couldn't take the keys: {e}"));
                let _ = app.global_shortcut().unregister_all();
                thread::sleep(Duration::from_secs(2));
                continue;
            }
            key_log(&app, "keys on (game in front)");
            #[cfg(windows)]
            key_hook::refresh();
        } else {
            let _ = app.global_shortcut().unregister_all();
        }
        KEYS_ON.store(want, Ordering::Relaxed);
    });
}

/// A short log of when the hotkeys were taken and why one failed (hotkeys.log in the data folder, last ~200 lines),
/// to find out why a key didn't work in game.
fn key_log(app: &AppHandle, what: &str) {
    let path = app.state::<AppState>().data_dir.join("hotkeys.log");
    let old = std::fs::read_to_string(&path).unwrap_or_default();
    let mut lines: Vec<&str> = old.lines().collect();
    if lines.len() > 200 { lines.drain(..lines.len() - 200); }
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let _ = std::fs::write(&path, format!("{}{}{now} {what}
", lines.join("
"), if lines.is_empty() { "" } else { "
" }));
}

/// (Re)registers hotkeys from settings (checking every key works), then lets them go again straight away if the
/// game isn't in front; the focus watcher takes them back when it is. Errors name the key that failed.
fn register_hotkeys(app: &AppHandle, s: &Settings) -> Result<(), String> {
    register_hotkeys_now(app, s)?;
    if keys_zone(app) { KEYS_ON.store(true, Ordering::Relaxed); }
    else { let _ = app.global_shortcut().unregister_all(); KEYS_ON.store(false, Ordering::Relaxed); }
    Ok(())
}

fn register_hotkeys_now(app: &AppHandle, s: &Settings) -> Result<(), String> {
    let warn = |m: String| { if !KEYS_QUIET.load(Ordering::Relaxed) { let _ = app.emit("hotkey-warning", m); } };
    let mut wanted = vec![(s.key_quick_edit.as_str(), HotAction::QuickEdit), (s.key_batch.as_str(), HotAction::Batch),
        (s.key_reload.as_str(), HotAction::Reload), (s.key_build.as_str(), HotAction::Build)];
    if !s.key_price.trim().is_empty() { wanted.push((s.key_price.as_str(), HotAction::Price)); }
    if s.cycle_enabled { wanted.push((s.key_cycle.as_str(), HotAction::Cycle)); }
    for (i, c) in s.chat_keys.iter().enumerate() {
        if !c.key.trim().is_empty() && !c.command.trim().is_empty() { wanted.push((c.key.as_str(), HotAction::Chat(i))); }
    }
    // PoE 1-only keys aren't taken in PoE 2, so the game gets them (7 Dec).
    let poe2 = IN_POE2.load(Ordering::Relaxed);
    // Last, so a clash skips the atlas key and keeps the older ones.
    if !s.key_atlas.trim().is_empty() && !poe2 { wanted.push((s.key_atlas.as_str(), HotAction::Atlas)); }
    let none = String::new();
    // The play windows' keys (22 Nov): new, so like the atlas key a clash or a key another program owns skips just that one.
    for (key, label) in [(&s.key_level, "level"), (&s.key_tracker, "tracker"), (&s.key_searches, "searches"), (&s.key_sheet, "sheet"), (&s.key_notes, "notes"), (&s.key_splits, "splits"), (&s.key_challenges, "challenges"), (&s.key_next, "next"), (if poe2 { &s.key_shoptab } else { &none }, "shoptab")] {
        if !key.trim().is_empty() { wanted.push((key.as_str(), HotAction::Play(label))); }
    }
    if !s.key_wiki.trim().is_empty() { wanted.push((s.key_wiki.as_str(), HotAction::Wiki)); }
    // PoE 2 has no choice reader yet: there the key saves a picture of the game for Claude (15 Dec; his keyboard
    // has no Print Screen, and Windows+Shift+S walks him with WASD, closing the Expedition remnant window).
    if !s.key_read.trim().is_empty() { wanted.push((s.key_read.as_str(), HotAction::Read)); }
    if !s.key_find.trim().is_empty() { wanted.push((s.key_find.as_str(), HotAction::Find)); }
    if !s.key_editor.trim().is_empty() { wanted.push((s.key_editor.as_str(), HotAction::Editor)); }
    if !s.key_live_hit.trim().is_empty() { wanted.push((s.key_live_hit.as_str(), HotAction::LiveHit)); }
    // PoE 2's merchant tabs (23 Dec): fills in the price box.
    if !s.key_shop.trim().is_empty() && poe2 { wanted.push((s.key_shop.as_str(), HotAction::Shop)); }
    // Voice control, only where the listener is.
    if !s.key_voice.trim().is_empty() && voice_app::available() { wanted.push((s.key_voice.as_str(), HotAction::Voice)); }
    let mut parsed = Vec::new();
    for (key, action) in wanted {
        let soft = matches!(action, HotAction::Atlas | HotAction::Play(_) | HotAction::Wiki | HotAction::Read | HotAction::Find | HotAction::Editor | HotAction::LiveHit | HotAction::Shop | HotAction::Voice);
        let sc: Shortcut = match key.parse() {
            Ok(sc) => sc,
            Err(_) if soft => { let _ = warn(format!("“{key}” isn't a key the app understands: pick another in Settings")); continue; }
            Err(_) => return Err(format!("“{key}” isn't a key the app understands")),
        };
        if parsed.iter().any(|(p, _): &(Shortcut, HotAction)| p.id() == sc.id()) {
            // The newer keys: if one clashes with a key he already uses, skip it rather than lose his other keys.
            if soft {
                let _ = warn(format!("The key “{key}” is set for two things: pick another in Settings → Hotkeys"));
                continue;
            }
            return Err(format!("“{key}” is used for two things"));
        }
        parsed.push((sc, action));
    }
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let state = app.state::<AppState>();
    // Never hold the hotkey list while registering: `register` hands the job to the window thread and waits for it,
    // and a key press on that thread reads this list. Holding it froze the editor (24 Nov, "app crashed": a key
    // pressed while the game came back to the front, so the focus watcher was re-registering).
    let mut map = std::collections::HashMap::new();
    let mut taken: Vec<Shortcut> = Vec::new();
    keys_check::start();
    let result = (|| {
    for (sc, action) in parsed {
        let r = gs.register(sc);
        if r.is_err() { keys_check::failed(action); }
        match r {
            Ok(()) => { map.insert(sc.id(), action); taken.push(sc); }
            // Another price checker (e.g. Awakened PoE Trade) may own Ctrl+D: carry on without it.
            Err(e) if action == HotAction::Price => {
                key_log(app, &format!("price check key unavailable: {e}"));
                let _ = warn(format!("Price check key unavailable (another program may own it): {e}"));
            }
            Err(e) if action == HotAction::Atlas => {
                let _ = warn(format!("Atlas strategy key unavailable (another program may own it): {e}"));
            }
            Err(e) if matches!(action, HotAction::Play(_) | HotAction::Wiki | HotAction::Read | HotAction::Find | HotAction::Editor | HotAction::LiveHit | HotAction::Shop | HotAction::Voice) => {
                let _ = warn(format!("A play window key is unavailable (another program may own it): {e}"));
            }
            Err(e) if matches!(action, HotAction::Chat(_)) => {
                let _ = warn(format!("A chat hotkey is unavailable (another program may own it): {e}"));
            }
            Err(e) => return Err(format!("Couldn't use that key (another program may own it): {e}")),
        }
    }
    Ok(())
    })();
    *state.hotkeys.lock().unwrap() = map;
    #[cfg(windows)]
    key_hook::set_keys(&taken);
    result
}

/// Runs a hotkey's action. From the shortcut plugin, or from `key_hook` when it swallowed the key so the game didn't
/// see it (13 Dec 2026: Ctrl+D in a PoE 2 reward window walked him right with WASD).
fn fire_hotkey(app: &AppHandle, id: u32) {
    let Some(state) = app.try_state::<AppState>() else { return };
    let action = state.hotkeys.lock().unwrap().get(&id).copied();
    if let Some(a) = action { keys_check::heard(a); }
    if action == Some(HotAction::Cycle) {
        let app = app.clone();
        thread::spawn(move || cycle_filter(&app));
    } else if action == Some(HotAction::QuickEdit) {
        quick_edit(app.clone());
    } else if action == Some(HotAction::Reload) {
        let app = app.clone();
        thread::spawn(move || {
            if let Err(e) = reload_in_game(&app, 0) {
                let _ = app.emit("reload-failed", e);
            }
        });
    } else if action == Some(HotAction::Price) {
        price_check(app.clone());
    } else if let Some(HotAction::Chat(i)) = action {
        // One key press, one chat command, and only when the game is in front.
        let cmd = state.store.lock().unwrap().settings.chat_keys.get(i).map(|c| c.command.trim().to_string());
        if let Some(cmd) = cmd {
            let app = app.clone();
            thread::spawn(move || {
                if let Err(e) = type_in_chat(&cmd, 0) { let _ = app.emit("reload-failed", e); }
            });
        }
    } else if action == Some(HotAction::Atlas) {
        atlas_app::toggle_atlas_window(app);
    } else if let Some(HotAction::Play(label)) = action {
        play_app::toggle(app, label);
    } else if action == Some(HotAction::Wiki) {
        play_app::wiki_lookup(app.clone());
    } else if action == Some(HotAction::Editor) {
        editor_key(app);
    } else if action == Some(HotAction::LiveHit) {
        trade_helper::open_last(app);
    } else if action == Some(HotAction::Shop) {
        shop_app::price_key(app.clone());
    } else if action == Some(HotAction::Voice) {
        voice_app::key(app.clone());
    } else if action == Some(HotAction::Find) {
        price_search_app::toggle(app);
    } else if action == Some(HotAction::Read) {
        if poe1_only_off(app) { let app = app.clone(); thread::spawn(move || snap_game(&app)); }
        else { play_app::read_choice(app.clone()); }
    } else if action == Some(HotAction::Build) {
        toggle_build_window(app);
    } else if action == Some(HotAction::Batch) {
        let on = !BATCH_ON.load(Ordering::Relaxed);
        set_batch_mode(app.clone(), on);
        // Turning it on no longer pops the editor over the game (the small batch window shows instead);
        // turning it off with items collected opens the Batch page to choose what to do with them.
        if !on && !BATCH_LIST.lock().unwrap().is_empty() { open_editor(app.clone(), Some("batch".into())); }
    }
}

/// Switches to the next filter for this game and loads it in game.
fn cycle_filter(app: &AppHandle) {
    let state = app.state::<AppState>();
    let next = {
        let mut store = state.store.lock().unwrap();
        let Some(cur) = store.active.clone() else { return };
        let Some(game) = store.profiles.get(&cur).map(|p| p.game) else { return };
        let ids: Vec<String> = store.profiles.values().filter(|p| p.game == game).map(|p| p.id.clone()).collect();
        let i = ids.iter().position(|x| *x == cur).unwrap_or(0);
        let next = ids[(i + 1) % ids.len()].clone();
        store.active = Some(next.clone());
        let _ = store.save(&state.store_path);
        next
    };
    let _ = app.emit("active-changed", next);
    let _ = reload_in_game(app, 0); // the game's chat confirms which filter loaded
}

const PRICE_URL: &str = "https://raw.githubusercontent.com/GROBBS-hash/poe-filter-editor/prices";

fn game_key(g: Game) -> &'static str { match g { Game::Poe1 => "poe1", Game::Poe2 => "poe2" } }

/// Downloads the latest prices. Returns the games whose prices changed.
fn fetch_prices(app: &AppHandle) -> Vec<Game> {
    let state = app.state::<AppState>();
    let mut changed = Vec::new();
    league_app::refresh(app);
    for g in [Game::Poe1, Game::Poe2] {
        let url = format!("{PRICE_URL}/{}", league_app::price_file(app, g));
        let Ok(resp) = ureq::get(&url).set("User-Agent", "poe-filter-editor").timeout(Duration::from_secs(20)).call() else { continue };
        let Ok(body) = resp.into_string() else { continue };
        let Ok(file) = serde_json::from_str::<PriceFile>(&body) else { continue };
        let mut prices = state.prices.lock().unwrap();
        let no_icons = state.icons.lock().unwrap().get(&g).is_none();
        let new_prices = prices.get(&g).map(|p| p.updated != file.updated || p.league != file.league).unwrap_or(true);
        if new_prices || no_icons {
            let _ = std::fs::write(state.data_dir.join(format!("prices_{}.json", game_key(g))), &body);
            if let Some(old) = prices.get(&g) {
                let odd = health::silly(old, &file);
                if !odd.is_empty() { health::trouble("price-jump", "A price jumped ten times over", &odd.join("; ")); }
            }
            prices.insert(g, file);
            if new_prices { changed.push(g); }
            // Item pictures come with each price update.
            let icon_url = format!("{PRICE_URL}/{}_icons.json", game_key(g));
            if let Some(text) = ureq::get(&icon_url).timeout(Duration::from_secs(20)).call().ok().and_then(|r| r.into_string().ok()) {
                if let Ok(map) = serde_json::from_str::<std::collections::HashMap<String, String>>(&text) {
                    let _ = std::fs::write(state.data_dir.join(format!("icons_{}.json", game_key(g))), &text);
                    state.icons.lock().unwrap().insert(g, map);
                }
            }
        }
    }
    changed
}

/// Rebuild every filter that uses price tiers for these games.
fn rebuild_priced(app: &AppHandle, games: &[Game]) {
    let state = app.state::<AppState>();
    let store = state.store.lock().unwrap();
    let ids: Vec<String> = store.profiles.values()
        .filter(|p| games.contains(&p.game) && p.prices.as_ref().map(|s| s.enabled).unwrap_or(false))
        .map(|p| p.id.clone()).collect();
    for id in ids {
        let _ = save_and_build(&state, &store, &id);
    }
}

// ---------- his auto-clicker (AutoHotkey) ----------

/// The clicker script: the one set in Settings, else autoclick-all.ahk on the Desktop. None when it isn't there.
fn clicker_script(s: &filter_core::profiles::Settings) -> Option<std::path::PathBuf> {
    let p = if s.clicker_script.trim().is_empty() { dirs::desktop_dir()?.join("autoclick-all.ahk") } else { std::path::PathBuf::from(s.clicker_script.trim()) };
    p.is_file().then_some(p)
}

/// Is that script running? AutoHotkey gives every script a hidden window (class "AutoHotkey") titled with its full path.
#[cfg(windows)]
fn clicker_running(path: &std::path::Path) -> bool {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetClassNameW, GetWindowTextW};
    struct Look { want: String, found: bool }
    unsafe extern "system" fn each(h: HWND, l: LPARAM) -> BOOL {
        let look = unsafe { &mut *(l.0 as *mut Look) };
        let mut buf = [0u16; 512];
        let n = unsafe { GetClassNameW(h, &mut buf) }.max(0) as usize;
        if String::from_utf16_lossy(&buf[..n]) == "AutoHotkey" {
            let n = unsafe { GetWindowTextW(h, &mut buf) }.max(0) as usize;
            if String::from_utf16_lossy(&buf[..n]).to_lowercase().contains(&look.want) { look.found = true; return BOOL(0); }
        }
        BOOL(1)
    }
    let mut look = Look { want: path.to_string_lossy().to_lowercase(), found: false };
    unsafe { let _ = EnumWindows(Some(each), LPARAM(&mut look as *mut Look as isize)); }
    look.found
}
#[cfg(not(windows))]
fn clicker_running(_path: &std::path::Path) -> bool { false }

/// Starts the script through Explorer, as if he'd double-clicked it: it runs on its own, so it keeps going when the
/// editor restarts or closes.
fn launch_clicker(path: &std::path::Path) -> Result<(), String> {
    std::process::Command::new("explorer.exe").arg(path).spawn().map(|_| ()).map_err(err)
}

/// A few seconds after Lodestone starts: the clicker, if it's switched on, there, and not running yet.
fn start_clicker(app: AppHandle) {
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(3));
        let s = app.state::<AppState>().store.lock().unwrap().settings.clone();
        if !s.clicker_autostart { return; }
        let Some(p) = clicker_script(&s) else { return };
        if !clicker_running(&p) { let _ = launch_clicker(&p); }
    });
}

#[derive(Serialize)]
struct ClickerStatus { path: Option<String>, running: bool, default_path: String }

/// For Settings: which script it would start and whether it's running.
#[tauri::command(async)]
fn clicker_status(state: State<AppState>) -> ClickerStatus {
    let s = state.store.lock().unwrap().settings.clone();
    let p = clicker_script(&s);
    ClickerStatus { running: p.as_deref().is_some_and(clicker_running), path: p.map(|p| p.to_string_lossy().into_owned()),
        default_path: dirs::desktop_dir().map(|d| d.join("autoclick-all.ahk").to_string_lossy().into_owned()).unwrap_or_default() }
}

/// Settings' "Start it now".
#[tauri::command(async)]
fn clicker_start(state: State<AppState>) -> Result<(), String> {
    let s = state.store.lock().unwrap().settings.clone();
    let p = clicker_script(&s).ok_or("No clicker script found")?;
    if clicker_running(&p) { return Ok(()); }
    launch_clicker(&p)
}

/// Filters rebuilt because an app update changed how they're built (their names, for the main window's note).
static REBUILT: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// Once, shortly after the start (the first price check is done by then): filters an older version built are rebuilt.
fn start_rebuild_old(app: AppHandle) {
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(12));
        rebuild_old(&app);
    });
}

/// Rebuilds every filter whose file isn't what the editor would build now, and tells the main window which.
fn rebuild_old(app: &AppHandle) {
    let state = app.state::<AppState>();
    load_poe2_known(&state);
    let store = (*state.store.lock().unwrap()).clone();
    let mut names = vec![];
    for (id, p) in &store.profiles {
        let prices = state.prices.lock().unwrap().get(&p.game).cloned();
        if filter_core::profiles::out_of_date(&store, id, &filter_dir(p.game), prices.as_ref())
            && build_with_prices(&store, id, &filter_dir(p.game), prices.as_ref()).is_ok() { names.push(p.name.clone()); }
    }
    if !names.is_empty() {
        *REBUILT.lock().unwrap() = names.clone();
        let _ = app.emit("filters-rebuilt", names);
    }
}

/// Items the safety net showed again (newest first), for the editor's note.
#[tauri::command]
fn rescued_hides(state: State<AppState>) -> Vec<serde_json::Value> {
    let store = state.store.lock().unwrap();
    store.rescues.iter().rev().map(|n| {
        // How My edits names the edit, for "Go to your edit".
        let edit = store.profiles.get(&n.profile).and_then(|p| p.rules.iter()
            .find(|r| filter_core::guard::label(r) == n.label && filter_core::guard::named_items(r).contains(&n.item))).map(rule_label);
        let mut v = serde_json::to_value(n).unwrap_or_default();
        v["edit_label"] = serde_json::json!(edit.unwrap_or_else(|| n.label.clone()));
        v
    }).collect()
}

/// The note's buttons: "OK, keep it showing" or "Hide it again".
#[tauri::command]
fn rescued_answer(app: AppHandle, state: State<AppState>, profile: String, label: String, hide: bool) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    if hide {
        filter_core::guard::hide_again(&mut store, &profile, &label);
        let game = store.profiles.get(&profile).map(|p| p.game);
        let ids: Vec<String> = store.profiles.values().filter(|p| Some(p.game) == game).map(|p| p.id.clone()).collect();
        for id in ids { save_and_build(&state, &store, &id)?; }
    } else {
        filter_core::guard::dismiss(&mut store, &profile, &label);
        store.save(&state.store_path).map_err(err)?;
    }
    let _ = app.emit("hides-rescued", ());
    Ok(())
}

/// "Show this too" on an item next to a rescued one: switches off your edit hiding it and rebuilds.
#[tauri::command]
fn rescued_show_too(state: State<AppState>, profile: String, item: String) -> Result<String, String> {
    let mut store = state.store.lock().unwrap();
    let name = filter_core::guard::show_too(&mut store, &profile, &item).ok_or("That edit isn't there any more")?;
    let game = store.profiles.get(&profile).map(|p| p.game);
    let ids: Vec<String> = store.profiles.values().filter(|p| Some(p.game) == game).map(|p| p.id.clone()).collect();
    for id in ids { save_and_build(&state, &store, &id)?; }
    Ok(name)
}

#[tauri::command]
fn rebuilt_filters(seen: bool) -> Vec<String> {
    let mut r = REBUILT.lock().unwrap();
    if seen { r.clear(); }
    r.clone()
}

/// Fetches the prices; new ones rebuild the filters that use them and can set off price alerts.
fn take_new_prices(app: &AppHandle) {
    let changed = fetch_prices(app);
    if !changed.is_empty() {
        rebuild_priced(app, &changed);
        let _ = app.emit("prices-updated", ());
    }
    play_app::check_alerts(app);
}

/// Hourly in the background: new prices, a new NeverSink version (was every 6 hours until 11 Dec; it's one small
/// download per strictness you use), and the safety net for items hidden by name.
fn start_price_updates(app: AppHandle) {
    thread::spawn(move || loop {
        take_new_prices(&app);
        update_neversink(&app);
        rescue_by_price(&app);
        thread::sleep(Duration::from_secs(60 * 60));
    });
}

/// PoE 2 1.0 changes item classes (Shields split in three) the moment it launches. A filter built before then names the
/// old class; if the editor is open at launch, rebuild the PoE 2 filters right then (and check NeverSink again), so
/// the file is right when the patched game first loads it.
fn start_poe2_launch_rebuild(app: AppHandle) {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let launch = filter_core::profiles::POE2_1_0_LAUNCH;
    if now >= launch { return; }
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(launch - now + 5));
        update_neversink(&app);
        rebuild_old(&app);
        // The new league's prices: the price job looks every 10 minutes and switches as soon as poe.ninja has the
        // league, so look every 10 minutes for the first 3 hours (not just hourly).
        for _ in 0..18 {
            thread::sleep(Duration::from_secs(600));
            take_new_prices(&app);
        }
    });
}

fn neversink_path(state: &AppState, game: Game, level: u8) -> PathBuf {
    state.data_dir.join("neversink").join(game_key(game)).join(neversink::file_name(game, level))
}

/// Downloads NeverSink's file for a strictness. Returns (path, version, changed).
fn download_neversink(state: &AppState, game: Game, level: u8) -> Result<(PathBuf, Option<String>, bool), String> {
    let path = neversink_path(state, game, level);
    let body = ureq::get(&neversink::url(game, level)).set("User-Agent", "poe-filter-editor")
        .timeout(Duration::from_secs(60)).call().map_err(|e| format!("Couldn't download NeverSink's filter: {e}"))?
        .into_string().map_err(err)?;
    if !neversink::looks_like_neversink(&body) {
        return Err("The download didn't look like NeverSink's filter".into());
    }
    let old = std::fs::read_to_string(&path).ok();
    // Any change counts, not just a new VERSION line: NeverSink sometimes pushes fixes without bumping it (13 Dec).
    let changed = old.as_deref() != Some(body.as_str());
    if changed || old.is_none() {
        std::fs::create_dir_all(path.parent().unwrap()).map_err(err)?;
        std::fs::write(&path, &body).map_err(err)?;
    }
    Ok((path, neversink::version_of(&body), changed))
}

/// Gets new NeverSink versions for every filter built on one, and rebuilds them.
fn update_neversink(app: &AppHandle) {
    let state = app.state::<AppState>();
    let used: Vec<(Game, u8)> = {
        let store = state.store.lock().unwrap();
        let mut v: Vec<(Game, u8)> = store.profiles.values().filter_map(|p| p.strictness.map(|s| (p.game, s))).collect();
        v.sort_by_key(|(g, s)| (game_key(*g), *s));
        v.dedup();
        v
    };
    for (game, level) in used {
        let old = std::fs::read_to_string(neversink_path(&state, game, level)).ok();
        if let Ok((path, version, true)) = download_neversink(&state, game, level) {
            let mut store = state.store.lock().unwrap();
            let ids: Vec<String> = store.profiles.values().filter(|p| p.game == game && p.strictness == Some(level)).map(|p| p.id.clone()).collect();
            // Safety net: items hidden by name that NeverSink now rates higher show again.
            if let (Some(old), Ok(new)) = (old, std::fs::read_to_string(&path)) {
                let prices = state.prices.lock().unwrap().get(&game).cloned();
                let found = filter_core::guard::check_neversink(&store, &ids, &parse_filter(&old), &parse_filter(&new), prices.as_ref(),
                    version.as_deref().unwrap_or(""), now_secs());
                rescue(app, &mut store, found);
            }
            for id in ids { let _ = save_and_build(&state, &store, &id); }
            let _ = app.emit("neversink-updated", version.unwrap_or_default());
        }
    }
}

fn now_secs() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }

/// Switches off the edits the safety net found, rebuilds every filter of that game (children use the edits too) and
/// tells the editor.
fn rescue(app: &AppHandle, store: &mut Store, found: Vec<(String, usize, filter_core::guard::Rescued)>) {
    if found.is_empty() { return; }
    let state = app.state::<AppState>();
    let games: Vec<Game> = found.iter().filter_map(|f| store.profiles.get(&f.0).map(|p| p.game)).collect();
    filter_core::guard::apply(store, found);
    let ids: Vec<String> = store.profiles.values().filter(|p| games.contains(&p.game)).map(|p| p.id.clone()).collect();
    for id in ids { let _ = save_and_build(&state, store, &id); }
    let _ = app.emit("hides-rescued", ());
}

/// Hourly, after new prices: items hidden by name now worth your limit or more show again.
fn rescue_by_price(app: &AppHandle) {
    let state = app.state::<AppState>();
    let mut store = state.store.lock().unwrap();
    let st = store.settings.clone();
    let mut found = vec![];
    for g in [Game::Poe1, Game::Poe2] {
        let Some(file) = state.prices.lock().unwrap().get(&g).cloned() else { continue };
        // Each filter's base file, to say where a rescued item sits (only read when something has a named hide).
        let bases: std::collections::HashMap<String, Vec<filter_core::filter::Segment>> = store.profiles.values()
            .filter(|p| p.game == g && p.rules.iter().any(|r| !filter_core::guard::named_items(r).is_empty()))
            .filter_map(|p| std::fs::read_to_string(filter_dir(g).join(&p.base_file)).ok().map(|t| (p.id.clone(), parse_filter(&t)))).collect();
        let (amount, unit) = if g == Game::Poe1 { (st.hide_guard_chaos, st.hide_guard_unit.as_str()) } else { (st.hide_guard_poe2, st.hide_guard_poe2_unit.as_str()) };
        found.extend(filter_core::guard::check_prices_in(&store, g, &file, amount, unit, &bases, now_secs()));
    }
    rescue(app, &mut store, found);
}

/// The app, for sending events from places that only have the state (set once at startup).
static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();

/// Saves a filter's setup before a change, so it can be gone back to. Every change to a filter passes through
/// here, so it also tells the editor window to show its "Saved" note.
fn remember(state: &AppState, store: &Store, id: &str, what: &str) {
    if let Some(p) = store.profiles.get(id) {
        let mut h = state.history.lock().unwrap();
        h.record(p, what);
        let _ = h.save(&state.history_path);
        if let Some(app) = APP.get() { let _ = app.emit_to("main", "filter-changed", what.to_string()); }
    }
}

static BATCH_ON: AtomicBool = AtomicBool::new(false);
/// What batch mode has collected so far, kept here (not in the page) so nothing is lost while the editor is on
/// another page or closed to the tray. One entry per item kind (rarity, base and, for uniques, the name).
static BATCH_LIST: Mutex<Vec<Item>> = Mutex::new(Vec::new());

fn batch_key(i: &Item) -> String { format!("{}|{}|{}", i.rarity, i.base_type, if i.rarity == "Unique" { i.name.as_deref().unwrap_or("") } else { "" }) }

/// The count and the last item, for the small in-game batch window.
#[derive(Serialize, Clone)]
struct BatchCount { count: usize, last: String, added: bool }

fn filter_dir(game: Game) -> PathBuf {
    let docs = dirs::document_dir().unwrap_or_else(|| PathBuf::from("."));
    docs.join("My Games").join(match game {
        Game::Poe1 => "Path of Exile",
        Game::Poe2 => "Path of Exile 2",
    })
}

fn err<E: ToString>(e: E) -> String {
    e.to_string()
}

/// Item text from the game -> Item, with magic bases worked out from the
/// active profile's base filter.
fn read_item(app: &AppHandle, text: &str) -> Option<Item> {
    let mut item = parse_item(text)?;
    // Jewels: their mods by name, for "Jewels with my mods" (F2 ticks them; HasExplicitMod checks them).
    if item.item_class == "Jewels" && !item.unidentified {
        item.mod_names = Some(filter_core::craft::jewel_mods_in(text));
    } else if matches!(item.rarity.as_str(), "Magic" | "Rare") && !item.unidentified {
        // Identified gear: its mods by name, so NeverSink's "good mods" rules are checked, not guessed.
        item.mod_names = filter_core::craft::gear_mod_names(text);
    }
    let state = app.state::<AppState>();
    let store = state.store.lock().unwrap();
    if let Some(p) = store.active.as_ref().and_then(|id| store.profiles.get(id)) {
        if let Ok(base) = std::fs::read_to_string(filter_dir(p.game).join(&p.base_file)) {
            resolve_magic_base(&mut item, &known_bases(&parse_filter(&base)));
        }
    }
    Some(item)
}

/// The real area level from the game's log, if we can find it.
fn area_level(app: &AppHandle) -> Option<u32> {
    let state = app.state::<AppState>();
    let poe2 = active_game(&state) == Game::Poe2;
    read_area_level(&find_log(poe2, &[])?)
}

fn fallback_area_level(app: &AppHandle) -> u32 {
    app.state::<AppState>().store.lock().unwrap().settings.fallback_area_level
}

/// The filter the game has selected, and whether it's this app's one.
#[derive(Serialize, Clone)]
struct GameFilter { selected: Option<String>, expected: String, matches: bool }

fn game_filter(app: &AppHandle) -> Option<GameFilter> {
    let state = app.state::<AppState>();
    let store = state.store.lock().unwrap();
    let p = store.active.as_ref().and_then(|id| store.profiles.get(id))?;
    let cfg = match p.game { Game::Poe1 => "production_Config.ini", Game::Poe2 => "poe2_production_Config.ini" };
    let ini = filter_dir(p.game).join(cfg);
    let mut selected = std::fs::read_to_string(&ini).ok().and_then(|t| selected_filter(&t));
    let expected = p.output_file.clone();
    let strip = |s: &str| s.trim_end_matches(".filter").to_lowercase();
    // The game saves its settings file only now and then, not on every filter change (15 Dec: it still said Early Maps
    // from 9:07 PM while he had Red Maps, made at 9:36, picked in the game's options). So: a switch by F4 newer than the
    // file wins, and a file older than this filter can't know it was picked: no warning then.
    let saved = std::fs::metadata(&ini).and_then(|m| m.modified()).ok();
    if let (Some(saved), Some((name, at))) = (saved, LAST_SWITCH.lock().unwrap().clone()) {
        if at > saved { selected = Some(format!("{name}.filter")); }
    }
    // When this filter was made: its oldest backup ("<id>.<secs>.filter", one is saved on the first build). The file's own
    // date can't say: every rebuild replaces it.
    let made = std::fs::read_dir(filter_dir(p.game).join("LiveEditorBackups")).into_iter().flatten().filter_map(Result::ok)
        .filter_map(|e| e.file_name().to_string_lossy().strip_prefix(&format!("{}.", p.id))?.strip_suffix(".filter")?.parse::<u64>().ok())
        .min().map(|s| std::time::UNIX_EPOCH + Duration::from_secs(s));
    let unknown = matches!((saved, made), (Some(s), Some(m)) if s < m);
    let matches = unknown || selected.as_deref().map(|s| strip(s) == strip(&expected)).unwrap_or(true);
    Some(GameFilter { selected, expected, matches })
}

/// The filter F4 last told the game to load ("/itemfilter <name>"), and when.
static LAST_SWITCH: std::sync::Mutex<Option<(String, std::time::SystemTime)>> = std::sync::Mutex::new(None);

/// The filter the game is actually using (with your edits), and the clean base.
fn active_filters(app: &AppHandle) -> Option<(Vec<Segment>, Vec<Segment>)> {
    let state = app.state::<AppState>();
    let store = state.store.lock().unwrap();
    let p = store.active.as_ref().and_then(|id| store.profiles.get(id))?;
    let dir = filter_dir(p.game);
    let base = std::fs::read_to_string(dir.join(&p.base_file)).ok()?;
    let out = std::fs::read_to_string(dir.join(&p.output_file)).unwrap_or_else(|_| base.clone());
    Some((parse_filter(&out), parse_filter(&base)))
}

#[derive(Serialize, Clone)]
struct Picked {
    item: Item,
    from_screen: bool,
    screen_text: Option<String>,
    confidence: f32,
    /// Read off the ground and your filter draws its rarities alike: we can't tell which.
    #[serde(default)]
    rarity_unsure: bool,
}

/// No item text on the clipboard: read the ground label under the mouse instead.
fn read_from_ground(app: &AppHandle) -> Result<Picked, String> {
    let (live, base) = active_filters(app).ok_or("Set up a filter first")?;
    let bases = known_bases(&base);
    let names = if active_game(&app.state::<AppState>()) == Game::Poe2 { filter_core::ground::known_names2(&bases) } else { known_names(&bases) };
    let accept = |t: &str| match_base(t, &names).is_some();
    // Our own pop-ups must not be in the picture (their text was being read as a hover box).
    let mut hid = false;
    for label in ["overlay", "trade"] {
        if let Some(w) = app.get_webview_window(label) {
            if w.is_visible().unwrap_or(false) { if label == "trade" { hide_trade(&w) } else { let _ = w.hide(); } hid = true; }
        }
    }
    if hid { thread::sleep(Duration::from_millis(120)); }
    let (read, tip_lines) = screen::read_ground(&accept)?;
    // The game's hover box: bigger and clearer than the label, and it says the rarity.
    let tip = filter_core::ground::from_tooltip(&tip_lines, &names);
    let label = if read.text.trim().is_empty() { None } else { match_base(&read.text, &names) };
    // The box is always about the item under the mouse, while the label read can catch
    // a neighbour, so a clearly read box wins. A box only guessed at (garbled name)
    // must agree with what was read off the label.
    let tip = tip.filter(|t| {
        t.found.confidence >= 1.0
            || label.as_ref().map(|l| l.base == t.found.base).unwrap_or(false)
            || filter_core::ground::text_fits(&read.text, &t.header)
    });
    // Failed reads are saved next to your filters (ReaderSnapshots) so they can be looked at and fixed.
    let keep = |why: &str| {
        let game = active_game(&app.state::<AppState>());
        screen::save_snapshot(&filter_dir(game).join("ReaderSnapshots"), &read, why)
            .map(|p| format!(" (saved what it saw: {})", p.file_name().map(|f| f.to_string_lossy().to_string()).unwrap_or_default()))
            .unwrap_or_default()
    };
    let m = match (label, &tip) {
        // Same item both ways: the label knows the stack size and tier.
        (Some(l), Some(t)) if l.base == t.found.base => l,
        // They disagree: the label probably ran into its neighbour; trust the box.
        (_, Some(t)) => { let _ = keep("Label and hover box disagreed"); t.found.clone() }
        (Some(l), None) => l,
        (None, None) if read.text.trim().is_empty() =>
            return Err(format!("Couldn't see an item label under your mouse{}", keep("No label found near the mouse"))),
        (None, None) => return Err(format!("Read \"{}\" but couldn't match it to an item{}", read.text, keep("Read text but no item matched"))),
    };
    let colours = read.colours.map(|(text, background)| LabelColours { text, background });
    let mut item = ground_item(&live, &m, colours, area_level(app).unwrap_or_else(|| fallback_area_level(app)));
    let area = area_level(app).unwrap_or_else(|| fallback_area_level(app));
    // Also unsure when the guess doesn't really look like the label (26 Nov: a magic cluster jewel guessed as unique,
    // because the filter's cluster jewel looks depend on passives the label doesn't show).
    let poor_fit = item.name.is_none() && colours.is_some_and(|c|
        filter_core::ground::label_distance(&live, &item, c, area, &item.rarity, item.sockets.as_deref()) > filter_core::ground::LABEL_CLOSE);
    // A label that doesn't look like your filter's unique look isn't a unique (it was priced as The Voices).
    if poor_fit && item.rarity == "Unique" { item.rarity = "Normal".into(); }
    let mut rarity_unsure = filter_core::item::is_gear(&item)
        && ((item.rarity != "Unique" && filter_core::ground::rarity_ambiguous(&live, &item, colours, area)) || poor_fit);
    if let Some(t) = &tip {
        filter_core::ground::apply_tooltip_checked(&live, &mut item, t, colours, area);
        // The hover box's name colour settles it.
        if t.rarity.is_some() || t.found.unique.is_some() { rarity_unsure = false; }
    }
    let text = if read.text.trim().is_empty() { m.base.clone() } else { read.text.clone() };
    Ok(Picked { item, from_screen: true, screen_text: Some(text), confidence: m.confidence, rarity_unsure })
}

/// The screen (x, y, width, height) the point is on, or the first screen.
fn monitor_at(w: &tauri::WebviewWindow, x: f64, y: f64) -> Option<(i32, i32, i32, i32)> {
    let mons = w.available_monitors().ok()?;
    let rect = |m: &tauri::Monitor| (m.position().x, m.position().y, m.size().width as i32, m.size().height as i32);
    mons.iter().map(rect).find(|(mx, my, mw, mh)| x >= *mx as f64 && x < (*mx + *mw) as f64 && y >= *my as f64 && y < (*my + *mh) as f64)
        .or_else(|| mons.first().map(rect))
}

/// Puts a pop-up next to the mouse on the side with more room (left of the mouse
/// on the right half of the screen), kept fully on that screen.
fn place_near_cursor(w: &tauri::WebviewWindow, gap: i32) {
    let Ok(pos) = w.cursor_position() else { return };
    let Some((mx, my, mw, mh)) = monitor_at(w, pos.x, pos.y) else { return };
    let size = w.outer_size().map(|s| (s.width as i32, s.height as i32)).unwrap_or((380, 500));
    let (cx, cy) = (pos.x as i32, pos.y as i32);
    let x = if cx > mx + mw / 2 { cx - size.0 - gap } else { cx + gap };
    let y = cy - size.1 / 3;
    let x = x.clamp(mx, (mx + mw - size.0).max(mx));
    let y = y.clamp(my, (my + mh - size.1).max(my));
    let _ = w.set_position(PhysicalPosition::new(x, y));
}

/// The game's drawing area on screen (x, y, width, height), in physical pixels.
/// PoE 2's read key (Alt+R): a picture of the whole game window, with the text Windows read in it, saved to
/// ReaderSnapshots so Claude can see a window that can't be copied (the Expedition remnant's reward list). The game
/// keeps focus and nothing is pressed.
fn snap_game(app: &AppHandle) {
    let Some((x, y, w, h)) = game_client_rect() else { return };
    let Ok(g) = screen::grab_and_read(x, y, w, h) else { return };
    let lines = g.lines.iter().map(|(t, b)| format!("{t}  [{:.0},{:.0} {:.0}x{:.0}]", b[0], b[1], b[2], b[3])).collect();
    let read = screen::ScreenRead { text: String::new(), colours: None, snapshot: Some((g.px, g.w, g.h, g.mouse.0, g.mouse.1, lines)) };
    let saved = screen::save_snapshot(&filter_dir(Game::Poe2).join("ReaderSnapshots"), &read, "Alt+R: picture of the game for Claude");
    key_log(app, &format!("game picture saved: {}", saved.map(|p| p.display().to_string()).unwrap_or_else(|| "failed".into())));
}

#[cfg(windows)]
fn game_client_rect() -> Option<(i32, i32, i32, i32)> {
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::{POINT, RECT};
    use windows::Win32::Graphics::Gdi::ClientToScreen;
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, GetClientRect};
    unsafe {
        let h = FindWindowW(w!("POEWindowClass"), PCWSTR::null())
            .or_else(|_| FindWindowW(PCWSTR::null(), w!("Path of Exile")))
            .or_else(|_| FindWindowW(PCWSTR::null(), w!("Path of Exile 2"))).ok()?;
        if h.is_invalid() { return None; }
        let mut r = RECT::default();
        GetClientRect(h, &mut r).ok()?;
        let mut p = POINT { x: 0, y: 0 };
        if !ClientToScreen(h, &mut p).as_bool() { return None; }
        let (w, ht) = (r.right - r.left, r.bottom - r.top);
        (w > 200 && ht > 200).then_some((p.x, p.y, w, ht))
    }
}
#[cfg(not(windows))]
fn game_client_rect() -> Option<(i32, i32, i32, i32)> { None }

/// The price window's docked edge: (true = its right edge stays put, x). Set when it opens beside a game panel, so it
/// grows away from the inventory (or stash) instead of over it.
static TRADE_DOCK: Mutex<Option<(bool, i32)>> = Mutex::new(None);

/// Like Awakened PoE Trade: the price window opens in the same place every time, beside the game's side panel. Price
/// check in your inventory (right half of the game) and it sits just left of the inventory; in the stash (left half),
/// just right of the stash. The panel is 370 px wide at 600 px tall, so it scales with the game's height.
fn place_beside_panel(w: &tauri::WebviewWindow) {
    let Some((gx, gy, gw, gh)) = game_client_rect() else { *TRADE_DOCK.lock().unwrap() = None; place_near_cursor(w, 24); return };
    let Ok(pos) = w.cursor_position() else { return };
    let panel = (gh as f64 * 370.0 / 600.0).round() as i32;
    let width = w.outer_size().map(|s| s.width as i32).unwrap_or(400);
    let inventory = pos.x as i32 > gx + gw / 2;
    let x = if inventory { gx + gw - panel - width } else { gx + panel };
    *TRADE_DOCK.lock().unwrap() = Some(if inventory { (true, gx + gw - panel) } else { (false, gx + panel) });
    let _ = w.set_position(PhysicalPosition::new(x, gy));
}

/// Called by a pop-up after it changes size: pulls it back fully onto its screen.
#[tauri::command]
fn keep_on_screen(window: tauri::WebviewWindow) {
    let (Ok(mut p), Ok(s)) = (window.outer_position(), window.outer_size()) else { return };
    // The docked price window keeps its edge beside the game panel when it grows or shrinks.
    if window.label() == "trade" {
        if let Some((right, edge)) = *TRADE_DOCK.lock().unwrap() {
            let x = if right { edge - s.width as i32 } else { edge };
            if x != p.x { let _ = window.set_position(PhysicalPosition::new(x, p.y)); p.x = x; }
        }
    }
    let Some((mx, my, mw, mh)) = monitor_at(&window, p.x as f64 + 1.0, p.y as f64 + 1.0) else { return };
    let (w, h) = (s.width as i32, s.height as i32);
    let x = p.x.clamp(mx, (mx + mw - w).max(mx));
    let y = p.y.clamp(my, (my + mh - h).max(my));
    if (x, y) != (p.x, p.y) { let _ = window.set_position(PhysicalPosition::new(x, y)); }
}

fn show_overlay(app: &AppHandle, event: &str, payload: impl Serialize + Clone) {
    if let Some(w) = app.get_webview_window("overlay") {
        place_near_cursor(&w, 12);
        let _ = w.emit(event, payload);
        let _ = w.show();
        let _ = w.set_focus();
    }
}

// ---------- hotkeys ----------

/// Is this key held down right now (Windows key code)?
#[cfg(windows)]
fn key_held(vk: i32) -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    (unsafe { GetAsyncKeyState(vk) }) as u16 & 0x8000 != 0
}
#[cfg(not(windows))]
fn key_held(_vk: i32) -> bool { false }

/// Presses `mods` + C for the game's item copy. A modifier the player is already holding (the Ctrl of Ctrl+D)
/// is neither pressed nor let go: letting it go would leave the game seeing a held plain D, and in PoE 2 D walks,
/// which closes the stash (7 Dec). Awakened / Exiled Exchange do the same (they skip the keys already down).
fn send_copy(mods: &[enigo::Key]) {
    use enigo::{Direction, Enigo, Key, Keyboard, Settings};
    let vk = |k: &Key| match k { Key::Control => 0x11, Key::Alt => 0x12, Key::Shift => 0x10, _ => 0 };
    let ours: Vec<Key> = mods.iter().copied().filter(|k| !key_held(vk(k))).collect();
    if let Ok(mut e) = Enigo::new(&Settings::default()) {
        for k in &ours { let _ = e.key(*k, Direction::Press); }
        let _ = e.key(Key::Unicode('c'), Direction::Click);
        // Let go a moment later, like Exiled Exchange 2 ("the game was dropping the release inputs"). In PoE 2 a dropped
        // Alt release left the item's tooltip pinned on screen after Ctrl+D (7 Dec).
        thread::sleep(Duration::from_millis(15));
        for k in ours.iter().rev() { let _ = e.key(*k, Direction::Release); }
    }
}

fn send_ctrl_c() { send_copy(&[enigo::Key::Control]); }

/// F2: copy the hovered item, open the quick menu at the mouse.
fn quick_edit(app: AppHandle) {
    thread::spawn(move || {
        let before = app.clipboard().read_text().unwrap_or_default();
        let _ = app.clipboard().write_text(String::new());
        send_ctrl_c();
        let mut text = String::new();
        for _ in 0..10 {
            thread::sleep(Duration::from_millis(30));
            text = app.clipboard().read_text().unwrap_or_default();
            if !text.is_empty() {
                break;
            }
        }
        let _ = app.clipboard().write_text(before);
        // Inventory/stash: the game copied the item. Ground: read the label instead.
        let picked = match read_item(&app, &text) {
            Some(item) => Ok(Picked { item, from_screen: false, screen_text: None, confidence: 1.0, rarity_unsure: false }),
            None => read_from_ground(&app),
        };
        match picked {
            Ok(p) => show_overlay(&app, "item-picked", p),
            Err(e) => show_overlay(&app, "pick-failed", e),
        }
    });
}

fn send_ctrl_alt_c() { send_copy(&[enigo::Key::Control, enigo::Key::Alt]); }

// ---------- price check (Ctrl+D) ----------

#[derive(Serialize, Clone)]
struct PriceCheck {
    setup: Option<filter_core::trade::TradeSetup>,
    /// poe.ninja's price (value, unit) when it has the item.
    ninja: Option<(f64, String)>,
    league: String,
    /// Read off the ground (name only, no stats).
    from_ground: bool,
    error: Option<String>,
    /// The trade site's bulk id when this sells in bulk (currency, scarabs, cards…).
    bulk: Option<String>,
    /// Ctrl+D on a map: its mods, with warnings for the ones you said you can't run.
    map: Option<filter_core::maps::MapInfo>,
    /// Chaos per divine (poe.ninja), to show prices in both.
    divine: Option<f64>,
    /// Against the gear in the same slot of your imported PoB build.
    compare: Vec<filter_core::compare::Comparison>,
    /// Search the trade site straight away for every item (Settings), not only uniques/bulk/unidentified.
    instant_all: bool,
    /// poe.ninja's last 7 days for this item (the line under the price).
    trend: Option<filter_core::prices::Trend>,
    /// About how many sold recently on the in-game exchange (poe.ninja), for cards and other exchange items:
    /// a handful means its poe.ninja price is a guess.
    sold: Option<f64>,
    /// Not an exchange item and poe.ninja's price comes from only this many listings (prices::thin_listed).
    listed: Option<f64>,
    /// A unique whose version can't be told: poe.ninja's price for the dearest one (`ninja` is the cheapest).
    ninja_high: Option<f64>,
    /// Ctrl+D on a map: the challenges it counts for (run with 8 Threads and a tier 3 Fate).
    challenges: Vec<filter_core::challenges::Hit>,
}


/// Keeps your recent price checks (and their trade results) in the data folder's "samples",
/// so the price window can be tried out without the game (preview.html). Local only, newest 60.
fn save_sample(data_dir: &std::path::Path, item: &filter_core::item::Item, suffix: &str, v: &impl Serialize) {
    let dir = data_dir.join("samples");
    if std::fs::create_dir_all(&dir).is_err() { return; }
    let key = filter_core::profiles::slug(&format!("{} {}", item.name.as_deref().unwrap_or(""), item.base_type));
    let Ok(json) = serde_json::to_string_pretty(v) else { return };
    let _ = std::fs::write(dir.join(format!("{}{suffix}.json", key.trim_matches('-'))), json);
    if let Ok(rd) = std::fs::read_dir(&dir) {
        let mut files: Vec<_> = rd.flatten().filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect();
        if files.len() > 60 { files.sort(); for (_, p) in &files[..files.len() - 60] { let _ = std::fs::remove_file(p); } }
    }
}
fn trade_league(app: &AppHandle) -> (bool, String) {
    let state = app.state::<AppState>();
    let game = active_game(&state);
    let league = league_app::trade_league_of(app, game)
        .or_else(|| state.prices.lock().unwrap().get(&game).map(|f| f.league.clone())).unwrap_or_else(|| "Standard".into());
    (game == Game::Poe2, league)
}


/// The trade league for the wishlist's Buy links (the same one price checks use).
#[tauri::command]
fn current_trade_league(app: AppHandle) -> String { trade_league(&app).1 }

/// What you sold lately, for the Resell page (23 Dec 2026, he asked: "is there a way for us to auto track when something's
/// sold?"): [{ id, name, base, n, cur, at }], newest first. The site allows few of these (15 in 3 hours), so `quiet` (the
/// check every 25 minutes) only asks while half are left, and gives None when it didn't ask.
#[tauri::command]
async fn trade_sales(app: AppHandle, quiet: bool) -> Result<Option<Vec<serde_json::Value>>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let sess = app.state::<AppState>().store.lock().unwrap().settings.poesessid.trim().to_string();
        if sess.is_empty() { return if quiet { Ok(None) } else { Err("Log in with pathofexile.com on the Stash worth page first".into()) }; }
        if quiet && !trade_api::has_room("history", 1) { return Ok(None); }
        let (poe2, league) = trade_league(&app);
        let s = sales_of(&trade_api::sales(poe2, &league, &sess)?);
        key_log(&app, &format!("sales: {} from the site, {} with their modifiers", s.len(), s.iter().filter(|x| x["text"] != "").count()));
        // For the nightly check of what sold too cheap (tools/night/sold.mjs): the page keeps its log where a script can't read it.
        with_sales(&app, poe2, |had| *had = more_sales(std::mem::take(had), &s, &league));
        Ok(Some(s))
    }).await.map_err(|e| e.to_string())?
}

/// The sales written down (sales_poe2.json, sales_poe1.json), changed and kept.
fn with_sales<T>(app: &AppHandle, poe2: bool, f: impl FnOnce(&mut Vec<serde_json::Value>) -> T) -> T {
    static ONE: Mutex<()> = Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let file = app.state::<AppState>().data_dir.join(if poe2 { "sales_poe2.json" } else { "sales_poe1.json" });
    let mut all: Vec<serde_json::Value> = filter_core::keep::load(&file).unwrap_or_default();
    let had = all.clone();
    let r = f(&mut all);
    if all != had { let _ = filter_core::keep::save(&file, &all, false); }
    r
}

/// Sales of the last 3 days in this league that weren't held to the market yet, newest first (23 Dec, he asked for rares and
/// for the rolls of uniques): the page asks what others with rolls like it ask (`roll_price`) and keeps it with the sale.
#[tauri::command]
fn sales_to_price(app: AppHandle, poe2: bool) -> Vec<serde_json::Value> {
    let league = trade_league(&app).1;
    with_sales(&app, poe2, |all| to_price(all, &league, std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)))
}
fn to_price(all: &[serde_json::Value], league: &str, now: i64) -> Vec<serde_json::Value> {
    all.iter().filter(|s| s["worth"].is_null() && s["league"] == league && s["text"].as_str().is_some_and(|t| !t.is_empty())
        && s["at"].as_str().and_then(trade_helper::iso_secs).is_some_and(|t| now - t < 3 * 86_400)).cloned().collect()
}

/// `worth`: { ex, sellers, loose, at }, or { none: true } when nobody sells one like it.
#[tauri::command]
fn sale_worth(app: AppHandle, poe2: bool, id: String, at: String, worth: serde_json::Value) {
    with_sales(&app, poe2, |all| if let Some(s) = all.iter_mut().find(|s| s["id"] == id.as_str() && s["at"] == at.as_str()) { s["worth"] = worth; });
}

/// These sales with the new ones in front, each once, the newest 4,000 (what Lodestone can learn prices from).
fn more_sales(had: Vec<serde_json::Value>, got: &[serde_json::Value], league: &str) -> Vec<serde_json::Value> {
    let key = |s: &serde_json::Value| (s["id"].to_string(), s["at"].to_string());
    let known: std::collections::HashSet<_> = had.iter().map(key).collect();
    let mut all: Vec<_> = got.iter().filter(|s| !known.contains(&key(s))).cloned().map(|mut s| { s["league"] = league.into(); s }).collect();
    all.extend(had);
    all.truncate(4000);
    all
}

fn sales_of(v: &serde_json::Value) -> Vec<serde_json::Value> {
    v["result"].as_array().into_iter().flatten().filter_map(|r| {
        let (it, p) = (&r["item"], &r["price"]);
        let base = it["baseType"].as_str().or(it["typeLine"].as_str()).unwrap_or("");
        let name = it["name"].as_str().filter(|n| !n.is_empty()).or(it["typeLine"].as_str()).unwrap_or(base);
        Some(serde_json::json!({ "id": r["item_id"].as_str()?, "name": name, "base": base, "type": it["typeLine"].as_str().unwrap_or(base),
            "n": p["amount"].as_f64()?, "cur": p["currency"].as_str()?, "at": r["time"].as_str()?,
            "icon": it["icon"].as_str(), "rarity": it["rarity"].as_str(),
            // As the game writes it, rolls with their ranges, for the sales log's card. Empty when the site sent no modifiers.
            "text": if ["explicitMods", "implicitMods"].iter().any(|k| it[*k].as_array().is_some_and(|a| !a.is_empty())) { trade_buy::ranged_text(it) } else { String::new() } }))
    }).collect()
}
#[test]
fn sales_as_the_site_sends_them() {
    // His Goldrim (23 Dec 2026).
    let v = serde_json::json!({ "result": [
        { "item_id": "a1", "time": "2026-12-23T00:39:05+00:00", "price": { "amount": 15, "currency": "exalted" },
          "item": { "name": "Goldrim", "typeLine": "Felt Cap", "baseType": "Felt Cap", "rarity": "Unique",
            "explicitMods": [ { "description": "+34% to all [ElementalResistances|Elemental Resistances]", "mods": [{ "magnitudes": [{ "min": "25", "max": "40" }] }] } ] } },
        { "item_id": "a2", "time": "2026-12-19T00:00:00+00:00", "price": { "amount": 2, "currency": "chaos" },
          "item": { "name": "", "typeLine": "Heavy Belt", "baseType": "Heavy Belt" } },
        { "item_id": "a3", "time": "2026-12-19T00:00:00+00:00", "item": {} } ] });
    let s = sales_of(&v);
    assert_eq!(s.len(), 2);
    assert_eq!((s[0]["name"].as_str(), s[0]["n"].as_f64(), s[0]["cur"].as_str()), (Some("Goldrim"), Some(15.0), Some("exalted")));
    assert_eq!((s[1]["name"].as_str(), s[1]["text"].as_str()), (Some("Heavy Belt"), Some("")));
    assert_eq!(s[0]["rarity"], "Unique");
    assert!(s[0]["text"].as_str().unwrap().contains("+34(25-40)% to all Elemental Resistances"), "{}", s[0]["text"]);
    let kept = more_sales(more_sales(vec![], &s[1..], "L"), &s, "L");
    assert_eq!(kept.iter().map(|x| (x["id"].as_str().unwrap(), x["league"].as_str().unwrap())).collect::<Vec<_>>(), [("a1", "L"), ("a2", "L")]);
    // Only what has modifiers, is new enough and has no price yet is held to the market.
    let now = trade_helper::iso_secs("2026-12-23T12:00:00+00:00").unwrap();
    assert_eq!(to_price(&kept, "L", now).len(), 1);
    assert_eq!((to_price(&kept, "Other", now).len(), to_price(&kept, "L", now + 4 * 86_400).len()), (0, 0));
    let mut priced = kept.clone();
    priced[0]["worth"] = serde_json::json!({ "ex": 15.0 });
    assert!(to_price(&priced, "L", now).is_empty());
    // Seen again: its price stays.
    assert_eq!(more_sales(priced, &s, "L")[0]["worth"]["ex"], 15.0);
}

#[test]
fn a_sold_unique_goes_by_its_numbers() {
    let f = |v: f64, junk| filter_core::trade::StatFilter { value: v, min: Some(v - 2.0), junk, ..Default::default() };
    let of = |head: &str| { let mut s = filter_core::trade::setup(head, &Default::default()).unwrap(); s.filters = vec![f(27.0, false), f(9.0, true)]; rolls_without_ranges(&mut s); s.filters.iter().map(|f| f.enabled.then_some(f.min.unwrap())).collect::<Vec<_>>() };
    assert_eq!(of("Rarity: Unique\nGoldrim\nFelt Cap\n--------\nItem Level: 20"), [Some(27.0), None]);
    assert_eq!(of("Rarity: Rare\nDoom Loop\nFelt Cap\n--------\nItem Level: 20"), [None, None]);
    assert_eq!(of("Rarity: Unique\nUndying Hate\nTimeless Jewel\n--------\nItem Level: 20"), [None, None]);
}

/// Dev check: SALES=<sales_poe2.json> says which rolls each real sale would be searched by.
#[test]
#[ignore]
fn real_sales_searched_by() {
    let Ok(f) = std::env::var("SALES") else { return };
    let f = std::path::PathBuf::from(f);
    let index = trade_api::stats(f.parent().unwrap(), true).unwrap();
    for s in filter_core::keep::load::<Vec<serde_json::Value>>(&f).unwrap() {
        let by = filter_core::trade::setup(s["text"].as_str().unwrap(), &index).map(|mut t| { rolls_without_ranges(&mut t); t }).map(|t| t.filters.iter().filter(|f| f.enabled).map(|f| f.label.clone()).collect::<Vec<_>>());
        println!("{} {} | {} {}: {by:?}", s["name"], s["base"], s["n"], s["cur"]);
    }
}

fn ninja_price(app: &AppHandle, item: &Item) -> Option<(f64, String)> {
    let state = app.state::<AppState>();
    let game = active_game(&state);
    let prices = state.prices.lock().unwrap();
    let f = prices.get(&game)?;
    // Conqueror and Elder guardian maps have poe.ninja prices of their own ("Drox Map (Tier 16)"; 26 Nov: his Drox map
    // showed the plain T16's 2c).
    let special = item.occupied_by.as_ref().filter(|_| item.item_class == "Maps")
        .and_then(|who| price_of(f, None, &format!("{who} {}", item.base_type), ""));
    special.or_else(|| price_of(f, item.name.as_deref(), &item.base_type, &item.rarity)).map(|v| (v * chaos_per_unit(f), "chaos".into()))
}

/// Ctrl+D: copies the hovered item (advanced copy: mod tiers too) and opens the price window.
fn price_check(app: AppHandle) {
    thread::spawn(move || {
        // The price window from the last Ctrl+D (or F2, F6…) may have focus: give it back to the game and price
        // what's under the mouse, so you can check one item after another (like Awakened).
        if !game_back_in_front(&app) { return; }
        let before = app.clipboard().read_text().unwrap_or_default();
        let _ = app.clipboard().write_text(String::new());
        send_ctrl_alt_c();
        let mut text = String::new();
        for _ in 0..10 {
            thread::sleep(Duration::from_millis(30));
            text = app.clipboard().read_text().unwrap_or_default();
            if !text.is_empty() { break; }
        }
        let _ = app.clipboard().write_text(before);
        runeshape_app::note_copy(&text);
        // A Mercenary is here (its strip is up): its items and gems go to the Mercenary window.
        if merc_app::take_copy(&app, &text) { return; }
        let (_, league) = trade_league(&app);
        let payload = if !text.is_empty() {
            text_payload(&app, &text)
        } else {
            // On the ground the game won't copy: read the label for its name.
            match read_from_ground(&app) {
                Ok(p) => {
                    let item = p.item;
                    let category = filter_core::trade::category(&item.item_class).map(|c| if item.base_type.ends_with("Cluster Jewel") { "jewel.cluster" } else { c }).map(String::from);
                    let s = filter_core::trade::TradeSetup { item: item.clone(), filters: vec![], base_only: true, ilvl_min: None, ilvl_max: None,
                        links_min: None, gem_level: None, unknown: vec![], unknown_kinds: vec![], category, raw: String::new(), misc: vec![], base: String::new(), base_item: None, affix_max: None, corrupted: None, buyout: None, req_level: None, req_max: None };
                    PriceCheck { ninja: ninja_price(&app, &item), setup: Some(s), league, from_ground: true, error: None, bulk: None, map: None, divine: None, compare: vec![], instant_all: false, trend: None, sold: None, listed: None, ninja_high: None, challenges: vec![] }
                }
                Err(e) => PriceCheck { setup: None, ninja: None, league, from_ground: true, error: Some(e), bulk: None, map: None, divine: None, compare: vec![], instant_all: false, trend: None, sold: None, listed: None, ninja_high: None, challenges: vec![] },
            }
        };
        show_price(&app, payload, &text, true);
    });
}

/// An item's copied text -> what the price window shows (stats picked, poe.ninja price).
fn text_payload(app: &AppHandle, text: &str) -> PriceCheck {
    let (poe2, league) = trade_league(app);
    let state = app.state::<AppState>();
    let none = |league: String, error: String| PriceCheck { setup: None, ninja: None, league, from_ground: false, error: Some(error), bulk: None,
        map: None, divine: None, compare: vec![], instant_all: false, trend: None, sold: None, listed: None, ninja_high: None, challenges: vec![] };
    match trade_api::stats(&state.data_dir, poe2) {
        Ok(index) => match filter_core::trade::setup(text, &index) {
            Some(s) => PriceCheck { ninja: ninja_price(app, &s.item), setup: Some(s), league, from_ground: false, error: None, bulk: None, map: None, divine: None, compare: vec![], instant_all: false, trend: None, sold: None, listed: None, ninja_high: None, challenges: vec![] },
            // The game copied no item (the pointer was on an empty slot, a ground label or a window): say what to do.
            None => none(league, "No item was copied: hold the mouse over the item itself (in your stash or inventory) and press the key again".into()),
        },
        Err(e) => match filter_core::trade::setup(text, &Default::default()) {
            Some(s) => PriceCheck { ninja: ninja_price(app, &s.item), setup: Some(s), league, from_ground: false,
                error: Some(format!("Stat list unavailable, searching by name only ({e})")), bulk: None, map: None, divine: None, compare: vec![], instant_all: false, trend: None, sold: None, listed: None, ninja_high: None, challenges: vec![] },
            None => none(league, e),
        },
    }
}

/// "Price" on an item or gem in the build window / My build: the price window for it, like Ctrl+D in game.
#[tauri::command]
fn price_build_item(app: AppHandle, text: Option<String>, gem: Option<filter_core::pob::Gem>) {
    let Some(text) = text.filter(|t| !t.is_empty()).or_else(|| gem.as_ref().map(filter_core::pob::gem_copy)) else { return };
    thread::spawn(move || {
        let payload = text_payload(&app, &text);
        // It's your own build's item: no "compared with your build" box.
        show_price(&app, payload, &text, false);
    });
}

#[derive(Serialize)]
struct BuyResult {
    /// For sale right now.
    total: u64,
    /// Mods the search asks for (shown as "N for sale" under the button).
    of: usize,
    need: usize,
    /// Only items you can wear at this level (the stage's level, from its name).
    level: Option<u32>,
    /// None could be worn at that level, so the search shows any level.
    any_level: bool,
    /// The level this base (or unique) needs, when it's above the stage's: the guide's pick can't be worn then.
    base_level: Option<u32>,
    /// The base searched for instead (same kind, wearable at the stage's level), when the guide's needs more.
    swapped: Option<String>,
}

/// "Buy" on an item in your build: a trade search for that base with every mod it has (no numbers, like
/// PoEStash's build links), opened in your browser.
#[tauri::command(async)]
fn buy_build_item(app: AppHandle, text: String, stage: Option<String>) -> Result<BuyResult, String> {
    let (poe2, league) = trade_league(&app);
    let dir = app.state::<AppState>().data_dir.clone();
    let index = trade_api::stats(&dir, poe2).unwrap_or_default();
    let (mut q, mut of) = filter_core::trade::buy_query(&text, &index).ok_or("Couldn't read that item")?;
    // A stage named for a level ("Swap at Merciless Lab (level 68-90)"): only what you can wear then.
    let level = stage.as_deref().and_then(filter_core::buildcheck::title_level);
    // Already past the stage's start (level 75 in a 68-90 stage): what you can wear now counts.
    let level = level.map(|l| play_app::char_level().filter(|c| *c > l).unwrap_or(l));
    // The base itself needs a higher level (his level 68 stage's Torturer's Mask needs 84). A rare or magic item:
    // the same mods on the best base of the same kind that fits (Deicide Mask). A unique can't change base, so
    // the search isn't narrowed and the note says why.
    let item = filter_core::item::parse_item(&text);
    let need = item.as_ref().map(|i| filter_core::buildcheck::wear_level(&i.base_type, &i.rarity, i.name.as_deref().unwrap_or(""))).unwrap_or(0);
    let base_level = level.filter(|l| need > *l).map(|_| need);
    let swapped = match (&item, level, base_level) {
        (Some(i), Some(l), Some(_)) if !i.rarity.eq_ignore_ascii_case("unique") => filter_core::buildcheck::wearable_base(&i.base_type, l),
        _ => None,
    };
    if let Some(b) = &swapped { of = filter_core::trade::swap_base(&mut q, b); }
    if let Ok(t) = trade_api::item_types(&dir, poe2) { t.fix_query(&mut q); }
    let level = level.filter(|_| base_level.is_none() || swapped.is_some());
    let any = q.clone();
    if let Some(l) = level { filter_core::trade::max_level(&mut q, l); }
    let (mut id, _, mut total) = trade_api::search(poe2, &league, &q)?;
    let of0 = of;
    let (mut of, mut need) = (of, of);
    // Nobody sells one with every mod: ask for fewer of the mods that vary ("any 2 of 3 notables"), keeping what
    // makes the item (a cluster's passives and enchant, a seed). At most three more searches.
    if total == 0 {
        for k in 1..=3 {
            let Some((q2, n, k_need)) = filter_core::trade::buy_loosen(&q, k) else { break };
            let Ok((id2, _, t2)) = trade_api::search(poe2, &league, &q2) else { break };
            id = id2;
            (of, need, total) = (n, k_need, t2);
            if t2 > 0 { break; }
        }
    }
    // Nothing you can wear yet: show every level, and say so.
    let mut any_level = false;
    if total == 0 && level.is_some() {
        if let Ok((id2, _, t2)) = trade_api::search(poe2, &league, &any) {
            if t2 > 0 { (id, total, of, need, any_level) = (id2, t2, of0, of0, true); }
        }
    }
    open_url(trade_api::site_url(poe2, &league, &id), None, None)?;
    Ok(BuyResult { total, of, need, level, any_level, base_level, swapped })
}

/// The unique price steps leave out bases the game's filter doesn't know (24 Dec): livePrices.ts asks before switching
/// them back on, as an older app would write a filter that won't load.
#[tauri::command]
fn unique_steps_safe() -> bool { true }

/// A click on a guide's rare in My build: its plain base with the mods the guide lists (four of them, then fewer while
/// nothing is for sale), opened on the trade site. False when there's nothing to ask for or the site didn't answer, so
/// the page opens a plain search instead.
#[tauri::command(async)]
fn buy_guide_gear(app: AppHandle, slot: String, base: String, mods: Vec<String>, icon: Option<String>, poe2: bool) -> Result<bool, String> {
    let (now2, league) = trade_league(&app);
    if now2 != poe2 { return Ok(false); }
    let index = trade_api::stats(&app.state::<AppState>().data_dir, poe2).unwrap_or_default();
    let mut found = None;
    for (q, _, _) in filter_core::trade::guide_queries(&slot, &base, &mods, &index) {
        let Ok((id, _, total)) = trade_api::search(poe2, &league, &q) else { break };
        found = Some(id);
        if total > 0 { break; }
    }
    let Some(id) = found else { return Ok(false) };
    open_url(trade_api::site_url(poe2, &league, &id), Some(base), icon)?;
    Ok(true)
}

#[derive(Serialize)]
struct MercBuyResult {
    total: u64, need: usize, greater: bool, skill: String, supports: Vec<String>,
    /// Warrants read one by one: the wanted supports really sit on the main skill (cheapest first).
    good: Vec<filter_core::merc::CheckedWarrant>,
    /// How many listings were read.
    looked: usize,
    /// The whole search on the trade site, for "open them all anyway".
    all_url: String,
    /// The search, for a seller's own Buy link.
    query: serde_json::Value,
}

/// "Buy" on a Mercenary stage of your build: instant-buyout Mercenary Warrants with its main attack and all its supports
/// as Greater (Tier 3), cheapest first. With none for sale: one Greater support fewer (down to two), then any tier.
/// The trade site can't tell which skill a support is on, so the cheapest 40 are read one by one and only the ones with
/// the supports on the main skill are kept (3 Dec, he asked). Nothing opens: the app lists them, each with its own Buy.
#[tauri::command(async)]
fn buy_build_merc(app: AppHandle, groups: Vec<filter_core::pob::Group>) -> Result<MercBuyResult, String> {
    let (poe2, league) = trade_league(&app);
    let dir = app.state::<AppState>().data_dir.clone();
    let index = trade_api::stats(&dir, poe2).unwrap_or_default();
    let n = filter_core::merc::from_build(&groups, &index, usize::MAX, false).ok_or("No Mercenary skill in this stage")?.supports.len();
    let tries: Vec<(bool, usize)> = (2..=n).rev().map(|k| (true, k)).chain((1..=n.max(1)).rev().map(|k| (false, k))).collect();
    let mut first: Option<MercBuyResult> = None;
    let mut read_tries = 0;
    for (greater, need) in tries {
        let w = filter_core::merc::from_build(&groups, &index, need, greater).ok_or("No Mercenary skill in this stage")?;
        let (id, ids, total) = trade_api::search(poe2, &league, &w.query)?;
        if total == 0 { continue; }
        let need = need.min(n);
        let mut good = vec![];
        let mut looked = 0;
        for chunk in ids.chunks(10).take(4) {
            let v = trade_api::fetch(poe2, chunk, &id)?;
            for l in v["result"].as_array().into_iter().flatten() {
                looked += 1;
                if let Some(c) = filter_core::merc::check_listing(l, &w.skill, &w.supports, greater) {
                    if c.on_main >= need.min(w.supports.len()) { good.push(c); }
                }
            }
        }
        let r = MercBuyResult { total, need, greater, skill: w.skill, supports: w.supports, good, looked,
            all_url: trade_api::site_url(poe2, &league, &id), query: w.query };
        if !r.good.is_empty() { return Ok(r); }
        if first.is_none() { first = Some(r); }
        // Each try is a search and four reads: stop after three.
        read_tries += 1;
        if read_tries >= 3 { break; }
    }
    first.ok_or_else(|| "No Mercenary Warrant like this is for sale".to_string())
}

/// Buy on one checked warrant: the same search, only that seller's warrants, opened on the trade site.
#[tauri::command(async)]
fn buy_merc_from(app: AppHandle, query: serde_json::Value, seller: String) -> Result<(), String> {
    let (poe2, league) = trade_league(&app);
    let (id, _, _) = trade_api::search(poe2, &league, &filter_core::merc::for_seller(&query, &seller))?;
    open_url(trade_api::site_url(poe2, &league, &id), None, None)
}

/// "Buy" on a Wickerman body part the guide asks for: that part and version, instant buyout, cheapest first.
#[tauri::command(async)]
fn buy_wicker_part(app: AppHandle, query: serde_json::Value) -> Result<u64, String> {
    let (poe2, league) = trade_league(&app);
    let (id, _, total) = trade_api::search(poe2, &league, &query)?;
    open_url(trade_api::site_url(poe2, &league, &id), None, None)?;
    Ok(total)
}

/// "Price" on a Mercenary stage: the price window's warrant search, where the supports can be ticked.
#[tauri::command]
fn price_build_merc(app: AppHandle, groups: Vec<filter_core::pob::Group>) {
    thread::spawn(move || {
        let (poe2, _) = trade_league(&app);
        let index = trade_api::stats(&app.state::<AppState>().data_dir, poe2).unwrap_or_default();
        let Some(w) = filter_core::merc::from_build(&groups, &index, usize::MAX, true) else { return };
        let payload = text_payload(&app, &w.text);
        show_price(&app, payload, &w.text, false);
    });
}

#[derive(Serialize)]
struct BaseResult { total: u64, ilvl: u32, notables: Vec<(String, u32)> }

/// "Buy base" on a cluster jewel in your build: the base to craft it on (same passives and enchant, the item level
/// its notables need), cheapest first, opened in your browser.
#[tauri::command(async)]
fn buy_base_item(app: AppHandle, text: String) -> Result<BaseResult, String> {
    let (poe2, league) = trade_league(&app);
    let dir = app.state::<AppState>().data_dir.clone();
    let index = trade_api::stats(&dir, poe2).unwrap_or_default();
    let (mut q, ilvl, notables) = filter_core::trade::cluster_base_query(&text, &index).ok_or("Only cluster jewels have a base to buy here")?;
    if let Ok(t) = trade_api::item_types(&dir, poe2) { t.fix_query(&mut q); }
    let (id, _, total) = trade_api::search(poe2, &league, &q)?;
    open_url(trade_api::site_url(poe2, &league, &id), None, None)?;
    Ok(BaseResult { total, ilvl, notables })
}

/// Fills in the rest (divine rate, build comparison, map check, bulk) and shows the price window.
fn show_price(app: &AppHandle, payload: PriceCheck, text: &str, compare: bool) {
    let (poe2, _) = trade_league(app);
    let state = app.state::<AppState>();
    let text = text.to_string();
    let mut payload = payload;
    payload.divine = currency_rates(app).get("divine").copied();
    // A unique with versions (Voices, Bubonic Trail): the copied text says which one this is.
    if let Some(n) = payload.setup.as_ref().filter(|s| s.item.rarity == "Unique").and_then(|s| s.item.name.clone()) {
        let base = payload.setup.as_ref().map(|s| s.item.base_type.clone()).unwrap_or_default();
        let game = active_game(&state);
        let prices = state.prices.lock().unwrap();
        if let Some((f, u)) = prices.get(&game).and_then(|f| filter_core::prices::unique_price(f, &n, &base, Some(&text)).map(|u| (f, u))) {
            let k = chaos_per_unit(f);
            payload.ninja = Some((u.value * k, "chaos".into()));
            payload.ninja_high = u.high.map(|h| h * k);
        }
    }
    if let Some(it) = payload.setup.as_ref().map(|s| &s.item) {
        let game = active_game(&state);
        payload.trend = state.prices.lock().unwrap().get(&game)
            .and_then(|f| filter_core::prices::trend_of(f, it.name.as_deref(), &it.base_type, &it.rarity));
        if it.rarity != "Unique" {
            payload.sold = state.prices.lock().unwrap().get(&game)
                .and_then(|f| f.items.iter().find(|p| p.name == it.base_type && p.volume.is_some()).and_then(|p| p.sold())
                    .or_else(|| (it.item_class == "Divination Cards" && filter_core::prices::unsold_card(f, &it.base_type)).then_some(0.0)));
            payload.listed = state.prices.lock().unwrap().get(&game).and_then(|f| filter_core::prices::thin_listed(f, &it.base_type));
        }
    }
    payload.instant_all = state.store.lock().unwrap().settings.price_instant_all;
    // "Is this an upgrade?" against your PoB build's gear in that slot.
    if !state.store.lock().unwrap().settings.price_rolls {
        if let Some(s) = payload.setup.as_mut() { for f in &mut s.filters { f.roll = None; f.range = None; } }
    }
    if compare && !payload.from_ground && state.store.lock().unwrap().settings.price_compare {
        if let (Some(setup), Some(pob)) = (payload.setup.as_ref(), pob_load(&state)) {
            if let Some(stage) = pob.build.stages.get(pob.stage) {
                let lines: Vec<String> = filter_core::trade::mods(&text).into_iter().map(|m| m.text).collect();
                payload.compare = filter_core::compare::compare(&lines, &setup.item.item_class, &stage.gear);
            }
        }
    }
    if let Some(it) = payload.setup.as_ref().map(|s| s.item.clone()) {
        let invitation = filter_core::maps::runs_like_map(&it.item_class, &it.base_type);
        if (filter_core::maps::is_map(&it.item_class) || invitation) && !payload.from_ground {
            // One list of mods you can't run: the Maps page's ticks (which start from the map check list).
            let (mods, _) = map_mods(&state);
            let s = state.store.lock().unwrap().settings.clone();
            // PoE 2 waystones (11 Dec): the waystone mods ticked Avoid on the Stash searches page, not PoE 1's map list.
            payload.map = Some(if it.item_class == "Waystones" {
                let ws = filter_core::poe2search::as_map_mods(&poe2_lists(&state).waystone);
                filter_core::maps::map_info_bad(&text, &ws, &s.poe2_searches.waystone.avoid)
            } else if mods.is_empty() {
                filter_core::maps::map_info(&text, s.map_avoid.as_deref())
            } else {
                let bad = s.map_tool.bad.clone().unwrap_or_else(|| filter_core::mapregex::default_bad(&mods, s.map_avoid.as_deref()));
                filter_core::maps::map_info_bad(&text, &mods, &bad)
            });
            // Kirac's invitations can't be sold: the trade site doesn't list them.
            if invitation {
                let sells = trade_api::item_types(&state.data_dir, poe2).map(|t| t.sells(&it.base_type)).unwrap_or(true);
                if let Some(m) = payload.map.as_mut() { m.no_sale = !sells; }
            }
            // The map tracker shows these mods on the next map you open.
            if let Some(m) = payload.map.as_ref() {
                // Name and base both: a unique map's area is its name, any other map's area is in its base.
                let names = format!("{} {}", it.name.as_deref().unwrap_or(""), it.base_type);
                play_app::note_map_check(&names, m.mods.iter().map(|x| x.text.clone()).collect());
                if !invitation {
                    // Always remembered (the tracker and the read after the map use it); shown only when switched on.
                    let hits = challenges_app::for_map(&app, &it, m, &text);
                    if state.store.lock().unwrap().settings.price_challenges { payload.challenges = hits; }
                }
            }
        }
    }
    if let Some(it) = payload.setup.as_ref().map(|s| s.item.clone()) {
        if !matches!(it.rarity.as_str(), "Rare" | "Magic" | "Unique") && filter_core::trade::category(&it.item_class).is_none() {
            payload.bulk = trade_api::statics(&state.data_dir, poe2).ok().and_then(|st| st.id(&it.base_type));
        }
    }
    if let Some(w) = app.get_webview_window("trade") {
        place_beside_panel(&w);
        if let Some(s) = payload.setup.as_ref() { save_sample(&state.data_dir, &s.item, "", &payload); }
        let _ = w.emit("price-check", payload);
        show_trade_quietly(&w);
    }
}

/// Shows the price window without taking the keyboard from the game (7 Dec: "when we've price checked something ... all
/// our other keys and clicking away doesn't do anything because that closes our window", and Ctrl+click to stash took
/// two clicks). The game keeps focus; `start_trade_closer` closes the window when you click outside it or press Escape.
/// Click into the window (to change a search) and it takes focus as before, closing on blur.
fn show_trade_quietly(w: &tauri::WebviewWindow) {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
        if let Ok(h) = w.hwnd() { unsafe { let _ = ShowWindow(HWND(h.0 as _), SW_SHOWNOACTIVATE); } }
        let _ = w.set_always_on_top(true);
    }
    #[cfg(not(windows))]
    { let _ = w.show(); let _ = w.set_focus(); }
}

/// Hides the price window. It's shown behind Tauri's back (`show_trade_quietly`), so Tauri thinks it's already hidden
/// and its own hide() does nothing (7 Dec: the window stayed up for good): hide it through Windows too.
fn hide_trade(w: &tauri::WebviewWindow) {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
        if let Ok(h) = w.hwnd() { unsafe { let _ = ShowWindow(HWND(h.0 as _), SW_HIDE); } }
    }
    let _ = w.hide();
}

/// While the price window is up without focus: a click outside it (the click still reaches the game) or Escape closes it.
#[cfg(windows)]
fn start_trade_closer(app: AppHandle) {
    use windows::Win32::Foundation::{HWND, POINT};
    use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetForegroundWindow, IsWindowVisible};
    const VK_LBUTTON: i32 = 0x01; const VK_RBUTTON: i32 = 0x02; const VK_ESCAPE: i32 = 0x1B;
    thread::spawn(move || {
        let mut was_down = true; // ignore a button already held when the window came up
        loop {
            thread::sleep(Duration::from_millis(30));
            let Some(w) = app.get_webview_window("trade") else { continue };
            // Asked of Windows itself: the window's own "focused" flag can stay on after it was hidden while focused
            // (7 Dec: the price window then never closed).
            let Ok(h) = w.hwnd() else { continue };
            let hwnd = HWND(h.0 as _);
            let (visible, front) = unsafe { (IsWindowVisible(hwnd).as_bool(), GetForegroundWindow() == hwnd) };
            if !visible || front { was_down = true; continue; }
            if key_held(VK_ESCAPE) { hide_trade(&w); continue; }
            let down = key_held(VK_LBUTTON) || key_held(VK_RBUTTON);
            if down && !was_down {
                let mut p = POINT::default();
                let inside = unsafe { GetCursorPos(&mut p) }.is_ok() && match (w.outer_position(), w.outer_size()) {
                    (Ok(o), Ok(sz)) => p.x >= o.x && p.x < o.x + sz.width as i32 && p.y >= o.y && p.y < o.y + sz.height as i32,
                    _ => true,
                };
                // Refresh or dragging the pinned price beside it isn't clicking away.
                if !inside && !pin_app::covers(&app, p.x, p.y) { hide_trade(&w); }
            }
            was_down = down;
        }
    });
}
#[cfg(not(windows))]
fn start_trade_closer(_app: AppHandle) {}

#[derive(Serialize, Clone)]
struct TradeResult {
    listings: Vec<filter_core::trade::Listing>,
    /// Ten more, spread over the dearer ones, when most of the cheapest were listed minutes ago (`just_listed`).
    further: Vec<filter_core::trade::Listing>,
    /// The cheapest were priced in odd orbs, so these are the exalted and divine ones (`main_money`): the cheapest left out.
    odd: Option<filter_core::trade::Listing>,
    /// Vessels: (how many of the listings have all of yours' unique monsters, how many were looked at).
    same: Option<(usize, usize)>,
    /// (lowest, typical) in chaos.
    summary: Option<(f64, f64)>,
    total: u64,
    url: String,
    /// What a Divine Orb is worth in chaos, for showing prices in divines.
    divine: Option<f64>,
    /// Instant buyout found nothing, so this is instant buyout and in-person sellers (a new league's first hours:
    /// 12 Dec, PoE 2 1.0 launch, no one had an instant-buyout tab yet, so every price check said "none listed").
    widened: bool,
    /// The very same search ran this many seconds ago: these are its prices, no search used (22 Dec).
    cached: Option<u64>,
}

/// The last price searches and what they found, kept five minutes: checking the same thing again (or a second copy of
/// it) uses none of the trade site's allowance.
static SEARCHED: Mutex<Vec<(String, std::time::Instant, TradeResult)>> = Mutex::new(Vec::new());
const SEARCH_KEPT: Duration = Duration::from_secs(300);

fn searched_before(key: &str) -> Option<TradeResult> {
    let mut s = SEARCHED.lock().unwrap();
    s.retain(|x| x.1.elapsed() < SEARCH_KEPT);
    s.iter().find(|x| x.0 == key).map(|x| TradeResult { cached: Some(x.1.elapsed().as_secs()), ..x.2.clone() })
}

fn keep_search(key: String, r: &TradeResult) {
    let mut s = SEARCHED.lock().unwrap();
    s.retain(|x| x.0 != key && x.1.elapsed() < SEARCH_KEPT);
    if s.len() >= 40 { s.remove(0); }
    s.push((key, std::time::Instant::now(), r.clone()));
}

/// Chaos value of each trade currency, from the latest poe.ninja prices.
fn currency_rates(app: &AppHandle) -> std::collections::HashMap<String, f64> {
    let state = app.state::<AppState>();
    let game = active_game(&state);
    let prices = state.prices.lock().unwrap();
    let f = prices.get(&game);
    let k = f.map_or(1.0, chaos_per_unit);
    filter_core::trade::rates(|name| f.and_then(|f| price_of(f, None, name, "Currency")).map(|v| v * k))
}

#[derive(Serialize)]
struct MoneyUnit { small: &'static str, per_chaos: f64 }

/// What prices are shown in under a divine (7 Dec, he picked mock-up A): chaos in PoE 1, exalted in PoE 2 (a PoE 2
/// Chaos Orb is ~90 exalted). Money stays counted in chaos everywhere; pages turn it into this to show it.
/// `per_chaos`: how many of it one chaos is.
#[tauri::command]
fn money_unit(app: AppHandle) -> MoneyUnit {
    let (poe2, _) = trade_league(&app);
    match currency_rates(&app).get("exalted").copied().filter(|c| poe2 && *c > 0.0) {
        Some(c) => MoneyUnit { small: "exalted", per_chaos: 1.0 / c },
        None => MoneyUnit { small: "chaos", per_chaos: 1.0 },
    }
}

/// The trade site search for a price window setup (with transfigured gems' search names).
fn trade_query(app: &AppHandle, poe2: bool, setup: &filter_core::trade::TradeSetup) -> serde_json::Value {
    let mut q = filter_core::trade::query(setup);
    // Instant buyout only (the default): prices you can actually buy at, no whisper-and-wait sellers.
    // The price window's "Instant buyout only" chip can switch it for one search; otherwise your Settings choice (on).
    let buyout = setup.buyout.unwrap_or_else(|| app.state::<AppState>().store.lock().unwrap().settings.price_buyout_only);
    if buyout { q["query"]["status"]["option"] = serde_json::json!("securable"); }
    if let Ok(types) = trade_api::item_types(&app.state::<AppState>().data_dir, poe2) { types.fix_query(&mut q); }
    q
}

/// When you last price checked by hand: live searches wait so yours go first.
static LAST_MANUAL: Mutex<Option<std::time::Instant>> = Mutex::new(None);

/// Everything the price window's search asks for besides the ticked stats, in plain words ("Instant buyout only",
/// "Base: Two-Toned Boots", "Not corrupted"…): the "hidden filters" list. No network.
#[tauri::command]
fn trade_hidden(app: AppHandle, setup: filter_core::trade::TradeSetup) -> Vec<String> {
    let (poe2, _) = trade_league(&app);
    filter_core::trade::describe(&trade_query(&app, poe2, &setup))
}

/// Runs the price search on the trade site (from the price window). The same search again within five minutes gives
/// the prices it found then, unless `fresh`.
#[tauri::command(async)]
fn trade_search(app: AppHandle, setup: filter_core::trade::TradeSetup, fresh: Option<bool>) -> Result<TradeResult, String> {
    let (poe2, league) = trade_league(&app);
    let uniques = filter_core::trade::vessel(&setup.raw).map(|v| v.0).unwrap_or_default();
    let key = format!("{poe2}|{league}|{}|{}|{uniques:?}", setup.buyout.is_none(), trade_query(&app, poe2, &setup));
    let mut r = match searched_before(&key).filter(|_| !fresh.unwrap_or(false)) {
        Some(r) => r,
        None => {
            let r = search_trade(&app, poe2, &league, &setup, &uniques)?;
            keep_search(key, &r);
            r
        }
    };
    // For this window's stats, in its order: the same search can come from a window that lists them differently.
    for l in &mut r.listings { l.rolls = setup.filters.iter().map(|f| filter_core::trade_rules::roll_of(f, l)).collect(); }
    // Copied in the Ritual window: its price tag there takes this price.
    if let Some((_, typical)) = r.summary {
        runeshape_app::checked_price(&app, &setup.raw, setup.item.name.as_deref().unwrap_or(&setup.item.base_type), typical);
    }
    save_sample(&app.state::<AppState>().data_dir, &setup.item, ".result", &r);
    Ok(r)
}

/// How long ago it was listed, in seconds.
fn listed_ago(l: &filter_core::trade::Listing) -> Option<i64> {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    trade_helper::iso_secs(&l.indexed).map(|t| now - t)
}

/// Listed in the last quarter of an hour: no one has had time to buy it, so its price isn't proven yet.
fn just_listed(l: &filter_core::trade::Listing) -> bool { listed_ago(l).is_some_and(|s| s < 15 * 60) }

/// Ten dearer listings, spread out, when half of the cheapest were only just listed (see `search_trade`).
fn further_up(poe2: bool, ids: &[String], id: &str, listings: &[filter_core::trade::Listing], rates: &std::collections::HashMap<String, f64>) -> Vec<filter_core::trade::Listing> {
    if listings.iter().filter(|l| just_listed(l)).count() * 2 < listings.len() { return vec![]; }
    ten_dearer(poe2, ids, id, rates)
}
fn ten_dearer(poe2: bool, ids: &[String], id: &str, rates: &std::collections::HashMap<String, f64>) -> Vec<filter_core::trade::Listing> {
    if ids.len() < 30 { return vec![]; }
    let pick: Vec<String> = (0..10).map(|i| ids[12 + i * (ids.len() - 13) / 9].clone()).collect();
    trade_api::fetch(poe2, &pick, id).map(|v| filter_core::trade::listings(&v, rates)).unwrap_or_default()
}

/// Priced in an orb few people pay with (PoE 2: anything but exalted, chaos and divine).
fn odd_money(l: &filter_core::trade::Listing) -> bool { !matches!(l.currency.as_str(), "exalted" | "chaos" | "divine") }

/// Most of these ask odd orbs and are gone within hours: a pile at the bottom that says little about the price. One that
/// just stays there (a unique nobody wants at 1 alchemy, for days) is the price.
fn odd_and_quick(ls: &[filter_core::trade::Listing]) -> bool {
    let ages: Vec<i64> = ls.iter().filter(|l| odd_money(l)).filter_map(listed_ago).collect();
    ages.len() >= 5 && ages.len() * 2 >= ls.len()
        && ages.iter().filter(|s| **s < 3 * 3600).count() * 5 >= ages.len() * 4
}

/// What sellers ask in exalted and divine, when the cheapest ask odd orbs and those go fast (27 Dec 2026, his white belts:
/// "I put them up for 25 exalt ... they instantly sold"). Over a hundred Utility Belts asked 6 to 10 alchemy (7 to 12 ex), all
/// under an hour old, so that's all a search saw; the cheapest in exalted asked 24. An instant buyout takes the very orb it
/// asks, and he lists in exalted, so those are who he's up against. One more search, only for such an item.
///
/// Also when the site finds over 10,000: it sorts only 10,000 of them, any, so its cheapest isn't the cheapest (that day: white
/// Utility Belts "from 33 ex", while the same search for item level 76-81 had them from 6 alchemy). Only exalted and divine
/// is few enough again.
struct MainMoney { id: String, ids: Vec<String>, total: u64, listings: Vec<filter_core::trade::Listing>, odd: Option<filter_core::trade::Listing> }
const TOO_MANY: u64 = 10_000;
#[allow(clippy::too_many_arguments)]
fn main_money(poe2: bool, league: &str, q: &serde_json::Value, id: &str, ids: &[String], total: u64, listings: &[filter_core::trade::Listing],
    further: &[filter_core::trade::Listing], rates: &std::collections::HashMap<String, f64>) -> Result<Option<MainMoney>, String> {
    // Fewer than thirty listed: too few to call a pile, and the ones in odd orbs are part of a thin market.
    if !poe2 || ids.len() < 30 { return Ok(None); }
    if total < TOO_MANY {
        if !odd_and_quick(listings) { return Ok(None); }
        // Up the pile too: ones that stood for days show up there.
        let up = if further.is_empty() { ten_dearer(poe2, ids, id, rates) } else { further.to_vec() };
        if up.is_empty() || !odd_and_quick(&listings.iter().chain(&up).cloned().collect::<Vec<_>>()) { return Ok(None); }
    }
    let mut q = q.clone();
    q["query"]["filters"]["trade_filters"]["filters"]["price"] = serde_json::json!({ "option": "exalted_divine" });
    let (id, ids, total) = trade_api::search(poe2, league, &q)?;
    let found = filter_core::trade::listings(&trade_api::fetch(poe2, &ids, &id)?, rates);
    let sellers: std::collections::HashSet<&str> = found.iter().filter(|l| l.chaos.is_some()).map(|l| l.account.as_str()).collect();
    let odd = listings.iter().filter(|l| odd_money(l) && l.chaos.is_some()).min_by(|a, b| a.chaos.partial_cmp(&b.chaos).unwrap()).cloned();
    Ok((sellers.len() >= 3).then_some(MainMoney { id, ids, total, listings: found, odd }))
}

/// Resell: what your own copy goes for, by its rolls (23 Dec 2026, he asked: "there's roll ranges on every piece of gear I
/// buy ... give me a better price", to list it for exactly that). The search Ctrl+D makes: the same item with every roll
/// at least yours. Fewer than four of those: a fifth of each range lower, then two fifths (`loose`). Asks only while the
/// site's limits have room to spare ("busy" otherwise), like the wishlist's prices.
#[derive(Serialize)]
struct RollPrice {
    listings: Vec<filter_core::trade::Listing>,
    total: u64,
    /// 0: as good as yours or better; 1, 2: how far the rolls were loosened.
    loose: u8,
    /// The rolls it went by: "34% to all Elemental Resistances".
    rolls: Vec<String>,
    /// A rare jewel: which of `rolls` each listing has, as good as yours (see `all_but_one`). Empty otherwise.
    has: Vec<Vec<bool>>,
    /// Which listings have every one of `rolls`, as good as yours: with `loose`, worse ones are among them.
    good: Vec<bool>,
    divine: Option<f64>,
    exalted: Option<f64>,
}

/// A rare jewel is searched by all its mods but any one (23 Dec 2026, he asked: "there might be, like, 1 dead mod that just
/// because it's on there, it makes the price really high"). One search finds every such set; the page prices each on its own.
fn all_but_one(s: &filter_core::trade::TradeSetup) -> bool {
    s.item.item_class == "Jewels" && s.item.rarity == "Rare" && s.filters.iter().filter(|f| f.enabled).count() >= 3
        && s.filters.iter().filter(|f| f.enabled).all(|f| f.id.starts_with("explicit.stat_") && f.min.is_some())
}
fn any_but_one(q: &mut serde_json::Value) {
    let n = q["query"]["stats"][0]["filters"].as_array().map_or(0, Vec::len);
    q["query"]["stats"][0]["type"] = "count".into();
    q["query"]["stats"][0]["value"] = serde_json::json!({ "min": n.saturating_sub(1) });
}
/// The cheapest twenty, then twenty more spread over the rest: the sets worth more are further up.
fn spread(ids: &[String]) -> Vec<String> {
    if ids.len() <= 40 { return ids.to_vec(); }
    ids[..20].iter().cloned().chain((0..20).map(|i| ids[20 + i * (ids.len() - 21) / 19].clone())).collect()
}

/// The item's rolls let down by `step` fifths of their range. None when it has none to let down.
fn loosened(s: &filter_core::trade::TradeSetup, step: u8) -> Option<filter_core::trade::TradeSetup> {
    let mut s = s.clone();
    let mut any = false;
    for f in s.filters.iter_mut().filter(|f| f.enabled) {
        let Some(min) = f.min else { continue };
        let wide = f.range.as_deref().filter(|r| !r.contains('/')).and_then(|r| { let (a, b) = r.split_once('–')?; Some((b.trim().parse::<f64>().ok()? - a.trim().parse::<f64>().ok()?).abs()) })
            .unwrap_or(min.abs() * 0.5);
        let m = min - wide * 0.2 * f64::from(step);
        f.min = Some(if min.fract() == 0.0 { m.floor() } else { (m * 10.0).floor() / 10.0 });
        any |= f.min != Some(min);
    }
    any.then_some(s)
}

#[tauri::command(async)]
fn roll_price(app: AppHandle, text: String, league: String, poe2: bool, sold: Option<bool>, once: Option<bool>) -> Result<RollPrice, String> {
    let room = || trade_api::has_half("search") && trade_api::has_half("fetch");
    if !room() { return Err("busy".into()); }
    let index = trade_api::stats(&app.state::<AppState>().data_dir, poe2)?;
    let mut mine = filter_core::trade::setup(&text, &index).ok_or("That doesn't look like an item")?;
    if sold == Some(true) { rolls_without_ranges(&mut mine); }
    let rolls = mine.filters.iter().filter(|f| f.enabled).map(|f| f.label.clone()).collect();
    let sets = poe2 && all_but_one(&mine);
    let asked = |s: &filter_core::trade::TradeSetup| { let mut q = trade_query(&app, poe2, s); if sets { any_but_one(&mut q); } q };
    let mut used = mine.clone();
    let (mut best, mut loose) = (trade_api::search(poe2, &league, &asked(&mine))?, 0);
    for step in [1, 2] {
        // `once`: the page has a better second question than looser rolls (a jewel's two good mods).
        if best.2 >= 4 || once == Some(true) { break; }
        let Some(s) = loosened(&mine, step) else { break };
        // One after another they fill the few-seconds limit: wait for it. (23 Dec: it gave up instead, so his first sale got
        // no price, and it would have been the same every time.) Longer for a sale, which nobody is waiting for.
        for _ in 0..if sold == Some(true) { 45 } else { 12 } { if room() { break; } std::thread::sleep(std::time::Duration::from_secs(1)); }
        if !room() { if best.2 > 0 { break; } return Err("busy".into()); }
        let r = trade_api::search(poe2, &league, &asked(&s))?;
        if r.2 > best.2 { (best, loose, used) = (r, step, s); }
    }
    let (id, ids, mut total) = best;
    let (rates, me) = { let st = app.state::<AppState>(); let me = st.store.lock().unwrap().settings.poe_account.trim().to_lowercase(); (gains_app::rates_for(&app, poe2), me) };
    let mut listings = if ids.is_empty() { vec![] } else { filter_core::trade::listings(&trade_api::fetch(poe2, &ids, &id)?, &rates) };
    if sets {
        for ten in spread(&ids).chunks(10).skip(1) {
            let Ok(v) = trade_api::fetch(poe2, ten, &id) else { break };
            listings.extend(filter_core::trade::listings(&v, &rates));
        }
    } else {
        let more = further_up(poe2, &ids, &id, &listings, &rates);
        // Going by the pile in odd orbs would list it far too cheap, so without room to look again: "busy", asked later.
        if poe2 && (total >= TOO_MANY || odd_and_quick(&listings)) {
            for _ in 0..if sold == Some(true) { 45 } else { 12 } { if room() { break; } std::thread::sleep(std::time::Duration::from_secs(1)); }
            if !room() { return Err("busy".into()); }
        }
        if let Some(m) = main_money(poe2, &league, &asked(&used), &id, &ids, total, &listings, &more, &rates)? {
            total = m.total;
            listings = m.listings;
            let more = further_up(poe2, &m.ids, &m.id, &listings, &rates);
            listings.extend(more);
        } else { listings.extend(more); }
    }
    // Yours, already listed, isn't competition.
    listings.retain(|l| me.is_empty() || l.seller.to_lowercase() != me);
    let has = if sets { listings.iter().map(|l| has_rolls(&used, l)).collect() } else { vec![] };
    let good = listings.iter().map(|l| has_rolls(&mine, l).iter().all(|h| *h)).collect();
    Ok(RollPrice { listings, total, loose, rolls, has, good, divine: rates.get("divine").copied(), exalted: rates.get("exalted").copied() })
}
/// Which of the ticked rolls a listing has, at least as good.
fn has_rolls(s: &filter_core::trade::TradeSetup, l: &filter_core::trade::Listing) -> Vec<bool> {
    s.filters.iter().filter(|f| f.enabled).map(|f| filter_core::trade_rules::roll_of(f, l).is_some_and(|v| v >= f.min.unwrap_or(v) - 1e-6)).collect()
}

#[test]
fn a_quick_pile_in_odd_orbs_isnt_the_price() {
    // Minutes since it was listed, by when the test runs.
    let l = |n: f64, cur: &str, ago: i64| {
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() as i64 - ago * 60;
        let (d, s) = (t.div_euclid(86400), t.rem_euclid(86400));
        // Days to a date (Howard Hinnant's).
        let z = d + 719468; let era = z.div_euclid(146097); let doe = z.rem_euclid(146097);
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365; let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153; let m = if mp < 10 { mp + 3 } else { mp - 9 }; let y = yoe + era * 400 + i64::from(m <= 2);
        let at = format!("{y:04}-{m:02}-{:02}T{:02}:{:02}:{:02}Z", doy - (153 * mp + 2) / 5 + 1, s / 3600, s / 60 % 60, s % 60);
        filter_core::trade::listings(&serde_json::json!({ "result": [{ "listing": { "price": { "amount": n, "currency": cur }, "account": { "name": "a" }, "indexed": at }, "item": {} }] }), &Default::default()).remove(0)
    };
    let all = |v: &[(f64, &str, i64)]| v.iter().map(|x| l(x.0, x.1, x.2)).collect::<Vec<_>>();
    assert!((listed_ago(&l(1.0, "alch", 30)).unwrap() - 1800).abs() < 5);
    // His Utility Belts, 27 Dec.
    let belts = [(6., "alch", 1), (7., "alch", 4), (7., "alch", 10), (8., "alch", 5), (8., "alch", 49), (9., "alch", 27), (9., "alch", 45), (9., "alch", 24), (9., "alch", 0), (10., "alch", 44)];
    assert!(odd_and_quick(&all(&belts)));
    // The same pile in exalted is just the price.
    assert!(!odd_and_quick(&all(&belts.map(|b| (b.0, "exalted", b.2)))));
    // Nobody wants it at 1 alchemy: some new, most there for days.
    assert!(!odd_and_quick(&all(&[(1., "alch", 1), (1., "alch", 5), (1., "alch", 3000), (1., "alch", 9000), (1., "alch", 700), (1., "alch", 2)])));
    // A few odd ones among exalted.
    assert!(!odd_and_quick(&all(&[(1., "alch", 1), (1., "alch", 5), (5., "exalted", 5), (5., "exalted", 9), (5., "exalted", 9), (1., "alch", 2)])));
}

/// Live (few requests): cargo test -p poe-filter-editor --lib odd_orbs_live -- --ignored --nocapture
#[test]
#[ignore]
fn odd_orbs_live() {
    let league = "Conquerors of Wraeclast";
    let rates: std::collections::HashMap<String, f64> = [("exalted", 1.0), ("divine", 359.0), ("chaos", 14.4), ("alch", 1.23), ("chance", 13.0), ("vaal", 4.85), ("regal", 1.0), ("aug", 0.1), ("transmute", 0.1)].into_iter().map(|(k, v)| (k.to_string(), v)).collect();
    // Item levels as a white belt's own search has them (0: any).
    for (name, base, low, high) in [("", "Utility Belt", 76, 81), ("", "Heavy Belt", 76, 81), ("", "Utility Belt", 0, 0), ("Ingenuity", "Utility Belt", 0, 0)] {
        let mut q = serde_json::json!({ "query": { "status": { "option": "securable" }, "type": base, "stats": [{ "type": "and", "filters": [] }], "filters": { "type_filters": { "filters": {} } } }, "sort": { "price": "asc" } });
        if name.is_empty() { q["query"]["filters"]["type_filters"]["filters"]["rarity"] = serde_json::json!({ "option": "normal" }); if low > 0 { q["query"]["filters"]["type_filters"]["filters"]["ilvl"] = serde_json::json!({ "min": low, "max": high }); } } else { q["query"]["name"] = name.into(); }
        let (id, ids, total) = trade_api::search(true, league, &q).unwrap();
        let ls = filter_core::trade::listings(&trade_api::fetch(true, &ids, &id).unwrap(), &rates);
        let say = |v: &[filter_core::trade::Listing]| v.iter().map(|l| format!("{} {} {}m", l.amount, l.currency, listed_ago(l).unwrap_or(0) / 60)).collect::<Vec<_>>().join(", ");
        println!("{name} {base}: {total} listed, {:?} | {}", filter_core::trade::summary(&ls), say(&ls));
        match main_money(true, league, &q, &id, &ids, total, &ls, &[], &rates).unwrap() {
            Some(m) => println!("   -> exalted and divine: {} listed, {:?} | {}", m.total, filter_core::trade::summary(&m.listings), say(&m.listings)),
            None => println!("   -> as it is"),
        }
        std::thread::sleep(std::time::Duration::from_secs(6));
    }
}

#[test]
fn a_rare_jewel_is_searched_by_all_its_mods_but_one() {
    let f = |id: &str, label: &str, min: f64, enabled| filter_core::trade::StatFilter { id: id.into(), label: label.into(), value: min, min: Some(min), enabled, kind: "explicit".into(), ..Default::default() };
    let mut s = filter_core::trade::setup("Item Class: Jewels\nRarity: Rare\nMaelstrom Eye\nEmerald\n--------\nItem Level: 53", &Default::default()).unwrap();
    s.filters = vec![f("explicit.stat_1", "10% increased Damage with Ambushing Skills", 10.0, true), f("explicit.stat_2", "4% increased Effect of your Mark Skills", 4.0, true)];
    assert!(!all_but_one(&s), "two mods: both count");
    s.filters.push(f("explicit.stat_3", "7% increased Flask Effect Duration", 7.0, true));
    s.filters.push(f("explicit.stat_4", "5% increased Light Radius", 5.0, false));
    assert!(all_but_one(&s));
    let mut q = filter_core::trade::query(&s);
    any_but_one(&mut q);
    assert_eq!((&q["query"]["stats"][0]["type"], &q["query"]["stats"][0]["value"]["min"], q["query"]["stats"][0]["filters"].as_array().unwrap().len()), (&"count".into(), &2.into(), 3));
    // As the site answers, keywords in brackets.
    let got = filter_core::trade::listings(&serde_json::json!({ "result": [{ "listing": { "price": { "amount": 1, "currency": "chaos" }, "account": { "name": "a" }, "indexed": "" },
        "item": { "explicitMods": [{ "description": "13% increased Damage with [Ambushing] Skills" }, { "description": "3% increased Effect of your [Mark] Skills" }, { "description": "7% increased [Flask|Flask] Effect Duration" }] } }] }), &Default::default());
    assert_eq!(has_rolls(&s, &got[0]), [true, false, true]);
    s.item.rarity = "Unique".into();
    assert!(!all_but_one(&s));
    let ids: Vec<String> = (0..100).map(|i| i.to_string()).collect();
    let p = spread(&ids);
    assert_eq!((p.len(), p[19].as_str(), p[20].as_str(), p[39].as_str()), (40, "19", "20", "99"));
}

/// A unique from the sales history: the site leaves the ranges out there (0 of his 28, 23 Dec), so nothing says which mods
/// roll and none is ticked. Every number then counts at least as it is; one that never varies is the same on all of them.
fn rolls_without_ranges(s: &mut filter_core::trade::TradeSetup) {
    // A timeless jewel's number is its seed: more isn't better.
    if s.item.rarity != "Unique" || s.item.base_type == "Timeless Jewel" || s.filters.iter().any(|f| f.enabled || f.range.is_some()) { return; }
    for f in s.filters.iter_mut().filter(|f| !f.junk && f.value > 0.0 && f.min.is_some() && f.kind != "property" && f.kind != "enchant") {
        f.enabled = true;
        f.min = Some(f.value);
    }
}

#[test]
fn rolls_are_let_down_by_a_fifth_of_their_range() {
    let f = |min: f64, range: Option<&str>, enabled| filter_core::trade::StatFilter { min: Some(min), enabled, range: range.map(String::from), ..Default::default() };
    let mut s = filter_core::trade::setup("Item Class: Helmets\nRarity: Unique\nGoldrim\nFelt Cap\n--------\nItem Level: 20", &Default::default()).unwrap();
    s.filters = vec![f(34.0, Some("25–40"), true), f(5.0, Some("1–6"), false), f(20.0, None, true)];
    let mins = |s: &filter_core::trade::TradeSetup| s.filters.iter().map(|f| f.min.unwrap()).collect::<Vec<_>>();
    assert_eq!(mins(&loosened(&s, 1).unwrap()), [31.0, 5.0, 18.0]);
    assert_eq!(mins(&loosened(&s, 2).unwrap()), [28.0, 5.0, 16.0]);
    s.filters.clear();
    assert!(loosened(&s, 1).is_none());
}

/// `uniques`: a Blood-filled Vessel's unique monsters (empty for anything else).
fn search_trade(app: &AppHandle, poe2: bool, league: &str, setup: &filter_core::trade::TradeSetup, uniques: &[String]) -> Result<TradeResult, String> {
    *LAST_MANUAL.lock().unwrap() = Some(std::time::Instant::now());
    let mut q = trade_query(app, poe2, setup);
    let (mut id, mut ids, mut total) = trade_api::search(poe2, league, &q)?;
    // Instant buyout by your Settings (not the window's chip) and none listed: in-person sellers too.
    let mut widened = false;
    if total == 0 && setup.buyout.is_none() && q["query"]["status"]["option"] == "securable" {
        q["query"]["status"]["option"] = serde_json::json!("available");
        if let Ok((i2, ids2, t2)) = trade_api::search(poe2, league, &q) {
            if t2 > 0 { (id, ids, total, widened) = (i2, ids2, t2, true); }
        }
    }
    let fetched = trade_api::fetch(poe2, &ids, &id)?;
    let rates = currency_rates(app);
    let mut listings = filter_core::trade::listings(&fetched, &rates);
    // A vessel's uniques can't be searched by name: look through the thirty cheapest for ones with yours.
    let mut same = None;
    if !uniques.is_empty() {
        for more in ids.chunks(10).skip(1).take(2) {
            if let Ok(v) = trade_api::fetch(poe2, more, &id) { listings.extend(filter_core::trade::listings(&v, &rates)); }
        }
        same = Some((filter_core::trade::same_monsters(&mut listings, uniques), listings.len()));
    }
    // 23 Dec, his Greentusk: seven of the ten cheapest asked 1 chaos (11 ex) and all were minutes old, while hundreds had
    // stood at 20 ex for hours. He listed at 1 chaos and it went at once. Cheap ones that new are mostly sellers who
    // asked too little and will be gone in a minute, so look further up too (one more fetch, no search).
    let mut further = if same.is_none() { further_up(poe2, &ids, &id, &listings, &rates) } else { vec![] };
    let mut odd = None;
    if same.is_none() {
        // No answer to the second question: the first one's prices still show.
        if let Ok(Some(m)) = main_money(poe2, league, &q, &id, &ids, total, &listings, &further, &rates) {
            further = further_up(poe2, &m.ids, &m.id, &m.listings, &rates);
            (id, total, listings, odd) = (m.id, m.total, m.listings, m.odd);
        }
    }
    // Three or more like yours decide the price; fewer and it's every one found.
    let like: Vec<_> = if same.is_some_and(|s| s.0 >= 3) { listings.iter().filter(|l| l.same).cloned().collect() } else { listings.clone() };
    // The ones that have stood a while, when three sellers have.
    let stood: Vec<_> = listings.iter().chain(&further).filter(|l| !just_listed(l)).cloned().collect();
    let sellers: std::collections::HashSet<&str> = stood.iter().filter(|l| l.chaos.is_some()).map(|l| l.account.as_str()).collect();
    let summary = filter_core::trade::summary(if same.is_none() && sellers.len() >= 3 { &stood } else { &like });
    Ok(TradeResult { same, further, odd, summary, total, url: trade_api::site_url(poe2, league, &id),
        divine: rates.get("divine").copied(), listings, widened, cached: None })
}

/// A white base an Orb of Chance could make a pricey unique (14 Dec: "the bases for mageblood and headhunter to chance
/// are way more"): how many instant-buyout sellers ask 1 divine or more for the very same search. Checked live that
/// day: thousands of white Heavy and Utility Belts ask 10 ex to 30 div, looking no different from the ones that sell at
/// 1 alch (same item levels and charm slots, not corrupted), so the window shows both. One search request, no fetch.
#[tauri::command(async)]
fn trade_dear_count(app: AppHandle, setup: filter_core::trade::TradeSetup) -> Result<u64, String> {
    let (poe2, league) = trade_league(&app);
    let mut q = trade_query(&app, poe2, &setup);
    q["query"]["status"]["option"] = serde_json::json!("securable");
    q["query"]["filters"]["trade_filters"]["filters"]["price"] = serde_json::json!({ "option": "divine", "min": 1 });
    Ok(trade_api::search(poe2, &league, &q)?.2)
}

#[derive(Serialize)]
struct UntickTry {
    /// A filter id, or "base" (same base only) / "ilvl" (item level).
    key: String,
    label: String,
    total: u64,
}

/// A search found nothing: tries it once without each ticked stat (and without "same base only" / item level),
/// most hopeful first, so the window can say which one to untick. One search request per try (no listings
/// fetched); stops early, keeping what it has, if the trade site's limit gets close. At most 8 tries.
#[tauri::command(async)]
fn trade_untick_one(app: AppHandle, setup: filter_core::trade::TradeSetup) -> Result<Vec<UntickTry>, String> {
    *LAST_MANUAL.lock().unwrap() = Some(std::time::Instant::now());
    let (poe2, league) = trade_league(&app);
    let mut tries: Vec<(String, String, filter_core::trade::TradeSetup)> = Vec::new();
    for (i, f) in setup.filters.iter().enumerate().filter(|(_, f)| f.enabled) {
        let mut s = setup.clone();
        s.filters[i].enabled = false;
        tries.push((f.id.clone(), f.label.clone(), s));
    }
    if setup.base_only && setup.category.is_some() {
        let mut s = setup.clone();
        s.base_only = false;
        tries.push(("base".into(), format!("{} only", if setup.base.is_empty() { &setup.item.base_type } else { &setup.base }), s));
    }
    if setup.ilvl_min.is_some() {
        let mut s = setup.clone();
        s.ilvl_min = None; s.ilvl_max = None;
        tries.push(("ilvl".into(), "Item level".into(), s));
    }
    let mut out = Vec::new();
    for (key, label, s) in tries.into_iter().take(8) {
        match trade_api::search(poe2, &league, &trade_query(&app, poe2, &s)) {
            Ok((_, _, total)) => out.push(UntickTry { key, label, total }),
            Err(e) if out.is_empty() => return Err(e),
            Err(_) => break,
        }
    }
    out.sort_by(|a, b| b.total.cmp(&a.total));
    Ok(out)
}

#[derive(Serialize)]
struct CloseEnough { setup: filter_core::trade::TradeSetup, why: String, result: TradeResult }

/// "Close enough" (17 Dec, idea from Arbiter): a search found nothing, so loosen the rolls a step at a time (15% lower,
/// 30% lower, any roll) until something is listed, then show those like a normal search. At most three count-only
/// searches before the real one. None when even "any roll" finds nothing (then "Which stat to untick?" helps).
#[tauri::command(async)]
fn trade_close_enough(app: AppHandle, setup: filter_core::trade::TradeSetup) -> Result<Option<CloseEnough>, String> {
    *LAST_MANUAL.lock().unwrap() = Some(std::time::Instant::now());
    let (poe2, league) = trade_league(&app);
    let mut cur = setup;
    for step in 0..3u8 {
        let Some((s, why)) = filter_core::trade::loosen(&cur, step) else { continue };
        let (_, _, total) = trade_api::search(poe2, &league, &trade_query(&app, poe2, &s))?;
        if total > 0 {
            let result = trade_search(app.clone(), s.clone(), None)?;
            return Ok(Some(CloseEnough { setup: s, why: why.to_string(), result }));
        }
        cur = s;
    }
    Ok(None)
}

// ---------- saved & live searches ----------

#[derive(Serialize)]
struct SavedInfo { id: u64, name: String, live: bool, setup: filter_core::trade::TradeSetup,
    /// Its trade site live feed is open: new listings show the moment they're listed (otherwise every 90 seconds).
    instant: bool }

fn saved_infos(state: &AppState) -> Vec<SavedInfo> {
    state.saved.lock().unwrap().list.iter().map(|s| SavedInfo { id: s.id, name: s.name.clone(), live: s.live, setup: s.setup.clone(),
        instant: s.live && live_feed::is_open(s.id) }).collect()
}

fn saved_store(state: &AppState) -> Result<Vec<SavedInfo>, String> {
    let file = game_dir(&state).join("saved_searches.json");
    state.saved.lock().unwrap().save(&file)?;
    Ok(saved_infos(state))
}

#[tauri::command]
fn saved_list(state: State<AppState>) -> Vec<SavedInfo> { saved_infos(&state) }

#[tauri::command]
fn saved_add(state: State<AppState>, name: String, setup: filter_core::trade::TradeSetup) -> Result<Vec<SavedInfo>, String> {
    state.saved.lock().unwrap().add(&name, setup);
    saved_store(&state)
}

/// "Something's wrong" in the price window: keeps the note with everything the window had
/// (item text, search, trade result) in the data folder's "reports", for Claude to look at. Local only.
#[tauri::command]
fn report_problem(state: State<AppState>, note: String, data: serde_json::Value) -> Result<String, String> {
    let dir = state.data_dir.join("reports");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let path = dir.join(format!("{secs}.json"));
    let body = serde_json::json!({ "note": note, "at": secs, "window": data });
    std::fs::write(&path, serde_json::to_string_pretty(&body).unwrap_or_default()).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

#[tauri::command]
fn saved_delete(state: State<AppState>, id: u64) -> Result<Vec<SavedInfo>, String> {
    state.saved.lock().unwrap().remove(id);
    saved_store(&state)
}

#[tauri::command]
fn saved_live(state: State<AppState>, id: u64, on: bool) -> Result<Vec<SavedInfo>, String> {
    state.saved.lock().unwrap().set_live(id, on)?;
    saved_store(&state)
}

#[derive(Serialize, Clone)]
struct LiveHit { search: String, listings: Vec<filter_core::trade::Listing>, url: String }

/// Re-checks each live search on the trade site about every 90 seconds and pops up
/// anything newly listed. Polite to the site: only when there's room under its
/// limits with requests to spare, and never just after you price check something.
fn start_live_searches(app: AppHandle) {
    thread::spawn(move || {
        let every = Duration::from_secs(90);
        // While a feed is open, a look of our own now and then: one that goes quiet can't hide new listings (25 Dec).
        let anyway = Duration::from_secs(600);
        let mut due: std::collections::HashMap<u64, std::time::Instant> = Default::default();
        // Past the first three (wish_live.rs): one of them at a time, the one not looked at the longest.
        let mut turn = std::time::Instant::now();
        let mut looked: std::collections::HashMap<u64, std::time::Instant> = Default::default();
        let mut fed: std::collections::HashSet<u64> = Default::default();
        let mut fed_before: std::collections::HashSet<u64> = Default::default();
        // When each went live here: nothing older is "new" (`live_feed::only_new`).
        let mut began: std::collections::HashMap<u64, i64> = Default::default();
        loop {
            thread::sleep(Duration::from_secs(5));
            let live = wish_live::all(&app.state::<AppState>());
            due.retain(|id, _| live.iter().any(|l| l.id == *id));
            looked.retain(|id, _| live.iter().any(|l| l.id == *id));
            fed.retain(|id| live.iter().any(|l| l.id == *id));
            fed_before.retain(|id| live.iter().any(|l| l.id == *id));
            began.retain(|id, _| live.iter().any(|l| l.id == *id));
            for l in &live { began.entry(l.id).or_insert_with(trade_helper::unix_now); }
            let (first, rest) = live.split_at(live.len().min(wish_live::FIRST));
            // Logged in: each of the first gets the trade site's live feed (instant); the check below covers the rest.
            live_feed::drop_others(&first.iter().map(|l| l.id).collect::<Vec<_>>());
            live_feed::keep_feeds(&app, first);
            let now = std::time::Instant::now();
            let mut room = true;
            let login = !live_feed::sessid(&app).is_empty();
            for l in first {
                let open = live_feed::is_open(l.id);
                // With the login a feed is on its way, and does the first look itself.
                if login { due.entry(l.id).or_insert(now + Duration::from_secs(30)); }
                // Just opened: its own search has looked already (back after a drop: look at what it missed). Just dropped: a
                // while to come back first.
                if open != fed.contains(&l.id) {
                    if open { fed.insert(l.id); } else { fed.remove(&l.id); }
                    let again = open && !fed_before.insert(l.id);
                    due.insert(l.id, if again { now } else { now + if open { anyway } else { every } });
                }
                if due.get(&l.id).is_some_and(|t| *t > now) { continue; }
                match look_live(&app, l, began[&l.id]) {
                    None => { room = false; break; }
                    Some(ok) => { due.insert(l.id, now + if open { anyway } else if ok { every } else { every * 2 }); }
                }
            }
            if !room || now < turn { continue; }
            let Some(l) = rest.iter().min_by_key(|l| looked.get(&l.id).copied()) else { continue };
            if look_live(&app, l, began[&l.id]).is_some() { looked.insert(l.id, now); turn = now + every; }
        }
    });
}

/// Searches for one live search and shows what's new. None: not now (no room under the site's limits, or you just
/// price checked something). Some(false): the site refused. Asks for the newest first, logged in when it can (so the box has
/// Travel, not just "Instant").
fn look_live(app: &AppHandle, l: &wish_live::Live, began: i64) -> Option<bool> {
    if LAST_MANUAL.lock().unwrap().map(|t| t.elapsed() < Duration::from_secs(20)).unwrap_or(false) { return None; }
    if !trade_api::has_room("search", 3) || !trade_api::has_room("fetch", 3) { return None; }
    let (poe2, league) = trade_league(app);
    let mut q = l.query(app, poe2);
    q["sort"] = serde_json::json!({ "indexed": "desc" });
    let sess = live_feed::sessid(app);
    let mine = if sess.is_empty() { None } else { trade_api::search_logged_in(poe2, &league, &q, &sess).ok() };
    let logged_in = mine.is_some();
    let Some((sid, ids, _)) = mine.or_else(|| trade_api::search(poe2, &league, &q).ok()) else { return Some(false) };
    let fresh = app.state::<AppState>().saved.lock().unwrap().fresh(l.id, &ids);
    if fresh.is_empty() { return Some(true); }
    let got = if logged_in { trade_api::fetch_logged_in(poe2, &fresh, &sid, &sess) } else { trade_api::fetch(poe2, &fresh, &sid) };
    if let Ok(mut got) = got {
        live_feed::only_new(&mut got, began, trade_helper::unix_now());
        l.show(app, poe2, &trade_api::site_url(poe2, &league, &sid), &[got]);
    }
    Some(true)
}

/// Sends a seller the trade site's whisper: brings the game to the front and types it (one message per press).
#[tauri::command]
async fn send_whisper(text: String) -> Result<(), String> {
    if !text.starts_with('@') { return Err("That isn't a whisper".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        focus_game();
        type_in_chat(&text, 1500)
    }).await.map_err(err)?
}

#[derive(Serialize)]
struct BulkResult { offers: Vec<filter_core::trade::Offer>, url: String, divine: Option<f64>,
    /// What sellers ask, when poe.ninja's price is too thin to go by.
    asking: Option<filter_core::bulk::Asking> }

/// Bulk rates: people selling `want` (a trade id like "divine") for `pay` ("chaos"/"divine").
#[tauri::command(async)]
/// `minimum`: only sellers with at least this many in stock (Awakened's stock filter: your stack size).
/// `market` / `sold`: poe.ninja's chaos price and how many sold recently, to judge it by the sellers.
fn trade_bulk(app: AppHandle, want: String, pay: String, minimum: Option<u32>, market: Option<f64>, sold: Option<f64>, card: Option<bool>) -> Result<BulkResult, String> {
    let (poe2, league) = trade_league(&app);
    let (id, v) = trade_api::exchange(poe2, &league, &filter_core::trade::exchange_query(&pay, &want, minimum.filter(|m| *m > 1)))?;
    let divine = currency_rates(&app).get("divine").copied();
    let offers = filter_core::trade::offers(&v);
    // Judged on every seller for chaos (PoE 2: exalted, counted in chaos; not only the twenty shown, nor the ones
    // with a big stock).
    let rate = match pay.as_str() { "chaos" => Some(1.0), "exalted" if poe2 => currency_rates(&app).get("exalted").copied(), _ => None };
    let asking = rate.filter(|_| minimum.is_none_or(|m| m <= 1)).zip(Some(market.unwrap_or(0.0)))
        .and_then(|(r, m)| filter_core::bulk::asking(&offers.iter().map(|o| o.each * r).collect::<Vec<_>>(), m, sold, card.unwrap_or(false)));
    Ok(BulkResult { offers: offers.into_iter().take(20).collect(), url: trade_api::exchange_url(poe2, &league, &id), divine, asking })
}

// ---------- map tools (regex + trade) ----------

const POERE: &str = "https://data.poe.re";
const POERE_UA: &str = "poe-filter-editor/0.1 (local app)";

/// The map mod list from poe.re: downloaded once a day (kept on disk), else the last
/// copy, else the one built into the app. Returns (mods, where it came from).
fn map_mods(state: &AppState) -> (Vec<filter_core::mapregex::MapModEntry>, String) {
    static CACHE: Mutex<Option<(std::time::Instant, Vec<filter_core::mapregex::MapModEntry>, String)>> = Mutex::new(None);
    if let Some((t, m, src)) = CACHE.lock().unwrap().as_ref() {
        if t.elapsed() < Duration::from_secs(6 * 3600) { return (m.clone(), src.clone()); }
    }
    let mods_path = state.data_dir.join("poere_mapmods.json");
    let ids_path = state.data_dir.join("poere_trade_ids.json");
    let fresh = std::fs::metadata(&mods_path).and_then(|m| m.modified()).ok()
        .and_then(|t| std::time::SystemTime::now().duration_since(t).ok()).map(|a| a < Duration::from_secs(86_400)).unwrap_or(false);
    let get = |url: &str| -> Result<serde_json::Value, String> {
        ureq::get(url).set("User-Agent", POERE_UA).timeout(Duration::from_secs(15)).call().map_err(err)?
            .into_json::<serde_json::Value>().map_err(err)
    };
    if !fresh {
        let download = || -> Result<(), String> {
            let cur = get(&format!("{POERE}/current.json"))?;
            let patch = cur["current"]["poe1"]["patch"].as_str().ok_or("no patch")?;
            let commit = cur["current"]["poe1"]["commit"].as_str().unwrap_or("");
            let base = format!("{POERE}/generated/poe1/{patch}");
            let mods = get(&format!("{base}/mapmods/Generated.Map.ENGLISH.min.json?v={commit}"))?;
            let ids = get(&format!("{base}/trade-ids/Generated.TradeIds.Map.min.json?v={commit}"))?;
            if mods["tokens"].as_array().map(|a| a.is_empty()).unwrap_or(true) { return Err("empty".into()); }
            std::fs::write(&mods_path, mods.to_string()).map_err(err)?;
            std::fs::write(&ids_path, ids.to_string()).map_err(err)?;
            let _ = std::fs::write(state.data_dir.join("poere_patch.txt"), patch);
            Ok(())
        };
        let _ = download();
    }
    let read = |p: &Path| std::fs::read_to_string(p).ok().and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok());
    let (mods, src) = match (read(&mods_path), read(&ids_path)) {
        (Some(m), Some(i)) => {
            let patch = std::fs::read_to_string(state.data_dir.join("poere_patch.txt")).unwrap_or_default();
            (filter_core::mapregex::load(&m, &i), format!("poe.re data, patch {}", patch.trim()))
        }
        _ => { let (m, i) = filter_core::mapregex::bundled(); (filter_core::mapregex::load(&m, &i), "poe.re data (built-in copy)".into()) }
    };
    *CACHE.lock().unwrap() = Some((std::time::Instant::now(), mods.clone(), src.clone()));
    (mods, src)
}

#[derive(Serialize)]
struct MapToolState { mods: Vec<filter_core::mapregex::MapModEntry>, bad: Vec<i64>, wants: filter_core::mapregex::MapWants, source: String,
    pasted: String, use_pasted: bool, pasted_add_wants: bool }

/// The map tool page: every map mod, which you can't run, and what you want.
#[tauri::command]
async fn map_tool_get(app: AppHandle) -> Result<MapToolState, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (mods, source) = map_mods(&state);
        let s = state.store.lock().unwrap().settings.clone();
        let bad = s.map_tool.bad.clone().unwrap_or_else(|| filter_core::mapregex::default_bad(&mods, s.map_avoid.as_deref()));
        MapToolState { mods, bad, wants: s.map_tool.wants, source, pasted: s.map_tool.pasted, use_pasted: s.map_tool.use_pasted, pasted_add_wants: s.map_tool.pasted_add_wants }
    }).await.map_err(err)
}

#[tauri::command]
fn map_tool_save(state: State<AppState>, bad: Vec<i64>, wants: filter_core::mapregex::MapWants, pasted: Option<String>, use_pasted: Option<bool>,
    pasted_add_wants: Option<bool>) -> Result<(), String> {
    let mut s = state.store.lock().unwrap();
    let old = s.settings.map_tool.clone();
    s.settings.map_tool = filter_core::mapregex::MapTool { bad: Some(bad), wants,
        pasted: pasted.unwrap_or(old.pasted).chars().take(2000).collect(), use_pasted: use_pasted.unwrap_or(old.use_pasted),
        pasted_add_wants: pasted_add_wants.unwrap_or(old.pasted_add_wants) };
    s.save(&state.store_path).map_err(err)
}

#[tauri::command]
fn map_tool_regex(state: State<AppState>, bad: Vec<i64>, wants: filter_core::mapregex::MapWants) -> String {
    filter_core::mapregex::regex(&map_mods(&state).0, &bad, &wants)
}

/// The mods a pasted search hides that are on the list (to tick them, so Ctrl+D warns about the same ones).
#[tauri::command]
fn map_regex_read(state: State<AppState>, text: String) -> Vec<i64> {
    filter_core::mapregex::bad_from_regex(&map_mods(&state).0, &text)
}

/// The minimums a pasted search asks for (shown on the Maps page; buying on trade uses them).
#[tauri::command]
fn map_regex_wants(text: String) -> filter_core::mapregex::MapWants {
    filter_core::mapregex::wants_from_regex(&text)
}

/// Your saved map regex on the clipboard (from the Ctrl+D map window): the pasted one if you chose it.
#[tauri::command]
fn map_regex_copy(app: AppHandle) -> Result<String, String> {
    let state = app.state::<AppState>();
    let (mods, _) = map_mods(&state);
    let s = state.store.lock().unwrap().settings.clone();
    let r = s.map_tool.active(&mods, s.map_avoid.as_deref());
    app.clipboard().write_text(r.clone()).map_err(err)?;
    Ok(r)
}

/// Maps for sale on the trade site without your bad mods and with your minimums.
#[tauri::command]
async fn map_tool_trade(app: AppHandle, bad: Vec<i64>, wants: filter_core::mapregex::MapWants, pasted: Option<String>) -> Result<TradeResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        *LAST_MANUAL.lock().unwrap() = Some(std::time::Instant::now());
        let state = app.state::<AppState>();
        // A pasted search's minimums (Atlas drops, pack size…) and "Originator only" count on trade too.
        let wants = match pasted.filter(|p| !p.trim().is_empty()) {
            Some(p) => filter_core::mapregex::with_pasted(&wants, &filter_core::mapregex::wants_from_regex(&p)),
            None => wants,
        };
        let q = filter_core::mapregex::trade_query(&map_mods(&state).0, &bad, &wants);
        let (poe2, league) = trade_league(&app);
        let (id, ids, total) = trade_api::search(poe2, &league, &q)?;
        let fetched = trade_api::fetch(poe2, &ids, &id)?;
        let rates = currency_rates(&app);
        let listings = filter_core::trade::listings(&fetched, &rates);
        Ok(TradeResult { same: None, further: vec![], odd: None, widened: false, cached: None, summary: filter_core::trade::summary(&listings), total, url: trade_api::site_url(poe2, &league, &id),
            divine: rates.get("divine").copied(), listings })
    }).await.map_err(err)?
}

/// Every line the trade site knows a map can have ("Must have" on the Maps page).
#[tauri::command(async)]
fn map_tool_stats(app: AppHandle) -> Result<Vec<filter_core::mapregex::MapExtra>, String> {
    let (poe2, _) = trade_league(&app);
    trade_api::map_stats(&app.state::<AppState>().data_dir, poe2)
}

// ---------- PoE 2 stash searches: waystones, tablets, relics (11 Dec 2026) ----------

/// The PoE 2 waystone, tablet and relic mod lists from poe.re: downloaded every 6 hours (the 1.0 launch changes them
/// on the day), kept on disk, else the copy built into the app.
pub(crate) fn poe2_lists(state: &AppState) -> filter_core::poe2search::Poe2Lists {
    use filter_core::poe2search::{bundled, load_mods, load_relics, Poe2Lists};
    static CACHE: Mutex<Option<(std::time::Instant, Poe2Lists)>> = Mutex::new(None);
    if let Some((t, l)) = CACHE.lock().unwrap().as_ref() {
        if t.elapsed() < Duration::from_secs(3600) { return l.clone(); }
    }
    let names = ["waystone", "tablet", "relic", "waystone_ids", "tablet_ids"];
    let path = |n: &str| state.data_dir.join(format!("poere2_{n}.json"));
    let fresh = std::fs::metadata(path("waystone")).and_then(|m| m.modified()).ok()
        .and_then(|t| std::time::SystemTime::now().duration_since(t).ok()).map(|a| a < Duration::from_secs(6 * 3600)).unwrap_or(false);
    if !fresh {
        let get = |url: &str| -> Result<serde_json::Value, String> {
            ureq::get(url).set("User-Agent", POERE_UA).timeout(Duration::from_secs(15)).call().map_err(err)?
                .into_json::<serde_json::Value>().map_err(err)
        };
        let download = || -> Result<(), String> {
            let cur = get(&format!("{POERE}/current.json"))?;
            let patch = cur["current"]["poe2"]["patch"].as_str().ok_or("no patch")?;
            let commit = cur["current"]["poe2"]["commit"].as_str().unwrap_or("");
            let base = format!("{POERE}/generated/poe2/{patch}");
            let files = [
                get(&format!("{base}/waystone/Generated.Waystone.ENGLISH.min.json?v={commit}"))?,
                get(&format!("{base}/tablet/Generated.Tablet.ENGLISH.min.json?v={commit}"))?,
                get(&format!("{base}/relic/Generated.Relic.ENGLISH.min.json?v={commit}"))?,
                get(&format!("{base}/trade-ids/Generated.TradeIds.Waystone.min.json?v={commit}")).unwrap_or_default(),
                get(&format!("{base}/trade-ids/Generated.TradeIds.Tablet.min.json?v={commit}")).unwrap_or_default(),
            ];
            if files[0]["tokens"].as_array().map(|a| a.is_empty()).unwrap_or(true) { return Err("empty".into()); }
            for (n, v) in names.iter().zip(files.iter()) {
                // The optimisation table isn't used, so it isn't kept.
                let v = if v.get("tokens").is_some() { serde_json::json!({ "tokens": v["tokens"] }) } else { v.clone() };
                std::fs::write(path(n), v.to_string()).map_err(err)?;
            }
            let _ = std::fs::write(state.data_dir.join("poere2_patch.txt"), patch);
            Ok(())
        };
        let _ = download();
    }
    let read = |n: &str| std::fs::read_to_string(path(n)).ok().and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok());
    let lists = match names.map(read) {
        [Some(w), Some(t), Some(r), wi, ti] => Poe2Lists {
            waystone: load_mods(&w, &wi.unwrap_or_default()), tablet: load_mods(&t, &ti.unwrap_or_default()), relic: load_relics(&r),
            source: format!("poe.re data, patch {}", std::fs::read_to_string(state.data_dir.join("poere2_patch.txt")).unwrap_or_default().trim()),
        },
        _ => {
            let [w, t, r, wi, ti] = bundled();
            Poe2Lists { waystone: load_mods(&w, &wi), tablet: load_mods(&t, &ti), relic: load_relics(&r), source: "poe.re data (built-in copy)".into() }
        }
    };
    *CACHE.lock().unwrap() = Some((std::time::Instant::now(), lists.clone()));
    lists
}

/// The PoE 2 searches set up on the Stash searches page, for the F10 Searches window's "Made for you".
pub(crate) fn poe2_made_searches(app: &AppHandle) -> Vec<play_app::SearchString> {
    use filter_core::poe2search as p;
    let state = app.state::<AppState>();
    let l = poe2_lists(&state);
    let s = state.store.lock().unwrap().settings.poe2_searches.clone();
    let rows = [
        (p::waystone_name(&l.waystone, &s.waystone), p::waystone_regex(&l.waystone, &s.waystone)),
        ("Tablets (Stash searches page)".to_string(), p::tablet_regex(&l.tablet, &s.tablet)),
        ("Relics (Stash searches page)".to_string(), p::relic_regex(&l.relic, &s.relic)),
    ];
    rows.into_iter().filter(|(_, t)| !t.trim().is_empty()).map(|(name, text)| play_app::SearchString { name, text }).collect()
}

#[derive(Serialize)]
struct WaystoneTradeOpened { total: u64, missing: usize }

/// "Search on trade" on the PoE 2 waystone page (17 Dec, from Arbiter): the same tier, minimums and mods-to-avoid as
/// a trade site search, opened in the browser. Says how many are for sale, and how many avoided mods the trade site
/// can't leave out.
#[tauri::command(async)]
fn poe2_waystone_trade(app: AppHandle, ask: filter_core::poe2search::WaystoneTradeAsk) -> Result<WaystoneTradeOpened, String> {
    *LAST_MANUAL.lock().unwrap() = Some(std::time::Instant::now());
    let state = app.state::<AppState>();
    let lists = poe2_lists(&state);
    let (q, missing) = filter_core::poe2search::waystone_trade_query(&lists.waystone, &ask);
    let (poe2, league) = trade_league(&app);
    if !poe2 { return Err("Switch the title bar to PoE 2 first".into()); }
    let (id, _, total) = trade_api::search(true, &league, &q)?;
    open_url(trade_api::site_url(true, &league, &id), None, None)?;
    Ok(WaystoneTradeOpened { total, missing })
}

#[derive(Serialize)]
struct Poe2SearchState { lists: filter_core::poe2search::Poe2Lists, saved: filter_core::poe2search::Poe2Searches }

/// The PoE 2 stash search page: the mod lists and what you picked last time.
#[tauri::command]
async fn poe2_search_get(app: AppHandle) -> Result<Poe2SearchState, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let lists = poe2_lists(&state);
        let saved = state.store.lock().unwrap().settings.poe2_searches.clone();
        Poe2SearchState { lists, saved }
    }).await.map_err(err)
}

#[tauri::command]
fn poe2_search_save(state: State<AppState>, searches: filter_core::poe2search::Poe2Searches) -> Result<(), String> {
    let mut s = state.store.lock().unwrap();
    s.settings.poe2_searches = searches;
    s.save(&state.store_path).map_err(err)
}

#[derive(Serialize)]
struct Poe2SearchText { waystone: String, waystone_name: String, tablet: String, relic: String }

/// The stash searches for what's picked.
#[tauri::command]
fn poe2_search_text(state: State<AppState>, searches: filter_core::poe2search::Poe2Searches) -> Poe2SearchText {
    use filter_core::poe2search as p;
    let l = poe2_lists(&state);
    Poe2SearchText {
        waystone: p::waystone_regex(&l.waystone, &searches.waystone),
        waystone_name: p::waystone_name(&l.waystone, &searches.waystone),
        tablet: p::tablet_regex(&l.tablet, &searches.tablet),
        relic: p::relic_regex(&l.relic, &searches.relic),
    }
}

/// The waystone mods a pasted search (from a guide or poe2.re) hides, to tick them here.
#[tauri::command]
fn poe2_avoid_from_regex(state: State<AppState>, text: String) -> Vec<i64> {
    filter_core::poe2search::avoid_from_regex(&poe2_lists(&state).waystone, &text)
}

/// Every map mod the map check knows (for Settings).
#[tauri::command]
fn map_dangers() -> Vec<&'static str> {
    filter_core::maps::danger_names()
}

/// Map mods to warn about, suggested from your imported PoB build.
#[tauri::command]
fn map_suggest(state: State<AppState>) -> Result<Vec<filter_core::maps::Suggestion>, String> {
    let pob = pob_load(&state).ok_or("Import your build on the My build page first")?;
    Ok(filter_core::maps::suggest(&pob.build))
}

/// "Open the editor" from a window over the game: brings the main window up on that page.
#[tauri::command]
fn open_editor(app: AppHandle, tab: Option<String>) {
    // The F6 window sits over everything: the editor came up behind it, so its buttons seemed to do nothing (12 Dec).
    if let Some(b) = app.get_webview_window("build") { let _ = b.hide(); }
    win_place::bring_up(&app);
    if let Some(t) = tab { let _ = app.emit_to("main", "open-tab", t); }
}

/// The "Open the editor" key pressed in the editor (or Escape there): put the game back in front and minimise the
/// editor (26 Nov, he asked). Async, so it never waits behind other work on the main thread.
#[tauri::command(async)]
fn editor_to_game(app: AppHandle) {
    to_game(&app);
}

/// 19 Dec ("every now and again Tilde doesn't instantly close our app"): the game comes forward first, while we're
/// still in front and Windows lets us, then the editor minimises without handing the focus to anything. It used to
/// minimise first, which let Windows bring up whatever window was next, and then the game wasn't always let in front.
fn to_game(app: &AppHandle) {
    // 24 Dec: Windows can say no the first time (or say yes and not do it), so it's checked and tried again.
    let mut game = focus_game();
    for _ in 0..3 {
        if game_in_front() { game = true; break; }
        thread::sleep(Duration::from_millis(30));
        if game_in_front() { game = true; break; }
        game = focus_game();
    }
    if !game { key_log(app, "back to the game: Windows didn't bring the game forward, only minimised"); }
    let Some(w) = app.get_webview_window("main") else { return };
    #[cfg(windows)]
    if game {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindowAsync, SW_SHOWMINNOACTIVE};
        if let Ok(h) = w.hwnd() {
            unsafe { let _ = ShowWindowAsync(HWND(h.0 as _), SW_SHOWMINNOACTIVE); }
            return;
        }
    }
    let _ = game;
    let _ = w.minimize();
}

/// The "Open the editor" key from the game or one of our windows. 19 Dec: when the editor is already up and its docked
/// web tool (the trade site, Solved Exile) has the keyboard, the key used to bring the editor forward again, so it
/// seemed to do nothing; now it goes back to the game, the same as pressing it in the editor. Same for a second press
/// right after the key brought the editor up (the keys are let go up to 150 ms later).
fn editor_key(app: &AppHandle) {
    let main = app.get_webview_window("main");
    let up = main.as_ref().is_some_and(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(true));
    let in_editor = main.as_ref().is_some_and(|w| w.is_focused().unwrap_or(false)) || main_in_front(app)
        || app.webview_windows().iter().any(|(l, w)| l.starts_with("webtool-") && !l.starts_with("webtool-pop-") && w.is_focused().unwrap_or(false));
    if up && in_editor {
        let app = app.clone();
        thread::spawn(move || to_game(&app));
    } else {
        open_editor(app.clone(), None);
    }
}

#[tauri::command]
fn copy_text(app: AppHandle, text: String) -> Result<(), String> {
    app.clipboard().write_text(text).map_err(err)
}

#[tauri::command]
fn hide_trade_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("trade") { hide_trade(&w); }
}

/// The game is in front, or one of our windows over it is and the game can be put back in front (the editor's
/// main window doesn't count: a hotkey pressed there shouldn't pull you into the game).
fn game_back_in_front(app: &AppHandle) -> bool {
    if game_in_front() { return true; }
    let ours = app.webview_windows().iter().any(|(label, w)| label != "main" && w.is_focused().unwrap_or(false));
    if !ours || !focus_game() { return false; }
    for _ in 0..15 {
        if game_in_front() {
            // A moment for the game to take keys again before we send it the copy.
            thread::sleep(Duration::from_millis(60));
            return true;
        }
        thread::sleep(Duration::from_millis(20));
    }
    false
}

/// Is Path of Exile the window in front? We only ever type into the game.
#[cfg(windows)]
fn game_in_front() -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW};
    unsafe {
        let mut buf = [0u16; 256];
        let n = GetWindowTextW(GetForegroundWindow(), &mut buf).max(0) as usize;
        String::from_utf16_lossy(&buf[..n]).starts_with("Path of Exile")
    }
}
#[cfg(not(windows))]
fn game_in_front() -> bool { false }

/// Is one of our own windows in front (the editor, the map tracker, the price window)?
#[cfg(windows)]
fn ours_in_front() -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    unsafe {
        let mut pid = 0u32;
        GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut pid));
        pid == std::process::id()
    }
}
#[cfg(not(windows))]
fn ours_in_front() -> bool { false }

/// The filter name the game knows ("League Start" for "League Start.filter").
fn active_filter_name(app: &AppHandle) -> Option<String> {
    let state = app.state::<AppState>();
    let store = state.store.lock().unwrap();
    let p = store.active.as_ref().and_then(|id| store.profiles.get(id))?;
    Some(p.output_file.trim_end_matches(".filter").to_string())
}

/// Types "/itemfilter <name>" into the game's chat: one keypress, one command.
fn reload_in_game(app: &AppHandle, wait_for_focus_ms: u64) -> Result<(), String> {
    let name = active_filter_name(app).ok_or("Set up a filter first")?;
    // In PoE 2 with only PoE 1 filters: don't ask PoE 2 to load a PoE 1 filter (7 Dec).
    {
        let state = app.state::<AppState>();
        let game = active_game(&state);
        let store = state.store.lock().unwrap();
        if store.active.as_ref().and_then(|id| store.profiles.get(id)).is_some_and(|p| p.game != game) {
            return Err(format!("No {} filter yet: set one up in the editor first", if game == Game::Poe2 { "PoE 2" } else { "PoE 1" }));
        }
    }
    type_in_chat(&format!("/itemfilter {name}"), wait_for_focus_ms)?;
    *LAST_SWITCH.lock().unwrap() = Some((name, std::time::SystemTime::now()));
    play_app::filter_picked(app);
    Ok(())
}

/// Types one line into the game's chat and sends it (one command per key or button
/// press, as GGG's rules ask). Only ever types into the game.
fn type_in_chat(line: &str, wait_for_focus_ms: u64) -> Result<(), String> {
    use enigo::{Direction, Enigo, Key, Keyboard, Settings};
    // Give focus a moment to return to the game (e.g. after the pop-up closes).
    let mut waited = 0;
    while !game_in_front() {
        if waited >= wait_for_focus_ms {
            return Err("Path of Exile isn't the window in front, so nothing was typed".into());
        }
        thread::sleep(Duration::from_millis(50));
        waited += 50;
    }
    let mut e = Enigo::new(&Settings::default()).map_err(err)?;
    // A key he's walking with (WASD) would land in the line.
    #[cfg(windows)]
    let _hold = key_hook::HoldKeys::start();
    let mut step = || -> enigo::InputResult<()> {
        e.key(Key::Return, Direction::Click)?;            // open chat
        thread::sleep(Duration::from_millis(40));
        e.key(Key::Control, Direction::Press)?;           // clear anything already typed
        e.key(Key::Unicode('a'), Direction::Click)?;
        e.key(Key::Control, Direction::Release)?;
        e.key(Key::Backspace, Direction::Click)?;
        e.text(line)?;
        thread::sleep(Duration::from_millis(30));
        e.key(Key::Return, Direction::Click)                // send
    };
    step().map_err(err)
}

/// Brings the game window to the front (after you click a button in one of our windows).
#[cfg(windows)]
fn focus_game() -> bool {
    use windows::core::{w, PCWSTR};
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, SetForegroundWindow};
    unsafe {
        let found = FindWindowW(w!("POEWindowClass"), PCWSTR::null())
            .or_else(|_| FindWindowW(PCWSTR::null(), w!("Path of Exile")))
            .or_else(|_| FindWindowW(PCWSTR::null(), w!("Path of Exile 2")));
        match found {
            Ok(h) if !h.is_invalid() => SetForegroundWindow(h).as_bool(),
            _ => false,
        }
    }
}
#[cfg(not(windows))]
fn focus_game() -> bool { false }

// ---------- trade helper (incoming whispers) ----------

/// Watches the game's log for trade whispers and buyers arriving, and shows them
/// in the "trades" window (without taking focus from the game).
fn start_whisper_watcher(app: AppHandle) {
    use std::io::{Read, Seek, SeekFrom};
    thread::spawn(move || {
        let mut log: Option<(PathBuf, u64)> = None;
        let mut last_look = std::time::Instant::now().checked_sub(Duration::from_secs(60)).unwrap_or_else(std::time::Instant::now);
        let mut partial = String::new();
        let mut log_game: Option<Game> = None;
        loop {
            thread::sleep(Duration::from_millis(400));
            let state = app.state::<AppState>();
            // Switched between PoE 1 and PoE 2 (7 Dec): follow the other game's log straight away.
            let game = active_game(&state);
            if log_game.is_some_and(|g| g != game) {
                log = None;
                partial.clear();
                last_look = std::time::Instant::now().checked_sub(Duration::from_secs(60)).unwrap_or_else(std::time::Instant::now);
            }
            log_game = Some(game);
            // The play windows (levelling, map tracker) read the log too, so it's always followed (22 Nov);
            // only the trade pop-ups depend on the trade helper being on.
            let trades_on = state.store.lock().unwrap().settings.trade_helper;
            if log.is_none() {
                if last_look.elapsed() < Duration::from_secs(30) { continue; }
                last_look = std::time::Instant::now();
                let poe2 = game == Game::Poe2;
                // Start at the end: only new whispers. Where you are and who you play come from the end of the log.
                log = find_log(poe2, &[]).and_then(|p| std::fs::metadata(&p).ok().map(|m| (p, m.len())));
                if let Some((p, _)) = &log { play_app::prime(&app, p); }
                continue;
            }
            let Some((path, offset)) = log.as_mut() else { continue };
            let Ok(len) = std::fs::metadata(&*path).map(|m| m.len()) else { log = None; continue };
            if len < *offset { *offset = len; continue; } // log was cleared
            if len == *offset { continue; }
            let Ok(mut f) = std::fs::File::open(&*path) else { continue };
            if f.seek(SeekFrom::Start(*offset)).is_err() { continue; }
            let mut buf = Vec::new();
            if f.take(4 * 1024 * 1024).read_to_end(&mut buf).is_err() { continue; }
            *offset += buf.len() as u64;
            partial.push_str(&String::from_utf8_lossy(&buf));
            // Keep a half-written last line for next time.
            let keep = match partial.rfind('\n') { Some(i) => partial.split_off(i + 1), None => continue };
            let lines = std::mem::replace(&mut partial, keep);
            for line in lines.lines() {
                play_app::on_line(&app, line);
                merc_app::on_line(&app, line);
                trade_buy::on_line(&app, line);
                let Some(ev) = filter_core::whispers::parse_line(line) else { continue };
                // Phone alerts work whether or not the trade pop-up is on.
                phone_app::on_log_event(&app, &ev);
                if !trades_on { continue; }
                let is_trade = matches!(&ev, filter_core::whispers::LogEvent::Whisper(w) if w.item.is_some());
                let Some(w) = app.get_webview_window("trades") else { continue };
                let _ = w.emit("trade-event", &ev);
                if is_trade && !w.is_visible().unwrap_or(false) { win_place::show_over_game(&app, &w); } // never steals focus from the game
            }
        }
    });
}

/// A trade button: Invite / Trade / Kick / Thanks. Brings the game to the front and
/// types that one command.
#[tauri::command]
async fn trade_action(app: AppHandle, action: String, name: String) -> Result<(), String> {
    let thanks = app.state::<AppState>().store.lock().unwrap().settings.thanks_message.clone();
    let line = filter_core::whispers::command(&action, &name, &thanks).ok_or("Unknown button")?;
    tauri::async_runtime::spawn_blocking(move || {
        focus_game();
        type_in_chat(&line, 1500)
    }).await.map_err(err)?
}

#[tauri::command]
fn hide_trades_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("trades") { let _ = w.hide(); }
}

#[tauri::command]
fn reload_filter(app: AppHandle, from_editor: Option<bool>) -> Result<(), String> {
    // From the editor's own button (Home): bring the game forward first, or say why it can't.
    if from_editor == Some(true) && !game_in_front() && !focus_game() {
        return Err("Switch to Path of Exile and use your reload hotkey.".into());
    }
    // Called right after the pop-up hides: wait for the game to be in front.
    reload_in_game(&app, 1500)
}

/// While batch mode is on, every item you Ctrl+C in game is sent to the list.
fn start_batch_watcher(app: AppHandle) {
    thread::spawn(move || {
        let mut last = String::new();
        loop {
            thread::sleep(Duration::from_millis(150));
            if !BATCH_ON.load(Ordering::Relaxed) {
                continue;
            }
            let text = app.clipboard().read_text().unwrap_or_default();
            if text == last {
                continue;
            }
            last = text.clone();
            if let Some(item) = read_item(&app, &text) {
                let name = item.name.clone().filter(|_| item.rarity == "Unique" || item.rarity == "Rare").map(|n| format!("{n} ({})", item.base_type)).unwrap_or_else(|| item.base_type.clone());
                let (count, added) = {
                    let mut l = BATCH_LIST.lock().unwrap();
                    let added = !l.iter().any(|x| batch_key(x) == batch_key(&item));
                    if added { l.push(item.clone()); }
                    (l.len(), added)
                };
                if added { let _ = app.emit("batch-item", &item); }
                let _ = app.emit("batch-count", BatchCount { count, last: name, added });
            }
        }
    });
}

// ---------- commands the screens call ----------

#[derive(Serialize)]
struct Overview {
    profiles: Vec<ProfileInfo>,
    active: Option<String>,
    poe1_dir: String,
    poe2_dir: String,
    batch_on: bool,
}

#[derive(Serialize)]
struct ProfileInfo {
    id: String,
    name: String,
    game: Game,
    base_file: String,
    output_file: String,
    parent: Option<String>,
    rules: Vec<RuleInfo>,
    theme: Option<String>,
    strictness: Option<u8>,
    base_version: Option<String>,
    /// Built on a file of your own from an older NeverSink: Lodestone never updates those by itself.
    old_file: Option<OldFile>,
}

/// `level`: the strictness the file was made at (None when it doesn't say).
#[derive(Serialize, Clone)]
struct OldFile { version: String, newest: String, level: Option<u8> }

/// The first lines of a filter file: its version and strictness.
fn filter_head(path: &Path) -> String {
    use std::io::Read;
    let mut head = vec![];
    if let Ok(f) = std::fs::File::open(path) { let _ = f.take(4096).read_to_end(&mut head); }
    String::from_utf8_lossy(&head).into_owned()
}

fn old_file(data_dir: &Path, p: &filter_core::profiles::Profile) -> Option<OldFile> {
    if p.strictness.is_some() { return None; }
    let head = filter_head(&filter_dir(p.game).join(&p.base_file));
    let newest: Vec<String> = std::fs::read_dir(data_dir.join("neversink").join(game_key(p.game))).ok()?.flatten()
        .filter_map(|e| neversink::version_of(&filter_head(&e.path()))).collect();
    let (version, newest) = neversink::behind(&head, &newest)?;
    Some(OldFile { version, newest, level: neversink::level_of(&head) })
}

#[derive(Serialize)]
struct RuleInfo {
    index: usize,
    label: String,
    /// What it matches and how it looks (for grouping and previews).
    detail: Option<RuleDetail>,
    /// A newer edit always wins over this one, so it never applies.
    shadowed_by: Option<String>,
    /// Switched off: listed, but left out of the filter.
    off: bool,
    /// The saved look it uses, if any.
    look: Option<String>,
}

fn rule_label(r: &Rule) -> String {
    match r {
        Rule::Override { label, .. } => label.clone(),
        Rule::MoveBase { type_path, base, to_tier, .. } if to_tier.is_empty() => {
            format!("Tier: {base} taken out of {}", type_path.join(" > "))
        }
        Rule::MoveBase { type_path, base, to_tier, .. } => {
            format!("Tier: {base} moved to {} {}", type_path.join(" > "), filter_core::tiers::tier_name(to_tier))
        }
        Rule::Tier { type_path, tier, show, actions, min_stack, min_item_tier, conds, .. } => {
            let what = match (show, actions, min_stack) {
                (Some(false), ..) => "hidden".to_string(),
                (_, Some(_), _) => "restyled".to_string(),
                (_, _, Some(n)) => format!("set to stacks of {n}+"),
                _ if min_item_tier.is_some() => format!("set to item tier {}+", min_item_tier.unwrap_or(0)),
                (Some(true), ..) => "shown".to_string(),
                _ if conds.is_some() => {
                    let c = conds.as_ref().unwrap();
                    let w: Vec<String> = c.iter().map(|(k, v)| if v.is_empty() { format!("no {} condition", filter_core::conds::name_of(k)) }
                        else { filter_core::conds::words(k, v).0 }).collect();
                    format!("set to {}", w.join(", "))
                }
                _ => "changed".to_string(),
            };
            format!("Tier: {} {} {what}", type_path.join(" > "), filter_core::tiers::tier_name(tier))
        }
    }
}

/// Tiers → Threads (24 Nov): every Thread poe.ninja prices (cheapest first), with the page's "hide if worth under"
/// line and "always show stacks of N+" (both kept in the profile's price settings, key "threads").
#[derive(Serialize)]
struct ThreadsPage { items: Vec<(String, f64)>, limit: Option<f64>, stack: Option<u32>, unit: String,
    /// What the filter really does with each: from what stack it shows (None = never), and what hides the rest.
    shows: std::collections::BTreeMap<String, ThreadShows> }
#[derive(Serialize)]
struct ThreadShows { from: Option<u32>, kind: String, label: String,
    /// Your edit hiding it, when it's in this filter (its place in My edits), else the filter it's in.
    rule: Option<usize>, parent: Option<String> }
#[tauri::command(async)]
fn get_threads(state: State<AppState>, id: String) -> Result<ThreadsPage, String> {
    let store = state.store.lock().unwrap();
    let p = store.profiles.get(&id).ok_or("Profile not found")?;
    let prices = state.prices.lock().unwrap();
    let file = prices.get(&p.game);
    let key = filter_core::prices::THREADS_KEY;
    let items = file.map(filter_core::prices::thread_prices).unwrap_or_default();
    let mut shows = std::collections::BTreeMap::new();
    if let Ok((text, _)) = render_profile(&store, &id, &filter_dir(p.game), file, None) {
        let segs = parse_filter(&text);
        for (name, _) in &items {
            let (from, why) = filter_core::preview::shows_from(&segs, "Map Fragments", name, 83);
            let why = why.unwrap_or_default();
            let mine = |q: &filter_core::profiles::Profile| q.rules.iter().position(|r| !r.is_off() && rule_label(r) == why.label);
            let rule = (why.kind == "edit").then(|| mine(p)).flatten();
            let parent = (why.kind == "edit" && rule.is_none()).then(|| store.profiles.values().find(|q| q.id != id && mine(q).is_some()).map(|q| q.name.clone())).flatten();
            shows.insert(name.clone(), ThreadShows { from, kind: why.kind, label: why.label, rule, parent });
        }
    }
    Ok(ThreadsPage {
        items, shows,
        limit: p.prices.as_ref().and_then(|s| s.section_hide.get(key).copied()),
        stack: p.prices.as_ref().and_then(|s| s.section_stack.get(key).copied()),
        unit: file.map(|f| f.unit.clone()).unwrap_or_else(|| "chaos".into()),
    })
}

/// NeverSink's tier lists for a profile, as they'll be in game (your tier edits applied).
#[tauri::command]
fn get_tiers(state: State<AppState>, id: String) -> Result<Vec<filter_core::tiers::Section>, String> {
    let store = state.store.lock().unwrap();
    let game = store.profiles.get(&id).ok_or("Profile not found")?.game;
    let prices = state.prices.lock().unwrap();
    let (text, _) = render_profile(&store, &id, &filter_dir(game), prices.get(&game), None).map_err(err)?;
    let mut s = filter_core::tiers::sections(&parse_filter(&text));
    let rules = store.resolved_rules(&id);
    filter_core::tiers::mark_changed(&mut s, &rules);
    // Items your own edits hide, whatever the tiers say.
    let hidden = filter_core::tiers::hidden_by_edits(&s, &parse_filter(&text), &rules, if game == Game::Poe1 { 83 } else { 80 });
    for (base, (from, label)) in hidden {
        let mine = |q: &filter_core::profiles::Profile| q.rules.iter().position(|r| !r.is_off() && rule_label(r) == label);
        let rule = store.profiles.get(&id).and_then(mine);
        let parent = if rule.is_none() { store.profiles.values().find(|q| q.id != id && mine(q).is_some()).map(|q| q.name.clone()) } else { None };
        for sec in s.iter_mut().filter(|x| x.group != filter_core::tiers::LEVELLING && x.tiers.iter().any(|t| t.bases.contains(&base))) {
            sec.edit_hides.insert(base.clone(), filter_core::tiers::EditHide { from, label: label.clone(), rule, parent: parent.clone() });
        }
    }
    // poe.ninja worth beside each item, and each section's "hide if worth under" line.
    if let Some(file) = prices.get(&game) {
        let hides = store.profiles.get(&id).and_then(|p| p.prices.as_ref()).map(|p| p.section_hide.clone()).unwrap_or_default();
        filter_core::tiers::attach_prices(&mut s, file, &hides);
    }
    Ok(s)
}

/// One of NeverSink's rules that isn't a tier list ("Modify rule" on e.g. white 4-links).
#[tauri::command]
fn get_rule_section(state: State<AppState>, id: String, type_path: Vec<String>) -> Result<Option<filter_core::tiers::Section>, String> {
    let store = state.store.lock().unwrap();
    let game = store.profiles.get(&id).ok_or("Profile not found")?.game;
    let prices = state.prices.lock().unwrap();
    let (text, _) = render_profile(&store, &id, &filter_dir(game), prices.get(&game), None).map_err(err)?;
    let mut s: Vec<_> = filter_core::tiers::section_at(&parse_filter(&text), &type_path).into_iter().collect();
    filter_core::tiers::mark_changed(&mut s, &store.resolved_rules(&id));
    Ok(s.pop())
}

#[tauri::command]
fn get_map_tiers(state: State<AppState>, id: String) -> Result<filter_core::tiers::MapTiers, String> {
    let store = state.store.lock().unwrap();
    let game = store.profiles.get(&id).ok_or("Profile not found")?.game;
    let prices = state.prices.lock().unwrap();
    let (text, _) = render_profile(&store, &id, &filter_dir(game), prices.get(&game), None).map_err(err)?;
    Ok(filter_core::tiers::map_tiers(&parse_filter(&text)))
}

#[derive(serde::Serialize)]
struct GearSetup {
    /// From the game's log: (name, class, level).
    character: Option<(String, String, u32)>,
    stats: Vec<filter_core::gear::StatInfo>,
    /// Gem name -> the stats it likes.
    gems: std::collections::BTreeMap<String, Vec<String>>,
    league: String,
}

/// Levelling gear helper: your character (from the log), the stat list and gems.
#[tauri::command]
fn gear_setup(state: State<AppState>) -> GearSetup {
    let character = find_log(false, &[]).and_then(|p| filter_core::area::read_character(&p));
    let league = state.prices.lock().unwrap().get(&Game::Poe1).map(|f| f.league.clone()).unwrap_or_else(|| "Standard".into());
    GearSetup {
        character,
        stats: filter_core::gear::stat_list().clone(),
        gems: filter_core::gear::gems().iter().map(|(k, v)| (k.clone(), v.stats.clone())).collect(),
        league,
    }
}

#[derive(serde::Serialize)]
struct GearPick {
    #[serde(flatten)]
    pick: filter_core::gear::Pick,
    trade: String,
    /// poe.ninja price in chaos, when known.
    price: Option<f64>,
}

#[tauri::command]
fn gear_picks(state: State<AppState>, level: u32, ahead: u32, wanted: Vec<String>, skill: Vec<String>, classes: Vec<String>) -> Vec<GearPick> {
    let prices = state.prices.lock().unwrap();
    let file = prices.get(&Game::Poe1);
    let league = file.map(|f| f.league.clone()).unwrap_or_else(|| "Standard".into());
    filter_core::gear::picks(level, ahead, &wanted, &skill, &classes).into_iter().map(|p| {
        let price = file.and_then(|f| f.items.iter().filter(|i| i.name == p.unique.name && i.base == p.unique.base)
            .map(|i| i.value).reduce(f64::min));
        GearPick { trade: filter_core::gear::trade_url(&league, &p.unique.name, &p.unique.base), price, pick: p }
    }).collect()
}

/// Opens a web page in your normal browser. Trade site links open in a tab of Lodestone's own trade page instead
/// (19 Dec 2026, he asked: "can we make our buy links open tabs in our Lodestone?"), unless he switched that off on
/// the trade page ("Buy links open: In your browser"). `title` and `icon` name the tab (else it's read from the link).
/// Off the main thread (`async`), like the trade page's own Buy (see `webtool_tab_open`: it froze the editor).
#[tauri::command(async)]
fn open_url(url: String, title: Option<String>, icon: Option<String>) -> Result<(), String> {
    if !url.starts_with("https://") { return Err("Only web links".into()); }
    if let Some(app) = APP.get() {
        let here = app.state::<AppState>().store.lock().unwrap().settings.trade_links_here;
        if here && webtools::is_trade_link(&url) { return webtools::open_trade_tab(app, url, title, icon); }
    }
    in_browser(&url)
}

/// Always your normal browser (the trade page's "Open in browser").
#[tauri::command]
fn open_in_browser(url: String) -> Result<(), String> {
    if !url.starts_with("https://") { return Err("Only web links".into()); }
    in_browser(&url)
}

fn in_browser(url: &str) -> Result<(), String> {
    #[cfg(windows)]
    let r = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", url]).spawn();
    #[cfg(not(windows))]
    let r = std::process::Command::new("xdg-open").arg(url).spawn();
    r.map(|_| ()).map_err(err)
}

// ---------- Path of Building ----------

fn pob_file(state: &AppState) -> PathBuf {
    state.store_path.with_file_name("pob.txt")
}

#[derive(serde::Serialize)]
struct PobState { build: filter_core::pob::Build, stage: usize, link: String, follow: bool,
    /// What won't work in game, per stage (build checker).
    checks: Vec<filter_core::buildcheck::StageCheck> }

fn pob_load(state: &AppState) -> Option<PobState> {
    let code = std::fs::read_to_string(pob_file(state)).ok()?;
    let build = filter_core::pob::parse(&filter_core::pob::decode(&code).ok()?).ok()?;
    let s = state.store.lock().unwrap();
    let stage = s.settings.pob_stage.unwrap_or(build.active).min(build.stages.len().saturating_sub(1));
    let checks = filter_core::buildcheck::check(&build);
    Some(PobState { build, stage, link: s.settings.pob_link.clone(), follow: s.settings.pob_follow, checks })
}

/// Your saved builds (My build page): one is shown (its code is also in pob.txt), the rest wait to be swapped in.
/// Each game has its own list and shown build (7 Dec): `active` is PoE 1's (as before), `active_poe2` PoE 2's.
#[derive(serde::Serialize, serde::Deserialize, Default)]
struct PobBuilds { active: Option<String>, list: Vec<SavedPob>, #[serde(default)] active_poe2: Option<String> }

impl PobBuilds {
    fn active_for(&self, g: Game) -> Option<&String> { match g { Game::Poe1 => self.active.as_ref(), Game::Poe2 => self.active_poe2.as_ref() } }
    fn set_active(&mut self, g: Game, id: Option<String>) { match g { Game::Poe1 => self.active = id, Game::Poe2 => self.active_poe2 = id } }
    /// This game's builds.
    fn of(&self, g: Game) -> impl Iterator<Item = &SavedPob> { self.list.iter().filter(move |e| e.game() == g) }
}

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct SavedPob {
    id: String,
    name: String,
    link: String,
    code: String,
    #[serde(default)] stage: Option<usize>,
    #[serde(default)] follow: bool,
    /// Ascendancy (or class) and level, for the list.
    #[serde(default)] class: String,
    #[serde(default)] level: u32,
    /// This build's map stash search and trade choices (5 Dec): they swap in with the build.
    #[serde(default)] map_tool: Option<filter_core::mapregex::MapTool>,
    /// The game it's for (none = PoE 1, builds saved before 7 Dec).
    #[serde(default)] game: Option<Game>,
    /// The league it was saved in (11 Dec): builds from an older league hide on My build until shown.
    #[serde(default)] league: Option<String>,
}
impl SavedPob {
    fn game(&self) -> Game { self.game.unwrap_or(Game::Poe1) }
    /// From a league that has ended. Builds saved before leagues were kept: PoE 2 ones from before 1.0 (11 Dec 2026
    /// 19:00 UTC, id "b<seconds>") count as old; PoE 1 ones as current.
    fn league_then(&self) -> Option<String> {
        self.league.clone().or_else(|| {
            let secs: u64 = self.id.trim_start_matches('b').trim_end_matches('x').parse().ok()?;
            (self.game() == Game::Poe2 && secs < 1_797_015_600).then(|| "an earlier league".to_string())
        })
    }
}

fn pob_builds_file(state: &AppState) -> PathBuf { state.store_path.with_file_name("pob_builds.json") }

fn pob_new_id(b: &PobBuilds) -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let mut id = format!("b{secs}");
    while b.list.iter().any(|e| e.id == id) { id.push('x'); }
    id
}

fn pob_class(b: &filter_core::pob::Build) -> String { if b.ascendancy.is_empty() { b.class.clone() } else { b.ascendancy.clone() } }

/// A name to start with: the build's main skill and ascendancy ("Kinetic Fusillade Hierophant").
fn pob_name(b: &filter_core::pob::Build) -> String {
    let class = pob_class(b);
    let skill = b.stages.last().and_then(|st| st.groups.iter().filter(|g| g.enabled)
        .max_by_key(|g| g.gems.iter().filter(|x| x.enabled).count())
        .and_then(|g| g.gems.iter().find(|x| x.enabled && !x.support)).map(|x| x.name.clone()));
    match skill {
        Some(sk) if class.is_empty() => sk,
        Some(sk) => format!("{sk} {class}"),
        None if class.is_empty() => "My build".into(),
        None => class,
    }
}

/// The saved list. The first time, the build you already had becomes its first entry.
fn pob_builds_load(state: &AppState) -> PobBuilds {
    let mut b: PobBuilds = filter_core::keep::load(&pob_builds_file(state)).unwrap_or_default();
    if b.list.is_empty() {
        if let Ok(code) = std::fs::read_to_string(pob_file(state)) {
            if let Some(build) = filter_core::pob::decode(&code).ok().and_then(|x| filter_core::pob::parse(&x).ok()) {
                let id = pob_new_id(&b);
                let s = state.store.lock().unwrap();
                b.list.push(SavedPob { id: id.clone(), name: pob_name(&build), link: s.settings.pob_link.clone(), code: code.trim().into(),
                    stage: s.settings.pob_stage, follow: s.settings.pob_follow, class: pob_class(&build), level: build.level, map_tool: Some(s.settings.map_tool.clone()), game: None, league: None });
                drop(s);
                b.active = Some(id);
                let _ = filter_core::keep::save(&pob_builds_file(state), &b, true);
            }
        }
    }
    b
}

/// Before swapping away, the shown build keeps the stage you were on.
fn pob_remember_stage(state: &AppState, b: &mut PobBuilds) {
    let g = active_game(state);
    let id = b.active_for(g).cloned();
    pob_remember_stage_of(state, b, id);
}
fn pob_remember_stage_of(state: &AppState, b: &mut PobBuilds, active: Option<String>) {
    let s = state.store.lock().unwrap();
    if let Some(e) = b.list.iter_mut().find(|e| Some(&e.id) == active.as_ref()) {
        e.stage = s.settings.pob_stage;
        e.follow = s.settings.pob_follow;
        e.map_tool = Some(s.settings.map_tool.clone());
    }
}

/// The map mods a build can't run (what "Suggest from my build" ticks), from its PoB code.
fn map_bad_for_build(state: &AppState, code: &str) -> Vec<i64> {
    let Some(build) = filter_core::pob::decode(code).ok().and_then(|x| filter_core::pob::parse(&x).ok()) else { return vec![] };
    let names: Vec<String> = filter_core::maps::suggest(&build).into_iter().map(|s| s.name).collect();
    map_mods(state).0.iter().filter(|m| m.danger.as_ref().is_some_and(|d| names.contains(d))).map(|m| m.id).collect()
}

/// Makes a saved build the one shown (My build, F6, Home, the levelling guide...).
fn pob_show(app: &AppHandle, state: &AppState, e: &SavedPob) -> Result<(), String> {
    std::fs::write(pob_file(state), &e.code).map_err(err)?;
    // A build with no map search of its own yet starts with the mods it can't run (6 Dec: he wanted each build's
    // ticks to fit that build, not copy the last one's). What you want in a map (quantity, tier...) carries over.
    let fresh_bad = if e.map_tool.is_none() { Some(map_bad_for_build(state, &e.code)) } else { None };
    {
        let mut s = state.store.lock().unwrap();
        s.settings.pob_link = e.link.clone();
        s.settings.pob_stage = e.stage;
        s.settings.pob_follow = e.follow;
        match (&e.map_tool, fresh_bad) {
            (Some(m), _) => s.settings.map_tool = m.clone(),
            (None, Some(bad)) => s.settings.map_tool = filter_core::mapregex::MapTool { bad: Some(bad), wants: s.settings.map_tool.wants.clone(), ..Default::default() },
            _ => {}
        }
        s.save(&state.store_path).map_err(err)?;
    }
    let _ = app.emit("pob-imported", ());
    Ok(())
}

/// Imports a PoB link (pobb.in, pastebin, poe.ninja, maxroll.gg/poe/pob) or a pasted code and shows it. `replace`: the saved build it
/// updates (the Update button); otherwise the same link updates its build, and anything else is added to the list.
#[tauri::command]
fn pob_import(app: AppHandle, state: State<AppState>, link: String, replace: Option<String>) -> Result<PobState, String> {
    let code = match filter_core::pob::raw_url(&link) {
        Some(url) => ureq::get(&url).set("User-Agent", "poe-filter-editor").timeout(Duration::from_secs(20)).call()
            .map_err(|e| format!("Couldn't download that build: {e}"))?
            .into_string().map_err(err)
            .and_then(|t| filter_core::pob::code_from_download(&t))?,
        None => link.trim().to_string(),
    };
    let build = filter_core::pob::parse(&filter_core::pob::decode(&code)?)?;
    let link = if filter_core::pob::raw_url(&link).is_some() { link.trim().to_string() } else { "(pasted code)".into() };
    let mut b = pob_builds_load(&state);
    pob_remember_stage(&state, &mut b);
    let game = active_game(&state);
    let at = replace.as_ref().and_then(|id| b.list.iter().position(|e| &e.id == id))
        .or_else(|| if link == "(pasted code)" { None } else { b.list.iter().position(|e| e.link == link && e.game() == game) });
    let entry = match at {
        Some(i) => {
            let e = &mut b.list[i];
            e.link = link;
            e.code = code.trim().into();
            e.stage = Some(build.active);
            e.class = pob_class(&build);
            e.level = build.level;
            e.clone()
        }
        None => {
            let e = SavedPob { id: pob_new_id(&b), name: pob_name(&build), link, code: code.trim().into(), stage: Some(build.active),
                follow: false, class: pob_class(&build), level: build.level, map_tool: None, game: Some(game), league: league_app::league_now(&state, game) };
            b.list.push(e.clone());
            e
        }
    };
    b.set_active(game, Some(entry.id.clone()));
    filter_core::keep::save(&pob_builds_file(&state), &b, true).map_err(err)?;
    pob_show(&app, &state, &entry)?;
    pob_load(&state).ok_or_else(|| "Couldn't read the build back".into())
}

#[derive(serde::Serialize)]
struct PobListItem { id: String, name: String, link: String, class: String, level: u32, active: bool,
    /// Saved in a league that has ended (that league's name).
    old: Option<String> }

/// The saved builds for the My build page.
#[tauri::command]
fn pob_list(state: State<AppState>) -> Vec<PobListItem> {
    let b = pob_builds_load(&state);
    let g = active_game(&state);
    let now = league_app::league_now(&state, g);
    b.of(g).map(|e| PobListItem { id: e.id.clone(), name: e.name.clone(), link: e.link.clone(), class: e.class.clone(),
        level: e.level, active: Some(&e.id) == b.active_for(g),
        old: e.league_then().filter(|l| now.as_ref().is_some_and(|n| n != l)) }).collect()
}

/// A saved build's Path of Building code, to copy or edit (28 Nov, he asked to "copy the Pobb code, and/or edit the code here").
#[tauri::command]
fn pob_code(state: State<AppState>, id: String) -> Result<String, String> {
    pob_builds_load(&state).list.into_iter().find(|e| e.id == id).map(|e| e.code).ok_or_else(|| "That build isn't saved any more".to_string())
}

/// Swaps to another saved build; the one you leave keeps its stage.
#[tauri::command]
fn pob_switch(app: AppHandle, state: State<AppState>, id: String) -> Result<(), String> {
    let mut b = pob_builds_load(&state);
    if !b.list.iter().any(|e| e.id == id) { return Err("That build isn't saved any more".into()); }
    pob_remember_stage(&state, &mut b);
    let e = b.list.iter().find(|e| e.id == id).cloned().ok_or("That build isn't saved any more")?;
    b.set_active(e.game(), Some(id));
    filter_core::keep::save(&pob_builds_file(&state), &b, true).map_err(err)?;
    pob_show(&app, &state, &e)
}

#[tauri::command]
fn pob_rename(state: State<AppState>, id: String, name: String) -> Result<(), String> {
    let name = name.trim();
    if name.is_empty() { return Err("Give it a name".into()); }
    let mut b = pob_builds_load(&state);
    if let Some(e) = b.list.iter_mut().find(|e| e.id == id) { e.name = name.chars().take(80).collect(); }
    filter_core::keep::save(&pob_builds_file(&state), &b, true).map_err(err)
}

/// Takes a build off the list. Removing the shown one shows the newest left (or none).
#[tauri::command]
fn pob_remove(app: AppHandle, state: State<AppState>, id: String) -> Result<(), String> {
    let mut b = pob_builds_load(&state);
    let g = active_game(&state);
    let was_shown = b.active_for(g).map(|s| s.as_str()) == Some(id.as_str());
    b.list.retain(|e| e.id != id);
    if !was_shown { return filter_core::keep::save(&pob_builds_file(&state), &b, true).map_err(err); }
    let last = b.of(g).last().cloned();
    b.set_active(g, last.as_ref().map(|e| e.id.clone()));
    filter_core::keep::save(&pob_builds_file(&state), &b, true).map_err(err)?;
    match last {
        Some(e) => pob_show(&app, &state, &e),
        None => pob_clear_shown(&app, &state),
    }
}

/// No build shown (none left, or none saved for this game yet).
fn pob_clear_shown(app: &AppHandle, state: &AppState) -> Result<(), String> {
    let _ = std::fs::remove_file(pob_file(state));
    {
        let mut s = state.store.lock().unwrap();
        s.settings.pob_link.clear();
        s.settings.pob_stage = None;
        s.save(&state.store_path).map_err(err)?;
    }
    let _ = app.emit("pob-imported", ());
    Ok(())
}

/// The app switched game (7 Dec): the build you leave keeps its stage, and that game's own build is shown (or none).
fn pob_follow_game(app: &AppHandle, from: Option<Game>, to: Game) {
    let state = app.state::<AppState>();
    let mut b = pob_builds_load(&state);
    if let Some(f) = from { let id = b.active_for(f).cloned(); pob_remember_stage_of(&state, &mut b, id); }
    let shown = b.active_for(to).and_then(|id| b.list.iter().find(|e| &e.id == id)).cloned();
    let _ = filter_core::keep::save(&pob_builds_file(&state), &b, true);
    let _ = match shown { Some(e) => pob_show(app, &state, &e), None => pob_clear_shown(app, &state) };
}

#[tauri::command]
fn pob_get(state: State<AppState>) -> Option<PobState> {
    pob_load(&state)
}

/// "Follow my game": move to the stage for your current act. Returns the stage shown.
#[tauri::command]
fn pob_follow_now(app: AppHandle, state: State<AppState>) -> Option<usize> {
    let p = pob_load(&state)?;
    if !p.follow { return Some(p.stage); }
    let lvl = area_level(&app)?;
    let want = filter_core::pob::stage_for(&p.build.stages, lvl)?;
    if want != p.stage {
        let mut s = state.store.lock().unwrap();
        s.settings.pob_stage = Some(want);
        let _ = s.save(&state.store_path);
    }
    Some(want)
}

#[tauri::command]
fn pob_set_follow(app: AppHandle, state: State<AppState>, on: bool) -> Result<(), String> {
    {
        let mut s = state.store.lock().unwrap();
        s.settings.pob_follow = on;
        s.save(&state.store_path).map_err(err)?;
    }
    if on { pob_follow_now(app.clone(), state); }
    let _ = app.emit("pob-stage", ());
    Ok(())
}

/// Picking a stage yourself stops following the game.
#[tauri::command]
fn pob_set_stage(app: AppHandle, state: State<AppState>, stage: usize) -> Result<(), String> {
    let mut s = state.store.lock().unwrap();
    s.settings.pob_stage = Some(stage);
    s.settings.pob_follow = false;
    s.save(&state.store_path).map_err(err)?;
    let _ = app.emit("pob-stage", stage);
    Ok(())
}

/// "Modify rule" in the quick menu: bring the main app forward on the page for that rule.
#[tauri::command]
fn open_rule(app: AppHandle, source: serde_json::Value) {
    if let Some(o) = app.get_webview_window("overlay") { let _ = o.hide(); }
    if let Some(w) = win_place::bring_up(&app) { let _ = w.emit("goto-rule", source); }
}

/// F6: show/hide the build window over the game.
fn toggle_build_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("build") {
        if w.is_visible().unwrap_or(false) {
            let back = ours_in_front(); // it had the keyboard: give it back to the game
            let _ = w.hide();
            if back { focus_game(); }
        } else {
            let _ = w.emit("build-shown", ());
            win_place::restore(app, &w);
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
}

/// A window over the game got its own key itself, so the hotkey didn't take it (23 Dec, he asked: the same key twice
/// should close it, not only Esc). Only ever hides, so it can't open the window again if the hotkey ran as well.
#[tauri::command]
fn own_key_hide(app: AppHandle, label: String) {
    match label.as_str() {
        "pricesearch" => price_search_app::price_search_hide(app, true),
        "build" | "atlas" | "level" | "tracker" | "searches" | "sheet" | "notes" | "splits" | "challenges" | "next" | "shoptab" => {
            play_app::play_hide(app, label);
            focus_game();
        }
        _ => {}
    }
}

#[tauri::command]
fn hide_build_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("build") { let _ = w.hide(); }
}

/// "Open when the passive skill tree is opened": (on, the game's tree key).
#[tauri::command]
fn build_tree_opt(state: State<AppState>) -> (bool, String) {
    let s = &state.store.lock().unwrap().settings;
    (s.build_with_tree, s.key_tree.clone())
}

#[tauri::command]
fn set_build_tree(app: AppHandle, state: State<AppState>, on: bool) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    store.settings.build_with_tree = on;
    store.save(&state.store_path).map_err(err)?;
    let _ = app.emit("build-tree-opt", on);
    Ok(())
}

/// Windows key code for a key name: letters, digits, F1-F24, Tab, Space.
#[cfg_attr(not(windows), allow(dead_code))]
fn vk_of(key: &str) -> Option<i32> {
    let k = key.trim().to_uppercase();
    let mut c = k.chars();
    match (c.next(), c.next()) {
        (Some(ch), None) if ch.is_ascii_alphanumeric() => return Some(ch as i32),
        _ => {}
    }
    if let Some(n) = k.strip_prefix('F').and_then(|n| n.parse::<i32>().ok()) {
        if (1..=24).contains(&n) { return Some(0x70 + n - 1); }
    }
    match k.as_str() { "TAB" => Some(0x09), "SPACE" => Some(0x20), _ => None }
}

/// Watches the game's passive tree key without taking it from the game (it only looks at
/// the keyboard, the game still gets the key): tree key with the game in front opens the build
/// window on its Tree tab without taking focus; the tree key or Esc closes it again.
/// Enter opens/sends chat, so the tree key is ignored while chat may be open.
#[cfg(windows)]
fn start_tree_watcher(app: AppHandle) {
    use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    thread::spawn(move || {
        let down = |vk: i32| unsafe { GetAsyncKeyState(vk) } as u16 & 0x8000 != 0;
        let (mut was_key, mut was_esc, mut was_enter) = (false, false, false);
        let mut chat = false;
        let mut opened = false; // opened by the tree key (so Esc / the key closes it)
        loop {
            let (on, key) = {
                let st = app.state::<AppState>();
                let s = &st.store.lock().unwrap().settings;
                (s.build_with_tree, s.key_tree.clone())
            };
            let vk = vk_of(&key).filter(|_| on);
            let Some(vk) = vk else { opened = false; thread::sleep(Duration::from_millis(500)); continue };
            thread::sleep(Duration::from_millis(25));
            let (k, esc, enter) = (down(vk), down(0x1B), down(0x0D));
            let front = game_in_front();
            if !front { chat = false; }
            if enter && !was_enter && front { chat = !chat; }
            if esc && !was_esc { chat = false; }
            let Some(w) = app.get_webview_window("build") else { continue };
            let shown = w.is_visible().unwrap_or(false);
            if !shown { opened = false; }
            if k && !was_key && front && !chat {
                if !shown {
                    let _ = w.emit_to("build", "build-tree", ());
                    let _ = w.emit("build-shown", ());
                    win_place::restore(&app, &w);
                    let _ = w.show();
                    focus_game(); // keep the keyboard on the game
                    opened = true;
                } else if opened {
                    let _ = w.hide();
                    opened = false;
                }
            } else if esc && !was_esc && opened && shown && front {
                let _ = w.hide();
                opened = false;
            }
            (was_key, was_esc, was_enter) = (k, esc, enter);
        }
    });
}
#[cfg(not(windows))]
fn start_tree_watcher(_app: AppHandle) {}

/// In-game panel: the stack tiers a currency can go in, and where it is now.
#[tauri::command]
fn stack_choices(app: AppHandle, base: String) -> Result<Vec<filter_core::tiers::StackChoice>, String> {
    let (live, _) = active_filters(&app).ok_or("Set up a filter first")?;
    Ok(filter_core::tiers::stack_choices(&live, &base))
}

/// Puts a currency's stacks into a tier of a stack section ("" = take it out), for the active filter.
#[tauri::command]
fn set_stack_tier(state: State<AppState>, type_path: Vec<String>, base: String, tier: String) -> Result<Vec<String>, String> {
    let id = state.store.lock().unwrap().active.clone().ok_or("Set up a filter first")?;
    move_tier_item(state, id, type_path, base, tier)
}

/// Drag & drop: move an item into another tier of the same section.
#[tauri::command]
fn move_tier_item(state: State<AppState>, id: String, type_path: Vec<String>, base: String, to_tier: String) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    remember(&state, &store, &id, &format!("Moved {base} to {}", filter_core::tiers::tier_name(&to_tier)));
    let p = store.profiles.get_mut(&id).ok_or("Profile not found")?;
    p.rules.retain(|r| !matches!(r, Rule::MoveBase { type_path: tp, base: b, .. } if *tp == type_path && *b == base));
    p.rules.push(Rule::MoveBase { type_path, base, to_tier, off: false });
    save_and_build(&state, &store, &id)
}

/// Changes several tiers of one section at once (the map panel: "hide tiers 1-5", one look for a band).
#[tauri::command]
fn set_tiers(state: State<AppState>, id: String, type_path: Vec<String>, tiers: Vec<String>, show: Option<bool>,
             style: Option<CustomStyle>, reset: bool, clear_style: Option<bool>) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    remember(&state, &store, &id, &format!("{} tiers", tiers.len()));
    let p = store.profiles.get_mut(&id).ok_or("Profile not found")?;
    for t in &tiers {
        tier_edit(&mut p.rules, &type_path, t, show, style.as_ref(), None, None, reset);
        // A highlight switched off: no look of its own, the tier rules decide.
        if clear_style == Some(true) {
            if let Some(Rule::Tier { actions, .. }) = p.rules.iter_mut().rev().find(|r| matches!(r, Rule::Tier { type_path: tp, tier, .. } if *tp == type_path && tier == t)) {
                *actions = Some(vec![]);
            }
        }
    }
    save_and_build(&state, &store, &id)
}

#[allow(clippy::too_many_arguments)]
fn tier_edit(rules: &mut Vec<Rule>, type_path: &[String], tier: &str, show: Option<bool>, style: Option<&CustomStyle>,
             min_stack: Option<u32>, min_item_tier: Option<u32>, reset: bool) {
    let same = |r: &Rule| matches!(r, Rule::Tier { type_path: tp, tier: t, .. } if tp.as_slice() == type_path && t == tier);
    let old = rules.iter().find(|r| same(r)).cloned();
    rules.retain(|r| !same(r));
    if reset {
        // Also undo items dragged into this tier.
        rules.retain(|r| !matches!(r, Rule::MoveBase { type_path: tp, to_tier, .. } if tp.as_slice() == type_path && to_tier == tier));
    } else {
        let (old_show, old_actions, old_stack, old_it, old_conds, old_look) = match old {
            Some(Rule::Tier { show, actions, min_stack, min_item_tier, conds, look, .. }) => (show, actions, min_stack, min_item_tier, conds, look), _ => (None, None, None, None, None, None) };
        rules.push(Rule::Tier { type_path: type_path.to_vec(), tier: tier.to_string(), show: show.or(old_show),
            actions: style.map(filter_core::rules::style_actions).or(old_actions), min_stack: min_stack.or(old_stack),
            min_item_tier: min_item_tier.or(old_it), conds: old_conds,
            // Any change switches it back on; a new look of its own stops it following a saved look.
            off: false, look: if style.is_some() { None } else { old_look } });
    }
}

/// Changes a step's conditions (Tiers page chips): `set` keyword -> new value ("" removes that condition),
/// `undo` puts those keywords back to NeverSink's.
#[tauri::command]
fn set_tier_conds(state: State<AppState>, id: String, type_path: Vec<String>, tier: String,
                  set: std::collections::BTreeMap<String, String>, undo: Vec<String>) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    remember(&state, &store, &id, &format!("Step {}", filter_core::tiers::tier_name(&tier)));
    let p = store.profiles.get_mut(&id).ok_or("Profile not found")?;
    tier_edit(&mut p.rules, &type_path, &tier, None, None, None, None, false);
    if let Some(Rule::Tier { conds, .. }) = p.rules.iter_mut().rev()
        .find(|r| matches!(r, Rule::Tier { type_path: tp, tier: t, .. } if *tp == type_path && *t == tier)) {
        let mut c = conds.take().unwrap_or_default();
        for k in &undo { c.remove(k); }
        c.extend(set);
        *conds = if c.is_empty() { None } else { Some(c) };
    }
    save_and_build(&state, &store, &id)
}

/// Show/hide a whole tier, give it a new look, or put it back (reset).
#[tauri::command]
fn set_tier(state: State<AppState>, id: String, type_path: Vec<String>, tier: String, show: Option<bool>,
            style: Option<CustomStyle>, min_stack: Option<u32>, min_item_tier: Option<u32>, reset: bool) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    remember(&state, &store, &id, &format!("Tier {}", filter_core::tiers::tier_name(&tier)));
    let p = store.profiles.get_mut(&id).ok_or("Profile not found")?;
    tier_edit(&mut p.rules, &type_path, &tier, show, style.as_ref(), min_stack, min_item_tier, reset);
    save_and_build(&state, &store, &id)
}

#[tauri::command]
fn overview(state: State<AppState>) -> Overview {
    let store = state.store.lock().unwrap();
    Overview {
        profiles: store
            .profiles
            .values()
            .map(|p| ProfileInfo {
                id: p.id.clone(),
                name: p.name.clone(),
                game: p.game,
                base_file: p.base_file.clone(),
                output_file: p.output_file.clone(),
                parent: p.parent.clone(),
                theme: p.theme.clone(),
                strictness: p.strictness,
                base_version: neversink::version_of(&filter_head(&filter_dir(p.game).join(&p.base_file))),
                old_file: old_file(&state.data_dir, p),
                rules: {
                    let sh = shadowed_by(&p.rules);
                    p.rules.iter().enumerate().map(|(index, r)| RuleInfo {
                        index,
                        label: rule_label(r),
                        detail: rule_detail(r),
                        shadowed_by: sh[index].map(|j| rule_label(&p.rules[j])),
                        off: r.is_off(),
                        look: r.look().map(str::to_string),
                    }).collect()
                },
            })
            .collect(),
        active: store.active.clone(),
        poe1_dir: filter_dir(Game::Poe1).display().to_string(),
        poe2_dir: filter_dir(Game::Poe2).display().to_string(),
        batch_on: BATCH_ON.load(Ordering::Relaxed),
    }
}

/// Saves, rebuilds the profile's filter, and returns any warnings.
/// Tells the filter builder which item names PoE 2 has now: every name in the downloaded NeverSink PoE 2 filters
/// (they follow the game). Names a PoE 2 filter has beyond those are left out, so it still loads after a patch.
fn load_poe2_known(state: &AppState) {
    let dir = state.data_dir.join("neversink").join(game_key(Game::Poe2));
    let mut names = std::collections::HashSet::new();
    let mut classes = std::collections::HashSet::new();
    let files: Vec<String> = std::fs::read_dir(&dir).into_iter().flatten().filter_map(Result::ok)
        .filter(|e| e.file_name().to_string_lossy().ends_with(".filter"))
        .filter_map(|e| std::fs::read_to_string(e.path()).ok()).collect();
    // Only the newest NeverSink version: a strictness nobody uses isn't kept up to date, and his Uber-Strict copy was
    // still 0.10.4 (before 1.0), so "Armoured Cap" counted as a name the game has and broke his D2-sounds filter (15 Dec).
    let ver = |t: &str| -> Vec<u32> {
        neversink::version_of(t).unwrap_or_default().split('.').map(|p| p.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().unwrap_or(0)).collect()
    };
    let newest = files.iter().map(|t| ver(t)).max().unwrap_or_default();
    for t in files.iter().filter(|t| ver(t) == newest) {
        let segs = parse_filter(t);
        names.extend(known_bases(&segs));
        classes.extend(filter_core::rules::known_classes(&segs));
    }
    if !names.is_empty() {
        // Plus every name on PoE 2's trade site (league_app::refresh_poe2_items): NeverSink doesn't name every base.
        if let Some(more) = std::fs::read_to_string(state.data_dir.join("poe2_trade_items.json")).ok()
            .and_then(|t| serde_json::from_str::<Vec<String>>(&t).ok()) { names.extend(more); }
        filter_core::profiles::set_poe2_known(names);
    }
    if !classes.is_empty() { filter_core::profiles::set_poe2_classes(classes); }
}

fn save_and_build(state: &AppState, store: &Store, id: &str) -> Result<Vec<String>, String> {
    store.save(&state.store_path).map_err(err)?;
    let game = store.profiles.get(id).ok_or("Profile not found")?.game;
    if game == Game::Poe2 { load_poe2_known(state); }
    let prices = state.prices.lock().unwrap();
    let w = build_with_prices(store, id, &filter_dir(game), prices.get(&game)).map_err(err)?;
    if let Some(p) = store.profiles.get(id) { bring_sound_files(&filter_dir(game), &p.output_file); }
    Ok(w)
}

/// Every sound file a built filter names, put next to it (15 Dec): his Diablo 2 filter names "identify.wav" etc. but
/// the files sit in OnlineFilters\ (where the game keeps online filters), and the sound picker offers files one folder
/// down ("OnlineFilters/amulet.wav"). A missing file is copied up from the folder below, and a path into a folder becomes
/// the plain name, so the game finds them whatever it does with folders.
fn bring_sound_files(dir: &Path, output: &str) {
    let path = dir.join(output);
    let Ok(text) = std::fs::read_to_string(&path) else { return };
    let mut out = text.clone();
    let mut seen = std::collections::HashSet::new();
    for line in text.lines() {
        let t = line.trim_start();
        if !t.starts_with("CustomAlertSound") { continue; }
        let Some(p) = t.split('"').nth(1) else { continue };
        if !seen.insert(p.to_string()) { continue; }
        let name = p.rsplit(['/', '\\']).next().unwrap_or(p);
        if name.is_empty() || name.contains("..") { continue; }
        if !dir.join(name).is_file() {
            let from = if p != name && !p.contains("..") && !p.contains(':') { Some(dir.join(p)).filter(|f| f.is_file()) } else { None }
                .or_else(|| std::fs::read_dir(dir).into_iter().flatten().filter_map(Result::ok)
                    .map(|e| e.path().join(name)).find(|f| f.is_file()));
            if let Some(f) = from { let _ = std::fs::copy(f, dir.join(name)); }
        }
        if p != name && dir.join(name).is_file() { out = out.replace(&format!("\"{p}\""), &format!("\"{name}\"")); }
    }
    if out != text { let _ = std::fs::write(&path, out); }
}

/// A filter file found in the game's folder (for first-time setup).
#[derive(Serialize)]
struct FoundFilter { name: String, path: String, modified: u64, neversink: bool, version: Option<String> }

#[tauri::command]
fn list_filters(state: State<AppState>, game: Game) -> Vec<FoundFilter> {
    let ours: Vec<String> = state.store.lock().unwrap().profiles.values().map(|p| p.output_file.to_lowercase()).collect();
    let mut v: Vec<FoundFilter> = std::fs::read_dir(filter_dir(game)).into_iter().flatten().filter_map(Result::ok)
        .filter(|e| e.file_name().to_string_lossy().to_lowercase().ends_with(".filter"))
        .filter(|e| !ours.contains(&e.file_name().to_string_lossy().to_lowercase()))
        .map(|e| {
            use std::io::Read;
            let mut head = String::new();
            std::fs::File::open(e.path()).ok().and_then(|f| f.take(4096).read_to_string(&mut head).ok());
            FoundFilter {
                name: e.file_name().to_string_lossy().to_string(),
                path: e.path().display().to_string(),
                modified: e.metadata().and_then(|m| m.modified()).ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0),
                neversink: head.contains("NeverSink"),
                version: neversink::version_of(&head),
            }
        })
        .collect();
    v.sort_by(|a, b| (b.neversink, b.modified).cmp(&(a.neversink, a.modified)));
    v
}

#[tauri::command]
fn create_profile(state: State<AppState>, name: String, game: Game, base_path: Option<String>, strictness: Option<u8>) -> Result<String, String> {
    let dir = filter_dir(game);
    let file_name = match (strictness, base_path) {
        (Some(level), _) => download_neversink(&state, game, level.min(6))?.0.display().to_string(),
        (None, Some(base_path)) => {
            let src = Path::new(&base_path);
            let file_name = src.file_name().ok_or("That isn't a file")?.to_string_lossy().to_string();
            // Keep the base next to the game's filters so rebuilds always find it.
            if src.parent() != Some(dir.as_path()) {
                std::fs::create_dir_all(&dir).map_err(err)?;
                std::fs::copy(src, dir.join(&file_name)).map_err(err)?;
            }
            file_name
        }
        _ => return Err("Pick a filter to start from".into()),
    };
    let mut store = state.store.lock().unwrap();
    if store.profiles.values().any(|p| p.name.eq_ignore_ascii_case(&name)) {
        return Err(format!("You already have a profile called {name}"));
    }
    let id = store.create(&name, game, &file_name);
    if let Some(p) = store.profiles.get_mut(&id) { p.strictness = strictness.map(|l| l.min(6)); }
    store.active = Some(id.clone());
    save_and_build(&state, &store, &id)?;
    Ok(id)
}

/// A share pack for a filter: its edits, saved looks, theme and price settings (never NeverSink's file).
#[derive(Serialize)]
struct PackOut { code: String, file_name: String, summary: filter_core::share::PackSummary }

#[tauri::command]
fn export_pack(state: State<AppState>, id: String) -> Result<PackOut, String> {
    let store = state.store.lock().unwrap();
    let pack = filter_core::share::export(&store, &id).ok_or("Filter not found")?;
    let safe: String = pack.name.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' { c } else { '_' }).collect();
    Ok(PackOut { code: filter_core::share::to_code(&pack), file_name: format!("{}.lodestone", safe.trim()), summary: filter_core::share::summary(&pack) })
}

/// Saves a filter's share pack as a file (where the save box said).
#[tauri::command]
fn save_pack_file(state: State<AppState>, id: String, path: String) -> Result<(), String> {
    let store = state.store.lock().unwrap();
    let pack = filter_core::share::export(&store, &id).ok_or("Filter not found")?;
    std::fs::write(&path, filter_core::share::to_file(&pack)).map_err(err)
}

/// A pack from a pasted code, or from a pack file.
fn read_pack_from(text: Option<String>, path: Option<String>) -> Result<filter_core::share::SharePack, String> {
    let text = match (text, path) {
        (Some(t), _) if !t.trim().is_empty() => t,
        (_, Some(p)) => {
            let meta = std::fs::metadata(&p).map_err(err)?;
            if meta.len() > 20_000_000 { return Err("That file is far too big to be a share pack".into()); }
            std::fs::read_to_string(&p).map_err(|_| "That file couldn't be read".to_string())?
        }
        _ => return Err("Paste a share code or pick a pack file".into()),
    };
    filter_core::share::from_text(&text)
}

/// What a pack holds, to show before importing.
#[tauri::command]
fn read_pack(text: Option<String>, path: Option<String>) -> Result<filter_core::share::PackSummary, String> {
    read_pack_from(text, path).map(|p| filter_core::share::summary(&p))
}

/// Adds a pack as a new filter on your own NeverSink file (the pack's strictness, downloaded fresh), then switches to it.
#[tauri::command]
fn import_pack(state: State<AppState>, text: Option<String>, path: Option<String>, name: String) -> Result<String, String> {
    let pack = read_pack_from(text, path)?;
    if state.store.lock().unwrap().profiles.values().any(|p| p.name.eq_ignore_ascii_case(name.trim())) {
        return Err(format!("You already have a filter called {}", name.trim()));
    }
    let (base_file, strictness) = match pack.strictness {
        Some(level) => (download_neversink(&state, pack.game, level.min(6))?.0.display().to_string(), Some(level.min(6))),
        None => {
            // Made on someone's own file: use yours for that game (the active filter's, else any).
            let store = state.store.lock().unwrap();
            let mine = store.active.as_ref().and_then(|id| store.profiles.get(id)).filter(|p| p.game == pack.game)
                .or_else(|| store.profiles.values().find(|p| p.game == pack.game))
                .ok_or("Set up a filter for that game first: the pack goes on top of your own NeverSink filter")?;
            (mine.base_file.clone(), mine.strictness)
        }
    };
    let mut store = state.store.lock().unwrap();
    let id = filter_core::share::import(&mut store, &pack, &name, &base_file, strictness)?;
    store.active = Some(id.clone());
    save_and_build(&state, &store, &id)?;
    Ok(id)
}

#[tauri::command]
fn set_active(app: AppHandle, state: State<AppState>, id: String) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    if !store.profiles.contains_key(&id) {
        return Err("Profile not found".into());
    }
    // Picking a filter for the other game puts the app in that game (builds, keys and windows follow).
    let g = store.profiles.get(&id).map(|p| p.game);
    store.active = Some(id);
    store.save(&state.store_path).map_err(err)?;
    drop(store);
    let same_game = g == Some(active_game(&state));
    if let Some(g) = g { switch_game(&app, g); }
    if same_game { play_app::filter_picked(&app); }
    Ok(())
}

#[tauri::command]
fn fork_profile(state: State<AppState>, from: String, name: String, inherit: bool) -> Result<String, String> {
    let mut store = state.store.lock().unwrap();
    if store.profiles.values().any(|p| p.name.eq_ignore_ascii_case(&name)) {
        return Err(format!("You already have a profile called {name}"));
    }
    let id = store.fork(&from, &name, inherit).ok_or("Profile not found")?;
    store.active = Some(id.clone());
    save_and_build(&state, &store, &id)?;
    Ok(id)
}

#[tauri::command]
fn delete_profile(state: State<AppState>, id: String) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    if store.profiles.values().any(|p| p.parent.as_deref() == Some(id.as_str())) {
        return Err("Another profile builds on this one. Delete or detach that first.".into());
    }
    let p = store.profiles.remove(&id).ok_or("Profile not found")?;
    if store.active.as_deref() == Some(id.as_str()) {
        store.active = store.profiles.keys().next().cloned();
    }
    store.save(&state.store_path).map_err(err)?;
    // Its filter file goes too (15 Dec: "so many filters in there now"), to the Recycle Bin so a mistake can be undone.
    // Kept when another filter writes the same file, or it's the base file something is built on.
    let still_used = store.profiles.values().any(|o| o.game == p.game
        && (o.output_file.eq_ignore_ascii_case(&p.output_file) || o.base_file.eq_ignore_ascii_case(&p.output_file)));
    let file = filter_dir(p.game).join(&p.output_file);
    if !still_used && !p.output_file.is_empty() && file.is_file() {
        trash::delete(&file).map_err(|e| format!("Deleted the filter, but couldn't remove {} from your game folder: {e}", p.output_file))?;
    }
    Ok(())
}

#[derive(Serialize)]
struct ActionResult {
    label: String,
    warnings: Vec<String>,
}

#[tauri::command]
fn apply_quick_action(
    state: State<AppState>,
    item: Item,
    action: Action,
    colour: Option<String>,
    opts: Option<MatchOpts>,
) -> Result<ActionResult, String> {
    let mut store = state.store.lock().unwrap();
    let id = store.active.clone().ok_or("Set up a profile first")?;
    let rule = quick_rule(&item, action, colour.as_deref(), &opts.unwrap_or_default());
    let label = rule_label(&rule);
    remember(&state, &store, &id, &label);
    add_rule(&mut store.profiles.get_mut(&id).ok_or("Profile not found")?.rules, rule);
    let warnings = save_and_build(&state, &store, &id)?;
    Ok(ActionResult { label, warnings })
}

/// F2 / My edits: "Only show 3+". Hides the smaller stacks and makes sure stacks of that size really show (25 Nov).
#[tauri::command]
fn only_show_stack(state: State<AppState>, item: Item, min: u32, opts: Option<MatchOpts>) -> Result<ActionResult, String> {
    let mut store = state.store.lock().unwrap();
    let id = store.active.clone().ok_or("Set up a profile first")?;
    let opts = opts.unwrap_or_default();
    let game = store.profiles.get(&id).ok_or("Profile not found")?.game;
    let name = item.base_type.clone();
    remember(&state, &store, &id, &format!("Only show {name} in stacks of {min}+"));
    let label = filter_core::rules::only_show(&mut store.profiles.get_mut(&id).ok_or("Profile not found")?.rules, &item, min, &opts);
    let (text, _) = {
        let prices = state.prices.lock().unwrap();
        render_profile(&store, &id, &filter_dir(game), prices.get(&game), None).map_err(err)?
    };
    let level = match (opts.when, game) { (filter_core::rules::When::Levelling, _) => 60, (_, Game::Poe1) => 83, _ => 80 };
    if let Some(show) = filter_core::rules::show_hidden_stacks(&parse_filter(&text), &item, min, &opts, level) {
        // Below the "stacks under N" hide it belongs to, so that one stays the newest.
        let rules = &mut store.profiles.get_mut(&id).unwrap().rules;
        let hide = rules.pop();
        add_rule(rules, show);
        rules.extend(hide);
    }
    let warnings = save_and_build(&state, &store, &id)?;
    Ok(ActionResult { label, warnings })
}

/// Saves a full custom look (colours, beam, map icon, sound) for this item.
#[tauri::command]
fn apply_custom_style(state: State<AppState>, item: Item, style: Option<CustomStyle>, opts: Option<MatchOpts>, look: Option<String>) -> Result<ActionResult, String> {
    let mut store = state.store.lock().unwrap();
    let id = store.active.clone().ok_or("Set up a profile first")?;
    // With a saved look: its colours, and the edit keeps following it.
    let saved = look.as_deref().map(|n| store.find_look(n).cloned().ok_or_else(|| format!("There's no saved look called “{n}” any more"))).transpose()?;
    let style = saved.as_ref().map(|l| l.style.clone()).or(style).ok_or("Pick a look first")?;
    let mut rule = custom_rule(&item, &style, &opts.unwrap_or_default());
    if let Some(l) = &saved { rule.use_look(&l.name, &l.style); }
    let label = rule_label(&rule);
    remember(&state, &store, &id, &label);
    add_rule(&mut store.profiles.get_mut(&id).ok_or("Profile not found")?.rules, rule);
    let warnings = save_and_build(&state, &store, &id)?;
    Ok(ActionResult { label, warnings })
}

/// F2 with "All <group>" picked (23 Nov, he chose 2A): the change goes to the rule already in charge, the NeverSink
/// tier the Tiers / Map tiers pages show, instead of a new edit on top, so the page and the game always match.
/// `show` false hides the whole tier; `style` (or the saved look `look`) restyles it.
#[tauri::command]
fn apply_to_tier(state: State<AppState>, type_path: Vec<String>, tier: String, show: bool, style: Option<CustomStyle>,
                 look: Option<String>) -> Result<ActionResult, String> {
    let mut store = state.store.lock().unwrap();
    let id = store.active.clone().ok_or("Set up a profile first")?;
    let saved = look.as_deref().map(|n| store.find_look(n).cloned().ok_or_else(|| format!("There's no saved look called “{n}” any more"))).transpose()?;
    let style = saved.as_ref().map(|l| l.style.clone()).or(style);
    let label = format!("{} (whole group)", filter_core::tiers::tier_name(&tier));
    remember(&state, &store, &id, &label);
    let p = store.profiles.get_mut(&id).ok_or("Profile not found")?;
    tier_edit(&mut p.rules, &type_path, &tier, Some(show), if show { style.as_ref() } else { None }, None, None, false);
    if let (Some(l), true) = (&saved, show) {
        if let Some(Rule::Tier { look, .. }) = p.rules.iter_mut().rev()
            .find(|r| matches!(r, Rule::Tier { type_path: tp, tier: t, .. } if *tp == type_path && *t == tier)) {
            *look = Some(l.name.clone());
        }
    }
    let warnings = save_and_build(&state, &store, &id)?;
    Ok(ActionResult { label, warnings })
}

/// The game the app is in: the title bar switch / the game window last in front (7 Dec), else the active filter's game.
fn active_game(state: &AppState) -> Game {
    let store = state.store.lock().unwrap();
    let g = store.game.or_else(|| store.active.as_ref().and_then(|id| store.profiles.get(id)).map(|p| p.game)).unwrap_or(Game::Poe1);
    IN_POE2.store(g == Game::Poe2, Ordering::Relaxed);
    g
}

/// Where a game's own saved data lives (7 Dec: "separate settings, separate profile"): PoE 1's in the data folder as
/// before, PoE 2's in its "poe2" folder. Map runs, the tracker, deaths, splits, searches, notes, cheat sheets, the stash
/// index and saved trade searches. Goes by `IN_POE2`, so it never waits for the store's lock.
pub(crate) fn game_dir(state: &AppState) -> PathBuf {
    if IN_POE2.load(Ordering::Relaxed) {
        let d = state.data_dir.join("poe2");
        let _ = std::fs::create_dir_all(&d);
        d
    } else { state.data_dir.clone() }
}

/// Before the app changes game: each game-own store is saved where it belongs and let go, so nothing of one game
/// is written into the other's files. They load again, from the new game's folder, on first use.
fn leave_game(app: &AppHandle) {
    play_app::leave_game(app);
    deaths_app::forget();
    splits_app::forget();
    challenges_app::forget();
    wealth_app::forget_index();
}

/// After the change: what loads once at the start loads again for the new game.
fn enter_game(app: &AppHandle) {
    let state = app.state::<AppState>();
    let saved = filter_core::saved::Saved::load(&game_dir(&state).join("saved_searches.json"));
    *state.saved.lock().unwrap() = saved;
    play_app::enter_game(app);
}

/// The last game `active_game` saw, for places that can't take the store's lock (the hotkey list).
static IN_POE2: AtomicBool = AtomicBool::new(false);

/// PoE 1-only features (atlas tree, map mods and tracker, crafting, Mercenaries, league mechanic reads...) are off in
/// PoE 2 (7 Dec: "nothing for PoE 1 should work in PoE 2 unless it's a crossover feature").
pub(crate) fn poe1_only_off(app: &AppHandle) -> bool { active_game(&app.state::<AppState>()) == Game::Poe2 }

/// Puts the app in PoE 1 or PoE 2. The filter being edited follows when you have one for that game
/// (the one you last edited there first). Tells every window.
fn switch_game(app: &AppHandle, game: Game) {
    let state = app.state::<AppState>();
    if active_game(&state) != game { leave_game(app); }
    let changed = {
        let mut store = state.store.lock().unwrap();
        let was = store.game.or_else(|| store.active.as_ref().and_then(|id| store.profiles.get(id)).map(|p| p.game));
        if was == Some(game) && store.game.is_some() { return; }
        // Remember the filter used in the game we're leaving, for coming back.
        if let Some((id, g)) = store.active.clone().and_then(|id| store.profiles.get(&id).map(|p| (id, p.game))) {
            store.last_filter.insert(game_key(g).into(), id);
        }
        let on_game = |store: &filter_core::profiles::Store, id: &str| store.profiles.get(id).is_some_and(|p| p.game == game);
        let active_ok = store.active.as_deref().is_some_and(|id| on_game(&store, id));
        if !active_ok {
            let back = store.last_filter.get(game_key(game)).cloned().filter(|id| on_game(&store, id));
            let first = store.profiles.values().find(|p| p.game == game).map(|p| p.id.clone());
            if let Some(id) = back.or(first) { store.active = Some(id); }
        }
        store.game = Some(game);
        IN_POE2.store(game == Game::Poe2, Ordering::Relaxed);
        let _ = store.save(&state.store_path);
        (was != Some(game), was)
    };
    let (changed, was_game) = changed;
    if changed {
        enter_game(app);
        pob_follow_game(app, was_game, game);
        // The keys for PoE 1-only windows are taken or let go, and those windows put away in PoE 2.
        IN_POE2.store(game == Game::Poe2, Ordering::Relaxed);
        let s = state.store.lock().unwrap().settings.clone();
        let _ = register_hotkeys(app, &s);
        if game == Game::Poe2 {
            for label in ["atlas", "altar", "choice", "merc"] {
                if let Some(w) = app.get_webview_window(label) { if label == "altar" { play_app::quiet_hide(&w); } else { let _ = w.hide(); } }
            }
        }
    }
    let _ = app.emit("game-changed", game);
    if changed {
        let _ = app.emit("active-changed", ());
        // Stash worth and the earnings overlay show the new game's scans and session (7 Dec).
        wealth_app::notify(app);
    }
}

#[derive(Serialize)]
struct GameMode { game: Game, auto: bool, has_filter: bool }

/// The title bar's PoE 1 / PoE 2 switch.
#[tauri::command]
fn game_mode(state: State<AppState>) -> GameMode {
    let game = active_game(&state);
    let store = state.store.lock().unwrap();
    GameMode { game, auto: store.settings.game_auto, has_filter: store.profiles.values().any(|p| p.game == game) }
}

#[tauri::command]
fn set_game(app: AppHandle, game: Game) { switch_game(&app, game); }

#[tauri::command]
fn set_game_auto(app: AppHandle, state: State<AppState>, on: bool) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    store.settings.game_auto = on;
    store.save(&state.store_path).map_err(err)?;
    drop(store);
    let _ = app.emit("game-changed", active_game(&state));
    Ok(())
}

/// Which game's window is in front: "Path of Exile 2" or "Path of Exile" (the window titles; 7 Dec).
#[cfg(windows)]
fn game_window_in_front() -> Option<Game> {
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW};
    let title = unsafe {
        let mut buf = [0u16; 256];
        let n = GetWindowTextW(GetForegroundWindow(), &mut buf).max(0) as usize;
        String::from_utf16_lossy(&buf[..n])
    };
    match title.trim() { "Path of Exile 2" => Some(Game::Poe2), "Path of Exile" => Some(Game::Poe1), _ => None }
}
#[cfg(not(windows))]
fn game_window_in_front() -> Option<Game> { None }

/// Auto-detect: when a game's window comes to the front, the app switches to that game (if "Automatic" is on).
fn start_game_watcher(app: AppHandle) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(1000));
        let Some(g) = game_window_in_front() else { continue };
        let state = app.state::<AppState>();
        let (auto, set) = { let s = state.store.lock().unwrap(); (s.settings.game_auto, s.game) };
        if auto && (set != Some(g) || active_game(&state) != g) { switch_game(&app, g); }
    });
}

/// Sound files you've put in the game's filter folder (usable as drop sounds), and one folder down (15 Dec: his PoE 2
/// folder keeps ~40 in OnlineFilters\), those as "OnlineFilters/amulet.wav": the game takes paths from the filter folder.
#[tauri::command]
fn list_sounds(state: State<AppState>) -> Vec<String> {
    let dir = filter_dir(active_game(&state));
    let is_sound = |n: &str| { let l = n.to_lowercase(); l.ends_with(".wav") || l.ends_with(".mp3") || l.ends_with(".ogg") };
    let mut v = vec![];
    for e in std::fs::read_dir(&dir).into_iter().flatten().filter_map(Result::ok) {
        let name = e.file_name().to_string_lossy().to_string();
        if e.path().is_dir() {
            for s in std::fs::read_dir(e.path()).into_iter().flatten().filter_map(Result::ok) {
                let n = s.file_name().to_string_lossy().to_string();
                if is_sound(&n) { v.push(format!("{name}/{n}")); }
            }
        } else if is_sound(&name) { v.push(name); }
    }
    // Loose files first, then each folder's.
    v.sort_by_key(|n| (n.contains('/'), n.to_lowercase()));
    v
}

/// One of the game's own drop sounds ("6", "ShDivine") as a data URL, unpacked from his game install the first time
/// (game_sounds.rs, 15 Dec). Runs off the main thread: the first time reads the game's archive.
#[tauri::command]
async fn game_sound(state: State<'_, AppState>, id: String) -> Result<String, String> {
    use base64::Engine;
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric()) { return Err("Bad sound name".into()); }
    let poe2 = active_game(&state) == Game::Poe2;
    let data = state.store_path.parent().map(|p| p.to_path_buf()).ok_or("No data folder")?;
    let bytes = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let dir = game_sounds::ensure(&data, poe2)?;
        std::fs::read(dir.join(format!("{id}.ogg"))).map_err(|_| "The game has no such sound".to_string())
    }).await.map_err(|e| e.to_string())??;
    Ok(format!("data:audio/ogg;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}
/// Sound packs: the sound files each filter in the game's folder (or one down, e.g. OnlineFilters) uses, so the picker can
/// offer "Diablo 2 sounds" as a category of its own (15 Dec, he wants his D2 sounds kept and easy to pick). Files are
/// given as `list_sounds` gives them; a pack whose files aren't on this PC is left out.
#[derive(Serialize)]
struct SoundSet { name: String, files: Vec<String> }

#[tauri::command]
fn sound_sets(state: State<AppState>) -> Vec<SoundSet> {
    let dir = filter_dir(active_game(&state));
    let ours: Vec<String> = state.store.lock().unwrap().profiles.values().map(|p| p.output_file.to_lowercase()).collect();
    let mut filters = vec![];
    for e in std::fs::read_dir(&dir).into_iter().flatten().filter_map(Result::ok) {
        let p = e.path();
        if p.is_dir() {
            if e.file_name().to_string_lossy().eq_ignore_ascii_case("LiveEditorBackups") { continue; }
            for s in std::fs::read_dir(&p).into_iter().flatten().filter_map(Result::ok) {
                if s.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("filter")) { filters.push((s.path(), e.file_name().to_string_lossy().to_string())); }
            }
        } else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("filter"))
            && !ours.contains(&e.file_name().to_string_lossy().to_lowercase()) {
            filters.push((p, String::new()));
        }
    }
    let mut sets: Vec<SoundSet> = vec![];
    for (path, sub) in filters {
        let Ok(text) = std::fs::read_to_string(&path) else { continue };
        let mut files: Vec<String> = vec![];
        for l in text.lines() {
            let t = l.trim_start();
            if !t.starts_with("CustomAlertSound") { continue; }
            let Some(f) = t.split('"').nth(1) else { continue };
            let name = f.rsplit(['/', '\\']).next().unwrap_or(f).to_string();
            // Where the file really is: beside that filter, else in the main folder.
            let found = if !sub.is_empty() && dir.join(&sub).join(&name).is_file() { Some(format!("{sub}/{name}")) }
                else if dir.join(&name).is_file() { Some(name) } else { None };
            if let Some(x) = found { if !files.contains(&x) { files.push(x); } }
        }
        if files.len() < 3 { continue; }
        files.sort_by_key(|f| f.to_lowercase());
        let stem = path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        let low = stem.to_lowercase().replace([' ', '-', '_'], "");
        let name = if low.contains("diablo2") || low.contains("d2sound") { "Diablo 2 sounds".to_string() } else { format!("Sounds from {stem}") };
        match sets.iter_mut().find(|s| s.name == name) {
            Some(s) => for f in files { if !s.files.contains(&f) { s.files.push(f); } },
            None => sets.push(SoundSet { name, files }),
        }
    }
    sets
}

/// A sound file (in the filter folder or one folder down) as a data URL so the app can play it.
#[tauri::command]
fn sound_data(state: State<AppState>, file: String) -> Result<String, String> {
    use base64::Engine;
    let parts: Vec<&str> = file.split(['/', '\\']).collect();
    if parts.len() > 2 || parts.iter().any(|p| p.is_empty() || *p == "." || *p == ".." || p.contains(':')) { return Err("Bad file name".into()); }
    let path = parts.iter().fold(filter_dir(active_game(&state)), |d, p| d.join(p));
    let bytes = std::fs::read(path).map_err(err)?;
    let mime = if file.to_lowercase().ends_with(".mp3") { "audio/mpeg" } else if file.to_lowercase().ends_with(".ogg") { "audio/ogg" } else { "audio/wav" };
    Ok(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

#[tauri::command]
fn undo_last(state: State<AppState>) -> Result<Option<String>, String> {
    let mut store = state.store.lock().unwrap();
    let id = store.active.clone().ok_or("Set up a profile first")?;
    // Undo = go back to before the latest change (any kind of change).
    let back = {
        let mut h = state.history.lock().unwrap();
        let n = h.list(&id).len();
        if n == 0 { return Ok(None); }
        let what = h.list(&id)[n - 1].what.clone();
        let current = store.profiles.get(&id).ok_or("Profile not found")?.clone();
        let p = h.go_back(&current, n - 1);
        let _ = h.save(&state.history_path);
        p.map(|p| (p, what))
    };
    let Some((profile, what)) = back else { return Ok(None) };
    store.profiles.insert(id.clone(), profile);
    save_and_build(&state, &store, &id)?;
    Ok(Some(what))
}

#[derive(Serialize)]
struct HistoryItem { index: usize, at: u64, what: String }

/// Recent changes to a filter, newest first.
#[derive(Serialize)]
struct Preview { drops: Vec<PreviewDrop>, area_level: u32, base: Option<Vec<PreviewDrop>> }

/// How sample drops (and items you've edited) look with this filter. With
/// `theme` set, previews that theme without switching to it ("" = NeverSink's own colours).
/// `compare_base`: also the same drops through the untouched base file (the Compare drops page, 16 Dec, from Eclipse).
/// Off the main thread, on a copy of the store, so a big filter never freezes the window or holds up an F2 edit.
#[tauri::command(async)]
fn preview_drops(app: AppHandle, state: State<AppState>, id: String, theme: Option<String>, area_level: Option<u32>, compare_base: Option<bool>) -> Result<Preview, String> {
    let level = area_level.or_else(|| crate::area_level(&app)).unwrap_or_else(|| fallback_area_level(&app));
    let store = state.store.lock().unwrap().clone();
    let p = store.profiles.get(&id).ok_or("Profile not found")?;
    let game = p.game;
    let prices = state.prices.lock().unwrap().get(&game).cloned();
    let theme_override = theme.as_deref().map(|t| if t.is_empty() { None } else { Some(t) });
    let (text, _) = render_profile(&store, &id, &filter_dir(game), prices.as_ref(), theme_override).map_err(err)?;
    // Your edited items first, so you can see your own changes (a linked copy's too: the ones it gets from its parent).
    let extra: Vec<Item> = store.resolved_rules(&id).iter().filter_map(rule_detail).filter(|d| !d.base_type.is_empty()).map(|d| {
        let mut it = Item { item_class: d.item_class.clone(), base_type: d.base_type.clone(),
            rarity: d.rarity.clone().unwrap_or_else(|| "Currency".into()),
            stack_size: d.min_stack.or(d.below_stack.map(|b| b.saturating_sub(1).max(1))), ..Default::default() };
        it.unidentified = matches!(it.rarity.as_str(), "Magic" | "Rare" | "Unique");
        it
    }).collect();
    // The same items, in the same order, through the untouched base file. Only when asked (Themes previews skip it).
    let base = if compare_base == Some(true) {
        let raw = std::fs::read_to_string(filter_dir(game).join(&p.base_file)).map_err(err)?;
        Some(preview(&parse_filter(&raw), &extra, game, level))
    } else { None };
    Ok(Preview { base, drops: preview(&parse_filter(&text), &extra, game, level), area_level: level })
}

/// The Themes page's cards: the same drops through this filter with every theme, so the colours are the real ones.
#[tauri::command(async)]
fn theme_cards(state: State<AppState>, id: String) -> Result<filter_core::preview::ThemeCards, String> {
    // Copies, so the app isn't held up while it works through every theme.
    let (store, game) = {
        let store = state.store.lock().unwrap();
        (store.clone(), store.profiles.get(&id).ok_or("Profile not found")?.game)
    };
    let prices = state.prices.lock().unwrap().get(&game).cloned();
    let level = if game == Game::Poe1 { 83 } else { 80 };
    filter_core::preview::theme_cards(&store, &id, &filter_dir(game), prices.as_ref(), level).map_err(err)
}

/// Item pictures for the active filter's game: name -> picture URL.
#[tauri::command]
fn get_icons(state: State<AppState>) -> std::collections::HashMap<String, String> {
    let game = active_game(&state);
    let mut m = state.icons.lock().unwrap().get(&game).cloned().unwrap_or_default();
    if game == Game::Poe1 { for (k, v) in learned_icons(&state) { m.entry(k).or_insert(v); } }
    m
}

/// Pictures poe.ninja doesn't have: Originator maps (the game marks their picture; 26 Nov he asked the price window to
/// show it). The T16 one is from his own map; other tiers are learnt from his bags as he picks them up.
const ORIGINATOR_T16: &str = "https://web.poecdn.com/gen/image/WzI4LDE0LHsiZiI6IjJESXRlbXMvTWFwcy9BdGxhczJNYXBzL05ldy9NYXBOdW1iZXJzMTYiLCJ3IjoxLCJoIjoxLCJzY2FsZSI6MSwibW4iOjI0LCJtdCI6MCwibW0iOnRydWV9XQ/29434e838e/MapNumbers16.png";

fn learned_icons(state: &AppState) -> std::collections::HashMap<String, String> {
    let mut m: std::collections::HashMap<String, String> = std::fs::read_to_string(state.data_dir.join("learned_icons.json")).ok()
        .and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    m.entry("Originator Map (Tier 16)".into()).or_insert_with(|| ORIGINATOR_T16.into());
    m
}

/// Remembers the pictures of special maps seen in his bags ("Originator Map (Tier 14)" → its URL).
pub(crate) fn learn_icons(app: &AppHandle, seen: Vec<(String, String)>) {
    let state = app.state::<AppState>();
    let mut m = learned_icons(&state);
    let mut changed = false;
    for (name, url) in seen {
        if name.starts_with("Originator ") && url.starts_with("https://") && m.get(&name) != Some(&url) { m.insert(name, url); changed = true; }
    }
    if changed { if let Ok(t) = serde_json::to_string(&m) { let _ = std::fs::write(state.data_dir.join("learned_icons.json"), t); } }
}

/// Files of the app that were damaged when it started, and what was done about it.
#[tauri::command]
fn file_trouble() -> Vec<String> { filter_core::keep::trouble() }

#[tauri::command]
fn get_history(state: State<AppState>, id: String) -> Vec<HistoryItem> {
    let h = state.history.lock().unwrap();
    h.list(&id).iter().enumerate().rev().map(|(index, e)| HistoryItem { index, at: e.at, what: e.what.clone() }).collect()
}

/// Puts a filter back the way it was before change `index` (undoable).
#[tauri::command]
fn go_back(state: State<AppState>, id: String, index: usize) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    let current = store.profiles.get(&id).ok_or("Profile not found")?.clone();
    let back = {
        let mut h = state.history.lock().unwrap();
        let p = h.go_back(&current, index).ok_or("That change isn't in the history any more")?;
        let _ = h.save(&state.history_path);
        p
    };
    store.profiles.insert(id.clone(), back);
    save_and_build(&state, &store, &id)
}

#[tauri::command]
fn delete_rule(state: State<AppState>, id: String, index: usize) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    if let Some(r) = store.profiles.get(&id).and_then(|p| p.rules.get(index)) {
        let what = format!("Removed: {}", rule_label(r));
        remember(&state, &store, &id, &what);
    }
    let p = store.profiles.get_mut(&id).ok_or("Profile not found")?;
    if index < p.rules.len() {
        p.rules.remove(index);
    }
    store.save(&state.store_path).map_err(err)?;
    rebuild_with_children(&state, &store, &[id]);
    Ok(())
}

/// Opens a saved edit for changing. With no index, finds the active
/// profile's newest edit with this label (used by the in-game pop-up).
/// `inherited`: also look in the filters this one is built on (Modify this rule, 26 Nov: his map edit was in
/// Red-Maps while he played Blasting, and it said "That edit lives in another profile"). The 4th value is the
/// name of the filter the edit was found in, when that isn't the one asked about.
#[tauri::command]
fn get_rule(state: State<AppState>, id: Option<String>, index: Option<usize>, label: Option<String>, inherited: Option<bool>)
    -> Result<(String, usize, RuleDetail, Option<String>), String> {
    let store = state.store.lock().unwrap();
    let id = id.or_else(|| store.active.clone()).ok_or("Set up a profile first")?;
    let p = store.profiles.get(&id).ok_or("Profile not found")?;
    let (home, index) = match (index, label) {
        (Some(i), _) => (p, i),
        (None, Some(l)) => {
            let mut cur = Some(p);
            let mut found = None;
            for _ in 0..20 {
                let Some(c) = cur else { break };
                if let Some(i) = c.rules.iter().rposition(|r| rule_label(r) == l) { found = Some((c, i)); break; }
                if !inherited.unwrap_or(false) { break; }
                cur = c.parent.as_deref().and_then(|pid| store.profiles.get(pid));
            }
            found.ok_or("That edit lives in another profile")?
        }
        _ => return Err("Which edit?".into()),
    };
    let detail = home.rules.get(index).and_then(rule_detail).ok_or("This edit can't be opened")?;
    let other = (home.id != id).then(|| home.name.clone());
    Ok((home.id.clone(), index, detail, other))
}

/// Saves changes to an edit, keeping its place in the list.
#[tauri::command]
fn update_rule(state: State<AppState>, id: String, index: usize, edit: RuleEdit) -> Result<ActionResult, String> {
    let mut store = state.store.lock().unwrap();
    let old = store.profiles.get(&id).ok_or("Profile not found")?.rules.get(index).ok_or("That edit no longer exists")?;
    let mut new = edited_rule(old, &edit).ok_or("This edit can't be changed")?;
    if let Some(l) = edit.look.as_deref().filter(|_| edit.show).and_then(|n| store.find_look(n)) { new.use_look(&l.name, &l.style); }
    let label = rule_label(&new);
    remember(&state, &store, &id, &format!("Changed: {label}"));
    let p = store.profiles.get_mut(&id).ok_or("Profile not found")?;
    p.rules[index] = new;
    store.save(&state.store_path).map_err(err)?;
    // Filters built on this one take the change too (the edit may be in the filter the active one is built on).
    let warnings = rebuild_with_children(&state, &store, &[id]);
    Ok(ActionResult { label, warnings })
}

#[tauri::command]
fn rebuild(state: State<AppState>, id: String) -> Result<Vec<String>, String> {
    let store = state.store.lock().unwrap();
    save_and_build(&state, &store, &id)
}

/// Where NeverSink currently places this item, e.g. "uniques > t2".
#[tauri::command]
fn locate_item(state: State<AppState>, item: Item) -> Vec<Location> {
    let store = state.store.lock().unwrap();
    let Some(p) = store.active.as_ref().and_then(|id| store.profiles.get(id)) else { return vec![] };
    std::fs::read_to_string(filter_dir(p.game).join(&p.base_file))
        .map(|base| locate(&parse_filter(&base), &item))
        .unwrap_or_default()
}

/// What the filter currently does to this item: shown or hidden, its look,
/// its sound, and whether stack size changes that.
#[tauri::command]
fn item_status(app: AppHandle, item: Item, from_screen: bool) -> Result<StatusReply, String> {
    let (live, _) = active_filters(&app).ok_or("Set up a filter first")?;
    let level = area_level(&app);
    let st = status_with_fallback(&live, &item, level, fallback_area_level(&app), from_screen);
    let stackable = is_stackable(&item) || !st.by_stack.is_empty();
    let outdated = if st.verdict.source.tier.as_deref() == Some("restex") { filter_too_old(&app, &item) } else { None };
    Ok(StatusReply { status: st, area_level: level, game_filter: game_filter(&app), stackable, outdated })
}

/// The filter in use was made before this item was in the game: what it doesn't know, and your filters that do (the copies
/// of this one first).
#[derive(Serialize)]
struct TooOld { missing: String, better: Vec<String>, id: String, old_file: Option<OldFile> }

/// 26 Dec: "It's the rule is new items not tiered yet, which I don't understand."
fn filter_too_old(app: &AppHandle, item: &Item) -> Option<TooOld> {
    let state = app.state::<AppState>();
    let store = state.store.lock().unwrap();
    let p = store.active.as_ref().and_then(|id| store.profiles.get(id))?;
    let dir = filter_dir(p.game);
    let missing = filter_core::ground::unknown_to(&std::fs::read_to_string(dir.join(&p.base_file)).ok()?, item)?;
    let mut better: Vec<(bool, String)> = store.profiles.values()
        .filter(|q| q.game == p.game && q.id != p.id)
        .filter(|q| std::fs::read_to_string(dir.join(&q.base_file)).is_ok_and(|t| filter_core::ground::unknown_to(&t, item).is_none()))
        .map(|q| (q.parent.as_ref() != Some(&p.id), q.name.clone())).collect();
    better.sort();
    Some(TooOld { missing, better: better.into_iter().map(|(_, n)| n).collect(), id: p.id.clone(), old_file: old_file(&state.data_dir, p) })
}

/// F2's "Reset to NeverSink's" (24 Nov): what it would undo for this item, and how NeverSink alone shows it.
#[derive(Serialize)]
struct ResetReply { what: Vec<String>, note: Option<String>, after: String,
    /// The filter this one starts from (NeverSink's, or your own imported one), by its file name: what Reset goes back to.
    base: String }

/// Undoes the changes that decide how this item looks, so NeverSink's own rule does: your edit for it (or the next
/// one down), your change to the NeverSink step in charge (and the item moved within that section), and changes
/// inherited from the filter this one is built on (by adding a change here that puts NeverSink's step back).
/// `apply: false` only says what it would do.
#[tauri::command(async)]
fn reset_item(app: AppHandle, item: Item, from_screen: bool, apply: bool) -> Result<ResetReply, String> {
    let state = app.state::<AppState>();
    let level = area_level(&app);
    let fallback = fallback_area_level(&app);
    let mut store = state.store.lock().unwrap();
    let id = store.active.clone().ok_or("Set up a filter first")?;
    let game = store.profiles.get(&id).ok_or("Profile not found")?.game;
    let dir = filter_dir(game);
    let prices = state.prices.lock().unwrap();
    let file = prices.get(&game);
    let saved = store.profiles[&id].rules.clone();
    let parent = store.profiles[&id].parent.clone();
    let inherited = parent.as_deref().map(|pid| store.resolved_rules(pid)).unwrap_or_default();
    let verdict = |store: &Store| -> Result<filter_core::evaluate::Verdict, String> {
        let (text, _) = render_profile(store, &id, &dir, file, None).map_err(err)?;
        Ok(status_with_fallback(&parse_filter(&text), &item, level, fallback, from_screen).verdict)
    };
    // NeverSink's own steps (theme applied, no edits at all), for putting a step back.
    let orig = {
        let p = store.profiles.get_mut(&id).unwrap();
        let (rules, par) = (std::mem::take(&mut p.rules), p.parent.take());
        let r = render_profile(&store, &id, &dir, None, None).map(|(t, _)| parse_filter(&t));
        let p = store.profiles.get_mut(&id).unwrap();
        p.rules = rules; p.parent = par;
        r.map_err(err)?
    };
    let mut what = vec![];
    let mut note = None;
    for _ in 0..6 {
        let v = verdict(&store)?;
        let src = v.source.clone();
        let own = &mut store.profiles.get_mut(&id).unwrap().rules;
        match src.kind.as_str() {
            "edit" | "preset" => {
                let name = src.label.split_once(": ").map(|x| x.1).unwrap_or(&src.label).to_string();
                if let Some(i) = own.iter().position(|r| matches!(r, Rule::Override { label, .. } if *label == src.label)) {
                    own.remove(i);
                    what.push(format!("your edit “{name}”"));
                    continue;
                }
                if inherited.iter().any(|r| matches!(r, Rule::Override { label, .. } if *label == src.label)) {
                    let pname = parent.as_deref().and_then(|p| store.profiles.get(p)).map(|p| p.name.clone()).unwrap_or_default();
                    note = Some(format!("“{name}” is an edit in {pname}, the filter this one is built on: remove it there (My edits)."));
                }
                break;
            }
            "neversink" => {
                let tier = src.tier.clone().unwrap_or_default();
                let step = format!("{} › {}", filter_core::tiers::section_title(&src.type_path).unwrap_or_else(|| src.type_path.join(" › ")),
                    filter_core::tiers::step_name(&src.type_path.join("->"), &tier));
                let mine = filter_core::rules::touching(own, &src.type_path, &tier, &item.base_type);
                for i in mine.iter().rev() { own.remove(*i); }
                let back = filter_core::rules::restore(&orig, &inherited, &src.type_path, &tier, &item.base_type);
                if !mine.is_empty() || !back.is_empty() { what.push(format!("your change to {step}")); }
                own.extend(back);
                break;
            }
            _ => {
                if src.kind == "price" {
                    // A worth line isn't a price tier (24 Nov: he was sent to Price tiers and switched those off).
                    note = Some(match &src.section {
                        Some(s) => format!("The worth line on Tiers › {s} decides this one (Modify this rule opens it)."),
                        None => "Price tiers decide this one: change it on the Price tiers page.".into(),
                    });
                }
                break;
            }
        }
    }
    let after = verdict(&store)?;
    // Named after the filter it starts from: not always NeverSink's (24 Nov, he may use his own).
    let base = std::path::Path::new(&store.profiles[&id].base_file).file_stem().map(|x| x.to_string_lossy().to_string()).unwrap_or_default();
    let after = if after.visibility == "Hide" { "hidden" } else { "shown" }.to_string();
    let new_rules = std::mem::replace(&mut store.profiles.get_mut(&id).unwrap().rules, saved);
    drop(prices);
    if apply && !what.is_empty() {
        remember(&state, &store, &id, &format!("Reset {} to NeverSink's", item.base_type));
        store.profiles.get_mut(&id).unwrap().rules = new_rules;
        save_and_build(&state, &store, &id)?;
    }
    Ok(ResetReply { what, note, after, base })
}

#[derive(Serialize)]
struct StatusReply { status: Status, area_level: Option<u32>, game_filter: Option<GameFilter>, stackable: bool, outdated: Option<TooOld> }

#[derive(Serialize)]
struct PriceInfo { league: String, updated: String, unit: String, count: usize, divine: Option<f64> }

#[derive(Serialize)]
struct PricePage { settings: PriceSettings, info: Option<PriceInfo>, game: Game,
    /// The six-step currency ladder, for "Use the six-step ladder".
    ladder: Vec<filter_core::prices::Tier>,
    /// (name, stack, worth of one) for the "on the ground today" strip.
    examples: Vec<(String, u32, f64)> }

/// Tiers page "Hide if worth under": how many of this group's priced items (one per base) are under the line.
/// Cards that don't count because too few sell: (name, value, sold), dearest first.
#[tauri::command]
fn price_thin_cards(state: State<AppState>, id: String, min_sold: f64) -> Result<Vec<(String, f64, f64)>, String> {
    let store = state.store.lock().unwrap();
    let p = store.profiles.get(&id).ok_or("Profile not found")?;
    Ok(state.prices.lock().unwrap().get(&p.game).map(|f| filter_core::prices::thin_cards(f, min_sold)).unwrap_or_default())
}

#[tauri::command]
fn price_count_below(state: State<AppState>, id: String, group: filter_core::prices::Group, limit: f64) -> Result<(usize, usize), String> {
    let store = state.store.lock().unwrap();
    let p = store.profiles.get(&id).ok_or("Profile not found")?;
    let prices = state.prices.lock().unwrap();
    let Some(file) = prices.get(&p.game) else { return Ok((0, 0)) };
    let min = p.prices.as_ref().and_then(|s| s.groups.iter().find(|g| g.group == group)).map_or(filter_core::prices::THIN_SOLD, |g| g.really_sells());
    let values = filter_core::prices::values_by_base_at(file, group, min);
    Ok((values.values().filter(|v| **v < limit).count(), values.len()))
}

/// Stash searches page ("Worth money"): poe.ninja's items in one category, dearest first, each with a short piece
/// of its name for the stash search (found in no other priced item's name). Values are in the file's unit.
#[tauri::command]
fn stash_price_list(state: State<AppState>, cat: String) -> Result<(Vec<(String, f64, String)>, String), String> {
    let game = active_game(&state);
    let prices = state.prices.lock().unwrap();
    let f = prices.get(&game).ok_or("No poe.ninja prices yet: they download when the editor starts, so try again in a minute")?;
    let all: Vec<String> = f.items.iter().map(|i| i.name.clone()).collect();
    let mut seen = std::collections::HashSet::new();
    let mut v: Vec<(String, f64)> = f.items.iter().filter(|i| i.cat == cat).map(|i| (i.name.clone(), i.value)).collect();
    v.sort_by(|a, b| b.1.total_cmp(&a.1));
    let v = v.into_iter().filter(|(n, _)| seen.insert(n.clone()))
        .map(|(n, x)| { let t = filter_core::journey::short_token(&n, &all); (n, x, t) }).collect();
    Ok((v, f.unit.clone()))
}

/// The Prices screen: this filter's tier settings and the latest price data.
#[tauri::command]
fn get_price_settings(state: State<AppState>, id: String) -> Result<PricePage, String> {
    let mut store = state.store.lock().unwrap();
    let p = store.profiles.get(&id).ok_or("Profile not found")?;
    let prices = state.prices.lock().unwrap();
    let file = prices.get(&p.game);
    let unit = file.map(|f| f.unit.clone()).unwrap_or_else(|| if p.game == Game::Poe1 { "chaos".into() } else { "exalted".into() });
    // Price tiers start with the sounds this filter already uses (his D2 sounds), until he changes them (15 Dec).
    let segs = std::fs::read_to_string(filter_dir(p.game).join(&p.output_file)).map(|t| parse_filter(&t)).unwrap_or_default();
    let fresh = default_settings(&unit);
    let mut settings = p.prices.clone().unwrap_or_else(|| fresh.clone());
    let section = |g: filter_core::prices::Group| match g {
        filter_core::prices::Group::Currency => "currency", filter_core::prices::Group::Uniques => "uniques",
        filter_core::prices::Group::DivinationCards => "divination", _ => "",
    };
    let mut ladder = filter_core::prices::ladder();
    for g in settings.groups.iter_mut() {
        let house = filter_core::prices::house_sounds(&segs, section(g.group));
        if house.is_empty() { continue; }
        if let Some(f) = fresh.groups.iter().find(|x| x.group == g.group) { filter_core::prices::use_house_sounds(&mut g.tiers, &f.tiers, &house); }
        filter_core::prices::replace_sounds(&mut g.tiers, &filter_core::prices::house_sounds_as_is(&segs, section(g.group)), &house);
        // A ladder still on its first sounds (ticked on before this) counts as fresh too.
        if g.group == filter_core::prices::Group::Currency {
            let first = filter_core::prices::ladder();
            filter_core::prices::use_house_sounds(&mut g.tiers, &first, &house);
            filter_core::prices::use_house_sounds(&mut ladder, &first, &house);
        }
    }
    // The game's voiced drop sounds in this filter's edits become its pack's sounds (his D2 copy, 15 Dec).
    let pool = filter_core::prices::pack_pool(&segs);
    let mut rules = p.rules.clone();
    let voiced = filter_core::prices::swap_voiced(&mut rules, &pool) > 0;
    // Saved tiers that just took the filter's sounds: save them, so the filter plays them too.
    let changed = voiced || p.prices.is_some() && serde_json::to_string(&p.prices).ok() != serde_json::to_string(&Some(&settings)).ok();
    let (game, info, examples) = (p.game, file.map(|f| PriceInfo { league: f.league_name.clone().unwrap_or_else(|| f.league.clone()), updated: f.updated.clone(), unit: f.unit.clone(), count: f.items.len(),
            divine: price_of(f, None, "Divine Orb", "Currency") }), file.map(filter_core::prices::stack_examples).unwrap_or_default());
    drop(prices);
    if changed {
        if let Some(p) = store.profiles.get_mut(&id) {
            if p.prices.is_some() { p.prices = Some(settings.clone()); }
            if voiced { p.rules = rules; }
        }
        let _ = save_and_build(&state, &store, &id);
    }
    Ok(PricePage { settings, info, game, ladder, examples })
}

#[tauri::command]
fn set_price_settings(state: State<AppState>, id: String, settings: PriceSettings) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    remember(&state, &store, &id, if settings.enabled { "Price tiers changed" } else { "Price tiers switched off" });
    store.profiles.get_mut(&id).ok_or("Profile not found")?.prices = Some(settings);
    save_and_build(&state, &store, &id)
}

#[tauri::command]
fn refresh_prices(app: AppHandle) -> bool {
    let changed = fetch_prices(&app);
    rebuild_priced(&app, &changed);
    !changed.is_empty()
}

/// Every unique that drops on this base, with poe.ninja prices (for unidentified / ground-read uniques).
#[tauri::command]
fn base_uniques(state: State<AppState>, base: String) -> Vec<(String, f64)> {
    let game = active_game(&state);
    let prices = state.prices.lock().unwrap();
    prices.get(&game).map(|f| { let k = chaos_per_unit(f); filter_core::prices::uniques_on_base(f, &base).into_iter().map(|(n, v)| (n, v * k)).collect() }).unwrap_or_default()
}

/// Awakened-style "related items" for the Ctrl+D window: a fragment's set or parts, and the boss's drops, with prices
/// (PoE 2: the rest of its family, e.g. the other omens).
#[tauri::command]
fn related_items(state: State<AppState>, name: String) -> Option<filter_core::related::Related> {
    let game = active_game(&state);
    let prices = state.prices.lock().unwrap();
    let f = prices.get(&game)?;
    // Money is counted in chaos in the front end (PoE 2's price file is in exalted).
    let k = filter_core::prices::chaos_per_unit(f);
    let mut r = filter_core::related::related(f, &name)?;
    let to_c = |v: &mut Option<f64>| { if let Some(x) = v.as_mut() { *x *= k } };
    to_c(&mut r.own);
    for p in r.group.iter_mut().chain(r.drops.iter_mut()).chain(r.made_from.iter_mut()).chain(r.makes.iter_mut()) { to_c(&mut p.value) }
    Some(r)
}

/// Crafting page: base names for the search box.
#[tauri::command]
fn craft_bases() -> Vec<String> { filter_core::craft::base_names() }

/// PoE 2 Crafting page (17 Dec, idea from Arbiter): base names, a copied item, what can roll and the ways to a mod.
/// Prices in exalted (PoE 2's price file).
#[tauri::command]
fn craft2_bases() -> Vec<String> { filter_core::craft2::base_names() }
#[tauri::command]
fn craft2_start(text: String) -> Option<filter_core::craft2::Start> { filter_core::craft2::start(&text) }
#[tauri::command]
async fn craft2_pool(state: State<'_, AppState>, base: String, ilvl: u32, have: Vec<String>, rarity: String) -> Result<Option<filter_core::craft2::Pool>, String> {
    let f = state.prices.lock().unwrap().get(&Game::Poe2).cloned();
    let price = move |n: &str| f.as_ref().and_then(|f| price_of(f, None, n, ""));
    tauri::async_runtime::spawn_blocking(move || filter_core::craft2::pool(&base, ilvl, &have, &rarity, &price)).await.map_err(|e| e.to_string())
}
#[tauri::command]
async fn craft2_ways(state: State<'_, AppState>, base: String, ilvl: u32, key: String, min_tier: u32, have: Vec<String>, rarity: String) -> Result<Vec<filter_core::craft::Way>, String> {
    let f = state.prices.lock().unwrap().get(&Game::Poe2).cloned();
    let price = move |n: &str| f.as_ref().and_then(|f| price_of(f, None, n, ""));
    tauri::async_runtime::spawn_blocking(move || filter_core::craft2::ways(&base, ilvl, &key, min_tier, &have, &rarity, &price)).await.map_err(|e| e.to_string())
}

/// Crafting page: a copied item's base, item level, influences and mods.
#[tauri::command]
fn craft_start(text: String) -> Option<filter_core::craft::Start> { filter_core::craft::start(&text) }

/// Crafting page: what can roll on a base, with essence / bench / fossil options and Chaos Orb odds.
#[tauri::command]
async fn craft_pool(state: State<'_, AppState>, base: String, ilvl: u32, influences: Vec<String>, have: Vec<String>) -> Result<Option<filter_core::craft::Pool>, String> {
    let f = state.prices.lock().unwrap().get(&Game::Poe1).cloned();
    let price = move |n: &str| f.as_ref().and_then(|f| price_of(f, None, n, ""));
    tauri::async_runtime::spawn_blocking(move || filter_core::craft::pool(&base, ilvl, &influences, &have, &price)).await.map_err(|e| e.to_string())
}

/// Crafting page: the ways to get one mod, cheapest first.
#[tauri::command]
async fn craft_ways(state: State<'_, AppState>, base: String, ilvl: u32, influences: Vec<String>, key: String, min_tier: u32, have: Vec<String>, rarity: String) -> Result<Vec<filter_core::craft::Way>, String> {
    let f = state.prices.lock().unwrap().get(&Game::Poe1).cloned();
    let price = move |n: &str| f.as_ref().and_then(|f| price_of(f, None, n, ""));
    tauri::async_runtime::spawn_blocking(move || filter_core::craft::ways(&base, ilvl, &influences, &key, min_tier, &have, &rarity, &price)).await.map_err(|e| e.to_string())
}

/// Crafting page: every route to make an item with these mods (lock, essence, magic, fracture, Eldritch…), cheapest first.
#[tauri::command]
async fn craft_routes(state: State<'_, AppState>, base: String, ilvl: u32, influences: Vec<String>, targets: Vec<(String, u32)>, have: Vec<String>) -> Result<Option<filter_core::craft::routes::Routes>, String> {
    let f = state.prices.lock().unwrap().get(&Game::Poe1).cloned();
    let price = move |n: &str| f.as_ref().and_then(|f| price_of(f, None, n, ""));
    tauri::async_runtime::spawn_blocking(move || filter_core::craft::routes::routes(&base, ilvl, &influences, &targets, &have, &price)).await.map_err(|e| e.to_string())
}

/// Crafting page, "What now?": the copied item against the plan: the next click, what's left to spend, warnings.
#[tauri::command]
async fn craft_now(state: State<'_, AppState>, text: String, targets: Vec<(String, u32)>) -> Result<Option<filter_core::craft::now::WhatNow>, String> {
    let f = state.prices.lock().unwrap().get(&Game::Poe1).cloned();
    let price = move |n: &str| f.as_ref().and_then(|f| price_of(f, None, n, ""));
    tauri::async_runtime::spawn_blocking(move || filter_core::craft::now::what_now(&text, &targets, &price)).await.map_err(|e| e.to_string())
}

/// Crafting page: a stash search that lights up the item when a planned mod rolls (craft in your stash tab).
#[tauri::command]
async fn craft_search(state: State<'_, AppState>, base: String, ilvl: u32, influences: Vec<String>, targets: Vec<(String, u32)>, all: bool) -> Result<Option<filter_core::craft::search::CraftSearch>, String> {
    let f = state.prices.lock().unwrap().get(&Game::Poe1).cloned();
    let price = move |n: &str| f.as_ref().and_then(|f| price_of(f, None, n, ""));
    tauri::async_runtime::spawn_blocking(move || filter_core::craft::pool(&base, ilvl, &influences, &[], &price)
        .map(|p| filter_core::craft::search::craft_search(&p, &targets, all))).await.map_err(|e| e.to_string())
}

/// Every mod a regular jewel can roll (Tiers → Jewels → "Jewels with my mods").
#[tauri::command]
fn jewel_mods() -> Vec<filter_core::craft::JewelMod> {
    filter_core::craft::jewel_mods()
}

/// Crafting page: what an item like the copied one costs on the trade site (the same search as Ctrl+D), to compare
/// with crafting it. One search, only when you click.
#[tauri::command(async)]
fn craft_buy(app: AppHandle, text: String) -> Result<TradeResult, String> {
    let (poe2, _) = trade_league(&app);
    let index = trade_api::stats(&app.state::<AppState>().data_dir, poe2)?;
    let setup = filter_core::trade::setup(&text, &index).ok_or("That doesn't look like an item")?;
    trade_search(app, setup, None)
}

/// Crafting page with no copied item: what an item with the planned mods costs to buy (each mod at its chosen tier's
/// lowest roll or better), to compare with crafting it.
#[tauri::command(async)]
fn craft_buy_plan(app: AppHandle, base: String, ilvl: u32, influences: Vec<String>, targets: Vec<(String, u32)>) -> Result<TradeResult, String> {
    let price = |_: &str| None;
    let pool = filter_core::craft::pool(&base, ilvl, &influences, &[], &price).ok_or("Unknown base")?;
    let text = filter_core::craft::search::plan_item_text(&pool, &targets);
    let (poe2, _) = trade_league(&app);
    let index = trade_api::stats(&app.state::<AppState>().data_dir, poe2)?;
    let mut setup = filter_core::trade::setup(&text, &index).ok_or("Couldn't make a search for these mods")?;
    // Every planned mod counts, at least the tier's lowest roll.
    for f in setup.filters.iter_mut() { if !f.junk { f.enabled = true; f.min = Some(f.value); } }
    trade_search(app, setup, None)
}

/// Crafting page calculator: the chance each method gives several mods at once.
#[tauri::command]
async fn craft_plan(state: State<'_, AppState>, base: String, ilvl: u32, influences: Vec<String>, targets: Vec<(String, u32)>) -> Result<Vec<filter_core::craft::Way>, String> {
    let f = state.prices.lock().unwrap().get(&Game::Poe1).cloned();
    let price = move |n: &str| f.as_ref().and_then(|f| price_of(f, None, n, ""));
    tauri::async_runtime::spawn_blocking(move || filter_core::craft::plan(&base, ilvl, &influences, &targets, &price)).await.map_err(|e| e.to_string())
}

/// What poe.ninja says this item is worth (for the pop-up).
#[tauri::command]
fn item_price(state: State<AppState>, item: Item) -> Option<(f64, String, Option<f64>)> {
    let game = active_game(&state);
    let prices = state.prices.lock().unwrap();
    let f = prices.get(&game)?;
    // A unique whose versions differ: the cheapest, and the most it could be.
    let high = item.name.as_deref().filter(|_| item.rarity == "Unique").and_then(|n| filter_core::prices::unique_price(f, n, &item.base_type, None)).and_then(|u| u.high);
    price_of(f, item.name.as_deref(), &item.base_type, &item.rarity).map(|v| (v, f.unit.clone(), high))
}

#[derive(Serialize)]
struct Mover { name: String, cat: String, each: f64, change: f64, points: Vec<f64> }
#[derive(Serialize)]
struct Movers { against: &'static str, rows: Vec<Mover>, divine: Option<f64> }

/// Home's "Biggest movers" and its all-prices list (17 Dec, from Arbiter): stackable things poe.ninja has a week of
/// prices for, that enough people trade, biggest rise first. `each` is chaos. poe.ninja measures PoE 2 against
/// Divine Orbs (the Divine's own row against chaos, so it's left out) and PoE 1 against Chaos Orbs.
#[tauri::command]
fn price_movers(state: State<AppState>) -> Movers {
    let game = active_game(&state);
    let prices = state.prices.lock().unwrap();
    let poe2 = game == Game::Poe2;
    let Some(f) = prices.get(&game) else { return Movers { against: if poe2 { "Divine Orbs" } else { "Chaos Orbs" }, rows: Vec::new(), divine: None } };
    const CATS1: &[&str] = &["Currency", "Fragment", "Essence", "Fossil", "Resonator", "Oil", "DeliriumOrb", "Omen", "Invitation", "Tattoo",
        "DivinationCard", "Artifact", "AllflameEmber", "Astrolabe"];
    const CATS2: &[&str] = &["Currency", "Ritual", "Breach", "Delirium", "Abyss", "Expedition", "Essences", "Runes", "SoulCores",
        "Fragments", "Verisium", "Idols", "UncutGems", "Forgemarks"];
    let k = filter_core::prices::chaos_per_unit(f);
    let mut rows: Vec<Mover> = Vec::new();
    for i in &f.items {
        let (Some(points), Some(change)) = (&i.trend, i.change) else { continue };
        if points.len() < 3 || !(if poe2 { CATS2 } else { CATS1 }).contains(&i.cat.as_str()) { continue; }
        if i.name == if poe2 { "Divine Orb" } else { "Chaos Orb" } { continue; }
        // Enough worth and enough trade that the line means something: 2c / 1ex each, and 500c / 300ex traded
        // (cards have no trade count: 30 listed).
        let traded = match i.volume { Some(v) => v >= if poe2 { 300.0 } else { 500.0 }, None => i.listings.unwrap_or(0) >= 30 };
        if i.value < if poe2 { 1.0 } else { 2.0 } || !traded { continue; }
        if rows.iter().any(|r| r.name == i.name) { continue; }
        rows.push(Mover { name: i.name.clone(), cat: i.cat.clone(), each: i.value * k, change, points: points.clone() });
    }
    rows.sort_by(|a, b| b.change.total_cmp(&a.change));
    let divine = price_of(f, None, "Divine Orb", "Currency").map(|v| v * k);
    Movers { against: if poe2 { "Divine Orbs" } else { "Chaos Orbs" }, rows, divine }
}

#[derive(Serialize)]
struct ThemeList { builtin: Vec<Theme>, custom: Vec<Theme> }

#[tauri::command]
fn list_themes(state: State<AppState>) -> ThemeList {
    ThemeList { builtin: builtin_themes(), custom: state.store.lock().unwrap().themes.clone() }
}

/// Picks a theme for a filter (None = NeverSink's own look) and rebuilds it.
/// What a filter is built on: NeverSink at a strictness (downloaded and kept
/// up to date), or a file of your own (e.g. a FilterBlade download).
/// Off the main thread: it downloads, and F2's box can ask for it while you play.
#[tauri::command(async)]
fn set_base(state: State<AppState>, id: String, strictness: Option<u8>, file_path: Option<String>) -> Result<SetBaseResult, String> {
    let (game, old_file) = {
        let store = state.store.lock().unwrap();
        let p = store.profiles.get(&id).ok_or("Profile not found")?;
        // Built on your own file (e.g. FilterBlade's): read it, to keep its sounds when moving onto NeverSink.
        let old = if p.strictness.is_none() {
            let f = Path::new(&p.base_file);
            std::fs::read_to_string(if f.is_absolute() { f.to_path_buf() } else { filter_dir(p.game).join(f) }).ok()
        } else { None };
        (p.game, old)
    };
    let (base_file, level) = match (strictness, file_path) {
        (Some(level), _) => {
            let level = level.min(6);
            let (path, _, _) = download_neversink(&state, game, level)?;
            (path.display().to_string(), Some(level))
        }
        (None, Some(f)) => {
            let src = Path::new(&f);
            let dir = filter_dir(game);
            let name = src.file_name().ok_or("That isn't a file")?.to_string_lossy().to_string();
            if src.parent() != Some(dir.as_path()) {
                std::fs::create_dir_all(&dir).map_err(err)?;
                std::fs::copy(src, dir.join(&name)).map_err(err)?;
            }
            (name, None)
        }
        _ => return Err("Pick a strictness or a file".into()),
    };
    let mut store = state.store.lock().unwrap();
    let what = match level { Some(l) => format!("Built on NeverSink {}", neversink::STRICTNESS_NAMES[l as usize]), None => format!("Built on {base_file}") };
    remember(&state, &store, &id, &what);
    // From your own file onto NeverSink (13 Dec, his "Red maps - d2 sounds"): the file's sounds become edits.
    let mut sounds = match (&old_file, level) {
        (Some(old), Some(_)) => std::fs::read_to_string(&base_file).ok()
            .map(|new| filter_core::carry::sounds(&parse_filter(old), &parse_filter(&new))),
        _ => None,
    }.unwrap_or_default();
    // A sound pack's voiced game sounds ("Regal Orb!") come across as the pack's own sounds (15 Dec).
    if let Some(old) = &old_file { filter_core::prices::swap_voiced(&mut sounds.rules, &filter_core::prices::pack_pool(&parse_filter(old))); }
    let p = store.profiles.get_mut(&id).ok_or("Profile not found")?;
    p.base_file = base_file;
    p.strictness = level;
    for r in &sounds.rules { if !p.rules.contains(r) { p.rules.push(r.clone()); } }
    let warnings = save_and_build(&state, &store, &id)?;
    // Filters that follow this one use its edits too.
    let follow: Vec<String> = store.profiles.values().filter(|p| p.parent.as_deref() == Some(id.as_str())).map(|p| p.id.clone()).collect();
    for f in follow { let _ = save_and_build(&state, &store, &f); }
    Ok(SetBaseResult { warnings, sounds_kept: sounds.kept, sounds_skipped: sounds.skipped })
}

#[derive(Serialize)]
struct SetBaseResult { warnings: Vec<String>, sounds_kept: usize, sounds_skipped: Vec<String> }

#[tauri::command]
fn set_profile_theme(state: State<AppState>, id: String, name: Option<String>) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    remember(&state, &store, &id, &format!("Theme: {}", name.as_deref().unwrap_or("NeverSink's own colours")));
    store.profiles.get_mut(&id).ok_or("Profile not found")?.theme = name;
    save_and_build(&state, &store, &id)
}

/// Copy a filter's look from the other game (7 Dec): theme, tier looks, item looks, optionally hides. `apply` false only
/// says what would be copied; true adds it to `to` as ordinary edits (one undo step) and rebuilds that filter.
#[tauri::command]
fn carry_look(state: State<AppState>, from: String, to: String, opts: filter_core::carry::CarryOpts, apply: bool)
    -> Result<filter_core::carry::CarryReport, String> {
    let mut store = state.store.lock().unwrap();
    let src = store.profiles.get(&from).ok_or("Filter not found")?;
    let dst = store.profiles.get(&to).ok_or("Filter not found")?;
    let gname = |g: Game| if g == Game::Poe2 { "poe2" } else { "poe1" };
    let read = |p: &filter_core::profiles::Profile| std::fs::read_to_string(filter_dir(p.game).join(&p.base_file))
        .map_err(|e| format!("Couldn't read {}'s filter file: {e}", p.name));
    let (src_text, dst_text) = (read(src)?, read(dst)?);
    let builtin = builtin_themes();
    let theme = src.theme.as_deref().and_then(|n| filter_core::themes::find_theme(n, &store.themes, &builtin)).cloned();
    let report = filter_core::carry::carry(&parse_filter(&src_text), &store.resolved_rules(&from), theme.as_ref(), gname(src.game),
        &parse_filter(&dst_text), &dst_text, &store.resolved_rules(&to), gname(dst.game), &opts);
    if !apply { return Ok(report); }
    let from_name = src.name.clone();
    remember(&state, &store, &to, &format!("Copied the look of \"{from_name}\""));
    if let Some(t) = &report.new_theme {
        if !store.themes.iter().any(|x| x.name == t.name) { store.themes.push(t.clone()); }
    }
    let p = store.profiles.get_mut(&to).ok_or("Filter not found")?;
    if report.theme.is_some() { p.theme = report.theme.clone(); }
    p.rules.extend(report.rules.iter().cloned());
    save_and_build(&state, &store, &to)?;
    Ok(report)
}

/// Rebuilds every filter using one of these themes.
fn rebuild_using(state: &AppState, store: &Store, names: &[String]) {
    let ids: Vec<String> = store.profiles.values()
        .filter(|p| p.theme.as_ref().map(|t| names.contains(t)).unwrap_or(false)).map(|p| p.id.clone()).collect();
    for id in ids { let _ = save_and_build(state, store, &id); }
}

/// Saves one of your themes (new, or replacing `old_name`).
#[tauri::command]
fn save_theme(state: State<AppState>, theme: Theme, old_name: Option<String>) -> Result<(), String> {
    let name = theme.name.trim().to_string();
    if name.is_empty() { return Err("Give your theme a name".into()); }
    if builtin_themes().iter().any(|t| t.name.eq_ignore_ascii_case(&name)) {
        return Err(format!("“{name}” is a built-in theme; pick another name"));
    }
    if theme.levels.len() != 6 { return Err("A theme needs all six levels".into()); }
    let mut store = state.store.lock().unwrap();
    let replacing = old_name.clone().unwrap_or_else(|| name.clone());
    if store.themes.iter().any(|t| t.name.eq_ignore_ascii_case(&name) && !t.name.eq_ignore_ascii_case(&replacing)) {
        return Err(format!("You already have a theme called “{name}”"));
    }
    store.themes.retain(|t| t.name != replacing);
    store.themes.push(Theme { name: name.clone(), ..theme });
    for p in store.profiles.values_mut() {
        if p.theme.as_deref() == Some(replacing.as_str()) { p.theme = Some(name.clone()); }
    }
    store.save(&state.store_path).map_err(err)?;
    rebuild_using(&state, &store, &[name]);
    Ok(())
}

#[tauri::command]
fn delete_theme(state: State<AppState>, name: String) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    store.themes.retain(|t| t.name != name);
    let ids: Vec<String> = store.profiles.values().filter(|p| p.theme.as_deref() == Some(name.as_str())).map(|p| p.id.clone()).collect();
    for id in &ids { if let Some(p) = store.profiles.get_mut(id) { p.theme = None; } }
    store.save(&state.store_path).map_err(err)?;
    for id in ids { let _ = save_and_build(&state, &store, &id); }
    Ok(())
}

/// Rebuilds these filters and every filter that builds on one of them.
fn rebuild_with_children(state: &AppState, store: &Store, changed: &[String]) -> Vec<String> {
    let ids: Vec<String> = store.profiles.keys().filter(|id| {
        let mut cur = store.profiles.get(*id);
        let mut n = 0;
        while let Some(p) = cur {
            if changed.contains(&p.id) { return true; }
            n += 1;
            if n > 20 { break; }
            cur = p.parent.as_deref().and_then(|pid| store.profiles.get(pid));
        }
        false
    }).cloned().collect();
    ids.iter().flat_map(|id| save_and_build(state, store, id).unwrap_or_else(|e| vec![e])).collect()
}

#[derive(Serialize)]
struct LookInfo { name: String, style: CustomStyle, used_by: usize }

/// Your saved looks ("My chase look"), with how many edits use each.
#[tauri::command]
fn list_looks(state: State<AppState>) -> Vec<LookInfo> {
    let store = state.store.lock().unwrap();
    store.looks.iter().map(|l| LookInfo { name: l.name.clone(), style: l.style.clone(), used_by: store.look_uses(&l.name) }).collect()
}

/// Saves a look (new, changed, or renamed from `old_name`); every edit using it changes too.
#[tauri::command]
fn save_look(state: State<AppState>, look: SavedLook, old_name: Option<String>) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    let changed = store.save_look(look, old_name.as_deref())?;
    store.save(&state.store_path).map_err(err)?;
    Ok(rebuild_with_children(&state, &store, &changed))
}

/// Deletes a saved look. Edits that used it keep their colours.
#[tauri::command]
fn delete_look(state: State<AppState>, name: String) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    store.delete_look(&name);
    store.save(&state.store_path).map_err(err)
}

/// Switches an edit off (kept in the list, left out of the filter) or back on.
#[tauri::command]
fn set_rule_off(state: State<AppState>, id: String, index: usize, off: bool) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    let label = rule_label(store.profiles.get(&id).ok_or("Profile not found")?.rules.get(index).ok_or("That edit no longer exists")?);
    remember(&state, &store, &id, &format!("{}: {label}", if off { "Switched off" } else { "Switched on" }));
    store.profiles.get_mut(&id).ok_or("Profile not found")?.rules[index].set_off(off);
    store.save(&state.store_path).map_err(err)?;
    Ok(rebuild_with_children(&state, &store, &[id]))
}

/// Points an edit at a saved look (it takes that look now and follows later changes), or with no look stops following one.
#[tauri::command]
fn set_rule_look(state: State<AppState>, id: String, index: usize, look: Option<String>) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    let saved = look.as_deref().map(|n| store.find_look(n).cloned().ok_or_else(|| format!("There's no saved look called “{n}” any more"))).transpose()?;
    let label = rule_label(store.profiles.get(&id).ok_or("Profile not found")?.rules.get(index).ok_or("That edit no longer exists")?);
    remember(&state, &store, &id, &format!("Look changed: {label}"));
    let r = &mut store.profiles.get_mut(&id).ok_or("Profile not found")?.rules[index];
    match &saved {
        Some(l) => if !r.use_look(&l.name, &l.style) { return Err("A hidden edit has no look to change".into()); },
        None => r.drop_look(),
    }
    store.save(&state.store_path).map_err(err)?;
    Ok(rebuild_with_children(&state, &store, &[id]))
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> Settings {
    state.store.lock().unwrap().settings.clone()
}

/// Just the shop automation speed, saved on its own so the slider (My shop window) doesn't have to send the
/// whole settings back and re-register every hotkey each time he nudges it. 1.0 is normal; higher is faster.
#[tauri::command]
fn set_shop_speed(state: State<AppState>, speed: f32) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    store.settings.shop_speed = speed.clamp(0.5, 2.0);
    store.save(&state.store_path).map_err(err)
}

#[tauri::command]
fn save_settings(app: AppHandle, state: State<AppState>, settings: Settings) -> Result<(), String> {
    let old = state.store.lock().unwrap().settings.clone();
    if let Err(e) = register_hotkeys(&app, &settings) {
        let _ = register_hotkeys(&app, &old); // put the working keys back
        return Err(e);
    }
    let mut store = state.store.lock().unwrap();
    // The league is changed on its own (league_set): the page's copy may be older. So are the earnings tabs (they move).
    store.settings = Settings { fallback_area_level: settings.fallback_area_level.clamp(1, 86), leagues: old.leagues.clone(),
        wealth_tabs: old.wealth_tabs.clone(), gold_rares: old.gold_rares.clone(), ..settings };
    store.save(&state.store_path).map_err(err)?;
    // A lower safety-net limit can show hidden items now, not in an hour.
    let (n, o) = (&store.settings, &old);
    if (n.hide_guard_chaos, &n.hide_guard_unit, n.hide_guard_poe2, &n.hide_guard_poe2_unit) != (o.hide_guard_chaos, &o.hide_guard_unit, o.hide_guard_poe2, &o.hide_guard_poe2_unit) {
        drop(store);
        let app2 = app.clone();
        thread::spawn(move || rescue_by_price(&app2));
    }
    Ok(())
}

/// Asks Claude (with the player's own key) to read a request into a `Request`.
/// Returns None on any problem, so the offline reader takes over.
fn ask_claude(key: &str, text: &str) -> Option<Request> {
    let call = |forced: bool| -> Result<serde_json::Value, ureq::Error> {
        let mut tool = claude_tool();
        tool["strict"] = serde_json::json!(true);
        let mut body = serde_json::json!({
            "model": "claude-haiku-5-5",
            "max_tokens": 300,
            "system": "You turn a Path of Exile player's loot filter request into exactly one make_rule call. \
                Use the game's own names for items and item types (e.g. 'Two Hand Maces', 'Chaos Orb', 'Divination Cards', 'Gold'). \
                Default to highlight when they want something to stand out or be easier to see.",
            "tools": [tool],
            "messages": [{"role": "user", "content": text}],
        });
        if forced { body["tool_choice"] = serde_json::json!({"type": "tool", "name": "make_rule"}); }
        let resp = ureq::post("https://api.anthropic.com/v1/messages")
            .set("x-api-key", key).set("anthropic-version", "2023-06-01").set("content-type", "application/json")
            .timeout(Duration::from_secs(20)).send_json(body)?;
        Ok(resp.into_json::<serde_json::Value>().unwrap_or_default())
    };
    // Some models refuse a forced tool; ask again without forcing if so.
    let reply = match call(true) {
        Ok(v) => v,
        Err(ureq::Error::Status(400, _)) => call(false).ok()?,
        Err(_) => return None,
    };
    let input = reply["content"].as_array()?.iter().find(|b| b["type"] == "tool_use")?["input"].clone();
    serde_json::from_value::<Request>(input).ok()
}

#[derive(Serialize)]
struct AskReply { plan: Option<Plan>, used_ai: bool }

/// "Show gold in a purple highlight" -> a plan to show before doing it.
#[tauri::command]
fn ask(app: AppHandle, state: State<AppState>, text: String) -> AskReply {
    let key = state.store.lock().unwrap().settings.claude_api_key.trim().to_string();
    let extra: std::collections::BTreeSet<String> = active_filters(&app)
        .map(|(_, base)| known_bases(&base).into_iter().collect()).unwrap_or_default();
    if !key.is_empty() {
        if let Some(p) = ask_claude(&key, &text).and_then(|r| plan(&r, &extra)) {
            return AskReply { plan: Some(p), used_ai: true };
        }
    }
    AskReply { plan: plan(&read_offline(&text), &extra), used_ai: false }
}

/// Search by everyday names ("2h mace", "ammy", "chaos").
#[tauri::command]
fn search_items(app: AppHandle, q: String) -> Vec<Found> {
    let extra: std::collections::BTreeSet<String> = active_filters(&app)
        .map(|(_, base)| known_bases(&base).into_iter().collect()).unwrap_or_default();
    search(&q, &extra, 40)
}

#[tauri::command]
fn list_farm_presets() -> Vec<Preset> {
    farm_presets()
}

/// Makes everything for a league mechanic stand out (replaces an earlier copy).
#[tauri::command]
fn apply_farm_preset(state: State<AppState>, id: String, style: CustomStyle) -> Result<Vec<String>, String> {
    let rules = farm_rules(&id, &style);
    if rules.is_empty() { return Err("Unknown preset".into()); }
    let mut store = state.store.lock().unwrap();
    let pid = store.active.clone().ok_or("Set up a profile first")?;
    remember(&state, &store, &pid, &format!("Preset: {id}"));
    let p = store.profiles.get_mut(&pid).ok_or("Profile not found")?;
    let labels: Vec<String> = rules.iter().map(rule_label).collect();
    p.rules.retain(|r| !labels.contains(&rule_label(r)));
    p.rules.extend(rules);
    save_and_build(&state, &store, &pid)
}

#[derive(serde::Serialize)]
struct LevelBuild { id: String, title: String, keep: Vec<String>, armour: Vec<String> }

#[derive(serde::Serialize)]
struct LevelState {
    builds: Vec<LevelBuild>,
    weapons: Vec<String>,
    armour_types: Vec<(String, String)>,
    vendor_ranges: Vec<(u32, u32)>,
    /// Your current choices, if a levelling setup is on.
    current: Option<LevelOptions>,
    /// "Poe1" / "Poe2", for the item pictures; and the area level maps start at (levelling stops, endgame starts).
    game: Game,
    maps_from: u32,
}

/// Levelling setup for the active profile's game (like FilterBlade's Auto-Adjust: Campaign).
#[tauri::command]
fn list_level_presets(state: State<AppState>) -> LevelState {
    let store = state.store.lock().unwrap();
    let p = store.active.as_ref().and_then(|id| store.profiles.get(id));
    let game = p.map(|p| p.game).unwrap_or(filter_core::profiles::Game::Poe1);
    let on = p.map(|p| p.rules.iter().any(|r| { let l = rule_label(r); l.starts_with(LEVEL_PREFIX) || l.starts_with(ENDGAME_PREFIX) })).unwrap_or(false);
    LevelState {
        builds: level_builds(game).into_iter().map(|(id, title)| {
            let (w, a) = build_defaults(id, game);
            LevelBuild { id: id.into(), title: title.into(), keep: w.iter().map(|s| s.to_string()).collect(), armour: a.iter().map(|s| s.to_string()).collect() }
        }).collect(),
        weapons: weapon_classes(game).iter().map(|c| c.to_string()).collect(),
        armour_types: ARMOUR_TYPES.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect(),
        vendor_ranges: VENDOR_RANGES.to_vec(),
        current: if on { p.and_then(|p| p.levelling.clone()) } else { None },
        game,
        maps_from: filter_core::search::maps_from(game),
    }
}

/// Applies your levelling setup (None turns it off). Replaces any earlier one.
#[tauri::command]
fn apply_level_preset(state: State<AppState>, options: Option<LevelOptions>, style: CustomStyle) -> Result<Vec<String>, String> {
    let mut store = state.store.lock().unwrap();
    let pid = store.active.clone().ok_or("Set up a profile first")?;
    let game = store.profiles.get(&pid).ok_or("Profile not found")?.game;
    let rules = match &options { Some(o) => level_rules_opts(game, o, &style), None => vec![] };
    if options.is_some() && rules.is_empty() { return Err("Pick at least one weapon or armour type".into()); }
    remember(&state, &store, &pid, if options.is_some() { "Levelling setup" } else { "Levelling setup off" });
    let p = store.profiles.get_mut(&pid).ok_or("Profile not found")?;
    p.rules.retain(|r| { let l = rule_label(r); !l.starts_with(LEVEL_PREFIX) && !l.starts_with(ENDGAME_PREFIX) });
    p.rules.extend(rules);
    p.levelling = options;
    save_and_build(&state, &store, &pid)
}

#[derive(serde::Serialize)]
struct BasePicksState {
    game: Game,
    bases: &'static [filter_core::base_picks::Base],
    current: Option<filter_core::base_picks::BasePicks>,
}

/// PoE 2 endgame bases picker (Presets page): every armour and weapon base, and your picks if they're on.
#[tauri::command]
fn list_base_picks(state: State<AppState>) -> BasePicksState {
    use filter_core::base_picks::{poe2_bases, PREFIX};
    let store = state.store.lock().unwrap();
    let p = store.active.as_ref().and_then(|id| store.profiles.get(id));
    let game = p.map(|p| p.game).unwrap_or(filter_core::profiles::Game::Poe1);
    let on = p.map(|p| p.rules.iter().any(|r| rule_label(r).starts_with(PREFIX))).unwrap_or(false);
    BasePicksState { game, bases: poe2_bases(), current: if on { p.and_then(|p| p.base_picks.clone()) } else { None } }
}

/// Saves your endgame bases (None turns them off). Replaces any earlier picks.
#[tauri::command]
fn apply_base_picks(state: State<AppState>, picks: Option<filter_core::base_picks::BasePicks>, style: CustomStyle) -> Result<Vec<String>, String> {
    use filter_core::base_picks::{rules, PREFIX};
    let mut store = state.store.lock().unwrap();
    let pid = store.active.clone().ok_or("Set up a profile first")?;
    let game = store.profiles.get(&pid).ok_or("Profile not found")?.game;
    let new = match &picks { Some(o) => rules(game, o, &style), None => vec![] };
    if picks.is_some() && new.is_empty() { return Err("Tick at least one base".into()); }
    remember(&state, &store, &pid, if picks.is_some() { "Endgame bases" } else { "Endgame bases off" });
    let p = store.profiles.get_mut(&pid).ok_or("Profile not found")?;
    p.rules.retain(|r| !rule_label(r).starts_with(PREFIX));
    p.rules.extend(new);
    p.base_picks = picks;
    save_and_build(&state, &store, &pid)
}

// ---- PoE 2 Rares for gold (17 Dec 2026) ----

#[derive(serde::Serialize)]
struct GoldRaresState {
    /// The filter you're on is a PoE 2 one (else there's nothing to switch: PoE 1 vendors pay shards).
    poe2: bool,
    settings: filter_core::gold_rares::GoldRares,
    /// The look when you haven't picked one.
    default_look: CustomStyle,
    /// Item levels the gold is worked out at, and every base the game has with its gold (for the chart).
    bands: Vec<u32>,
    bases: Vec<filter_core::gold_rares::GoldBase>,
    /// What a full bag (60 squares) of what it shows comes to, roughly.
    full_bag: u32,
    /// How many bases make the cut.
    count: usize,
}

/// The PoE 2 filter to rebuild first: the active one if it's PoE 2, else the last PoE 2 one used.
fn poe2_filter(store: &Store) -> Option<String> {
    store.active.clone().filter(|id| store.profiles.get(id).is_some_and(|p| p.game == Game::Poe2))
        .or_else(|| store.last_filter.get("poe2").cloned().filter(|id| store.profiles.contains_key(id)))
}

fn gold_state(state: &AppState) -> GoldRaresState {
    use filter_core::gold_rares::{default_look, full_bag, picks, table, GoldRares};
    load_poe2_known(state);
    let store = state.store.lock().unwrap();
    let poe2 = store.active.as_ref().and_then(|id| store.profiles.get(id)).is_some_and(|p| p.game == Game::Poe2);
    let o = store.settings.gold_rares.clone();
    let known = filter_core::profiles::poe2_has_base;
    let t = table();
    GoldRaresState { poe2, default_look: default_look(), bands: t.bands.clone(),
        bases: t.bases.iter().filter(|b| known(b.name())).cloned().collect(), full_bag: full_bag(&o, &known),
        count: picks(&GoldRares { on: true, ..o.clone() }, &known).len(), settings: o }
}

/// Rares for gold: your settings, the gold table and what it shows (Tiers › Gold, Home).
#[tauri::command]
fn gold_rares_state(state: State<AppState>) -> GoldRaresState { gold_state(&state) }

/// Saves your Rares for gold settings (on or off included) and rebuilds your PoE 2 filters: the one you're on first.
/// Returns the build's warnings. Press F4 in game to load it.
#[tauri::command]
fn set_gold_rares(app: AppHandle, state: State<AppState>, settings: filter_core::gold_rares::GoldRares) -> Result<Vec<String>, String> {
    use filter_core::gold_rares::GoldRares;
    let warnings = {
        let mut store = state.store.lock().unwrap();
        store.settings.gold_rares = GoldRares { min_per_square: settings.min_per_square.clamp(50, 5000), min_campaign: settings.min_campaign.clamp(10, 5000),
            min_ilvl: settings.min_ilvl.min(100), max_size: settings.max_size.min(4), ..settings };
        store.save(&state.store_path).map_err(err)?;
        match poe2_filter(&store) { Some(id) => save_and_build(&state, &store, &id)?, None => vec![] }
    };
    rebuild_other_poe2(&app);
    let _ = app.emit("gold-rares-changed", ());
    Ok(warnings)
}

/// Every PoE 2 filter built again (the one you're on first), e.g. when the game's item names changed.
pub(crate) fn rebuild_all_poe2(app: &AppHandle) {
    let state = app.state::<AppState>();
    {
        let store = state.store.lock().unwrap();
        if let Some(id) = poe2_filter(&store) { let _ = save_and_build(&state, &store, &id); }
    }
    rebuild_other_poe2(app);
}

static GOLD_GEN: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

/// The other PoE 2 filters get the change too (F5 cycles through them), in the background. Builds only (the settings
/// are already saved), each with the store as it is then, and stops if a newer change started its own round.
fn rebuild_other_poe2(app: &AppHandle) {
    let gen = GOLD_GEN.fetch_add(1, Ordering::Relaxed) + 1;
    let app = app.clone();
    thread::spawn(move || {
        let state = app.state::<AppState>();
        let ids: Vec<String> = {
            let store = state.store.lock().unwrap();
            let first = poe2_filter(&store);
            store.profiles.values().filter(|p| p.game == Game::Poe2 && Some(&p.id) != first.as_ref()).map(|p| p.id.clone()).collect()
        };
        for id in ids {
            let store = state.store.lock().unwrap();
            if GOLD_GEN.load(Ordering::Relaxed) != gen { return; }
            let prices = state.prices.lock().unwrap();
            if build_with_prices(&store, &id, &filter_dir(Game::Poe2), prices.get(&Game::Poe2)).is_ok() {
                if let Some(p) = store.profiles.get(&id) { bring_sound_files(&filter_dir(Game::Poe2), &p.output_file); }
            }
        }
    });
}

static GAME_NOTE: Mutex<String> = Mutex::new(String::new());
static GAME_NOTE_SEQ: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

/// The note's text (the small window asks when it opens).
#[tauri::command]
fn game_note_text() -> String { GAME_NOTE.lock().unwrap().clone() }

/// A short note at the top middle of the game for a few seconds. Its small window is made the first time it's needed and
/// never takes focus from the game. Used for "your hotkeys won't work" (keys_check.rs).
#[cfg_attr(not(windows), allow(dead_code))]
fn game_note(app: &AppHandle, text: String, secs: u64) {
    *GAME_NOTE.lock().unwrap() = text.clone();
    let w = match app.get_webview_window("gamenote") {
        Some(w) => w,
        None => match tauri::WebviewWindowBuilder::new(app, "gamenote", tauri::WebviewUrl::App("index.html".into()))
            .title("Note").inner_size(1000.0, 130.0).decorations(false).transparent(true).always_on_top(true)
            .skip_taskbar(true).resizable(false).shadow(false).focused(false).visible(false).build() {
            Ok(w) => w,
            Err(_) => return,
        },
    };
    // Wide enough for a long note, and the clear part round a short one lets clicks through.
    let _ = w.set_ignore_cursor_events(true);
    if let Some((x, y, gw, _)) = game_client_rect() {
        let width = w.outer_size().map(|s| s.width as i32).unwrap_or(1000);
        let _ = w.set_position(tauri::PhysicalPosition::new(x + (gw - width) / 2, y + 60));
    }
    let _ = app.emit_to("gamenote", "game-note", &text);
    let front = game_in_front();
    let _ = w.show();
    if front { focus_game(); }
    let n = GAME_NOTE_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(secs));
        if GAME_NOTE_SEQ.load(Ordering::Relaxed) == n { let _ = w.hide(); }
    });
}

#[tauri::command]
fn set_batch_mode(app: AppHandle, on: bool) {
    if on {
        // Ignore whatever was already on the clipboard.
        let _ = app.clipboard().write_text(String::new());
    }
    BATCH_ON.store(on, Ordering::Relaxed);
    let _ = app.emit("batch-mode", on);
    // The small in-game window says it's on and counts what you copy (no focus taken: you keep playing).
    if let Some(w) = app.get_webview_window("batch") {
        if on {
            let count = BATCH_LIST.lock().unwrap().len();
            let _ = app.emit_to("batch", "batch-count", BatchCount { count, last: String::new(), added: false });
            crate::win_place::show_over_game(&app, &w);
        } else { let _ = w.hide(); }
    }
}

/// Batch mode's collected items (the Batch page reads them when it opens).
#[tauri::command]
fn batch_list() -> Vec<Item> { BATCH_LIST.lock().unwrap().clone() }

/// Takes items off the collected list (by rarity|base|name key); none = clear it all.
#[tauri::command]
fn batch_forget(app: AppHandle, keys: Option<Vec<String>>) {
    let count = {
        let mut l = BATCH_LIST.lock().unwrap();
        match keys { Some(k) => l.retain(|i| !k.contains(&batch_key(i))), None => l.clear() }
        l.len()
    };
    let _ = app.emit("batch-count", BatchCount { count, last: String::new(), added: false });
}

// ---------- startup ----------

/// Everything the app keeps, loaded before any window opens (so a window can never
/// ask for it too early). Same folder Tauri uses: <AppData>/com.grobbs.poefiltereditor.
#[cfg(debug_assertions)]
async fn tokio_sleep(secs: u64) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(Duration::from_secs(secs))).await;
}

fn load_state() -> AppState {
    let data = dirs::data_dir().unwrap_or_else(|| PathBuf::from(".")).join("com.grobbs.poefiltereditor");
    // Development builds only: a test copy can run beside his installed editor with its own settings folder.
    #[cfg(debug_assertions)]
    let data = std::env::var_os("LODESTONE_DATA_DIR").map(PathBuf::from).unwrap_or(data);
    let _ = std::fs::create_dir_all(&data);
    let store_path = data.join("profiles.json");
    // Start from the last downloaded prices, then keep them fresh.
    let mut cached = std::collections::HashMap::new();
    for g in [Game::Poe1, Game::Poe2] {
        if let Some(f) = std::fs::read_to_string(data.join(format!("prices_{}.json", game_key(g)))).ok()
            .and_then(|t| serde_json::from_str::<PriceFile>(&t).ok()) {
            cached.insert(g, f);
        }
    }
    let mut store = Store::load(&store_path);
    if store.repair_old_edits() { let _ = store.save(&store_path); }
    let history_path = data.join("history.json");
    let mut icons = std::collections::HashMap::new();
    for g in [Game::Poe1, Game::Poe2] {
        if let Some(m) = std::fs::read_to_string(data.join(format!("icons_{}.json", game_key(g)))).ok()
            .and_then(|t| serde_json::from_str::<std::collections::HashMap<String, String>>(&t).ok()) {
            icons.insert(g, m);
        }
    }
    AppState { store: Mutex::new(store), store_path, history: Mutex::new(History::load(&history_path)), history_path,
        icons: Mutex::new(icons), prices: Mutex::new(cached), saved: Mutex::new(filter_core::saved::Saved::load(&data.join("saved_searches.json"))),
        data_dir: data, hotkeys: Mutex::new(Default::default()) }
}

pub fn run() {
    // Started as the Path of Building worker (pob_worker.rs): no window, no editor.
    if pob_worker::worker_main() { return; }
    keys_check::wait_for_old();
    let builder = tauri::Builder::default();
    // One editor at a time (6 Dec: a second copy meant two map trackers, hotkeys fighting and files saved over).
    // Opening it again just brings up the one that's running. First plugin, so the second copy stops before anything
    // else starts. Its lock is let go before "Restart editor" and updates restart the editor.
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        win_place::bring_up(app);
    }));
    builder
        .manage(load_state())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Remembers the main window's size and position between runs (the pop-ups place themselves).
        // Size, position and maximised only: not the frame (it would bring back the Windows title bar under our own,
        // 21 Nov), nor visibility (win_place decides how the window opens).
        .plugin(tauri_plugin_window_state::Builder::default()
            .with_state_flags(tauri_plugin_window_state::StateFlags::SIZE | tauri_plugin_window_state::StateFlags::POSITION
                | tauri_plugin_window_state::StateFlags::MAXIMIZED)
            // "main" too since 10 Dec: win_place keeps it with Windows' own placement (the plugin lost its screen).
            .with_denylist(&["main", "voice", "overlay", "build", "trade", "trades", "earnings", "atlas", "batch", "level", "tracker", "searches", "sheet", "notes", "splits", "challenges", "next", "shoptab", "poechallenges", "merc", "stashbox", "choice", "altar", "runeshape", "warspoils", "exchange", "pricesearch", "tradepin", "gamenote"]).build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, sc, ev| {
                    if ev.state() != ShortcutState::Pressed {
                        return;
                    }
                    // The keyboard hook should have eaten this key with the game in front; if it reached the
                    // shortcut plugin, the game saw it too (15 Dec: Ctrl+D walked him in a Ritual window). Note it
                    // and put the hook back.
                    #[cfg(windows)]
                    if game_in_front() {
                        key_log(app, &format!("the hook missed {sc}: the game saw it too, hook put back"));
                        key_hook::refresh();
                    }
                    fire_hotkey(app, sc.id());
                })
                .build(),
        )
        .setup(move |app| {
            let _ = APP.set(app.handle().clone());
            data_feed::start(app.handle().clone()); // newer game data downloaded before: in use before anything reads it
            let _ = active_game(&app.state::<AppState>()); // sets IN_POE2 before any game's own data loads
            let settings = app.state::<AppState>().store.lock().unwrap().settings.clone();
            start_price_updates(app.handle().clone());
            price_tick::start(app.handle().clone());
            agents_app::start(app.handle().clone());
            voice_app::start(app.handle().clone());
            ask_app::start(app.handle().clone());
            freeze_watch::start(app.handle().clone());
            health::start(app.handle().clone());
            trade_api::keep_in(&app.state::<AppState>().data_dir); // before anything asks the trade site
            trade_buy::keep_in(&app.state::<AppState>().data_dir); // before the log watcher starts
            start_rebuild_old(app.handle().clone());
            start_clicker(app.handle().clone());
            start_poe2_launch_rebuild(app.handle().clone());
            let _ = active_game(&app.state::<AppState>()); // sets IN_POE2 for the key list
            // Started in PoE 2: its own saved trade searches (the store was made with PoE 1's).
            {
                let st = app.state::<AppState>();
                if active_game(&st) == Game::Poe2 {
                    let saved = filter_core::saved::Saved::load(&game_dir(&st).join("saved_searches.json"));
                    *st.saved.lock().unwrap() = saved;
                }
            }
            if register_hotkeys(app.handle(), &settings).is_err() {
                // Fall back to the standard keys if saved ones can't be used.
                let _ = register_hotkeys(app.handle(), &Settings::default());
            }
            start_batch_watcher(app.handle().clone());
            start_hotkey_focus_watcher(app.handle().clone());
            #[cfg(windows)]
            key_hook::start(app.handle().clone());
            start_trade_closer(app.handle().clone());
            keys_check::watch(app.handle().clone());
            start_whisper_watcher(app.handle().clone());
            splits_app::start(app.handle().clone());
            play_app::start_watchers(app.handle().clone());
            phone_app::start_shop_watch(app.handle().clone());
            phone_app::start_page(app.handle());
            start_tree_watcher(app.handle().clone());
            start_game_watcher(app.handle().clone());
            // Started in PoE 2 with a PoE 1 build still shown (from before builds were kept per game, 7 Dec): hide it.
            {
                let st = app.state::<AppState>();
                let b = pob_builds_load(&st);
                if active_game(&st) == Game::Poe2 && b.active_poe2.is_none() && pob_file(&st).exists() {
                    pob_follow_game(app.handle(), Some(Game::Poe1), Game::Poe2);
                }
            }
            start_live_searches(app.handle().clone());
            wealth_app::start_session_timer(app.handle().clone());
            win_place::start_main(app.handle());
            updates::start(app.handle().clone());
            // Development builds only: open "Log in with pathofexile.com" by itself, the way the button does (an async
            // command, off the main thread), to check the window loads and the app stays responsive.
            #[cfg(debug_assertions)]
            if std::env::var_os("LODESTONE_TEST_LOGIN").is_some() {
                let h = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    tokio_sleep(3).await;
                    eprintln!("[login-test] poe_login -> {:?}", wealth_app::poe_login(h.clone()).await);
                    for _ in 0..6 {
                        tokio_sleep(3).await;
                        let url = h.get_webview_window("poelogin").and_then(|w| w.url().ok()).map(|u| u.to_string());
                        eprintln!("[login-test] login window url: {url:?}");
                    }
                });
            }

            // Tray icon: the app lives here so hotkeys work while you play.
            use tauri::menu::{Menu, MenuItem};
            use tauri::tray::TrayIconBuilder;
            use tauri::menu::PredefinedMenuItem;
            let open = MenuItem::with_id(app, "open", "Open editor", true, None::<&str>)?;
            let update = MenuItem::with_id(app, "update", "Check for updates", true, None::<&str>)?;
            let restart = MenuItem::with_id(app, "restart", "Restart editor", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(app, &[&open, &update, &restart, &sep, &quit])?;
            // The updater renames "Check for updates" when one is waiting ("Update to 0.2.8 and restart").
            app.manage(updates::TrayItem(update));
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("PoE Lodestone")
                .menu(&menu)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "open" => { win_place::bring_up(app); }
                    "quit" => { voice_app::stop(); win_place::on_quit(app); app.exit(0) }
                    // He asked for it: it comes back in front.
                    "restart" => { win_place::mark_front(app); app.restart(); }
                    "update" => updates::from_tray(app.clone()),
                    _ => {}
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            win_place::on_window_event(window, event);
            webtools::on_window_event(window, event);
            // Closing the main window just hides it; the hotkeys keep working.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            voice_app::voice_view, voice_app::voice_key, voice_app::voice_say, voice_app::voice_answer, voice_app::voice_undo, voice_app::voice_put_back, voice_app::voice_close,
            health::health_view, health::health_times, health::health_note, health::health_fixed, health::health_picture,
            agents_app::agents_view, agents_app::agent_may, agents_app::agent_ran, agents_app::agent_pause, agents_app::agents_with_game, flip_app::flip_view,
            price_build_item, buy_build_item, buy_guide_gear, unique_steps_safe, buy_base_item, buy_build_merc, buy_merc_from, buy_wicker_part, price_build_merc, trade_untick_one, trade_close_enough, poe2_waystone_trade, live_feed::trade_travel, exchange_app::exchange_items, exchange_app::exchange_convert, swap_app::swap_view, planner_app::planner_save, craft2_bases, craft2_start, craft2_pool, craft2_ways, trade_dear_count, trade_hidden, overview,
            craft_bases, craft_start, craft_pool, craft_ways, craft_plan, craft_routes, craft_now, craft_buy, craft_search, craft_buy_plan, jewel_mods,
            create_profile,
            list_filters,
            set_active,
            game_mode,
            set_game,
            set_game_auto,
            fork_profile,
            delete_profile,
            apply_quick_action,
            apply_custom_style,
            reload_filter,
            list_sounds,
            sound_data,
            game_sound,
            sound_sets,
            undo_last,
            carry_look,
            delete_rule,
            rebuild,
            get_rule,
            update_rule,
            locate_item,
            item_status,
            set_batch_mode, batch_list, batch_forget,
            get_price_settings,
            set_price_settings,
            refresh_prices,
            item_price, base_uniques, related_items,
            list_themes,
            set_profile_theme,
            set_base,
            save_theme,
            delete_theme,
            list_looks,
            save_look,
            delete_look,
            set_rule_off,
            set_rule_look,
            export_pack,
            save_pack_file,
            read_pack,
            import_pack,
            get_settings,
            set_shop_speed,
            league_app::league_get,
            league_app::league_set,
            save_settings,
            search_items,
            list_farm_presets,
            apply_farm_preset,
            list_level_presets,
            wish_live::wish_live_get, wish_live::wish_live_set, wish_live::wish_live_off, shop_app::shop_answer, shop_app::shop_view, shop_app::shop_reprice, shop_app::shop_relist, shop_app::shop_bag, shop_app::shop_league, shop_app::shop_sell, own_key_hide, get_tiers, only_show_stack, get_threads, reset_item, get_rule_section, get_map_tiers, set_tiers, build_tree_opt, set_build_tree, trade_search, trade_bulk, map_dangers, map_suggest, map_tool_get, map_tool_save, map_tool_regex, map_regex_read, map_regex_wants, map_tool_stats, current_trade_league, trade_sales, sales_to_price, sale_worth, roll_price, poe2_search_get, poe2_search_save, poe2_search_text, poe2_avoid_from_regex, file_trouble, map_regex_copy, map_tool_trade, trade_action, hide_trades_window, wealth_app::wealth_get, wealth_app::price_kinds, price_movers, money_unit, poe2_listed::poe2_listed_read, poe2_listed::poe2_listed_get, bulk_app::bulk_get, bulk_app::bulk_basket, bulk_app::bulk_live, wealth_app::wealth_setup, wealth_app::wealth_prefs, wealth_app::wealth_scan, wealth_app::wealth_profile_save, wealth_app::wealth_profile_delete, wealth_app::wealth_profile_use, wealth_app::wealth_tabs_refresh, wealth_app::wealth_price_rares, wealth_app::wealth_find, wealth_app::wealth_count_rares, wealth_app::wealth_guild, updates::update_status, open_editor, editor_to_game, clicker_status, clicker_start, price_count_below, price_thin_cards, updates::update_install, wealth_app::session_start, wealth_app::session_check, wealth_app::session_pause, wealth_app::session_stop, wealth_app::session_delete, wealth_app::earnings_overlay, saved_list, saved_add, saved_delete, saved_live, report_problem, send_whisper, copy_text, hide_trade_window, keep_on_screen,
            move_tier_item,
            stack_choices,
            gear_setup,
            pob_import,
            pob_list,
            pob_code,
            pob_switch,
            pob_rename,
            pob_remove,
            pob_get,
            pob_set_stage,
            pob_follow_now,
            pob_set_follow,
            hide_build_window,
            atlas_app::atlas_list, atlas_app::atlas_import, atlas_app::atlas_rename, atlas_app::atlas_delete, atlas_app::atlas_use,
            atlas_app::atlas_own_notes, atlas_app::atlas_official_link, atlas_app::hide_atlas_window, atlas_app::atlas_results,
            atlas_app::atlas_optimise, atlas_app::atlas_goals, atlas_app::atlas_save_plan, atlas_app::atlas_save_tree,
            runeshape_app::overlay_note, play_app::level_view, play_app::level_move, play_app::level_jump_act, play_app::level_options, play_app::play_view, play_app::log_characters,
            farming_app::farm_now, farming_app::farm_start, farming_app::farm_costs, farming_app::farm_use_tree, farming_app::farm_filter, farming_app::farm_stop,
            deaths_app::deaths_get, deaths_app::deaths_avoid, deaths_app::deaths_for,
            tonight_app::tonight_get,
            bases_app::base_worth, bases_app::bases_get, bases_app::bases_save, dust_app::dust_picks, dust_app::unique_dust, worn_app::worn_compare, worn_app::worn_refresh, worn_app::worn_set, next_app::next_view, next_app::next_sheet, next_app::next_copy, next_app::next_forget, next_app::next_read, worn_app::upgrade_plans, worn_app::upgrade_search, worn_app::pob_check, worn_app::pob_power, gains_app::pob2_gains, gains_app::pob2_found, gains_app::gain_listings, gains_app::wish_price, tests_app::tests_get, tests_app::tests_save,
            play_app::maps_done, play_app::maps_history, play_app::maps_clear, play_app::watch_action, play_app::searches_get,
            play_app::searches_save, play_app::search_type, stash_price_list, guides_app::guides_get, guides_app::guides_save, guides_app::guide_tree_window, play_app::stash_highlight, play_app::sheets_list, play_app::sheets_add, play_app::lab_layout, play_app::show_lab,
            play_app::sheets_remove, play_app::notes_get, play_app::notes_save, play_app::play_toggle, play_app::play_windows_state, play_app::play_hide,
            play_app::trade_price_check, play_app::show_stash_spot, play_app::hide_stash_spot, play_app::alerts_get, play_app::alerts_save, play_app::play_prefs, play_app::play_prefs_get, play_app::altar_auto_get, play_app::altar_auto_set, play_app::runeshape_auto_get, play_app::runeshape_auto_set, play_app::price_names,
            play_app::chat_prefs, play_app::char_filters, play_app::char_filter_set, play_app::char_filters_on, play_app::chat_get, splits_app::splits_view, splits_app::play_hours, splits_app::splits_hide, challenges_app::challenges_view, data_feed::game_data_text, challenges_app::challenges_tick, challenges_app::challenges_clear_ticks, challenges_app::challenges_read, webtools::webtool_show, webtools::webtool_tabs, webtools::webtool_tab_select, webtools::webtool_tab_new, webtools::webtool_tab_open, webtools::webtool_tab_close, trade_helper::trade_helper_wishes, trade_helper::trade_gear, trade_helper::trade_gear_paste, trade_helper::trade_lists, trade_helper::trade_lists_edit, trade_helper::trade_search_url, trade_helper::trade_live_open, trade_helper::trade_room, trade_helper::search_room, trade_helper::known_sellers, trade_helper::mark_seller, pin_app::trade_pin, pin_app::trade_pinned, pin_app::trade_unpin, pin_app::trade_pin_done, pin_app::trade_pin_clicked, keys_check::hotkey_states, keys_check::admin_blocked, keys_check::admin_not_now, keys_check::restart_as_admin,
            trade_buy::trade_buys, trade_buy::trade_buy_answer, trade_buy::trade_buy_dismiss, trade_buy::trade_buy_next, trade_buy::trade_buy_travel, webtools::webtool_hide, webtools::webtool_nav, webtools::webtool_url, webtools::webtool_relogin, webtools::webtool_go, webtools::webtool_read_guide, webtools::webtool_fetch_guide, webtools::webtool_ext_list, webtools::webtool_ext_add_folder, webtools::webtool_ext_add_file, webtools::webtool_ext_add_store, webtools::webtool_ext_set, webtools::webtool_ext_remove, merc_app::merc_view, merc_app::merc_remove, merc_app::merc_details, merc_app::merc_recruit_details, merc_app::merc_hide, phone_app::phone_get, phone_app::phone_save, phone_app::phone_test, phone_app::phone_check_shop, phone_app::phone_new_key, play_app::pause_setup, play_app::pause_prefs, play_app::tracker_over_panels, play_app::tracker_use_atlas, play_app::tracker_set_tracking, play_app::maps_set_atlas, play_app::loot_prefs_save, wealth_app::poe_login,
            open_rule,
            gear_picks,
            open_url,
            open_in_browser,
            set_stack_tier,
            set_tier,
            set_tier_conds,
            apply_level_preset,
            list_base_picks,
            apply_base_picks, gold_rares_state, set_gold_rares, game_note_text,
            ask,
            get_history,
            get_icons, apply_to_tier, price_search_app::price_search, price_search_app::price_search_hide,
            preview_drops,
            theme_cards,
            rebuilt_filters,
            rescued_hides,
            rescued_answer,
            rescued_show_too,
            farm_app::farm_find,
            go_back
        ])
        .run(tauri::generate_context!())
        .expect("error while running the app");
}

#[cfg(test)]
mod tests {
    use super::Shortcut;
    #[test]
    fn key_names_parse() {
        for k in ["F2", "F5", "F12", "Ctrl+Shift+K", "Alt+Q", "Shift+F3"] {
            assert!(k.parse::<Shortcut>().is_ok(), "{k}");
        }
        assert_ne!("F2".parse::<Shortcut>().unwrap().id(), "F3".parse::<Shortcut>().unwrap().id());
        assert!("Banana".parse::<Shortcut>().is_err());
    }
}
