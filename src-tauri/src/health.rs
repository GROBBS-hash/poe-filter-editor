//! The problem spotter (27 Dec 2026, he asked by voice: "can we not have some more diagnostic tools, performance tools ...
//! something that will help us find problems without me having to run into them all the time"). That day's three were all
//! written down somewhere already (overlays.log, trade_limits.log, "50 of 148") and nothing read them. So whatever goes
//! wrong says so here (`trouble`), everything the pages ask is timed (`src/timedCore.ts`), and so is what Lodestone takes
//! of the PC. Kept in health.json: the Health page shows it, the nightly checks read it (tools/night/logs.mjs). It never
//! shows anything over the game.

use super::*;
use std::collections::BTreeMap;
use std::sync::OnceLock;

#[derive(Serialize, serde::Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Problem {
    /// One line in the list: the same id again adds to it.
    pub id: String,
    pub title: String,
    pub count: u32,
    pub first: u64,
    pub last: u64,
    /// The newest few: when, and what exactly.
    pub seen: Vec<(u64, String)>,
    /// A picture of the game then.
    pub picture: Option<String>,
    /// Marked as fixed. Again after that: `back`.
    pub fixed: Option<u64>,
    pub back: bool,
}

/// How long one thing took on one day.
#[derive(Serialize, serde::Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Day { pub day: u64, pub n: u32, pub ms: u64, pub max: u64, pub bad: u32 }

/// What Lodestone took of the PC in one day, with the game open (`game`) or not.
#[derive(Serialize, serde::Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Use { pub day: u64, pub game: bool, pub n: u32, pub cpu: f64, pub cpu_max: f64, pub mb: f64, pub mb_max: f64 }

#[derive(Serialize, serde::Deserialize, Clone, Default)]
#[serde(default)]
pub struct Kept { pub since: u64, pub problems: Vec<Problem>, pub times: BTreeMap<String, Vec<Day>>, pub used: Vec<Use> }

static DIR: OnceLock<PathBuf> = OnceLock::new();
static ONE: Mutex<()> = Mutex::new(());
/// Tells the pages. Set by `start`: with the app named in `trouble`, every test would need the app's windows to run.
static TELL: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();
const SEEN: usize = 6;
const DAYS: usize = 14;

fn day(t: u64) -> u64 { ((t as i64 + play_app::utc_offset()) / 86_400) as u64 }

fn with<T: Default>(f: impl FnOnce(&mut Kept) -> T) -> T {
    let Some(file) = DIR.get().map(|d| d.join("health.json")) else { return T::default() };
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let mut k: Kept = filter_core::keep::load(&file).unwrap_or_default();
    if k.since == 0 { k.since = agents_app::now(); }
    let r = f(&mut k);
    let _ = filter_core::keep::save(&file, &k, false);
    r
}

impl Kept {
    fn trouble(&mut self, now: u64, id: &str, title: &str, what: &str) {
        let what: String = what.chars().take(300).collect();
        let i = self.problems.iter().position(|p| p.id == id).unwrap_or_else(|| {
            self.problems.push(Problem { id: id.into(), first: now, ..Default::default() });
            self.problems.len() - 1
        });
        let p = &mut self.problems[i];
        p.title = title.into();
        p.count += 1;
        p.last = now;
        if p.fixed.take().is_some() { p.back = true; }
        p.seen.insert(0, (now, what));
        p.seen.truncate(SEEN);
        // A month without it: gone by itself.
        self.problems.retain(|p| now.saturating_sub(p.last) < 30 * 86_400);
        if self.problems.len() > 80 { self.problems.sort_by_key(|p| std::cmp::Reverse(p.last)); self.problems.truncate(80); }
    }
    fn took(&mut self, today: u64, what: &str, n: u32, ms: u64, max: u64, bad: u32) {
        let days = self.times.entry(what.into()).or_default();
        if days.last().is_none_or(|d| d.day != today) { days.push(Day { day: today, ..Default::default() }); }
        let d = days.last_mut().unwrap();
        d.n += n; d.ms += ms; d.max = d.max.max(max); d.bad += bad;
        if days.len() > DAYS { days.remove(0); }
    }
    fn used(&mut self, today: u64, game: bool, cpu: f64, mb: f64) {
        let i = self.used.iter().position(|u| u.day == today && u.game == game).unwrap_or_else(|| {
            self.used.push(Use { day: today, game, ..Default::default() });
            self.used.len() - 1
        });
        let u = &mut self.used[i];
        let n = u.n as f64;
        u.cpu = (u.cpu * n + cpu) / (n + 1.0);
        u.mb = (u.mb * n + mb) / (n + 1.0);
        u.n += 1;
        u.cpu_max = u.cpu_max.max(cpu);
        u.mb_max = u.mb_max.max(mb);
        self.used.retain(|u| u.day + DAYS as u64 > today);
    }
}

/// Something went wrong. The same thing with the same words counts once in ten minutes.
pub fn trouble(id: &str, title: &str, what: &str) -> bool {
    static LATELY: Mutex<Vec<(String, u64)>> = Mutex::new(Vec::new());
    let now = agents_app::now();
    {
        let mut l = LATELY.lock().unwrap_or_else(|e| e.into_inner());
        l.retain(|x| now.saturating_sub(x.1) < 600);
        let key = format!("{id} {what}");
        if l.iter().any(|x| x.0 == key) { return false; }
        l.push((key, now));
    }
    with(|k| k.trouble(now, id, title, what));
    if let Some(f) = TELL.get() { f(); }
    true
}

/// The same, once it has been so `times` times in a row within 20 seconds: a flicker of light isn't trouble.
pub fn steady(id: &str, title: &str, what: &str, times: usize) -> bool {
    static SEEN: Mutex<Vec<(String, u64)>> = Mutex::new(Vec::new());
    let now = agents_app::now();
    let key = format!("{id} {what}");
    let n = {
        let mut s = SEEN.lock().unwrap_or_else(|e| e.into_inner());
        s.retain(|x| now.saturating_sub(x.1) < 20);
        s.push((key.clone(), now));
        s.iter().filter(|x| x.0 == key).count()
    };
    n >= times && trouble(id, title, what)
}

/// A picture of the game as it is now, to go with a problem: at most one in half an hour for each, the newest six kept.
pub fn picture(id: &str) {
    static LAST: Mutex<BTreeMap<String, u64>> = Mutex::new(BTreeMap::new());
    let now = agents_app::now();
    {
        let mut l = LAST.lock().unwrap_or_else(|e| e.into_inner());
        if l.get(id).is_some_and(|t| now.saturating_sub(*t) < 1800) { return; }
        l.insert(id.into(), now);
    }
    let Some(dir) = DIR.get().map(|d| d.join("health-pictures")) else { return };
    if !game_in_front() { return; }
    let Some((x, y, w, h)) = game_client_rect() else { return };
    let Ok(g) = screen::grab(x, y, w, h) else { return };
    let read = screen::ScreenRead { text: String::new(), colours: None, snapshot: Some((g.px, g.w, g.h, 0, 0, vec![])) };
    let Some(file) = screen::save_snapshot(&dir, &read, &format!("Problem spotter: {id}")) else { return };
    let mut old: Vec<PathBuf> = std::fs::read_dir(&dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "bmp")).collect();
    old.sort();
    while old.len() > 6 { let p = old.remove(0); let _ = std::fs::remove_file(p.with_extension("txt")); let _ = std::fs::remove_file(p); }
    with(|k| if let Some(p) = k.problems.iter_mut().find(|p| p.id == id) { p.picture = Some(file.display().to_string()); });
}

/// A price that is ten times what it was an hour or so ago, on something that's traded all the time (27 Dec: a Regal Shard at
/// 168 exalted). Uniques and thin markets do that by themselves.
pub fn silly(old: &filter_core::prices::PriceFile, new: &filter_core::prices::PriceFile) -> Vec<String> {
    if old.league != new.league { return vec![]; }
    let was: std::collections::HashMap<(&str, &Option<String>), f64> = old.items.iter().map(|i| ((i.name.as_str(), &i.variant), i.value)).collect();
    let mut out: Vec<(f64, String)> = new.items.iter().filter(|i| i.volume.is_some()).filter_map(|i| {
        let w = *was.get(&(i.name.as_str(), &i.variant))?;
        let times = if w > 0.0 && i.value > 0.0 { (i.value / w).max(w / i.value) } else { return None };
        (times >= 10.0 && i.value.max(w) >= 5.0).then(|| (times, format!("{} went from {} to {} {}", i.name, short(w), short(i.value), new.unit)))
    }).collect();
    out.sort_by(|a, b| b.0.total_cmp(&a.0));
    out.into_iter().take(5).map(|x| x.1).collect()
}
fn short(v: f64) -> String { if v >= 10.0 { format!("{v:.0}") } else { format!("{v:.2}") } }

#[derive(serde::Deserialize)]
pub struct Call { what: String, n: u32, ms: u64, max: u64, bad: u32 }

/// How long what the pages asked for took, about once a minute from each window.
#[tauri::command]
pub async fn health_times(calls: Vec<Call>) {
    let today = day(agents_app::now());
    with(|k| for c in calls.iter().filter(|c| c.what.len() < 60 && c.n > 0) { k.took(today, &c.what, c.n, c.ms, c.max, c.bad); });
}
/// A page noticed something. `times`: only once it has been so that often in a row. `shot`: with a picture of the game.
#[tauri::command]
pub async fn health_note(id: String, title: String, what: String, times: Option<usize>, shot: Option<bool>) {
    let new = match times { Some(n) if n > 1 => steady(&id, &title, &what, n), _ => trouble(&id, &title, &what) };
    if new && shot == Some(true) { picture(&id); }
}
#[tauri::command]
pub async fn health_view() -> Kept { with(|k| k.clone()) }
#[tauri::command]
pub async fn health_fixed(id: String, on: bool) {
    with(|k| if let Some(p) = k.problems.iter_mut().find(|p| p.id == id) { p.fixed = on.then(agents_app::now); if on { p.back = false; } });
}
/// Shows a problem's picture in its folder.
#[tauri::command]
pub fn health_picture(id: String) -> Result<(), String> {
    let file = with(|k| k.problems.iter().find(|p| p.id == id).and_then(|p| p.picture.clone())).filter(|f| Path::new(f).is_file()).ok_or("That picture is gone: only the newest six are kept")?;
    #[cfg(windows)]
    { std::process::Command::new("explorer").arg(format!("/select,{file}")).spawn().map_err(err)?; }
    let _ = file;
    Ok(())
}

pub fn start(app: AppHandle) {
    let _ = DIR.set(app.state::<AppState>().data_dir.clone());
    let _ = TELL.set(Box::new(move || { let _ = app.emit("health-changed", ()); }));
    // A part of Lodestone that stops dead says where. Not while health itself is writing (it would wait on itself).
    let before = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |p| {
        before(p);
        let at = p.location().map(|l| format!("{}:{}", l.file().rsplit(['/', '\\']).next().unwrap_or(""), l.line())).unwrap_or_default();
        if at.starts_with("health.rs") { return; }
        let said = p.payload().downcast_ref::<&str>().map(|s| s.to_string()).or_else(|| p.payload().downcast_ref::<String>().cloned()).unwrap_or_default();
        thread::spawn(move || { trouble(&format!("stopped:{at}"), "Part of Lodestone stopped", &format!("{at}: {said}")); });
    }));
    thread::Builder::new().name("health".into()).spawn(move || {
        let mut last: Option<(std::time::Instant, f64)> = None;
        // The last five minutes, a look every half minute.
        let mut lately: std::collections::VecDeque<f64> = Default::default();
        loop {
            thread::sleep(Duration::from_secs(30));
            let Some((secs, mb)) = pc::ours() else { continue };
            let now = std::time::Instant::now();
            if let Some((t, before)) = last.replace((now, secs)) {
                let gone = now.duration_since(t).as_secs_f64();
                // The PC slept, or a window's process ended: no fair number.
                if gone > 90.0 || secs < before { lately.clear(); continue; }
                let cpu = (secs - before) / gone / thread::available_parallelism().map_or(8, |n| n.get()) as f64 * 100.0;
                let game = agents_app::game_open();
                with(|k| k.used(day(agents_app::now()), game, cpu, mb));
                lately.push_back(cpu);
                if lately.len() > 10 { lately.pop_front(); }
                let five = lately.iter().sum::<f64>() / lately.len() as f64;
                if lately.len() == 10 && five > 8.0 {
                    trouble("busy", "Lodestone kept the PC busy", &format!("{}% of the processor for five minutes{}", five.round(), if game { " while the game was open" } else { "" }));
                    lately.clear();
                }
                if mb > 8000.0 { trouble("memory", "Lodestone used a lot of memory", &format!("{} GB", (mb / 1000.0).round())); }
            }
        }
    }).ok();
}

/// What Lodestone and the browser windows it runs take: processor seconds so far, and memory of their own in MB.
#[cfg(windows)]
mod pc {
    use windows::Win32::Foundation::{CloseHandle, FILETIME, HANDLE};
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows::Win32::System::Threading::{GetCurrentProcessId, GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};

    /// PROCESS_MEMORY_COUNTERS_EX.
    #[repr(C)]
    #[derive(Default)]
    struct Mem { cb: u32, faults: u32, peak_set: usize, set: usize, a: usize, b: usize, c: usize, d: usize, page: usize, peak_page: usize, private: usize }
    #[link(name = "kernel32")]
    unsafe extern "system" { fn K32GetProcessMemoryInfo(p: HANDLE, m: *mut Mem, cb: u32) -> i32; }

    pub fn ours() -> Option<(f64, f64)> {
        let mut all: Vec<(u32, u32)> = vec![];
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
            let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
            let mut more = Process32FirstW(snap, &mut e).is_ok();
            while more { all.push((e.th32ProcessID, e.th32ParentProcessID)); more = Process32NextW(snap, &mut e).is_ok(); }
            let _ = CloseHandle(snap);
        }
        let mut ids = vec![unsafe { GetCurrentProcessId() }];
        let mut i = 0;
        while i < ids.len() {
            let more: Vec<u32> = all.iter().filter(|p| p.1 == ids[i] && !ids.contains(&p.0)).map(|p| p.0).collect();
            ids.extend(more);
            i += 1;
        }
        let (mut secs, mut mb) = (0.0, 0.0);
        for id in ids {
            unsafe {
                let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, id) else { continue };
                let (mut a, mut b, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
                if GetProcessTimes(p, &mut a, &mut b, &mut k, &mut u).is_ok() {
                    let s = |f: FILETIME| (((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64) as f64 / 1e7;
                    secs += s(k) + s(u);
                }
                let mut m = Mem::default();
                let cb = std::mem::size_of::<Mem>() as u32;
                m.cb = cb;
                if K32GetProcessMemoryInfo(p, &mut m, cb) != 0 { mb += m.private as f64 / 1e6; }
                let _ = CloseHandle(p);
            }
        }
        Some((secs, mb))
    }
}
#[cfg(not(windows))]
mod pc { pub fn ours() -> Option<(f64, f64)> { None } }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn problems_add_up_and_come_back() {
        let mut k = Kept::default();
        for i in 0..9 { k.trouble(1000 + i, "trade-pause", "Paused", &format!("until {i}")); }
        assert_eq!((k.problems.len(), k.problems[0].count, k.problems[0].seen.len(), k.problems[0].first), (1, 9, SEEN, 1000));
        assert_eq!(k.problems[0].seen[0].1, "until 8");
        k.problems[0].fixed = Some(2000);
        k.trouble(3000, "trade-pause", "Paused", "again");
        assert!(k.problems[0].back && k.problems[0].fixed.is_none());
        k.trouble(3000 + 31 * 86_400, "other", "Other", "x");
        assert_eq!(k.problems.iter().map(|p| p.id.as_str()).collect::<Vec<_>>(), ["other"]);
    }

    #[test]
    fn times_by_day() {
        let mut k = Kept::default();
        for d in 0..20 { k.took(d, "shop", 2, 400, 300, 0); k.took(d, "shop", 1, 200, 200, 1); }
        let v = &k.times["shop"];
        assert_eq!((v.len(), v[0].day, v[13].n, v[13].ms, v[13].max, v[13].bad), (DAYS, 6, 3, 600, 300, 1));
        k.used(20, true, 2.0, 100.0); k.used(20, true, 4.0, 300.0); k.used(20, false, 9.0, 1.0);
        assert_eq!((k.used.len(), k.used[0].cpu, k.used[0].cpu_max, k.used[0].mb), (2, 3.0, 4.0, 200.0));
    }

    #[test]
    fn a_price_that_makes_no_sense() {
        let file = |v: &[(&str, f64, bool)]| filter_core::prices::PriceFile { league: "A".into(), unit: "exalted".into(), items: v.iter()
            .map(|x| serde_json::from_value(serde_json::json!({ "name": x.0, "base": "", "cat": "Currency", "value": x.1, "volume": x.2.then_some(9.0) })).unwrap()).collect(), ..serde_json::from_str(r#"{"game":"poe2","league":"A","updated":"","unit":"exalted","items":[]}"#).unwrap() };
        let old = file(&[("Regal Shard", 0.2, true), ("Divine Orb", 500.0, true), ("Scrap", 0.01, true), ("Some Unique", 2.0, false)]);
        let new = file(&[("Regal Shard", 168.0, true), ("Divine Orb", 520.0, true), ("Scrap", 0.2, true), ("Some Unique", 90.0, false)]);
        assert_eq!(silly(&old, &new), ["Regal Shard went from 0.20 to 168 exalted"]);
        assert!(silly(&new, &new).is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn what_it_takes_of_the_pc() { let (secs, mb) = pc::ours().unwrap(); assert!(secs >= 0.0 && mb > 1.0, "{secs} {mb}"); }
}
