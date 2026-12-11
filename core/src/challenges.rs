//! League challenges (10 Dec 2026, GROBBS: "see what we've got left, which maps and mods to combine to get as many
//! challenges done as efficiently as possible"). The list is `data/challenges_poe1.json` (3.30 Covens, from poedb).
//!
//! Where progress comes from, strongest first: your own ticks, the challenge page on pathofexile.com (read in the
//! editor's own browser window, see `challenges_app.rs`), and the map tracker (maps you've run).
//! `plan` works out the map runs that move the most unfinished challenges at once; `map_hits` says what one map
//! counts for (the Ctrl+D map check).

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

const DATA: &str = include_str!("../data/challenges_poe1.json");
const DATA_POE2: &str = include_str!("../data/challenges_poe2.json");

#[derive(Clone, Copy, PartialEq, Eq, Deserialize, Serialize, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Mode { Each, Any, Total }

#[derive(Clone, Debug, Serialize)]
pub struct Step {
    pub name: String,
    /// How many times it takes (None: once).
    pub times: Option<u32>,
}

impl<'de> Deserialize<'de> for Step {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Raw { Name(String), Times(String, u32) }
        Ok(match Raw::deserialize(d)? {
            Raw::Name(name) => Step { name, times: None },
            Raw::Times(name, n) => Step { name, times: Some(n) },
        })
    }
}

#[derive(Clone, Debug, Deserialize)]
pub struct Challenge {
    pub name: String,
    pub mode: Mode,
    pub need: u32,
    pub desc: String,
    #[serde(default)]
    pub unit: Option<String>,
    #[serde(default)]
    pub steps: Vec<Step>,
    /// Tips from Viron's challenge guide (the Google Doc he writes every league).
    #[serde(default)]
    pub guide: Option<Guide>,
}

#[derive(Debug, Clone, Deserialize, Serialize, Default)]
#[serde(default)]
pub struct Guide {
    /// Shortest, Short, Normal, Long, Longest.
    pub rating: Option<String>,
    /// Skippable if you're going for 36/40 (the guide's "(40/40)" tag).
    pub skip36: bool,
    pub tips: Vec<String>,
    /// Step name -> a tip for that step.
    pub step_tips: BTreeMap<String, String>,
    /// For "any N of" challenges: the guide's easiest picks.
    pub easiest: Vec<String>,
}

#[derive(Debug, Deserialize, Default)]
#[serde(default)]
pub struct Data {
    /// Higher wins: the app swaps in a newer list from GitHub (main branch) without a release.
    pub version: u32,
    pub league: String,
    /// When the league starts, for a list that isn't out yet ("11 Dec 2026, 19:00 UTC").
    pub starts: Option<String>,
    pub rewards: Vec<(u32, String)>,
    pub challenges: Vec<Challenge>,
    pub atlas_maps: Vec<String>,
    pub atlas_tiers: Vec<u32>,
}

/// The built-in list for a game (the app may swap in a newer one, see `set_data`).
pub fn builtin(poe2: bool) -> &'static str { if poe2 { DATA_POE2 } else { DATA } }

/// Reads a challenge list (the built-in file or a newer one from GitHub).
pub fn parse(json: &str) -> Result<Data, String> {
    let mut d: Data = serde_json::from_str(json).map_err(|e| e.to_string())?;
    // "Complete every map": its steps are the 100 maps, so the ones left can be listed.
    if let Some(c) = d.challenges.iter_mut().find(|c| c.name == INTREPID) {
        if !d.atlas_maps.is_empty() { c.steps = d.atlas_maps.iter().map(|m| Step { name: m.clone(), times: None }).collect(); }
    }
    Ok(d)
}

static CURRENT: std::sync::RwLock<Option<std::sync::Arc<Data>>> = std::sync::RwLock::new(None);

/// Use this list from now on (the active game's; the app sets it when the game changes).
pub fn set_data(d: Data) { *CURRENT.write().unwrap() = Some(std::sync::Arc::new(d)); }

/// The challenge list in use (PoE 1's built-in one until the app sets another).
pub fn data() -> std::sync::Arc<Data> {
    if let Some(d) = CURRENT.read().unwrap().clone() { return d; }
    let d = std::sync::Arc::new(parse(DATA).expect("challenges_poe1.json"));
    *CURRENT.write().unwrap() = Some(d.clone());
    d
}

pub const INTREPID: &str = "Intrepid Investigator";
const FORETOLD: &str = "Foretold Foes";
const SIGIL: &str = "Sigil Slayer";
const TANGLED: &str = "Tangled Threads";
const ADVENTURE: &str = "Atlas Adventure";
const ZANA: &str = "Zana's Zealotry";
const BRANDING: &str = "Brilliant Branding";
const OMENS: &str = "Overpowering Omens";
const WOVEN: &str = "Woven Wonders";
const GRAND: &str = "Grand Goal Grind";
const OTHERWORLDLY: &str = "Otherworldly Obstructions";
pub const NESTS: &str = "Nightmarish Nests";
pub const UNIQUES: &str = "Unequaled Uniques";
const AUTHORITIES: &str = "Atlas Authorities";
const WITCH: &str = "Witch's Wishes";

/// What pathofexile.com's challenge page says (the last read).
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Progress {
    /// Challenges it shows as complete.
    pub done: BTreeSet<String>,
    /// Challenge -> its steps shown as done.
    pub steps: BTreeMap<String, BTreeSet<String>>,
    /// "Challenge" or "Challenge|Step" -> how far ("12" of 50).
    pub counts: BTreeMap<String, u32>,
    /// How many the page says are done in all ("23" of 40), when it says.
    pub total: Option<u32>,
    /// Unix seconds.
    pub read_at: Option<i64>,
    /// Challenge -> the game's own wording of what it needs (from the page).
    pub descs: BTreeMap<String, String>,
}

/// One block the page script found: a challenge's title, whether it looked complete, a count, and its sub-items.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
pub struct SiteBlock {
    pub t: String,
    pub d: Option<bool>,
    pub p: Option<String>,
    /// [text, done?, "count/of" or ""]
    pub s: Vec<(String, Option<bool>, String)>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
pub struct SitePage {
    pub blocks: Vec<SiteBlock>,
    /// "23/40" from the page's header, if found.
    pub total: Option<String>,
}

fn words(s: &str) -> Vec<String> {
    s.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|w| w.len() >= 3 || w.chars().all(|c| c.is_ascii_digit()) && !w.is_empty())
        .map(|w| w.to_string()).collect()
}
fn squash(s: &str) -> String { s.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect() }

/// How well `name` (ours) fits `text` (the page's): the share of our words found in theirs.
fn fit(name: &str, text: &str) -> (f64, usize) {
    let ours = words(name);
    if ours.is_empty() { return (0.0, 0); }
    let theirs: BTreeSet<String> = words(text).into_iter().collect();
    let found = ours.iter().filter(|w| theirs.contains(*w)).count();
    (found as f64 / ours.len() as f64, ours.len())
}

/// The step of `c` this page text is about (the best fit, most words winning a tie).
pub fn match_step<'a>(c: &'a Challenge, text: &str) -> Option<&'a Step> {
    c.steps.iter().map(|s| (s, fit(&s.name, text))).filter(|(_, (f, _))| *f >= 0.75)
        .max_by(|a, b| a.1.0.partial_cmp(&b.1.0).unwrap().then(a.1.1.cmp(&b.1.1))).map(|(s, _)| s)
}

fn count_of(text: &str) -> Option<(u32, u32)> {
    // "12/50", "12 / 50", "1,200/25,000"
    let t: String = text.chars().filter(|c| !matches!(c, ',' | ' ')).collect();
    let i = t.find('/')?;
    let a: String = t[..i].chars().rev().take_while(|c| c.is_ascii_digit()).collect::<Vec<_>>().into_iter().rev().collect();
    let b: String = t[i + 1..].chars().take_while(|c| c.is_ascii_digit()).collect();
    Some((a.parse().ok()?, b.parse().ok()?))
}

/// Turns what the page script found into progress against our list. Blocks it can't place are skipped.
pub fn from_site(page: &SitePage, now: i64) -> Progress {
    let d = data();
    let mut p = Progress { read_at: Some(now), ..Default::default() };
    p.total = page.total.as_deref().and_then(count_of).map(|(a, _)| a);
    for b in &page.blocks {
        let Some(c) = d.challenges.iter().find(|c| squash(&c.name) == squash(&b.t))
            .or_else(|| d.challenges.iter().find(|c| !b.t.is_empty() && squash(&b.t).contains(&squash(&c.name)))) else { continue };
        // The site marks unfinished challenges ("incomplete"); finished ones carry no mark, or a full "n/m".
        let prog = b.p.as_deref().and_then(count_of);
        if let Some((n, _)) = prog { p.counts.insert(c.name.clone(), n); }
        let full = prog.is_some_and(|(n, of)| of > 0 && n >= of);
        if b.d == Some(true) || full || prog.is_none() && b.d.is_none() && !b.s.iter().any(|x| x.1 == Some(false)) {
            p.done.insert(c.name.clone());
        }
        if let Some((text, _, _)) = b.s.iter().find(|x| x.1.is_none() && x.0.len() > 25 && count_of(&x.0).is_none() && match_step(c, &x.0).is_none()) {
            p.descs.insert(c.name.clone(), text.split_whitespace().collect::<Vec<_>>().join(" "));
        }
        for (text, done, prog) in &b.s {
            let Some(s) = match_step(c, text) else { continue };
            let count = count_of(prog).or_else(|| count_of(text));
            if let Some((n, _)) = count { p.counts.insert(format!("{}|{}", c.name, s.name), n); }
            let finished = done.unwrap_or(false) || count.is_some_and(|(n, of)| of > 0 && n >= of);
            if finished { p.steps.entry(c.name.clone()).or_default().insert(s.name.clone()); }
        }
    }
    p
}

#[derive(Clone, Debug, Serialize)]
pub struct StepStatus {
    pub name: String,
    pub times: Option<u32>,
    pub done: bool,
    /// How far, when known.
    pub count: Option<u32>,
    /// Where `done`/`count` came from: "site", "you", "tracker".
    pub from: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Status {
    pub name: String,
    pub desc: String,
    pub mode: Mode,
    pub need: u32,
    pub unit: Option<String>,
    pub done: bool,
    /// Steps done (each/any) or the count (total).
    pub have: u32,
    /// Ticked or unticked by you.
    pub manual: bool,
    pub steps: Vec<StepStatus>,
    /// The game's own wording, when the website was read.
    pub said: Option<String>,
    pub guide: Option<Guide>,
}

/// Map names as the tracker saw them, how many times each.
pub type Runs = BTreeMap<String, u32>;

fn runs_of(runs: &Runs, name: &str) -> u32 {
    let n = squash(name);
    runs.iter().filter(|(k, _)| squash(k) == n).map(|(_, v)| *v).sum()
}

/// Everything put together. `manual` keys are "Challenge" or "Challenge|Step".
pub fn status(p: &Progress, manual: &BTreeMap<String, bool>, runs: &Runs) -> Vec<Status> {
    data().challenges.iter().map(|c| {
        let site_steps = p.steps.get(&c.name);
        let tracked = c.name == INTREPID || c.name == UNIQUES || c.name == NESTS;
        let steps: Vec<StepStatus> = c.steps.iter().map(|s| {
            let key = format!("{}|{}", c.name, s.name);
            let site_count = p.counts.get(&key).copied();
            let ran = if tracked { runs_of(runs, &s.name) } else { 0 };
            let count = match (site_count, ran) { (Some(a), b) => Some(a.max(b)), (None, b) if b > 0 && s.times.is_some() => Some(b), _ => None };
            let (done, from) = if let Some(m) = manual.get(&key) { (*m, Some("you")) }
                else if site_steps.is_some_and(|x| x.contains(&s.name)) || p.done.contains(&c.name) && c.mode == Mode::Each { (true, Some("site")) }
                else if ran >= s.times.unwrap_or(1) && ran > 0 { (true, Some("tracker")) }
                else { (false, site_count.map(|_| "site").or(if ran > 0 { Some("tracker") } else { None })) };
            StepStatus { name: s.name.clone(), times: s.times, done, count, from: from.map(str::to_string) }
        }).collect();
        let steps_done = steps.iter().filter(|s| s.done).count() as u32;
        let have = match c.mode {
            Mode::Total => if c.name == INTREPID { p.counts.get(&c.name).copied().unwrap_or(0).max(steps_done) } else { p.counts.get(&c.name).copied().unwrap_or(0) },
            _ => steps_done,
        };
        let manual_c = manual.get(&c.name).copied();
        let done = manual_c.unwrap_or_else(|| p.done.contains(&c.name) || have >= c.need);
        Status { name: c.name.clone(), desc: c.desc.clone(), mode: c.mode, need: c.need, unit: c.unit.clone(), done, have: if done { have.max(c.need) } else { have }, manual: manual_c.is_some(), steps, said: p.descs.get(&c.name).cloned(), guide: c.guide.clone() }
    }).collect()
}

/// One map as you'd run it.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct RunSpec {
    /// The map's name ("Strand", "Maze of the Minotaur") or whose it is ("The Constrictor", "Baran").
    pub map: String,
    pub tier: u32,
    pub rare: bool,
    /// Atlas Drops, %.
    pub drops: u32,
    /// 8 Threads of this type (the first Thread slot).
    pub thread: Option<String>,
    /// 8 each of these too (the 2nd and 3rd slots: Viron's guide, a map holds 8 of each type in up to 3 slots).
    pub more_threads: Vec<String>,
    pub threads: u32,
    /// The tier 3 Fate on the boss.
    pub fate: Option<String>,
    pub fate_tier: u32,
    pub maven: bool,
    pub originator: bool,
    /// Explicit mods (Originator maps count them).
    pub mods: u32,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct Hit {
    pub challenge: String,
    /// What it adds: a step's name, or "+N" for a count.
    pub what: String,
    /// What the run must have for it to count, in plain words.
    pub needs: Vec<String>,
}

fn left<'a>(st: &'a [Status], ch: &str) -> Option<&'a Status> { st.iter().find(|s| s.name == ch && !s.done) }
fn step_left(st: &[Status], ch: &str, step: &str) -> Option<String> {
    let s = left(st, ch)?;
    // Map names exactly ("Maze" isn't "Maze of the Minotaur"); the rest by their words.
    let exact = [INTREPID, UNIQUES, NESTS, OMENS].contains(&ch);
    s.steps.iter().find(|x| !x.done && (squash(&x.name) == squash(step) || !exact && fit(&x.name, step).0 >= 1.0)).map(|x| x.name.clone())
}

/// Thread type -> the Atlas Authorities step its encounters count for.
const THREAD_ENCOUNTER: [(&str, &str); 10] = [("Ritual", "Complete Rituals"), ("Ultimatum", "Complete Ultimatum Waves"),
    ("Incursion", "Defeat Incursion Architects"), ("Expedition", "Complete Expeditions"), ("Breach", "Complete Unstable Breaches or Hives"),
    ("Legion", "Complete Legion Encounters"), ("Betrayal", "Complete Immortal Syndicate Member Encounters"), ("Blight", "Complete Blights"),
    ("Bestiary", "Capture Red Beasts"), ("Abyss", "Complete Abysses")];

const GUARDIANS: [&str; 8] = ["The Constrictor", "The Purifier", "The Enslaver", "The Eradicator", "Baran's Citadel", "Veritania's Citadel", "Drox's Citadel", "Al-Hezmin's Citadel"];
const NIGHTMARE: [&str; 5] = ["Abomination", "Citadel", "Fortress", "Sanctuary", "Ziggurat"];
const SHAPER_GUARDIANS: [&str; 4] = ["Maze of the Minotaur", "Lair of the Hydra", "Pit of the Chimera", "Forge of the Phoenix"];

/// What one run moves forward, counting only what isn't done yet.
pub fn map_hits(run: &RunSpec, st: &[Status]) -> Vec<Hit> {
    let mut out = Vec::new();
    let mut add = |c: &str, w: String, needs: &[&str]| out.push(Hit { challenge: c.to_string(), what: w, needs: needs.iter().map(|x| x.to_string()).collect() });
    let t16 = run.tier >= 16;
    let drops = run.drops >= 100;
    let guardian = SHAPER_GUARDIANS.iter().chain(GUARDIANS.iter()).any(|g| squash(g) == squash(&run.map));
    if run.fate_tier > 0 {
        if left(st, FORETOLD).is_some() { add(FORETOLD, "+1".into(), &["Put any Fate on the map boss", "Kill the boss: +1"]); }
        if run.tier >= 11 && left(st, SIGIL).is_some() { add(SIGIL, format!("+{}", run.fate_tier), &["Red map (tier 11 or higher)", "Fates on the map boss: tier 3 (2 of the same) = +3", "Kill the boss"]); }
        if let Some(s) = step_left(st, WITCH, "Kill a Unique Monster empowered by at least 1 Fate") { add(WITCH, s, &["Kill any unique monster that has a Fate on it"]); }
    }
    if run.threads > 0 && left(st, TANGLED).is_some() { add(TANGLED, format!("+{}", run.threads), &["Fill every Thread slot in the map device, 8 per slot (3 slots = 24 Threads)", "Every Thread is +1", "Kill the boss: Threads only count when the map is finished"]); }
    if run.drops > 0 && left(st, ADVENTURE).is_some() { add(ADVENTURE, format!("+{}%", run.drops), &["Get the map to 100% Atlas Drops or more: its % is what gets added", "Rare with 6 mods (Exalt to add) and the explicit-effect atlas passives push it higher", "Finish the map"]); }
    if run.originator && run.mods > 0 && left(st, ZANA).is_some() { add(ZANA, format!("+{}", run.mods), &["Run an Originator map (from Zana)", "Every mod on it is +1, so more mods is better", "Finish the map"]); }
    if let Some(s) = step_left(st, INTREPID, &run.map) { add(INTREPID, s, &["You haven't done this map yet: finish it once (kill the boss), any tier"]); }
    if let Some(s) = step_left(st, UNIQUES, &run.map) { add(UNIQUES, s, &["You haven't done this unique map yet: finish it once (kill the boss)"]); }
    if NIGHTMARE.iter().any(|n| squash(n) == squash(&run.map)) {
        if let Some(s) = step_left(st, NESTS, &run.map) { add(NESTS, s, &["Finish this Nightmare map (kill the boss)", "Do it 5 times in all"]); }
    }
    if run.maven {
        if let Some(s) = step_left(st, OTHERWORLDLY, "Defeat Maven-Witnessed Map Bosses") { add(OTHERWORLDLY, s, &["Have the Maven witness the map", "Kill the map boss"]); }
    }
    for th in run.thread.iter().chain(run.more_threads.iter()) {
        if let Some((_, enc)) = THREAD_ENCOUNTER.iter().find(|(t, _)| squash(t) == squash(th)) {
            if let Some(s) = step_left(st, AUTHORITIES, enc) { let a = format!("Use 8 {th} Threads so the map has {th} in it"); let b = format!("Finish every {th} encounter in the map"); add(AUTHORITIES, s, &[a.as_str(), b.as_str()]); }
        }
        if run.tier >= 14 && run.rare && drops {
            if let Some(s) = step_left(st, WOVEN, th) { let a = format!("8 {th} Threads (a full slot)"); let b = format!("No need to do the {th} encounters"); add(WOVEN, s, &["Rare map, tier 14 or higher", "100% Atlas Drops or more", a.as_str(), b.as_str(), "Kill the boss: one map counts for up to 3 Thread types, 10 maps each"]); }
        }
    }
    if t16 && run.rare {
        if run.thread.is_some() {
            if let Some(s) = step_left(st, GRAND, "Rare tier 16 maps with 8 Threads of one mechanic") { add(GRAND, s, &["Rare tier 16 map", "8 Threads of one type in each slot: each full slot counts once (3 slots = 3)", "Finish the map"]); }
        } else if guardian && drops {
            if let Some(s) = step_left(st, GRAND, "Rare Shaper, Elder, Conqueror or Memory Guardian Maps with 100%+ Atlas Drops") { add(GRAND, s, &["Rare tier 16 guardian map", "100% Atlas Drops or more", "Finish the map"]); }
        }
    }
    if t16 && drops && run.fate_tier >= 3 {
        if let Some(f) = &run.fate {
            if let Some(s) = step_left(st, BRANDING, f) { let a = format!("Tier 3 {f} Fate on the map boss (2 {f} Fates)"); add(BRANDING, s, &["Tier 16 map", "100% Atlas Drops or more", a.as_str(), "Kill the boss"]); }
        }
        if run.rare {
            if let Some(s) = step_left(st, OMENS, &run.map) { add(OMENS, s, &["Rare tier 16 map", "100% Atlas Drops or more", "Tier 3 Fate on the final boss (2 of the same Fate)", "Kill the final boss"]); }
        }
    }
    // Grand Goal's "tier 3 Fate boss" step: its own step, so it counts alongside the Threads one.
    if t16 && run.rare && run.fate_tier >= 3 {
        if let Some(s) = step_left(st, GRAND, "Map bosses in rare tier 16 maps with a tier 3 Fate") { add(GRAND, s, &["Rare tier 16 map", "Tier 3 Fate on the map boss (2 of the same Fate)", "Kill the boss"]); }
    }
    out
}

/// One part of your map setup, and which unfinished challenges still want it.
#[derive(Clone, Debug, Serialize)]
pub struct SetupPart {
    pub what: String,
    /// Unfinished challenges that still need it (empty: you can drop it).
    pub need: Vec<String>,
    /// Finished challenges that needed it.
    pub done: Vec<String>,
}

/// Your map setup, part by part: keep it while a challenge still needs it, drop it when all of them are done.
pub fn setup_parts(st: &[Status]) -> Vec<SetupPart> {
    let thread_enc = THREAD_ENCOUNTER.iter().any(|(_, e)| step_left(st, AUTHORITIES, e).is_some());
    let grand_threads = step_left(st, GRAND, "Rare tier 16 maps with 8 Threads of one mechanic").is_some();
    let grand_fate = step_left(st, GRAND, "Map bosses in rare tier 16 maps with a tier 3 Fate").is_some();
    let grand_guard = step_left(st, GRAND, "Rare Shaper, Elder, Conqueror or Memory Guardian Maps with 100%+ Atlas Drops").is_some();
    let witch = step_left(st, WITCH, "Kill a Unique Monster empowered by at least 1 Fate").is_some();
    let maven = step_left(st, OTHERWORLDLY, "Defeat Maven-Witnessed Map Bosses").is_some();
    let open = |c: &str| left(st, c).is_some();
    // Only challenges this league has (PoE 2 and other leagues share none of these).
    let part = |what: &str, users: &[(&str, bool)]| {
        let users: Vec<(&str, bool)> = users.iter().filter(|(c, _)| st.iter().any(|s| s.name == *c)).cloned().collect();
        let users = &users[..];
        SetupPart {
        what: what.into(),
        need: users.iter().filter(|(_, l)| *l).map(|(c, _)| c.to_string()).collect::<BTreeSet<_>>().into_iter().collect(),
        done: users.iter().filter(|(c, l)| !*l && !users.iter().any(|(c2, l2)| c2 == c && *l2)).map(|(c, _)| c.to_string()).collect::<BTreeSet<_>>().into_iter().collect(),
    } };
    vec![
        part("Threads in the map device", &[(TANGLED, open(TANGLED)), (WOVEN, open(WOVEN)), (AUTHORITIES, thread_enc), (GRAND, grand_threads)]),
        part("All 8 Threads the same type", &[(WOVEN, open(WOVEN)), (GRAND, grand_threads)]),
        part("A Fate on the map boss", &[(FORETOLD, open(FORETOLD)), (SIGIL, open(SIGIL)), (BRANDING, open(BRANDING)), (OMENS, open(OMENS)), (GRAND, grand_fate), (WITCH, witch)]),
        part("Tier 3 Fates (not lower)", &[(BRANDING, open(BRANDING)), (OMENS, open(OMENS)), (GRAND, grand_fate)]),
        part("100% Atlas Drops or more", &[(ADVENTURE, open(ADVENTURE)), (OMENS, open(OMENS)), (BRANDING, open(BRANDING)), (WOVEN, open(WOVEN)), (GRAND, grand_guard)]),
        part("Rare maps", &[(OMENS, open(OMENS)), (WOVEN, open(WOVEN)), (GRAND, grand_threads || grand_fate || grand_guard)]),
        part("Tier 16 maps", &[(OMENS, open(OMENS)), (BRANDING, open(BRANDING)), (GRAND, grand_threads || grand_fate || grand_guard)]),
        part("The Maven watching the map", &[(OTHERWORLDLY, maven)]),
        part("Originator maps (Zana)", &[(ZANA, open(ZANA))]),
    ].into_iter().filter(|p| !p.need.is_empty() || !p.done.is_empty()).collect()
}

/// A Thread type that still moves a challenge, and how far along each one is.
#[derive(Clone, Debug, Serialize)]
pub struct ThreadPick {
    pub name: String,
    /// "Woven Wonders: 8/10 maps", "Atlas Authorities: 22/30 Blights".
    pub why: Vec<String>,
    /// What to do with it (10 Dec, he asked): just have the 8 Threads in, or also do the mechanic's encounters.
    pub todo: String,
    /// The mechanic itself has to be done (Atlas Authorities counts encounters; Woven Wonders and Grand Goal only the map).
    pub do_it: bool,
    /// One of the types to use now (closest to finishing, best first).
    pub pick: bool,
}

/// Thread types worth running, closest to finishing first (the guide's easiest first when even).
/// The Thread pick for a slot of any type (Grand Goal's "8 Threads of one mechanic" counts each full slot).
pub const ANY_THREAD: &str = "Any one type";
const GRAND_THREADS: &str = "Rare tier 16 maps with 8 Threads of one mechanic";

pub fn thread_picks(st: &[Status]) -> Vec<ThreadPick> {
    let easy: Vec<String> = data().challenges.iter().find(|c| c.name == AUTHORITIES).and_then(|c| c.guide.as_ref()).map(|g| g.easiest.clone()).unwrap_or_default();
    // An "any N of" challenge only needs its N-have closest steps (one spare): the rest don't help it finish.
    let contenders = |ch: &str| -> Vec<String> {
        let Some(s) = left(st, ch) else { return vec![] };
        let mut open: Vec<&StepStatus> = s.steps.iter().filter(|x| !x.done).collect();
        open.sort_by(|a, b| {
            let r = |x: &StepStatus| x.times.map(|t| t.saturating_sub(x.count.unwrap_or(0)) as f32 / t.max(1) as f32).unwrap_or(1.0);
            r(a).partial_cmp(&r(b)).unwrap_or(std::cmp::Ordering::Equal)
        });
        let k = if s.mode == Mode::Any { (s.need.saturating_sub(s.have) as usize + 1).max(1) } else { open.len() };
        open.into_iter().take(k).map(|x| x.name.clone()).collect()
    };
    let (woven, auth) = (contenders(WOVEN), contenders(AUTHORITIES));
    let step = |ch: &str, name: &str| {
        let pool = if ch == WOVEN { &woven } else { &auth };
        if !pool.iter().any(|x| x == name) { return None; }
        left(st, ch).and_then(|s| s.steps.iter().find(|x| x.name == name && !x.done).cloned())
    };
    let mut out: Vec<(f32, bool, ThreadPick)> = THREAD_ENCOUNTER.iter().filter_map(|(t, enc)| {
        let mut why = Vec::new();
        let mut rest = 0.0f32; // what's left, as a share of each step (smaller = closer)
        let mut n = 0;
        if let Some(x) = step(WOVEN, t) {
            let (c, of) = (x.count.unwrap_or(0), x.times.unwrap_or(10));
            why.push(format!("Woven Wonders: {c}/{of} maps")); rest += (of.saturating_sub(c)) as f32 / of.max(1) as f32; n += 1;
        }
        if let Some(x) = step(AUTHORITIES, enc) {
            let (c, of) = (x.count.unwrap_or(0), x.times.unwrap_or(1));
            let what = match *enc { "Complete Immortal Syndicate Member Encounters" => "Syndicate encounters".to_string(), "Complete Unstable Breaches or Hives" => "Breaches".to_string(),
                e => e.split_whitespace().skip(1).collect::<Vec<_>>().join(" ") };
            why.push(format!("Atlas Authorities: {c}/{of} {what}")); rest += (of.saturating_sub(c)) as f32 / of.max(1) as f32; n += 1;
        }
        if n == 0 { return None; }
        let do_it = why.iter().any(|w| w.starts_with("Atlas Authorities"));
        let todo = if do_it { format!("Put 8 {t} Threads in AND do every {t} encounter in the map") }
            else { format!("Just put 8 {t} Threads in and kill the boss: you don't have to do the {t} encounters") };
        Some((rest / n as f32 - 0.15 * (n as f32 - 1.0), !easy.iter().any(|e| e == enc), ThreadPick { name: t.to_string(), why, pick: false, todo, do_it }))
    }).collect();
    out.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal).then(a.1.cmp(&b.1)));
    let mut picks: Vec<ThreadPick> = out.into_iter().map(|(_, _, p)| p).collect();
    for p in picks.iter_mut().take(3) { p.pick = true; }
    // Slots left over still count for Grand Goal when its Threads step is one worth doing (10 Dec: with Tangled
    // finished the page said 2 types, but each full slot of 8 is +1 there, so 3 slots = 3 a map).
    let used = picks.iter().filter(|p| p.pick).count();
    if used < 3 {
        let grand: Vec<String> = { let Some(s) = left(st, GRAND) else { return picks };
            let mut open: Vec<&StepStatus> = s.steps.iter().filter(|x| !x.done).collect();
            open.sort_by(|a, b| {
                let r = |x: &StepStatus| x.times.map(|t| t.saturating_sub(x.count.unwrap_or(0)) as f32 / t.max(1) as f32).unwrap_or(1.0);
                r(a).partial_cmp(&r(b)).unwrap_or(std::cmp::Ordering::Equal)
            });
            open.into_iter().take((s.need.saturating_sub(s.have) as usize + 1).max(1)).map(|x| x.name.clone()).collect() };
        if let Some(x) = grand.iter().any(|n| n == GRAND_THREADS).then(|| left(st, GRAND).and_then(|s| s.steps.iter().find(|x| x.name == GRAND_THREADS).cloned())).flatten() {
            let slots = 3 - used;
            let what = if slots == 1 { "the last slot" } else { "the other slots" };
            picks.insert(used, ThreadPick { name: ANY_THREAD.into(), pick: true, do_it: false,
                todo: "8 Threads of any one type (the cheapest), and kill the boss: no mechanic to do".into(),
                why: vec![format!("Grand Goal Grind: {}/{} (each full slot of 8 counts once, so use {what})", x.count.unwrap_or(0), x.times.unwrap_or(150))] });
        }
    }
    picks
}

/// A suggested map run: how to set it up and what it counts for.
#[derive(Clone, Debug, Serialize)]
pub struct Plan {
    pub map: String,
    /// What kind of map it is ("Shaper guardian map", "A map you haven't run").
    pub kind: String,
    pub setup: Vec<String>,
    pub hits: Vec<Hit>,
    /// Distinct challenges it moves.
    pub score: usize,
}

fn best_of(options: &[Option<String>], mut f: impl FnMut(&Option<String>) -> usize) -> Option<String> {
    // Ties: "none in particular" first (any Fate does), then the earliest option.
    options.iter().rev().max_by_key(|o| (f(o), o.is_none())).cloned().flatten()
}

/// The runs that move the most unfinished challenges at once, best first (up to `n`, each on a different map).
pub fn plan(st: &[Status], n: usize) -> Vec<Plan> {
    let mut maps: Vec<(String, String)> = Vec::new();
    let omens: Vec<String> = left(st, OMENS).map(|s| s.steps.iter().filter(|x| !x.done).map(|x| x.name.clone()).collect()).unwrap_or_default();
    for m in &omens {
        let kind = if SHAPER_GUARDIANS.contains(&m.as_str()) { "Shaper guardian map" }
            else if NIGHTMARE.contains(&m.as_str()) { "Nightmare map" }
            else if m.starts_with("The ") { "Elder guardian map" } else { "Conqueror citadel map" };
        maps.push((m.clone(), kind.into()));
    }
    if let Some(s) = left(st, NESTS) {
        for x in s.steps.iter().filter(|x| !x.done) { if !maps.iter().any(|(m, _)| m == &x.name) { maps.push((x.name.clone(), "Nightmare map".into())); } }
    }
    if let Some(s) = left(st, INTREPID) {
        for x in s.steps.iter().filter(|x| !x.done).take(12) { maps.push((x.name.clone(), "A map you haven't run".into())); }
    }
    maps.push((String::new(), "Any tier 16 map".into()));
    // Thread types, the guide's easiest Atlas Authorities mechanics first (ties go to the earliest).
    let easy: Vec<String> = data().challenges.iter().find(|c| c.name == AUTHORITIES).and_then(|c| c.guide.as_ref()).map(|g| g.easiest.clone()).unwrap_or_default();
    // Closest to finishing first, then the guide's easiest, then the rest.
    let order: Vec<String> = thread_picks(st).into_iter().map(|p| p.name).collect();
    let mut types: Vec<&str> = THREAD_ENCOUNTER.iter().map(|(t, _)| *t).collect();
    types.sort_by_key(|t| (order.iter().position(|o| o == t).unwrap_or(99), !THREAD_ENCOUNTER.iter().any(|(x, e)| x == t && easy.iter().any(|g| g == e))));
    let threads: Vec<Option<String>> = std::iter::once(None).chain(types.iter().map(|t| Some(t.to_string()))).collect();
    let fates: Vec<Option<String>> = std::iter::once(None).chain(data().challenges.iter().find(|c| c.name == BRANDING)
        .map(|c| c.steps.iter().map(|s| Some(s.name.clone())).collect::<Vec<_>>()).unwrap_or_default()).collect();
    let maven = left(st, OTHERWORLDLY).is_some_and(|s| s.steps.iter().any(|x| !x.done && x.name.contains("Maven")));
    let zana = left(st, ZANA).is_some();
    let mut plans: Vec<Plan> = maps.into_iter().map(|(map, kind)| {
        // Shaper guardian and Nightmare maps are never Originator maps (none on trade, 10 Dec); Elder guardian and conqueror ones can be.
        let zana = zana && !SHAPER_GUARDIANS.contains(&map.as_str()) && !NIGHTMARE.contains(&map.as_str());
        let base = RunSpec { map: map.clone(), tier: 16, rare: true, drops: 100, threads: 8, fate_tier: 3, maven, originator: zana, mods: if zana { 6 } else { 0 }, ..Default::default() };
        // The Thread types: the ones closest to finishing a challenge (the setup box's "Which Threads"), else the
        // best by count, then more types that still move something (each slot adds 8 Threads).
        let picks = thread_picks(st);
        let chosen: Vec<String> = picks.iter().filter(|p| p.pick && p.name != ANY_THREAD).map(|p| p.name.clone()).collect();
        // Only "any one type" left (Grand Goal): no particular type, so don't name one.
        let any_only = chosen.is_empty() && picks.iter().any(|p| p.name == ANY_THREAD);
        let thread = if any_only { Some("any".to_string()) } else { chosen.first().cloned().or_else(|| best_of(&threads, |t| map_hits(&RunSpec { thread: t.clone(), ..base.clone() }, st).len())) };
        let mut more: Vec<String> = chosen.iter().skip(1).cloned().collect();
        if thread.is_some() && chosen.is_empty() && !any_only {
            for _ in 0..2 {
                let now = map_hits(&RunSpec { thread: thread.clone(), more_threads: more.clone(), ..base.clone() }, st).len();
                let pick = types.iter().map(|t| t.to_string())
                    .filter(|t| Some(t) != thread.as_ref() && !more.contains(t))
                    .map(|t| { let mut m = more.clone(); m.push(t.clone()); (map_hits(&RunSpec { thread: thread.clone(), more_threads: m, ..base.clone() }, st).len(), t) })
                    .filter(|(n, _)| *n > now).rev().max_by_key(|(n, _)| *n);
                match pick { Some((_, t)) => more.push(t), None => break }
            }
        }
        let fill = left(st, TANGLED).is_some() || step_left(st, GRAND, GRAND_THREADS).is_some();
        let n_threads = 8 * (1 + more.len() as u32).max(if fill { 3 } else { 1 });
        let fate = best_of(&fates, |f| map_hits(&RunSpec { thread: thread.clone(), more_threads: more.clone(), fate: f.clone(), ..base.clone() }, st).len());
        let run = RunSpec { thread: thread.clone(), more_threads: more.clone(), threads: n_threads, fate: fate.clone(), ..base };
        let hits = map_hits(&run, st);
        let score = hits.iter().map(|h| &h.challenge).collect::<BTreeSet<_>>().len();
        let mut setup = vec![format!("{} · tier 16 rare", if map.is_empty() { "Any map".to_string() } else { map.clone() }), "At least 100% Atlas Drops".to_string()];
        let types: Vec<String> = thread.iter().chain(more.iter()).map(|t| format!("8 {t}")).collect();
        setup.push(match (types.len(), n_threads) {
            _ if any_only => format!("{n_threads} Threads: 8 of any one type in each slot (the cheapest)"),
            (0, _) => "8 Threads of one type".into(),
            (k, n) if n == 8 * k as u32 + 8 => format!("{} Threads: {} + 8 of any one type", n, types.join(" + ")),
            (k, n) if n > 8 * k as u32 => format!("{} Threads: {} + any 8 in each other slot", n, types.join(" + ")),
            (_, n) => format!("{n} Threads: {}", types.join(" + ")),
        });
        setup.push(match &fate { Some(f) => format!("Tier 3 {f} Fate on the boss (2 {f} Fates)"), None => "A tier 3 Fate on the boss (2 of the same Fate)".into() });
        if maven { setup.push("Maven witnessing".into()); }
        if zana { setup.push("An Originator map if you have one (its mods count)".into()); }
        Plan { map, kind, setup, hits, score }
    }).collect();
    plans.retain(|p| p.score > 0);
    plans.sort_by(|a, b| b.score.cmp(&a.score).then(b.hits.len().cmp(&a.hits.len())));
    // The best of each kind of map first (a Nightmare map, a guardian map, a map you haven't run…), so there's a
    // choice when you don't have the top one; then the rest.
    let mut out: Vec<Plan> = Vec::new();
    for p in &plans { if out.len() < n && !out.iter().any(|o| o.kind == p.kind) { out.push(p.clone()); } }
    for p in plans { if out.len() < n && !out.iter().any(|o| o.map == p.map) { out.push(p); } }
    out.sort_by(|a, b| b.score.cmp(&a.score).then(b.hits.len().cmp(&a.hits.len())));
    out
}

/// The next reward and how many challenges it needs.
pub fn next_reward(done: u32) -> Option<(u32, String)> {
    data().rewards.iter().find(|(n, _)| *n > done).cloned()
}

/// Something your next map (the "any tier 16 map" run) finishes, going by the last read (10 Dec, he asked to know
/// before the map that it's the last one, not after the website catches up).
#[derive(Clone, Debug, Serialize)]
pub struct LastOne {
    pub challenge: String,
    /// The whole challenge finishes with it (else only the steps below).
    pub finishes: bool,
    /// What gets there: "Ultimatum 9/10", "Tangled Threads 990/1000".
    pub steps: Vec<String>,
}

/// What the next map finishes, and the setup parts and Thread types you can drop after it.
pub fn last_map(st: &[Status]) -> (Vec<LastOne>, Vec<String>) {
    let Some(run) = plan(st, 999).into_iter().find(|p| p.map.is_empty()) else { return (vec![], vec![]) };
    let mut out: Vec<LastOne> = Vec::new();
    let mut after: Vec<Status> = st.to_vec();
    let mut by: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for h in &run.hits { by.entry(h.challenge.clone()).or_default().push(h.what.clone()); }
    for (ch, whats) in by {
        let Some(i) = st.iter().position(|s| s.name == ch && !s.done) else { continue };
        let s = &st[i];
        let mut steps = Vec::new();
        let mut gained = 0u32;
        let unit = s.unit.as_deref().map(|u| format!(" {u}")).unwrap_or_default();
        if s.mode == Mode::Total {
            let n: u32 = whats.iter().filter_map(|w| w.trim_start_matches('+').trim_end_matches('%').parse::<u32>().ok()).sum();
            if n == 0 || s.have + n < s.need { continue; }
            steps.push(format!("{}/{}{unit}", s.have, s.need));
            after[i].have = s.need;
            after[i].done = true;
            out.push(LastOne { challenge: ch, finishes: true, steps });
            continue;
        }
        for w in &whats {
            let Some(j) = s.steps.iter().position(|x| &x.name == w && !x.done) else { continue };
            let x = &s.steps[j];
            match x.times {
                Some(t) => {
                    let per = if x.name == GRAND_THREADS { 3 } else { 1 };
                    let c = x.count.unwrap_or(0);
                    if c + per >= t {
                        steps.push(format!("{} {c}/{t}", x.name));
                        gained += 1;
                        after[i].steps[j].done = true;
                        after[i].steps[j].count = Some(t);
                    }
                }
                // A step one map does by itself only matters here when it finishes the challenge.
                None => if s.have + 1 >= s.need { steps.push(x.name.clone()); gained += 1; after[i].steps[j].done = true; },
            }
        }
        if steps.is_empty() { continue; }
        let finishes = s.have + gained >= s.need;
        after[i].have = (s.have + gained).min(s.need);
        if finishes { after[i].done = true; }
        out.push(LastOne { challenge: ch, finishes, steps });
    }
    if out.is_empty() { return (out, vec![]); }
    // What you can drop after it: setup parts nothing else needs, and Thread types that no longer count.
    let mut drop: Vec<String> = Vec::new();
    let now = setup_parts(st);
    for p in setup_parts(&after) {
        if p.need.is_empty() && now.iter().any(|q| q.what == p.what && !q.need.is_empty()) { drop.push(p.what); }
    }
    let still: Vec<String> = thread_picks(&after).into_iter().map(|p| p.name).collect();
    for p in thread_picks(st).into_iter().filter(|p| p.pick && p.name != ANY_THREAD) {
        if !still.contains(&p.name) { drop.push(format!("{} Threads", p.name)); }
    }
    (out, drop)
}

#[cfg(test)]
mod tests {
    /// His real read: CHALLENGES_PAGE=<challenges_page.json> cargo test -p filter-core real_page -- --ignored --nocapture
    #[test]
    #[ignore]
    fn real_page() {
        let f = std::env::var("CHALLENGES_PAGE").unwrap();
        let page: SitePage = serde_json::from_str(&std::fs::read_to_string(f).unwrap()).unwrap();
        let st = status(&from_site(&page, 0), &Default::default(), &Default::default());
        for s in &st { println!("{} {} {}/{}  [{}]", if s.done { "DONE" } else { "    " }, s.name, s.have, s.need, s.said.as_deref().unwrap_or("-")); }
        println!("{} done", st.iter().filter(|s| s.done).count());
        // PREVIEW_OUT=src/preview-challenges.json refreshes the browser preview's sample from this read.
        if let Ok(out) = std::env::var("PREVIEW_OUT") {
            let done = st.iter().filter(|s| s.done).count() as u32;
            let v = serde_json::json!({ "league": data().league, "done": done, "of": st.len(), "site_total": null,
                "next_reward": next_reward(done), "read_at": 1_797_000_000, "list": st, "plans": plan(&st, 4), "setup": setup_parts(&st), "threads": thread_picks(&st), "last": last_map(&st).0, "last_drop": last_map(&st).1, "auto": true,
                "current": { "name": "Lair of the Hydra", "hits": [], "could": [], "checked": false }, "logged_in": true });
            std::fs::write(out, serde_json::to_string_pretty(&v).unwrap()).unwrap();
        }
    }

    use super::*;

    #[test]
    fn data_loads() {
        let d = data();
        assert_eq!(d.challenges.len(), 40);
        assert_eq!(d.atlas_maps.len(), 100);
        assert_eq!(d.challenges.iter().find(|c| c.name == INTREPID).unwrap().steps.len(), 100);
        for c in &d.challenges {
            if c.mode != Mode::Total { assert!(c.steps.len() as u32 >= c.need, "{}", c.name); }
        }
    }

    #[test]
    fn site_steps_match_loosely() {
        let d = data();
        let c = d.challenges.iter().find(|c| c.name == "Achieve Ascension").unwrap();
        assert_eq!(match_step(c, "Use the Ascendancy Device in the Cruel Labyrinth").unwrap().name, "Cruel Labyrinth");
        assert_eq!(match_step(c, "Use the Ascendancy Device in the Labyrinth").unwrap().name, "Labyrinth");
        let o = d.challenges.iter().find(|c| c.name == OMENS).unwrap();
        assert_eq!(match_step(o, "Map contains Baran's Citadel").unwrap().name, "Baran's Citadel");
        assert_eq!(match_step(o, "Map occupied by the Constrictor").unwrap().name, "The Constrictor");
        let a = d.challenges.iter().find(|c| c.name == "Act Adversaries I").unwrap();
        assert_eq!(match_step(a, "Act 5: Kitava, the Insatiable").unwrap().name, "Act 5: Kitava, the Insatiable");
    }

    #[test]
    fn reads_a_page() {
        let page = SitePage { total: Some("23/40".into()), blocks: vec![
            SiteBlock { t: "Beginner's Basics".into(), d: Some(true), ..Default::default() },
            SiteBlock { t: "Woven Wonders".into(), d: Some(false), p: Some("2/5".into()), s: vec![
                ("Ritual x10".into(), Some(true), String::new()), ("Breach x10".into(), None, "4/10".into())] },
        ] };
        let p = from_site(&page, 1);
        assert_eq!(p.total, Some(23));
        assert!(p.done.contains("Beginner's Basics"));
        assert!(p.steps["Woven Wonders"].contains("Ritual"));
        assert_eq!(p.counts["Woven Wonders|Breach"], 4);
        let st = status(&p, &BTreeMap::new(), &Runs::new());
        assert!(st.iter().find(|s| s.name == "Beginner's Basics").unwrap().done);
        assert_eq!(st.iter().find(|s| s.name == WOVEN).unwrap().have, 1);
    }

    #[test]
    fn tracker_runs_count_for_maps() {
        let mut runs = Runs::new();
        runs.insert("Strand".into(), 3);
        runs.insert("Citadel".into(), 2);
        let st = status(&Progress::default(), &BTreeMap::new(), &runs);
        let i = st.iter().find(|s| s.name == INTREPID).unwrap();
        assert_eq!(i.have, 1);
        let n = st.iter().find(|s| s.name == NESTS).unwrap();
        assert_eq!(n.steps.iter().find(|x| x.name == "Citadel").unwrap().count, Some(2));
        assert!(!n.steps.iter().find(|x| x.name == "Citadel").unwrap().done);
    }

    /// Every challenge in a list can be finished: a total has no steps, others at least `need` of them.
    fn check_list(d: &Data) {
        for c in &d.challenges {
            if c.mode == Mode::Total { assert!(c.steps.is_empty() && c.need > 0, "{}", c.name); }
            else { assert!(!c.steps.is_empty() && c.steps.len() as u32 >= c.need, "{}", c.name); }
        }
        assert!(d.rewards.windows(2).all(|w| w[0].0 <= w[1].0), "rewards in order");
    }

    /// A list made by `tools/build_challenges_poe2.mjs --out <file>` reads:
    /// `CHALLENGES_FILE=<file> cargo test -p filter-core challenge_file -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn challenge_file() {
        let d = parse(&std::fs::read_to_string(std::env::var("CHALLENGES_FILE").unwrap()).unwrap()).unwrap();
        check_list(&d);
        let st = status(&Progress::default(), &BTreeMap::new(), &Runs::new());
        eprintln!("{} challenges, {} rewards; with this list in use the page would show {} (PoE 1's built-in here)", d.challenges.len(), d.rewards.len(), st.len());
    }

    #[test]
    fn poe2_list_reads() {
        let d = parse(builtin(true)).unwrap();
        assert!(!d.league.is_empty());
        check_list(&d);
        // With no list yet, nothing to plan or drop.
        let st: Vec<Status> = Vec::new();
        assert!(plan(&st, 4).is_empty());
        assert!(setup_parts(&st).is_empty());
        assert!(thread_picks(&st).is_empty());
    }

    #[test]
    fn setup_parts_drop_when_done() {
        let mut p = Progress::default();
        for c in [TANGLED, WOVEN, AUTHORITIES, GRAND] { p.done.insert(c.into()); }
        let st = status(&p, &Default::default(), &Default::default());
        let parts = setup_parts(&st);
        let threads = parts.iter().find(|x| x.what == "Threads in the map device").unwrap();
        assert!(threads.need.is_empty(), "{:?}", threads.need);
        assert!(threads.done.contains(&TANGLED.to_string()));
        assert!(!parts.iter().find(|x| x.what == "A Fate on the map boss").unwrap().need.is_empty());
    }

    #[test]
    fn last_map_before_it_finishes() {
        // His 10 Dec state at 19:29: Woven Wonders 4/5 with Ultimatum and Betrayal at 9/10, Atlas Authorities done.
        let mut p = Progress::default();
        p.done.insert(AUTHORITIES.into());
        let mut st = status(&p, &BTreeMap::new(), &Runs::new());
        let w = st.iter_mut().find(|s| s.name == WOVEN).unwrap();
        for x in w.steps.iter_mut() {
            match x.name.as_str() {
                "Ritual" | "Breach" | "Blight" | "Abyss" => { x.done = true; x.count = Some(10); }
                "Ultimatum" | "Betrayal" => x.count = Some(9),
                _ => x.count = Some(0),
            }
        }
        w.have = 4;
        let (last, drop) = last_map(&st);
        let woven = last.iter().find(|l| l.challenge == WOVEN).expect("Woven Wonders is one map away");
        assert!(woven.finishes, "{woven:?}");
        let mut s = woven.steps.clone(); s.sort();
        assert_eq!(s, vec!["Betrayal 9/10", "Ultimatum 9/10"]);
        eprintln!("{last:?} drop {drop:?}");
        assert!(drop.contains(&"Ultimatum Threads".to_string()) && drop.contains(&"Betrayal Threads".to_string()), "{drop:?}");
        // Nothing near the end: nothing said.
        let fresh = status(&Progress::default(), &BTreeMap::new(), &Runs::new());
        assert!(last_map(&fresh).0.is_empty());
    }

    #[test]
    fn one_run_many_challenges() {
        let st = status(&Progress::default(), &BTreeMap::new(), &Runs::new());
        let run = RunSpec { map: "Maze of the Minotaur".into(), tier: 16, rare: true, drops: 110, thread: Some("Ritual".into()), threads: 8,
            fate: Some("Sanguine".into()), fate_tier: 3, maven: true, ..Default::default() };
        let hits: BTreeSet<String> = map_hits(&run, &st).into_iter().map(|h| h.challenge).collect();
        for c in [FORETOLD, SIGIL, TANGLED, ADVENTURE, OTHERWORLDLY, AUTHORITIES, WOVEN, GRAND, BRANDING, OMENS] {
            assert!(hits.contains(c), "{c}");
        }
        assert!(!map_hits(&run, &st).iter().any(|h| h.challenge == INTREPID), "Maze of the Minotaur isn't Maze");
        let plans = plan(&st, 3);
        assert_eq!(plans.len(), 3);
        assert!(plans[0].score >= 10, "{:?}", plans[0]);
        // Done challenges drop out.
        let mut manual = BTreeMap::new();
        manual.insert(OMENS.to_string(), true);
        let st = status(&Progress::default(), &manual, &Runs::new());
        assert!(!map_hits(&run, &st).iter().any(|h| h.challenge == OMENS));
    }
}
