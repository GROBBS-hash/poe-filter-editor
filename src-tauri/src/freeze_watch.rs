//! Freeze recorder (19 Dec 2026). The editor froze for good when he pressed Buy on the trade page (5:10 pm: "Not
//! Responding", no CPU used, closed by hand), and nothing said why. A watcher asks the main thread for a tick every
//! 2 seconds. If none comes for 10 seconds it appends to `freeze.txt` in the data folder: when, the last things the
//! trade page's code did (`note`), and where every thread is stuck (its calls, newest first, the main thread first),
//! so the next freeze names its own cause. When the main thread answers again it says so (a PC waking from sleep looks
//! the same: a gap that ends). Nothing is shown and nothing is changed. Times are Unix milliseconds.

use std::collections::VecDeque;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

static TICK: AtomicU64 = AtomicU64::new(0);
static MAIN_THREAD: AtomicU32 = AtomicU32::new(0);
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
    let _ = app.run_on_main_thread(|| MAIN_THREAD.store(stacks::this_thread(), Ordering::Relaxed));
    std::thread::Builder::new().name("freeze-watch".into()).spawn(move || {
        let mut stuck_at: Option<u64> = None;
        loop {
            let slept = now_ms();
            std::thread::sleep(Duration::from_secs(2));
            // The PC was asleep, not Lodestone stuck.
            if now_ms().saturating_sub(slept) > 8_000 { TICK.store(now_ms(), Ordering::Relaxed); continue; }
            let _ = app.run_on_main_thread(|| TICK.store(now_ms(), Ordering::Relaxed));
            let last = TICK.load(Ordering::Relaxed);
            let quiet = now_ms().saturating_sub(last);
            match stuck_at {
                None if quiet > STUCK_MS => {
                    stuck_at = Some(last);
                    // Said now: it may never answer again.
                    crate::health::trouble("freeze", "Lodestone froze", "No answer for over 10 seconds (freeze.txt says where)");
                    let notes = NOTES.lock().map(|n| n.iter().cloned().collect::<Vec<_>>().join("\n")).unwrap_or_default();
                    write(&file, &format!("\n=== {} the main thread hasn't answered since {last} ({} s)\nLast steps:\n{notes}\n", now_ms(), quiet / 1000));
                    write(&file, &format!("Where each thread is:\n{}\n", stacks::all(MAIN_THREAD.load(Ordering::Relaxed))));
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

#[cfg(all(windows, target_arch = "x86_64"))]
mod stacks {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{CloseHandle, LocalFree, HANDLE, HLOCAL};
    use windows::Win32::System::Diagnostics::Debug::{
        GetThreadContext, RtlLookupFunctionEntry, RtlVirtualUnwind, SymCleanup, SymFromAddrW, SymGetLineFromAddrW64,
        SymInitializeW, SymSetOptions, CONTEXT, CONTEXT_FULL_AMD64, IMAGEHLP_LINEW64, SYMBOL_INFOW, SYMOPT_DEFERRED_LOADS,
        SYMOPT_LOAD_LINES, SYMOPT_UNDNAME, UNW_FLAG_NHANDLER,
    };
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Thread32First, Thread32Next, TH32CS_SNAPTHREAD, THREADENTRY32};
    use windows::Win32::System::Threading::{
        GetCurrentProcess, GetCurrentProcessId, GetCurrentThreadId, GetThreadDescription, OpenThread, ResumeThread, SuspendThread,
        THREAD_GET_CONTEXT, THREAD_QUERY_LIMITED_INFORMATION, THREAD_SUSPEND_RESUME,
    };

    use std::os::windows::ffi::OsStrExt;

    /// Deep enough to reach what started the wait (48 cut off the main thread's own calls, 22 Dec).
    const DEPTH: usize = 160;

    pub fn this_thread() -> u32 { unsafe { GetCurrentThreadId() } }

    /// Every other thread's calls, newest first; the main thread first and in full. Threads with none of Lodestone's
    /// own code on them (WebView2's, Windows' pools) get one line each.
    pub fn all(main: u32) -> String {
        let mut threads: Vec<(u32, String, Vec<u64>)> = Vec::new();
        unsafe {
            let (me, pid) = (GetCurrentThreadId(), GetCurrentProcessId());
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0) else { return "(no thread list)".into() };
            let mut te = THREADENTRY32 { dwSize: std::mem::size_of::<THREADENTRY32>() as u32, ..Default::default() };
            let mut more = Thread32First(snap, &mut te).is_ok();
            while more {
                if te.th32OwnerProcessID == pid && te.th32ThreadID != me {
                    if let Ok(h) = OpenThread(THREAD_SUSPEND_RESUME | THREAD_GET_CONTEXT | THREAD_QUERY_LIMITED_INFORMATION, false, te.th32ThreadID) {
                        let name = GetThreadDescription(h).ok().map(|p| {
                            let s = p.to_string().unwrap_or_default();
                            let _ = LocalFree(Some(HLOCAL(p.0 as _)));
                            s
                        }).unwrap_or_default();
                        let pcs = walk(h);
                        threads.push((te.th32ThreadID, name, pcs));
                        let _ = CloseHandle(h);
                    }
                }
                more = Thread32Next(snap, &mut te).is_ok();
            }
            let _ = CloseHandle(snap);
        }
        threads.sort_by_key(|t| t.0 != main);
        let names = Names::new();
        let mut out = String::new();
        for (id, name, pcs) in threads {
            let frames: Vec<String> = pcs.iter().enumerate().map(|(i, pc)| names.of(if i == 0 { *pc } else { pc - 1 })).collect();
            let ours = frames.iter().any(|f| ["poe_filter_editor", "filter_core", "tauri", "wry", "tao::", "tokio"].iter().any(|k| f.contains(k)));
            let title = format!("--- thread {id}{}{}", if id == main { " MAIN" } else { "" }, if name.is_empty() { String::new() } else { format!(" ({name})") });
            if id == main || ours {
                out.push_str(&title);
                out.push('\n');
                for f in frames { out.push_str("    "); out.push_str(&f); out.push('\n'); }
            } else {
                out.push_str(&format!("{title}: {}\n", frames.first().cloned().unwrap_or_default()));
            }
        }
        out
    }

    /// The thread's return addresses, newest first. It's paused only while they're read, and nothing is allocated
    /// meanwhile (it may hold the heap's lock).
    unsafe fn walk(h: HANDLE) -> Vec<u64> {
        let mut pcs: Vec<u64> = Vec::with_capacity(DEPTH);
        unsafe {
            if SuspendThread(h) == u32::MAX { return pcs; }
            let mut ctx: CONTEXT = std::mem::zeroed();
            ctx.ContextFlags = CONTEXT_FULL_AMD64;
            if GetThreadContext(h, &mut ctx).is_ok() {
                while pcs.len() < DEPTH {
                    let pc = ctx.Rip;
                    if pc == 0 || ctx.Rsp == 0 { break; }
                    pcs.push(pc);
                    let mut base = 0u64;
                    let f = RtlLookupFunctionEntry(pc, &mut base, None);
                    if f.is_null() {
                        // A leaf function: its return address is on top of the stack.
                        ctx.Rip = *(ctx.Rsp as *const u64);
                        ctx.Rsp += 8;
                    } else {
                        let (mut data, mut frame) = (std::ptr::null_mut(), 0u64);
                        let _ = RtlVirtualUnwind(UNW_FLAG_NHANDLER, base, pc, f, &mut ctx, &mut data, &mut frame, None);
                    }
                }
            }
            ResumeThread(h);
        }
        pcs
    }

    /// Function names (and file:line where Lodestone's own debug info has them), from Windows' symbol helper.
    struct Names { proc: HANDLE }
    impl Names {
        fn new() -> Self {
            unsafe {
                let proc = GetCurrentProcess();
                SymSetOptions(SYMOPT_UNDNAME | SYMOPT_DEFERRED_LOADS | SYMOPT_LOAD_LINES);
                // Look beside the program for its debug info: without a folder given, Windows didn't load it.
                let dir: Vec<u16> = std::env::current_exe().ok().and_then(|e| e.parent().map(|d| d.as_os_str().encode_wide().collect::<Vec<u16>>()))
                    .unwrap_or_default().into_iter().chain([0]).collect();
                let _ = SymInitializeW(proc, PCWSTR(dir.as_ptr()), true);
                Names { proc }
            }
        }
        fn of(&self, addr: u64) -> String {
            unsafe {
                let mut buf = vec![0u64; (std::mem::size_of::<SYMBOL_INFOW>() + 1024) / 8];
                let sym = buf.as_mut_ptr() as *mut SYMBOL_INFOW;
                (*sym).SizeOfStruct = std::mem::size_of::<SYMBOL_INFOW>() as u32;
                (*sym).MaxNameLen = 500;
                let mut disp = 0u64;
                let name = if SymFromAddrW(self.proc, addr, Some(&mut disp), sym).is_ok() {
                    String::from_utf16_lossy(std::slice::from_raw_parts((*sym).Name.as_ptr(), ((*sym).NameLen as usize).min(500)))
                } else { format!("{addr:#x}") };
                let mut line = IMAGEHLP_LINEW64 { SizeOfStruct: std::mem::size_of::<IMAGEHLP_LINEW64>() as u32, ..Default::default() };
                let mut d32 = 0u32;
                if SymGetLineFromAddrW64(self.proc, addr, &mut d32, &mut line).is_ok() {
                    let file = line.FileName.to_string().unwrap_or_default();
                    let short = file.rsplit(['\\', '/']).take(2).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("/");
                    format!("{name}  ({short}:{})", line.LineNumber)
                } else { name }
            }
        }
    }
    impl Drop for Names { fn drop(&mut self) { unsafe { let _ = SymCleanup(self.proc); } } }
}

#[cfg(not(all(windows, target_arch = "x86_64")))]
mod stacks {
    pub fn this_thread() -> u32 { 0 }
    pub fn all(_: u32) -> String { String::new() }
}

#[cfg(all(test, windows, target_arch = "x86_64"))]
mod tests {
    /// A thread stuck on a lock is found by name, with the function it waits in.
    #[test]
    fn names_where_a_stuck_thread_waits() {
        static M: std::sync::Mutex<()> = std::sync::Mutex::new(());
        #[inline(never)]
        fn waits_for_the_lock() { let _g = M.lock().unwrap(); }
        let held = M.lock().unwrap();
        let t = std::thread::Builder::new().name("stuck-one".into()).spawn(waits_for_the_lock).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(300));
        let out = super::stacks::all(super::stacks::this_thread());
        drop(held);
        t.join().unwrap();
        assert!(out.contains("(stuck-one)") && out.contains("waits_for_the_lock"), "{out}");
    }
}
