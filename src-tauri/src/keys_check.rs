//! "Why don't my hotkeys work?" (22 Dec 2026, from GoOrb; he picked the mock-up). Two answers:
//! - Path of Exile runs as administrator and Lodestone doesn't: Windows then keeps us from hearing keys pressed in the
//!   game and from sending it Ctrl+C. A note over the game and a bar in the editor say so, with a button that starts
//!   Lodestone again as administrator (Windows asks first).
//! - Settings, Hotkeys: when each key was last heard, or that another program has it.

use super::*;
use std::collections::HashMap;
use std::time::Instant;

static HEARD: Mutex<Option<HashMap<String, Instant>>> = Mutex::new(None);
static TAKEN: Mutex<Vec<String>> = Mutex::new(Vec::new());
static BLOCKED: AtomicBool = AtomicBool::new(false);
static DISMISSED: AtomicBool = AtomicBool::new(false);

/// The setting a key belongs to ("key_price"), or "chat_0" for the chat keys.
fn name_of(a: HotAction) -> String {
    match a {
        HotAction::QuickEdit => "key_quick_edit".into(), HotAction::Batch => "key_batch".into(), HotAction::Reload => "key_reload".into(),
        HotAction::Cycle => "key_cycle".into(), HotAction::Build => "key_build".into(), HotAction::Price => "key_price".into(),
        HotAction::Atlas => "key_atlas".into(), HotAction::Wiki => "key_wiki".into(), HotAction::Read => "key_read".into(),
        HotAction::Find => "key_find".into(), HotAction::Editor => "key_editor".into(), HotAction::LiveHit => "key_live_hit".into(), HotAction::Shop => "key_shop".into(), HotAction::Voice => "key_voice".into(),
        HotAction::Play(l) => format!("key_{l}"), HotAction::Chat(i) => format!("chat_{i}"),
    }
}

pub fn heard(a: HotAction) { HEARD.lock().unwrap().get_or_insert_with(HashMap::new).insert(name_of(a), Instant::now()); }

/// The keys are being taken again: whatever fails this time is what another program has.
pub fn start() { TAKEN.lock().unwrap().clear(); }
pub fn failed(a: HotAction) { TAKEN.lock().unwrap().push(name_of(a)); }

#[derive(Serialize)]
pub struct KeyState { name: String, heard: Option<u64>, taken: bool }

#[tauri::command]
pub fn hotkey_states() -> Vec<KeyState> {
    let heard = HEARD.lock().unwrap();
    let taken = TAKEN.lock().unwrap();
    let mut out: Vec<KeyState> = heard.iter().flatten()
        .map(|(k, t)| KeyState { name: k.clone(), heard: Some(t.elapsed().as_secs()), taken: taken.contains(k) }).collect();
    for k in taken.iter() {
        if !out.iter().any(|o| &o.name == k) { out.push(KeyState { name: k.clone(), heard: None, taken: true }); }
    }
    out
}

/// Path of Exile is running as administrator and we aren't (and he hasn't said "Not now").
#[tauri::command]
pub fn admin_blocked() -> bool { BLOCKED.load(Ordering::Relaxed) && !DISMISSED.load(Ordering::Relaxed) }

#[tauri::command]
pub fn admin_not_now(app: AppHandle) { DISMISSED.store(true, Ordering::Relaxed); let _ = app.emit("admin-blocked", false); }

/// Looks every few seconds while the game is open. The note over the game shows once per run.
pub fn watch(app: AppHandle) {
    #[cfg(windows)]
    thread::spawn(move || {
        if imp::we_are_admin() { return; }
        let mut said = false;
        loop {
            thread::sleep(Duration::from_secs(4));
            let now = imp::game_is_admin();
            if BLOCKED.swap(now, Ordering::Relaxed) != now {
                let _ = app.emit("admin-blocked", admin_blocked());
                key_log(&app, if now { "the game runs as administrator and Lodestone doesn't: keys can't work" } else { "the game no longer runs as administrator" });
            }
            if now && !said && !DISMISSED.load(Ordering::Relaxed) && game_in_front() {
                said = true;
                game_note(&app, "Your hotkeys won't work: Path of Exile is running as administrator. Open Lodestone to fix it.".into(), 10);
            }
        }
    });
    #[cfg(not(windows))]
    let _ = app;
}

/// Starts Lodestone again as administrator. Windows asks first; if he says no, nothing changes.
#[tauri::command(async)]
pub fn restart_as_admin(app: AppHandle) -> Result<(), String> {
    if tauri::is_dev() { return Err("This is the version Start editor.bat runs: close it, then right-click Start editor.bat and pick Run as administrator".into()); }
    #[cfg(windows)]
    {
        imp::start_as_admin()?;
        win_place::mark_front(&app);
        app.exit(0);
        Ok(())
    }
    #[cfg(not(windows))]
    { let _ = app; Err("Only on Windows".into()) }
}

/// The copy started as administrator waits for the old one to close first: only one Lodestone runs at a time, and the
/// new one would otherwise hand over to the old one and stop.
pub fn wait_for_old() {
    #[cfg(windows)]
    {
        let args: Vec<String> = std::env::args().collect();
        if let Some(pid) = args.iter().position(|a| a == imp::AFTER).and_then(|i| args.get(i + 1)).and_then(|p| p.parse::<u32>().ok()) {
            imp::wait_for(pid);
        }
    }
}

#[cfg(windows)]
mod imp {
    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Win32::Foundation::{CloseHandle, E_ACCESSDENIED, HANDLE};
    use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcess, OpenProcessToken, WaitForSingleObject,
        PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE};
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, GetWindowThreadProcessId, SW_SHOWNORMAL};

    pub const AFTER: &str = "--after";

    fn admin(process: HANDLE) -> windows::core::Result<bool> {
        unsafe {
            let mut token = HANDLE::default();
            OpenProcessToken(process, TOKEN_QUERY, &mut token)?;
            let mut e = TOKEN_ELEVATION::default();
            let mut len = 0u32;
            let r = GetTokenInformation(token, TokenElevation, Some(&mut e as *mut _ as *mut _), std::mem::size_of::<TOKEN_ELEVATION>() as u32, &mut len);
            let _ = CloseHandle(token);
            r?;
            Ok(e.TokenIsElevated != 0)
        }
    }

    pub fn we_are_admin() -> bool { admin(unsafe { GetCurrentProcess() }).unwrap_or(false) }

    /// Windows refuses to tell us about a program with more rights than ours, so a plain "access denied" is a yes too.
    /// Any other trouble is a no: better no warning than a wrong one.
    pub fn game_is_admin() -> bool {
        unsafe {
            let Ok(h) = FindWindowW(w!("POEWindowClass"), PCWSTR::null()) else { return false };
            let mut pid = 0u32;
            GetWindowThreadProcessId(h, Some(&mut pid));
            if pid == 0 { return false; }
            let denied = |e: windows::core::Error| e.code() == E_ACCESSDENIED;
            match OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                Ok(p) => {
                    let r = admin(p).unwrap_or_else(denied);
                    let _ = CloseHandle(p);
                    r
                }
                Err(e) => denied(e),
            }
        }
    }

    pub fn start_as_admin() -> Result<(), String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let args = HSTRING::from(format!("{AFTER} {}", std::process::id()));
        let r = unsafe { ShellExecuteW(None, w!("runas"), &HSTRING::from(exe.as_os_str()), &args, PCWSTR::null(), SW_SHOWNORMAL) };
        // 32 or less is an error; saying No to Windows' question is one of them.
        if r.0 as isize > 32 { Ok(()) } else { Err("Windows didn't start it as administrator, so nothing changed".into()) }
    }

    pub fn wait_for(pid: u32) {
        unsafe {
            if let Ok(p) = OpenProcess(PROCESS_SYNCHRONIZE, false, pid) {
                WaitForSingleObject(p, 15_000);
                let _ = CloseHandle(p);
            }
        }
        // Its web pages' own processes close just after it.
        std::thread::sleep(std::time::Duration::from_millis(800));
    }
}
