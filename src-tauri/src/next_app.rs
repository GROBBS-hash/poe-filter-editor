//! "What do I do now?" (22 Dec 2026): My build's marked-up gear and the small window over the game ("next", Alt+N).
//! The steps come from the gear in worn_app.rs through `filter_core::next_steps`; your next wishlist piece is added by
//! the page, which has the lists. PoE 1 gear is read from pathofexile.com. The site has no PoE 2 characters, so there you
//! press Add my gear, then hover each piece in game and press Ctrl+C. Your sheet's numbers are kept in next.json.

use super::*;
use crate::worn_app::{current_of, keep};
use filter_core::next_steps::{next_slot, steps, Sheet, Step};
use filter_core::worn::{Worn, TWO_HANDED};
use std::sync::atomic::{AtomicU64, Ordering};

/// Which Add my gear is running (0 = none): starting again, or Done, ends the one before.
static COPYING: AtomicU64 = AtomicU64::new(0);
static TURN: AtomicU64 = AtomicU64::new(0);
/// The slots filled since Add my gear was pressed, and what the last copy did.
static DONE: Mutex<(Vec<String>, String)> = Mutex::new((vec![], String::new()));
/// Add my gear stops by itself after this long without a new piece.
const IDLE: u64 = 180;

fn poe2(app: &AppHandle) -> bool { active_game(&app.state::<AppState>()) == Game::Poe2 }
fn path(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("next.json") }
fn sheets(app: &AppHandle) -> [Option<Sheet>; 2] { std::fs::read_to_string(path(app)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default() }
fn save(app: &AppHandle, s: &[Option<Sheet>; 2]) -> Result<(), String> { std::fs::write(path(app), serde_json::to_string(s).map_err(err)?).map_err(err) }

#[derive(Serialize)]
pub struct Slot { slot: String, name: String, base: String, rarity: String, icon: String }

#[derive(Serialize)]
pub struct NextView {
    poe2: bool,
    character: String,
    by_hand: bool,
    at: Option<i64>,
    /// PoE 1 with a pathofexile.com login: the gear can be read there.
    login: bool,
    pieces: Vec<Slot>,
    /// Your sheet's fire, cold, lightning and chaos, moved along with the gear you swapped since.
    sheet: Option<[i64; 4]>,
    steps: Vec<Step>,
    copying: bool,
    /// Slots filled in this Add my gear, and what the last copy did.
    copied: Vec<String>,
    note: String,
}

#[tauri::command]
pub fn next_view(app: AppHandle, level: Option<u32>) -> NextView {
    let poe2 = poe2(&app);
    let w = current_of(&app, poe2);
    let gear = w.gear();
    let mut all = sheets(&app);
    // Another character's numbers don't count for this one.
    let mine = all[poe2 as usize].as_mut().filter(|s| s.character == w.character);
    let mut learnt = false;
    let sheet = mine.map(|s| { learnt = s.learn(&gear); s.now(&gear) });
    if learnt { let _ = save(&app, &all); }
    let (copied, note) = DONE.lock().unwrap().clone();
    NextView {
        steps: steps(&gear, poe2, !w.by_hand, level, sheet), sheet, poe2, by_hand: w.by_hand,
        at: (!w.pieces.is_empty()).then_some(w.at), character: w.character,
        login: !poe2 && play_app::account(&app).is_some(),
        pieces: w.pieces.into_iter().map(|p| Slot { slot: p.slot, name: p.name, base: p.base, rarity: p.rarity, icon: p.icon }).collect(),
        copying: COPYING.load(Ordering::Relaxed) != 0, copied, note,
    }
}

/// The four numbers from your character sheet (None takes them away).
#[tauri::command]
pub fn next_sheet(app: AppHandle, values: Option<[i64; 4]>) -> Result<(), String> {
    let poe2 = poe2(&app);
    let w = current_of(&app, poe2);
    let mut all = sheets(&app);
    all[poe2 as usize] = values.map(|v| Sheet::new(v, &w.gear(), !w.by_hand && !w.pieces.is_empty(), &w.character));
    save(&app, &all)?;
    let _ = app.emit("next-changed", ());
    Ok(())
}

/// Takes one piece away (copied by mistake), or all of them.
#[tauri::command]
pub fn next_forget(app: AppHandle, slot: Option<String>) -> Result<(), String> {
    let poe2 = poe2(&app);
    let mut w = current_of(&app, poe2);
    match &slot {
        Some(s) => {
            w.pieces.retain(|p| p.slot != *s);
            w.by_hand = true;
            DONE.lock().unwrap().0.retain(|d| d != s);
        }
        None => w = Worn { poe2, ..Default::default() },
    }
    let mut all = sheets(&app);
    match (&slot, all[poe2 as usize].as_mut()) {
        (Some(s), Some(sheet)) => { sheet.base.remove(s); }
        _ => all[poe2 as usize] = None,
    }
    save(&app, &all)?;
    keep(&app, w);
    Ok(())
}

/// PoE 1: reads your character from the site again.
#[tauri::command(async)]
pub fn next_read(app: AppHandle) -> Result<(), String> {
    let (acc, sess, poe2) = play_app::account(&app).ok_or("Log in with pathofexile.com first (Settings, Map tracker)")?;
    if poe2 { return Err("pathofexile.com doesn't show PoE 2 characters yet".into()); }
    let name = play_app::playing_character(&app, &acc, &sess, poe2)?;
    let v = trade_api::character_items(&acc, &sess, &name, poe2)?;
    worn_app::note(&app, &v, &name, poe2);
    Ok(())
}

/// Add my gear, on or off. While on, each worn thing you Ctrl+C in game goes into its slot.
#[tauri::command]
pub fn next_copy(app: AppHandle, on: bool) {
    if !on {
        COPYING.store(0, Ordering::Relaxed);
        let _ = app.emit("next-changed", ());
        return;
    }
    let turn = TURN.fetch_add(1, Ordering::Relaxed) + 1;
    *DONE.lock().unwrap() = (vec![], String::new());
    // Ignore whatever was already copied.
    let _ = app.clipboard().write_text(String::new());
    COPYING.store(turn, Ordering::Relaxed);
    let _ = app.emit("next-changed", ());
    if let Some(w) = app.get_webview_window("next") { win_place::show_over_game(&app, &w); }
    let game = poe2(&app);
    thread::spawn(move || {
        let mut last = String::new();
        let mut since = std::time::Instant::now();
        while COPYING.load(Ordering::Relaxed) == turn {
            thread::sleep(Duration::from_millis(120));
            // Switched to the other game: its gear is another list.
            if since.elapsed().as_secs() > IDLE || poe2(&app) != game { break; }
            let text = app.clipboard().read_text().unwrap_or_default();
            if text == last { continue; }
            // Ctrl+D and F2 copy for a moment and put your clipboard back: only a copy that stays is yours.
            thread::sleep(Duration::from_millis(150));
            if app.clipboard().read_text().unwrap_or_default() != text { continue; }
            last = text.clone();
            if COPYING.load(Ordering::Relaxed) == turn && add(&app, &text, game) { since = std::time::Instant::now(); }
        }
        if COPYING.compare_exchange(turn, 0, Ordering::Relaxed, Ordering::Relaxed).is_ok() { let _ = app.emit("next-changed", ()); }
    });
}

/// Puts one copied piece in its slot. False when it isn't something you wear.
fn add(app: &AppHandle, text: &str, poe2: bool) -> bool {
    let Some(it) = filter_core::trade::setup(text, &Default::default()).map(|s| s.item) else { return false };
    let name = it.name.clone().unwrap_or_else(|| it.base_type.clone());
    let slot = {
        let mut d = DONE.lock().unwrap();
        let slot = next_slot(&it.item_class, TWO_HANDED.contains(&it.item_class.as_str()), &d.0);
        d.1 = match &slot { Some(s) => format!("Added {name} ({s})"), None => format!("{name} isn't something you wear, or its slot is already done") };
        if let Some(s) = &slot { d.0.push(s.clone()); }
        slot
    };
    let Some(slot) = slot else { let _ = app.emit("next-changed", ()); return false };
    let mut w = current_of(app, poe2);
    w.by_hand = true;
    w.wear(text, &slot, &name, &it.base_type, &it.rarity, unix());
    keep(app, w);
    true
}

fn unix() -> i64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) }
