//! Campaign split timer window ("splits", Alt+T, 27 Nov): each act's time against your best run, like LiveSplit.
//!
//! Follows the Client.txt of the game the app is in (PoE 2 from 11 Dec, 6 acts) on its own, from where it last stopped (splits.json `read_to`), so the first start reads
//! the whole log (your past campaigns, well under a second for 150 MB) and time played with the editor shut is caught up.
//! The logic is `filter_core::splits` (tested).

use crate::{play_app, win_place, AppState};
use filter_core::splits::{self, Splits};
use serde::{Deserialize, Serialize};
use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Saved {
    /// The log these runs came from (another log: start again).
    log: String,
    read_to: u64,
    splits: Splits,
    /// Which game's splits these are (from the folder they were loaded from, not the file).
    #[serde(skip)]
    poe2: bool,
}

static STATE: Mutex<Option<Saved>> = Mutex::new(None);

fn path(app: &AppHandle) -> PathBuf { crate::game_dir(&app.state::<AppState>()).join("splits.json") }

/// Changing game: saved now, the other game's splits load on next use.
/// Bumped when the app changes game: the log reader starts over, quietly, with the new game's saved times.
static GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

pub fn forget() {
    *STATE.lock().unwrap() = None;
    GEN.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
}

fn with<T>(app: &AppHandle, f: impl FnOnce(&mut Saved) -> T) -> T {
    let mut g = STATE.lock().unwrap();
    let poe2 = crate::IN_POE2.load(std::sync::atomic::Ordering::Relaxed);
    // Loaded for the other game (a game switch forgets these times a moment before it says which game it's in now):
    // load the right game's instead, and have the log reader start over on that game's log.
    if g.as_ref().is_some_and(|s| s.poe2 != poe2) {
        *g = None;
        GEN.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    }
    let s = g.get_or_insert_with(|| {
        let mut s: Saved = filter_core::keep::load(&path(app)).unwrap_or_default();
        s.poe2 = poe2;
        s.splits.poe2 = poe2;
        s
    });
    f(s)
}

fn save(app: &AppHandle) {
    // Never one game's splits into the other game's folder (the game can change between loading and saving).
    let now = crate::IN_POE2.load(std::sync::atomic::Ordering::Relaxed);
    if let Some(t) = with(app, |s| if s.poe2 == now { serde_json::to_string(s).ok() } else { None }) { let _ = filter_core::keep::save_text(&path(app), &t); }
}

/// The log's clock now (it writes local time as if it were UTC).
fn log_now() -> i64 { unix() + play_app::utc_offset() }
fn unix() -> i64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) }

/// Starts following the log (once, at startup).
pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let mut log: Option<PathBuf> = None;
        let mut last_look = Instant::now() - Duration::from_secs(60);
        let mut dirty = false;
        let mut last_save = Instant::now();
        let mut caught_up = false;
        let mut gen = GEN.load(std::sync::atomic::Ordering::Relaxed);
        loop {
            thread::sleep(Duration::from_millis(if caught_up { 1000 } else { 10 }));
            // Switched game (11 Dec: PoE 1 <-> PoE 2 brought the timer up by itself): the new game's saved times start
            // reading the log from their own spot, so catch up again without popping the timer for old runs.
            let now_gen = GEN.load(std::sync::atomic::Ordering::Relaxed);
            if now_gen != gen { gen = now_gen; log = None; caught_up = false; dirty = false; last_look = Instant::now() - Duration::from_secs(60); continue; }
            if log.is_none() {
                if last_look.elapsed() < Duration::from_secs(30) { continue; }
                last_look = Instant::now();
                // The game the app is in: PoE 2 has its own log (a game switch bumps GEN, which starts over here).
                log = filter_core::area::find_log(crate::IN_POE2.load(std::sync::atomic::Ordering::Relaxed), &[])
                    // The whole log, not LatestClient.txt (this game session only, which PoE 2 writes beside it, and which
                    // can be the newer of the two): past runs, and a run that goes on over several sessions, need it all.
                    .map(|p| { let all = p.with_file_name("Client.txt"); if all.is_file() { all } else { p } });
                let Some(p) = &log else { continue };
                let p = p.to_string_lossy().to_string();
                // Another log: start again, for the same game (17 Dec: starting again said PoE 1, so PoE 2's timer showed
                // PoE 1's ten acts and was never saved, which repeated at every start).
                with(&app, |s| if s.log != p {
                    let poe2 = s.poe2;
                    *s = Saved { log: p, poe2, splits: Splits { poe2, ..Default::default() }, ..Default::default() };
                });
            }
            let Some(p) = log.clone() else { continue };
            let Ok(len) = std::fs::metadata(&p).map(|m| m.len()) else { log = None; continue };
            let from = with(&app, |s| {
                if len < s.read_to { s.read_to = 0; s.splits.last_line = 0; } // the log was cleared
                s.read_to
            });
            if len == from {
                caught_up = true;
                if dirty && last_save.elapsed() > Duration::from_secs(10) { save(&app); dirty = false; last_save = Instant::now(); }
                continue;
            }
            let Ok(mut f) = std::fs::File::open(&p) else { continue };
            if f.seek(SeekFrom::Start(from)).is_err() { continue; }
            let mut buf = Vec::new();
            if f.take(16 * 1024 * 1024).read_to_end(&mut buf).is_err() { continue; }
            // Only whole lines; a half-written last line waits for next time.
            let Some(end) = buf.iter().rposition(|b| *b == b'\n') else { continue };
            let text = String::from_utf8_lossy(&buf[..=end]);
            let (changed, new_run) = with(&app, |s| {
                let runs = s.splits.runs.len();
                let changed = text.lines().fold(false, |c, l| s.splits.feed(l) | c);
                s.read_to = from + end as u64 + 1;
                (changed, s.splits.runs.len() > runs)
            });
            dirty = true;
            if changed { save(&app); dirty = false; last_save = Instant::now(); }
            if caught_up {
                // A new character: the timer comes up by itself (without taking the keyboard from the game).
                if new_run {
                    if let Some(w) = app.get_webview_window("splits") {
                        if !w.is_visible().unwrap_or(false) { win_place::show_over_game(&app, &w); }
                    }
                }
                if let Some(w) = app.get_webview_window("splits") { let _ = w.emit("splits-update", ()); }
            }
        }
    });
}

#[derive(Serialize)]
pub struct Row {
    pub label: String,
    /// Your time at the end of this act (time played since level 2).
    pub mine: Option<i64>,
    /// Your best run's time there.
    pub best: Option<i64>,
    /// How long this act took you, and your fastest ever.
    pub seg: Option<i64>,
    pub best_seg: Option<i64>,
    /// Faster than you've ever done this act.
    pub gold: bool,
    pub level: Option<u32>,
}

#[derive(Serialize)]
pub struct Past {
    pub idx: usize,
    pub name: String,
    pub class: String,
    /// Unix seconds, roughly.
    pub started: i64,
    pub acts: usize,
    pub time: Option<i64>,
    pub best: bool,
    pub hidden: bool,
}

#[derive(Serialize)]
pub struct View {
    pub name: String,
    pub class: String,
    pub level: u32,
    /// Time played so far; while `live` the clock is running (the window counts on between updates).
    pub played: i64,
    pub live: bool,
    pub done: bool,
    pub rows: Vec<Row>,
    pub best_name: Option<String>,
    pub best_total: Option<i64>,
    /// Your fastest act times added up: the best run you could have.
    pub sum_best: Option<i64>,
    pub past: Vec<Past>,
}

/// Seconds played in each hour since `since` (unix), for the sales log: [(start of the hour, seconds)].
#[tauri::command(async)]
pub fn play_hours(poe2: bool, since: i64) -> Result<Vec<(i64, i64)>, String> {
    let p = filter_core::area::find_log(poe2, &[]).ok_or("The game's log wasn't found")?;
    let all = p.with_file_name("Client.txt");
    let mut f = std::fs::File::open(if all.is_file() { all } else { p }).map_err(|e| e.to_string())?;
    // Its last 100 MB: months of play.
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    f.seek(SeekFrom::Start(len.saturating_sub(100 * 1024 * 1024))).map_err(|e| e.to_string())?;
    let mut buf = Vec::new();
    f.read_to_end(&mut buf).map_err(|e| e.to_string())?;
    let off = play_app::utc_offset();
    Ok(filter_core::played::hours(String::from_utf8_lossy(&buf).lines(), since + off).into_iter().map(|(h, s)| (h - off, s)).collect())
}

#[tauri::command]
pub fn splits_view(app: AppHandle) -> Option<View> {
    with(&app, |s| {
        let sp = &s.splits;
        let i = sp.current()?;
        let r = &sp.runs[i];
        let best = sp.best_run(Some(i));
        let cmp = sp.compare(Some(i));
        let segs = sp.best_segments(Some(i));
        let rows = (0..sp.acts()).map(|a| {
            let seg = r.segment(a);
            Row {
                label: splits::act_label(a, sp.poe2), mine: r.splits.get(a).copied(), best: cmp.get(a).copied().flatten(),
                seg, best_seg: segs[a], gold: matches!((seg, segs[a]), (Some(x), Some(b)) if x < b), level: r.levels.get(a).copied(),
            }
        }).collect();
        let elapsed = sp.elapsed(i, log_now());
        let off = play_app::utc_offset();
        let mut past: Vec<Past> = sp.runs.iter().enumerate().filter(|(_, r)| !r.splits.is_empty()).map(|(k, r)| Past {
            idx: k, name: r.name.clone(), class: r.class.clone(), started: r.started - off, acts: r.splits.len(),
            time: r.splits.last().copied(), best: Some(k) == sp.best_run(None), hidden: r.hidden,
        }).collect();
        past.reverse();
        Some(View {
            name: r.name.clone(), class: r.class.clone(), level: r.level, played: elapsed,
            live: elapsed > r.played, done: r.done(), rows,
            best_name: best.map(|b| sp.runs[b].name.clone()), best_total: best.map(|b| sp.runs[b].splits[sp.acts() - 1]),
            sum_best: segs.iter().copied().sum::<Option<i64>>(), past,
        })
    })
}

/// Leave a run out of the bests (a test character, a mix-up), or put it back.
#[tauri::command]
pub fn splits_hide(app: AppHandle, idx: usize, hidden: bool) {
    with(&app, |s| if let Some(r) = s.splits.runs.get_mut(idx) { r.hidden = hidden; });
    save(&app);
    if let Some(w) = app.get_webview_window("splits") { let _ = w.emit("splits-update", ()); }
}
