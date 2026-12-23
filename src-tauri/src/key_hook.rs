//! Swallows the app's hotkeys before the game sees them (13 Dec 2026, PoE 2: "every time I press Control-D, my
//! character moves to the right ... I can't price check it", in a reward window). The shortcut plugin's
//! RegisterHotKey stops Windows' key messages, but the game reads the keyboard itself (raw input), so with WASD
//! movement the D still walked him, and walking closes the reward window. A low-level keyboard hook runs before
//! raw input: while the keys are on (game in front), a hotkey's key press is eaten here and its action run.
//! Only real key presses are touched (not the Ctrl+C the price check sends itself). If the hook can't start, the
//! plugin's hotkeys work as before.
//!
//! 15 Dec 2026, PoE 2 Ritual window: Ctrl+D walked him again. Two holes closed: (1) the hook only ate keys while
//! `KEYS_ON`, which the focus watcher sets up to a few hundred ms after the game comes back in front (after our price
//! window, an alt-tab, a loading screen), so a quick Ctrl+D in that gap went to the game; now the hook also eats a
//! hotkey whenever the game itself is in front at the moment of the press. (2) Windows silently drops a low-level hook
//! that is slow to answer once (a stall while the game loads), after which every Ctrl+D leaked until a restart; the
//! hook is now put back every 30 s and whenever the keys come on, and the shortcut plugin seeing a hotkey while the
//! game is in front (meaning the game saw it too) is logged in hotkeys.log and puts the hook back at once.

use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Mutex, OnceLock};
use tauri::AppHandle;
use tauri_plugin_global_shortcut::{Modifiers, Shortcut};
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, GetMessageW, SetTimer, SetWindowsHookExW, UnhookWindowsHookEx, HC_ACTION, HHOOK, KBDLLHOOKSTRUCT,
    LLKHF_INJECTED, MSG, WH_KEYBOARD_LL, WM_KEYDOWN, WM_KEYUP, WM_SYSKEYDOWN, WM_SYSKEYUP, WM_TIMER,
};

/// (virtual key, ctrl, alt, shift, win) → shortcut id, for the keys the plugin registered.
static KEYS: Mutex<Vec<(u32, bool, bool, bool, bool, u32)>> = Mutex::new(Vec::new());
static APP: OnceLock<AppHandle> = OnceLock::new();
/// The key whose press was eaten, so its release (and held-down repeats) are eaten too.
static HELD: AtomicU32 = AtomicU32::new(0);
/// When that key last came in (the hook's own clock, ms). A held key repeats at least once a second, so a longer gap
/// means its release was missed and this is a new press; it used to be eaten as a repeat (23 Dec, F6 twice).
static HELD_AT: AtomicU32 = AtomicU32::new(0);
const REPEAT_GAP: u32 = 1100;
/// Ask the hook thread to put the hook back (it may have been dropped by Windows).
static REHOOK: AtomicBool = AtomicBool::new(false);
/// Until when (the hook's clock, ms; 0 = no) his own key presses are held back while a chat command is typed. 23 Dec:
/// the S he walked with landed in "/itemfilter Poe 2 - League Start" and the game said "Failed to load Item Filter".
static HOLD_UNTIL: AtomicU32 = AtomicU32::new(0);
/// A command takes about 0.1 s; after this his keys work again whatever happened.
const HOLD_MOST: u32 = 600;
fn held_back(until: u32, now: u32) -> bool { until != 0 && (until.wrapping_sub(now) as i32) > 0 }

/// Holds back his key presses (never releases, or the game would think a key is still down) until it's dropped.
pub struct HoldKeys;
impl HoldKeys {
    pub fn start() -> Self {
        let now = unsafe { windows::Win32::System::SystemInformation::GetTickCount() };
        HOLD_UNTIL.store(now.wrapping_add(HOLD_MOST).max(1), Ordering::Relaxed);
        HoldKeys
    }
}
impl Drop for HoldKeys { fn drop(&mut self) { HOLD_UNTIL.store(0, Ordering::Relaxed); } }

/// How often the hook is put back anyway, in timer ticks of 1 s.
const REHOOK_EVERY: u32 = 30;

/// The Windows key code for a shortcut's key: letters, digits and F1-F24 (others stay with the plugin alone).
fn vk_of(sc: &Shortcut) -> Option<u32> {
    let k = format!("{:?}", sc.key);
    if let Some(c) = k.strip_prefix("Key") { let c = c.chars().next()?; return c.is_ascii_uppercase().then_some(c as u32); }
    if let Some(d) = k.strip_prefix("Digit") { let d = d.chars().next()?; return d.is_ascii_digit().then_some(d as u32); }
    if let Some(n) = k.strip_prefix('F').and_then(|n| n.parse::<u32>().ok()) { return (1..=24).contains(&n).then_some(0x70 + n - 1); }
    None
}

pub fn set_keys(taken: &[Shortcut]) {
    let list = taken.iter().filter_map(|sc| {
        let m = sc.mods;
        Some((vk_of(sc)?, m.contains(Modifiers::CONTROL), m.contains(Modifiers::ALT), m.contains(Modifiers::SHIFT), m.contains(Modifiers::SUPER), sc.id()))
    }).collect();
    *KEYS.lock().unwrap() = list;
}

fn down(vk: windows::Win32::UI::Input::KeyboardAndMouse::VIRTUAL_KEY) -> bool { unsafe { GetAsyncKeyState(vk.0 as i32) as u16 & 0x8000 != 0 } }

unsafe extern "system" fn proc(code: i32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        let k = unsafe { &*(lp.0 as *const KBDLLHOOKSTRUCT) };
        if k.flags.0 & LLKHF_INJECTED.0 == 0 {
            let msg = wp.0 as u32;
            if msg == WM_KEYUP || msg == WM_SYSKEYUP {
                if HELD.load(Ordering::Relaxed) == k.vkCode { HELD.store(0, Ordering::Relaxed); return LRESULT(1); }
            } else if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
                if held_back(HOLD_UNTIL.load(Ordering::Relaxed), k.time) { return LRESULT(1); }
                if HELD.load(Ordering::Relaxed) == k.vkCode {
                    let gap = k.time.wrapping_sub(HELD_AT.swap(k.time, Ordering::Relaxed));
                    if gap < REPEAT_GAP { return LRESULT(1); } // held down: repeats
                    HELD.store(0, Ordering::Relaxed);
                }
                let (c, a, s, w) = (down(VK_CONTROL), down(VK_MENU), down(VK_SHIFT), down(VK_LWIN) || down(VK_RWIN));
                let hit = KEYS.lock().ok().and_then(|l| l.iter().find(|x| x.0 == k.vkCode && x.1 == c && x.2 == a && x.3 == s && x.4 == w).map(|x| x.5));
                // On: the watcher has the keys on, or the game is in front right now (the watcher may not have caught up).
                let on = hit.is_some() && (crate::KEYS_ON.load(Ordering::Relaxed) || crate::game_in_front());
                if let (true, Some(id), Some(app)) = (on, hit, APP.get()) {
                    HELD.store(k.vkCode, Ordering::Relaxed);
                    HELD_AT.store(k.time, Ordering::Relaxed);
                    // Never do the work inside the hook: Windows drops a hook that takes too long.
                    let app = app.clone();
                    std::thread::spawn(move || crate::fire_hotkey(&app, id));
                    return LRESULT(1);
                }
            }
        }
    }
    unsafe { CallNextHookEx(None, code, wp, lp) }
}

/// Put the hook back soon (within a second): when the keys come on, or when a hotkey got past it.
pub fn refresh() { REHOOK.store(true, Ordering::Relaxed); }

pub fn start(app: AppHandle) {
    if APP.set(app).is_err() { return; }
    std::thread::spawn(|| unsafe {
        let Ok(mut hook) = SetWindowsHookExW(WH_KEYBOARD_LL, Some(proc), None, 0) else { return };
        // A thread timer: WM_TIMER every second on this thread's queue, to put the hook back when asked or every 30 s.
        SetTimer(None, 0, 1000, None);
        let mut ticks = 0u32;
        // The hook runs on this thread's message loop.
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            if msg.message != WM_TIMER { continue; }
            ticks += 1;
            if !REHOOK.swap(false, Ordering::Relaxed) && ticks < REHOOK_EVERY { continue; }
            ticks = 0;
            // The new hook first, then the old one goes, so no key slips through in between.
            if let Ok(h) = SetWindowsHookExW(WH_KEYBOARD_LL, Some(proc), None, 0) {
                let old: HHOOK = std::mem::replace(&mut hook, h);
                let _ = UnhookWindowsHookEx(old);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn keys_are_held_back_only_while_typing() {
        assert!(!held_back(0, 5));
        assert!(held_back(1600, 1000));
        assert!(!held_back(1600, 1600));
        assert!(!held_back(1600, 9000));
        assert!(held_back(100, u32::MAX - 100)); // the clock goes round
        let h = HoldKeys::start();
        assert_ne!(HOLD_UNTIL.load(Ordering::Relaxed), 0);
        drop(h);
        assert_eq!(HOLD_UNTIL.load(Ordering::Relaxed), 0);
    }
    #[test]
    fn key_codes() {
        let vk = |s: &str| vk_of(&s.parse::<Shortcut>().unwrap());
        assert_eq!(vk("Ctrl+D"), Some(0x44));
        assert_eq!(vk("Alt+3"), Some(0x33));
        assert_eq!(vk("F10"), Some(0x79));
        assert_eq!(vk("Ctrl+Space"), None);
        let sc: Shortcut = "Ctrl+D".parse().unwrap();
        assert!(sc.mods.contains(Modifiers::CONTROL) && !sc.mods.contains(Modifiers::ALT));
    }
}
