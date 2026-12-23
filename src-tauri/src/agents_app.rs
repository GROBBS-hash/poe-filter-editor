//! The Agents page (23 Dec 2026, he asked by voice: see what each helper does, how often, and "a pause button on them"; "I don't
//! want it to use too much resources because then my game runs better", no tokens where none are needed). Each helper asks
//! `may_run` first and says afterwards what it found. Flip and the nightly checks run from here; what needs the trade site
//! runs from the page (`src/agents.ts`).

use super::*;
use std::collections::BTreeMap;

#[derive(Serialize, serde::Deserialize, Clone, Default)]
#[serde(default)]
struct Run { at: u64, ms: u64, said: String, bad: Vec<String>, times: u32 }

#[derive(Serialize, serde::Deserialize, Clone, Default)]
#[serde(default)]
struct Kept {
    paused: Vec<String>,
    /// Off (as he asked): nothing but the sales log runs while the game is open.
    with_game: bool,
    runs: BTreeMap<String, Run>,
}

#[derive(Serialize)]
pub struct Agents { #[serde(flatten)] kept: Kept, playing: bool, nightly: bool, now: Option<&'static str> }

/// What Flip or the nightly checks are doing this moment.
static BUSY: Mutex<Option<&'static str>> = Mutex::new(None);

fn with<T>(app: &AppHandle, f: impl FnOnce(&mut Kept) -> T) -> T {
    static ONE: Mutex<()> = Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let file = app.state::<AppState>().data_dir.join("agents.json");
    let mut k: Kept = filter_core::keep::load(&file).unwrap_or_default();
    let had = serde_json::to_string(&k).ok();
    let r = f(&mut k);
    if serde_json::to_string(&k).ok() != had { let _ = filter_core::keep::save(&file, &k, false); }
    r
}

pub fn now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }

/// Is the game open at all (in front or not)?
#[cfg(windows)]
pub fn game_open() -> bool {
    use windows::core::{w, PCWSTR};
    use windows::Win32::UI::WindowsAndMessaging::FindWindowW;
    unsafe { FindWindowW(w!("POEWindowClass"), PCWSTR::null()).is_ok_and(|h| !h.is_invalid()) }
}
#[cfg(not(windows))]
pub fn game_open() -> bool { false }

fn allowed(k: &Kept, id: &str, playing: bool) -> bool {
    !k.paused.iter().any(|p| p == id) && (!playing || k.with_game || id == "sales")
}
pub fn may_run(app: &AppHandle, id: &str) -> bool { with(app, |k| allowed(k, id, game_open())) }

pub fn ran(app: &AppHandle, id: &str, ms: u64, said: String, bad: Vec<String>) {
    with(app, |k| { let times = k.runs.get(id).map_or(0, |r| r.times) + 1; k.runs.insert(id.into(), Run { at: now(), ms, said, bad, times }); });
    let _ = app.emit("agents-changed", ());
}
fn last(app: &AppHandle, id: &str) -> u64 { with(app, |k| k.runs.get(id).map_or(0, |r| r.at)) }

#[tauri::command]
pub fn agents_view(app: AppHandle) -> Agents {
    Agents { kept: with(&app, |k| k.clone()), playing: game_open(), nightly: nightly_script().is_some(), now: *BUSY.lock().unwrap() }
}
#[tauri::command]
pub fn agent_may(app: AppHandle, id: String) -> bool { may_run(&app, &id) }
#[tauri::command]
pub fn agent_ran(app: AppHandle, id: String, ms: u64, said: String) { ran(&app, &id, ms, said, vec![]); }
#[tauri::command]
pub fn agent_pause(app: AppHandle, id: String, on: bool) {
    with(&app, |k| { k.paused.retain(|p| *p != id); if on { k.paused.push(id); } });
    let _ = app.emit("agents-changed", ());
}
#[tauri::command]
pub fn agents_with_game(app: AppHandle, on: bool) {
    with(&app, |k| k.with_game = on);
    let _ = app.emit("agents-changed", ());
}

/// The nightly checks are part of the project folder: only there when Lodestone runs from it.
fn nightly_script() -> Option<PathBuf> {
    if !cfg!(debug_assertions) { return None; }
    Some(Path::new(env!("CARGO_MANIFEST_DIR")).parent()?.join("tools/night/run.mjs")).filter(|p| p.exists())
}

/// Due once a day, from half past five in the morning: `today` is that moment today.
fn nightly_due(last: u64, now: u64, today: u64) -> bool { now >= today && last < today }

/// Half past five this morning, his clock.
fn half_past_five(now: u64) -> u64 {
    #[cfg(windows)]
    {
        let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
        let since = t.wHour as u64 * 3600 + t.wMinute as u64 * 60 + t.wSecond as u64;
        return (now + 5 * 3600 + 1800).saturating_sub(since);
    }
    #[cfg(not(windows))]
    { now - now % 86_400 + 5 * 3600 + 1800 }
}

/// What the report says, in a line, and what needs a look.
fn read_report(v: &serde_json::Value) -> (String, Vec<String>) {
    let (mut bad, mut skipped, mut n) = (vec![], 0, 0);
    for (name, c) in v["checks"].as_object().into_iter().flatten() {
        n += 1;
        if c["skipped"].is_string() { skipped += 1; }
        for b in c["bad"].as_array().into_iter().flatten() {
            let t = b.as_str().map(String::from).unwrap_or_else(|| b.to_string());
            bad.push(format!("{name}: {}", t.chars().take(300).collect::<String>()));
        }
    }
    let said = match (n, bad.len()) { (0, _) => "It wrote no report".into(), (_, 0) => format!("All fine, {n} checks"), (_, 1) => "1 thing needs a look".into(), (_, b) => format!("{b} things need a look") };
    (if skipped > 0 { format!("{said} ({skipped} skipped)") } else { said }, bad)
}

fn nightly(app: &AppHandle, script: &Path) {
    let t = std::time::Instant::now();
    let mut c = std::process::Command::new("node");
    c.arg(script).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000 | 0x0000_4000); } // no window, below normal priority
    let (said, bad) = match c.output() {
        Ok(o) => serde_json::from_slice(&o.stdout).map(|v| read_report(&v)).unwrap_or(("The checks stopped before they finished".into(), vec![])),
        Err(_) => ("The checks couldn't start".into(), vec![]),
    };
    ran(app, "nightly", t.elapsed().as_millis() as u64, said, bad);
}

/// One look a minute at what's due, one helper at a time.
pub fn start(app: AppHandle) {
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(90));
        loop {
            let busy = |s| *BUSY.lock().unwrap() = s;
            if now().saturating_sub(last(&app, "flip")) >= 3600 && may_run(&app, "flip") {
                busy(Some("flip"));
                let t = std::time::Instant::now();
                if let Some(said) = flip_app::look(&app) { ran(&app, "flip", t.elapsed().as_millis() as u64, said, vec![]); }
                busy(None);
            }
            if let Some(s) = nightly_script() {
                let n = now();
                // Never while the game is open, whatever the switch says: it builds and tests for a minute.
                if nightly_due(last(&app, "nightly"), n, half_past_five(n)) && !game_open() && may_run(&app, "nightly") {
                    busy(Some("nightly"));
                    nightly(&app, &s);
                    busy(None);
                }
            }
            thread::sleep(Duration::from_secs(60));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paused_and_while_playing() {
        let mut k = Kept::default();
        assert!(allowed(&k, "flip", false) && !allowed(&k, "flip", true) && allowed(&k, "sales", true));
        k.with_game = true;
        assert!(allowed(&k, "flip", true));
        k.paused = vec!["flip".into(), "sales".into()];
        assert!(!allowed(&k, "flip", false) && !allowed(&k, "sales", true) && allowed(&k, "unsold", false));
    }

    #[test]
    fn nightly_once_a_day() {
        assert!(!nightly_due(0, 99, 100) && nightly_due(50, 100, 100) && !nightly_due(100, 500, 100));
        let n = now();
        assert!(half_past_five(n).abs_diff(n) <= 19 * 3600);
    }

    #[test]
    fn says_what_the_report_says() {
        let r = |v| read_report(&v);
        assert_eq!(r(serde_json::json!({ "checks": { "A": { "ok": true, "bad": [] }, "B": { "skipped": "x", "bad": [] } } })).0, "All fine, 2 checks (1 skipped)");
        assert_eq!(r(serde_json::json!({ "checks": { "A": { "bad": ["broke"] } } })), ("1 thing needs a look".into(), vec!["A: broke".to_string()]));
        assert_eq!(r(serde_json::json!({})).0, "It wrote no report");
    }
}
