//! Play helpers that follow the game's log (Client.txt): which zone you're in, the levelling route step you're on,
//! your map runs (time per map, maps per hour, deaths), XP per hour, and short shop/stash search strings.
//!
//! The levelling route, zones and quest rewards come from exile-leveling by HeartofPhos (MIT), rebuilt with
//! `node tools/build_levelling.mjs`. The XP table is the game's own (level 1..100 totals).

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::OnceLock;

// ---------- the game's log ----------

/// One useful line from Client.txt.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum PlayEvent {
    /// `Generating level 83 area "MapWorldsStrand" with seed 3141592`: logged every time a zone loads.
    Area { time: i64, level: u32, id: String, seed: u64 },
    /// `: You have entered Strand.`
    Entered { time: i64, name: String },
    /// `: Bob (Witch) is now level 23`
    Level { time: i64, name: String, class: String, level: u32 },
    /// `: Bob has been slain.`
    Slain { time: i64, name: String },
}

/// "2026/11/18 19:48:01" -> seconds (as if UTC; only differences between lines are used).
pub fn log_time(line: &str) -> Option<i64> {
    let t = line.get(..19)?;
    let b = t.as_bytes();
    if b.get(4) != Some(&b'/') || b.get(10) != Some(&b' ') { return None; }
    let n = |r: std::ops::Range<usize>| t.get(r)?.parse::<i64>().ok();
    let (y, m, d) = (n(0..4)?, n(5..7)?, n(8..10)?);
    let (hh, mm, ss) = (n(11..13)?, n(14..16)?, n(17..19)?);
    // Days from 1970-01-01 (Howard Hinnant's civil-from-days, inverted).
    let y2 = if m <= 2 { y - 1 } else { y };
    let era = if y2 >= 0 { y2 } else { y2 - 399 } / 400;
    let yoe = y2 - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146097 + doe - 719468;
    Some(days * 86400 + hh * 3600 + mm * 60 + ss)
}

/// The game connecting to the login server: character select, or logging back in after a disconnect. The log never
/// says which character you picked (only level-ups name it), so after this line the app asks the site.
pub fn is_login_line(line: &str) -> bool {
    line.contains("login.pathofexile.com") && (line.contains("] Connected to ") || line.contains("] Async connecting to "))
}

/// Reads one Client.txt line.
pub fn parse_line(line: &str) -> Option<PlayEvent> {
    let line = line.trim_end();
    let time = log_time(line).unwrap_or(0);
    if let Some(i) = line.find("Generating level ") {
        let rest = &line[i + "Generating level ".len()..];
        let (lvl, rest) = rest.split_once(" area \"")?;
        let (id, rest) = rest.split_once('"')?;
        let seed = rest.split("with seed ").nth(1).and_then(|s| s.trim().parse().ok()).unwrap_or(0);
        return Some(PlayEvent::Area { time, level: lvl.trim().parse().ok()?, id: id.to_string(), seed });
    }
    // PoE 2 never writes "You have entered": the area's name is on its scene line instead (7 Dec), after a "(null)" one.
    if let Some(i) = line.find("[SCENE] Set Source [") {
        let name = line[i + "[SCENE] Set Source [".len()..].trim_end().trim_end_matches(']').trim();
        if name.is_empty() || name.starts_with('(') { return None; }
        return Some(PlayEvent::Entered { time, name: name.to_string() });
    }
    let body = &line[line.find("] ")? + 2..];
    let msg = body.strip_prefix(": ")?;
    if let Some(name) = msg.strip_prefix("You have entered ") {
        return Some(PlayEvent::Entered { time, name: name.trim_end_matches('.').trim().to_string() });
    }
    if let Some(i) = msg.find(" is now level ") {
        let level = msg[i + " is now level ".len()..].trim().parse().ok()?;
        let who = &msg[..i];
        let open = who.rfind(" (")?;
        return Some(PlayEvent::Level { time, name: who[..open].to_string(), class: who[open + 2..].trim_end_matches(')').to_string(), level });
    }
    if let Some(name) = msg.strip_suffix(" has been slain.") {
        if !name.trim().is_empty() { return Some(PlayEvent::Slain { time, name: name.trim().to_string() }); }
    }
    None
}

/// Areas the map device opens that aren't named "Map…": Originator memories and Venarius
/// ("Synthesis_MapGuardian4" = Rewritten Distant Memory, 23 Nov), conquerors and Sirus, the Maven,
/// breachstones and league bosses, and the Maven's Crucible. Not sub-areas inside a map.
const DEVICE_AREAS: &[&str] = &["Synthesis_Map", "AtlasExilesBoss", "MavenBoss", "BreachBoss", "AbyssLeagueBoss",
    // The Maven's Crucible ("MavenHub"): Maven's invitations and the Destructive Play boss gauntlet open it from the
    // hideout's map device (6 Dec: his Crucible runs and their Orb of Conflict / Maven's Chisel drops went uncounted).
    "MavenHub",
    "AzmeriLeagueBoss", "FaridunLeagueBoss", "ChayulaLeagueTowerBoss",
    // The Simulacrum: "AfflictionTown…" (poedb, 25 Nov). Not in his log yet.
    "AfflictionTown"];

/// Map areas (PoE 1 "MapWorlds…", PoE 2 "Map…", plus [`DEVICE_AREAS`]); not hideouts, towns or the campaign.
pub fn is_map_area(id: &str) -> bool {
    (id.starts_with("Map") && !id.contains("Hideout") && !id.starts_with("MapDevice"))
        || DEVICE_AREAS.iter().any(|p| id.starts_with(p))
}

/// Areas an invitation opens (the Maven's Crucible), as opposed to a map.
pub fn is_invitation_area(id: &str) -> bool { id.starts_with("MavenHub") }

/// The invitation's name from a Ctrl+D check's "name base" text ("Maven's Invitation: The Feared"), if it was one.
pub fn invitation_label(item_names: &str) -> Option<String> {
    let words: Vec<&str> = item_names.split_whitespace().collect();
    // From the word before the last "Invitation" on: a rare one's own name comes first (7 Dec: "Nova Passage Maven's
    // Invitation: The Elderslayers"), and a normal one's name is its base again ("X X").
    let i = words.iter().rposition(|w| w.starts_with("Invitation"))?;
    Some(words[i.saturating_sub(1)..].join(" "))
}

/// Hideouts and towns (the places you go between maps).
pub fn is_rest_area(id: &str) -> bool {
    id.contains("Hideout") || id.ends_with("_town") || (id.contains("Town") && !is_map_area(id)) || id == "HeistHub"
}

// ---------- map runs ----------

/// One map, from first entering it until you start the next one.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct MapRun {
    /// "Strand" (as the game says on entering).
    pub name: String,
    pub area: String,
    pub level: u32,
    pub seed: u64,
    pub start: i64,
    /// When you last came into it (while inside).
    #[serde(default)]
    pub last_enter: i64,
    /// Time spent inside the map (hideout time between portals not counted).
    pub in_map: i64,
    /// When you last left it.
    pub left: i64,
    pub deaths: u32,
    /// Times you came back in through a portal.
    pub portals: u32,
    /// From a Ctrl+D map check just before you ran it: its mods.
    #[serde(default)]
    pub mods: Vec<String>,
    /// About how much your earnings session went up during the run (chaos), when one was running.
    #[serde(default)]
    pub made: Option<f64>,
    /// Earnings session value when the run started (to work out `made`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value_at_start: Option<f64>,
    /// Seconds the timer stood still while the game was paused (Escape menu) or the skill tree was open.
    #[serde(default)]
    pub paused: i64,
    /// What you picked up in it (from your inventory before and after each visit), priced.
    #[serde(default)]
    pub loot: Vec<crate::loot::LootLine>,
    /// Your bags couldn't be read for (part of) it, so its loot is unknown, not nothing.
    #[serde(default)]
    pub loot_missed: bool,
    /// The atlas tree in use when it started (Atlas page id), so loot can be compared per tree.
    #[serde(default)]
    pub atlas: Option<u64>,
    /// What a divine was worth (chaos) when its loot was priced, so old maps' divines don't move with today's price.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub divine: Option<f64>,
}

impl MapRun {
    /// PoE 1 map tier from the area level (68 = tier 1).
    pub fn tier(&self) -> Option<u32> { (self.level >= 68).then(|| self.level - 67) }
    /// Time inside so far (counting the current visit if `inside` and `now` given). Pass `inside` = false while
    /// paused: the visit up to the pause is already counted in `in_map`.
    pub fn time_inside(&self, inside: bool, now: i64) -> i64 {
        self.in_map + if inside && now > self.last_enter { now - self.last_enter } else { 0 }
    }
}

/// Follows the log and keeps your map runs.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MapTracker {
    pub current: Option<MapRun>,
    /// Inside the current map right now.
    pub inside: bool,
    /// Finished runs, newest last (kept to 500).
    pub history: Vec<MapRun>,
    /// Your character's name (from level-up lines), so a party member's death isn't counted as yours.
    pub character: Option<String>,
    /// The timer is stopped (Escape menu or skill tree open) since then.
    #[serde(default)]
    pub paused_since: Option<i64>,
    #[serde(skip)]
    pending: Option<(String, u32, u64, i64)>,
}

/// What the tracker did with a line (the app uses it to attach map mods and earnings).
#[derive(Debug, Clone, PartialEq)]
pub enum MapChange { None, Started, Resumed, Left, Finished(MapRun), Death }

impl MapTracker {
    pub fn on_event(&mut self, ev: &PlayEvent) -> Vec<MapChange> {
        let mut out = vec![];
        match ev {
            PlayEvent::Area { time, level, id, seed } => {
                // A zone loading means no menu is open any more.
                self.set_paused(false, *time);
                self.pending = Some((id.clone(), *level, *seed, *time));
                // Leaving a map shows up as the next zone loading.
                if self.inside && !is_map_area(id) {
                    if let Some(c) = self.current.as_mut() { c.in_map += (time - c.last_enter).max(0); c.left = *time; }
                    self.inside = false;
                    out.push(MapChange::Left);
                }
                if is_map_area(id) {
                    let same = self.current.as_ref().is_some_and(|c| c.area == *id && (c.seed == *seed || *seed == 0 || c.seed == 0));
                    if same {
                        if !self.inside {
                            let c = self.current.as_mut().unwrap();
                            c.last_enter = *time;
                            c.portals += 1;
                            self.inside = true;
                            out.push(MapChange::Resumed);
                        }
                    } else {
                        if let Some(done) = self.finish(*time) { out.push(MapChange::Finished(done)); }
                        self.current = Some(MapRun { area: id.clone(), level: *level, seed: *seed, start: *time, last_enter: *time, left: *time, name: map_name(id), ..Default::default() });
                        self.inside = true;
                        out.push(MapChange::Started);
                    }
                }
            }
            PlayEvent::Entered { name, .. } => {
                // The game's own name for the map ("Strand"), better than the area id.
                // Not over a name the app gave it (an invitation's, from Ctrl+D).
                if let (Some((id, ..)), Some(c)) = (&self.pending, self.current.as_mut()) {
                    let default = c.name.is_empty() || c.name == map_name(&c.area);
                    if self.inside && c.area == *id && !name.is_empty() && default { c.name = name.clone(); }
                }
            }
            PlayEvent::Level { name, .. } => { self.character = Some(name.clone()); }
            PlayEvent::Slain { name, .. } => {
                let mine = self.character.as_ref().map_or(true, |c| c == name);
                if self.inside && mine {
                    if let Some(c) = self.current.as_mut() { c.deaths += 1; out.push(MapChange::Death); }
                }
            }
        }
        if out.is_empty() { out.push(MapChange::None); }
        out
    }

    /// Ends the current run (when the next map starts, or you press Done).
    pub fn finish(&mut self, now: i64) -> Option<MapRun> {
        self.set_paused(false, now);
        let mut c = self.current.take()?;
        if self.inside { c.in_map += (now - c.last_enter).max(0); c.left = now; }
        self.inside = false;
        self.history.push(c.clone());
        if self.history.len() > 500 { let n = self.history.len() - 500; self.history.drain(..n); }
        Some(c)
    }

    /// Stops or restarts the clock (the game paused / a menu covering the game). Only counts while you're inside a
    /// map. Returns true when something changed.
    pub fn set_paused(&mut self, paused: bool, now: i64) -> bool {
        match (paused, self.paused_since) {
            (true, None) if self.inside => {
                let Some(c) = self.current.as_mut() else { return false };
                let now = now.max(c.last_enter);
                c.in_map += now - c.last_enter;
                c.last_enter = now;
                self.paused_since = Some(now);
                true
            }
            (false, Some(since)) => {
                self.paused_since = None;
                if let Some(c) = self.current.as_mut() {
                    let now = now.max(since);
                    c.paused += now - since;
                    // The visit goes on from now (the paused stretch is already banked out of in_map).
                    if self.inside { c.last_enter = now; }
                }
                true
            }
            _ => false,
        }
    }

    /// Seconds inside the current map right now (0 without one), standing still while paused.
    pub fn current_inside(&self, now: i64) -> i64 {
        self.current.as_ref().map(|c| c.time_inside(self.inside && self.paused_since.is_none(), now)).unwrap_or(0)
    }
}

// ---------- is a menu covering the game? ----------

/// Points to sample on the bottom of the game's screen (the life/mana bar, flasks and skill bar frame): the passive tree
/// and the Escape menu cover or darken them. `rect` = the game's drawing area (x, y, width, height) on screen.
pub fn hud_points(rect: (i32, i32, i32, i32)) -> Vec<(i32, i32)> {
    let (x, y, w, h) = rect;
    let mut out = vec![];
    for row in 0..4 {
        let fy = 0.955 + row as f64 * 0.012; // bottom 4.5% of the screen
        for col in 0..28 {
            let fx = 0.14 + col as f64 * (0.72 / 27.0);
            out.push((x + (fx * w as f64) as i32, y + (fy * h as f64) as i32));
        }
    }
    out
}

/// Points in the middle of the screen, where the Escape menu's panel sits.
pub fn centre_points(rect: (i32, i32, i32, i32)) -> Vec<(i32, i32)> {
    let (x, y, w, h) = rect;
    let mut out = vec![];
    for row in 0..10 {
        for col in 0..8 {
            let fx = 0.42 + col as f64 * (0.16 / 7.0);
            let fy = 0.30 + row as f64 * (0.40 / 9.0);
            out.push((x + (fx * w as f64) as i32, y + (fy * h as f64) as i32));
        }
    }
    out
}

/// How many monsters are left, as the game says it: "More than 50 monsters remain", "12 monsters remain", "1 monster
/// remains" (the map info in the top right, or /remaining's answer in the log). `more` = more than `n`.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct MonstersLeft { pub n: u32, pub more: bool }
pub fn monsters_left(line: &str) -> Option<MonstersLeft> {
    let l = line.to_lowercase();
    let i = l.find("monster")?;
    if !l[i..].contains("remain") { return None; }
    // The number right before "monster". Text reading swaps O/0 and l/1, and over a busy background it glues and garbles
    // ("ihansozmonsters"): letters only count as digits when the whole word could be a number.
    let word = l[..i].split_whitespace().last()?.trim_matches(|c: char| !c.is_ascii_alphanumeric());
    let word = if word.chars().all(|c| c.is_ascii_digit() || "oli".contains(c)) { word.replace('o', "0").replace(['l', 'i'], "1") }
        else { word.chars().rev().take_while(|c| c.is_ascii_digit()).collect::<String>().chars().rev().collect() };
    let n: u32 = word.parse().ok()?;
    // It only counts up to 50, so "50 monsters remain" is "More than 50" with its start lost.
    let more = n == 50 || l[..i].contains("than");
    (n <= 50).then_some(MonstersLeft { n: if more { 50 } else { n }, more })
}

/// Reads off the screen settle before they show: "more than 50" at once while nothing lower was seen, a number (or the
/// count going up) after two looks in a row that fit together.
#[derive(Default, Debug, Clone)]
pub struct LeftSettle { last: Option<MonstersLeft>, shown: Option<MonstersLeft> }
impl LeftSettle {
    pub fn reset(&mut self) { *self = Self::default(); }
    /// One look; what to show now, if it says anything.
    pub fn feed(&mut self, m: MonstersLeft) -> Option<MonstersLeft> {
        let before = self.last.replace(m);
        let fits = match before {
            Some(b) => b.more == m.more && m.n <= b.n,
            None => false,
        };
        if fits || (m.more && self.shown.is_none_or(|s| s.more)) || self.shown == Some(m) { self.shown = Some(m); }
        self.shown.filter(|s| *s == m)
    }
}

/// The map info in the top right of the game (area, level, league, monsters left): x, y, w, h.
pub fn info_box(rect: (i32, i32, i32, i32)) -> (i32, i32, i32, i32) {
    let (x, y, w, h) = rect;
    let bw = ((h as f64 * 0.45) as i32).min(w / 2);
    (x + w - bw, y, bw, (h as f64 * 0.24) as i32)
}

/// The game's side panels (stash or merchant tabs on the left, inventory on the right) are 370 wide at 600 tall.
pub fn panel_width(h: i32) -> i32 { (h as f64 * 370.0 / 600.0).round() as i32 }

/// Where a side panel's name ("Stash", "Merchant", "Inventory") is: x, y, w, h.
pub fn panel_title_box(rect: (i32, i32, i32, i32), left: bool) -> (i32, i32, i32, i32) {
    let (x, y, w, h) = rect;
    let pw = panel_width(h);
    (if left { x } else { x + w - pw }, y + h * 25 / 1000, pw, h * 50 / 1000)
}

/// The stash's and merchant tabs' "Highlight Items" search row, for when their name can't be read (the tracker itself
/// may cover it).
pub fn stash_search_box(rect: (i32, i32, i32, i32)) -> (i32, i32, i32, i32) { (rect.0, rect.1 + rect.3 * 795 / 1000, panel_width(rect.3), rect.3 * 50 / 1000) }

/// The Atlas / map device screen's name and "Highlight Maps" row, top middle.
pub fn atlas_title_box(rect: (i32, i32, i32, i32)) -> (i32, i32, i32, i32) {
    let (x, y, w, h) = rect;
    let bw = (h * 67 / 100).min(w);
    (x + (w - bw) / 2, y + h * 25 / 1000, bw, h * 80 / 1000)
}
/// Is the Atlas screen open, from what's read there?
pub fn atlas_open(lines: &[String]) -> bool {
    lines.iter().any(|l| {
        let t: String = l.chars().filter(|c| c.is_ascii_alphabetic()).collect::<String>().to_uppercase();
        t == "ATLAS" || t.contains("HIGHLIGHTMAPS")
    })
}

/// The Ritual window's name and tribute line, and (second box) its buttons at the bottom, for when an item's box covers
/// the top. It sits in the middle, or in the middle of what the inventory leaves.
pub fn ritual_boxes(rect: (i32, i32, i32, i32)) -> [(i32, i32, i32, i32); 2] {
    let (x, y, w, h) = rect;
    let a = (x + (w - panel_width(h)) / 2 - h * 30 / 100).max(x);
    let b = (x + w / 2 + h * 30 / 100).min(x + w);
    [(a, y + h * 100 / 1000, b - a, h * 125 / 1000), (a, y + h * 740 / 1000, b - a, h * 90 / 1000)]
}
/// Is the Ritual window open? `was`: it was a moment ago (then its buttons count too).
pub fn ritual_open(top: &[String], low: &[String], was: bool) -> bool {
    let plain = |l: &String| l.chars().filter(|c| c.is_ascii_alphabetic()).collect::<String>().to_uppercase();
    top.iter().map(plain).any(|t| t == "FAVOURS" || t.contains("TRIBUTEREMAINING"))
        || (was && low.iter().map(plain).any(|t| t.contains("ITEMFILTER") || t.contains("DEFERITEM")))
}

/// Is that panel open, from what its title reads as?
pub fn panel_open(lines: &[String], left: bool) -> bool {
    lines.iter().any(|l| {
        let t: String = l.chars().filter(|c| c.is_ascii_alphabetic()).collect::<String>().to_uppercase();
        if left { t.contains("STASH") || t.contains("MERCHANT") || t.contains("HIGHLIGHTITEMS") } else { t.contains("INVENTORY") || t.contains("COSMETICS") }
    })
}

/// Where the Escape menu sits: its "GAME PAUSED" banner and buttons, in the middle of the upper half. The menu keeps its
/// size by the window's height (his 3840x2160: panel 676 wide, banner at 0.20 of the height, last button at 0.47).
pub fn pause_box(rect: (i32, i32, i32, i32)) -> (i32, i32, i32, i32) {
    let (x, y, w, h) = rect;
    let bw = ((h as f64 * 0.40) as i32).min(w);
    (x + (w - bw) / 2, y + (h as f64 * 0.14) as i32, bw, (h as f64 * 0.42) as i32)
}

/// Is this the Escape menu, as read off the screen? The banner, or two of its buttons (text reading slips a letter now
/// and then, and the banner may be missing where the game can't pause).
pub fn is_pause_menu(lines: &[String]) -> bool {
    let plain = |s: &str| s.chars().filter(|c| c.is_ascii_alphabetic()).collect::<String>().to_uppercase();
    let got: Vec<String> = lines.iter().map(|l| plain(l)).collect();
    let has = |t: &str| got.iter().any(|l| l.contains(t));
    has("GAMEPAUSED") || ["RESUMEGAME", "MICROTRANSACTIONSHOP", "EXITTOLOGIN", "EXITTOCHARACTER", "EXITPATHOFEXILE"].iter().filter(|t| has(t)).count() >= 2
}

/// How bright the bar is next to normal (1 = the same): the Escape menu dims everything, and on a bar that's mostly
/// dark already that changes too few points for `covered` (his: 0.51 of them at half brightness, 24 Nov).
pub fn brightness(normal: &[[u8; 3]], now: &[[u8; 3]]) -> f64 {
    let sum = |v: &[[u8; 3]]| v.iter().flatten().map(|c| *c as f64).sum::<f64>();
    let n = sum(normal);
    if n <= 0.0 || now.is_empty() { 1.0 } else { sum(now) / n }
}

/// Share (0..1) of points whose colour changed clearly between two samples.
pub fn changed_share(a: &[[u8; 3]], b: &[[u8; 3]]) -> f64 {
    let n = a.len().min(b.len());
    if n == 0 { return 0.0; }
    let changed = a.iter().zip(b).filter(|(p, q)| (0..3).any(|i| (p[i] as i32 - q[i] as i32).abs() > 40)).count();
    changed as f64 / n as f64
}

/// What the game looks like with nothing open (and, if set up, with the Escape menu open), saved by "Set up".
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct MenuLook {
    /// The bottom bar with no menu open.
    pub hud: Vec<[u8; 3]>,
    /// The middle of the screen with the Escape menu open (when set up).
    pub esc: Vec<[u8; 3]>,
    /// The game's size when it was set up (a different size needs setting up again).
    pub size: (i32, i32),
}

impl MenuLook {
    /// Is a menu covering the game? `hud`/`centre` = the same points sampled now.
    pub fn covered(&self, hud: &[[u8; 3]], centre: &[[u8; 3]]) -> bool {
        // Most of the bottom bar looks different: the skill tree (or the Escape menu darkening everything) is up.
        // Flask charges and skill cooldowns only ever change a few of the points.
        let bar_gone = !self.hud.is_empty() && changed_share(&self.hud, hud) >= 0.55;
        // The middle matches the Escape menu's panel.
        let esc_up = !self.esc.is_empty() && !centre.is_empty() && changed_share(&self.esc, centre) <= 0.2;
        bar_gone || esc_up
    }

    /// Like `covered`, but a menu also has to hold still: the skill tree and the Escape menu don't move, while play
    /// does. Points that land on the game world instead of the bar (his 4K screen, 23 Nov: Forge of the Phoenix
    /// counted 12 s with 159 s "paused") change every second while you play, so they never stop the clock.
    /// `prev` = the bar sampled a second earlier (empty at first).
    pub fn covered_still(&self, hud: &[[u8; 3]], prev: &[[u8; 3]], centre: &[[u8; 3]]) -> bool {
        let still = prev.is_empty() || changed_share(prev, hud) < 0.15;
        still && self.covered(hud, centre)
    }
}

/// A map that was "paused" for most of the time you were in it: the normal look of the bar was learnt wrong, so it's
/// learnt again on the next map. Alt-tabbed stretches count too, which at worst means learning it again.
pub fn pause_look_suspect(in_map: i64, paused: i64) -> bool {
    paused >= 60 && paused > in_map * 2
}

/// Smooths the once-a-second check: the clock only stops or starts after two readings in a row agree.
#[derive(Debug, Clone, Default)]
pub struct Steady { shown: bool, streak: u32 }

impl Steady {
    /// Feeds one reading; returns Some(new state) when it flips.
    pub fn feed(&mut self, covered: bool) -> Option<bool> {
        if covered == self.shown { self.streak = 0; return None; }
        self.streak += 1;
        if self.streak >= 2 { self.shown = covered; self.streak = 0; return Some(covered); }
        None
    }
    pub fn reset(&mut self) { *self = Steady::default(); }
}

/// What the log says happened after `since` (unix seconds), with its local times turned into unix ones (`offset` = local
/// minus UTC, seconds): the editor was closed or restarting then.
pub fn missed(log: &str, offset: i64, since: i64) -> Vec<PlayEvent> {
    log.lines().filter_map(parse_line).filter_map(|mut ev| {
        let t = match &mut ev {
            PlayEvent::Area { time, .. } | PlayEvent::Entered { time, .. } | PlayEvent::Level { time, .. } | PlayEvent::Slain { time, .. } => time,
        };
        if *t == 0 { return None; }
        *t -= offset;
        (*t > since).then_some(ev)
    }).collect()
}

/// "MapWorldsStrand" -> "Strand", "MapWorldsArachnidTomb" -> "Arachnid Tomb" (until the game names it).
pub fn map_name(id: &str) -> String {
    let core = id.trim_start_matches("MapWorlds").trim_start_matches("Map");
    let mut s = String::new();
    for (i, c) in core.chars().enumerate() {
        if i > 0 && c.is_uppercase() { s.push(' '); }
        if c != '_' { s.push(c); } else { s.push(' '); }
    }
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Summary of recent runs.
#[derive(Debug, Clone, PartialEq, Serialize, Default)]
pub struct MapStats {
    pub runs: usize,
    /// Average seconds inside a map.
    pub avg_inside: i64,
    /// Average seconds a map takes: time inside plus the usual hideout turnaround (breaks left out).
    pub avg_cycle: i64,
    pub per_hour: f64,
    pub deaths: u32,
    /// Average chaos per map, from runs that have it.
    pub avg_made: Option<f64>,
}

/// Your usual time in the hideout between one map and the next when you're mapping steadily (emptying bags, rolling the
/// next map), in seconds. Div an hour counts each map as its time inside plus this, so breaks, alt-tabs and AFK never
/// count against a strategy (26 Nov, he picked it: "I take breaks… sit afk in hideout").
/// `spans`: each map's (start, end) in order. The middle of the gaps under 10 minutes; 90 s until there are 3 of them.
pub fn usual_turnaround(spans: &[(i64, i64)]) -> i64 {
    let mut gaps: Vec<i64> = spans.windows(2).map(|w| w[1].0 - w[0].1).filter(|g| *g > 0 && *g < 600).collect();
    if gaps.len() < 3 { return 90; }
    gaps.sort_unstable();
    gaps[gaps.len() / 2].clamp(20, 300)
}

/// Is the map item you checked (its name and base, "Doom Trail Vaal Temple Map") the area you opened ("Vaal Temple")?
pub fn same_map(item_names: &str, area: &str) -> bool {
    let area = area.trim().to_lowercase();
    !area.is_empty() && item_names.to_lowercase().contains(&area)
}

/// Stats over the runs that started since `since` (0 = all).
pub fn map_stats(runs: &[MapRun], since: i64) -> MapStats {
    let rs: Vec<&MapRun> = runs.iter().filter(|r| r.start >= since).collect();
    if rs.is_empty() { return MapStats::default(); }
    let n = rs.len() as i64;
    let avg_inside = rs.iter().map(|r| r.in_map).sum::<i64>() / n;
    // Cycle: time inside plus the usual hideout turnaround, so breaks and AFK don't lower maps an hour (26 Nov, same
    // rule as div an hour: "We only want to calculate how much ... we actually make in our maps").
    let spans: Vec<(i64, i64)> = rs.iter().map(|r| (r.start, r.left.max(r.start + r.in_map))).collect();
    let avg_cycle = avg_inside + usual_turnaround(&spans);
    let made: Vec<f64> = rs.iter().filter_map(|r| r.made).collect();
    MapStats {
        runs: rs.len(), avg_inside, avg_cycle,
        per_hour: if avg_cycle > 0 { 3600.0 / avg_cycle as f64 } else { 0.0 },
        deaths: rs.iter().map(|r| r.deaths).sum(),
        avg_made: (!made.is_empty()).then(|| made.iter().sum::<f64>() / made.len() as f64),
    }
}

/// Where the play session you're in began, when it began before `now` with maps already run: walks back through the
/// runs while each one ended less than `gap` seconds before the next began (or before now). Returns (start, deaths in
/// those runs). Used when the editor starts mid-session, so the session card counts the maps you'd already done.
pub fn session_start(history: &[MapRun], current: Option<&MapRun>, now: i64, gap: i64) -> Option<(i64, u32)> {
    let mut runs: Vec<&MapRun> = history.iter().collect();
    if let Some(c) = current { if !history.iter().any(|h| h.start == c.start && h.area == c.area) { runs.push(c); } }
    let mut next = now;
    let mut found: Option<(i64, u32)> = None;
    for r in runs.iter().rev() {
        let end = r.left.max(r.start);
        if next - end > gap { break; }
        found = Some((r.start, found.map_or(0, |f| f.1) + r.deaths));
        next = r.start;
    }
    found
}

// ---------- experience ----------

/// Total experience needed for each level (index 0 = level 1).
pub const XP_TABLE: [u64; 100] = [
    0, 525, 1760, 3781, 7184, 12186, 19324, 29377, 43181, 61693,
    85990, 117506, 157384, 207736, 269997, 346462, 439268, 551295, 685171, 843709,
    1030734, 1249629, 1504995, 1800847, 2142652, 2535122, 2984677, 3496798, 4080655, 4742836,
    5490247, 6334393, 7283446, 8384398, 9541110, 10874351, 12361842, 14018289, 15859432, 17905634,
    20171471, 22679999, 25456123, 28517857, 31897771, 35621447, 39721017, 44225461, 49176560, 54607467,
    60565335, 67094245, 74247659, 82075627, 90631041, 99984974, 110197515, 121340161, 133497202, 146749362,
    161191120, 176922628, 194049893, 212684946, 232956711, 255001620, 278952403, 304972236, 333233648, 363906163,
    397194041, 433312945, 472476370, 514937180, 560961898, 610815862, 664824416, 723298169, 786612664, 855129128,
    929261318, 1009443795, 1096169525, 1189918242, 1291270350, 1400795257, 1519130326, 1646943474, 1784977296, 1934009687,
    2094900291, 2268549086, 2455921256, 2658074992, 2876116901, 3111280300, 3364828162, 3638186694, 3932818530, 4250334444,
];

/// Level for a total experience.
pub fn level_of(xp: u64) -> u32 { XP_TABLE.iter().rposition(|&t| xp >= t).map(|i| i as u32 + 1).unwrap_or(1) }

/// (experience still needed for the next level, how far through this level 0..1). None at 100.
pub fn to_next(xp: u64) -> Option<(u64, f64)> {
    let l = level_of(xp) as usize;
    if l >= 100 { return None; }
    let (lo, hi) = (XP_TABLE[l - 1], XP_TABLE[l]);
    Some((hi.saturating_sub(xp), (xp - lo) as f64 / (hi - lo) as f64))
}

/// Experience per hour from (time, total xp) samples over the last `window` seconds.
pub fn xp_per_hour(samples: &[(i64, u64)], window: i64) -> Option<f64> {
    let last = samples.last()?;
    let first = samples.iter().find(|s| s.0 >= last.0 - window)?;
    let secs = last.0 - first.0;
    (secs >= 60 && last.1 >= first.1).then(|| (last.1 - first.1) as f64 * 3600.0 / secs as f64)
}

/// PoE 1's experience penalty for being too far above or below the zone: the share of XP you keep (0..1).
pub fn xp_multiplier(player: u32, area: u32) -> f64 {
    let safe = 3 + player as i64 / 16;
    let diff = ((player as i64 - area as i64).abs() - safe).max(0) as f64;
    if diff == 0.0 { return 1.0; }
    let p = player as f64 + 5.0;
    (p / (p + diff.powf(2.5))).powf(1.5).max(0.01)
}

// ---------- levelling route ----------

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Zone {
    /// Name, act, area level, town.
    pub n: String,
    pub a: u32,
    pub l: u32,
    pub t: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Quest {
    pub name: String,
    pub act: u32,
    pub npc: String,
    /// (gem, classes that can take it; empty = everyone).
    pub rewards: Vec<(String, Vec<String>)>,
    /// (gem, classes, npc) you can buy after the quest.
    pub vendor: Vec<(String, Vec<String>, String)>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Step {
    pub act: u32,
    /// (kind, value): "text", "enter" (area id), "waypoint" (area id, or "" = any), "kill", "quest" (quest id),
    /// "quest_text", "generic", "dir" (degrees), "arena", "logout", "trial", "crafting", "ascend", "portal", "waypoint_get".
    pub parts: Vec<(String, String)>,
    pub subs: Vec<String>,
    /// "LEAGUE_START", "!LEAGUE_START", "BANDIT_KILL"… all must hold.
    #[serde(default)]
    pub cond: Vec<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Route {
    pub credit: String,
    pub areas: HashMap<String, Zone>,
    pub quests: HashMap<String, Quest>,
    pub gems: Vec<String>,
    pub steps: Vec<Step>,
}

pub fn route() -> &'static Route {
    static R: OnceLock<Route> = OnceLock::new();
    R.get_or_init(|| serde_json::from_str(include_str!("../data/levelling.json")).expect("levelling.json"))
}

/// PoE 2's campaign route (from Exile UI's leveling guide, MIT; `node tools/build_levelling_poe2.mjs`). Its area ids are
/// lower case ("g1_4"); the game logs "G1_4", so look them up with `area_key`.
pub fn route_poe2() -> &'static Route {
    static R: OnceLock<Route> = OnceLock::new();
    R.get_or_init(|| serde_json::from_str(include_str!("../data/levelling_poe2.json")).expect("levelling_poe2.json"))
}

pub fn route_for(poe2: bool) -> &'static Route { if poe2 { route_poe2() } else { route() } }

/// The id a route knows an area by (PoE 2's are lower case).
pub fn area_key(poe2: bool, id: &str) -> String { if poe2 { id.to_lowercase() } else { id.to_string() } }

/// Your levelling choices that change the route.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct RouteOptions {
    /// First character of the league: the route grabs extra waypoints and does side areas.
    pub league_start: bool,
    /// "kill" (kill all three, the usual), "alira", "oak", "kraityn".
    pub bandit: String,
    /// Do the Library quest in act 3.
    pub library: bool,
}

impl Default for RouteOptions {
    fn default() -> Self { Self { league_start: false, bandit: "kill".into(), library: false } }
}

impl RouteOptions {
    fn flag(&self, f: &str) -> bool {
        match f {
            "LEAGUE_START" => self.league_start,
            "LIBRARY" => self.library,
            "BANDIT_KILL" => self.bandit == "kill",
            "BANDIT_ALIRA" => self.bandit == "alira",
            "BANDIT_OAK" => self.bandit == "oak",
            "BANDIT_KRAITYN" => self.bandit == "kraityn",
            _ => false,
        }
    }
    pub fn keeps(&self, s: &Step) -> bool {
        s.cond.iter().all(|c| match c.strip_prefix('!') { Some(f) => !self.flag(f), None => self.flag(c) })
    }
}

/// The steps for these options (indexes into `route().steps`).
pub fn steps_for(r: &Route, o: &RouteOptions) -> Vec<usize> {
    (0..r.steps.len()).filter(|&i| o.keeps(&r.steps[i])).collect()
}

/// Does this step take you into `area` (walking in, a waypoint, or logging out to that act's town)?
pub fn step_enters(r: &Route, s: &Step, area: &str) -> bool {
    s.parts.iter().any(|(k, v)| match k.as_str() {
        "enter" | "waypoint" => v == area,
        "logout" => r.areas.get(area).is_some_and(|z| z.t && z.a == s.act),
        _ => false,
    })
}

/// Where you are on the route after entering `area`, given you were at `pos` (an index into `visible`).
/// Looks ahead first (up to 30 steps), then a little behind (you went back); None if the zone isn't nearby.
/// Returns the step after the one that entered the zone.
pub fn advance(r: &Route, visible: &[usize], pos: usize, area: &str) -> Option<usize> {
    let ahead = (pos..visible.len().min(pos + 30)).find(|&p| step_enters(r, &r.steps[visible[p]], area));
    let found = ahead.or_else(|| (pos.saturating_sub(12)..pos).rev().find(|&p| step_enters(r, &r.steps[visible[p]], area)))?;
    Some((found + 1).min(visible.len().saturating_sub(1)))
}

/// Part `i` of a step in plain words (zone ids replaced by their names). The levelling window shows each part in its
/// own colour; `step_text` joins them.
pub fn part_text(r: &Route, s: &Step, i: usize) -> String {
    let (k, v) = &s.parts[i];
    let zone = |id: &str| r.areas.get(id).map(|z| z.n.clone()).unwrap_or_else(|| id.to_string());
    match k.as_str() {
        "enter" => zone(v),
        "waypoint" if v.is_empty() => "Waypoint".into(),
        // "Waypoint to The Grelwood" on its own; "Kill Zicoatl, then waypoint to Jungle Ruins" after other words.
        "waypoint" => {
            let first = s.parts[..i].iter().all(|(k, v)| k == "text" && v.trim().is_empty());
            format!("{} to {}", if first { "Waypoint" } else { "waypoint" }, zone(v))
        }
        "waypoint_get" => "the waypoint".into(),
        "quest" => r.quests.get(v).map(|q| q.name.clone()).unwrap_or_else(|| v.clone()),
        "logout" => "Log out (back to town)".into(),
        "trial" => "the Trial of Ascendancy".into(),
        "crafting" => "the crafting recipe".into(),
        "ascend" => format!("Do the {} Labyrinth", if v.is_empty() { "normal" } else { v }),
        "portal" => (if v == "set" { "a portal" } else { "your portal" }).into(),
        "dir" => {
            let d: i32 = v.parse().unwrap_or(0);
            const N: [&str; 8] = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
            N[(((d % 360 + 360) % 360 + 22) / 45 % 8) as usize].into()
        }
        // "text", "kill", "quest_text", "generic", "arena": already words.
        _ => v.clone(),
    }
}

/// A step written out in plain words.
pub fn step_text(r: &Route, s: &Step) -> String {
    (0..s.parts.len()).map(|i| part_text(r, s, i)).collect::<String>().trim().to_string()
}

/// Quest gems from your build that this quest offers your class: (gem, true = a reward you pick, false = buy after).
pub fn build_rewards(q: &Quest, class: &str, build_gems: &[String]) -> Vec<(String, bool, String)> {
    let wants = |g: &str| build_gems.iter().any(|b| b.eq_ignore_ascii_case(g));
    let ok = |cs: &[String]| cs.is_empty() || cs.iter().any(|c| c.eq_ignore_ascii_case(class));
    let mut out: Vec<(String, bool, String)> = q.rewards.iter().filter(|(g, cs)| wants(g) && ok(cs)).map(|(g, _)| (g.clone(), true, q.npc.clone())).collect();
    for (g, cs, npc) in &q.vendor {
        if wants(g) && ok(cs) && !out.iter().any(|(o, ..)| o == g) { out.push((g.clone(), false, npc.clone())); }
    }
    out
}

// ---------- search strings ----------

/// The game's search boxes take up to 250 characters.
pub const SEARCH_MAX: usize = 250;

fn regex_safe(s: &str) -> String {
    s.chars().filter(|c| !"\"\\".contains(*c)).map(|c| if "^$.|?*+()[]{}".contains(c) { format!("\\{c}") } else { c.to_string() }).collect()
}

/// A short piece of `name` found in no other name of `all` (lowercase), or the whole name.
pub fn short_token(name: &str, all: &[String]) -> String {
    let n = name.to_lowercase();
    let others: Vec<String> = all.iter().map(|a| a.to_lowercase()).filter(|a| *a != n).collect();
    let chars: Vec<char> = n.chars().collect();
    for len in 3..=chars.len() {
        for start in 0..=chars.len() - len {
            let t: String = chars[start..start + len].iter().collect();
            if t.starts_with(' ') || t.ends_with(' ') || t.contains('\'') { continue; }
            if !others.iter().any(|o| o.contains(&t)) { return t; }
        }
    }
    n
}

/// A search for these gems at a vendor: `"arc|flame da|frostbl"`. Returns (string, gems that didn't fit).
pub fn gem_search(want: &[String], all: &[String]) -> (String, Vec<String>) {
    let mut toks: Vec<String> = vec![];
    let mut left = vec![];
    for g in want {
        let t = regex_safe(&short_token(g, all));
        let len = toks.iter().map(|x| x.len() + 1).sum::<usize>() + t.len() + 2;
        if toks.contains(&t) { continue; }
        if len > SEARCH_MAX { left.push(g.clone()); continue; }
        toks.push(t);
    }
    (if toks.is_empty() { String::new() } else { format!("\"{}\"", toks.join("|")) }, left)
}

/// A stash search lighting up these items by name: `"divine orb|tabula rasa"`. Returns (string, how many fit).
pub fn names_search(names: &[String]) -> (String, usize) {
    let mut toks: Vec<String> = vec![];
    for n in names {
        let t = regex_safe(&n.to_lowercase());
        if toks.contains(&t) { continue; }
        if toks.iter().map(|x| x.len() + 1).sum::<usize>() + t.len() + 2 > SEARCH_MAX { break; }
        toks.push(t);
    }
    let fit = toks.len();
    (if toks.is_empty() { String::new() } else { format!("\"{}\"", toks.join("|")) }, fit)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 29 Nov: he went to character select (PeeOhEe to NerfDis); these are the only lines that show it.
    #[test]
    fn spots_logging_in_again() {
        assert!(is_login_line("2026/11/29 17:15:33 206547218 890d9d12 [INFO Client 24312] Connected to mel.login.pathofexile.com in 15ms."));
        assert!(is_login_line("2026/11/29 17:15:33 206547187 890d9dbe [INFO Client 24312] Async connecting to mel.login.pathofexile.com:20486"));
        assert!(!is_login_line("2026/11/29 17:15:37 206551140 ca3a6b79 [INFO Client 24312] Connecting to instance server at 109.200.214.148:6112 "));
        assert!(!is_login_line("2026/11/29 17:15:39 206553203 cffb06be [INFO Client 24312] Bob: Connected to login.pathofexile.com lol"));
    }

    const T: &str = "2026/11/18 19:48:01 1234567 cff94598 [INFO Client 9876]";

    #[test]
    fn map_areas() {
        for id in ["MapWorldsStrand", "Synthesis_MapGuardian4", "Synthesis_MapBoss", "AtlasExilesBoss5", "MavenBoss", "MapAtziri", "AfflictionTown4", "MavenHub"] {
            assert!(is_map_area(id), "{id}");
        }
        for id in ["HideoutSpace", "MapWorldsHideout","2_11_endgame_town", "KalguuranSettlersLeague", "DeepwaterEncounter"] {
            assert!(!is_map_area(id), "{id}");
        }
    }

    #[test]
    fn reads_log_lines() {
        assert_eq!(parse_line(&format!("2026/11/18 19:48:01 1 a [DEBUG Client 9] Generating level 83 area \"MapWorldsStrand\" with seed 31415")),
            Some(PlayEvent::Area { time: log_time("2026/11/18 19:48:01").unwrap(), level: 83, id: "MapWorldsStrand".into(), seed: 31415 }));
        assert!(matches!(parse_line(&format!("{T} : You have entered Strand.")), Some(PlayEvent::Entered { name, .. }) if name == "Strand"));
        // PoE 2's area name line, and the "(null)" one before it.
        assert!(matches!(parse_line("2025/12/29 16:13:38 21136937 7fbd122f [INFO Client 20132] [SCENE] Set Source [Clearfell]"), Some(PlayEvent::Entered { name, .. }) if name == "Clearfell"));
        assert_eq!(parse_line("2025/12/29 16:13:38 21136937 7fbd122f [INFO Client 20132] [SCENE] Set Source [(null)]"), None);
        assert!(matches!(parse_line(&format!("{T} : Bob_Witch (Necromancer) is now level 71")), Some(PlayEvent::Level { name, class, level: 71, .. }) if name == "Bob_Witch" && class == "Necromancer"));
        assert!(matches!(parse_line(&format!("{T} : Bob_Witch has been slain.")), Some(PlayEvent::Slain { name, .. }) if name == "Bob_Witch"));
        assert_eq!(parse_line(&format!("{T} @From Bob: hi")), None);
        assert_eq!(log_time("2026/11/18 19:48:01").unwrap() - log_time("2026/11/18 19:47:00").unwrap(), 61);
        assert_eq!(log_time("2026/03/01 00:00:00").unwrap() - log_time("2026/02/28 00:00:00").unwrap(), 86400);
        assert_eq!(log_time("1970/01/01 00:00:10"), Some(10));
    }

    fn area(t: i64, id: &str, seed: u64) -> PlayEvent { PlayEvent::Area { time: t, level: 80, id: id.into(), seed } }

    #[test]
    fn counts_map_runs() {
        let mut m = MapTracker::default();
        m.on_event(&PlayEvent::Level { time: 0, name: "Me".into(), class: "Witch".into(), level: 90 });
        m.on_event(&area(0, "HideoutFelled", 1));
        m.on_event(&area(10, "MapWorldsStrand", 5));
        m.on_event(&PlayEvent::Entered { time: 10, name: "Strand".into() });
        assert!(m.inside);
        m.on_event(&area(130, "HideoutFelled", 1)); // portal out after 2 min
        assert!(!m.inside);
        m.on_event(&PlayEvent::Slain { time: 140, name: "Friend".into() }); // not in the map, not me
        m.on_event(&area(160, "MapWorldsStrand", 5)); // back in
        m.on_event(&PlayEvent::Slain { time: 170, name: "Me".into() });
        m.on_event(&area(200, "HideoutFelled", 1));
        let ch = m.on_event(&area(260, "MapWorldsBurial_Chambers", 9)); // next map
        assert!(matches!(&ch[0], MapChange::Finished(r) if r.name == "Strand" && r.in_map == 160 && r.portals == 1 && r.deaths == 1));
        assert_eq!(m.current.as_ref().unwrap().name, "Burial Chambers");
        assert_eq!(m.history[0].tier(), Some(13));
        let s = map_stats(&m.history, 0);
        assert_eq!((s.runs, s.avg_inside, s.deaths), (1, 160, 1));
        m.finish(400);
        let s = map_stats(&m.history, 0);
        // 160 s and 140 s inside, plus the 90 s turnaround it assumes before it has 3 gaps to go on.
        assert_eq!(s.avg_cycle, 240);
        assert!((s.per_hour - 15.0).abs() < 0.01);
    }

    #[test]
    fn maven_crucible_is_its_own_run() {
        // His 6 Dec evening: City Square, hideout, the Maven's Crucible from the map device, hideout, the next City Square.
        let entered = |t: i64, n: &str| PlayEvent::Entered { time: t, name: n.into() };
        let mut m = MapTracker::default();
        m.on_event(&area(0, "MapWorldsCitySquare", 2988114590));
        m.on_event(&entered(1, "City Square"));
        m.on_event(&area(41, "HideoutSpace", 1));
        let ch = m.on_event(&area(166, "MavenHub", 2364674234));
        assert!(matches!(&ch[0], MapChange::Finished(r) if r.name == "City Square" && r.in_map == 41));
        assert!(ch.contains(&MapChange::Started));
        m.on_event(&entered(167, "The Maven's Crucible"));
        assert_eq!(m.current.as_ref().unwrap().name, "The Maven's Crucible");
        m.on_event(&area(210, "HideoutSpace", 1));
        assert!(m.on_event(&area(215, "MavenHub", 2364674234)).contains(&MapChange::Resumed)); // back through its portal
        m.on_event(&area(225, "HideoutSpace", 1));
        let ch = m.on_event(&area(310, "MapWorldsCitySquare", 1162801432));
        assert!(matches!(&ch[0], MapChange::Finished(r) if r.area == "MavenHub" && r.in_map == 54 && r.portals == 1));
        assert_eq!(map_stats(&m.history, 0).runs, 2);
        assert!(is_invitation_area("MavenHub") && !is_invitation_area("MavenBoss"));

        // Named after a Ctrl+D'd invitation: the game's "You have entered" doesn't overwrite it.
        let mut m = MapTracker::default();
        m.on_event(&area(0, "MavenHub", 7));
        m.current.as_mut().unwrap().name = invitation_label(" Maven's Invitation: The Feared").unwrap();
        m.on_event(&entered(1, "The Maven's Crucible"));
        assert_eq!(m.current.as_ref().unwrap().name, "Maven's Invitation: The Feared");
        assert_eq!(invitation_label("Maven's Invitation: The Formed Maven's Invitation: The Formed").as_deref(), Some("Maven's Invitation: The Formed"));
        assert_eq!(invitation_label("Doom Trail Vaal Temple Map"), None);
        assert_eq!(invitation_label("Nova Passage Maven's Invitation: The Elderslayers").as_deref(), Some("Maven's Invitation: The Elderslayers"));
    }

    #[test]
    fn map_check_only_for_that_map() {
        assert!(same_map("Doom Trail Vaal Temple Map", "Vaal Temple"));
        assert!(same_map(" Blighted City Square Map", "City Square"));
        assert!(!same_map("Doom Trail Vaal Temple Map", "City Square"));
        assert!(!same_map("Vaal Temple Map", ""));
    }

    #[test]
    fn session_carries_on() {
        // His 22 Nov evening: Colonnade, Cursed Crypt, then the editor restarted, then Park. The session should
        // still count both earlier maps (it said 1 while Today said 2).
        let run = |start: i64, left: i64, deaths: u32| MapRun { start, left, in_map: left - start, deaths, ..Default::default() };
        let hist = vec![run(0, 400, 0), run(10_000, 10_400, 3), run(10_620, 10_860, 0)];
        let cur = run(11_570, 11_720, 0);
        assert_eq!(session_start(&hist, Some(&cur), 11_800, 1800), Some((10_000, 3)));
        // Long after the last map: no session to carry on.
        assert_eq!(session_start(&hist, None, 20_000, 1800), None);
    }

    #[test]
    fn menu_must_hold_still() {
        let normal: Vec<[u8; 3]> = (0..100).map(|i| [i as u8, 50, 50]).collect();
        let look = MenuLook { hud: normal.clone(), ..Default::default() };
        // Playing with points on the moving world: very different from the learnt look, and from a second ago.
        let a: Vec<[u8; 3]> = (0..100).map(|i| [(i * 2) as u8, 200, 10]).collect();
        let b: Vec<[u8; 3]> = (0..100).map(|i| [(i * 2) as u8, 10, 200]).collect();
        assert!(look.covered(&b, &[]), "the old check called this a menu");
        assert!(!look.covered_still(&b, &a, &[]), "moving: not a menu");
        // A real menu: different from the normal bar, and the same as a second ago.
        assert!(look.covered_still(&b, &b, &[]));
        // The normal bar: never a menu.
        assert!(!look.covered_still(&normal, &normal, &[]));
        // His runs: 12 s in, 159 s paused → learn again; a 30 s Escape break in a 3 minute map → keep it.
        assert!(pause_look_suspect(12, 159));
        assert!(!pause_look_suspect(150, 30));
        assert!(!pause_look_suspect(10, 40));
    }

    #[test]
    fn catches_up_after_a_relaunch() {
        // In a map when the editor closed (10:00:00 local = 08:00:00 UTC); left it a minute later, before it was back.
        let z = log_time("2026/11/24 08:00:00").unwrap();
        let l = |t: &str, m: &str| format!("2026/11/24 {t} 1 a [INFO Client 1] {m}\n");
        let area = |t: &str, id: &str, seed: u64| format!("2026/11/24 {t} 1 a [DEBUG Client 1] Generating level 83 area \"{id}\" with seed {seed}\n");
        let log = area("09:55:00", "MapWorldsStrand", 7) + &l("09:55:03", ": You have entered Strand.") + &l("09:59:00", ": Bob has been slain.")
            + &area("10:01:00", "HideoutFelled", 1) + &l("10:01:02", ": You have entered Felled Hideout.");
        let mut m = MapTracker::default();
        for ev in missed(&log, 7200, 0).iter().take(3) { m.on_event(ev); }
        assert!(m.inside && m.current.as_ref().unwrap().deaths == 1);
        let late = missed(&log, 7200, z);
        assert_eq!(late.len(), 2, "the death before it closed isn't counted twice");
        let changes: Vec<MapChange> = late.iter().flat_map(|e| m.on_event(e)).collect();
        assert!(changes.contains(&MapChange::Left) && !m.inside);
        assert_eq!(m.current.as_ref().unwrap().in_map, 360, "09:55 to 10:01");
    }

    #[test]
    fn usual_turnaround_ignores_breaks() {
        // Gaps of 60, 80, 100 s and a 40-minute break: the middle of the short ones.
        let spans = [(0, 300), (360, 660), (740, 1040), (1140, 1440), (3840, 4140)];
        assert_eq!(usual_turnaround(&spans), 80);
        assert_eq!(usual_turnaround(&spans[..2]), 90, "too few maps: the default");
    }

    #[test]
    fn monsters_left_and_panels() {
        let m = |n, more| Some(MonstersLeft { n, more });
        assert_eq!(monsters_left("More than 50 monsters remain"), m(50, true));
        assert_eq!(monsters_left("12 monsters remain."), m(12, false));
        assert_eq!(monsters_left("2026/11/14 14:27:12 219327109 cffb06be [INFO Client 29760] : 1 monster remains."), m(1, false));
        assert_eq!(monsters_left("O monsters remain"), m(0, false));
        // As read live over his map (24 Nov).
        for t in ["50 monsters remain", "than 50 monsters remain", "More ihan 50 monsters remain", "vlovthan50 monsters remain", "o than 50'monsters remain", "coze than-50 monsters remain"] {
            assert_eq!(monsters_left(t), m(50, true), "{t}");
        }
        assert_eq!((monsters_left("More ihansozmonsters remain"), monsters_left("monsters remain")), (None, None));
        // One misread number doesn't show; two looks that fit do.
        let mut s = LeftSettle::default();
        let one = |n, more| MonstersLeft { n, more };
        assert_eq!(s.feed(one(50, true)), m(50, true));
        assert_eq!(s.feed(one(5, false)), None);
        assert_eq!(s.feed(one(50, true)), m(50, true));
        assert_eq!((s.feed(one(41, false)), s.feed(one(38, false))), (None, m(38, false)));
        assert_eq!((s.feed(one(0, false)), s.feed(one(37, false))), (m(0, false), None), "going up needs a second look");
        assert_eq!(s.feed(one(37, false)), m(37, false));
        assert_eq!(monsters_left("Monster Level: 83"), None);
        assert_eq!(monsters_left("3472 additional monsters remain"), None);
        let l = |s: &str| vec![s.to_string()];
        assert!(atlas_open(&l("ATLAS")) && atlas_open(&l("Highlight Maps Type keywords here...")) && !atlas_open(&l("Atlas Thread")) && !atlas_open(&l("Highlight Items")));
        let (x, y, w, h) = atlas_title_box((0, 0, 3840, 2160));
        assert!(x < 1500 && x + w > 2350 && y < 85 && y + h > 205, "{x} {y} {w} {h}");
        // His Ritual window: name at about (1250, 277), tribute at (1190, 429), "Apply Item Filter" at (1840, 1734).
        let [t, b] = ritual_boxes((0, 0, 3840, 2160));
        assert!(t.0 < 900 && t.0 + t.2 > 1650 && t.1 < 240 && t.1 + t.3 > 460 && b.1 < 1630 && b.1 + b.3 > 1760 && b.0 + b.2 > 2000, "{t:?} {b:?}");
        assert!(ritual_open(&l("FAVOURS*"), &[], false) && ritual_open(&l("27,127 TRIBUTE REMAINING"), &[], false));
        assert!(ritual_open(&l("The House"), &l("4 ITEM FILTER"), true) && !ritual_open(&[], &l("4 ITEM FILTER"), false) && !ritual_open(&l("Cost: 2,305x Tribute"), &[], true));
        assert!(panel_open(&l("Highlight Items Type keywords here..."), true));
        assert!(panel_open(&l("MERCHANT"), true) && !panel_open(&l("MERCHANT"), false), "his merchant tabs, 25 Nov");
        assert!(panel_open(&l("STASH"), true) && panel_open(&l("Inventory Cosmetics"), false));
        assert!(!panel_open(&l("City Square"), false) && !panel_open(&l("Inventory"), true));
        // His 3840x2160: the names sit at about (653, 109) and (3177, 109).
        for (left, px) in [(true, 653), (false, 3177)] {
            let (x, y, w, h) = panel_title_box((0, 0, 3840, 2160), left);
            assert!(x < px - 200 && px + 200 < x + w && y < 85 && y + h > 135);
        }
    }

    #[test]
    fn reads_the_escape_menu() {
        let l = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        // As Windows read his own screenshot, 24 Nov.
        assert!(is_pause_menu(&l(&["GAME PAUSED", "RESUME GAME", "OPTIONS", "MICROTRANSACTION SHOP", "EXIT TO LOG IN SCREEN"])));
        assert!(is_pause_menu(&l(&["GANE PAUSFD", "RESUME GAME", "0PTIONS", "EXIT TO LOG IN SCREEN"])), "a misread banner");
        assert!(!is_pause_menu(&l(&["2x Incursion Thread", "Resume Game of Life", "Options"])));
        assert!(!is_pause_menu(&[]));
        // 4K and ultrawide: the box is in the middle and takes in the banner and the buttons.
        let (x, y, w, h) = pause_box((0, 0, 3840, 2160));
        assert!(x < 1569 && x + w > 2245 && y < 400 && y + h > 1030, "{x} {y} {w} {h}");
        let (x, _, w, _) = pause_box((0, 0, 3440, 1440));
        assert_eq!(x + w / 2, 1720);
        // A dark bar at half brightness: too few points change for the old check, the brightness shows it.
        let bar = vec![[60, 60, 60]; 60].into_iter().chain(vec![[200, 180, 160]; 50]).collect::<Vec<[u8; 3]>>();
        let dim: Vec<[u8; 3]> = bar.iter().map(|c| c.map(|v| v / 2)).collect();
        assert!(changed_share(&bar, &dim) < 0.55 && brightness(&bar, &dim) < 0.6 && brightness(&bar, &bar) == 1.0);
    }

    #[test]
    fn pauses_in_menus() {
        let mut m = MapTracker::default();
        m.on_event(&area(0, "MapWorldsStrand", 5));
        assert_eq!(m.current_inside(100), 100);
        assert!(m.set_paused(true, 100)); // Escape menu at 1:40
        assert!(!m.set_paused(true, 120)); // still open
        assert_eq!(m.current_inside(160), 100); // clock stands still
        assert!(m.set_paused(false, 160));
        assert_eq!(m.current_inside(200), 140);
        // Paused, then portal out: the hideout load ends the pause and the visit.
        m.set_paused(true, 200);
        m.on_event(&area(230, "HideoutFelled", 1));
        assert!(!m.inside && m.paused_since.is_none());
        assert_eq!(m.current.as_ref().unwrap().in_map, 140);
        assert_eq!(m.current.as_ref().unwrap().paused, 90);
        // Not in a map: nothing to pause.
        assert!(!m.set_paused(true, 240));
        m.on_event(&area(250, "MapWorldsStrand", 5));
        m.set_paused(true, 300);
        let done = m.finish(400).unwrap();
        assert_eq!((done.in_map, done.paused), (190, 190));
    }

    #[test]
    fn spots_menus() {
        let rect = (0, 0, 1920, 1080);
        let hp = hud_points(rect);
        assert_eq!(hp.len(), 112);
        assert!(hp.iter().all(|p| p.1 >= 1030 && p.1 < 1080 && p.0 > 260 && p.0 < 1660));
        assert!(centre_points(rect).iter().all(|p| p.0 > 800 && p.0 < 1120));
        let bar: Vec<[u8; 3]> = (0..112).map(|i| [(i * 2) as u8, 60, 90]).collect();
        let look = MenuLook { hud: bar.clone(), esc: vec![], size: (1920, 1080) };
        // A few flasks / cooldowns changed: still playing.
        let mut busy = bar.clone();
        for p in busy.iter_mut().take(20) { *p = [250, 250, 250]; }
        assert!(!look.covered(&busy, &[]));
        // Everything darkened (Escape menu) or replaced (skill tree): covered.
        let dark: Vec<[u8; 3]> = bar.iter().map(|p| [p[0] / 3, p[1] / 3, p[2] / 3]).collect();
        assert!(look.covered(&dark, &[]));
        let tree: Vec<[u8; 3]> = (0..112).map(|_| [10, 10, 10]).collect();
        assert!(look.covered(&tree, &[]));
        // The Escape panel in the middle, set up: seen even if the bar didn't change.
        let panel: Vec<[u8; 3]> = (0..80).map(|i| [40 + (i % 7) as u8 * 20, 30, 20]).collect();
        let look = MenuLook { esc: panel.clone(), ..look };
        assert!(look.covered(&bar, &panel));
        let world: Vec<[u8; 3]> = (0..80).map(|i| [200, (i * 3) as u8, 100]).collect();
        assert!(!look.covered(&bar, &world));
        // Two readings in a row before the clock stops or starts.
        let mut s = Steady::default();
        assert_eq!(s.feed(true), None);
        assert_eq!(s.feed(true), Some(true));
        assert_eq!(s.feed(true), None);
        assert_eq!(s.feed(false), None);
        assert_eq!(s.feed(true), None); // a blip doesn't count
        assert_eq!(s.feed(false), None);
        assert_eq!(s.feed(false), Some(false));
    }

    #[test]
    fn experience() {
        assert_eq!(level_of(0), 1);
        assert_eq!(level_of(525), 2);
        assert_eq!(level_of(4_250_334_444), 100);
        assert_eq!(to_next(4_250_334_444), None);
        let (left, frac) = to_next(1000).unwrap();
        assert_eq!(left, 760);
        assert!(frac > 0.38 && frac < 0.39);
        assert_eq!(xp_per_hour(&[(0, 0), (1800, 1_000_000)], 3600), Some(2_000_000.0));
        assert_eq!(xp_per_hour(&[(0, 0), (30, 10)], 3600), None);
        assert_eq!(xp_multiplier(20, 20), 1.0);
        assert_eq!(xp_multiplier(20, 24), 1.0);
        assert!(xp_multiplier(20, 30) < 0.5);
    }

    #[test]
    fn route_follows_zones() {
        let r = route();
        assert!(r.steps.len() > 300);
        let o = RouteOptions::default();
        let vis = steps_for(r, &o);
        assert!(vis.len() < r.steps.len()); // league-start-only steps are left out
        // Entering The Coast moves you past "➞ The Coast".
        let p = advance(r, &vis, 0, "1_1_2").unwrap();
        assert!(step_text(r, &r.steps[vis[p - 1]]).contains("The Coast"));
        // Mud Flats next.
        let p2 = advance(r, &vis, p, "1_1_3").unwrap();
        assert!(p2 > p);
        // A zone nowhere near: stay put.
        assert_eq!(advance(r, &vis, p2, "1_10_1"), None);
        assert!(step_text(r, &r.steps[0]).contains("Hillock"));
    }

    #[test]
    fn poe2_route_follows_zones() {
        let r = route_poe2();
        assert!(r.steps.len() > 200);
        let vis = steps_for(r, &RouteOptions::default());
        let p = advance(r, &vis, 0, &area_key(true, "G1_2")).expect("Clearfell");
        assert!(p > 0);
        assert!(r.areas.contains_key("g1_town"));
    }

    /// 17 Dec: his F8 window in Clearfell read "renly: skill gem · enter Clearfell", "optional: league: ?? / trans · skill
    /// gem in checkpoint camp", "optional: skill gem arena:devourer in Mud Burrow", "kill checkpoint beira · enter
    /// Grelwood": Exile UI's guide markup half turned into words. `tools/build_levelling_poe2.mjs` now writes it out.
    #[test]
    fn poe2_act1_reads_as_plain_english() {
        let r = route_poe2();
        let act1: Vec<String> = r.steps.iter().filter(|s| s.act == 1).map(|s| step_text(r, s)).collect();
        for want in [
            "Kill the Bloated Miller",
            "Talk to Renly for a skill gem, then enter Clearfell",
            "Optional: Orb of Transmutation from the league mechanic · skill gem in the campfire",
            "Optional: skill gem from the Devourer in Mud Burrow",
            "Kill Beira, then enter The Grelwood",
            "Optional: Orb of Transmutation from the league mechanic · skill gem from the Bramble boss (tanky)",
            "Optional: flasks and a support gem in the witch's hut",
            // It said "waypoint to Waypoint to The Grelwood": the window adds "Waypoint to" itself.
            "Waypoint to The Grelwood",
            "Use a checkpoint to travel to The Grim Tangle",
            "Talk to Una about the Hooded One",
            "Optional: skill gem from the league mechanic · support gem from the Rotten Druid",
            "Kill Asinia for the key piece",
            "Clear the boss ritual for the skull",
            "Find and kill the Executioner",
        ] {
            assert!(act1.iter().any(|t| t == want), "no step reads {want:?}; act 1 is:\n{}", act1.join("\n"));
        }
        // Bosses are their own (red) part, the zone it takes you to is the last.
        let beira = r.steps.iter().find(|s| step_text(r, s) == "Kill Beira, then enter The Grelwood").unwrap();
        assert_eq!(beira.parts, [("text", "Kill "), ("kill", "Beira"), ("text", ", then enter "), ("enter", "g1_4")].map(|(k, v)| (k.to_string(), v.to_string())));
        let renly = r.steps.iter().find(|s| step_text(r, s).starts_with("Talk to Renly for a skill gem")).unwrap();
        assert!(step_enters(r, renly, "g1_2"));
        // A waypoint after other words is "then waypoint to …", not "then Waypoint to …".
        let all: Vec<String> = r.steps.iter().map(|s| step_text(r, s)).collect();
        assert!(all.iter().any(|t| t == "Kill Zicoatl, then waypoint to Jungle Ruins"), "{}", all.join("\n"));
    }

    /// Every PoE 2 step and hint, all six acts: no guide markup or placeholders left, each starts with a capital.
    #[test]
    fn poe2_route_reads_as_plain_english() {
        let r = route_poe2();
        assert_eq!(r.steps.iter().map(|s| s.act).max(), Some(6), "Exile UI's guide covers Acts 1-6");
        let bad = ["??", "(img", "(color", "(quest", "(hint", "arena:", "areaid", ";;", "<", ">", "_", "||", "  ", " ,", " :",
            "checkpoint -travel", "Waypoint to Waypoint", "waypoint to Waypoint", "league:", " the the ", "Talk to talk", "..."];
        let mut problems = vec![];
        for (i, s) in r.steps.iter().enumerate() {
            let text = step_text(r, s);
            for t in std::iter::once(&text).chain(&s.subs) {
                if let Some(b) = bad.iter().find(|b| t.contains(*b)) { problems.push(format!("step {i}: {t:?} has {b:?}")); }
                if t.chars().any(|c| ('\u{E000}'..='\u{F8FF}').contains(&c) || c.is_control()) { problems.push(format!("step {i}: {t:?} has a marker left in")); }
                if !t.starts_with(|c: char| c.is_uppercase() || c.is_ascii_digit()) { problems.push(format!("step {i}: {t:?} starts in lower case")); }
            }
            for (k, v) in &s.parts {
                if (k == "enter" || k == "waypoint") && !r.areas.contains_key(v) { problems.push(format!("step {i}: unknown zone {v}")); }
            }
            if text.is_empty() { problems.push(format!("step {i} is empty")); }
        }
        // Zone names are written out in full ("Manor Ramparts", not the guide's "manor ramp.").
        for (id, z) in &r.areas {
            if z.n.ends_with('.') { problems.push(format!("zone {id} is shortened: {}", z.n)); }
        }
        assert!(problems.is_empty(), "{}", problems.join("\n"));
    }

    #[test]
    fn quest_rewards_for_your_build() {
        let q = &route().quests["a1q1"];
        let got = build_rewards(q, "Witch", &["Freezing Pulse".into(), "Cleave".into()]);
        assert_eq!(got.first().map(|g| (g.0.as_str(), g.1)), Some(("Freezing Pulse", true)));
        assert!(build_rewards(q, "Marauder", &["Freezing Pulse".into()]).iter().all(|g| !g.1));
    }

    #[test]
    fn search_strings() {
        let all: Vec<String> = ["Fireball", "Vaal Fireball", "Frostblink", "Frost Bomb", "Arc", "Arcane Surge Support"].iter().map(|s| s.to_string()).collect();
        let t = short_token("Frostblink", &all);
        assert!(t.len() <= 4 && "frostblink".contains(&t), "{t}");
        assert_eq!(short_token("Arc", &all), "arc"); // inside "Arcane", nothing shorter: whole name
        let (s, left) = gem_search(&["Frostblink".into(), "Frost Bomb".into()], &all);
        assert!(s.starts_with('"') && s.contains('|') && left.is_empty(), "{s}");
        let (s, n) = names_search(&["Divine Orb".into(), "Tabula Rasa".into()]);
        assert_eq!((s.as_str(), n), ("\"divine orb|tabula rasa\"", 2));
        let many: Vec<String> = (0..60).map(|i| format!("Some Long Item Name {i}")).collect();
        let (s, n) = names_search(&many);
        assert!(s.len() <= SEARCH_MAX && n < 60);
    }
}

#[cfg(test)]
mod real_gems {
    #[test]
    fn a_typical_build_fits() {
        let want: Vec<String> = ["Frostblink", "Arcane Surge Support", "Ball Lightning", "Flame Dash", "Fireball", "Added Lightning Damage Support", "Orb of Storms", "Clarity"].iter().map(|s| s.to_string()).collect();
        let (s, left) = super::gem_search(&want, &super::route().gems);
        assert!(left.is_empty() && s.len() < 80, "{s}");
    }
}

// ---------- chat commands (24 Nov) ----------

/// A command you typed in game chat: "!next" in local / party / guild chat, or whispered to yourself
/// ("@YourName !next", which nobody else sees). Only your own lines count (`me` = your character's name).
/// Returns the command without the "!" ("next", "filter strict").
pub fn chat_command(line: &str, me: &str) -> Option<String> {
    if me.is_empty() { return None; }
    let body = &line.trim_end()[line.find("] ")? + 2..];
    let (who, msg) = if let Some(rest) = body.strip_prefix("@To ") {
        rest.split_once(": ")?
    } else {
        if body.starts_with(": ") || body.starts_with("@From ") { return None; }
        let (who, msg) = body.split_once(": ")?;
        (who.trim_start_matches(['#', '%', '&', '$']), msg)
    };
    // "<GUILD> Name" -> "Name".
    let who = match who.strip_prefix('<') { Some(r) => r.split_once("> ").map(|x| x.1).unwrap_or(r), None => who };
    if who.trim() != me { return None; }
    let cmd = msg.trim().strip_prefix('!')?.trim();
    (!cmd.is_empty()).then(|| cmd.to_lowercase())
}

#[cfg(test)]
mod chat_tests {
    use super::chat_command;
    const T: &str = "2026/11/24 19:48:01 1 a [INFO Client 9]";
    #[test]
    fn own_commands_only() {
        assert_eq!(chat_command(&format!("{T} Bob_Witch: !next"), "Bob_Witch").as_deref(), Some("next"));
        assert_eq!(chat_command(&format!("{T} %<GLD> Bob_Witch: !filter Strict"), "Bob_Witch").as_deref(), Some("filter strict"));
        assert_eq!(chat_command(&format!("{T} @To Bob_Witch: !done"), "Bob_Witch").as_deref(), Some("done"));
        assert_eq!(chat_command(&format!("{T} @From Bob_Witch: !done"), "Bob_Witch"), None);
        assert_eq!(chat_command(&format!("{T} Someone: !next"), "Bob_Witch"), None);
        assert_eq!(chat_command(&format!("{T} Bob_Witch: hello"), "Bob_Witch"), None);
        assert_eq!(chat_command(&format!("{T} : Bob_Witch has joined the area."), "Bob_Witch"), None);
        assert_eq!(chat_command(&format!("{T} Bob_Witch: !next"), ""), None);
    }
}
