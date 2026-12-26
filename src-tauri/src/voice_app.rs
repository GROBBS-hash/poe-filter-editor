//! Voice control (23 Dec 2026): tap the key (Alt+V) or the microphone, say what the filter should do, and it's done, with a
//! small box over the game saying what was understood. Words are made out on this PC (voice_listen.py, with the hands-free
//! plugin's speech recognition); plain requests are read by `filter_core::voice`, looser ones by the Claude program he is
//! signed in to (`claude -p`, his own plan: only for him, so it's off on a PC without both). Nothing but the words is sent.
//! "For a while" changes are kept in voice.json and put back when the time is up, also after a restart.

use super::*;
use filter_core::voice::{self, Ask, Change, Made, Names};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, Command, Stdio};

const LABEL: &str = "voice";

#[derive(Serialize, Clone, Default)]
pub struct View {
    /// "idle", "starting", "listening", "thinking", "ask", "done" or "note".
    phase: String,
    heard: String,
    /// What it's about to do, did, or couldn't.
    text: String,
    can_undo: bool,
    /// Items whose pictures show what it's about.
    pics: Vec<String>,
    /// No time given: it stays.
    stays: bool,
    /// The game has to load the filter again to show it.
    reload: bool,
    /// Changes that go back by themselves.
    running: Vec<Running>,
    /// Voice works on this PC.
    ready: bool,
    key: String,
}
#[derive(Serialize, Clone)]
pub struct Running { id: u64, words: String, until: u64 }

struct Ear { child: Child }
static VIEW: Mutex<Option<View>> = Mutex::new(None);
static EAR: Mutex<Option<Ear>> = Mutex::new(None);
/// Waiting for a yes.
static WAITING: Mutex<Option<(Ask, Made)>> = Mutex::new(None);
static LAST: Mutex<Option<Change>> = Mutex::new(None);
static SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

fn unix_now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }
fn home() -> PathBuf { PathBuf::from(std::env::var_os("USERPROFILE").unwrap_or_default()) }
fn python() -> PathBuf { home().join(".hey-claude-venv").join("Scripts").join("python.exe") }
fn claude() -> Option<PathBuf> {
    let npm = PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default()).join("npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe");
    [npm, home().join(".local/bin/claude.exe")].into_iter().find(|p| p.is_file())
}
pub(crate) fn available() -> bool { cfg!(windows) && python().is_file() }

fn quiet(c: &mut Command) -> &mut Command {
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000 | 0x0000_4000); } // no window, below normal priority
    c
}

// ---------- changes that go back ----------

fn file(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("voice.json") }
fn running(app: &AppHandle) -> Vec<Change> { std::fs::read_to_string(file(app)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default() }
fn keep(app: &AppHandle, l: &[Change]) -> Result<(), String> {
    let (f, tmp) = (file(app), file(app).with_extension("tmp"));
    std::fs::write(&tmp, serde_json::to_string_pretty(l).map_err(err)?).map_err(err)?;
    std::fs::rename(tmp, f).map_err(err)
}
/// One change to the filter at a time.
static ONE: Mutex<()> = Mutex::new(());

fn do_it(app: &AppHandle, made: &Made, minutes: Option<u32>) -> Result<(), String> {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let st = app.state::<AppState>();
    let mut store = st.store.lock().unwrap();
    let id = store.active.clone().ok_or("Set up a filter first")?;
    remember(&st, &store, &id, &format!("By voice: {}", made.words));
    let rules = &mut store.profiles.get_mut(&id).ok_or("That filter is gone")?.rules;
    let before = rules.clone();
    let swaps = voice::put_in(rules, &made.rules);
    let now = unix_now();
    let mut ch = Change { id: now * 1000 + SEQ.fetch_add(1, Ordering::Relaxed) % 1000, profile: id.clone(), words: made.words.clone(),
        until: minutes.map(|m| now + u64::from(m.clamp(1, 24 * 60)) * 60), swaps };
    let mut l = running(app);
    voice::take_over(&mut l, &mut ch);
    if ch.until.is_some() { l.push(ch.clone()); }
    // Written down first: a timed change that couldn't be put back is worse than none.
    if let Err(e) = keep(app, &l).and_then(|_| save_and_build(&st, &store, &id).map(|_| ())) {
        if let Some(p) = store.profiles.get_mut(&id) { p.rules = before; }
        let _ = save_and_build(&st, &store, &id);
        return Err(e);
    }
    *LAST.lock().unwrap() = Some(ch);
    Ok(())
}

/// Puts one change back; what it was, or None when there was nothing left of it.
fn back(app: &AppHandle, ch: &Change) -> Result<bool, String> {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let st = app.state::<AppState>();
    let mut store = st.store.lock().unwrap();
    let mut any = false;
    if let Some(p) = store.profiles.get_mut(&ch.profile) {
        let mut rules = p.rules.clone();
        any = voice::put_back(&mut rules, &ch.swaps);
        if any {
            remember(&st, &store, &ch.profile, &format!("Put back: {}", ch.words));
            store.profiles.get_mut(&ch.profile).unwrap().rules = rules;
            save_and_build(&st, &store, &ch.profile)?;
        }
    }
    drop(store);
    let l: Vec<Change> = running(app).into_iter().filter(|c| c.id != ch.id).collect();
    keep(app, &l)?;
    let mut last = LAST.lock().unwrap();
    if last.as_ref().is_some_and(|c| c.id == ch.id) { *last = None; }
    Ok(any)
}

/// Puts back what's run out, every ten seconds (also what ran out while Lodestone was closed).
pub(crate) fn start(app: AppHandle) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(10));
        for ch in running(&app).into_iter().filter(|c| c.until.is_some_and(|t| t <= unix_now())) {
            match back(&app, &ch) {
                Ok(true) => if !busy() { show(&app, "done", |v| { v.heard.clear(); v.pics.clear(); v.stays = false; v.text = format!("Time's up, put back: {}", lower(&ch.words)); v.can_undo = false; v.reload = true; }); },
                Ok(false) => {}
                Err(e) => { eprintln!("voice: putting back failed: {e}"); }
            }
        }
    });
}

fn lower(s: &str) -> String { let mut c = s.chars(); c.next().map(|f| f.to_lowercase().collect::<String>() + c.as_str()).unwrap_or_default() }

// ---------- the box ----------

fn view(app: &AppHandle) -> View {
    let mut v = VIEW.lock().unwrap().clone().unwrap_or_else(|| View { phase: "idle".into(), ..Default::default() });
    v.running = running(app).into_iter().filter_map(|c| Some(Running { id: c.id, words: c.words, until: c.until? })).collect();
    v.ready = available();
    v.key = app.state::<AppState>().store.lock().unwrap().settings.key_voice.clone();
    v
}
fn phase() -> String { VIEW.lock().unwrap().as_ref().map(|v| v.phase.clone()).unwrap_or_default() }
fn busy() -> bool { matches!(phase().as_str(), "starting" | "listening" | "thinking" | "ask") }

fn show(app: &AppHandle, phase: &str, f: impl FnOnce(&mut View)) {
    let n = SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    { let mut g = VIEW.lock().unwrap(); let v = g.get_or_insert_with(View::default); v.phase = phase.into(); f(v); }
    let w = match app.get_webview_window(LABEL) {
        Some(w) => Some(w),
        None => tauri::WebviewWindowBuilder::new(app, LABEL, tauri::WebviewUrl::App("index.html".into()))
            .title("Voice").inner_size(560.0, 190.0).decorations(false).transparent(true).always_on_top(true)
            .skip_taskbar(true).resizable(false).shadow(false).focused(false).visible(false).build().ok(),
    };
    let v = view(app);
    let _ = app.emit("voice", &v);
    let Some(w) = w else { return };
    let front = game_in_front();
    if !w.is_visible().unwrap_or(false) {
        let size = w.outer_size().map(|s| (s.width as i32, s.height as i32)).unwrap_or((560, 190));
        let at = if front { game_client_rect().map(|(x, y, gw, _)| (x + (gw - size.0) / 2, y + 70)) } else {
            app.get_webview_window("main").and_then(|m| Some((m.outer_position().ok()?, m.outer_size().ok()?))).map(|(p, s)| (p.x + (s.width as i32 - size.0) / 2, p.y + 90))
        };
        if let Some((x, y)) = at { let _ = w.set_position(tauri::PhysicalPosition::new(x, y)); }
        let _ = w.show();
        if front { focus_game(); }
    }
    // Goes away by itself: soon after it's done, later while it waits for a yes (which then counts as a no).
    let secs = match phase { "done" => 9, "note" => 8, "ask" => 30, "idle" => 20, "starting" | "listening" => 45, _ => 60 };
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(secs));
        if SEQ.load(Ordering::Relaxed) == n { close(&app); }
    });
}
fn note(app: &AppHandle, text: impl Into<String>) { let t = text.into(); show(app, "note", |v| { v.text = t; v.pics.clear(); v.stays = false; v.can_undo = false; v.reload = false; }); }
fn close(app: &AppHandle) {
    SEQ.fetch_add(1, Ordering::Relaxed);
    WAITING.lock().unwrap().take();
    if let Some(v) = VIEW.lock().unwrap().as_mut() { v.phase = "idle".into(); v.text.clear(); v.heard.clear(); }
    if let Some(w) = app.get_webview_window(LABEL) { let _ = w.hide(); }
    let _ = app.emit("voice", &view(app));
}

// ---------- hearing ----------

fn tell_ear(word: &str) -> bool {
    let mut g = EAR.lock().unwrap();
    let ok = g.as_mut().is_some_and(|e| matches!(e.child.try_wait(), Ok(None)) && e.child.stdin.as_mut().is_some_and(|s| writeln!(s, "{word}").and_then(|_| s.flush()).is_ok()));
    if !ok { if let Some(mut e) = g.take() { let _ = e.child.kill(); let _ = e.child.wait(); } }
    ok
}

fn start_ear(app: &AppHandle) -> Result<(), String> {
    let script = app.state::<AppState>().data_dir.join("voice_listen.py");
    std::fs::write(&script, include_str!("voice_listen.py")).map_err(err)?;
    let mut child = quiet(Command::new(python()).arg("-u").arg(&script)).env("PYTHONDONTWRITEBYTECODE", "1")
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| format!("Couldn't start listening: {e}"))?;
    let out = child.stdout.take().ok_or("No answer from the listener")?;
    *EAR.lock().unwrap() = Some(Ear { child });
    let app = app.clone();
    thread::spawn(move || {
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            let Ok(j) = serde_json::from_str::<serde_json::Value>(&line) else { continue };
            let text = j["text"].as_str().unwrap_or("").trim().to_string();
            match j["ev"].as_str().unwrap_or("") {
                "listening" => show(&app, "listening", |v| { v.heard.clear(); }),
                "done" => show(&app, "thinking", |_| {}),
                "error" => note(&app, format!("I couldn't listen: {text}")),
                "text" if text.is_empty() => after_nothing(&app),
                "text" => { let app = app.clone(); thread::spawn(move || heard(&app, &text)); }
                _ => {}
            }
        }
        // It ended by itself (ten minutes unused) or crashed while listening.
        if matches!(phase().as_str(), "starting" | "listening") { note(&app, "Listening stopped: press the key to try again"); }
    });
    Ok(())
}

/// Nothing said: back to the question if there was one.
fn after_nothing(app: &AppHandle) {
    let q = WAITING.lock().unwrap().as_ref().map(|(_, m)| m.words.clone());
    match q { Some(w) => show(app, "ask", |v| v.text = w), None => note(app, "I didn't hear anything") }
}

pub(crate) fn key(app: AppHandle) {
    thread::spawn(move || {
        if !available() { return note(&app, "Voice needs the hands-free listener on this PC"); }
        match phase().as_str() {
            "listening" => { tell_ear("stop"); return; }
            "starting" | "thinking" => return,
            _ => {}
        }
        show(&app, "starting", |v| { v.heard.clear(); });
        if !tell_ear("go") {
            if let Err(e) = start_ear(&app) { return note(&app, e); }
            if !tell_ear("go") { note(&app, "Listening didn't start: press the key to try again"); }
        }
    });
}

// ---------- understanding ----------

fn names(app: &AppHandle) -> Result<(Names, bool), String> {
    let st = app.state::<AppState>();
    let poe2 = { let s = st.store.lock().unwrap(); s.active.as_ref().and_then(|id| s.profiles.get(id)).ok_or("Set up a filter first")?.game == Game::Poe2 };
    let base = active_filters(app).ok_or("I couldn't read your filter's file")?.1;
    let mut classes: Vec<String> = filter_core::rules::known_classes(&base).into_iter().collect();
    classes.sort();
    let mut bases: std::collections::BTreeMap<String, String> = if poe2 { filter_core::base_picks::poe2_bases().iter().map(|b| (b.n.clone(), b.c.clone())).collect() }
        else { filter_core::item::base_classes().clone().into_iter().collect() };
    let parts = add_filter_names(&base, &mut bases);
    let part_classes = part_classes(&base, &classes);
    Ok((Names { classes, bases, parts, part_classes }, poe2))
}

/// The filter's own names: whole ones (written with `==`) go in with the bases, the rest come back as part names.
fn add_filter_names(base: &[Segment], bases: &mut std::collections::BTreeMap<String, String>) -> Vec<String> {
    let mut parts = vec![];
    for s in base {
        let Segment::Block(b) = s else { continue };
        let whole = b.lines.iter().any(|l| { let t = l.trim_start(); t.strip_prefix("BaseType").is_some_and(|r| r.trim_start().starts_with("==")) });
        for n in b.base_types() { if whole { bases.entry(n).or_default(); } else { parts.push(n.trim().to_string()); } }
    }
    parts.sort();
    parts.dedup();
    parts.retain(|p| !bases.contains_key(p));
    parts
}

/// Classes the filter never writes with `==`.
fn part_classes(base: &[Segment], classes: &[String]) -> Vec<String> {
    let whole: Vec<&String> = base.iter().filter_map(|s| if let Segment::Block(b) = s { Some(b) } else { None }).flat_map(|b| &b.lines)
        .filter(|l| l.trim_start().strip_prefix("Class").is_some_and(|r| r.trim_start().starts_with("=="))).collect();
    classes.iter().filter(|c| { let q = format!("\"{c}\""); !whole.iter().any(|l| l.contains(&q)) }).cloned().collect()
}

/// Claude reads a looser request, with his own sign-in. No tools, nothing of his settings, nothing kept.
fn ask_claude(text: &str, names: &Names, poe2: bool) -> Result<Ask, String> {
    let exe = claude().ok_or("I only know plain requests without Claude, like “show mana flasks for an hour”")?;
    let mut child = quiet(Command::new(exe).args(["-p", "--model", "haiku", "--effort", "low", "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
            "--output-format", "json", "--system-prompt", &voice::system(names, poe2), "--json-schema", &voice::schema().to_string()]))
        // Never a paid key by accident: the plan he's signed in with.
        .env_remove("ANTHROPIC_API_KEY").env_remove("ANTHROPIC_AUTH_TOKEN").env_remove("CLAUDECODE").current_dir(std::env::temp_dir())
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| format!("Claude didn't start: {e}"))?;
    if let Some(mut i) = child.stdin.take() { let _ = i.write_all(text.chars().take(400).collect::<String>().as_bytes()); }
    let mut out = child.stdout.take().ok_or("No answer from Claude")?;
    let (tx, rx) = std::sync::mpsc::channel();
    thread::spawn(move || { let mut s = String::new(); let _ = std::io::Read::read_to_string(&mut out, &mut s); let _ = tx.send(s); });
    let got = rx.recv_timeout(Duration::from_secs(40));
    if got.is_err() { let _ = child.kill(); }
    let _ = child.wait();
    let j: serde_json::Value = serde_json::from_str(&got.map_err(|_| "Claude took too long to answer")?).map_err(|_| "Claude gave no answer")?;
    if j["is_error"] == true { return Err(format!("Claude couldn't answer: {}", j["result"].as_str().unwrap_or("are you still signed in?").chars().take(140).collect::<String>())); }
    serde_json::from_value(j["structured_output"].clone()).map_err(|_| "I couldn't make sense of that".into())
}

/// The same request from a Claude chat (ask_app.rs): no box, so nothing comes over the game. A wide change is only
/// described until it's asked again with `yes`.
pub(crate) fn quietly(app: &AppHandle, text: &str, yes: bool) -> Result<serde_json::Value, String> {
    let (names, poe2) = names(app)?;
    let ask = match voice::quick(text, &names) { Some(a) => a, None => ask_claude(text, &names, poe2)? };
    match ask.kind.as_str() {
        "undo" => {
            let last = LAST.lock().unwrap().clone().or_else(|| running(app).pop()).ok_or("There's no voice change to undo")?;
            if !back(app, &last)? { return Err("That edit was changed since, so I left it".into()); }
            return Ok(serde_json::json!({ "did": format!("Put back: {}", lower(&last.words)) }));
        }
        "change" => {}
        _ => return Err(if ask.say.trim().is_empty() { "I couldn't tell what to change".into() } else { ask.say.chars().take(200).collect() }),
    }
    let made = voice::make(&ask, &names)?;
    if made.ask_first && !yes { return Ok(serde_json::json!({ "asks": made.words })); }
    do_it(app, &made, ask.minutes)?;
    Ok(serde_json::json!({ "did": made.words, "minutes": ask.minutes }))
}

fn heard(app: &AppHandle, text: &str) {
    show(app, "thinking", |v| v.heard = text.into());
    if let Err(e) = work(app, text) { note(app, e); }
}

fn work(app: &AppHandle, text: &str) -> Result<(), String> {
    let (names, poe2) = names(app)?;
    let ask = match voice::quick(text, &names) { Some(a) => a, None => ask_claude(text, &names, poe2)? };
    match ask.kind.as_str() {
        "yes" => return answer(app, true),
        "no" => return answer(app, false),
        "undo" => return undo(app),
        "change" => {}
        _ => return Err(if ask.say.trim().is_empty() { "I couldn't tell what to change".into() } else { ask.say.chars().take(200).collect() }),
    }
    let made = voice::make(&ask, &names)?;
    if made.ask_first {
        let (words, pics, stays) = (made.words.clone(), made.pics.clone(), ask.minutes.is_none());
        *WAITING.lock().unwrap() = Some((ask, made));
        show(app, "ask", |v| { v.text = words; v.pics = pics; v.stays = stays; v.can_undo = false; v.reload = false; });
        return Ok(());
    }
    WAITING.lock().unwrap().take();
    finish(app, &ask, &made)
}
fn finish(app: &AppHandle, ask: &Ask, made: &Made) -> Result<(), String> {
    do_it(app, made, ask.minutes)?;
    show(app, "done", |v| { v.text = made.words.clone(); v.pics = made.pics.clone(); v.stays = ask.minutes.is_none(); v.can_undo = true; v.reload = true; });
    Ok(())
}
fn answer(app: &AppHandle, yes: bool) -> Result<(), String> {
    let Some((ask, made)) = WAITING.lock().unwrap().take() else { return Err("Nothing's waiting for an answer".into()) };
    if yes { finish(app, &ask, &made) } else { Err("Left as it was".into()) }
}
fn undo(app: &AppHandle) -> Result<(), String> {
    let last = LAST.lock().unwrap().clone().or_else(|| running(app).pop()).ok_or("There's no voice change to undo")?;
    put_one_back(app, &last)
}
fn put_one_back(app: &AppHandle, ch: &Change) -> Result<(), String> {
    if !back(app, ch)? { return Err("That edit was changed since, so I left it".into()); }
    let w = format!("Put back: {}", lower(&ch.words));
    show(app, "done", |v| { v.heard.clear(); v.pics.clear(); v.stays = false; v.text = w; v.can_undo = false; v.reload = true; });
    Ok(())
}
fn off_thread(app: AppHandle, f: impl FnOnce(&AppHandle) -> Result<(), String> + Send + 'static) { thread::spawn(move || if let Err(e) = f(&app) { note(&app, e); }); }

#[tauri::command(async)]
pub fn voice_view(app: AppHandle) -> View { view(&app) }
#[tauri::command]
pub fn voice_key(app: AppHandle) { key(app); }
/// Typed instead of said.
#[tauri::command]
pub fn voice_say(app: AppHandle, text: String) { if !text.trim().is_empty() { thread::spawn(move || heard(&app, text.trim())); } }
#[tauri::command]
pub fn voice_answer(app: AppHandle, yes: bool) { off_thread(app, move |a| answer(a, yes)); }
#[tauri::command]
pub fn voice_undo(app: AppHandle) { off_thread(app, undo); }
#[tauri::command]
pub fn voice_put_back(app: AppHandle, id: u64) {
    off_thread(app, move |a| { let ch = running(a).into_iter().find(|c| c.id == id).ok_or("That one's back already")?; put_one_back(a, &ch) });
}
#[tauri::command]
pub fn voice_close(app: AppHandle) { if phase() == "listening" { tell_ear("quit"); } close(&app); }

/// Lodestone is closing: the listener goes with it (it also ends when its input closes).
pub(crate) fn stop() { if let Some(mut e) = EAR.lock().unwrap().take() { let _ = e.child.kill(); } }

#[cfg(test)]
mod tests {
    use super::*;
    /// Dev check, uses his Claude plan: SAY="..." cargo test ... claude_reads_it -- --ignored --nocapture
    #[test]
    #[ignore]
    fn claude_reads_it() {
        let t = std::fs::read_to_string(std::env::var("FILTER").unwrap()).unwrap();
        let base = parse_filter(&t);
        let mut classes: Vec<String> = filter_core::rules::known_classes(&base).into_iter().collect();
        classes.sort();
        let mut bases: std::collections::BTreeMap<String, String> = filter_core::base_picks::poe2_bases().iter().map(|b| (b.n.clone(), b.c.clone())).collect();
        let parts = add_filter_names(&base, &mut bases);
        let names = Names { part_classes: part_classes(&base, &classes), classes, bases, parts };
        let all: Vec<_> = std::env::var("SAY").unwrap().split('|').map(|s| { let (s, n) = (s.to_string(), names.clone()); thread::spawn(move || {
            let at = std::time::Instant::now();
            let quick = voice::quick(&s, &n);
            let own = quick.is_some();
            let a = quick.map(Ok).unwrap_or_else(|| ask_claude(&s, &n, true));
            format!("“{s}” [{} {} ms]\n    {}", if own { "itself" } else { "Claude" }, at.elapsed().as_millis(), match a { Ok(a) if a.kind == "change" => format!("{:?}", voice::make(&a, &n).map(|m| (m.words, m.ask_first))), Ok(a) => format!("{}: {}", a.kind, a.say), Err(e) => format!("error {e}") })
        }) }).collect();
        for h in all { println!("{}", h.join().unwrap()); }
    }
}
