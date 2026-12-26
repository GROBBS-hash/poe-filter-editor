//! Asking Lodestone for things from a Claude chat (26 Dec 2026, by voice: "it'd be cool if during a chat with you, we
//! could do the same thing"). `tools/lodestone-ask.mjs` writes a small file in the data folder's `asks`; this reads it.
//!
//! THE RULE (same day, his words: "I lost focus on my game a few times and almost died"): nothing here may show, raise
//! or focus a window. A trade search waits in its file until HE has brought Lodestone up, and opens then. The rest
//! happens without a window. Only this PC's own files are read: there is no network door.

use super::*;
use serde::Deserialize;
use serde_json::{json, Value};

/// A search nobody came for: forgotten after this long.
const KEEP: Duration = Duration::from_secs(6 * 3600);
/// Live searches asked for here, not a wishlist row's ("ask|crown of eyes").
pub const KEY: &str = "ask|";

#[derive(Deserialize, Clone, Debug, PartialEq)]
struct Item { name: String, query: Value, #[serde(default)] icon: Option<String> }

#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "do", rename_all = "snake_case")]
enum Ask {
    /// Tabs on the trade page, once he opens Lodestone.
    Search { items: Vec<Item> },
    /// A box over the game when one is listed for this or less.
    Live { items: Vec<Item>, n: f64, cur: String },
    Stop { names: Vec<String> },
    Lives,
    /// What Alt+V would do with these words, without its box. Wide changes come back as a question first.
    Filter { text: String, #[serde(default)] yes: bool },
}

fn dir(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("asks") }

fn answer(file: &std::path::Path, r: Result<Value, String>) {
    let v = match r { Ok(v) => json!({ "ok": true, "got": v }), Err(e) => json!({ "ok": false, "why": e }) };
    let (to, tmp) = (file.with_extension("answer"), file.with_extension("tmp"));
    if std::fs::write(&tmp, v.to_string()).is_ok() { let _ = std::fs::rename(tmp, to); }
}

/// He's looking at Lodestone itself: its main window, or the web page on it, has the keyboard.
fn at_lodestone(app: &AppHandle) -> bool {
    !game_in_front() && app.webview_windows().iter().any(|(l, w)|
        (l == "main" || l.starts_with("webtool-") && !l.starts_with("webtool-pop-")) && w.is_focused().unwrap_or(false))
}

fn old(file: &std::path::Path) -> bool {
    file.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|d| d > KEEP)
}

pub(crate) fn start(app: AppHandle) {
    let d = dir(&app);
    let _ = std::fs::create_dir_all(&d);
    thread::spawn(move || {
        let mut told: std::collections::HashSet<PathBuf> = Default::default();
        loop {
            thread::sleep(Duration::from_millis(300));
            let Ok(rd) = std::fs::read_dir(&d) else { continue };
            let mut files: Vec<PathBuf> = rd.flatten().map(|e| e.path()).collect();
            files.sort();
            for f in files {
                let kind = f.extension().and_then(|e| e.to_str()).unwrap_or("");
                if old(&f) { let _ = std::fs::remove_file(&f); told.remove(&f); continue; }
                if kind != "json" { continue; }
                let Ok(text) = std::fs::read_to_string(&f) else { continue };
                let ask = match serde_json::from_str::<Ask>(&text) {
                    Ok(a) => a,
                    Err(e) => { let _ = std::fs::remove_file(&f); answer(&f, Err(format!("I couldn't read that: {e}"))); continue; }
                };
                if let Ask::Search { items } = &ask {
                    if !at_lodestone(&app) {
                        if told.insert(f.clone()) { answer(&f, Ok(json!({ "waiting": true }))); }
                        continue;
                    }
                    let _ = std::fs::remove_file(&f);
                    // Whoever asked has gone if it had to wait: an answer then would only lie about.
                    let waited = told.remove(&f);
                    open(&app, items);
                    if !waited { answer(&f, Ok(json!({ "opened": true }))); }
                    continue;
                }
                let _ = std::fs::remove_file(&f);
                let app = app.clone();
                // Reading a looser filter request takes seconds: the next ask shouldn't wait for it.
                thread::spawn(move || answer(&f, run(&app, ask)));
            }
        }
    });
}

/// He has Lodestone in front: a tab each, the first one asked for on top.
fn open(app: &AppHandle, items: &[Item]) {
    let (poe2, league) = trade_league(app);
    for it in items.iter().rev() {
        let url = if poe2 { filter_core::trade_link::poe2_search(&league, &it.query) }
            else { format!("https://www.pathofexile.com/trade/search/{}?q={}", trade_api::enc(&league), trade_api::enc(&it.query.to_string())) };
        // The one that only adds the tab: he may have gone back to the game this very moment.
        if let Err(e) = webtools::add_trade_tab(app, url, Some(it.name.clone()), it.icon.clone()) { eprintln!("ask: {e}"); }
        thread::sleep(Duration::from_millis(400));
    }
    let _ = app.emit_to("main", "open-tab", "trade");
}

fn lives(app: &AppHandle) -> Value { json!(wish_live::wish_live_get(app.state::<AppState>())) }
/// The wishlist beside the trade site shows them too.
fn changed(app: &AppHandle) -> Value { let v = lives(app); let _ = app.emit("wish-live-changed", &v); v }
fn live_key(name: &str) -> String { format!("{KEY}{}", name.trim().to_lowercase()) }

fn run(app: &AppHandle, ask: Ask) -> Result<Value, String> {
    let poe2 = active_game(&app.state::<AppState>()) == Game::Poe2;
    match ask {
        Ask::Search { .. } => Ok(Value::Null),
        Ask::Live { items, n, cur } => {
            for it in items { wish_live::wish_live_set(app.state::<AppState>(), poe2, live_key(&it.name), it.name, it.query, n, cur.clone())?; }
            Ok(changed(app))
        }
        Ask::Stop { names } => {
            let now = lives(app);
            let keys = to_stop(&now, &names);
            if keys.is_empty() { return Err("None of the live searches has that name".into()); }
            wish_live::wish_live_off(app.state::<AppState>(), poe2, keys)?;
            Ok(changed(app))
        }
        Ask::Lives => Ok(lives(app)),
        Ask::Filter { text, yes } => voice_app::quietly(app, text.trim(), yes),
    }
}

/// The keys of the live searches with these names ("all" = the ones asked for here, never the wishlist's own).
fn to_stop(now: &Value, names: &[String]) -> Vec<String> {
    let want: Vec<String> = names.iter().map(|n| n.trim().to_lowercase()).collect();
    now.as_array().into_iter().flatten().filter_map(|l| {
        let (key, name) = (l["key"].as_str()?, l["name"].as_str()?.to_lowercase());
        (want.contains(&name) || want.iter().any(|w| w == "all") && key.starts_with(KEY)).then(|| key.to_string())
    }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_what_the_tool_writes() {
        let q = json!({ "query": { "name": "Irongrasp", "type": "Knight Armour" } });
        let a: Ask = serde_json::from_value(json!({ "do": "search", "items": [{ "name": "Irongrasp", "query": q }] })).unwrap();
        assert_eq!(a, Ask::Search { items: vec![Item { name: "Irongrasp".into(), query: q.clone(), icon: None }] });
        let a: Ask = serde_json::from_value(json!({ "do": "live", "items": [{ "name": "Irongrasp", "query": q }], "n": 100, "cur": "exalted" })).unwrap();
        assert!(matches!(a, Ask::Live { n, ref cur, .. } if n == 100.0 && cur == "exalted"));
        assert_eq!(serde_json::from_value::<Ask>(json!({ "do": "lives" })).unwrap(), Ask::Lives);
        assert!(matches!(serde_json::from_value::<Ask>(json!({ "do": "filter", "text": "hide wands" })).unwrap(), Ask::Filter { yes: false, .. }));
        assert!(serde_json::from_value::<Ask>(json!({ "do": "buy" })).is_err(), "nothing here buys");
    }

    #[test]
    fn stop_all_leaves_the_wishlist_alone() {
        let now = json!([{ "key": "ask|irongrasp", "name": "Irongrasp" }, { "key": "squire|sq-b-crown", "name": "Crown of Eyes" }]);
        assert_eq!(to_stop(&now, &["all".into()]), ["ask|irongrasp"]);
        assert_eq!(to_stop(&now, &["Crown of eyes ".into()]), ["squire|sq-b-crown"], "by its name, a wishlist one stops too");
        assert!(to_stop(&now, &["Headhunter".into()]).is_empty());
    }

    /// The rule at the top of this file, kept by a test: no window calls in the parts that run while he plays.
    #[test]
    fn never_touches_a_window() {
        let src = include_str!("ask_app.rs").split("#[cfg(test)]").next().unwrap();
        for bad in [".show()", "set_focus", "bring_up", "open_editor", "show_over_game", "focus_game", "open_trade_tab(", "webtool_tab_open"] { assert!(!src.contains(bad), "{bad}"); }
        assert_eq!(src.matches("open(&app, items)").count(), 1);
        assert!(src.find("!at_lodestone(&app)").unwrap() < src.find("open(&app, items)").unwrap());
    }
}
