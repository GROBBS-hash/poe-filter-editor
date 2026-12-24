//! Profiles: one NeverSink base + your own edits = one output filter.
//! "League Start", "Strict 1", "Strict 2"... each can build on a parent.

use crate::filter::{parse_filter, render_filter};
use crate::prices::{price_blocks, PriceFile, PriceSettings};
use crate::rules::{apply_with_extra, refresh_look, rename_look, Rule, SavedLook};
use crate::themes::{apply_theme, builtin_themes, find_theme, Theme};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs, io, path::Path};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum Game { Poe1, Poe2 }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub game: Game,
    pub base_file: String,      // NeverSink/FilterBlade file it builds on
    pub output_file: String,    // what the game loads, e.g. "League Start.filter"
    pub parent: Option<String>, // inherits this profile's edits first
    pub rules: Vec<Rule>,
    /// Price tiering for this filter (off until you switch it on).
    #[serde(default)]
    pub prices: Option<PriceSettings>,
    /// Colour theme for NeverSink's labels (None = NeverSink's own look).
    #[serde(default)]
    pub theme: Option<String>,
    /// Built on NeverSink's own file at this strictness (0 Soft .. 6 Uber Plus),
    /// downloaded and kept up to date by the app. None = your own file.
    #[serde(default)]
    pub strictness: Option<u8>,
    /// Levelling build choices (Presets tab); the rules themselves are in `rules`.
    #[serde(default)]
    pub levelling: Option<crate::search::LevelOptions>,
    /// PoE 2 endgame bases you picked (Presets page); the rule itself is in `rules`.
    #[serde(default)]
    pub base_picks: Option<crate::base_picks::BasePicks>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Store {
    pub profiles: BTreeMap<String, Profile>,
    pub active: Option<String>,
    /// The game the app is in (title bar switch, or found from the game window; 7 Dec). None = the active filter's game.
    #[serde(default)]
    pub game: Option<Game>,
    /// The filter last edited in each game ("poe1" / "poe2"), picked again when the app switches back to that game.
    #[serde(default)]
    pub last_filter: BTreeMap<String, String>,
    /// Themes you've made.
    #[serde(default)]
    pub themes: Vec<Theme>,
    /// Looks saved under a name ("My chase look") that edits in any filter can use.
    #[serde(default)]
    pub looks: Vec<SavedLook>,
    #[serde(default)]
    pub settings: Settings,
    /// Edits the safety net switched off (items hidden by name that got valuable), until you've seen the note.
    #[serde(default)]
    pub rescues: Vec<crate::guard::Rescued>,
    /// Items you hid again after a rescue ("poe1|Omen of Return" -> its worth in chaos then).
    #[serde(default)]
    pub kept_hidden: BTreeMap<String, f64>,
    /// The filter last used on each character ("poe2|NerfDis" -> filter id), picked again when you log in on it (24 Dec).
    #[serde(default)]
    pub char_filters: BTreeMap<String, String>,
    /// Remembering a filter per character is switched off.
    #[serde(default)]
    pub char_filters_off: bool,
}

/// How a character is kept in `char_filters`.
pub fn char_key(game: Game, name: &str) -> String {
    format!("{}|{name}", if game == Game::Poe2 { "poe2" } else { "poe1" })
}

/// App settings (Settings tab).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Settings {
    pub key_quick_edit: String,
    pub key_batch: String,
    pub key_reload: String,
    pub key_cycle: String,
    /// F5 cycling through your filters: off unless you switch it on.
    pub cycle_enabled: bool,
    /// Area level to assume when the game's log can't be found.
    pub fallback_area_level: u32,
    /// Optional Claude API key for the "ask" box (kept only on this PC).
    pub claude_api_key: String,
    /// Hotkey for the build overlay (PoB gems, gear, tree).
    pub key_build: String,
    /// Your Path of Building link or code, and the stage you're on.
    pub pob_link: String,
    pub pob_stage: Option<usize>,
    /// Pick the build stage from where you are in the game (on unless you pick one yourself).
    pub pob_follow: bool,
    /// Price check the item under the mouse (like Awakened PoE Trade).
    pub key_price: String,
    /// Map mods to warn about on Ctrl+D (None = every known danger).
    pub map_avoid: Option<Vec<String>>,
    /// Trade helper: show incoming trade whispers with Invite / Trade / Kick / Thanks.
    pub trade_helper: bool,
    /// What the Thanks button whispers.
    pub thanks_message: String,
    /// Chat hotkeys: one key types one command (e.g. F7 -> /hideout).
    pub chat_keys: Vec<ChatKey>,
    /// Map regex / trade tool choices.
    pub map_tool: crate::mapregex::MapTool,
    /// PoE 2 stash searches (11 Dec 2026): waystones, tablets and relics.
    pub poe2_searches: crate::poe2search::Poe2Searches,
    /// Wealth tracker: your PoE account ("Name#1234") and POESESSID (kept on this PC, only sent to pathofexile.com).
    pub poe_account: String,
    pub poesessid: String,
    /// Tabs an earnings session watches (your dump tabs).
    pub wealth_tabs: Vec<usize>,
    /// The league you play, per game ("poe1" / "poe2"); none = automatic (the newest, as poe.ninja lists it).
    pub leagues: BTreeMap<String, String>,
    /// "Worth selling" from this many chaos.
    pub wealth_min: f64,
    /// Minutes between earnings session checks.
    pub earn_minutes: u32,
    /// Ctrl+D: compare the item with your PoB build's gear in that slot.
    pub price_compare: bool,
    /// Ctrl+D: show where each mod rolled in its range (low / high roll).
    pub price_rolls: bool,
    /// Ctrl+D searches the trade site straight away for every item (off: like Awakened, rares and gear wait for Search).
    pub price_instant_all: bool,
    /// Ctrl+D prices only from instant buyout listings (sellers you can't whisper or haggle with). On by default.
    pub price_buyout_only: bool,
    /// Price checks leave out listings from sellers marked Avoid (22 Dec).
    pub hide_avoided: bool,
    /// Ctrl+D on a map: list the league challenges it counts for (assumes 8 Threads and a tier 3 Fate). Off by default.
    pub price_challenges: bool,
    /// Challenges: read your progress from pathofexile.com again (quietly) after each map. On by default.
    pub challenges_auto: bool,
    /// Show/hide the atlas strategy window over the game.
    pub key_atlas: String,
    /// Open the build window on its Tree tab when the game's passive tree key is pressed (and close it again).
    pub build_with_tree: bool,
    /// The game's passive skill tree key (P unless changed in the game's options).
    pub key_tree: String,
    /// Play windows (22 Nov): levelling overlay, map tracker, search strings, cheat sheets, notes, and the wiki key.
    /// Empty = no key. A key another program owns is skipped with a warning.
    pub key_level: String,
    pub key_tracker: String,
    pub key_searches: String,
    pub key_sheet: String,
    pub key_notes: String,
    /// The campaign split timer window (27 Nov).
    pub key_splits: String,
    /// The challenge tracker window (10 Dec; no key unless you set one).
    pub key_challenges: String,
    /// "What do I do now?" over the game (22 Dec).
    pub key_next: String,
    pub key_wiki: String,
    /// Read the league mechanic choice under the mouse (Eldritch altar, Expedition remnant, reward screen).
    pub key_read: String,
    /// Price search box (26 Nov): type an item name, see its price. Not Ctrl+F: that is the game's own stash search.
    pub key_find: String,
    /// Brings the editor's own window to the front (26 Nov, he asked for the ` key).
    pub key_editor: String,
    /// Opens the newest live search hit on Lodestone's trade page, scrolled to it (trade helper step 5, 19 Dec).
    pub key_live_hit: String,
    /// PoE 2: fills in the price of the item you put in your shop (23 Dec).
    pub key_shop: String,
    /// PoE 2: the window that reprices a shop tab (23 Dec).
    pub key_shoptab: String,
    /// Voice control: say what the filter should do (23 Dec).
    pub key_voice: String,
    /// Switch the app to PoE 1 or PoE 2 by itself when that game's window comes to the front (7 Dec). On by default.
    pub game_auto: bool,
    /// Safety net (11 Dec): an item you hid by name shows again once it's worth this many chaos (0 = off).
    pub hide_guard_chaos: f64,
    /// 12 Dec: PoE 1's currency for that amount ("chaos" or "divine").
    pub hide_guard_unit: String,
    /// PoE 2's own limit and currency ("exalted" or "divine"): chaos is worth far more there.
    pub hide_guard_poe2: f64,
    pub hide_guard_poe2_unit: String,
    /// PoE 2 "Rares for gold" (17 Dec): one set for every PoE 2 filter, switched on and off from Home or Tiers › Gold.
    /// (Its Alt+G key went on 19 Dec; an old `key_gold` in the settings file is ignored.)
    pub gold_rares: crate::gold_rares::GoldRares,
    /// Trade site links (Buy, Ctrl+D, Resell) open in a tab of Lodestone's own trade page instead of your browser
    /// (19 Dec 2026). On by default; switched on the trade page.
    pub trade_links_here: bool,
    /// Lodestone's trade page: each listing against the gear you wear (or your build's), 19 Dec 2026. On by default;
    /// switched on the trade page.
    pub trade_vs: bool,
    /// Starts his AutoHotkey auto-clicker when Lodestone starts (19 Dec 2026, he asked: "it'd be nice if it launched so
    /// I don't have to go launch it as well"). On by default; does nothing when there's no script (friends without it).
    pub clicker_autostart: bool,
    /// The clicker script; empty = autoclick-all.ahk on the Desktop.
    pub clicker_script: String,
    /// How fast the PoE 2 shop automation moves (Alt+S and the My shop window): 1.0 is normal, higher is
    /// faster, lower is gentler. His "Shop speed" slider (23 Dec 2026). Only the little pauses between our
    /// own moves and clicks change; the game still gets its full time to open each price box, so a faster
    /// setting doesn't make it miss things.
    pub shop_speed: f32,
}

/// A hotkey that types one chat command in game.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct ChatKey {
    pub key: String,
    pub command: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self { key_quick_edit: "F2".into(), key_batch: "F3".into(), key_reload: "F4".into(), key_cycle: "F5".into(),
            cycle_enabled: false, fallback_area_level: 83, claude_api_key: String::new(),
            key_build: "F6".into(), pob_link: String::new(), pob_stage: None, pob_follow: true,
            key_price: "Ctrl+D".into(), map_avoid: None,
            trade_helper: true, thanks_message: "thanks, good luck!".into(), chat_keys: vec![], map_tool: Default::default(), poe2_searches: Default::default(),
            poe_account: String::new(), poesessid: String::new(), leagues: BTreeMap::new(), wealth_tabs: vec![], wealth_min: 10.0, earn_minutes: 3,
            price_compare: true, price_rolls: true, price_instant_all: false, price_buyout_only: true, hide_avoided: false, price_challenges: false, challenges_auto: true, build_with_tree: false, key_tree: "P".into(), key_atlas: "F7".into(),
            key_level: "F8".into(), key_tracker: "F9".into(), key_searches: "F10".into(), key_sheet: "F11".into(), key_notes: String::new(), key_splits: "Alt+T".into(), key_challenges: String::new(), key_next: "Alt+N".into(), key_wiki: "Alt+W".into(), key_read: "Alt+R".into(), key_find: "Alt+F".into(), key_editor: "`".into(), key_live_hit: "Alt+L".into(), key_shop: "Alt+S".into(), key_shoptab: "Alt+P".into(), key_voice: "Alt+V".into(), game_auto: true, hide_guard_chaos: 20.0, hide_guard_unit: "chaos".into(), hide_guard_poe2: 0.1, hide_guard_poe2_unit: "divine".into(),
            gold_rares: Default::default(), trade_links_here: true, trade_vs: true,
            clicker_autostart: true, clicker_script: String::new(), shop_speed: 1.0 }
    }
}

pub fn slug(name: &str) -> String {
    name.to_lowercase().chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect()
}

impl Store {
    pub fn load(path: &Path) -> Self {
        crate::keep::load(path).unwrap_or_default()
    }

    /// Edits older versions saved wrong, put right on load. True when one changed (then save the store; the filter is
    /// rebuilt by the start-up check for filters that aren't what the editor would build now).
    /// - A Diablo 2 sound moved onto named items lost its tier's "Rarity Normal" (`carry::by_items`, fixed 18 Dec for new
    ///   ones), so his "Sound: Heavy Belt" lit up magic Heavy Belts as chance bases (19 Dec: "you can't chance a magic
    ///   item"). A sound edit naming only chance bases, with nothing but the names, gets the chancing tier's conditions.
    pub fn repair_old_edits(&mut self) -> bool {
        const CHANCE: [&str; 2] = ["Heavy Belt", "Utility Belt"];
        let mut changed = false;
        for p in self.profiles.values_mut() {
            for r in p.rules.iter_mut() {
                let Rule::Override { label, conditions, .. } = r else { continue };
                if !label.starts_with("Sound: ") || conditions.is_empty()
                    || !conditions.iter().all(|c| c.trim_start().starts_with("BaseType")) { continue; }
                let names: Vec<String> = conditions.iter().flat_map(|c| crate::filter::quoted_values(c)).collect();
                if names.is_empty() || !names.iter().all(|n| CHANCE.contains(&n.as_str())) { continue; }
                let mut c = vec!["Mirrored False".to_string(), "Corrupted False".into(), "Rarity Normal".into()];
                c.append(conditions);
                *conditions = c;
                changed = true;
            }
        }
        changed
    }

    /// Writes to a temp file then swaps it in, so a crash never leaves a half file.
    pub fn save(&self, path: &Path) -> io::Result<()> {
        crate::keep::save(path, self, true)
    }

    pub fn create(&mut self, name: &str, game: Game, base_file: &str) -> String {
        let id = slug(name);
        self.profiles.insert(id.clone(), Profile {
            id: id.clone(), name: name.into(), game, base_file: base_file.into(),
            output_file: format!("{name}.filter"), parent: None, rules: vec![], prices: None, theme: None, strictness: None, levelling: None, base_picks: None,
        });
        self.active.get_or_insert(id.clone());
        id
    }

    /// The active filter becomes this character's. False when nothing changed (off, no name, or a filter of the other game).
    pub fn remember_char(&mut self, game: Game, name: &str) -> bool {
        if self.char_filters_off || name.is_empty() { return false; }
        let Some(id) = self.active.clone().filter(|id| self.profiles.get(id).is_some_and(|p| p.game == game)) else { return false };
        self.char_filters.insert(char_key(game, name), id.clone()).as_deref() != Some(id.as_str())
    }

    /// You logged in on this character: its filter becomes the active one. Returns that filter's id when it wasn't active
    /// yet. `picked`: you chose a filter since logging in, so that choice is this character's from now on. A character
    /// not seen before keeps the filter that's active.
    pub fn char_login(&mut self, game: Game, name: &str, picked: bool) -> Option<String> {
        if self.char_filters_off || name.is_empty() { return None; }
        let kept = self.char_filters.get(&char_key(game, name)).cloned()
            .filter(|id| self.profiles.get(id).is_some_and(|p| p.game == game));
        match kept {
            Some(id) if !picked => {
                if self.active.as_deref() == Some(id.as_str()) { return None; }
                self.active = Some(id.clone());
                Some(id)
            }
            _ => { self.remember_char(game, name); None }
        }
    }

    /// "Save as new". `inherit` = the copy keeps following the original's edits.
    pub fn fork(&mut self, from: &str, new_name: &str, inherit: bool) -> Option<String> {
        let src = self.profiles.get(from)?.clone();
        let id = slug(new_name);
        let p = Profile {
            id: id.clone(),
            name: new_name.into(),
            output_file: format!("{new_name}.filter"),
            parent: inherit.then(|| from.to_string()),
            rules: if inherit { vec![] } else { src.rules.clone() },
            ..src
        };
        self.profiles.insert(id.clone(), p);
        Some(id)
    }

    /// Saves a look (new, changed or renamed from `old_name`) and gives every edit that uses it the new
    /// lines. Returns the filters whose edits changed, so they can be rebuilt.
    pub fn save_look(&mut self, look: SavedLook, old_name: Option<&str>) -> Result<Vec<String>, String> {
        let name = look.name.trim().to_string();
        if name.is_empty() { return Err("Give the look a name".into()); }
        let old = old_name.map(str::trim).filter(|o| !o.is_empty());
        if self.looks.iter().any(|l| l.name.eq_ignore_ascii_case(&name) && Some(l.name.as_str()) != old) {
            return Err(format!("You already have a look called “{name}”"));
        }
        let look = SavedLook { name: name.clone(), ..look };
        match old.and_then(|o| self.looks.iter().position(|l| l.name == o)) {
            Some(i) => self.looks[i] = look.clone(),
            None => self.looks.push(look.clone()),
        }
        let mut changed = Vec::new();
        for p in self.profiles.values_mut() {
            if let Some(o) = old.filter(|o| *o != name) { rename_look(&mut p.rules, o, &name); }
            if p.rules.iter().any(|r| r.look() == Some(name.as_str())) {
                refresh_look(&mut p.rules, &name, &look.style);
                changed.push(p.id.clone());
            }
        }
        Ok(changed)
    }

    /// Deletes a saved look. Edits that used it keep their colours; they just stop following it.
    pub fn delete_look(&mut self, name: &str) {
        self.looks.retain(|l| l.name != name);
        for p in self.profiles.values_mut() {
            for r in p.rules.iter_mut().filter(|r| r.look() == Some(name)) { r.drop_look(); }
        }
    }

    /// How many edits (in every filter) use this look.
    pub fn look_uses(&self, name: &str) -> usize {
        self.profiles.values().flat_map(|p| &p.rules).filter(|r| r.look() == Some(name)).count()
    }

    pub fn find_look(&self, name: &str) -> Option<&SavedLook> { self.looks.iter().find(|l| l.name == name) }

    /// Parent edits first, then this profile's own, so the child wins.
    pub fn resolved_rules(&self, id: &str) -> Vec<Rule> {
        let mut chain = Vec::new();
        let mut cur = self.profiles.get(id);
        while let Some(p) = cur {
            if chain.len() > 20 { break; }
            chain.push(p);
            cur = p.parent.as_deref().and_then(|pid| self.profiles.get(pid));
        }
        chain.iter().rev().flat_map(|p| p.rules.clone()).collect()
    }
}

/// Rebuilds a profile's filter from its base file plus all edits, backing up
/// the previous output first. Returns warnings to show the user.
pub fn build(store: &Store, id: &str, filter_dir: &Path) -> io::Result<Vec<String>> {
    build_with_prices(store, id, filter_dir, None)
}

/// Rebuild including price tiers, when the profile has them switched on.
pub fn build_with_prices(store: &Store, id: &str, filter_dir: &Path, prices: Option<&PriceFile>) -> io::Result<Vec<String>> {
    let p = store.profiles.get(id)
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "profile not found"))?;
    let (text, warnings) = render_profile(store, id, filter_dir, prices, None)?;

    let out = filter_dir.join(&p.output_file);
    if out.exists() {
        let backups = filter_dir.join("LiveEditorBackups");
        fs::create_dir_all(&backups)?;
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
        fs::copy(&out, backups.join(format!("{}.{stamp}.filter", p.id)))?;
        prune_backups(&backups, &p.id, 30)?;
    }
    let tmp = out.with_extension("tmp");
    fs::write(&tmp, text)?;
    fs::rename(tmp, out)?;
    Ok(warnings)
}

/// Is the file the game loads not what the app would build now? After an update that changes how filters are built the
/// file keeps the old rules until something is saved (24 Nov: the Threads fix was in, his filter still hid them). Only
/// files the app built: one that's missing, or somebody's own under that name, is left alone.
pub fn out_of_date(store: &Store, id: &str, filter_dir: &Path, prices: Option<&PriceFile>) -> bool {
    let Some(p) = store.profiles.get(id) else { return false };
    let Ok(old) = fs::read_to_string(filter_dir.join(&p.output_file)) else { return false };
    if !old.contains(crate::rules::START) { return false; }
    render_profile(store, id, filter_dir, prices, None).is_ok_and(|(new, _)| new != old)
}

/// The finished filter text for a profile, without saving it. `theme`
/// overrides the profile's theme (Some(None) = NeverSink's own colours),
/// which is how a theme is previewed before switching to it.
pub fn render_profile(store: &Store, id: &str, filter_dir: &Path, prices: Option<&PriceFile>,
    theme: Option<Option<&str>>) -> io::Result<(String, Vec<String>)> {
    let p = store.profiles.get(id)
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "profile not found"))?;
    let base = fs::read_to_string(filter_dir.join(&p.base_file))?;
    let nl = if base.contains("\r\n") { "\r\n" } else { "\n" };
    let mut segs = parse_filter(&base);
    let theme_name = match theme { Some(t) => t, None => p.theme.as_deref() };
    let theme = theme_name.and_then(|n| find_theme(n, &store.themes, &builtin_themes()).cloned());
    if let Some(theme) = &theme {
        apply_theme(&mut segs, theme);
    }
    let rules = store.resolved_rules(id);
    let extra = match (&p.prices, prices) {
        (Some(settings), Some(file)) => {
            let mut x = price_blocks(settings, file, nl) + &crate::bases::blocks(settings, file, nl) + &crate::prices::section_hide_blocks(&segs, &settings.section_hide, &settings.section_stack, file, nl);
            if settings.groups.iter().any(|g| g.group == crate::prices::Group::DivinationCards && g.hide_below.is_some()) {
                let mut changed = segs.clone();
                apply_with_extra(&mut changed, &rules, "", nl);
                x += &crate::prices::card_show_blocks(settings, file, &changed, &rules, &|s| if let Some(t) = &theme { apply_theme(s, t) }, nl);
            }
            x
        }
        _ => String::new(),
    };
    // Dust tiers need no prices. After the price tiers, so a unique worth a lot keeps its price look.
    let extra = match &p.prices {
        Some(settings) if p.game == Game::Poe1 => extra + &crate::dust::blocks(&settings.dust, &segs, nl),
        _ => extra,
    };
    let mut warnings = apply_with_extra(&mut segs, &rules, &extra, nl);
    // PoE 2 Rares for gold: at the top, above your own rules too, while it's on (19 Dec: a switch for one job wins).
    if p.game == Game::Poe2 && store.settings.gold_rares.on {
        crate::gold_rares::insert(&mut segs, &store.settings.gold_rares, &poe2_has_base, nl);
    }
    let mut text = render_filter(&segs);
    if p.game == Game::Poe2 {
        text = split_poe2_shields(&text);
        let (t, gone) = drop_gone_poe2_bases(&text);
        if !gone.is_empty() {
            let some = gone.iter().take(3).cloned().collect::<Vec<_>>().join(", ");
            warnings.push(format!("Left out {} item names PoE 2 no longer has (e.g. {some}): your base filter file is older than the game.", gone.len()));
        }
        text = poe2_split_shields(&t);
    }
    Ok((text, warnings))
}

/// PoE 2 1.0 (11 Dec 2026) renamed some item classes; a Class line naming the old one (exactly, with ==, or one that
/// no longer matches anything) stops the game loading the filter. "Shields" became Tower Shields, Crest Shields and
/// Targes; runes and soul cores went from "Socketable" to "Augment" (checked against NeverSink's 1.0.0 filter, 12 Dec);
/// "Expedition Logbooks" and "Jewel" lost / gained an s. Only Class lines change.
fn poe2_split_shields(text: &str) -> String {
    // (old, new, also when matching loosely: the old name no longer matches anything)
    const RENAMES: [(&str, &str, bool); 6] = [
        ("Shields", "Tower Shields\" \"Crest Shields\" \"Targes", true), ("Socketable", "Augment", true), ("Socketables", "Augment", true),
        ("Expedition Logbooks", "Expedition Logbook", false), ("Jewel", "Jewels", false), ("Logbook", "Expedition Logbook", false)];
    if !RENAMES.iter().any(|(o, _, _)| text.contains(&format!("\"{o}\""))) { return text.to_string(); }
    let nl = if text.contains("\r\n") { "\r\n" } else { "\n" };
    text.split(nl).map(|l| {
        let t = l.trim_start().trim_start_matches('#').trim_start();
        if !t.starts_with("Class") { return l.to_string(); }
        let exact = t["Class".len()..].trim_start().starts_with("==");
        let mut out = l.to_string();
        for (o, n, loose) in RENAMES { if exact || loose { out = out.replace(&format!("\"{o}\""), &format!("\"{n}\"")); } }
        out
    }).collect::<Vec<_>>().join(nl)
}

#[cfg(test)]
mod class_rename_tests {
    #[test]
    fn poe2_old_shields_split() {
        let t = "Show\r\n\tClass == \"Boots\" \"Shields\"\r\n\tBaseType \"Shields\"\r\n";
        let out = super::poe2_split_shields(t);
        assert!(out.contains("Class == \"Boots\" \"Tower Shields\" \"Crest Shields\" \"Targes\"\r\n"));
        assert!(out.contains("BaseType \"Shields\""), "only Class lines change");
        let t = "Show\n\tClass == \"Socketable\" \"Jewel\"\nShow\n\tClass \"Jewel\" \"Socketable\"\n";
        let out = super::poe2_split_shields(t);
        assert!(out.contains("Class == \"Augment\" \"Jewels\"\n"), "{out}");
        assert!(out.contains("Class \"Jewel\" \"Augment\"\n"), "a loose \"Jewel\" still matches Jewels: left alone");
    }

    /// His real PoE 2 filters (dev only): after the renames, no exact Class name is one NeverSink's 1.0 filter lacks.
    #[test]
    #[ignore]
    fn his_poe2_filters_1_0() {
        let dir = std::env::var("USERPROFILE").unwrap() + "/Documents/My Games/Path of Exile 2/";
        let known = ["Amulets", "Augment", "Belts", "Body Armours", "Boots", "Bows", "Bucklers", "Charms", "Coin", "Crest Shields", "Crossbows",
            "Daggers", "Expedition Logbook", "Fishing Rods", "Foci", "Gloves", "Helmets", "Incubators", "Instance Local Items", "Jewels",
            "Life Flasks", "Mana Flasks", "Map Fragments", "Omen", "One Hand Maces", "One Hand Swords", "Pinnacle Keys", "Quarterstaves",
            "Quest Items", "Quivers", "Rings", "Sceptres", "Skill Gems", "Spears", "Stackable Currency", "Staves", "Support Gems", "Tablet",
            "Talismans", "Targes", "Tower Shields", "Traps", "Two Hand Maces", "Two Hand Swords", "Vault Keys", "Wands", "Waystones", "Wombgifts"];
        for f in ["Red maps - d2 sounds.filter", "Poe 2 - League Start.filter", "GIGA STRICT.filter"] {
            let out = super::poe2_split_shields(&std::fs::read_to_string(dir.clone() + f).unwrap());
            for l in out.lines().filter(|l| l.trim_start().trim_start_matches('#').trim_start().starts_with("Class ==")) {
                for v in l.split('"').skip(1).step_by(2) { assert!(known.contains(&v), "{f}: {v}"); }
            }
        }
    }
}

fn prune_backups(dir: &Path, id: &str, keep: usize) -> io::Result<()> {
    let mut files: Vec<_> = fs::read_dir(dir)?
        .filter_map(Result::ok)
        .filter(|e| e.file_name().to_string_lossy().starts_with(&format!("{id}.")))
        .collect();
    files.sort_by_key(|e| e.file_name());
    while files.len() > keep {
        fs::remove_file(files.remove(0).path())?;
    }
    Ok(())
}

static POE2_KNOWN: std::sync::RwLock<Option<std::collections::HashSet<String>>> = std::sync::RwLock::new(None);

/// Every item name the newest NeverSink PoE 2 filter(s) use. The app sets this from its downloaded NeverSink files;
/// PoE 2 builds then leave out names the game dropped (see drop_gone_poe2_bases).
pub fn set_poe2_known(names: std::collections::HashSet<String>) { *POE2_KNOWN.write().unwrap() = Some(names); }

/// Does PoE 2 have an item of exactly this name? Yes when the NeverSink list isn't loaded (or is too short to trust).
pub fn poe2_has_base(name: &str) -> bool {
    !poe2_gone(name, true, POE2_KNOWN.read().unwrap().as_ref())
}

/// Is this PoE 2 item name gone from the game? Runes of Aldur renamed or removed lots of bases: no "Expert …" or
/// "Advanced …" base exists any more ("Runeforged …" / "Runemastered …" now, not one to one), Precursor Tablets are
/// "Ritual Tablet" etc., the Distilled emotions and Essence of Torment are gone. A filter that still names one won't load
/// ("line 692: no base types found matching Expert Altar Robe", 7 Dec, his FilterBlade file from 18 Nov). Without the
/// NeverSink list only the Expert/Advanced names count.
fn poe2_gone(v: &str, exact: bool, known: Option<&std::collections::HashSet<String>>) -> bool {
    if v.starts_with("Expert ") || v.starts_with("Advanced ") { return true; }
    match known {
        Some(k) if k.len() > 500 => if exact { !k.contains(v) } else { !k.iter().any(|n| n.contains(v)) },
        _ => false,
    }
}

/// Leaves out PoE 2 item names the game no longer has, so the filter loads. A block left with no names is commented
/// out (it would otherwise show everything). The editor's own section (your edits, price tiers) is left as it is.
/// Returns the text and the names dropped.
pub fn drop_gone_poe2_bases(text: &str) -> (String, Vec<String>) {
    let known = POE2_KNOWN.read().unwrap();
    drop_gone_with(text, known.as_ref())
}

static POE2_CLASSES: std::sync::RwLock<Option<std::collections::HashSet<String>>> = std::sync::RwLock::new(None);

/// Every item class the newest NeverSink PoE 2 filter(s) use (set by the app alongside set_poe2_known).
pub fn set_poe2_classes(names: std::collections::HashSet<String>) { *POE2_CLASSES.write().unwrap() = Some(names); }

/// PoE 2 1.0 ("Conquerors of Wraeclast") goes live 11 Dec 2026, 11:00 PST = 19:00 UTC. From then the game is 1.0 for
/// everyone (it won't connect without the patch).
pub const POE2_1_0_LAUNCH: u64 = 1_797_015_600;

/// The item classes 1.0 split Shields into (patch notes: "Shields have been split into three different item classes:
/// Tower Shields, Crest Shields, and Targes"). Bucklers stay their own class.
pub const POE2_SHIELD_CLASSES: [&str; 3] = ["Tower Shields", "Crest Shields", "Targes"];

fn now_secs() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }

/// Does the game have the 1.0 shield classes yet? Yes once NeverSink's newest filter names one (he follows the game),
/// or once 1.0 has launched. Before that the Early Access game doesn't know them, and naming one breaks the filter.
pub fn poe2_shields_split() -> bool {
    shields_split_with(POE2_CLASSES.read().unwrap().as_ref(), now_secs())
}

fn shields_split_with(known: Option<&std::collections::HashSet<String>>, now: u64) -> bool {
    known.is_some_and(|k| POE2_SHIELD_CLASSES.iter().any(|c| k.contains(*c))) || now >= POE2_1_0_LAUNCH
}

/// PoE 2 1.0: "Shields" in a Class line becomes Tower Shields, Crest Shields and Targes, so NeverSink's older file and
/// FilterBlade exports (`Class == "... Shields ..."`) still load and still catch every shield. The whole file, the
/// editor's own section included (levelling rules name Shields too). Before 1.0 nothing changes.
pub fn split_poe2_shields(text: &str) -> String {
    if !poe2_shields_split() { return text.to_string(); }
    split_shields_in(text)
}

/// The split itself, whatever the date (tests and dev checks).
pub fn split_shields_in(text: &str) -> String {
    let nl = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let lines: Vec<String> = text.split(nl).map(|l| {
        let t = l.trim_start();
        let is_class = t.starts_with("Class") && t["Class".len()..].starts_with([' ', '\t', '=', '"']);
        if !is_class || !l.contains("\"Shields\"") { return l.to_string(); }
        let q = l.find('"').unwrap();
        let mut vals: Vec<&str> = Vec::new();
        for v in l[q..].split('"').enumerate().filter(|(k, _)| k % 2 == 1).map(|(_, v)| v) {
            let add: &[&str] = if v == "Shields" { &POE2_SHIELD_CLASSES } else { &[v][..] };
            for a in add { if !vals.contains(a) { vals.push(a); } }
        }
        let tail = l[q..].rfind('"').map(|e| &l[q + e + 1..]).unwrap_or("");
        format!("{}{}{}", &l[..q], vals.iter().map(|v| format!("\"{v}\"")).collect::<Vec<_>>().join(" "), tail)
    }).collect();
    lines.join(nl)
}

fn drop_gone_with(text: &str, known: Option<&std::collections::HashSet<String>>) -> (String, Vec<String>) {
    let nl = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let mut lines: Vec<String> = text.split(nl).map(str::to_string).collect();
    let is_start = |l: &str| { let t = l.trim_start(); l == t && (t.starts_with("Show") || t.starts_with("Hide") || t.starts_with("Minimal")) };
    let mut dropped: Vec<String> = Vec::new();
    let mut ours = false;
    let mut i = 0;
    while i < lines.len() {
        let l = lines[i].clone();
        if l.starts_with(crate::rules::START) { ours = true; }
        if l.starts_with(crate::rules::END) { ours = false; }
        let t = l.trim_start();
        if ours || !(t.starts_with("BaseType") && l.contains('"')) { i += 1; continue; }
        let exact = t["BaseType".len()..].trim_start().starts_with("==");
        let q = l.find('"').unwrap();
        let vals: Vec<&str> = l[q..].split('"').enumerate().filter(|(k, _)| k % 2 == 1).map(|(_, v)| v).collect();
        let (keep, gone): (Vec<&str>, Vec<&str>) = vals.iter().copied().partition(|v| !poe2_gone(v, exact, known));
        if gone.is_empty() { i += 1; continue; }
        for g in gone { if !dropped.iter().any(|d| d == g) { dropped.push(g.to_string()); } }
        if !keep.is_empty() {
            lines[i] = format!("{}{}", &l[..q], keep.iter().map(|v| format!("\"{v}\"")).collect::<Vec<_>>().join(" "));
            i += 1;
            continue;
        }
        let start = (0..=i).rev().find(|&k| is_start(&lines[k])).unwrap_or(i);
        let mut end = i + 1;
        while end < lines.len() && !is_start(&lines[end]) && !lines[end].trim().is_empty() && !lines[end].starts_with('#') { end += 1; }
        for line in &mut lines[start..end] { if !line.trim_start().starts_with('#') { *line = format!("#{line}"); } }
        i = end;
    }
    (lines.join(nl), dropped)
}

#[cfg(test)]
mod shields_tests {
    use super::*;
    #[test]
    fn shields_split_into_the_1_0_classes() {
        let f = "Show # a\r\n\tClass == \"Bucklers\" \"Shields\" \"Wands\"\r\n\tSetFontSize 40\r\nShow\r\n\tClass \"Shields\" # note\r\n#\tClass == \"Shields\"\r\n\tBaseType == \"Shields\"\r\n";
        let out = split_shields_in(f);
        assert!(out.contains("\tClass == \"Bucklers\" \"Tower Shields\" \"Crest Shields\" \"Targes\" \"Wands\"\r\n"), "{out}");
        assert!(out.contains("\tClass \"Tower Shields\" \"Crest Shields\" \"Targes\" # note\r\n"), "{out}");
        assert!(out.contains("#\tClass == \"Shields\""), "lines switched off don't stop the filter loading: left alone");
        assert!(out.contains("\tBaseType == \"Shields\""), "only Class lines");
        // Already split: nothing doubles up.
        assert_eq!(split_shields_in("\tClass == \"Shields\" \"Targes\""), "\tClass == \"Tower Shields\" \"Crest Shields\" \"Targes\"");
        assert_eq!(split_shields_in("\tClass == \"Wands\"\n"), "\tClass == \"Wands\"\n");
    }
    #[test]
    fn split_waits_for_1_0() {
        let before = POE2_1_0_LAUNCH - 60;
        assert!(!shields_split_with(None, before));
        assert!(shields_split_with(None, POE2_1_0_LAUNCH));
        let old: std::collections::HashSet<String> = ["Shields", "Bucklers"].map(String::from).into();
        assert!(!shields_split_with(Some(&old), before));
        let new: std::collections::HashSet<String> = ["Targes", "Bucklers"].map(String::from).into();
        assert!(shields_split_with(Some(&new), before), "NeverSink's 1.0 file came out before the launch");
    }
}

#[cfg(test)]
mod gone_bases_tests {
    use super::drop_gone_with;
    #[test]
    fn drops_old_names_and_empty_blocks() {
        let f = "#=== LIVE-EDITOR START ===\nShow\n\tBaseType == \"Mine Tablet\"\n#=== LIVE-EDITOR END ===\nShow # a\n\tRarity Normal\n\tBaseType == \"Attuned Wand\" \"Expert Altar Robe\"\n\tSetFontSize 40\n\nShow # b\n\tBaseType == \"Advanced Altar Robe\"\n\tSetFontSize 30\nShow # c\n\tBaseType == \"Chiming Staff\" \"Distilled Ire\"\n\tBaseType \"Precursor\" \"Wand\"\n";
        let (out, n) = drop_gone_with(f, None);
        assert_eq!(n.len(), 2);
        assert!(out.contains("\tBaseType == \"Attuned Wand\"\n"));
        assert!(out.contains("#Show # b\n#\tBaseType == \"Advanced Altar Robe\"\n#\tSetFontSize 30\nShow # c"));
        let mut known: std::collections::HashSet<String> = (0..600).map(|i| format!("x{i}")).collect();
        known.extend(["Attuned Wand", "Chiming Staff"].map(String::from));
        let (out, n) = drop_gone_with(f, Some(&known));
        assert_eq!(n, ["Expert Altar Robe", "Advanced Altar Robe", "Distilled Ire", "Precursor"]);
        assert!(out.contains("\"Mine Tablet\""), "own section untouched");
        assert!(out.contains("\tBaseType == \"Chiming Staff\"\n\tBaseType \"Wand\""));
    }
}

#[cfg(test)]
mod repair_tests {
    use super::*;
    #[test]
    fn old_chance_base_sound_gets_its_conditions_back() {
        let mut s = Store::default();
        let id = s.create("Red maps - Uber - D2", Game::Poe2, "x.filter");
        let sound = |label: &str, cond: &str| Rule::Override { label: label.into(), show: true, conditions: vec![cond.into()],
            actions: vec!["CustomAlertSound \"belt.wav\" 300".into()], off: false, look: None };
        s.profiles.get_mut(&id).unwrap().rules = vec![sound("Sound: Heavy Belt", "BaseType == \"Heavy Belt\""),
            sound("Sound: Soul Core of Azcapa", "BaseType == \"Soul Core of Azcapa\"")];
        assert!(s.repair_old_edits());
        let r = &s.profiles[&id].rules;
        let Rule::Override { conditions, .. } = &r[0] else { panic!() };
        assert_eq!(conditions, &["Mirrored False", "Corrupted False", "Rarity Normal", "BaseType == \"Heavy Belt\""]);
        let Rule::Override { conditions, .. } = &r[1] else { panic!() };
        assert_eq!(conditions, &["BaseType == \"Soul Core of Azcapa\""]);
        // Once is enough.
        assert!(!s.repair_old_edits());
    }
}

#[cfg(test)]
mod char_filter_tests {
    use super::*;

    fn store() -> Store {
        let mut s = Store::default();
        s.create("League Start", Game::Poe2, "a.filter");
        s.create("Uber", Game::Poe2, "a.filter");
        s.create("Old one", Game::Poe1, "a.filter");
        s
    }
    fn pick(s: &mut Store, name: &str) { s.active = s.profiles.values().find(|p| p.name == name).map(|p| p.id.clone()); }
    fn active(s: &Store) -> &str { &s.profiles[s.active.as_ref().unwrap()].name }

    #[test]
    fn each_character_gets_its_filter_back() {
        let mut s = store();
        pick(&mut s, "Uber");
        assert_eq!(s.char_login(Game::Poe2, "Mapper", false), None); // first seen: keeps what's active
        assert_eq!(s.char_login(Game::Poe2, "Newbie", false), None);
        pick(&mut s, "League Start");
        assert!(s.remember_char(Game::Poe2, "Newbie"));
        assert!(!s.remember_char(Game::Poe2, "Newbie")); // nothing new
        assert!(s.char_login(Game::Poe2, "Mapper", false).is_some());
        assert_eq!(active(&s), "Uber");
        assert_eq!(s.char_login(Game::Poe2, "Mapper", false), None); // already on it: no note
        assert!(s.char_login(Game::Poe2, "Newbie", false).is_some());
        assert_eq!(active(&s), "League Start");
    }

    #[test]
    fn a_pick_after_logging_in_wins() {
        let mut s = store();
        pick(&mut s, "Uber");
        s.char_login(Game::Poe2, "Mapper", false);
        pick(&mut s, "League Start");
        assert_eq!(s.char_login(Game::Poe2, "Mapper", true), None);
        assert_eq!(active(&s), "League Start");
        pick(&mut s, "Uber");
        assert!(s.char_login(Game::Poe2, "Mapper", false).is_some());
        assert_eq!(active(&s), "League Start");
    }

    #[test]
    fn deleted_filters_other_game_and_off() {
        let mut s = store();
        pick(&mut s, "Uber");
        s.char_login(Game::Poe2, "Mapper", false);
        let id = s.active.clone().unwrap();
        s.profiles.remove(&id);
        pick(&mut s, "League Start");
        assert_eq!(s.char_login(Game::Poe2, "Mapper", false), None); // its filter is gone: takes the active one
        assert_eq!(s.char_filters[&char_key(Game::Poe2, "Mapper")], s.active.clone().unwrap());
        assert_eq!(s.char_login(Game::Poe1, "Mapper", false), None); // same name in PoE 1: never a PoE 2 filter
        assert!(!s.char_filters.contains_key(&char_key(Game::Poe1, "Mapper")));
        s.char_filters_off = true;
        s.char_filters.insert(char_key(Game::Poe2, "Mapper"), "uber".into());
        assert_eq!(s.char_login(Game::Poe2, "Mapper", false), None);
    }
}
