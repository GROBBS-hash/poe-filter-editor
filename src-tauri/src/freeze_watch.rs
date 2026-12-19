//! Freeze recorder (19 Dec 2026). The editor froze for good when he pressed Buy on the trade page (5:10 pm: "Not
//! Responding", no CPU used, closed by hand), and nothing said why. A watcher asks the main thread for a tick every
//! 2 seconds. If none comes for 10 seconds it appends to `freeze.txt` in the data folder: when, and the last things
//! the trade page's code did (`note`). When the main thread answers again it says so (a PC waking from sleep looks the
//! same: a gap that ends). Nothing is shown and nothing is changed. Times are Unix milliseconds.

use std::collections::VecDeque;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

static TICK: AtomicU64 = AtomicU64::new(0);
static NOTES: Mutex<VecDeque<String>> = Mutex::new(VecDeque::new());
/// No tick for this long: frozen.
const STUCK_MS: u64 = 10_000;

fn now_ms() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) }

/// Remembers one step (the last 40 are kept), for the report if the editor freezes soon after. Never waits.
pub fn note(what: impl AsRef<str>) {
    let Ok(mut n) = NOTES.lock() else { return };
    n.push_back(format!("{} [{}] {}", now_ms(), thread_name(), what.as_ref()));
    while n.len() > 40 { n.pop_front(); }
}

fn thread_name() -> String {
    let t = std::thread::current();
    t.name().map(String::from).unwrap_or_else(|| format!("{:?}", t.id()))
}

fn write(path: &Path, text: &str) {
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) { let _ = f.write_all(text.as_bytes()); }
}

pub fn start(app: AppHandle) {
    let file: PathBuf = app.state::<crate::AppState>().data_dir.join("freeze.txt");
    TICK.store(now_ms(), Ordering::Relaxed);
    std::thread::Builder::new().name("freeze-watch".into()).spawn(move || {
        let mut stuck_at: Option<u64> = None;
        loop {
            std::thread::sleep(Duration::from_secs(2));
            let _ = app.run_on_main_thread(|| TICK.store(now_ms(), Ordering::Relaxed));
            let last = TICK.load(Ordering::Relaxed);
            let quiet = now_ms().saturating_sub(last);
            match stuck_at {
                None if quiet > STUCK_MS => {
                    stuck_at = Some(last);
                    let notes = NOTES.lock().map(|n| n.iter().cloned().collect::<Vec<_>>().join("\n")).unwrap_or_default();
                    write(&file, &format!("\n=== {} the main thread hasn't answered since {last} ({} s)\nLast steps:\n{notes}\n", now_ms(), quiet / 1000));
                }
                Some(since) if quiet < 4_000 => {
                    stuck_at = None;
                    write(&file, &format!("=== {} answering again after {} s\n", now_ms(), now_ms().saturating_sub(since) / 1000));
                }
                _ => {}
            }
        }
    }).ok();
}
