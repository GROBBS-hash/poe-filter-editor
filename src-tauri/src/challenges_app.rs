//! League challenges (10 Dec 2026): the Challenges page, the in-game challenge tracker window ("challenges") and the
//! Ctrl+D map check's "counts for" lines. Logic in `filter_core::challenges`; kept in challenges.json (PoE 1 only).
//!
//! Your progress is read from your challenge page on pathofexile.com. A script can't fetch it (Cloudflare answers
//! 403 "Just a moment..." to anything but a browser, checked 10 Dec), so it opens in a small window of the editor's
//! own browser, which shares the "Log in with pathofexile.com" login. The window starts hidden and only shows when
//! the page doesn't come through by itself (a human check to tick, or not logged in). A script in the page collects
//! each challenge block and hands it back through the address's #fragment (the page has no access to the editor).

use super::*;
use filter_core::challenges::{self as ch, Progress, RunSpec, SitePage, Status};
use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Saved {
    progress: Progress,
    /// "Challenge" or "Challenge|Step" -> your own tick (true) or untick (false).
    manual: BTreeMap<String, bool>,
    /// What moved at the last read that changed something (newest read first in time order).
    moves: Vec<Move>,
    /// When those moves were read, and the map you'd just finished, when it was a read after a map.
    moves_at: Option<i64>,
    moves_map: Option<String>,
    /// Challenges that map should have moved but didn't (from your Ctrl+D of it).
    missed: Vec<String>,
    /// Why the last read after a map didn't work (None when it did).
    auto_note: Option<String>,
}

/// One challenge that moved between two reads.
#[derive(Serialize, Deserialize, Clone)]
pub struct Move {
    pub challenge: String,
    pub from: u32,
    pub to: u32,
    pub need: u32,
    pub unit: Option<String>,
    /// Finished at this read.
    pub finished: bool,
}

static SAVED: Mutex<Option<Saved>> = Mutex::new(None);
/// The last map you Ctrl+D'd, as a run (time, run): the tracker uses it for the map you open next.
static LAST_MAP: Mutex<Option<(i64, RunSpec)>> = Mutex::new(None);

fn path(app: &AppHandle) -> PathBuf { crate::game_dir(&app.state::<AppState>()).join("challenges.json") }

/// Changing game: the other game's file loads on next use.
pub fn forget() { *SAVED.lock().unwrap() = None; *LOADED.lock().unwrap() = None; }

// ---------- which challenge list ----------

/// The game whose list is loaded, and when GitHub was last asked for a newer list (per game).
static LOADED: Mutex<Option<Game>> = Mutex::new(None);
static FETCHED: Mutex<Vec<(Game, std::time::Instant)>> = Mutex::new(Vec::new());
const LIST_URL: &str = "https://raw.githubusercontent.com/GROBBS-hash/poe-filter-editor/main/core/data";

fn list_file(game: Game) -> &'static str { if game == Game::Poe2 { "challenges_poe2.json" } else { "challenges_poe1.json" } }
fn cached_list(app: &AppHandle) -> PathBuf { crate::game_dir(&app.state::<AppState>()).join("challenges_list.json") }

/// Loads the active game's challenge list (the built-in one, or a newer one fetched before) when the game changed,
/// and asks GitHub for a newer list once an hour, so a new league's challenges arrive without an app update.
fn ensure_list(app: &AppHandle) {
    let game = active_game(&app.state::<AppState>());
    let changed = { let mut l = LOADED.lock().unwrap(); let c = *l != Some(game); *l = Some(game); c };
    if changed {
        let mut d = ch::parse(ch::builtin(game == Game::Poe2)).unwrap_or_default();
        if let Some(c) = std::fs::read_to_string(cached_list(app)).ok().and_then(|t| ch::parse(&t).ok()) {
            if c.version > d.version { d = c; }
        }
        ch::set_data(d);
    }
    let due = {
        let mut f = FETCHED.lock().unwrap();
        let due = f.iter().find(|(g, _)| *g == game).is_none_or(|(_, t)| t.elapsed() > Duration::from_secs(3600));
        if due { f.retain(|(g, _)| *g != game); f.push((game, std::time::Instant::now())); }
        due
    };
    if !due { return; }
    let app = app.clone();
    thread::spawn(move || {
        let url = format!("{LIST_URL}/{}", list_file(game));
        let Ok(resp) = ureq::get(&url).set("User-Agent", "poe-filter-editor").timeout(Duration::from_secs(20)).call() else { return };
        let Ok(text) = resp.into_string() else { return };
        let Ok(d) = ch::parse(&text) else { return };
        if d.version <= ch::data().version || active_game(&app.state::<AppState>()) != game { return; }
        let _ = std::fs::write(cached_list(&app), &text);
        ch::set_data(d);
        let _ = app.emit("challenges-update", ());
    });
}

fn with<T>(app: &AppHandle, f: impl FnOnce(&mut Saved) -> T) -> T {
    let mut g = SAVED.lock().unwrap();
    let s = g.get_or_insert_with(|| filter_core::keep::load(&path(app)).unwrap_or_default());
    f(s)
}

fn save(app: &AppHandle) {
    if let Some(t) = with(app, |s| serde_json::to_string(s).ok()) { let _ = filter_core::keep::save_text(&path(app), &t); }
    let _ = app.emit("challenges-update", ());
}

fn unix() -> i64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) }

/// Maps the tracker saw you run, how many times each.
fn runs(app: &AppHandle) -> ch::Runs {
    let mut out = ch::Runs::new();
    for r in play_app::maps_with_current(app) { *out.entry(r.name).or_insert(0) += 1; }
    out
}

fn statuses(app: &AppHandle) -> Vec<Status> {
    ensure_list(app);
    let runs = runs(app);
    with(app, |s| ch::status(&s.progress, &s.manual, &runs))
}

#[derive(Serialize)]
pub struct CurrentMap {
    pub name: String,
    /// What it counts for as you're running it (from your Ctrl+D of it, else just its name).
    pub hits: Vec<ch::Hit>,
    /// More it would count for with 8 Threads and a tier 3 Fate on the boss.
    pub could: Vec<ch::Hit>,
    /// You Ctrl+D'd it before opening, so its tier, rarity and Atlas Drops are known.
    pub checked: bool,
}

#[derive(Serialize)]
pub struct View {
    pub league: String,
    pub done: u32,
    pub of: u32,
    /// What the website said in all, when it said.
    pub site_total: Option<u32>,
    pub next_reward: Option<(u32, String)>,
    /// Every reward by count (shown before a new league's list is out).
    pub rewards: Vec<(u32, String)>,
    pub read_at: Option<i64>,
    pub list: Vec<Status>,
    pub plans: Vec<ch::Plan>,
    pub current: Option<CurrentMap>,
    /// Your website login is set (the read needs it).
    pub logged_in: bool,
    pub moves: Vec<Move>,
    pub moves_at: Option<i64>,
    pub moves_map: Option<String>,
    pub missed: Vec<String>,
    pub auto_note: Option<String>,
    /// Reads by itself after each map.
    pub auto: bool,
    /// Your map setup part by part: keep or drop.
    pub setup: Vec<ch::SetupPart>,
    /// Thread types that still count, closest to finishing first.
    pub threads: Vec<ch::ThreadPick>,
    pub poe2: bool,
    /// When the league starts, while its list isn't out yet.
    pub starts: Option<String>,
    /// What your next map finishes (from the last read), and what you can drop after it.
    pub last: Vec<ch::LastOne>,
    pub last_drop: Vec<String>,
}

#[tauri::command]
pub fn challenges_view(app: AppHandle) -> View {
    let list = statuses(&app);
    let done = list.iter().filter(|s| s.done).count() as u32;
    let plans = ch::plan(&list, 4);
    let setup = ch::setup_parts(&list);
    let threads = ch::thread_picks(&list);
    let (last, last_drop) = ch::last_map(&list);
    let current = play_app::current_map(&app).map(|r| {
        let checked = LAST_MAP.lock().unwrap().clone().filter(|(t, spec)| r.start - t < 900 && r.start + 60 >= *t && same_map(&spec.map, &r.name)).map(|(_, s)| s);
        let spec = checked.clone().unwrap_or_else(|| RunSpec { map: r.name.clone(), tier: r.level.saturating_sub(67).clamp(1, 16), ..Default::default() });
        let hits = ch::map_hits(&spec, &list);
        let full = RunSpec { threads: spec.threads.max(8), thread: spec.thread.clone().or(Some("any".into())), fate_tier: 3, fate: spec.fate.clone(), ..spec.clone() };
        let could = ch::map_hits(&full, &list).into_iter().filter(|h| !hits.iter().any(|x| x.challenge == h.challenge)).collect();
        CurrentMap { name: r.name, hits, could, checked: checked.is_some() }
    });
    let st = app.state::<AppState>();
    let s = st.store.lock().unwrap().settings.clone();
    let (site_total, read_at, moves, moves_at, moves_map, missed, auto_note) = with(&app, |x|
        (x.progress.total, x.progress.read_at, x.moves.clone(), x.moves_at, x.moves_map.clone(), x.missed.clone(), x.auto_note.clone()));
    View {
        league: ch::data().league.clone(), done, of: list.len() as u32, site_total, next_reward: ch::next_reward(done), rewards: ch::data().rewards.clone(), read_at,
        list, plans, current, logged_in: !s.poe_account.trim().is_empty() && !s.poesessid.trim().is_empty(),
        moves, moves_at, moves_map, missed, auto_note, auto: s.challenges_auto, setup, threads,
        poe2: active_game(&st) == Game::Poe2, starts: ch::data().starts.clone(), last, last_drop,
    }
}

fn same_map(a: &str, b: &str) -> bool {
    let sq = |s: &str| s.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect::<String>();
    !a.is_empty() && (sq(a) == sq(b) || sq(b).contains(&sq(a)) || sq(a).contains(&sq(b)))
}

/// Tick or untick a challenge (step None) or one of its steps; `done` None puts it back to what the site says.
#[tauri::command]
pub fn challenges_tick(app: AppHandle, name: String, step: Option<String>, done: Option<bool>) -> View {
    let key = match &step { Some(s) => format!("{name}|{s}"), None => name };
    with(&app, |s| match done { Some(d) => { s.manual.insert(key, d); } None => { s.manual.remove(&key); } });
    save(&app);
    challenges_view(app)
}

/// Forget all your own ticks (the website's read stays).
#[tauri::command]
pub fn challenges_clear_ticks(app: AppHandle) -> View {
    with(&app, |s| s.manual.clear());
    save(&app);
    challenges_view(app)
}

// ---------- the Ctrl+D map check ----------

/// What a map you Ctrl+D'd counts for, run with 8 Threads and a tier 3 Fate (the setup the challenges want), and
/// remembered so the tracker knows the map you open next.
pub fn for_map(app: &AppHandle, it: &filter_core::item::Item, info: &filter_core::maps::MapInfo, raw: &str) -> Vec<ch::Hit> {
    if active_game(&app.state::<AppState>()) != Game::Poe1 { return Vec::new(); }
    let occupant = raw.lines().find_map(filter_core::item::map_occupant);
    let base = it.base_type.trim_end_matches(" Map").trim_start_matches("Blighted ").trim_start_matches("Blight-ravaged ").to_string();
    let map = match (it.rarity.as_str(), &occupant) {
        (_, Some(o)) if ["Baran", "Veritania", "Drox", "Al-Hezmin"].contains(&o.as_str()) => format!("{o}'s Citadel"),
        (_, Some(o)) => o.clone(),
        ("Unique", _) => it.name.clone().unwrap_or(base),
        _ => base,
    };
    let drops = info.stats.iter().find(|s| s.starts_with("Atlas Drops"))
        .and_then(|s| s.chars().filter(|c| c.is_ascii_digit()).collect::<String>().parse().ok()).unwrap_or(0);
    let spec = RunSpec {
        map, tier: info.tier.or(it.map_tier).unwrap_or(0), rare: it.rarity == "Rare", drops, originator: it.zana_memory,
        mods: info.mods.len() as u32, ..Default::default()
    };
    *LAST_MAP.lock().unwrap() = Some((unix(), spec.clone()));
    let list = statuses(app);
    let full = RunSpec { thread: Some("any".into()), threads: 8, fate_tier: 3, ..spec };
    ch::map_hits(&full, &list)
}

// ---------- reading the website ----------

#[derive(Deserialize, Default)]
#[serde(default)]
struct PageResult {
    #[serde(flatten)]
    page: SitePage,
    n: usize,
    title: String,
    body: String,
}

const READ_LABEL: &str = "poechallenges";

/// The script run in the challenge page: finds each challenge's block by its title and sends back what it shows.
fn page_script() -> String {
    let d = ch::data();
    let names: Vec<&str> = d.challenges.iter().map(|c| c.name.as_str()).collect();
    let names = serde_json::to_string(&names).unwrap_or_default();
    r#"(function(){try{
if(document.readyState!=='complete')return;
if(/lodestone/.test(location.hash))return;
var names=__NAMES__;
var sq=function(s){return (s||'').toLowerCase().replace(/[^a-z0-9]/g,'')};
var want={};names.forEach(function(n){want[sq(n)]=1});
var HEADS='h1,h2,h3,h4,h5,h6,.title,[class*=title],[class*=name],strong,b';
var isHead=function(x){var t=(x.textContent||'').trim();return t.length<80&&want[sq(t)]};
var blocks=[],seen={};
var heads=document.querySelectorAll(HEADS);
for(var i=0;i<heads.length;i++){var h=heads[i];var t=(h.textContent||'').trim();if(!isHead(h)||seen[sq(t)])continue;seen[sq(t)]=1;
 var c=h;for(var k=0;k<7&&c.parentElement;k++){var p=c.parentElement;var n=0;var hs=p.querySelectorAll(HEADS);for(var j=0;j<hs.length;j++){if(isHead(hs[j]))n++}if(n>1)break;c=p}
 var cls=String(c.className||'');
 var done=/incomplete|unfinished|not-?complete|locked/i.test(cls)?false:(/complete|finished|done|achieved/i.test(cls)?true:null);
 var txt=c.innerText||c.textContent||'';var m=txt.match(/(\d[\d,]*)\s*\/\s*(\d[\d,]*)/);
 var s=[];var subs=c.querySelectorAll('li,tr,[class*=detail] span,[class*=step],[class*=objective],[class*=require]');
 for(var q=0;q<subs.length;q++){var e=subs[q];if(e.querySelector('li,tr'))continue;var tt=(e.innerText||e.textContent||'').trim();if(!tt||tt.length>200)continue;
  var ec=String(e.className||'');var dd=/incomplete|unfinished|not-?complete/i.test(ec)?false:(/finished|complete|done|achieved|checked/i.test(ec)?true:null);
  var pm=tt.match(/(\d[\d,]*)\s*\/\s*(\d[\d,]*)/);s.push([tt,dd,pm?pm[0]:''])}
 blocks.push({t:t,d:done,p:m?m[0]:null,s:s,h:c.outerHTML.slice(0,700)})}
var body=(document.body&&document.body.innerText)||'';var tm=body.match(/(\d+)\s*\/\s*40\b/);
var out={blocks:blocks,total:tm?tm[0]:null,title:document.title,n:blocks.length,body:blocks.length?'':body.slice(0,1500)};
location.hash='lodestone='+encodeURIComponent(JSON.stringify(out));
}catch(e){location.hash='lodestone-error='+encodeURIComponent(String(e))}})();"#.replace("__NAMES__", &names)
}

fn tell(app: &AppHandle, ok: bool, msg: &str) {
    let _ = app.emit("challenges-read", serde_json::json!({ "ok": ok, "message": msg }));
}

/// "Read from pathofexile.com": opens your challenge page in a hidden window of the editor's browser, reads it and
/// closes it. It shows itself after 10 s if the page needs you (a human check, or logging in).
#[tauri::command]
pub async fn challenges_read(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window(READ_LABEL) {
        let _ = w.unminimize(); let _ = w.show(); let _ = w.set_focus();
        return Ok(());
    }
    start_read(app, None)
}

/// A map just finished (map tracker): read the website again in 30 s, quietly, so the page and tracker show what
/// that map moved. Only once you've read it by hand at least once, and never shows a window (it's the middle of
/// a game): if the website wants a human check, it says so on the page and waits for you to press Read.
pub fn map_finished(app: &AppHandle, map: String) {
    if active_game(&app.state::<AppState>()) != Game::Poe1 { return; }
    let s = app.state::<AppState>().store.lock().unwrap().settings.clone();
    if !s.challenges_auto || s.poe_account.trim().is_empty() { return; }
    if with(app, |x| x.progress.read_at.is_none()) { return; }
    // What it should move: from your Ctrl+D of it (Threads/Fate can't be seen, so only what the map itself gives).
    let list = statuses(app);
    let spec = LAST_MAP.lock().unwrap().clone().filter(|(t, sp)| unix() - t < 3 * 3600 && same_map(&sp.map, &map)).map(|(_, sp)| sp);
    let expect: Vec<String> = spec.map(|sp| ch::map_hits(&sp, &list).into_iter().map(|h| h.challenge)
        .filter(|c| ![ch::INTREPID, ch::UNIQUES, ch::NESTS].contains(&c.as_str())).collect()).unwrap_or_default();
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(30));
        if app.get_webview_window(READ_LABEL).is_some() { return; }
        let _ = start_read(app, Some((map, expect)));
    });
}

/// `after`: Some((map, challenges it should move)) for the quiet read after a map.
fn start_read(app: AppHandle, after: Option<(String, Vec<String>)>) -> Result<(), String> {
    let quiet = after.is_some();
    if active_game(&app.state::<AppState>()) == Game::Poe2 {
        return Err("The website doesn't show PoE 2 challenges as far as we know: tick them yourself below (press H in game to see them)".into());
    }
    let account = app.state::<AppState>().store.lock().unwrap().settings.poe_account.trim().to_string();
    if account.is_empty() { return Err("Log in with pathofexile.com first (Stash worth page, or the button here)".into()); }
    let url: tauri::Url = format!("https://www.pathofexile.com/account/view-profile/{}/challenges", account.replace('#', "-"))
        .parse().map_err(err)?;
    let w = tauri::WebviewWindowBuilder::new(&app, READ_LABEL, tauri::WebviewUrl::External(url))
        .title("Your challenges on pathofexile.com · PoE Lodestone")
        .inner_size(900.0, 760.0)
        .center()
        .visible(false)
        .focused(false)
        .build()
        .map_err(err)?;
    let script = page_script();
    thread::spawn(move || {
        let fail = |app: &AppHandle, w: &tauri::WebviewWindow, msg: &str| {
            let _ = w.close();
            with(app, |s| s.auto_note = Some(format!("Couldn't update after your map: {msg}. Press Read my progress.")));
            save(app);
            tell(app, false, msg);
        };
        let started = std::time::Instant::now();
        let mut shown = false;
        let mut empty_reads = 0;
        loop {
            thread::sleep(Duration::from_millis(1500));
            if app.get_webview_window(READ_LABEL).is_none() { tell(&app, false, "Closed before your challenges were read"); return; }
            if quiet && started.elapsed() > Duration::from_secs(90) { fail(&app, &w, "the website wanted a check or didn't load"); return; }
            if started.elapsed() > Duration::from_secs(5 * 60) { let _ = w.close(); tell(&app, false, "Timed out: the page didn't load"); return; }
            if !quiet && !shown && started.elapsed() > Duration::from_secs(10) {
                shown = true;
                let _ = w.show();
                let _ = w.set_focus();
                tell(&app, false, "The website wants you: tick its check or log in in the window that opened, the read carries on by itself");
            }
            let at = w.url().map(|u| u.to_string()).unwrap_or_default();
            if let Some(i) = at.find("#lodestone-error=") {
                let e = urlencoding_decode(&at[i + 17..]);
                if quiet { fail(&app, &w, "couldn't read the page"); return; }
                let _ = w.close();
                tell(&app, false, &format!("Couldn't read the page: {e}"));
                return;
            }
            if let Some(i) = at.find("#lodestone=") {
                let json = urlencoding_decode(&at[i + 11..]);
                let res: PageResult = serde_json::from_str(&json).unwrap_or_default();
                // Kept for checking the reader against the real page.
                let _ = std::fs::write(crate::game_dir(&app.state::<AppState>()).join("challenges_page.json"), &json);
                if res.n == 0 {
                    empty_reads += 1;
                    if empty_reads >= 3 {
                        if quiet { fail(&app, &w, "found no challenges on the page"); return; }
                        let _ = w.show();
                        let why = if res.body.to_lowercase().contains("log in") || res.title.to_lowercase().contains("login") {
                            "You're not logged in there: log in in that window, then press Read again"
                        } else { "Found no challenges on that page (is your profile's challenge tab hidden?). The window stays open so you can look" };
                        tell(&app, false, why);
                        return;
                    }
                    let _ = w.eval("location.hash=''");
                    continue;
                }
                let progress = ch::from_site(&res.page, unix());
                let found = res.n;
                let before = statuses(&app);
                with(&app, |s| s.progress = progress);
                let now = statuses(&app);
                let moves: Vec<Move> = now.iter().filter_map(|n| {
                    let b = before.iter().find(|b| b.name == n.name)?;
                    (n.have != b.have || n.done != b.done).then(|| Move { challenge: n.name.clone(), from: b.have.min(b.need), to: n.have.min(n.need),
                        need: n.need, unit: n.unit.clone(), finished: n.done && !b.done })
                }).collect();
                with(&app, |s| {
                    s.auto_note = None;
                    // Keep the last moves until something new moves, so the page still shows them.
                    if !moves.is_empty() || after.is_some() {
                        s.missed = after.as_ref().map(|(_, e)| e.iter().filter(|c| !moves.iter().any(|m| &m.challenge == *c)).cloned().collect()).unwrap_or_default();
                        s.moves = moves.clone();
                        s.moves_at = Some(unix());
                        s.moves_map = after.as_ref().map(|(m, _)| m.clone());
                    }
                });
                save(&app);
                let _ = w.close();
                tell(&app, true, &format!("Read {found} challenges from pathofexile.com"));
                return;
            }
            // Not on the challenge page (the human check, a login page): wait for it.
            if at.contains("/challenges") { let _ = w.eval(&script); }
        }
    });
    Ok(())
}

fn urlencoding_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) { out.push(v); i += 3; continue; }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}
