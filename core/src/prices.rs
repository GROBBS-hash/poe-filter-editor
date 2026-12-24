//! Price tiering: sorts items into your own value tiers using poe.ninja
//! prices (from the app's hourly price file) and writes filter blocks for them.
//! Your manual edits stay on top; price tiers come next; NeverSink after that.

use crate::rules::{style_actions, Beam, CustomStyle, Minimap, Sound};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PriceItem {
    pub name: String,
    pub base: String,
    pub cat: String,
    pub value: f64,
    #[serde(default)]
    pub variant: Option<String>,
    #[serde(default)]
    pub listings: Option<u32>,
    /// poe.ninja's last 7 days: % change each day from a week ago (oldest first), and the total change.
    #[serde(default)]
    pub trend: Option<Vec<f64>>,
    #[serde(default)]
    pub change: Option<f64>,
    /// poe.ninja exchange items: how much was traded recently, in the file's unit (value x number sold).
    #[serde(default)]
    pub volume: Option<f64>,
}

impl PriceItem {
    /// Roughly how many were sold recently (exchange items only).
    pub fn sold(&self) -> Option<f64> { self.volume.filter(|_| self.value > 0.0).map(|v| v / self.value) }
}

/// A divination card's price only counts if people really trade it: under this many sold recently AND worth
/// less than THIN_CAP, poe.ninja's number is a guess from a sale or two (21 Nov: The Calling, "5c", 2 sold, 1c
/// listings unsold). Rare but valuable cards (Father's Love, The Miracle) keep their price.
pub const THIN_SOLD: f64 = 5.0;
pub const THIN_CAP: f64 = 50.0;
pub fn thin_card(it: &PriceItem) -> bool { thin_card_at(it, THIN_SOLD) }
/// The same with his own "really sells" number (Tiers > Divination cards; 0 = every card counts).
pub fn thin_card_at(it: &PriceItem, min_sold: f64) -> bool {
    it.cat == "DivinationCard" && it.value < THIN_CAP && it.sold().is_some_and(|n| n < min_sold)
}

/// A divination card poe.ninja has no line for: nobody bought one lately (it lists every card that traded). False when
/// the file has too few cards to tell (no list that day).
pub fn unsold_card(file: &PriceFile, name: &str) -> bool {
    let mut cards = file.items.iter().filter(|i| i.cat == "DivinationCard" && i.volume.is_some());
    cards.clone().nth(99).is_some() && !cards.any(|i| i.name == name)
}

/// Cards that don't count at that number, dearest first: (name, value, sold).
pub fn thin_cards(file: &PriceFile, min_sold: f64) -> Vec<(String, f64, f64)> {
    let mut v: Vec<_> = file.items.iter().filter(|i| i.value > 0.0 && thin_card_at(i, min_sold))
        .map(|i| (i.name.clone(), i.value, i.sold().unwrap_or(0.0))).collect();
    v.sort_by(|a, b| b.1.total_cmp(&a.1));
    v
}

/// An item's price trend for the price window: the week's line and its total % change.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Trend {
    pub points: Vec<f64>,
    pub change: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PriceFile {
    pub game: String,
    pub league: String,
    #[serde(default)]
    pub league_name: Option<String>,
    pub updated: String,
    /// "chaos" (PoE 1) or "exalted" (PoE 2).
    pub unit: String,
    pub items: Vec<PriceItem>,
    /// Bases to craft on (PoE 1).
    #[serde(default)]
    pub bases: Vec<crate::bases::BasePrice>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
pub enum Group { Uniques, DivinationCards, Currency, Other }

impl Group {
    pub const ALL: [Group; 4] = [Group::Uniques, Group::DivinationCards, Group::Currency, Group::Other];
    pub fn title(self) -> &'static str {
        match self {
            Group::Uniques => "Uniques",
            Group::DivinationCards => "Divination cards",
            Group::Currency => "Currency & league items",
            Group::Other => "Other",
        }
    }
    pub fn of(cat: &str) -> Option<Group> {
        if cat.starts_with("Unique") {
            return Some(Group::Uniques);
        }
        match cat {
            "DivinationCard" => Some(Group::DivinationCards),
            "Incubator" | "Invitation" | "Memory" | "Vial" | "Corpse" | "Wombgift" => Some(Group::Other),
            // Priced for the stash scan only, not for filter price tiers.
            "SkillGem" | "Map" | "BlightedMap" | "BlightRavagedMap" | "Beast" => None,
            // Everything else poe.ninja prices on its exchange.
            _ => Some(Group::Currency),
        }
    }
    /// Extra conditions so a tier only catches the right kind of item.
    fn conditions(self) -> Vec<String> {
        match self {
            Group::Uniques => vec!["Rarity Unique".into()],
            Group::DivinationCards => vec!["Class == \"Divination Cards\"".into()],
            _ => vec![],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Tier {
    /// Worth at least this much (in the price file's unit).
    pub min: f64,
    pub style: CustomStyle,
    /// Worth at least this many Divine Orbs instead (follows the Divine's live price; the ladder's top two steps).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub divines: Option<f64>,
}
impl Tier {
    /// The worth line in the file's unit today.
    pub fn worth(&self, file: &PriceFile) -> f64 {
        match self.divines {
            Some(d) => price_of(file, None, "Divine Orb", "Currency").filter(|v| *v > 0.0).map_or(f64::INFINITY, |v| d * v),
            None => self.min,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct GroupSettings {
    pub group: Group,
    pub enabled: bool,
    /// Highest first is not required; they're sorted when used.
    pub tiers: Vec<Tier>,
    /// Hide priced items worth less than this (unpriced items are left to NeverSink).
    #[serde(default)]
    pub hide_below: Option<f64>,
    /// Cards: only ones with at least this many sold recently count (None = THIN_SOLD, 0 = all of them).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min_sold: Option<f64>,
    /// A stack counts at its total worth (15 Dec: "30 alchemy worth a chaos should look like a chaos"): each tier also
    /// catches stacks of cheaper items big enough to reach it.
    #[serde(default)]
    pub whole_stack: bool,
}
impl GroupSettings {
    pub fn really_sells(&self) -> f64 { self.min_sold.unwrap_or(THIN_SOLD) }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PriceSettings {
    pub enabled: bool,
    pub groups: Vec<GroupSettings>,
    /// "Hide if worth under N" per Tiers page section (key "currency->corpses" style type path), 23 Nov:
    /// "only show corpses worth x chaos". Works with price tiers off, like the groups' hide_below.
    #[serde(default)]
    pub section_hide: BTreeMap<String, f64>,
    /// With a "hide if worth under" line: always show stacks of at least N, whatever they're worth (24 Nov, Threads:
    /// "sometimes they drop in stacks").
    #[serde(default)]
    pub section_stack: BTreeMap<String, u32>,
    /// Make bases listed at this much or more stand out (None = off; works with price tiers off).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bases_min: Option<f64>,
    /// Influenced ones too.
    #[serde(default)]
    pub bases_influenced: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bases_style: Option<CustomStyle>,
    /// Uniques by how much Thaumaturgic Dust they give (PoE 1, works with price tiers off).
    #[serde(default = "crate::dust::default_settings")]
    pub dust: crate::dust::DustSettings,
}

/// The Threads page's key in section_hide / section_stack. NeverSink has no Threads section (they sit in Fragments
/// tier 3 with the Goddess items), so the page lists every item poe.ninja prices as a Thread.
pub const THREADS_KEY: &str = "threads";

/// Every Thread poe.ninja prices, cheapest first.
pub fn thread_prices(file: &PriceFile) -> Vec<(String, f64)> {
    let mut out: Vec<(String, f64)> = file.items.iter().filter(|i| i.cat == "Thread" && i.value > 0.0).map(|i| (i.name.clone(), i.value)).collect();
    out.sort_by(|a, b| a.1.total_cmp(&b.1));
    out.dedup_by(|a, b| a.0 == b.0);
    out
}

fn look(size: u32, text: [u8; 4], border: [u8; 4], bg: [u8; 4], beam: &str, icon: (u8, &str, &str), sound: Sound) -> CustomStyle {
    CustomStyle {
        font_size: size, text, border: Some(border), background: bg,
        beam: Some(Beam { colour: beam.into(), temp: false }),
        minimap: Some(Minimap { size: icon.0, colour: icon.1.into(), shape: icon.2.into() }),
        sound,
        label_hidden: false,
    }
}

/// The six-step value ladder (15 Dec, he picked design C from mockups/currency-stack-tiers.html): 10 Divines, 1 Divine,
/// then 50 / 20 / 5 / 1 in the file's unit (chaos in PoE 1, exalted in PoE 2). Size, colour, beam and sound all climb together.
pub fn ladder() -> Vec<Tier> {
    let snd = |id: &str, volume: u32| Sound::Builtin { id: id.into(), volume };
    let step = |min: f64, divines: Option<f64>, style: CustomStyle| Tier { min, style, divines };
    vec![
        step(10.0, Some(10.0), look(45, [255, 255, 255, 255], [255, 255, 255, 255], [140, 40, 200, 255], "Purple", (0, "Purple", "Star"), snd("6", 300))),
        step(1.0, Some(1.0), look(45, [255, 0, 0, 255], [255, 0, 0, 255], [255, 255, 255, 255], "Red", (0, "Red", "Star"), snd("6", 300))),
        step(50.0, None, look(44, [255, 255, 255, 255], [255, 255, 255, 255], [240, 90, 35, 255], "Orange", (0, "Orange", "Diamond"), snd("1", 300))),
        step(20.0, None, look(42, [0, 0, 0, 255], [0, 0, 0, 255], [255, 210, 60, 255], "Yellow", (1, "Yellow", "Circle"), snd("2", 250))),
        step(5.0, None, look(39, [255, 255, 255, 255], [255, 255, 255, 255], [50, 50, 50, 255], "White", (2, "White", "Circle"), snd("3", 200))),
        step(1.0, None, CustomStyle { font_size: 36, text: [230, 230, 230, 255], border: Some([120, 120, 120, 255]), background: [20, 20, 20, 240],
            beam: None, minimap: Some(Minimap { size: 2, colour: "Grey".into(), shape: "Circle".into() }), sound: snd("4", 150), label_hidden: false }),
    ]
}

/// The sounds a filter gives a section's ranked tiers, best first (15 Dec: his Diablo 2 filter, moved onto NeverSink, has
/// D2 sounds on currency s/a/b/c/d/e and uniques t1/t2/t3, and price tiers should start with those, not the game's).
/// Ranked tiers are NeverSink's letter tiers (s, a, b...) and numbered ones (t1, t2...). Empty unless at least one is a
/// sound file of your own: a filter with NeverSink's own sounds keeps the price tiers' usual ones.
pub fn house_sounds(segs: &[crate::filter::Segment], section: &str) -> Vec<Sound> {
    let ranked = |t: &str| matches!(t, "s" | "a" | "b" | "c" | "d" | "e" | "f")
        || (t.len() >= 2 && t.starts_with('t') && t[1..].chars().all(|c| c.is_ascii_digit()));
    let mut seen: Vec<String> = vec![];
    let mut out = vec![];
    for s in segs {
        let crate::filter::Segment::Block(b) = s else { continue };
        if b.visibility != "Show" || b.type_path.len() != 1 || b.type_path[0] != section { continue; }
        let Some(tier) = b.tier.as_deref().filter(|t| ranked(t)) else { continue };
        if seen.iter().any(|x| x == tier) { continue; }
        seen.push(tier.to_string());
        let Some(snd) = b.lines.iter().find_map(|l| sound_of_line(l.trim())) else { continue };
        out.push(snd);
    }
    if !out.iter().any(|s| matches!(s, Sound::Custom { .. })) { return vec![]; }
    // A pack filter often keeps the game's voiced drop sounds ("Divine Orb!") on its top tiers (his D2 file does, on
    // currency s/a/b/c). He wants the pack's sounds there (15 Dec), so each game sound becomes one of the pack's own
    // sounds, taken from its most important blocks anywhere in the filter (biggest look first), not used twice.
    let mut spare = pack_pool(segs).into_iter();
    for s in out.iter_mut() {
        if matches!(s, Sound::Builtin { .. }) { if let Some(x) = spare.next() { *s = x; } }
    }
    out
}

/// A pack filter's own sounds, most important first (biggest look anywhere in the filter), leaving out the ones its
/// currency tiers already play. Empty when the filter has no sound files.
pub fn pack_pool(segs: &[crate::filter::Segment]) -> Vec<Sound> {
    let had = house_sounds_as_is(segs, "currency");
    let mut pool: Vec<(usize, usize, Sound)> = vec![];
    for (i, s) in segs.iter().enumerate() {
        let crate::filter::Segment::Block(b) = s else { continue };
        if b.visibility != "Show" { continue; }
        let Some(snd @ Sound::Custom { .. }) = b.lines.iter().find_map(|l| sound_of_line(l.trim())) else { continue };
        if pool.iter().any(|(_, _, x)| *x == snd) || had.contains(&snd) { continue; }
        let lvl = crate::themes::level_of(&crate::evaluate::style_of(&b.lines)) as usize;
        pool.push((lvl, i, snd));
    }
    pool.sort_by_key(|(l, i, _)| (*l, *i));
    pool.into_iter().map(|(_, _, s)| s).collect()
}

/// The game's voiced drop sounds ("Regal Orb!") in your edits become the pack's own sounds, by worth (15 Dec: his D2
/// file kept them on Mirror, Divine, Vaal, Regal, Alchemy and currency s..c, and he wants D2 sounds throughout). Uses
/// the same order as the price tiers, so Divine's tier and the top price tier play the same sound. Returns how many
/// changed.
pub fn swap_voiced(rules: &mut [crate::rules::Rule], pool: &[Sound]) -> usize {
    if pool.is_empty() { return 0; }
    let rank = |id: &str| match id {
        "ShMirror" | "ShDivine" => 0, "ShGeneral" => 1, "ShChaos" => 2, "ShExalted" => 3, "ShVaal" => 4,
        "ShRegal" => 5, "ShAlchemy" => 6, "ShFusing" => 7, "ShBlessed" => 8, _ => 9,
    };
    let mut n = 0;
    for r in rules.iter_mut() {
        let acts = match r {
            crate::rules::Rule::Override { actions, .. } => actions,
            crate::rules::Rule::Tier { actions: Some(a), .. } => a,
            _ => continue,
        };
        for l in acts.iter_mut() {
            let mut w = l.split_whitespace();
            let (Some(k), Some(id)) = (w.next(), w.next()) else { continue };
            if !matches!(k, "PlayAlertSound" | "PlayAlertSoundPositional") || !id.starts_with("Sh") { continue; }
            let vol = w.next().unwrap_or("300").to_string();
            let Some(Sound::Custom { file, .. }) = pool.get(rank(id)).or(pool.last()) else { continue };
            *l = format!("CustomAlertSound \"{file}\" {vol}");
            n += 1;
        }
    }
    n
}

/// What `house_sounds` gave before game sounds were swapped for the pack's (0.2.230): tiers still on those count as
/// untouched too.
pub fn house_sounds_as_is(segs: &[crate::filter::Segment], section: &str) -> Vec<Sound> {
    let ranked = |t: &str| matches!(t, "s" | "a" | "b" | "c" | "d" | "e" | "f")
        || (t.len() >= 2 && t.starts_with('t') && t[1..].chars().all(|c| c.is_ascii_digit()));
    let mut seen: Vec<String> = vec![];
    let mut out = vec![];
    for s in segs {
        let crate::filter::Segment::Block(b) = s else { continue };
        if b.visibility != "Show" || b.type_path.len() != 1 || b.type_path[0] != section { continue; }
        let Some(tier) = b.tier.as_deref().filter(|t| ranked(t)) else { continue };
        if seen.iter().any(|x| x == tier) { continue; }
        seen.push(tier.to_string());
        if let Some(snd) = b.lines.iter().find_map(|l| sound_of_line(l.trim())) { out.push(snd); }
    }
    out
}

fn sound_of_line(l: &str) -> Option<Sound> {
    let mut w = l.split_whitespace();
    let key = w.next()?;
    let vol = |x: Option<&str>| x.and_then(|v| v.parse().ok()).unwrap_or(300u32);
    match key {
        "PlayAlertSound" | "PlayAlertSoundPositional" => { let id = w.next()?.to_string(); Some(Sound::Builtin { id, volume: vol(w.next()) }) }
        "CustomAlertSound" | "CustomAlertSoundOptional" => {
            let mut q = l.split('"');
            let file = q.nth(1)?.to_string();
            Some(Sound::Custom { file, volume: vol(q.next().and_then(|r| r.split_whitespace().next())) })
        }
        _ => None,
    }
}

/// Puts a filter's own sounds on tiers that still have the sounds they started with (`fresh`): tier n gets the n-th.
/// A tier whose sound you changed keeps yours.
pub fn use_house_sounds(tiers: &mut [Tier], fresh: &[Tier], house: &[Sound]) {
    if house.is_empty() || tiers.len() != fresh.len() { return; }
    if tiers.iter().zip(fresh).any(|(a, b)| !same_sound(&a.style.sound, &b.style.sound)) { return; }
    use_house_sounds_on(tiers, house);
}

/// Same, when the tiers' sounds are exactly `was` (what an earlier version put there).
pub fn replace_sounds(tiers: &mut [Tier], was: &[Sound], house: &[Sound]) {
    if house.is_empty() || was.len() < tiers.len().min(house.len()) { return; }
    if tiers.iter().zip(was).any(|(a, b)| !same_sound(&a.style.sound, b)) { return; }
    use_house_sounds_on(tiers, house);
}

/// The same sound, wherever its file sits: the sound picker saves "OnlineFilters/malus.wav" where the filter has
/// "malus.wav" (his D2 tiers kept the game's voices on 15 Dec because of that), and the volume doesn't count.
fn same_sound(a: &Sound, b: &Sound) -> bool {
    let name = |f: &str| f.rsplit(['/', '\\']).next().unwrap_or(f).to_ascii_lowercase();
    match (a, b) {
        (Sound::Builtin { id: x, .. }, Sound::Builtin { id: y, .. }) => x == y,
        (Sound::Custom { file: x, .. }, Sound::Custom { file: y, .. }) => name(x) == name(y),
        _ => a == b,
    }
}

fn use_house_sounds_on(tiers: &mut [Tier], house: &[Sound]) {
    for (t, s) in tiers.iter_mut().zip(house) { t.style.sound = s.clone(); }
}

/// Example stacks for the Price tiers page's "on the ground today" strip: (name, stack size, worth of one).
pub fn stack_examples(file: &PriceFile) -> Vec<(String, u32, f64)> {
    let list: &[(&str, u32)] = if file.unit == "chaos" {
        &[("Divine Orb", 1), ("Orb of Annulment", 4), ("Chromatic Orb", 12), ("Chaos Orb", 5), ("Orb of Alchemy", 30), ("Orb of Transmutation", 40), ("Chaos Orb", 1), ("Orb of Alchemy", 3)]
    } else {
        &[("Divine Orb", 1), ("Greater Exalted Orb", 13), ("Chaos Orb", 3), ("Orb of Alchemy", 4), ("Exalted Orb", 6), ("Chaos Orb", 1), ("Regal Orb", 8), ("Orb of Transmutation", 5)]
    };
    list.iter().filter_map(|(n, k)| price_of(file, None, n, "Currency").filter(|v| *v > 0.0).map(|v| (n.to_string(), *k, v))).collect()
}

/// Sensible starting tiers: big and loud for the best, calmer further down.
pub fn default_settings(unit: &str) -> PriceSettings {
    let (t1, t2, t3) = if unit == "chaos" { (100.0, 20.0, 5.0) } else { (500.0, 100.0, 20.0) };
    let tiers = |sound1: &str| vec![
        Tier { min: t1, style: look(45, [255, 0, 0, 255], [255, 0, 0, 255], [255, 255, 255, 255], "Red", (0, "Red", "Star"),
            Sound::Builtin { id: sound1.into(), volume: 300 }), divines: None },
        Tier { min: t2, style: look(42, [0, 0, 0, 255], [0, 0, 0, 255], [255, 210, 60, 255], "Yellow", (1, "Yellow", "Diamond"),
            Sound::Builtin { id: "2".into(), volume: 250 }), divines: None },
        Tier { min: t3, style: look(38, [255, 255, 255, 255], [255, 255, 255, 255], [40, 40, 40, 240], "White", (2, "White", "Circle"),
            Sound::Default), divines: None },
    ];
    PriceSettings {
        enabled: false,
        groups: Group::ALL.iter().map(|g| GroupSettings {
            group: *g,
            enabled: matches!(g, Group::Uniques | Group::DivinationCards),
            // Tier 1 always gets NeverSink's tier 1 sound: the classic Divine Orb drop. Currency: the six-step ladder.
            tiers: if *g == Group::Currency { ladder() } else { tiers("6") },
            hide_below: None,
            min_sold: None,
            whole_stack: *g == Group::Currency,
        }).collect(),
        section_hide: BTreeMap::new(),
        section_stack: BTreeMap::new(),
        bases_min: None,
        bases_influenced: false,
        bases_style: None,
        dust: crate::dust::default_settings(),
    }
}

/// Hide rules for the Tiers page's "hide if worth under" lines: every item listed in that NeverSink section that
/// poe.ninja prices under the line. A stack counts at its total worth (5 x 1c corpses stay when the line is 4c).
/// Items poe.ninja doesn't price are left to NeverSink.
pub fn section_hide_blocks(segs: &[crate::filter::Segment], hides: &BTreeMap<String, f64>, stacks: &BTreeMap<String, u32>, file: &PriceFile, nl: &str) -> String {
    let u = unit_short(&file.unit);
    let mut out = String::new();
    // Threads sit in NeverSink's Fragments, but have a page of their own: only its line decides them (24 Nov: he
    // unticked it and Fragments' "under 4c" line still hid them).
    let threads: std::collections::BTreeSet<String> = thread_prices(file).into_iter().map(|(n, _)| n).collect();
    for (key, limit) in hides {
        // "Always show stacks of N+": a cheap item's stack shows from N even when it's worth less than the line.
        let cap = stacks.get(key).copied().filter(|n| *n > 1).unwrap_or(5000);
        let (title, bases): (String, Vec<String>) = if key == THREADS_KEY {
            ("Threads".into(), thread_prices(file).into_iter().map(|(n, _)| n).collect())
        } else {
            let path: Vec<String> = key.split("->").map(String::from).collect();
            let Some(sec) = crate::tiers::section_at(segs, &path) else { continue };
            (crate::tiers::section_title(&path).unwrap_or_else(|| key.clone()), sec.tiers.iter().flat_map(|t| t.bases.iter().cloned()).collect())
        };
        let mut by_stack: BTreeMap<u32, Vec<String>> = BTreeMap::new();
        let mut seen = std::collections::BTreeSet::new();
        for b in &bases {
            if !seen.insert(b.clone()) || (key != THREADS_KEY && threads.contains(b)) { continue; }
            let Some(v) = price_of(file, None, b, "Normal").filter(|v| *v > 0.0) else { continue };
            if v >= *limit { continue; }
            by_stack.entry(((limit / v).ceil().min(5000.0) as u32).min(cap)).or_default().push(b.clone());
        }
        for (need, names) in by_stack {
            let refs: Vec<&String> = names.iter().collect();
            out.push_str(&format!("Hide # Price: {title} worth under {limit}{u}{nl}"));
            if need > 1 { out.push_str(&format!("    StackSize < {need}{nl}")); }
            out.push_str(&format!("    BaseType == {}{nl}", base_list(&refs)));
            out.push_str(&format!("    DisableDropSound True{nl}{nl}"));
        }
    }
    out
}

/// Replica uniques only come from Heist, and Foulborn ones from their league mechanic: neither drops as a
/// plain unique on the ground, so their prices mustn't decide how loud a base's ground drops are.
pub fn drops_on_ground(name: &str) -> bool {
    !name.starts_with("Replica ") && !name.starts_with("Foulborn ")
}

/// PoE 2's upgraded bases ("Runemastered Torment Jacket"): poe.ninja and the trade site list uniques on them, but the
/// game's filter doesn't know them all, and one it doesn't know stops the whole filter loading (24 Dec 2026, "No base
/// types found exactly matching"). NeverSink names none of them, so no rule of ours does either: such a unique keeps
/// NeverSink's own look for uniques.
fn filter_knows(base: &str) -> bool { !base.starts_with("Runemastered ") && !base.starts_with("Runeforged ") }

/// Every unique that drops on this base, with its price, most valuable first (for "what could this be?").
pub fn uniques_on_base(file: &PriceFile, base: &str) -> Vec<(String, f64)> {
    let mut out: Vec<(String, f64)> = Vec::new();
    for it in file.items.iter().filter(|i| i.cat.starts_with("Unique") && i.base == base && drops_on_ground(&i.name)) {
        match out.iter_mut().find(|(n, _)| *n == it.name) {
            Some(e) => if it.value > e.1 { e.1 = it.value },
            None => out.push((it.name.clone(), it.value)),
        }
    }
    out.sort_by(|a, b| b.1.total_cmp(&a.1));
    out
}

/// The cheapest ground-drop unique on each base that has more than one unique.
fn cheapest_unique_by_base(file: &PriceFile) -> BTreeMap<String, f64> {
    let mut by: BTreeMap<String, Vec<(&str, f64)>> = BTreeMap::new();
    for it in file.items.iter().filter(|i| i.cat.starts_with("Unique") && drops_on_ground(&i.name) && filter_knows(&i.base)) {
        by.entry(it.base.clone()).or_default().push((&it.name, it.value));
    }
    // Versions of one unique count too (Voices).
    by.into_iter().filter(|(_, l)| l.iter().any(|(n, v)| *n != l[0].0 || *v != l[0].1))
        .map(|(b, l)| (b, l.iter().map(|x| x.1).fold(f64::INFINITY, f64::min))).collect()
}

/// Value of each base type in a group. Uniques sharing a base take the most
/// valuable one, so hiding or downgrading a base never loses a good unique.
pub fn values_by_base(file: &PriceFile, group: Group) -> BTreeMap<String, f64> { values_by_base_at(file, group, THIN_SOLD) }
pub fn values_by_base_at(file: &PriceFile, group: Group, min_sold: f64) -> BTreeMap<String, f64> {
    let mut m: BTreeMap<String, f64> = BTreeMap::new();
    let unit = unit_item(&file.unit);
    for it in file.items.iter().filter(|i| Group::of(&i.cat) == Some(group) && (group != Group::Uniques || drops_on_ground(&i.name) && filter_knows(&i.base))) {
        let key = if group == Group::Uniques { it.base.clone() } else { it.name.clone() };
        // A card hardly anyone trades counts as worth nothing (see thin_card). The unit's own orb is worth exactly 1.
        let value = if thin_card_at(it, min_sold) { 0.0 } else if group != Group::Uniques && it.name == unit { 1.0 } else { it.value };
        let e = m.entry(key).or_insert(0.0);
        if value > *e { *e = value; }
    }
    m
}

/// How big a stack of each card it takes to reach the worth line (0 = none does: no price, or it doesn't really sell).
/// (24 Nov: for a few hours stacks of 2+ counted whatever they sold, for 2 x The Pack Leader at "8c"; then 3 x The Lich
/// showed, 85 sellers and 4 sold, so how much must sell became his setting.)
fn card_stacks(file: &PriceFile, limit: f64, min_sold: f64) -> BTreeMap<String, u32> {
    let mut m: BTreeMap<String, u32> = BTreeMap::new();
    for it in file.items.iter().filter(|i| Group::of(&i.cat) == Some(Group::DivinationCards)) {
        let need = if it.value > 0.0 && !thin_card_at(it, min_sold) { (limit / it.value).ceil().clamp(1.0, 1000.0) as u32 } else { 0 };
        let e = m.entry(it.name.clone()).or_insert(need);
        if need > 0 && (*e == 0 || need < *e) { *e = need; }
    }
    m
}

/// Stack sizes a whole-stack rule can ask for: every size up to 20 (13 Greater Exalted worth a Divine must count as one),
/// then the stack it takes is rounded up to one of these, so each tier needs only so many rules. Past the last, no stack
/// drops that big.
const STACK_STEPS: [u32; 25] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25, 30, 40, 50, 70, 100];

/// How big a stack of an item worth `each` it takes to be worth `line` (rounded up to a STACK_STEPS size), if any.
pub fn stack_needed(line: f64, each: f64) -> Option<u32> {
    if each <= 0.0 { return None; }
    let need = (line / each - 1e-9).ceil().max(1.0);
    if need <= 1.0 { return Some(1); }
    STACK_STEPS.iter().copied().find(|s| *s as f64 >= need)
}

fn base_list(names: &[&String]) -> String {
    names.iter().map(|n| format!("\"{}\"", n.replace('"', ""))).collect::<Vec<_>>().join(" ")
}

/// The orb prices are counted in. It's worth exactly 1, whatever poe.ninja says: on 19 Dec its file had the Exalted Orb at
/// 0.9998 exalted, so it dropped out of his "1ex+" price tier and its look and sound changed by themselves.
pub fn unit_item(unit: &str) -> &'static str {
    match unit { "chaos" => "Chaos Orb", "exalted" => "Exalted Orb", "divine" => "Divine Orb", _ => "" }
}

pub fn unit_short(unit: &str) -> &'static str {
    match unit { "chaos" => "c", "exalted" => "ex", "divine" => "div", _ => "" }
}

/// Filter blocks for your price tiers (empty if switched off).
/// The price rules for the filter: tiers (when price tiers are on) and "hide if worth under" (a group's own
/// setting, which also works with price tiers off: the Tiers page sets it for divination cards and uniques).
pub fn price_blocks(settings: &PriceSettings, file: &PriceFile, nl: &str) -> String {
    let hides = settings.groups.iter().any(|g| g.hide_below.is_some() && g.group != Group::Currency);
    if !settings.enabled && !hides {
        return String::new();
    }
    let u = unit_short(&file.unit);
    let mut out = format!("# Price tiers from poe.ninja ({}, {}). Rebuilt when prices update.{nl}{nl}", file.league, file.updated);
    for g in &settings.groups {
        let tiers_on = settings.enabled && g.enabled;
        if !tiers_on && g.hide_below.is_none() { continue; }
        let values = values_by_base_at(file, g.group, g.really_sells());
        // Each tier with its worth line today (the ladder's Divine steps follow the Divine's price), highest first.
        let mut tiers: Vec<Tier> = g.tiers.iter().map(|t| Tier { min: t.worth(file), ..t.clone() }).filter(|t| t.min.is_finite()).collect();
        tiers.sort_by(|a, b| b.min.partial_cmp(&a.min).unwrap_or(std::cmp::Ordering::Equal));
        // Uniques: a base where one unique is worth a lot and another next to nothing (often a boss-only drop
        // next to a common one) goes no higher than tier 2, so it doesn't play the top tier's sound every time.
        let cheapest = if g.group == Group::Uniques { cheapest_unique_by_base(file) } else { BTreeMap::new() };
        let tier_of = |base: &str, v: f64| -> Option<usize> {
            let i = tiers.iter().position(|t| v >= t.min)?;
            let mixed = cheapest.get(base).is_some_and(|c| *c < tiers[0].min);
            Some(if i == 0 && mixed && tiers.len() > 1 { 1 } else { i })
        };
        for (i, t) in tiers.iter().enumerate().filter(|_| tiers_on) {
            // Whole stacks: (stack size it takes, items); 1 = one is enough.
            let mut by_stack: BTreeMap<u32, Vec<&String>> = BTreeMap::new();
            for (k, v) in &values {
                let own = tier_of(k, *v);
                if own == Some(i) { by_stack.entry(1).or_default().push(k); }
                else if g.whole_stack && *v > 0.0 && own.is_none_or(|o| o > i) {
                    if let Some(need) = stack_needed(t.min, *v).filter(|n| *n > 1) { by_stack.entry(need).or_default().push(k); }
                }
            }
            let worth = if t.min >= 100.0 { format!("{}", t.min.round()) } else { format!("{}", (t.min * 100.0).round() / 100.0) };
            // Biggest stacks first: same look, so the order only keeps the file easy to read.
            for (need, names) in by_stack.into_iter().rev() {
                if need > 1 { out.push_str(&format!("Show # Price tier {}: {} worth {worth}{u}+ (stacks of {need}+){nl}", i + 1, g.group.title())); }
                else { out.push_str(&format!("Show # Price tier {}: {} worth {worth}{u}+{nl}", i + 1, g.group.title())); }
                for c in g.group.conditions() { out.push_str(&format!("    {c}{nl}")); }
                if need > 1 { out.push_str(&format!("    StackSize >= {need}{nl}")); }
                out.push_str(&format!("    BaseType == {}{nl}", base_list(&names)));
                for a in style_actions(&t.style) { out.push_str(&format!("    {a}{nl}")); }
                out.push_str(nl);
            }
        }
        if let Some(limit) = g.hide_below.filter(|_| g.group != Group::Currency) {
            // Divination cards drop in stacks (Ritual, Harvest...): a stack counts at its total worth, so 3 x 2c
            // cards stay when the line is 5c. Cards are grouped by how big a stack it takes to reach the line.
            let mut by_stack: BTreeMap<u32, Vec<&String>> = BTreeMap::new();
            let stacks = if g.group == Group::DivinationCards { card_stacks(file, limit, g.really_sells()) } else { BTreeMap::new() };
            for (k, _) in values.iter().filter(|(_, v)| **v < limit) {
                let need = stacks.get(k).copied().unwrap_or(0);
                by_stack.entry(need).or_default().push(k);
            }
            for (need, names) in by_stack {
                out.push_str(&format!("Hide # Price: {} worth under {limit}{u}{nl}", g.group.title()));
                for c in g.group.conditions() { out.push_str(&format!("    {c}{nl}")); }
                if need > 1 { out.push_str(&format!("    StackSize < {need}{nl}")); }
                out.push_str(&format!("    BaseType == {}{nl}", base_list(&names)));
                out.push_str(&format!("    DisableDropSound True{nl}{nl}"));
            }
        }
    }
    out
}

/// The other half of the cards' worth line: a card, or a stack of it, worth the line or more shows even where NeverSink's
/// strictness hides that card (24 Nov: 5 x The Master Artisan at 1.18c with the line at 4c got past the line, then uber
/// strict hid it). `segs` = the filter with your changes in it; a step you unticked yourself stays hidden (`rules`).
/// Each takes the look of its own NeverSink step (`themed` recolours it like the rest of the filter).
pub fn card_show_blocks(settings: &PriceSettings, file: &PriceFile, segs: &[crate::filter::Segment], rules: &[crate::rules::Rule],
    themed: &dyn Fn(&mut Vec<crate::filter::Segment>), nl: &str) -> String {
    use crate::{filter::Segment, rules::Rule};
    let Some(g) = settings.groups.iter().find(|g| g.group == Group::DivinationCards) else { return String::new() };
    let Some(limit) = g.hide_below.filter(|l| *l > 0.0) else { return String::new() };
    let values = values_by_base_at(file, Group::DivinationCards, g.really_sells());
    let stacks = card_stacks(file, limit, g.really_sells());
    // Worth this much the price tiers already show it.
    let tiered = (settings.enabled && g.enabled).then(|| g.tiers.iter().map(|t| t.worth(file)).fold(f64::INFINITY, f64::min)).unwrap_or(f64::INFINITY);
    let mut seen = std::collections::BTreeSet::new();
    let mut out = String::new();
    for s in segs {
        let Segment::Block(b) = s else { continue };
        if b.type_path.first().map(String::as_str) != Some("divination") { continue; }
        // Only the plain card lists: rules for some stack sizes only (NeverSink's special stacks) decide nothing here.
        let word = |l: &String| l.trim().split_whitespace().next().unwrap_or("").to_string();
        if b.lines.iter().any(|l| matches!(word(l).as_str(), "StackSize" | "ItemLevel" | "AreaLevel")) { continue; }
        let names: Vec<String> = b.base_types().into_iter().filter(|n| seen.insert(n.clone())).collect();
        if b.visibility != "Hide" { continue; }
        let mine = rules.iter().rev().filter(|r| !r.is_off()).find_map(|r| match r {
            Rule::Tier { type_path, tier, show: Some(sh), .. } if *type_path == b.type_path && b.tier.as_deref() == Some(tier.as_str()) => Some(*sh),
            _ => None,
        });
        if mine == Some(false) { continue; }
        let mut by_stack: BTreeMap<u32, Vec<String>> = BTreeMap::new();
        for n in names {
            if values.get(&n).is_some_and(|v| *v >= tiered) { continue; }
            let Some(need) = stacks.get(&n).copied() else { continue };
            // Past a full set there's no such stack.
            if (1..=100).contains(&need) { by_stack.entry(need).or_default().push(n); }
        }
        if by_stack.is_empty() { continue; }
        let mut look = b.clone();
        look.set_visibility(true);
        let mut one = vec![Segment::Block(look)];
        themed(&mut one);
        let style = match one.first() { Some(Segment::Block(x)) => x.style_lines(), _ => b.style_lines() };
        for (need, names) in by_stack {
            let refs: Vec<&String> = names.iter().collect();
            out.push_str(&format!("Show # Price: {} worth {limit}{} or more{nl}", Group::DivinationCards.title(), unit_short(&file.unit)));
            for c in Group::DivinationCards.conditions() { out.push_str(&format!("    {c}{nl}")); }
            if need > 1 { out.push_str(&format!("    StackSize >= {need}{nl}")); }
            out.push_str(&format!("    BaseType == {}{nl}", base_list(&refs)));
            for l in &style { out.push_str(&format!("    {l}{nl}")); }
            out.push_str(nl);
        }
    }
    out
}

/// What to multiply this file's prices by to get chaos: 1 for PoE 1; PoE 2's are in exalted (25 Nov: they were shown as
/// chaos, with a Chaos Orb counted as 1 exalted while it was worth 27).
pub fn chaos_per_unit(file: &PriceFile) -> f64 {
    if file.unit == "chaos" { return 1.0; }
    price_of(file, None, "Chaos Orb", "Currency").filter(|v| *v > 0.0).map_or(1.0, |v| 1.0 / v)
}

/// The price of one item, if poe.ninja has it (for the in-game pop-up).
pub fn price_of(file: &PriceFile, name: Option<&str>, base: &str, rarity: &str) -> Option<f64> {
    if rarity == "Unique" {
        if let Some(n) = name {
            if let Some(u) = unique_price(file, n, base, None) { return Some(u.value); }
        }
        return uniques_on_base(file, base).first().map(|u| u.1);
    }
    if base == unit_item(&file.unit) { return Some(1.0); }
    // Gems are kept at their cheapest version (for stash totals), which would undersell a 20/20 gem here.
    file.items.iter().filter(|i| i.name == base && !i.cat.starts_with("Unique") && i.cat != "SkillGem").map(|i| i.value).reduce(f64::max)
}

/// How many listings poe.ninja's price on a non-exchange item (wombgifts, corpses…) comes from, when that's only a
/// handful: it's then a few people's asking prices, not a market (4 Dec: Mysterious Wombgift "499c" from 1 listing,
/// 20 sellers at 89-178c). Same entry price_of picks.
pub fn thin_listed(file: &PriceFile, base: &str) -> Option<f64> {
    let p = file.items.iter().filter(|i| i.name == base && !i.cat.starts_with("Unique") && i.cat != "SkillGem")
        .max_by(|a, b| a.value.total_cmp(&b.value))?;
    p.volume.is_none().then_some(p.listings?).filter(|n| *n < THIN_LISTED).map(f64::from)
}
const THIN_LISTED: u32 = 10;

/// A named unique's price. Some have versions worth wildly different amounts (25 Nov: Voices 0.86c to 1,030 div, and
/// every one counted as the dearest). `text`: the item's lines, to tell which version it is; unknown, it counts as the
/// cheapest and `high` says what it could be.
#[derive(Debug, Clone, PartialEq)]
pub struct UniquePrice { pub value: f64, pub high: Option<f64> }

pub fn unique_price(file: &PriceFile, name: &str, base: &str, text: Option<&str>) -> Option<UniquePrice> {
    let mut all: Vec<&PriceItem> = file.items.iter().filter(|i| i.name == name && i.cat.starts_with("Unique")).collect();
    // The same name on several bases (Grand Spectrum, Precursor's Emblem): its own base.
    if all.iter().any(|i| i.base == base) { all.retain(|i| i.base == base); }
    if let (Some(t), true) = (text, all.len() > 1) {
        let fits: Vec<&PriceItem> = all.iter().copied().filter(|i| version_fits(i.variant.as_deref(), &all, t)).collect();
        if !fits.is_empty() { all = fits; }
    }
    let low = all.iter().map(|i| i.value).reduce(f64::min)?;
    let high = all.iter().map(|i| i.value).reduce(f64::max).filter(|h| *h > low * 1.5);
    Some(UniquePrice { value: low, high })
}

/// The whole number right before `after` in the text, or right after `before`.
fn number_between(text: &str, before: &str, after: &[&str]) -> Option<u32> {
    let l = text.to_lowercase();
    let mut from = 0;
    while let Some(i) = l[from..].find(before) {
        let rest = &l[from + i + before.len()..];
        let digits: String = rest.chars().take_while(char::is_ascii_digit).collect();
        if !digits.is_empty() && after.iter().any(|a| rest[digits.len()..].starts_with(a)) { return digits.parse().ok(); }
        from += i + before.len();
    }
    None
}

/// Whether an item with these lines is poe.ninja's version ("3 passives", "2 Jewels", "4 Flasks", "Frenzy"). Versions we
/// can't read off the item (Foulborn mods) never fit, so the item keeps its whole range.
fn version_fits(variant: Option<&str>, all: &[&PriceItem], text: &str) -> bool {
    let num = |v: &str| v.split_whitespace().next().and_then(|n| n.parse::<u32>().ok());
    let word = |v: &str| v.split_whitespace().nth(1).unwrap_or("").trim_end_matches('s').to_lowercase();
    let on_item = |kind: &str| match kind {
        "passive" => number_between(text, "adds ", &[" passive skill", " small passive skill"]),
        "jewel" => number_between(text, "has ", &[" abyssal socket"]),
        "flask" => number_between(text, "leftmost ", &[" magic utility flask", " utility flask"]),
        _ => None,
    };
    match variant {
        Some(v) if num(v).is_some() => on_item(&word(v)).is_some() && on_item(&word(v)) == num(v),
        Some(v) if matches!(v, "Endurance" | "Frenzy" | "Power") => text.contains(&format!("{v} Charges")),
        Some(_) => false,
        // The unnamed version next to numbered ones (Voices with 1 passive): the number none of the others have.
        None => {
            let numbered: Vec<&str> = all.iter().filter_map(|i| i.variant.as_deref()).filter(|v| num(v).is_some()).collect();
            let Some(kind) = numbered.first().map(|v| word(v)) else { return false };
            on_item(&kind).is_some_and(|n| numbered.iter().all(|v| num(v) != Some(n)))
        }
    }
}

/// The lines of an item that tell a unique's version, if it has any (see `unique_price`).
pub fn version_lines(text: &str) -> Option<String> {
    let l: Vec<&str> = text.lines().filter(|l| {
        let l = l.to_lowercase();
        l.contains("passive skill") || l.contains("abyssal socket") || l.contains("leftmost") || l.contains(" charges")
    }).collect();
    (!l.is_empty()).then(|| l.join("\n"))
}

/// The week's trend for the same item `price_of` prices (uniques by name, others by base; not gems, which are kept at
/// their cheapest version). The dearest listing wins, like the price.
pub fn trend_of(file: &PriceFile, name: Option<&str>, base: &str, rarity: &str) -> Option<Trend> {
    let pick = |i: &&PriceItem| if rarity == "Unique" { name.is_some_and(|n| i.name == n) && i.cat.starts_with("Unique") }
        else { i.name == base && !i.cat.starts_with("Unique") && i.cat != "SkillGem" };
    // A unique's version isn't known here: no line when its versions differ (it would be some other one's).
    let mut all = file.items.iter().filter(pick);
    let first = all.next()?;
    let rest: Vec<&PriceItem> = all.collect();
    if rarity == "Unique" && rest.iter().any(|i| i.base == first.base && i.variant != first.variant) { return None; }
    let it = std::iter::once(first).chain(rest).max_by(|a, b| a.value.total_cmp(&b.value))?;
    Some(Trend { points: it.trend.clone()?, change: it.change? })
}

#[cfg(test)]
mod tests {
    #[test]
    fn unit_orb_is_worth_exactly_one() {
        let it = |name: &str, value: f64| super::PriceItem { name: name.into(), base: String::new(), cat: "Currency".into(), value, variant: None,
            listings: None, trend: None, change: None, volume: None };
        let f = super::PriceFile { game: "poe2".into(), league: "L".into(), league_name: None, updated: String::new(), unit: "exalted".into(),
            items: vec![it("Exalted Orb", 0.9998), it("Chaos Orb", 13.9)], bases: vec![] };
        assert_eq!(super::values_by_base(&f, super::Group::Currency)["Exalted Orb"], 1.0);
        assert_eq!(super::values_by_base(&f, super::Group::Currency)["Chaos Orb"], 13.9);
        assert_eq!(super::price_of(&f, None, "Exalted Orb", "Currency"), Some(1.0));
    }

    use super::*;
    use crate::{evaluate::status, filter::parse_filter, item::parse_item, rules::apply};

    fn file() -> PriceFile {
        let it = |name: &str, base: &str, cat: &str, value: f64| PriceItem {
            name: name.into(), base: base.into(), cat: cat.into(), value, variant: None, listings: Some(10), trend: None, change: None, volume: None };
        PriceFile {
            game: "poe1".into(), league: "Covens".into(), league_name: None, updated: "now".into(), unit: "chaos".into(), bases: vec![],
            items: vec![
                it("Headhunter", "Leather Belt", "UniqueAccessory", 29584.0),
                it("Wurm's Molt", "Leather Belt", "UniqueAccessory", 1.0),
                it("Goldrim", "Leather Cap", "UniqueArmour", 1.0),
                it("Mageblood", "Heavy Belt", "UniqueAccessory", 20000.0),
                it("Replica Maata's Teaching", "Karui Sceptre", "UniqueWeapon", 125.0),
                it("Maata's Teaching", "Karui Sceptre", "UniqueWeapon", 9.0),
                it("Kaom's Heart", "Glorious Plate", "UniqueArmour", 30.0),
                it("The Doctor", "The Doctor", "DivinationCard", 900.0),
                it("Rain of Chaos", "Rain of Chaos", "DivinationCard", 0.3),
                it("Divine Orb", "Divine Orb", "Currency", 176.0),
            ],
        }
    }

    #[test]
    fn shared_base_uses_best_unique() {
        let v = values_by_base(&file(), Group::Uniques);
        assert_eq!(v["Leather Belt"], 29584.0);
        assert_eq!(price_of(&file(), Some("Wurm's Molt"), "Leather Belt", "Unique"), Some(1.0));
        assert_eq!(price_of(&file(), None, "Leather Belt", "Unique"), Some(29584.0));
        assert_eq!(price_of(&file(), None, "Divine Orb", "Currency"), Some(176.0));
    }

    /// Tiers page "hide items here worth under 4c" on corpses: 1c ones hide unless dropped as a stack of 4+.
    #[test]
    fn threads_worth_line() {
        // 24 Nov: a Threads page with a price line, stacks counting at their total worth, and "always show stacks of N+".
        let mut f = file();
        let it = |name: &str, value: f64| PriceItem { name: name.into(), base: name.into(), cat: "Thread".into(), value, variant: None,
            listings: Some(10), trend: None, change: None, volume: None };
        f.items.push(it("Abyss Thread", 5.5));
        f.items.push(it("Betrayal Thread", 0.3));
        f.items.push(it("Ultimatum Thread", 1.6));
        assert_eq!(thread_prices(&f).first().map(|x| x.0.as_str()), Some("Betrayal Thread"));
        let mut hides = BTreeMap::new();
        hides.insert(THREADS_KEY.to_string(), 2.0);
        let blocks = section_hide_blocks(&[], &hides, &BTreeMap::new(), &f, "\n");
        // 2c line: Betrayal (0.3c) shows from 7, Ultimatum (1.6c) from 2, Abyss always.
        assert!(blocks.contains("StackSize < 7\n    BaseType == \"Betrayal Thread\""), "{blocks}");
        assert!(blocks.contains("StackSize < 2\n    BaseType == \"Ultimatum Thread\""), "{blocks}");
        assert!(!blocks.contains("Abyss"), "{blocks}");
        // "Always show stacks of 3+": Betrayal shows from 3 instead of 7.
        let mut stacks = BTreeMap::new();
        stacks.insert(THREADS_KEY.to_string(), 3);
        let blocks = section_hide_blocks(&[], &hides, &stacks, &f, "\n");
        assert!(blocks.contains("StackSize < 3\n    BaseType == \"Betrayal Thread\""), "{blocks}");
        assert!(blocks.contains("Threads worth under"));
        // The Fragments line leaves Threads alone: they have their own page.
        let segs = parse_filter("Show # $type->fragments $tier->t3\n\tClass == \"Map Fragments\"\n\tBaseType == \"Betrayal Thread\" \"Offering to the Goddess\"\n\tSetFontSize 45\n");
        f.items.push(PriceItem { cat: "Fragment".into(), ..it("Offering to the Goddess", 1.0) });
        let blocks = section_hide_blocks(&segs, &[("fragments".to_string(), 4.0)].into(), &BTreeMap::new(), &f, "\n");
        assert!(blocks.contains("Offering to the Goddess") && !blocks.contains("Thread"), "{blocks}");
    }

    #[test]
    fn card_stacks_worth_the_line_show() {
        let f = PriceFile { bases: vec![], items: vec![
            // Over 5 sold each, so the prices count.
            PriceItem { volume: Some(6.7), ..it_card("The Master Artisan", 1.18) }, PriceItem { volume: Some(100.0), ..it_card("Rain of Chaos", 0.02) },
            PriceItem { volume: Some(900.0), ..it_card("Worth It", 4.5) }, PriceItem { volume: Some(9000.0), ..it_card("Shown Already", 4.5) },
            PriceItem { volume: Some(1.2), ..it_card("Hardly Traded", 1.2) },
            // His, 24 Nov: 4c, under 1 sold.
            PriceItem { volume: Some(0.67), ..it_card("The Pack Leader", 4.0) }, PriceItem { volume: Some(0.67), ..it_card("Low Guess", 0.1) },
        ], ..file() };
        let segs = parse_filter("Show # $type->divination $tier->t3\n\tClass == \"Divination Cards\"\n\tBaseType == \"Shown Already\"\n\tSetFontSize 45\n\nHide # %HS3 $type->divination $tier->t4c\n\tClass == \"Divination Cards\"\n\tBaseType == \"The Master Artisan\" \"Rain of Chaos\" \"Worth It\" \"Hardly Traded\" \"The Pack Leader\" \"Low Guess\"\n\tSetFontSize 40\n\tSetTextColor 0 0 0 255\n");
        let mut s = default_settings("chaos");
        for g in &mut s.groups { if g.group == Group::DivinationCards { g.hide_below = Some(4.0); } }
        let blocks = card_show_blocks(&s, &f, &segs, &[], &|_| {}, "\n");
        let lists: String = price_blocks(&s, &f, "\n") + &blocks;
        let mut segs2 = segs.clone();
        apply_with_extra_test(&mut segs2, &lists);
        let shows = |n: &str, stack: u32| {
            let i = parse_item(&format!("Item Class: Divination Cards\nRarity: Normal\n{n}\n--------\nStack Size: {stack}/5\n")).unwrap();
            status(&segs2, &i, Some(83), false).verdict.visibility == "Show"
        };
        // 5 x 1.18c and 4 x 1.18c are over 4c, 3 x isn't; a card worth 4.5c shows by itself; 5 x 0.02c doesn't.
        assert!(shows("The Master Artisan", 5) && shows("The Master Artisan", 4) && !shows("The Master Artisan", 3), "{blocks}");
        assert!(shows("Worth It", 1) && shows("Shown Already", 1) && !shows("Rain of Chaos", 5), "{blocks}");
        // Hardly traded: doesn't count, not in a stack either, unless his number says so.
        assert!(!shows("Hardly Traded", 4) && !shows("The Pack Leader", 1) && !shows("The Pack Leader", 2), "{lists}");
        let with = |min: f64| {
            let mut s = s.clone();
            for g in &mut s.groups { g.min_sold = Some(min); }
            let lists = price_blocks(&s, &f, "\n") + &card_show_blocks(&s, &f, &segs, &[], &|_| {}, "\n");
            let mut segs2 = segs.clone();
            apply_with_extra_test(&mut segs2, &lists);
            move |n: &str, stack: u32| status(&segs2, &parse_item(&format!("Item Class: Divination Cards\nRarity: Normal\n{n}\n--------\nStack Size: {stack}/5\n")).unwrap(), Some(83), false).verdict.visibility == "Show"
        };
        let all = with(0.0);
        assert!(all("The Pack Leader", 1) && all("Hardly Traded", 4) && !all("Hardly Traded", 3) && !all("Low Guess", 5));
        // The Master Artisan sold 5.7: not enough at 10.
        assert!(!with(10.0)("The Master Artisan", 5) && with(10.0)("Worth It", 1));
        assert_eq!(thin_cards(&f, 5.0).iter().map(|c| c.0.as_str()).collect::<Vec<_>>(), ["The Pack Leader", "Hardly Traded"].into_iter().filter(|n| f.items.iter().any(|i| i.name == *n)).collect::<Vec<_>>());
        assert!(blocks.contains("SetFontSize 40") && !blocks.contains("Shown Already"), "its own step's look: {blocks}");
        // A step he unticked himself stays hidden.
        let off = crate::rules::Rule::Tier { type_path: vec!["divination".into()], tier: "t4c".into(), show: Some(false), actions: None, min_stack: None, min_item_tier: None, conds: None, off: false, look: None };
        assert_eq!(card_show_blocks(&s, &f, &segs, &[off], &|_| {}, "\n"), "");
    }
    fn it_card(name: &str, value: f64) -> PriceItem {
        PriceItem { name: name.into(), base: name.into(), cat: "DivinationCard".into(), value, variant: None, listings: None, trend: None, change: None, volume: None }
    }

    #[test]
    fn section_worth_line() {
        let mut f = file();
        let it = |name: &str, value: f64| PriceItem { name: name.into(), base: name.into(), cat: "Corpse".into(), value, variant: None,
            listings: Some(10), trend: None, change: None, volume: None };
        f.items.push(it("Perfect Forest Tiger", 40.0));
        f.items.push(it("Blood Demon", 1.0));
        let mut segs = parse_filter("Show # $type->corpses $tier->t1\n\tClass == \"Corpses\"\n\tBaseType == \"Perfect Forest Tiger\" \"Unpriced Corpse\"\n\tSetFontSize 45\n\nShow # $type->corpses $tier->t3\n\tClass == \"Corpses\"\n\tBaseType == \"Blood Demon\"\n\tSetFontSize 40\n");
        let mut hides = BTreeMap::new();
        hides.insert("corpses".to_string(), 4.0);
        let blocks = section_hide_blocks(&segs, &hides, &BTreeMap::new(), &f, "\n");
        assert!(blocks.contains("StackSize < 4") && blocks.contains("\"Blood Demon\"") && !blocks.contains("Tiger") && !blocks.contains("Unpriced"), "{blocks}");
        apply_with_extra_test(&mut segs, &blocks);
        let corpse = |name: &str, stack: u32| { let mut i = parse_item(&format!("Item Class: Corpses\nRarity: Normal\n{name}\n--------\nStack Size: {stack}/10\n")).unwrap(); i.item_class = "Corpses".into(); i };
        let v = status(&segs, &corpse("Blood Demon", 1), Some(83), false).verdict; println!("{} {} {:?}", v.visibility, v.decided_by, v.uncertain);
        assert_eq!(v.visibility, "Hide");
        assert_eq!(status(&segs, &corpse("Blood Demon", 5), Some(83), false).verdict.visibility, "Show");
        assert_eq!(status(&segs, &corpse("Perfect Forest Tiger", 1), Some(83), false).verdict.visibility, "Show");
    }
    fn apply_with_extra_test(segs: &mut Vec<crate::filter::Segment>, extra: &str) {
        crate::rules::apply_with_extra(segs, &[], extra, "\n");
        *segs = parse_filter(&crate::filter::render_filter(segs));
    }

    /// 15 Dec, design C: the six-step currency ladder counts the whole stack, and sits above NeverSink's own stack rules.
    #[test]
    fn currency_ladder_counts_whole_stacks() {
        let mut f = file();
        let it = |name: &str, value: f64| PriceItem { name: name.into(), base: name.into(), cat: "Currency".into(), value, variant: None,
            listings: Some(10), trend: None, change: None, volume: None };
        f.items.extend([it("Chaos Orb", 1.0), it("Orb of Alchemy", 0.1), it("Chromatic Orb", 2.5), it("Orb of Transmutation", 0.04), it("Sacred Orb", 13.6)]);
        f.items.push(PriceItem { cat: "Fragment".into(), ..it("Simulacrum Splinter", 0.5) });
        let mut s = default_settings("chaos");
        s.enabled = true;
        let cur = s.groups.iter_mut().find(|g| g.group == Group::Currency).unwrap();
        cur.enabled = true;
        assert!(cur.whole_stack && cur.tiers.len() == 6);
        let blocks = price_blocks(&s, &f, "\n");
        // The two Divine steps follow the Divine's price (176c here): 1 Divine = tier 2, 10 = tier 1.
        assert!(blocks.contains("Show # Price tier 1: Currency & league items worth 1760c+ (stacks of 10+)\n    StackSize >= 10\n    BaseType == \"Divine Orb\""), "{blocks}");
        assert!(blocks.contains("Show # Price tier 2: Currency & league items worth 176c+\n    BaseType == \"Divine Orb\""), "{blocks}");
        // 1c step (tier 6): a Chaos at any stack, 10+ Alchemy, 25+ Transmutation (0.04c: 25 rounds up to a step of 25).
        assert!(blocks.contains("Price tier 6: Currency & league items worth 1c+\n    BaseType == \"Chaos Orb\""), "{blocks}");
        assert!(blocks.contains("worth 1c+ (stacks of 10+)\n    StackSize >= 10\n    BaseType == \"Orb of Alchemy\""), "{blocks}");
        assert!(blocks.contains("worth 1c+ (stacks of 25+)\n    StackSize >= 25\n    BaseType == \"Orb of Transmutation\""), "{blocks}");
        // Fragments stack too.
        assert!(blocks.contains("worth 5c+ (stacks of 10+)\n    StackSize >= 10\n    BaseType == \"Simulacrum Splinter\""), "{blocks}");
        // Too big a stack to drop: 10 Divines' worth of Transmutation gets no rule.
        assert!(!blocks.contains("StackSize >= 44000"));
        // Each tier's biggest stacks come first, and no rule repeats a size within a tier.
        let rules = blocks.matches("\nShow ").count() + 1;
        assert!(rules < 40, "{rules} rules");

        // Through the whole pipeline, above a NeverSink-like stack rule that would show 3+ Alchemy its own way.
        let ns = "Show # $type->currency->stackedthree $tier->t4\n    StackSize >= 3\n    BaseType == \"Orb of Alchemy\" \"Chromatic Orb\"\n    SetFontSize 30\n\n\
                  Show # $type->currency $tier->t4chaos\n    BaseType == \"Chaos Orb\" \"Chromatic Orb\" \"Orb of Alchemy\"\n    SetFontSize 31\n";
        let mut segs = parse_filter(ns);
        crate::rules::apply_with_extra(&mut segs, &[], &blocks, "\n");
        let segs = parse_filter(&crate::filter::render_filter(&segs));
        let size = |name: &str, n: u32| {
            let clip = format!("Item Class: Stackable Currency\nRarity: Currency\n{name}\n--------\nStack Size: {n}/40\n");
            status(&segs, &parse_item(&clip).unwrap(), Some(83), false).verdict.style.font_size
        };
        assert_eq!(size("Orb of Alchemy", 30), Some(36), "30 Alchemy = 3c: the 1c step");
        assert_eq!(size("Orb of Alchemy", 3), Some(30), "3 Alchemy = 0.3c: left to NeverSink");
        assert_eq!(size("Chromatic Orb", 8), Some(42), "8 Chromatic = 20c: the 20c step");
        assert_eq!(size("Chromatic Orb", 1), Some(36), "1 Chromatic = 2.5c: the 1c step");
        assert_eq!(size("Chaos Orb", 5), Some(39), "5 Chaos: the 5c step");
        assert_eq!(size("Chaos Orb", 50), Some(44), "50 Chaos: the 50c step");
        // Exact stack sizes up to 20: 13 x 13.6c = 176.8c is a Divine's worth (12 isn't).
        assert_eq!(size("Sacred Orb", 13), Some(45), "13 Sacred = 1 Divine");
        assert_eq!(size("Sacred Orb", 12), Some(44), "12 Sacred = 163c: the 50c step");
        assert_eq!(stack_needed(1.0, 0.1), Some(10));
        assert_eq!(stack_needed(1.0, 0.3), Some(4));
        assert_eq!(stack_needed(1.0, 0.001), None);
    }

    /// 24 Dec: "Failed to load Item Filter... No base types found exactly matching "Runemastered Torment J..."".
    #[test]
    fn upgraded_bases_never_go_in_the_filter() {
        let mut f = file();
        let mut up = |name: &str, base: &str| {
            let mut i = f.items.iter().find(|i| i.cat.starts_with("Unique")).unwrap().clone();
            (i.name, i.base, i.value) = (name.into(), base.into(), 5000.0);
            f.items.push(i);
        };
        up("Zerphi's Serape", "Runemastered Torment Jacket");
        up("A Coat", "Runeforged Garment");
        up("A Plain One", "Torment Jacket");
        let mut s = default_settings("chaos");
        s.enabled = true;
        s.groups.iter_mut().find(|g| g.group == Group::Uniques).unwrap().hide_below = Some(5.0);
        let blocks = price_blocks(&s, &f, "\n");
        assert!(blocks.contains("\"Torment Jacket\""));
        assert!(!blocks.contains("Runemastered") && !blocks.contains("Runeforged"), "{blocks}");
    }

    #[test]
    fn tiers_and_hide_below_in_the_filter() {
        let mut s = default_settings("chaos");
        s.enabled = true;
        s.groups.iter_mut().find(|g| g.group == Group::Uniques).unwrap().hide_below = Some(5.0);
        let blocks = price_blocks(&s, &file(), "\n");
        assert!(blocks.contains("Price tier 1: Uniques worth 100c+"));
        // Heavy Belt (only Mageblood) is tier 1. Leather Belt (Headhunter, but also 1c Wurm's Molt) goes no higher
        // than tier 2. Karui Sceptre: the 125c Replica never drops on the ground, so it's priced by Maata's Teaching (9c).
        let block = |n: &str| blocks.split(&format!("Show # Price tier {n}: Uniques")).nth(1).unwrap_or("").split("\n\n").next().unwrap().to_string();
        assert!(block("1").contains("\"Heavy Belt\"") && !block("1").contains("Leather Belt") && !block("1").contains("Karui"));
        assert!(block("2").contains("\"Leather Belt\""));
        assert!(block("3").contains("\"Karui Sceptre\""));
        assert_eq!(uniques_on_base(&file(), "Karui Sceptre"), vec![("Maata's Teaching".to_string(), 9.0)]);
        let hide = blocks.split("Hide # Price: Uniques").nth(1).unwrap().split("\n\n").next().unwrap();
        assert!(hide.contains("\"Leather Cap\"") && !hide.contains("Leather Belt"));

        // Through the whole pipeline: user edits on top, then prices, then the base filter.
        let mut segs = parse_filter("Show\n    Rarity Unique\n    SetFontSize 30\n\nShow\n    Class == \"Divination Cards\"\n    SetFontSize 30\n");
        crate::rules::apply_with_extra(&mut segs, &[], &blocks, "\n");
        let segs = parse_filter(&crate::filter::render_filter(&segs));
        let st = |clip: &str| status(&segs, &parse_item(clip).unwrap(), Some(83), false).verdict;
        let doctor = st("Item Class: Divination Cards\nRarity: Normal\nThe Doctor\n");
        assert_eq!((doctor.visibility.as_str(), doctor.style.font_size), ("Show", Some(45)));
        assert!(doctor.decided_by.starts_with("Price tier 1"));
        assert_eq!(st("Item Class: Helmets\nRarity: Unique\nGoldrim\nLeather Cap\n").visibility, "Hide");
        assert_eq!(st("Item Class: Body Armours\nRarity: Unique\nKaom's Heart\nGlorious Plate\n").style.font_size, Some(42));
        let _ = apply; // plain apply still exists for profiles without prices
    }

    #[test]
    fn card_threshold_without_price_tiers() {
        // Price tiers off, only "hide divination cards under 5c" (the Tiers page's box).
        let mut s = default_settings("chaos");
        s.groups.iter_mut().find(|g| g.group == Group::DivinationCards).unwrap().hide_below = Some(5.0);
        let blocks = price_blocks(&s, &file(), "\n");
        assert!(!blocks.contains("Show # Price tier"), "no tier looks: {blocks}");
        let mut segs = parse_filter("Show\n    Class == \"Divination Cards\"\n    SetFontSize 30\n");
        crate::rules::apply_with_extra(&mut segs, &[], &blocks, "\n");
        let segs = parse_filter(&crate::filter::render_filter(&segs));
        let card = |name: &str, n: u32| status(&segs, &parse_item(&format!(
            "Item Class: Divination Cards\nRarity: Normal\n{name}\n--------\nStack Size: {n}/8\n")).unwrap(), Some(83), false).verdict.visibility;
        let cheap: Vec<(String, f64)> = values_by_base(&file(), Group::DivinationCards).into_iter().filter(|(_, v)| *v < 5.0 && *v > 0.0).collect();
        let (name, v) = cheap.first().expect("a cheap card in the test prices").clone();
        let need = (5.0 / v).ceil() as u32;
        assert_eq!(card(&name, 1), "Hide", "{name} at {v}c alone");
        assert_eq!(card(&name, need), "Show", "{need} x {name} is worth the line");
        assert_eq!(card("The Doctor", 1), "Show");
    }

    #[test]
    fn cards_hardly_anyone_trades_count_as_worthless() {
        // From poe.ninja 21 Nov: The Calling "3c" with 6c traded (2 sold); Rain of Chaos busy; Father's Love rare but 8497c.
        let card = |name: &str, value: f64, volume: f64| PriceItem { name: name.into(), base: name.into(), cat: "DivinationCard".into(),
            value, variant: None, listings: None, trend: None, change: None, volume: Some(volume) };
        let f = PriceFile { game: "poe1".into(), league: "Covens".into(), league_name: None, updated: String::new(), unit: "chaos".into(), bases: vec![],
            items: vec![card("The Calling", 3.08, 6.17), card("Rain of Chaos", 0.3, 900.0), card("Father's Love", 8497.0, 21000.0),
                card("A Dab of Ink", 14.9, 300.0)] };
        let v = values_by_base(&f, Group::DivinationCards);
        assert_eq!(v["The Calling"], 0.0, "2 sold: not a real price");
        assert_eq!(v["Rain of Chaos"], 0.3);
        assert_eq!(v["Father's Love"], 8497.0, "rare but valuable keeps its price");
        assert_eq!(v["A Dab of Ink"], 14.9, "20 sold is a real price");
    }

    #[test]
    fn exalted_file_in_chaos() {
        let mut f = file();
        assert_eq!(chaos_per_unit(&f), 1.0);
        f.unit = "exalted".into();
        let it = |name: &str, value: f64| PriceItem { name: name.into(), base: name.into(), cat: "Currency".into(), value, variant: None, listings: None, trend: None, change: None, volume: None };
        f.items = vec![it("Chaos Orb", 26.7), it("Divine Orb", 432.54), it("Exalted Orb", 1.0)];
        let k = chaos_per_unit(&f);
        let r = crate::trade::rates(|n| price_of(&f, None, n, "Currency").map(|v| v * k));
        assert_eq!((r["chaos"], (r["divine"] * 10.0).round() / 10.0, (r["exalted"] * 1000.0).round() / 1000.0), (1.0, 16.2, 0.037));
    }

    #[test]
    fn versions_of_a_unique() {
        let it = |name: &str, base: &str, variant: Option<&str>, value: f64| PriceItem {
            name: name.into(), base: base.into(), cat: "UniqueJewel".into(), value, variant: variant.map(String::from), listings: Some(10), trend: None, change: None, volume: None };
        let mut f = file();
        f.items.extend([it("Voices", "Large Cluster Jewel", None, 185396.0), it("Voices", "Large Cluster Jewel", Some("3 passives"), 40118.0),
            it("Voices", "Large Cluster Jewel", Some("5 passives"), 58.0), it("Voices", "Large Cluster Jewel", Some("7 passives"), 0.86),
            it("Bubonic Trail", "Murder Boots", Some("2 Jewels"), 718.8), it("Bubonic Trail", "Murder Boots", Some("1 Jewel"), 2.0),
            it("Mageblood", "Stygian Belt", Some("4 Flasks"), 44218.0), it("Mageblood", "Stygian Belt", Some("2 Flasks"), 13907.0),
            it("Ralakesh's Impatience", "Riveted Boots", Some("Endurance"), 179.7), it("Ralakesh's Impatience", "Riveted Boots", Some("Power"), 30.0),
            it("Grand Spectrum", "Cobalt Jewel", None, 178.0), it("Grand Spectrum", "Viridian Jewel", None, 40.0),
            it("Foulborn Rathpith Globe", "Titanium Spirit Shield", Some("DOT per Life"), 26793.0), it("Foulborn Rathpith Globe", "Titanium Spirit Shield", Some("Ailment per Life"), 20.0)]);
        let p = |n: &str, b: &str, t: Option<&str>| unique_price(&f, n, b, t).map(|u| (u.value, u.high));
        assert_eq!(price_of(&f, Some("Voices"), "Large Cluster Jewel", "Unique"), Some(0.86));
        assert_eq!(p("Voices", "Large Cluster Jewel", None), Some((0.86, Some(185396.0))));
        assert_eq!(p("Voices", "Large Cluster Jewel", Some("Adds 5 Small Passive Skills which grant nothing")), Some((58.0, None)));
        assert_eq!(p("Voices", "Large Cluster Jewel", Some("Adds 1 Small Passive Skill which grants nothing")), Some((185396.0, None)));
        assert_eq!(p("Bubonic Trail", "Murder Boots", Some("Has 2 Abyssal Sockets")), Some((718.8, None)));
        assert_eq!(p("Mageblood", "Stygian Belt", Some("Leftmost 4 Magic Utility Flasks constantly apply their Flask Effects to you")), Some((44218.0, None)));
        assert_eq!(p("Ralakesh's Impatience", "Riveted Boots", Some("Count as having maximum number of Power Charges")), Some((30.0, None)));
        assert_eq!(p("Grand Spectrum", "Viridian Jewel", None), Some((40.0, None)));
        // Foulborn mods can't be told apart: the cheapest, and what it could be.
        assert_eq!(p("Foulborn Rathpith Globe", "Titanium Spirit Shield", Some("Adds 9 to 12 Cold Damage")), Some((20.0, Some(26793.0))));
        assert_eq!(version_lines("Rarity: Unique\nVoices\nAdds 7 Small Passive Skills which grant nothing").as_deref(), Some("Adds 7 Small Passive Skills which grant nothing"));
        assert!(trend_of(&f, Some("Voices"), "Large Cluster Jewel", "Unique").is_none());
    }

    #[test]
    fn off_means_nothing_written() {
        assert!(price_blocks(&default_settings("chaos"), &file(), "\n").is_empty());
    }
}

#[cfg(test)]
mod trend_tests {
    use super::*;

    #[test]
    fn week_trend_for_the_priced_item() {
        let it = |name: &str, cat: &str, value: f64, trend: Option<Vec<f64>>| PriceItem {
            name: name.into(), base: name.into(), cat: cat.into(), value, variant: None, listings: Some(10),
            change: trend.as_ref().and_then(|t| t.last().copied()), trend, volume: None };
        let f = PriceFile { game: "poe1".into(), league: "Covens".into(), league_name: None, updated: String::new(), unit: "chaos".into(), bases: vec![],
            items: vec![it("Accelerating Catalyst", "Currency", 0.49, Some(vec![0.0, -43.1, -61.9, -76.0, -72.9, -84.4, -60.9])),
                it("Arcane Surge Support", "SkillGem", 1.0, Some(vec![0.0, 5.0])), it("Chaos Orb", "Currency", 1.0, None)] };
        let t = trend_of(&f, None, "Accelerating Catalyst", "Currency").unwrap();
        assert_eq!((t.points.len(), t.change), (7, -60.9));
        assert!(trend_of(&f, None, "Chaos Orb", "Currency").is_none(), "no line in the file: nothing shown");
        assert!(trend_of(&f, None, "Arcane Surge Support", "Gem").is_none(), "gems are kept at their cheapest version");
    }
}

#[cfg(test)]
mod same_sound_tests {
    use super::*;
    #[test]
    fn folder_and_volume_dont_count() {
        let c = |f: &str, v| Sound::Custom { file: f.into(), volume: v };
        let g = |id: &str, v| Sound::Builtin { id: id.into(), volume: v };
        // His Uber D2 currency tiers on 15 Dec: saved with the folder, filter without.
        let mut tiers = ladder();
        let saved = [g("ShDivine", 258), g("ShGeneral", 300), g("ShChaos", 300), g("ShExalted", 300), c("OnlineFilters/gemupgrade.wav", 300), c("OnlineFilters/malus.wav", 300)];
        for (t, s) in tiers.iter_mut().zip(&saved) { t.style.sound = s.clone(); }
        let was = [g("ShDivine", 258), g("ShGeneral", 300), g("ShChaos", 300), g("ShExalted", 300), c("gemupgrade.wav", 300), c("malus.wav", 300)];
        let house = [c("baals-laugh.mp3", 300), c("reversevampire.wav", 300), c("fanaticism.wav", 300), c("belt.wav", 300), c("gemupgrade.wav", 300), c("malus.wav", 300)];
        replace_sounds(&mut tiers, &was, &house);
        assert_eq!(tiers[0].style.sound, house[0]);
        assert_eq!(tiers[3].style.sound, house[3]);
        // A tier he changed himself stays his.
        let mut tiers = ladder();
        for (t, s) in tiers.iter_mut().zip(&saved) { t.style.sound = s.clone(); }
        tiers[1].style.sound = g("ShMirror", 300);
        replace_sounds(&mut tiers, &was, &house);
        assert_eq!(tiers[0].style.sound, saved[0]);
    }
}

#[cfg(test)]
mod house_real {
    /// `F=<built filter> cargo test -p filter-core --lib house_real -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn his_d2_copy() {
        let Ok(f) = std::env::var("F") else { return };
        let segs = crate::filter::parse_filter(&std::fs::read_to_string(f).unwrap());
        for s in ["currency", "uniques", "divination"] { println!("{s}: {:?}", super::house_sounds(&segs, s)); }
        println!("pool: {:?}", super::pack_pool(&segs).iter().take(10).collect::<Vec<_>>());
    }
}
