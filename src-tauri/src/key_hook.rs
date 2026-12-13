//! Swallows the app's hotkeys before the game sees them (13 Dec 2026, PoE 2: "every time I press Control-D, my
//! character moves to the right ... I can't price check it", in a reward window). The shortcut plugin's
//! RegisterHotKey stops Windows' key messages, but the game reads the keyboard itself (raw input), so with WASD
//! movement the D still walked him, and walking closes the reward window. A low-level keyboard hook runs before
//! raw input: while the keys are on (game in front), a hotkey's key press is eaten here and its action run.
//! Only real key presses are touched (not the Ctrl+C the price check sends itself). If the hook can't start, the
//! plugin's hotkeys work as before.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, OnceLock};
use tauri::AppHandle;
use tauri_plugin_global_shortcut::{Modifiers, Shortcut};
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, GetMessageW, SetWindowsHookExW, HC_ACTION, KBDLLHOOKSTRUCT, LLKHF_INJECTED, MSG, WH_KEYBOARD_LL,
    WM_KEYDOWN, WM_KEYUP, WM_SYSKEYDOWN, WM_SYSKEYUP,
};

/// (virtual key, ctrl, alt, shift, win) → shortcut id, for the keys the plugin registered.
static KEYS: Mutex<Vec<(u32, bool, bool, bool, bool, u32)>> = Mutex::new(Vec::new());
static APP: OnceLock<AppHandle> = OnceLock::new();
/// The key whose press was eaten, so its release (and held-down repeats) are eaten too.
static HELD: AtomicU32 = AtomicU32::new(0);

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
    if code == HC_ACTION as i32 && crate::KEYS_ON.load(Ordering::Relaxed) {
        let k = unsafe { &*(lp.0 as *const KBDLLHOOKSTRUCT) };
        if k.flags.0 & LLKHF_INJECTED.0 == 0 {
            let msg = wp.0 as u32;
            if msg == WM_KEYUP || msg == WM_SYSKEYUP {
                if HELD.load(Ordering::Relaxed) == k.vkCode { HELD.store(0, Ordering::Relaxed); return LRESULT(1); }
            } else if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
                if HELD.load(Ordering::Relaxed) == k.vkCode { return LRESULT(1); } // held down: repeats
                let (c, a, s, w) = (down(VK_CONTROL), down(VK_MENU), down(VK_SHIFT), down(VK_LWIN) || down(VK_RWIN));
                let hit = KEYS.lock().ok().and_then(|l| l.iter().find(|x| x.0 == k.vkCode && x.1 == c && x.2 == a && x.3 == s && x.4 == w).map(|x| x.5));
                if let (Some(id), Some(app)) = (hit, APP.get()) {
                    HELD.store(k.vkCode, Ordering::Relaxed);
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

pub fn start(app: AppHandle) {
    if APP.set(app).is_err() { return; }
    std::thread::spawn(|| unsafe {
        if SetWindowsHookExW(WH_KEYBOARD_LL, Some(proc), None, 0).is_err() { return; }
        // The hook runs on this thread's message loop.
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {}
    });
}

#[cfg(test)]
mod tests {
    use super::*;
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
