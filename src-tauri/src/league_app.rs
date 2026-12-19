//! The league you play (26 Nov, he picked the Settings mock-up): prices, trade searches and your stash follow it.
//! Automatic is the newest one; the price job lists the others it has prices for in leagues.json.

use super::*;

#[derive(Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
struct League { id: String, name: String, file: String }

type Lists = std::collections::HashMap<String, Vec<League>>;

static LISTS: Mutex<Option<Lists>> = Mutex::new(None);

fn path(state: &AppState) -> PathBuf { state.data_dir.join("leagues.json") }
fn current_path(state: &AppState) -> PathBuf { state.data_dir.join("current_leagues.json") }

/// The league each game is in now, from the game's own trade site (11 Dec 2026: at PoE 2 1.0's launch poe.ninja had
/// dropped Runes of Aldur but not added Conquerors of Wraeclast yet, so "Automatic" fell to Standard and Ctrl+D
/// searched Standard trade). Game key -> league id.
static CURRENT: Mutex<Option<std::collections::HashMap<String, String>>> = Mutex::new(None);

fn currents(state: &AppState) -> std::collections::HashMap<String, String> {
    CURRENT.lock().unwrap().get_or_insert_with(||
        std::fs::read_to_string(current_path(state)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()).clone()
}

/// The newest softcore trade league in a trade site's list (not Standard, Hardcore, Ruthless, SSF or private).
fn newest_league(list: &serde_json::Value, realm: &str) -> Option<String> {
    list.get("result")?.as_array()?.iter()
        .filter(|l| l.get("realm").and_then(|r| r.as_str()) == Some(realm) && l.get("private").and_then(|p| p.as_bool()) != Some(true))
        .filter_map(|l| l.get("id").and_then(|i| i.as_str()))
        .find(|id| {
            let w = id.to_lowercase();
            !["standard", "hardcore"].contains(&w.as_str()) && !w.starts_with("hc ") && !w.starts_with("hardcore ")
                && !w.contains("ruthless") && !w.contains("ssf")
        })
        .map(String::from)
}

/// Asks both games' trade sites which league is the newest. When a new one has started, a league you picked by hand
/// for the old one is let go (he asked 11 Dec: always the newest league unless he picks another), so everything
/// follows the new league.
fn refresh_current(app: &AppHandle) {
    let state = app.state::<AppState>();
    let mut now = currents(&state);
    let before = now.clone();
    for (game, url, realm) in [(Game::Poe1, "https://www.pathofexile.com/api/trade/data/leagues", "pc"),
                               (Game::Poe2, "https://www.pathofexile.com/api/trade2/data/leagues", "poe2")] {
        let Some(list) = ureq::get(url).set("User-Agent", crate::trade_api::UA).timeout(Duration::from_secs(15)).call().ok()
            .and_then(|r| r.into_json::<serde_json::Value>().ok()) else { continue };
        let Some(newest) = newest_league(&list, realm) else { continue };
        let key = game_key(game).to_string();
        let old = before.get(&key).cloned();
        if old.as_deref() != Some(newest.as_str()) {
            if old.is_some() {
                let mut s = state.store.lock().unwrap();
                if s.settings.leagues.remove(&key).is_some() { let _ = s.save(&state.store_path); }
            }
            now.insert(key, newest);
        }
    }
    if now != before {
        if let Ok(t) = serde_json::to_string(&now) { let _ = std::fs::write(current_path(&state), t); }
        *CURRENT.lock().unwrap() = Some(now);
    }
}

/// The league trade searches, your stash and wishlists use: the one you picked, else the game's newest league (from
/// its trade site), else the prices' league.
pub(crate) fn trade_league_of(app: &AppHandle, game: Game) -> Option<String> { league_now(&app.state::<AppState>(), game) }

pub(crate) fn league_now(state: &AppState, game: Game) -> Option<String> {
    picked(state, game).or_else(|| currents(state).get(game_key(game)).cloned())
}

fn lists(state: &AppState) -> Lists {
    LISTS.lock().unwrap().get_or_insert_with(||
        std::fs::read_to_string(path(state)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()).clone()
}

/// PoE 2's item names from its trade site (api/trade2/data/items), kept in the data folder and fetched again once a day
/// (19 Dec 2026). NeverSink's filter doesn't name every base (Rawhide Boots, Felt Cap and 280 others: his levelling
/// rules go by class), so with only his names the builder left real bases out (Rares for gold showed none of them).
/// The trade site lists every base the game has, so a name on it is safe in a filter. Returns true when it changed.
pub(crate) fn refresh_poe2_items(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    let file = state.data_dir.join("poe2_trade_items.json");
    let fresh = std::fs::metadata(&file).and_then(|m| m.modified()).ok()
        .and_then(|t| t.elapsed().ok()).is_some_and(|age| age < Duration::from_secs(24 * 3600));
    if fresh { return false; }
    let Some(v) = ureq::get("https://www.pathofexile.com/api/trade2/data/items").set("User-Agent", crate::trade_api::UA)
        .timeout(Duration::from_secs(20)).call().ok().and_then(|r| r.into_json::<serde_json::Value>().ok()) else { return false };
    let mut names: Vec<String> = v["result"].as_array().into_iter().flatten()
        .flat_map(|c| c["entries"].as_array().into_iter().flatten())
        .filter_map(|e| e["type"].as_str().map(String::from)).collect();
    names.sort();
    names.dedup();
    if names.len() < 500 { return false; } // not the list we expect: keep the old one
    let text = serde_json::to_string(&names).unwrap_or_default();
    let before = std::fs::read_to_string(&file).unwrap_or_default();
    let _ = std::fs::write(&file, &text);
    before != text
}

/// Reads the list of leagues with prices again (the last one kept when it can't be read).
pub(crate) fn refresh(app: &AppHandle) {
    refresh_current(app);
    // New item names: rebuild the PoE 2 filters while Rares for gold is on, so its new bases go in.
    if refresh_poe2_items(app) && app.state::<AppState>().store.lock().unwrap().settings.gold_rares.on {
        crate::rebuild_all_poe2(app);
    }
    let state = app.state::<AppState>();
    let Some(text) = ureq::get(&format!("{PRICE_URL}/leagues.json")).set("User-Agent", "poe-filter-editor").timeout(Duration::from_secs(20))
        .call().ok().and_then(|r| r.into_string().ok()) else { return };
    let Ok(l) = serde_json::from_str::<Lists>(&text) else { return };
    let _ = std::fs::write(path(&state), &text);
    *LISTS.lock().unwrap() = Some(l);
}

pub(crate) fn picked(state: &AppState, game: Game) -> Option<String> {
    state.store.lock().unwrap().settings.leagues.get(game_key(game)).cloned()
}

/// The file to read: the picked league's while the job still has it, else the newest league's.
fn file_for(list: &[League], picked: Option<&str>, game: &str) -> String {
    picked.and_then(|p| list.iter().find(|l| l.id == p)).map_or_else(|| format!("{game}.json"), |l| l.file.clone())
}

pub(crate) fn price_file(app: &AppHandle, game: Game) -> String {
    let state = app.state::<AppState>();
    let list = lists(&state).remove(game_key(game)).unwrap_or_default();
    file_for(&list, picked(&state, game).as_deref(), game_key(game))
}

#[derive(Serialize)]
pub struct LeagueView {
    game: Game,
    /// Automatic's league, and what's in use now (from the prices loaded).
    automatic: Option<String>,
    now: Option<String>,
    updated: Option<String>,
    picked: Option<String>,
    /// The one you picked has no prices (any more).
    gone: bool,
    /// The newest league on the game's trade site (what trade searches use on Automatic).
    trade: Option<String>,
    choices: Vec<League>,
}

/// One per game you have a filter for, and the game the app is in (7 Dec: in PoE 2 without a PoE 2 filter, its league
/// couldn't be picked, yet Ctrl+D, Stash worth and wishlists go by it).
#[tauri::command]
pub fn league_get(app: AppHandle) -> Vec<LeagueView> {
    let state = app.state::<AppState>();
    let now = active_game(&state);
    let games: Vec<Game> = [Game::Poe1, Game::Poe2].into_iter()
        .filter(|g| *g == now || state.store.lock().unwrap().profiles.values().any(|p| p.game == *g)).collect();
    let lists = lists(&state);
    games.into_iter().map(|game| {
        let choices = lists.get(game_key(game)).cloned().unwrap_or_default();
        let picked = picked(&state, game);
        let prices = state.prices.lock().unwrap();
        let f = prices.get(&game);
        LeagueView {
            game, automatic: choices.first().map(|l| l.name.clone()),
            now: f.map(|f| f.league_name.clone().unwrap_or_else(|| f.league.clone())), updated: f.map(|f| f.updated.clone()),
            gone: picked.as_ref().is_some_and(|p| !choices.is_empty() && !choices.iter().any(|l| l.id == *p)),
            trade: currents(&state).get(game_key(game)).cloned(),
            picked, choices,
        }
    }).collect()
}

/// Picks a league (None = automatic): its prices are downloaded now, and filters with price tiers rebuilt.
#[tauri::command]
pub async fn league_set(app: AppHandle, game: Game, league: Option<String>) -> Result<Vec<LeagueView>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let put = |l: Option<String>| {
            let mut s = state.store.lock().unwrap();
            match l {
                Some(l) => { s.settings.leagues.insert(game_key(game).into(), l); }
                None => { s.settings.leagues.remove(game_key(game)); }
            }
            s.save(&state.store_path).map_err(err)
        };
        let before = picked(&state, game);
        let was = state.prices.lock().unwrap().get(&game).map(|f| f.league.clone());
        put(league.clone())?;
        let changed = fetch_prices(&app);
        let is = state.prices.lock().unwrap().get(&game).map(|f| f.league.clone());
        // Automatic's league is the first one listed.
        let want = league.or_else(|| lists(&state).get(game_key(game)).and_then(|l| l.first()).map(|l| l.id.clone()));
        if want.is_some() && is != want {
            put(before)?;
            return Err(format!("Couldn't get prices for {} just now. Nothing changed; try again in a few minutes.", want.unwrap_or_default()));
        }
        if game == Game::Poe1 && was != is { farm_app::forget_temples(&app); }
        rebuild_priced(&app, &changed);
        if was != is {
            play_app::check_alerts(&app);
            wealth_app::notify(&app);
        }
        let _ = app.emit("prices-updated", ());
        Ok(league_get(app.clone()))
    }).await.map_err(err)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn newest_league_from_the_trade_site() {
        let v: serde_json::Value = serde_json::from_str(r#"{"result":[{"id":"Conquerors of Wraeclast","realm":"poe2"},{"id":"HC Conquerors of Wraeclast","realm":"poe2"},{"id":"Standard","realm":"poe2"}]}"#).unwrap();
        assert_eq!(newest_league(&v, "poe2").as_deref(), Some("Conquerors of Wraeclast"));
        let v: serde_json::Value = serde_json::from_str(r#"{"result":[{"id":"Covens","realm":"xbox"},{"id":"Standard","realm":"pc"},{"id":"Ruthless Covens","realm":"pc"},{"id":"Hardcore Covens","realm":"pc"},{"id":"Covens","realm":"pc"}]}"#).unwrap();
        assert_eq!(newest_league(&v, "pc").as_deref(), Some("Covens"));
        let v: serde_json::Value = serde_json::from_str(r#"{"result":[{"id":"Standard","realm":"poe2"},{"id":"Hardcore","realm":"poe2"}]}"#).unwrap();
        assert_eq!(newest_league(&v, "poe2"), None);
    }

    #[test]
    fn the_file_for_a_league() {
        let l = |id: &str, file: &str| League { id: id.into(), name: id.into(), file: file.into() };
        let list = [l("Covens", "poe1.json"), l("Hardcore Covens", "poe1_hardcore-covens.json")];
        assert_eq!(file_for(&list, None, "poe1"), "poe1.json");
        assert_eq!(file_for(&list, Some("Hardcore Covens"), "poe1"), "poe1_hardcore-covens.json");
        // The league ended: the newest one's.
        assert_eq!(file_for(&list, Some("Keepers"), "poe1"), "poe1.json");
    }
}
