//! Wealth tracker in the app: reads your stash from pathofexile.com (with your
//! POESESSID), values it with poe.ninja prices, keeps a history, finds valuable
//! items you haven't listed, and runs named earnings sessions with a small
//! overlay showing chaos / divines per hour.

use super::*;
use filter_core::wealth::{self, Rare, RarePrice, ScanProfile, Session, Snapshot, Tab, Valued, WealthStore};

/// A rare's trade price counts for a week; "Price rares" looks again after two days.
const RARE_KEEP: u64 = 7 * 86400;
const RARE_STALE: u64 = 2 * 86400;
/// At most this many rares per "Price rares" click (about 2 trade requests each).
const RARE_BATCH: usize = 40;

fn store_path(state: &AppState) -> PathBuf { state.data_dir.join("wealth.json") }

fn now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }

static STORE: Mutex<Option<WealthStore>> = Mutex::new(None);

fn with_store<T>(state: &AppState, f: impl FnOnce(&mut WealthStore) -> T) -> T {
    let mut g = STORE.lock().unwrap();
    let s = g.get_or_insert_with(|| WealthStore::load(&store_path(state)));
    let out = f(s);
    let _ = s.save(&store_path(state));
    out
}

pub(crate) const POE2_NO_STASH: &str = "pathofexile.com doesn't let the website login read PoE 2 stashes yet (only PoE 1's), so Stash worth works in PoE 1 only for now";

/// (account, POESESSID, league, PoE 2?)
pub(crate) fn who(app: &AppHandle) -> Result<(String, String, String, bool), String> {
    let state = app.state::<AppState>();
    let s = state.store.lock().unwrap().settings.clone();
    if s.poe_account.trim().is_empty() || s.poesessid.trim().is_empty() {
        return Err("Set your account name and POESESSID on the Stash worth page first".into());
    }
    // The league comes with the game's prices: before they've loaded it isn't known, and reading "Standard" then
    // would put that league's tabs in with the one the stash page was last on (7 Dec).
    let game = active_game(&state);
    // Checked 7 Dec 2026, logged in: the website login only reaches PoE 1. get-stash-items with realm=poe2 answers
    // 400 "Invalid query" for every PoE 2 league, and get-characters lists only PoE 1 characters. PoE 2 stashes need
    // GGG's OAuth app approval (dropped 24 Nov).
    if game == Game::Poe2 { return Err(POE2_NO_STASH.into()); }
    if !state.prices.lock().unwrap().contains_key(&game) {
        return Err(format!("{} prices haven't loaded yet, so the league isn't known: try again in a minute",
            if game == Game::Poe2 { "PoE 2" } else { "PoE 1" }));
    }
    settle(app);
    let (poe2, league) = trade_league(app);
    Ok((s.poe_account.trim().to_string(), s.poesessid.trim().to_string(), league, poe2))
}

/// Each league has its own tabs, scans, profiles and running session: in another league than last time, they change places.
pub(crate) fn settle(app: &AppHandle) {
    let state = app.state::<AppState>();
    let game = active_game(&state);
    // Before prices have loaded the league isn't known.
    let Some(key) = state.prices.lock().unwrap().get(&game).map(|f| format!("{}|{}", game_key(game), f.league)) else { return };
    let mine = state.store.lock().unwrap().settings.wealth_tabs.clone();
    let tracked = {
        let mut g = STORE.lock().unwrap();
        let s = g.get_or_insert_with(|| WealthStore::load(&store_path(&state)));
        if s.league == key { return; }
        let back = wealth::switch_league(s, &key, &mine, now());
        let _ = s.save(&store_path(&state));
        back
    };
    let Some(tracked) = tracked else { return };
    {
        let mut st = state.store.lock().unwrap();
        st.settings.wealth_tabs = tracked;
        let _ = st.save(&state.store_path);
    }
    // "Find in stash" starts empty there, and the shop watcher doesn't call the other league's items sold.
    with_index(&state, |ix| *ix = StashIndex::default());
    phone_app::tabs_moved(app);
}

/// Your tab list, plus the guild stash's when "Include my guild stash" is on (left out quietly if it can't be read).
fn load_tabs(account: &str, sessid: &str, league: &str, poe2: bool, guild: bool) -> Result<Vec<Tab>, String> {
    let mut tabs = wealth::tabs_from_json(&trade_api::stash_tab(account, sessid, league, poe2, 0, true)?);
    if guild {
        if let Ok(g) = trade_api::guild_stash_tab(account, sessid, league, poe2, 0, true) { tabs.extend(wealth::guild_tabs_from_json(&g)); }
    }
    Ok(tabs)
}

/// Reads the tab list again and keeps everything that points at tabs (scan profiles, earnings tabs, a running session)
/// on the tabs it meant. Scans do this every time: a saved list goes stale as soon as a tab is added or moved (24 Nov: his
/// Div cards showed under "Fossil"). Returns where each tab moved to.
fn refresh_tabs(app: &AppHandle) -> Result<std::collections::HashMap<usize, usize>, String> {
    let (account, sessid, league, poe2) = who(app)?;
    let state = app.state::<AppState>();
    let (guild, old) = with_store(&state, |s| (s.guild, s.tabs.clone()));
    let tabs = load_tabs(&account, &sessid, &league, poe2, guild)?;
    if tabs.is_empty() { return Err(format!("Signed in, but no stash tabs in {league}")); }
    Ok(set_tabs(app, old, tabs))
}

fn set_tabs(app: &AppHandle, old: Vec<Tab>, mut tabs: Vec<Tab>) -> std::collections::HashMap<usize, usize> {
    let state = app.state::<AppState>();
    // The guild's list couldn't be read this time: keep the one we had.
    if with_store(&state, |s| s.guild) && !tabs.iter().any(|t| wealth::is_guild(t.index)) {
        tabs.extend(old.iter().filter(|t| wealth::is_guild(t.index)).cloned());
    }
    let same: std::collections::HashMap<usize, usize> = tabs.iter().map(|t| (t.index, t.index)).collect();
    if old.is_empty() || old == tabs { with_store(&state, |s| s.tabs = tabs); return same; }
    let moved = wealth::moved_tabs(&old, &tabs);
    let shifted = moved.iter().any(|(a, b)| a != b) || old.iter().any(|t| !moved.contains_key(&t.index));
    with_store(&state, |s| {
        if shifted {
            for p in &mut s.profiles { p.tabs = wealth::move_picked(&p.tabs, &moved); }
            if let Some(c) = s.current.as_mut() { c.tabs = wealth::move_picked(&c.tabs, &moved); }
        }
        s.tabs = tabs.clone();
    });
    if shifted {
        let mut st = state.store.lock().unwrap();
        st.settings.wealth_tabs = wealth::move_picked(&st.settings.wealth_tabs, &moved);
        let _ = st.save(&state.store_path);
        drop(st);
        // "Find in stash" forgets what it had under a place that's another tab now.
        with_index(&state, |ix| ix.items.retain(|f| tabs.iter().any(|t| t.index == f.tab_index && t.name == f.tab)));
        phone_app::tabs_moved(app);
    }
    moved
}

/// One stash tab's items: your own, or the guild's for tabs at GUILD_TAB and up.
fn read_tab(account: &str, sessid: &str, league: &str, poe2: bool, index: usize) -> Result<serde_json::Value, String> {
    if wealth::is_guild(index) { trade_api::guild_stash_tab(account, sessid, league, poe2, index - wealth::GUILD_TAB, false) }
    else { trade_api::stash_tab(account, sessid, league, poe2, index, false) }
}

/// Values items with the current poe.ninja prices.
fn value(app: &AppHandle, items: &serde_json::Value, tab: &str) -> Vec<Valued> {
    with_lookup(app, |look| wealth::value_tab(&items["items"], tab, look)).unwrap_or_default()
}

/// Runs `f` with the stash pricing (poe.ninja, as the Wealth page counts it); None before prices have loaded.
pub(crate) fn with_lookup<T>(app: &AppHandle, f: impl FnOnce(wealth::Lookup) -> T) -> Option<T> {
    let state = app.state::<AppState>();
    let game = active_game(&state);
    let prices = state.prices.lock().unwrap();
    let f_ = f;
    let Some(f) = prices.get(&game) else { return None };
    // Money is in chaos everywhere in the app (PoE 2's file is in exalted).
    let k = filter_core::prices::chaos_per_unit(f);
    let look = |name: Option<&str>, base: &str, kind: &str| -> Option<f64> {
        (match kind {
            // An unidentified unique (no name yet) could be any unique on its base: count the cheapest one that drops on
            // the ground, not the best (23 Nov: an unidentified Legion Sword counted as 2 div in the map tracker).
            "unique" if name.map_or(true, str::is_empty) => filter_core::prices::uniques_on_base(f, base).last().map(|u| u.1)
                .or_else(|| price_of(f, None, base, "Unique")),
            // The most it could be, for "8c – 2 div" on the map tracker.
            "unique-max" => price_of(f, None, base, "Unique"),
            "unique" => price_of(f, name, base, "Unique"),
            k if k.starts_with("unique|") => match name.filter(|n| !n.is_empty()) {
                Some(n) => filter_core::prices::unique_price(f, n, base, k.strip_prefix("unique|")).map(|u| u.value),
                None => filter_core::prices::uniques_on_base(f, base).last().map(|u| u.1),
            },
            // Gems come in many levels/qualities: count the cheapest, so totals don't run away.
            "gem" => f.items.iter().filter(|i| i.name == base && i.cat.contains("Gem")).map(|i| i.value).reduce(f64::min),
            // A card hardly anyone trades (under 5 sold, under 50c) isn't worth its poe.ninja number: not counted
            // (21 Nov: Assassin's Favour "2.25c", about 1 sold, no exchange stock).
            _ if f.items.iter().any(|i| i.name == base && filter_core::prices::thin_card(i)) => None,
            _ => price_of(f, None, base, ""),
        }).map(|v| v * k)
    };
    Some(f_(&look))
}

fn divine(app: &AppHandle) -> Option<f64> { currency_rates(app).get("divine").copied() }

/// Reads and values these tabs (all when None), telling the page how far along it is.
/// Rares count at the trade price "Price rares" last found for them (if it's under a week old).
fn scan(app: &AppHandle, only: Option<&[usize]>) -> Result<(Vec<Valued>, Vec<Rare>), String> {
    let (account, sessid, league, poe2) = who(app)?;
    let state = app.state::<AppState>();
    let moved = refresh_tabs(app)?;
    let only = only.map(|o| wealth::move_picked(o, &moved));
    if only.as_ref().is_some_and(|o| o.is_empty()) { return Err("The tabs you ticked aren't in your stash any more: tick them again".into()); }
    let tabs = with_store(&state, |s| s.tabs.clone());
    let pick: Vec<Tab> = tabs.into_iter().filter(|t| only.as_ref().map(|o| o.contains(&t.index)).unwrap_or(true)).collect();
    let mut out = Vec::new();
    let mut rares = Vec::new();
    let mut found = Vec::new();
    for (n, t) in pick.iter().enumerate() {
        let _ = app.emit("wealth-progress", (n, pick.len(), t.name.clone()));
        let v = read_tab(&account, &sessid, &league, poe2, t.index)?;
        let priced = value(app, &v, &t.name);
        let mut f = wealth::found_in_tab(&v["items"], t.index, &t.name);
        attach_values(&mut f, &priced);
        found.extend(f);
        out.extend(priced);
        rares.extend(wealth::rares_in_tab(&v["items"], &t.name));
        // Map-tracker uniques you identified and stashed get their real price.
        if let Some(items) = v["items"].as_array() { crate::play_app::reprice_identified(app, items); }
    }
    let _ = app.emit("wealth-progress", (pick.len(), pick.len(), String::new()));
    let t = now();
    let mut rare_values = Vec::new();
    let skip = with_store(&state, |s| {
        for r in &rares {
            if let Some(p) = s.rare_prices.get(&r.id).filter(|p| p.chaos > 0.0 && t.saturating_sub(p.time) < RARE_KEEP) {
                rare_values.push(wealth::rare_valued(r, p.chaos));
            }
        }
        s.skip_rares
    });
    attach_values(&mut found, &rare_values);
    // "Count rares in my worth" unticked: totals and earnings leave them out ("Worth selling" still lists them).
    if !skip { out.extend(rare_values); }
    // "Find in stash": these tabs' items replace what the index had for them.
    let scanned: Vec<usize> = pick.iter().map(|t| t.index).collect();
    with_index(&state, |ix| {
        ix.items.retain(|f| !scanned.contains(&f.tab_index));
        ix.items.extend(found);
        ix.time = now();
        ix.league = league.clone();
    });
    Ok((out, rares))
}

/// Puts the scan's prices on the found items (same tab, same spot, same name; socketed gems aren't priced).
fn attach_values(found: &mut [wealth::Found], priced: &[Valued]) {
    for f in found.iter_mut().filter(|f| !f.note.starts_with("in ")) {
        if let Some(v) = priced.iter().find(|v| v.tab == f.tab && v.x == f.x && v.y == f.y && v.name == f.name) { f.value = Some(v.value); }
    }
}

/// Every item from the last scans, for "Find in stash" (stash_index.json: kept apart from wealth.json, it's big).
#[derive(Default, serde::Serialize, serde::Deserialize)]
#[serde(default)]
struct StashIndex { time: u64, league: String, items: Vec<wealth::Found> }

static INDEX: Mutex<Option<StashIndex>> = Mutex::new(None);

/// Changing game: the other game's stash index loads on next use.
pub fn forget_index() { *INDEX.lock().unwrap() = None; }

fn with_index<T>(state: &AppState, f: impl FnOnce(&mut StashIndex) -> T) -> T {
    let path = crate::game_dir(state).join("stash_index.json");
    let mut g = INDEX.lock().unwrap();
    let ix = g.get_or_insert_with(|| std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default());
    let before = (ix.time, ix.items.len());
    let out = f(ix);
    if (ix.time, ix.items.len()) != before {
        let tmp = path.with_extension("tmp");
        if serde_json::to_string(&*ix).ok().and_then(|t| std::fs::write(&tmp, t).ok()).is_some() { let _ = std::fs::rename(&tmp, &path); }
    }
    out
}

#[derive(serde::Serialize)]
pub struct FindResult {
    /// Items in the index, and when it was last filled.
    items: usize,
    time: u64,
    league: String,
    /// How many matched (only the first 200 are sent).
    total: usize,
    hits: Vec<wealth::Found>,
}

/// "Find in stash": searches every item from your last scans by name, kind, tab and mods.
#[tauri::command]
pub fn wealth_find(app: AppHandle, query: String) -> FindResult {
    let state = app.state::<AppState>();
    with_index(&state, |ix| {
        let hits = wealth::find(&ix.items, &query);
        FindResult { items: ix.items.len(), time: ix.time, league: ix.league.clone(), total: hits.len(),
            hits: hits.into_iter().take(200).cloned().collect() }
    })
}

#[derive(serde::Serialize, Clone)]
pub struct WealthView {
    account: String,
    has_sessid: bool,
    league: String,
    tabs: Vec<Tab>,
    tracked: Vec<usize>,
    min: f64,
    minutes: u32,
    snapshots: Vec<Snapshot>,
    missed: Vec<Valued>,
    last_items: Vec<Valued>,
    sessions: Vec<Session>,
    pub current: Option<Session>,
    strategies: Vec<(String, usize, f64, f64)>,
    profiles: Vec<ScanProfile>,
    active: Option<String>,
    /// Rares in the last scan, how many have a trade price, and how many need (re)pricing.
    rares: usize,
    rares_priced: usize,
    rares_todo: usize,
    /// "Include my guild stash" ticked.
    guild: bool,
    /// "Count rares in my worth" ticked.
    count_rares: bool,
    divine: Option<f64>,
    now: u64,
    /// Divination cards from the last scan, nearest a full set first; listed items priced well off poe.ninja.
    cards: Vec<wealth::CardSet>,
    reprice: Vec<wealth::Reprice>,
}

pub(crate) fn view(app: &AppHandle) -> WealthView {
    settle(app);
    let state = app.state::<AppState>();
    let s = state.store.lock().unwrap().settings.clone();
    let (_, league) = trade_league(app);
    let mut st = with_store(&state, |w| w.clone());
    // Only this game's history: PoE 1 and PoE 2 share the file (each league's tabs are kept apart in it), and both
    // have a "Standard" league.
    let g = this_game(app);
    st.snapshots.retain(|x| wealth::of_game(&x.game, g));
    st.sessions.retain(|x| wealth::of_game(&x.game, g));
    let t = now();
    let fresh = |r: &Rare, age: u64| st.rare_prices.get(&r.id).filter(|p| t.saturating_sub(p.time) < age);
    let rares_priced = st.rares.iter().filter(|r| fresh(r, RARE_KEEP).is_some_and(|p| p.chaos > 0.0)).count();
    let rares_todo = st.rares.iter().filter(|r| fresh(r, RARE_STALE).is_none()).count();
    WealthView {
        rares: st.rares.len(), rares_priced, rares_todo, count_rares: !st.skip_rares, guild: st.guild,
        account: s.poe_account, has_sessid: !s.poesessid.trim().is_empty(), league,
        tracked: s.wealth_tabs, min: s.wealth_min, minutes: s.earn_minutes.max(1),
        strategies: wealth::by_strategy(&st.sessions),
        tabs: st.tabs, snapshots: st.snapshots, missed: st.missed, last_items: st.last_items.clone(), sessions: st.sessions, current: st.current,
        profiles: st.profiles, active: st.active,
        divine: divine(app), now: now(),
        cards: wealth::card_sets(&st.last_items), reprice: wealth::reprice(&st.last_items, &currency_rates(app)),
    }
}

/// The last scan's priced items and its snapshot (for Sell in bulk).
pub(crate) fn last_scan(app: &AppHandle) -> (Vec<Valued>, Option<Snapshot>) {
    settle(app);
    let state = app.state::<AppState>();
    let (_, league) = trade_league(app);
    let g = this_game(app);
    with_store(&state, |s| (s.last_items.clone(), s.snapshots.iter().rev().find(|x| x.league == league && wealth::of_game(&x.game, g)).cloned()))
}

/// "poe1" or "poe2": the game the app is in.
fn this_game(app: &AppHandle) -> &'static str { game_key(active_game(&app.state::<AppState>())) }

#[tauri::command]
pub fn wealth_get(app: AppHandle) -> WealthView { view(&app) }

/// One priced thing for "Keep or spend": its name, chaos each, and poe.ninja's kind ("Currency", "Ritual"…).
#[derive(Serialize)]
pub struct KindRow { name: String, each: f64, cat: String }

/// Kinds you hold in stacks, for the Add boxes ("What you hold" in PoE 2, the map tracker's costs per map).
const HOLD_CATS1: &[&str] = &["Currency", "Fragment", "Map", "Thread", "Essence", "Fossil", "Resonator", "Oil", "DeliriumOrb", "Omen",
    "Invitation", "Astrolabe", "Tattoo", "AllflameEmber", "Artifact"];
const HOLD_CATS: &[&str] = &["Currency", "Ritual", "Breach", "Delirium", "Abyss", "Expedition", "Essences", "Runes", "SoulCores",
    "Fragments", "Verisium", "Idols", "UncutGems", "Forgemarks"];

/// "Keep or spend" (17 Dec, from Arbiter): each name's chaos price and kind, from the active game's poe.ninja file.
/// With names: those (a unique as "Name Base" too). Without: every stackable kind of the game, for the Add boxes.
#[tauri::command]
pub fn price_kinds(app: AppHandle, names: Option<Vec<String>>) -> Vec<KindRow> {
    let state = app.state::<AppState>();
    let game = active_game(&state);
    let prices = state.prices.lock().unwrap();
    let Some(f) = prices.get(&game) else { return Vec::new() };
    let k = filter_core::prices::chaos_per_unit(f);
    let mut out: Vec<KindRow> = Vec::new();
    let mut add = |name: String, i: &filter_core::prices::PriceItem| {
        if let Some(r) = out.iter_mut().find(|r| r.name == name) { r.each = r.each.max(i.value * k); }
        else { out.push(KindRow { name, each: i.value * k, cat: i.cat.clone() }); }
    };
    match names {
        Some(names) => for i in f.items.iter().filter(|i| i.cat != "SkillGem") {
            let full = format!("{} {}", i.name, i.base);
            if names.iter().any(|n| n == &i.name) { add(i.name.clone(), i); }
            if i.cat.starts_with("Unique") && names.iter().any(|n| n == &full) { add(full, i); }
        },
        None => {
            let cats = if game == Game::Poe2 { HOLD_CATS } else { HOLD_CATS1 };
            for i in f.items.iter().filter(|i| cats.contains(&i.cat.as_str())) { add(i.name.clone(), i); }
        }
    }
    if let Some(c) = out.iter_mut().find(|r| r.name == "Chaos Orb") { c.each = 1.0; }
    out
}

/// Saves your account + POESESSID and checks them by reading your tab list.
#[tauri::command]
pub async fn wealth_setup(app: AppHandle, account: String, sessid: Option<String>) -> Result<WealthView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        {
            let mut s = state.store.lock().unwrap();
            s.settings.poe_account = account.trim().to_string();
            if let Some(id) = sessid.filter(|x| !x.trim().is_empty()) { s.settings.poesessid = id.trim().to_string(); }
            s.save(&state.store_path).map_err(err)?;
        }
        let (account, sessid, league, poe2) = who(&app)?;
        let (guild, old) = with_store(&state, |s| (s.guild, s.tabs.clone()));
        let tabs = load_tabs(&account, &sessid, &league, poe2, guild)?;
        if tabs.is_empty() { return Err(format!("Signed in, but no stash tabs in {league}")); }
        set_tabs(&app, old, tabs);
        Ok(view(&app))
    }).await.map_err(err)?
}

/// "Log in with pathofexile.com": opens the site's own login page in a small window of the editor. Once you're logged
/// in there, your website login (POESESSID) and account name are saved for you and the window closes. The window is
/// just the website: it has no access to the editor (it isn't in the app's capabilities). Your login stays in the
/// editor's own browser storage, so next time it's one click. The result arrives as a "poe-login" event.
/// Must stay `async`: on Windows, building a window inside a plain (main-thread) command deadlocks the whole app
/// (23 Nov 2026: the login window stayed grey, Map tracker → Set up never finished, the price window couldn't resize).
#[tauri::command]
pub async fn poe_login(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("poelogin") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }
    let site: tauri::Url = "https://www.pathofexile.com/".parse().map_err(err)?;
    let login: tauri::Url = "https://www.pathofexile.com/login".parse().map_err(err)?;
    let w = tauri::WebviewWindowBuilder::new(&app, "poelogin", tauri::WebviewUrl::External(login))
        .title("Log in to pathofexile.com · PoE Lodestone")
        .inner_size(560.0, 780.0)
        .center()
        .focused(true)
        .build()
        .map_err(err)?;
    // Let the window save the password like a browser (off by default in Edge's WebView2), so it's typed once.
    // Chrome's own saved logins can't be used: Chrome locks them away from other programs (23 Nov 2026, he asked).
    #[cfg(windows)]
    let _ = w.with_webview(|wv| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings4;
        use windows_core::Interface;
        if let Ok(s) = wv.controller().CoreWebView2().and_then(|c| c.Settings()) {
            if let Ok(s4) = s.cast::<ICoreWebView2Settings4>() {
                let _ = s4.SetIsPasswordAutosaveEnabled(true);
                let _ = s4.SetIsGeneralAutofillEnabled(true);
            }
        }
    });
    thread::spawn(move || {
        let tell =|ok: bool, account: Option<String>, error: Option<String>| {
            let _ = app.emit("poe-login", serde_json::json!({ "ok": ok, "account": account, "error": error }));
        };
        let started = std::time::Instant::now();
        let mut checked: Option<(String, String)> = None;
        let mut last_check = std::time::Instant::now() - Duration::from_secs(60);
        loop {
            thread::sleep(Duration::from_millis(1200));
            // Closed by you: stop quietly.
            if app.get_webview_window("poelogin").is_none() { tell(false, None, None); return; }
            if started.elapsed() > Duration::from_secs(20 * 60) { let _ = w.close(); tell(false, None, Some("The login window timed out".into())); return; }
            let Ok(cookies) = w.cookies_for_url(site.clone()) else { continue };
            let Some(sess) = cookies.iter().find(|c| c.name() == "POESESSID").map(|c| c.value().to_string()) else { continue };
            let at = w.url().map(|u| u.to_string()).unwrap_or_default();
            // The site hands every visitor a POESESSID: check it's a logged-in one when it or the page changes
            // (and every 15 s anyway), never more often.
            let changed = checked.as_ref() != Some(&(sess.clone(), at.clone()));
            if !(changed || last_check.elapsed() > Duration::from_secs(15)) || last_check.elapsed() < Duration::from_secs(3) { continue; }
            checked = Some((sess.clone(), at));
            last_check = std::time::Instant::now();
            match trade_api::account_for_session(&sess) {
                Ok(Some(account)) => {
                    let state = app.state::<AppState>();
                    let saved = {
                        let mut s = state.store.lock().unwrap();
                        s.settings.poe_account = account.clone();
                        s.settings.poesessid = sess;
                        s.save(&state.store_path).map_err(err)
                    };
                    let _ = w.close();
                    match saved { Ok(()) => tell(true, Some(account), None), Err(e) => tell(false, None, Some(e)) }
                    return;
                }
                Ok(None) => {}
                Err(_) => {} // the network hiccuped: try again on the next round
            }
        }
    });
    Ok(())
}

/// Which tabs earnings sessions watch, the "worth selling" level and how often to check.
#[tauri::command]
pub fn wealth_prefs(app: AppHandle, tracked: Vec<usize>, min: f64, minutes: u32) -> Result<WealthView, String> {
    let state = app.state::<AppState>();
    {
        let mut s = state.store.lock().unwrap();
        s.settings.wealth_tabs = tracked;
        s.settings.wealth_min = min.max(0.0);
        s.settings.earn_minutes = minutes.clamp(1, 60);
        s.save(&state.store_path).map_err(err)?;
    }
    Ok(view(&app))
}

/// Values your whole stash: total, history point, and valuable items not listed.
#[tauri::command]
pub async fn wealth_scan(app: AppHandle) -> Result<WealthView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        // The profile in use: only its tabs (None = the whole stash).
        let (name, tabs) = with_store(&state, |s| {
            let p = s.active.as_ref().and_then(|a| s.profiles.iter().find(|p| &p.name == a));
            (p.map(|p| p.name.clone()).unwrap_or_default(), p.map(|p| p.tabs.clone()))
        });
        if tabs.as_ref().is_some_and(|t| t.is_empty()) { return Err(format!("Tick some tabs for \"{name}\" first")); }
        let (valued, rares) = scan(&app, tabs.as_deref())?;
        let (_, league) = trade_league(&app);
        let min = state.store.lock().unwrap().settings.wealth_min;
        let mut snap = wealth::snapshot(now(), &league, divine(&app), &valued);
        snap.profile = name;
        snap.game = this_game(&app).into();
        let mut items = valued.clone();
        items.sort_by(|a, b| b.value.total_cmp(&a.value));
        items.truncate(3000);
        let t = now();
        with_store(&state, |s| {
            s.add_snapshot(snap); s.missed = wealth::missed(&valued, min); s.last_items = items;
            // Forget prices of rares that are gone (sold, vendored) once they're old.
            s.rare_prices.retain(|id, p| t.saturating_sub(p.time) < RARE_KEEP || rares.iter().any(|r| &r.id == id));
            s.rares = rares;
            // Rares in or out of the total as ticked, and always in "Worth selling".
            add_rares(s, min);
        });
        Ok(view(&app))
    }).await.map_err(err)?
}

/// Prices the last scan's rares on the trade site the way Ctrl+D would (its usual stats ticked, the middle
/// of the cheapest sellers). Slow on purpose: waits for room under the trade site's limit, leaving some for
/// your own price checks, and pauses while you price check by hand. Up to RARE_BATCH rares per click; then
/// adds them to the last scan's total, "By tab" and "Worth selling".
#[tauri::command]
pub async fn wealth_price_rares(app: AppHandle) -> Result<WealthView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (poe2, league) = trade_league(&app);
        let index = trade_api::stats(&state.data_dir, poe2)?;
        let rates = currency_rates(&app);
        let t = now();
        let todo: Vec<Rare> = with_store(&state, |s| s.rares.iter()
            .filter(|r| s.rare_prices.get(&r.id).map(|p| t.saturating_sub(p.time) >= RARE_STALE).unwrap_or(true))
            .take(RARE_BATCH).cloned().collect());
        let n = todo.len();
        let mut failed = None;
        let mut done = 0;
        for (i, r) in todo.iter().enumerate() {
            let _ = app.emit("wealth-progress", (i, n, format!("Pricing {}", r.name)));
            // Hand price checks go first; then wait for room under the limit (at most ~2 minutes per rare).
            for _ in 0..60 {
                let manual = LAST_MANUAL.lock().unwrap().map(|t| t.elapsed() < Duration::from_secs(20)).unwrap_or(false);
                if !manual && trade_api::has_room("search", 2) && trade_api::has_room("fetch", 2) { break; }
                thread::sleep(Duration::from_secs(2));
            }
            let Some(setup) = filter_core::trade::setup(&r.text, &index) else { continue };
            let q = trade_query(&app, poe2, &setup);
            let found = trade_api::search(poe2, &league, &q).and_then(|(id, ids, total)|
                trade_api::fetch(poe2, &ids, &id).map(|f| (filter_core::trade::listings(&f, &rates), total)));
            match found {
                Ok((ls, total)) => {
                    let chaos = filter_core::trade::summary(&ls).map(|s| s.1).unwrap_or(0.0);
                    with_store(&state, |s| { s.rare_prices.insert(r.id.clone(), RarePrice { chaos, time: now(), found: total }); });
                    done += 1;
                }
                // The trade site couldn't search this one item (e.g. "Unknown item base type"): skip it, carry on.
                Err(e) if e.contains(" 400") => {
                    with_store(&state, |s| { s.rare_prices.insert(r.id.clone(), RarePrice { chaos: 0.0, time: now(), found: 0 }); });
                }
                // The limit, or the site is down: stop, keep what we have.
                Err(e) => { failed = Some(e); break; }
            }
        }
        let _ = app.emit("wealth-progress", (n, n, String::new()));
        let min = state.store.lock().unwrap().settings.wealth_min;
        with_store(&state, |s| add_rares(s, min));
        match failed {
            // Nothing priced this time: say why. Otherwise keep what we got (click again for the rest).
            Some(e) if done == 0 => Err(e),
            _ => Ok(view(&app)),
        }
    }).await.map_err(err)?
}

/// Puts the rares' trade prices into the last scan: its total and tabs and "By tab" (unless "Count rares in my
/// worth" is unticked), and "Worth selling" (always).
fn add_rares(s: &mut WealthStore, min: f64) {
    let t = now();
    let old: Vec<Valued> = s.last_items.iter().filter(|v| v.rare).cloned().collect();
    s.last_items.retain(|v| !v.rare);
    let new: Vec<Valued> = s.rares.iter().filter_map(|r| s.rare_prices.get(&r.id)
        .filter(|p| p.chaos > 0.0 && t.saturating_sub(p.time) < RARE_KEEP).map(|p| wealth::rare_valued(r, p.chaos))).collect();
    let counted: &[Valued] = if s.skip_rares { &[] } else { &new };
    s.last_items.extend(counted.iter().cloned());
    s.last_items.sort_by(|a, b| b.value.total_cmp(&a.value));
    s.last_items.truncate(3000);
    let mut sellable = s.last_items.clone();
    if s.skip_rares { sellable.extend(new.iter().cloned()); }
    s.missed = wealth::missed(&sellable, min);
    // The last scan of this league ("poe2|Runes of Aldur"), not another game's or league's.
    let (game, league) = s.league.split_once('|').map(|(g, l)| (g.to_string(), l.to_string())).unwrap_or_default();
    let last = s.snapshots.iter_mut().rev()
        .find(|x| game.is_empty() || (x.league == league && wealth::of_game(&x.game, &game)));
    if let Some(last) = last {
        for (v, sign) in old.iter().map(|v| (v, -1.0)).chain(counted.iter().map(|v| (v, 1.0))) {
            last.total += sign * v.value;
            match last.tabs.iter_mut().find(|x| x.0 == v.tab) {
                Some(x) => x.1 += sign * v.value,
                None => last.tabs.push((v.tab.clone(), sign * v.value)),
            }
        }
        last.tabs.retain(|x| x.1 > 0.005);
        last.tabs.sort_by(|a, b| b.1.total_cmp(&a.1));
    }
}


/// "Count rares in my worth": takes the rares in or out of the last scan's totals straight away.
#[tauri::command]
pub fn wealth_count_rares(app: AppHandle, count: bool) -> WealthView {
    let state = app.state::<AppState>();
    let min = state.store.lock().unwrap().settings.wealth_min;
    with_store(&state, |s| { s.skip_rares = !count; add_rares(s, min); });
    view(&app)
}

/// Saves a scan profile (a named set of tabs); `old` = the one being edited (maybe renamed). A new one becomes the one
/// in use; editing one leaves the one in use as it was.
#[tauri::command]
pub fn wealth_profile_save(app: AppHandle, name: String, tabs: Vec<usize>, old: Option<String>) -> Result<WealthView, String> {
    let name = name.trim().to_string();
    if name.is_empty() { return Err("Give the profile a name".into()); }
    let state = app.state::<AppState>();
    let taken = with_store(&state, |s| wealth::save_profile(s, &name, tabs, old.as_deref()).is_err());
    if taken { return Err(format!("You already have a profile called “{name}”")); }
    Ok(view(&app))
}

#[tauri::command]
pub fn wealth_profile_delete(app: AppHandle, name: String) -> WealthView {
    let state = app.state::<AppState>();
    with_store(&state, |s| {
        s.profiles.retain(|p| p.name != name);
        if s.active.as_deref() == Some(&name) { s.active = None; }
    });
    view(&app)
}

/// Picks the profile to scan (None = the whole stash).
#[tauri::command]
pub fn wealth_profile_use(app: AppHandle, name: Option<String>) -> WealthView {
    let state = app.state::<AppState>();
    with_store(&state, |s| s.active = name.filter(|n| s.profiles.iter().any(|p| &p.name == n)));
    view(&app)
}

/// Reads the tab list again (after adding, renaming or moving tabs in game).
#[tauri::command]
pub async fn wealth_tabs_refresh(app: AppHandle) -> Result<WealthView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        refresh_tabs(&app)?;
        Ok(view(&app))
    }).await.map_err(err)?
}

/// "Include my guild stash" on or off. On: reads the guild's tab list (an error says why when it can't, e.g. not in a
/// guild). Off: its tabs leave the list, the earnings tabs and the scan profiles.
#[tauri::command]
pub async fn wealth_guild(app: AppHandle, on: bool) -> Result<WealthView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        if on {
            let (account, sessid, league, poe2) = who(&app)?;
            let g = trade_api::guild_stash_tab(&account, &sessid, &league, poe2, 0, true)
                .map_err(|e| format!("Couldn't read a guild stash: {e}. Are you in a guild, with permission to view its stash?"))?;
            let gt = wealth::guild_tabs_from_json(&g);
            if gt.is_empty() { return Err(format!("Your guild has no stash tabs you can see in {league}")); }
            with_store(&state, |s| { s.guild = true; s.tabs.retain(|t| !wealth::is_guild(t.index)); s.tabs.extend(gt); });
        } else {
            with_store(&state, |s| {
                s.guild = false;
                s.tabs.retain(|t| !wealth::is_guild(t.index));
                for p in &mut s.profiles { p.tabs.retain(|i| !wealth::is_guild(*i)); }
            });
            let mut st = state.store.lock().unwrap();
            st.settings.wealth_tabs.retain(|i| !wealth::is_guild(*i));
            st.save(&state.store_path).map_err(err)?;
        }
        Ok(view(&app))
    }).await.map_err(err)?
}
/// Starts an earnings session for a strategy: values your tracked tabs now.
#[tauri::command]
pub async fn session_start(app: AppHandle, name: String) -> Result<WealthView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let tabs = state.store.lock().unwrap().settings.wealth_tabs.clone();
        if tabs.is_empty() { return Err("Tick the tabs your loot goes into (your dump tabs) first".into()); }
        let total: f64 = scan(&app, Some(&tabs))?.0.iter().map(|v| v.value).sum();
        // As they are now: the scan may have found them moved.
        let tabs = state.store.lock().unwrap().settings.wealth_tabs.clone();
        let (_, league) = trade_league(&app);
        let name = if name.trim().is_empty() { "Unnamed strategy".to_string() } else { name.trim().to_string() };
        with_store(&state, |s| {
            if let Some(mut old) = s.current.take() { old.end = Some(now()); s.sessions.push(old); }
            let atlas = atlas_app::active_id(&app);
            s.current = Some(Session { name, league, tabs, start: now(), end: None, start_value: total, last_value: total, paused: 0, paused_at: None, atlas, game: this_game(&app).into() });
        });
        show_overlay(&app);
        notify(&app);
        Ok(view(&app))
    }).await.map_err(err)?
}

/// Re-values the session's tabs now (also runs on its own every few minutes).
#[tauri::command]
pub async fn session_check(app: AppHandle) -> Result<WealthView, String> {
    tauri::async_runtime::spawn_blocking(move || { check_session(&app)?; Ok(view(&app)) }).await.map_err(err)?
}

fn check_session(app: &AppHandle) -> Result<(), String> {
    settle(app);
    let state = app.state::<AppState>();
    let Some(cur) = with_store(&state, |s| s.current.clone()) else { return Ok(()) };
    if cur.paused_at.is_some() { return Ok(()); }
    let total: f64 = scan(app, Some(&cur.tabs))?.0.iter().map(|v| v.value).sum();
    with_store(&state, |s| if let Some(c) = s.current.as_mut() { c.last_value = total; });
    notify(app);
    Ok(())
}

#[tauri::command]
pub fn session_pause(app: AppHandle, pause: bool) -> WealthView {
    let state = app.state::<AppState>();
    with_store(&state, |s| if let Some(c) = s.current.as_mut() {
        match (pause, c.paused_at) {
            (true, None) => c.paused_at = Some(now()),
            (false, Some(at)) => { c.paused += now().saturating_sub(at); c.paused_at = None; }
            _ => {}
        }
    });
    notify(&app);
    view(&app)
}

/// Ends the session (one last check first) and keeps it for the strategy comparison.
#[tauri::command]
pub async fn session_stop(app: AppHandle) -> Result<WealthView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _ = check_session(&app);
        let state = app.state::<AppState>();
        with_store(&state, |s| if let Some(mut c) = s.current.take() {
            if let Some(at) = c.paused_at.take() { c.paused += now().saturating_sub(at); }
            c.end = Some(now());
            s.sessions.push(c);
        });
        if let Some(w) = app.get_webview_window("earnings") { let _ = w.hide(); }
        notify(&app);
        Ok(view(&app))
    }).await.map_err(err)?
}

#[tauri::command]
pub fn session_delete(app: AppHandle, start: u64) -> WealthView {
    let state = app.state::<AppState>();
    with_store(&state, |s| s.sessions.retain(|x| x.start != start));
    view(&app)
}

#[tauri::command]
pub fn earnings_overlay(app: AppHandle, show: bool) {
    if show { show_overlay(&app); } else if let Some(w) = app.get_webview_window("earnings") { let _ = w.hide(); }
}

fn show_overlay(app: &AppHandle) {
    // Where you left it; never takes focus from the game.
    if let Some(w) = app.get_webview_window("earnings") { crate::win_place::show_over_game(app, &w); }
}

/// Tells the page and the overlay the latest numbers.
pub(crate) fn notify(app: &AppHandle) {
    let _ = app.emit("earn-update", view(app));
}

/// Checks a running session every few minutes.
pub fn start_session_timer(app: AppHandle) {
    thread::spawn(move || {
        let mut last = std::time::Instant::now();
        loop {
            thread::sleep(Duration::from_secs(15));
            let state = app.state::<AppState>();
            let minutes = state.store.lock().unwrap().settings.earn_minutes.max(1) as u64;
            let running = with_store(&state, |s| s.current.as_ref().map(|c| c.paused_at.is_none()).unwrap_or(false));
            if !running { last = std::time::Instant::now(); continue; }
            if last.elapsed() < Duration::from_secs(minutes * 60) { continue; }
            last = std::time::Instant::now();
            if let Err(e) = check_session(&app) { let _ = app.emit("earn-error", e); }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rares_in_and_out_of_the_total() {
        let r = Rare { id: "a".into(), tab: "TENDY".into(), name: "Woe Buckle Stygian Vise".into(), text: String::new(),
            icon: String::new(), x: 0, y: 0, listed: false };
        let mut s = WealthStore { rares: vec![r], ..Default::default() };
        s.rare_prices.insert("a".into(), RarePrice { chaos: 40.0, time: now(), found: 5 });
        s.add_snapshot(wealth::snapshot(1, "Covens", None, &[]));
        s.snapshots[0].total = 100.0;
        s.snapshots[0].tabs = vec![("$$$".into(), 100.0)];
        add_rares(&mut s, 10.0);
        assert_eq!(s.snapshots[0].total, 140.0);
        assert_eq!(s.last_items.len(), 1);
        // Twice in a row doesn't count it twice.
        add_rares(&mut s, 10.0);
        assert_eq!(s.snapshots[0].total, 140.0);
        s.skip_rares = true;
        add_rares(&mut s, 10.0);
        assert_eq!((s.snapshots[0].total, s.snapshots[0].tabs.len(), s.last_items.len()), (100.0, 1, 0));
        assert_eq!(s.missed.len(), 1, "still worth selling");
        s.skip_rares = false;
        add_rares(&mut s, 10.0);
        assert_eq!(s.snapshots[0].total, 140.0);
    }
}

/// The shop watcher's tab list, read fresh: reading by an old one would call another tab's items sold.
pub(crate) fn shop_refresh(app: &AppHandle) { let _ = refresh_tabs(app); }

/// Your trade tabs for the shop watcher (phone alerts): tabs named "~price …" / "~b/o …", and tabs where the last scan
/// found listed items. (index, name).
pub(crate) fn shop_tabs(app: &AppHandle) -> Vec<(usize, String)> {
    let state = app.state::<AppState>();
    with_store(&state, |w| {
        let listed: std::collections::HashSet<String> = w.last_items.iter().filter(|v| v.listed).map(|v| v.tab.clone()).collect();
        w.tabs.iter().filter(|t| t.name.starts_with("~price") || t.name.starts_with("~b/o") || listed.contains(&t.name))
            .map(|t| (t.index, t.name.clone())).collect()
    })
}

/// Reads one stash tab's items (own or guild), for the shop watcher.
pub(crate) fn read_tab_items(app: &AppHandle, index: usize) -> Result<serde_json::Value, String> {
    let (account, sessid, league, poe2) = who(app)?;
    let v = read_tab(&account, &sessid, &league, poe2, index)?;
    Ok(v["items"].clone())
}

/// Finished earnings sessions (for the Atlas page's "what each tree earned").
/// What a divine was worth when a map was run: kept with it, or for maps before that was kept, the nearest stash scan's.
pub(crate) fn run_rates(app: &AppHandle) -> impl Fn(&filter_core::journey::MapRun) -> Option<f64> {
    // This game's scans: a PoE 2 divine is worth other chaos than a PoE 1 one.
    let g = this_game(app);
    let snaps: Vec<Snapshot> = with_store(&app.state::<AppState>(), |w| w.snapshots.iter().filter(|x| wealth::of_game(&x.game, g)).cloned().collect());
    move |r| r.divine.or_else(|| wealth::divine_at(&snaps, r.start))
}

pub(crate) fn finished_sessions(app: &AppHandle) -> Vec<Session> {
    let state = app.state::<AppState>();
    let g = this_game(app);
    with_store(&state, |w| w.sessions.iter().filter(|x| wealth::of_game(&x.game, g)).cloned().collect())
}
