//! Newer game data from GitHub without an app update (19 Dec 2026; the whole story is in filter_core::datafeed).
//! Downloads are kept in the data folder's "game_data" folder. Asks 40 s after start and then every 6 hours: one small
//! file (feed.json, about 1 KB), plus a data file only after a game patch changed it. Runs in dev builds too, where it
//! rarely finds anything: main, which the dev build runs, is where the job puts new data.

use super::*;
use filter_core::datafeed;

const BASE_URL: &str = "https://raw.githubusercontent.com/GROBBS-hash/poe-filter-editor/main/core/data";

pub fn start(app: AppHandle) {
    let dir = app.state::<AppState>().data_dir.join("game_data");
    let kept = datafeed::set_dir(dir);
    if !kept.is_empty() { eprintln!("game data: using downloaded {}", kept.join(", ")); }
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(40));
        loop {
            check(&app);
            thread::sleep(Duration::from_secs(6 * 3600));
        }
    });
}

fn get(url: &str) -> Result<String, String> {
    ureq::get(url).set("User-Agent", "poe-filter-editor").timeout(Duration::from_secs(30)).call()
        .map_err(|e| e.to_string())?
        .into_string().map_err(|e| e.to_string())
}

/// Asks GitHub for newer data and puts what it gets in use. The screens hear "game-data-update" with the file names.
fn check(app: &AppHandle) {
    let feed = match get(&format!("{BASE_URL}/feed.json")).and_then(|t| serde_json::from_str::<datafeed::Feed>(&t).map_err(|e| e.to_string())) {
        Ok(f) => f,
        Err(e) => { eprintln!("game data: {e}"); return; }
    };
    let mut changed = Vec::new();
    for name in datafeed::wanted(&feed) {
        match get(&format!("{BASE_URL}/{name}")).and_then(|t| datafeed::take(name, &t, &feed.files[name])) {
            Ok(()) => changed.push(name),
            Err(e) => eprintln!("game data: {name}: {e}"),
        }
    }
    if !changed.is_empty() {
        eprintln!("game data: updated {}", changed.join(", "));
        let _ = app.emit("game-data-update", &changed);
    }
}

/// A data file the screens read themselves, when a newer download is in use (None: the screen's own copy is current).
#[tauri::command]
pub fn game_data_text(name: String) -> Option<String> { datafeed::text(&name) }
