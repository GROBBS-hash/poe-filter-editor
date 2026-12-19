//! Game data that updates itself (19 Dec 2026, an idea from LazyPoe2's daily mod data).
//!
//! Five data files change with PoE 2 patches: crafting (poe2_craft.json), bases (poe2_bases.json), the Stash searches
//! pieces (poe2_stash_mods.json), Rares for gold (poe2_gold_rares.json) and Currency Exchange names
//! (exchange_names.json). A GitHub job (.github/workflows/game-data.yml, running tools/game_data.mjs) rebuilds them
//! when the game's files change and writes each one's version and checksum into core/data/feed.json, on main.
//!
//! The app (src-tauri/src/data_feed.rs) reads GitHub's feed.json now and then and downloads a file only when it is
//! newer than the one in use and different from it. A download must match its checksum and read as the right kind of
//! data before it is used; then it is kept in the app's data folder and used from the next start too. A kept copy that
//! is missing, broken or not newer than the app's own copy is ignored, so a new app version's data wins over older
//! downloads.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Mutex, RwLock};

pub const CRAFT2: &str = include_str!("../data/poe2_craft.json");
pub const BASES2: &str = include_str!("../data/poe2_bases.json");
pub const STASH2: &str = include_str!("../data/poe2_stash_mods.json");
pub const GOLD2: &str = include_str!("../data/poe2_gold_rares.json");
pub const EXCHANGE: &str = include_str!("../data/exchange_names.json");
/// The versions of the app's own copies.
const FEED: &str = include_str!("../data/feed.json");
/// Kept downloads: which version of each file is in the folder.
const STATE: &str = "feed_state.json";

/// One file that can update itself.
pub struct File {
    pub name: &'static str,
    pub builtin: &'static str,
    /// Reads the text: Ok when it's the right kind of data.
    check: fn(&str) -> Result<(), String>,
    /// Reads the text and, when it's good, puts it in use.
    install: fn(&str) -> Result<(), String>,
}

pub fn files() -> &'static [File] {
    static F: [File; 5] = [
        File { name: "poe2_craft.json", builtin: CRAFT2, check: crate::craft2::check, install: crate::craft2::install },
        File { name: "poe2_bases.json", builtin: BASES2, check: crate::base_picks::check, install: crate::base_picks::install },
        File { name: "poe2_stash_mods.json", builtin: STASH2, check: check_stash, install: install_stash },
        File { name: "poe2_gold_rares.json", builtin: GOLD2, check: crate::gold_rares::check, install: crate::gold_rares::install },
        File { name: "exchange_names.json", builtin: EXCHANGE, check: crate::exchange::check, install: crate::exchange::install },
    ];
    &F
}

fn file(name: &str) -> Option<&'static File> { files().iter().find(|f| f.name == name) }

/// A file's version (the UTC time it last changed, as 202612190641) and checksum.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Version {
    pub version: u64,
    pub sha256: String,
}

/// feed.json (only the part the app reads).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Feed {
    #[serde(default)]
    pub files: BTreeMap<String, Version>,
}

/// A text's checksum, the same on every PC: Windows line endings count as plain ones (git turns them into "\r\n" on
/// his PC, and the job and GitHub serve "\n").
pub fn sha256(text: &str) -> String {
    let mut h = Sha256::new();
    h.update(text.replace("\r\n", "\n").as_bytes());
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// The app's own copy of a file: its version from the built-in feed.json, its checksum worked out from the text.
fn builtin(f: &File) -> Version {
    let version = serde_json::from_str::<Feed>(FEED).ok().and_then(|d| d.files.get(f.name).map(|v| v.version)).unwrap_or(0);
    Version { version, sha256: sha256(f.builtin) }
}

/// Downloads in use (a file not listed uses the app's own copy).
static IN_USE: Mutex<BTreeMap<String, Version>> = Mutex::new(BTreeMap::new());
/// Where downloads are kept (set once at start).
static DIR: RwLock<Option<PathBuf>> = RwLock::new(None);

/// The version of a file in use right now.
pub fn in_use(name: &str) -> Option<Version> {
    let f = file(name)?;
    Some(IN_USE.lock().unwrap().get(name).cloned().unwrap_or_else(|| builtin(f)))
}

/// The files GitHub has a newer, different copy of.
pub fn wanted(remote: &Feed) -> Vec<&'static str> {
    files().iter().filter(|f| {
        let (Some(r), Some(have)) = (remote.files.get(f.name), in_use(f.name)) else { return false };
        r.version > have.version && r.sha256 != have.sha256
    }).map(|f| f.name).collect()
}

/// Puts a downloaded file in use and keeps it: only when it matches the feed's checksum and reads as the right data.
pub fn take(name: &str, text: &str, v: &Version) -> Result<(), String> {
    let f = file(name).ok_or_else(|| format!("{name} isn't game data that updates"))?;
    if sha256(text) != v.sha256 { return Err("the download doesn't match its checksum".into()); }
    (f.install)(text)?;
    IN_USE.lock().unwrap().insert(name.to_string(), v.clone());
    if let Some(dir) = DIR.read().unwrap().clone() {
        crate::keep::save_text(&dir.join(name), text).map_err(|e| format!("couldn't keep it: {e}"))?;
        let mut state: BTreeMap<String, Version> = crate::keep::load(&dir.join(STATE)).unwrap_or_default();
        state.insert(name.to_string(), v.clone());
        let json = serde_json::to_string_pretty(&state).map_err(|e| e.to_string())?;
        crate::keep::save_text(&dir.join(STATE), &json).map_err(|e| format!("couldn't keep it: {e}"))?;
    }
    Ok(())
}

/// Where downloads are kept. Kept copies newer than the app's own are put in use now; returns their names.
pub fn set_dir(dir: PathBuf) -> Vec<&'static str> {
    let state: BTreeMap<String, Version> = crate::keep::load(&dir.join(STATE)).unwrap_or_default();
    *DIR.write().unwrap() = Some(dir.clone());
    let mut used = Vec::new();
    for f in files() {
        let Some(v) = state.get(f.name) else { continue };
        if v.version <= builtin(f).version { continue; }
        let Ok(text) = std::fs::read_to_string(dir.join(f.name)) else { continue };
        if sha256(&text) != v.sha256 || (f.install)(&text).is_err() { continue; }
        IN_USE.lock().unwrap().insert(f.name.to_string(), v.clone());
        used.push(f.name);
    }
    used
}

/// Whether a text reads as this file's kind of data (for tests and the job's checks).
pub fn check(name: &str, text: &str) -> Result<(), String> {
    (file(name).ok_or_else(|| format!("{name} isn't game data that updates"))?.check)(text)
}

// ---------- files only the screens read ----------

/// Downloaded texts of files the screens read themselves (the Stash searches pieces).
static TEXTS: Mutex<BTreeMap<String, String>> = Mutex::new(BTreeMap::new());

/// The text of a file the screens read, when a download is in use (None: the screen's own copy is current).
pub fn text(name: &str) -> Option<String> { TEXTS.lock().unwrap().get(name).cloned() }

fn check_stash(text: &str) -> Result<(), String> {
    let v: serde_json::Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
    for k in ["waystone", "tablet", "relic", "gear"] {
        if v[k].as_array().is_none_or(|a| a.is_empty()) { return Err(format!("no {k} mods")); }
    }
    Ok(())
}

fn install_stash(text: &str) -> Result<(), String> {
    check_stash(text)?;
    TEXTS.lock().unwrap().insert("poe2_stash_mods.json".into(), text.to_string());
    Ok(())
}

// ---------- data that can be swapped while the app runs ----------

/// Data read from a file that can be replaced by a newer download while the app runs. Readers get a plain reference
/// that stays good: an old copy is never freed. That costs a few MB at most, once per game patch.
pub struct Slot<T: 'static>(RwLock<Option<&'static T>>);

impl<T: Send + Sync + 'static> Slot<T> {
    pub const fn new() -> Self { Slot(RwLock::new(None)) }

    /// The data in use, read with `init` (the app's own copy) the first time.
    pub fn get(&self, init: impl FnOnce() -> T) -> &'static T {
        if let Some(v) = *self.0.read().unwrap() { return v; }
        let mut w = self.0.write().unwrap();
        *w.get_or_insert_with(|| Box::leak(Box::new(init())))
    }

    /// Puts newer data in use.
    pub fn set(&self, v: T) { *self.0.write().unwrap() = Some(Box::leak(Box::new(v))); }
}

impl<T: Send + Sync + 'static> Default for Slot<T> {
    fn default() -> Self { Self::new() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checksum_ignores_windows_line_endings() {
        assert_eq!(sha256("a\r\nb\n"), sha256("a\nb\n"));
        assert_eq!(sha256(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    }

    #[test]
    fn every_built_in_copy_reads_and_is_listed_in_feed_json() {
        let feed: Feed = serde_json::from_str(FEED).expect("feed.json reads");
        for f in files() {
            check(f.name, f.builtin).unwrap_or_else(|e| panic!("{}: {e}", f.name));
            assert!(feed.files.contains_key(f.name), "{} isn't in feed.json", f.name);
        }
    }

    #[test]
    fn broken_data_is_turned_away() {
        for f in files() {
            assert!(check(f.name, "not json").is_err(), "{}", f.name);
            assert!(check(f.name, "{}").is_err(), "{}: an empty file passed", f.name);
        }
    }

    #[test]
    fn only_newer_and_different_copies_are_wanted() {
        // Crafting data: no other test here puts a download of it in use.
        let have = in_use("poe2_craft.json").unwrap();
        let feed = |version, sha256: &str| Feed { files: [("poe2_craft.json".to_string(), Version { version, sha256: sha256.into() })].into() };
        assert_eq!(wanted(&feed(have.version + 1, "different")), vec!["poe2_craft.json"]);
        assert!(wanted(&feed(have.version + 1, &have.sha256)).is_empty(), "same file, newer number");
        assert!(wanted(&feed(have.version, "different")).is_empty(), "not newer");
        assert!(wanted(&Feed::default()).is_empty());
    }

    #[test]
    fn a_download_that_does_not_match_its_checksum_is_not_used() {
        let before = in_use("poe2_gold_rares.json").unwrap();
        let v = Version { version: u64::MAX, sha256: sha256("something else") };
        assert!(take("poe2_gold_rares.json", GOLD2, &v).is_err());
        assert!(take("poe2_gold_rares.json", "not json", &Version { version: u64::MAX, sha256: sha256("not json") }).is_err());
        assert_eq!(in_use("poe2_gold_rares.json").unwrap(), before);
    }

    #[test]
    fn kept_downloads_are_used_when_newer_and_good() {
        // The Stash searches pieces: only the screens read them, so no other test sees this.
        let dir = std::env::temp_dir().join(format!("lodestone-datafeed-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let name = "poe2_stash_mods.json";
        let newer = STASH2.replacen("\"waystone\"", "\"note\":\"downloaded\",\"waystone\"", 1);
        assert!(newer.contains("downloaded"));
        let keep = |text: &str, version: u64| {
            std::fs::write(dir.join(name), text).unwrap();
            let state: BTreeMap<String, Version> = [(name.to_string(), Version { version, sha256: sha256(text) })].into();
            std::fs::write(dir.join(STATE), serde_json::to_string(&state).unwrap()).unwrap();
        };
        let built_in = builtin(file(name).unwrap()).version;

        keep(&newer, built_in); // not newer than the app's own copy
        assert!(set_dir(dir.clone()).is_empty());
        keep("{\"waystone\":[]}", built_in + 1); // newer, but broken
        assert!(set_dir(dir.clone()).is_empty());
        keep(&newer, built_in + 1);
        std::fs::write(dir.join(name), STASH2).unwrap(); // the file changed after it was kept
        assert!(set_dir(dir.clone()).is_empty());
        assert_eq!(text(name), None);

        keep(&newer, built_in + 1);
        assert_eq!(set_dir(dir.clone()), vec![name]);
        assert!(text(name).unwrap().contains("downloaded"));
        assert_eq!(in_use(name).unwrap().version, built_in + 1);

        // A download is kept for the next start.
        let next = newer.replace("downloaded", "downloaded again");
        let v = Version { version: built_in + 2, sha256: sha256(&next) };
        take(name, &next, &v).unwrap();
        assert!(text(name).unwrap().contains("downloaded again"));
        let state: BTreeMap<String, Version> = crate::keep::load(&dir.join(STATE)).unwrap();
        assert_eq!(state[name], v);
        assert_eq!(std::fs::read_to_string(dir.join(name)).unwrap(), next);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
