//! Copy your filter's look from one game to the other (7 Dec 2026: "a lot of players make their filter exactly how they
//! want on one of the games ... they might want it very similar or feel like home in the other version").
//!
//! PoE 1 and PoE 2 have different loot and NeverSink sorts them differently, so nothing is copied blindly:
//! - **Theme**: your own and the plain ones carry over as they are. A NeverSink style carries over as the same style for
//!   the other game when it has one (Cobalt, Vaal), otherwise as a new theme of your own with its colours by importance.
//! - **Tier looks** (a tier you recoloured): onto the same tier when the other filter has it, otherwise onto the other
//!   filter's tiers in the same section (currency, uniques...) with the same importance (from NeverSink's beams), when
//!   there are only a few such tiers (one look on many tiers would change far more than you did).
//! - **Item looks** (an edit for named items): only when every item it names exists in the other game's filter.
//! - **Hides** (optional): hidden tiers onto the same tier, hidden items when they exist there.
//! Copied edits go after the target's own, so they're ordinary edits: undo, switch off or change them like any other.

use crate::evaluate::style_of;
use crate::filter::{quoted_values, Block, Segment};
use crate::rules::Rule;
use crate::themes::{builtin_themes, level_of, Level, Theme};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CarryOpts {
    pub theme: bool,
    pub tier_looks: bool,
    pub item_looks: bool,
    #[serde(default)]
    pub hides: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CarryReport {
    /// The theme the target gets (a built-in or one of yours, or `new_theme`).
    pub theme: Option<String>,
    /// A theme made for this copy (a NeverSink style the other game hasn't got), to add to your themes.
    pub new_theme: Option<Theme>,
    /// Tier looks put on the very same tier.
    pub exact: usize,
    /// Tier looks put on tiers of the same kind and importance.
    pub by_level: usize,
    /// Item looks copied.
    pub items: usize,
    /// Hides copied.
    pub hides: usize,
    /// What couldn't be copied, in words.
    pub skipped: Vec<String>,
    /// The edits to add to the target.
    pub rules: Vec<Rule>,
}

fn blocks(segs: &[Segment]) -> impl Iterator<Item = &Block> {
    segs.iter().filter_map(|s| if let Segment::Block(b) = s { Some(b) } else { None })
}

fn find<'a>(segs: &'a [Segment], path: &[String], tier: &str) -> Option<&'a Block> {
    blocks(segs).find(|b| b.type_path == path && b.tier.as_deref() == Some(tier))
}

fn level_name(l: Level) -> &'static str {
    match l { Level::Chase => "chase", Level::High => "high", Level::Good => "good", Level::Medium => "medium", Level::Low => "low", Level::Junk => "junk" }
}

/// A look that found no same tier goes on at most this many tiers like it.
const MAX_SPREAD: usize = 3;

fn tier_label(path: &[String], tier: &str) -> String { format!("{} {tier}", path.join(" › ")) }

/// The game's word for the other game's theme name ("NeverSink: Cobalt" ↔ "NeverSink: Cobalt (PoE 2)").
fn carry_theme(theme: &Theme, to_game: &str, from_game: &str) -> (Option<String>, Option<Theme>) {
    let Some(id) = theme.neversink_style.as_deref() else { return (Some(theme.name.clone()), None) };
    if theme.game.as_deref() == Some(to_game) { return (Some(theme.name.clone()), None); }
    let style = id.split_once('_').map(|(_, s)| s).unwrap_or(id);
    let want = format!("{to_game}_{style}");
    if let Some(t) = builtin_themes().into_iter().find(|t| t.neversink_style.as_deref() == Some(want.as_str())) {
        return (Some(t.name), None);
    }
    let base = theme.name.trim_end_matches(" (PoE 2)");
    let from = if from_game == "poe2" { "PoE 2" } else { "PoE 1" };
    let name = format!("{base} (from {from})");
    let made = Theme { name: name.clone(), levels: theme.levels.clone(), classic: None, neversink_style: None, game: None };
    (Some(name), Some(made))
}

/// Every quoted name on a rule's `BaseType` / `Class` lines.
fn names_in(conditions: &[String]) -> Vec<String> {
    conditions.iter().map(|c| c.trim())
        .filter(|c| c.starts_with("BaseType") || c.starts_with("Class"))
        .flat_map(|c| quoted_values(c)).collect()
}

/// Builds the copy. `src_*` is the filter you copy from (its NeverSink file as parsed, its edits parents first, its
/// theme), `dst_*` the one you copy to. Nothing is changed here: the caller adds `rules` and sets `theme`.
pub fn carry(src_segs: &[Segment], src_rules: &[Rule], src_theme: Option<&Theme>, src_game: &str,
    dst_segs: &[Segment], dst_text: &str, dst_rules: &[Rule], dst_game: &str, opts: &CarryOpts) -> CarryReport {
    let mut r = CarryReport::default();
    if opts.theme {
        if let Some(t) = src_theme {
            let (name, made) = carry_theme(t, dst_game, src_game);
            r.theme = name;
            r.new_theme = made;
        }
    }
    let have = |rule: &Rule, added: &[Rule]| dst_rules.contains(rule) || added.contains(rule);
    // Tiers the target already has an edit for keep it (the copy never fights your own edits there).
    let dst_tier_edited = |path: &[String], tier: &str| dst_rules.iter()
        .any(|x| matches!(x, Rule::Tier { type_path, tier: t, off: false, .. } if type_path == path && t == tier));
    let quoted = |n: &str| dst_text.contains(&format!("\"{n}\""));

    // Looks that found no same tier, by kind of item and importance: the first one wins.
    // Keyed by the filter section (`currency`, `uniques`...) and importance: a look never spreads to another section.
    let mut by_kind: BTreeMap<(String, &'static str), (Vec<String>, Option<String>, String)> = BTreeMap::new();
    let mut later: Vec<Rule> = Vec::new();
    for rule in src_rules.iter().filter(|x| !x.is_off()) {
        match rule {
            Rule::Tier { type_path, tier, show, actions, .. } => {
                let hide = *show == Some(false);
                if hide && !opts.hides { continue; }
                if !hide && (actions.is_none() || !opts.tier_looks) { continue; }
                let target = find(dst_segs, type_path, tier);
                if target.is_some() {
                    if dst_tier_edited(type_path, tier) {
                        r.skipped.push(format!("{}: you've already changed it there", tier_label(type_path, tier)));
                        continue;
                    }
                    let mut copy = rule.clone();
                    // Tier conditions (stack sizes, item tiers) are about that game's loot: keep only show/hide and look.
                    if let Rule::Tier { min_stack, min_item_tier, conds, .. } = &mut copy { *min_stack = None; *min_item_tier = None; *conds = None; }
                    if have(&copy, &r.rules) { continue; }
                    if hide { r.hides += 1 } else { r.exact += 1 }
                    r.rules.push(copy);
                } else if hide {
                    r.skipped.push(format!("Hidden {}: not in the other game's filter", tier_label(type_path, tier)));
                } else if let Some(b) = find(src_segs, type_path, tier) {
                    let st = style_of(&b.lines);
                    let key = (type_path.join(">"), level_name(level_of(&st)));
                    by_kind.entry(key).or_insert((actions.clone().unwrap_or_default(), rule.look().map(str::to_string), tier_label(type_path, tier)));
                } else {
                    r.skipped.push(format!("{}: not found in your filter's NeverSink file any more", tier_label(type_path, tier)));
                }
            }
            Rule::Override { show, conditions, label, .. } => {
                if !*show && !opts.hides { continue; }
                if *show && !opts.item_looks { continue; }
                let missing: Vec<String> = names_in(conditions).into_iter().filter(|n| !quoted(n)).collect();
                if !missing.is_empty() {
                    let some = missing.iter().take(3).cloned().collect::<Vec<_>>().join(", ");
                    r.skipped.push(format!("{label}: {some}{} not in the other game", if missing.len() > 3 { "…" } else { "" }));
                    continue;
                }
                if have(rule, &r.rules) { continue; }
                if *show { r.items += 1 } else { r.hides += 1 }
                later.push(rule.clone());
            }
            Rule::MoveBase { .. } => {}
        }
    }
    // Same kind, same importance: every such tier in the target that shows, isn't yours already and wasn't just copied.
    if !by_kind.is_empty() {
        let mut spots: BTreeMap<(String, &'static str), Vec<(Vec<String>, String)>> = BTreeMap::new();
        for b in blocks(dst_segs) {
            let Some(tier) = b.tier.as_deref() else { continue };
            if b.visibility != "Show" || b.type_path.is_empty() { continue; }
            if dst_tier_edited(&b.type_path, tier) { continue; }
            if r.rules.iter().any(|x| matches!(x, Rule::Tier { type_path, tier: t, .. } if *type_path == b.type_path && t == tier)) { continue; }
            let st = style_of(&b.lines);
            let key = (b.type_path.join(">"), level_name(level_of(&st)));
            if by_kind.contains_key(&key) { spots.entry(key).or_default().push((b.type_path.clone(), tier.to_string())); }
        }
        for (key, (actions, look, from)) in &by_kind {
            match spots.get(key) {
                None => r.skipped.push(format!("{from}: no tier like it in the other game's filter")),
                // One of your looks on many tiers would change far more than you did: left for you to place.
                Some(v) if v.len() > MAX_SPREAD => r.skipped.push(format!("{from}: {} tiers like it in the other game, too many to guess", v.len())),
                Some(v) => for (type_path, tier) in v {
                    r.rules.push(Rule::Tier { type_path: type_path.clone(), tier: tier.clone(), show: None, actions: Some(actions.clone()),
                        min_stack: None, min_item_tier: None, conds: None, off: false, look: look.clone() });
                    r.by_level += 1;
                },
            }
        }
    }
    r.rules.extend(later);
    r
}

/// What `sounds` kept from your old file.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SoundCarry {
    /// The edits to add (tier looks with your sound, and item looks for sounds your file gave single items).
    pub rules: Vec<Rule>,
    /// Sounds copied.
    pub kept: usize,
    /// Sounds that found no place in NeverSink's filter, in words.
    pub skipped: Vec<String>,
}

const SOUND_KEYS: [&str; 4] = ["PlayAlertSound", "PlayAlertSoundPositional", "CustomAlertSound", "CustomAlertSoundOptional"];
const LOOK_KEYS: [&str; 14] = ["SetFontSize", "SetTextColor", "SetBorderColor", "SetBackgroundColor", "PlayAlertSound",
    "PlayAlertSoundPositional", "CustomAlertSound", "CustomAlertSoundOptional", "DisableDropSound", "EnableDropSound",
    "DisableDropSoundIfAlertSound", "EnableDropSoundIfAlertSound", "PlayEffect", "MinimapIcon"];

fn key(l: &str) -> &str { l.split_whitespace().next().unwrap_or("") }

fn sound_lines(b: &Block) -> Vec<String> {
    let mut v: Vec<String> = b.style_lines().into_iter().filter(|l| SOUND_KEYS.contains(&key(l))).collect();
    v.sort();
    v
}

/// NeverSink's look for the block with your sound in place of his.
fn with_sound(b: &Block, sound: &[String]) -> Vec<String> {
    let mut a: Vec<String> = b.style_lines().into_iter().filter(|l| !SOUND_KEYS.contains(&key(l))).collect();
    a.extend(sound.iter().cloned());
    a
}

/// A tier the new filter hasn't got, by the items it names: one item edit per NeverSink block those items are in now,
/// with that block's look and your sound. False when none of its items show in the new filter.
fn by_items(b: &Block, new: &[Segment], mine: &[String], r: &mut SoundCarry) -> bool {
    let names = b.base_types();
    if names.is_empty() { return false; }
    // First block that shows each item (the game uses the first match).
    let mut groups: Vec<(&Block, Vec<String>)> = Vec::new();
    for n in &names {
        let Some(nb) = blocks(new).find(|x| x.base_types().contains(n)) else { continue };
        if nb.visibility == "Hide" { continue; }
        match groups.iter_mut().find(|(g, _)| std::ptr::eq(*g, nb)) {
            Some((_, v)) => v.push(n.clone()),
            None => groups.push((nb, vec![n.clone()])),
        }
    }
    if groups.is_empty() { return false; }
    for (nb, items) in groups {
        if sound_lines(nb) == mine { continue; }
        let label = if items.len() > 2 { format!("{}, {}…", items[0], items[1]) } else { items.join(", ") };
        let list = items.iter().map(|n| format!("\"{n}\"")).collect::<Vec<_>>().join(" ");
        // Keep the old block's other conditions (18 Dec: a chancing tier's "Rarity Normal" was dropped, so magic
        // Heavy Belts lit up like chance bases). Only its item list is swapped for the items found.
        let mut conditions: Vec<String> = b.lines.iter().map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty() && !l.starts_with('#') && !LOOK_KEYS.contains(&key(l)) && key(l) != "Continue"
                && key(l) != "BaseType").collect();
        conditions.push(format!("BaseType == {list}"));
        r.rules.push(Rule::Override { label: format!("Sound: {label}"), show: true, conditions,
            actions: with_sound(nb, mine), off: false, look: None });
        r.kept += 1;
    }
    true
}

/// Moving a filter from your own file (e.g. a FilterBlade download with a sound pack, like his "Diablo 2" one) onto
/// NeverSink's kept-up-to-date filter (13 Dec): every sound your file gave that NeverSink's doesn't becomes an edit, so
/// the filter keeps sounding the same. Colours stay NeverSink's. A tier your file shares with NeverSink's gets your
/// sound on NeverSink's look; a block your file had for single items (no tier tag) becomes an item edit, when
/// NeverSink shows those items. Tiers NeverSink no longer has are listed in `skipped`.
pub fn sounds(old: &[Segment], new: &[Segment]) -> SoundCarry {
    let mut r = SoundCarry::default();
    let mut done: Vec<(Vec<String>, String)> = Vec::new();
    for b in blocks(old) {
        if b.visibility == "Hide" { continue; }
        let mine = sound_lines(b);
        if mine.is_empty() { continue; }
        match b.tier.as_deref() {
            Some(tier) if !b.type_path.is_empty() => {
                if done.iter().any(|(p, t)| *p == b.type_path && t == tier) { continue; }
                done.push((b.type_path.clone(), tier.to_string()));
                let Some(nb) = find(new, &b.type_path, tier) else {
                    // Switched off by NeverSink at this strictness: nothing drops there, so nothing to say.
                    if crate::filter::has_commented(new, &b.type_path, tier) { continue; }
                    // NeverSink 1.0 split or moved tiers (15 Dec, his D2 file on 0.52): a tier split in parts
                    // ("enchanted" → enchanted1, enchanted2, enchanted34) gets the sound on each part; a tier that
                    // names its items (runes t2, cores a: 1.0 put runes and cores together by worth) gets it on those
                    // items, wherever NeverSink has them now.
                    let parts: Vec<&Block> = blocks(new).filter(|x| x.type_path == b.type_path && x.visibility == "Show"
                        && x.tier.as_deref().is_some_and(|t| t.len() > tier.len() && t.starts_with(tier))).collect();
                    if !parts.is_empty() && parts.len() <= MAX_SPREAD {
                        for p in parts {
                            if sound_lines(p) == mine { continue; }
                            done.push((p.type_path.clone(), p.tier.clone().unwrap_or_default()));
                            r.rules.push(Rule::Tier { type_path: p.type_path.clone(), tier: p.tier.clone().unwrap_or_default(), show: None,
                                actions: Some(with_sound(p, &mine)), min_stack: None, min_item_tier: None, conds: None, off: false, look: None });
                            r.kept += 1;
                        }
                        continue;
                    }
                    if by_items(b, new, &mine, &mut r) { continue; }
                    r.skipped.push(format!("{}: {} (that tier isn't in NeverSink's new filter)", tier_label(&b.type_path, tier), mine.join(", ")));
                    continue;
                };
                if sound_lines(nb) == mine { continue; }
                r.rules.push(Rule::Tier { type_path: b.type_path.clone(), tier: tier.to_string(), show: None,
                    actions: Some(with_sound(nb, &mine)), min_stack: None, min_item_tier: None, conds: None, off: false, look: None });
                r.kept += 1;
            }
            _ => {
                let names = b.base_types();
                let Some(first) = names.first() else { continue };
                let label = if names.len() > 2 { format!("{}, {}…", names[0], names[1]) } else { names.join(", ") };
                let Some(nb) = blocks(new).find(|x| x.base_types().contains(first)) else {
                    r.skipped.push(format!("{label}: not in NeverSink's new filter"));
                    continue;
                };
                if nb.visibility == "Hide" {
                    r.skipped.push(format!("{label}: NeverSink hides it at this strictness"));
                    continue;
                }
                if sound_lines(nb) == mine { continue; }
                let conditions: Vec<String> = b.lines.iter().map(|l| l.trim().to_string())
                    .filter(|l| !l.is_empty() && !l.starts_with('#') && !LOOK_KEYS.contains(&key(l)) && key(l) != "Continue").collect();
                r.rules.push(Rule::Override { label: format!("Sound: {label}"), show: true, conditions,
                    actions: with_sound(nb, &mine), off: false, look: None });
                r.kept += 1;
            }
        }
    }
    r
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::filter::parse_filter;

    const P1: &str = "Show # $type->currency $tier->t1\n\tBaseType == \"Mirror of Kalandra\"\n\tSetFontSize 45\n\tPlayEffect Red\n\tMinimapIcon 0 Red Star\n\n\
Show # $type->currency $tier->t3\n\tBaseType == \"Chaos Orb\"\n\tPlayEffect Yellow\n\n";
    const P2: &str = "Show # $type->currency $tier->t1\n\tBaseType == \"Mirror of Kalandra\"\n\tPlayEffect Red\n\tMinimapIcon 0 Red Star\n\n\
Show # $type->currency $tier->t1exalted\n\tBaseType == \"Divine Orb\"\n\tPlayEffect Red\n\tMinimapIcon 0 Red Star\n\n\
Show # $type->currency $tier->t2\n\tBaseType == \"Exalted Orb\"\n\tPlayEffect Yellow\n\n";

    fn tier(path: &str, t: &str, show: Option<bool>, look: Option<&str>) -> Rule {
        Rule::Tier { type_path: vec![path.into()], tier: t.into(), show, actions: look.map(|l| vec![l.to_string()]),
            min_stack: Some(3), min_item_tier: None, conds: None, off: false, look: None }
    }
    fn opts(hides: bool) -> CarryOpts { CarryOpts { theme: true, tier_looks: true, item_looks: true, hides } }

    #[test]
    fn same_tier_then_same_kind_and_importance() {
        let (a, b) = (parse_filter(P1), parse_filter(P2));
        let src = vec![tier("currency", "t1", None, Some("SetTextColor 1 2 3 255")), tier("currency", "t3", None, Some("SetTextColor 9 9 9 255"))];
        let r = carry(&a, &src, None, "poe1", &b, P2, &[], "poe2", &opts(false));
        assert_eq!(r.exact, 1);
        // t3 (Yellow beam, good currency) isn't in PoE 2's file: it goes on PoE 2's good currency (t2), not on t1exalted.
        assert_eq!(r.by_level, 1);
        assert!(r.rules.iter().any(|x| matches!(x, Rule::Tier { tier, actions: Some(a), .. } if tier == "t2" && a[0].contains("9 9 9"))));
        // Stack sizes are about the other game's loot: not copied.
        assert!(r.rules.iter().all(|x| matches!(x, Rule::Tier { min_stack: None, .. })));
    }

    #[test]
    fn items_only_when_they_exist_and_hides_only_when_asked() {
        let (a, b) = (parse_filter(P1), parse_filter(P2));
        let item = |name: &str, show: bool| Rule::Override { label: name.into(), show, conditions: vec![format!("BaseType == \"{name}\"")],
            actions: vec!["SetFontSize 45".into()], off: false, look: None };
        let src = vec![item("Divine Orb", true), item("Blessed Orb", true), item("Exalted Orb", false), tier("currency", "t1", Some(false), None)];
        let r = carry(&a, &src, None, "poe1", &b, P2, &[], "poe2", &opts(false));
        assert_eq!((r.items, r.hides), (1, 0));
        assert!(r.skipped.iter().any(|s| s.contains("Blessed Orb")));
        let r = carry(&a, &src, None, "poe1", &b, P2, &[], "poe2", &opts(true));
        assert_eq!((r.items, r.hides), (1, 2));
    }

    #[test]
    fn neversink_style_maps_to_the_same_style_or_becomes_yours() {
        let all = builtin_themes();
        let cobalt = all.iter().find(|t| t.neversink_style.as_deref() == Some("poe1_cobalt")).unwrap();
        let (name, made) = carry_theme(cobalt, "poe2", "poe1");
        assert!(made.is_none());
        assert_eq!(name.as_deref(), all.iter().find(|t| t.neversink_style.as_deref() == Some("poe2_cobalt")).map(|t| t.name.as_str()));
        let abyss = all.iter().find(|t| t.neversink_style.as_deref() == Some("poe1_abyss")).unwrap();
        let (name, made) = carry_theme(abyss, "poe2", "poe1");
        assert_eq!(name.as_deref(), Some("NeverSink: Abyss (from PoE 1)"));
        assert_eq!(made.unwrap().levels, abyss.levels);
    }

    #[test]
    fn sounds_from_your_old_file() {
        let old = parse_filter("Show # $type->currency $tier->t1\n\tBaseType == \"Divine Orb\"\n\tSetFontSize 45\n\tCustomAlertSound \"d2.wav\" 300\n\n\
Show # $type->currency $tier->gone\n\tBaseType == \"Old Orb\"\n\tCustomAlertSound \"x.wav\" 300\n\n\
Show\n\tClass Currency\n\tBaseType == \"Mirror of Kalandra\"\n\tPlayAlertSound ShMirror 300\n\n\
Show # $type->currency $tier->t2\n\tBaseType == \"Chaos Orb\"\n\tPlayAlertSound 2 300\n\n");
        let new = parse_filter("Show # $type->currency $tier->t1\n\tBaseType == \"Divine Orb\" \"Mirror of Kalandra\"\n\tSetFontSize 45\n\tSetTextColor 255 0 0 255\n\tPlayAlertSound 1 300\n\n\
Show # $type->currency $tier->t2\n\tBaseType == \"Chaos Orb\"\n\tPlayAlertSound 2 300\n\n");
        let r = sounds(&old, &new);
        assert_eq!(r.kept, 2);
        assert_eq!(r.skipped.len(), 1);
        // NeverSink's colours, your sound.
        assert!(matches!(&r.rules[0], Rule::Tier { tier, actions: Some(a), .. } if tier == "t1"
            && a.contains(&"SetTextColor 255 0 0 255".to_string()) && a.contains(&"CustomAlertSound \"d2.wav\" 300".to_string())
            && !a.iter().any(|l| l.starts_with("PlayAlertSound"))));
        assert!(matches!(&r.rules[1], Rule::Override { conditions, actions, .. }
            if conditions.len() == 2 && actions.contains(&"PlayAlertSound ShMirror 300".to_string())));
    }

    #[test]
    fn named_items_keep_their_conditions() {
        // 18 Dec: a chancing tier NeverSink 1.0 renamed; the sound moved to "Heavy Belt" but lost "Rarity Normal".
        let old = parse_filter("Show # $type->chancing $tier->chancea\n\tMirrored False\n\tRarity Normal\n\tBaseType == \"Heavy Belt\"\n\tCustomAlertSound \"belt.wav\" 300\n\n");
        let new = parse_filter("Show # $type->chancing $tier->chanceb\n\tRarity Normal\n\tBaseType == \"Heavy Belt\" \"Utility Belt\"\n\tPlayAlertSound 1 300\n\n");
        let r = sounds(&old, &new);
        assert_eq!(r.kept, 1);
        assert!(matches!(&r.rules[0], Rule::Override { conditions, .. }
            if conditions.contains(&"Rarity Normal".to_string()) && conditions.contains(&"Mirrored False".to_string())
            && conditions.last().map(|s| s.as_str()) == Some("BaseType == \"Heavy Belt\"")));
    }
}

#[cfg(test)]
mod real_sounds {
    /// `OLD=<d2 filter> NEW=<NeverSink file> cargo test -p filter-core --lib carry::real_sounds -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn his_d2() {
        let (Ok(o), Ok(n)) = (std::env::var("OLD"), std::env::var("NEW")) else { return };
        let old = crate::filter::parse_filter(&std::fs::read_to_string(o).unwrap());
        let new = crate::filter::parse_filter(&std::fs::read_to_string(n).unwrap());
        let r = super::sounds(&old, &new);
        println!("kept {} skipped {}", r.kept, r.skipped.len());
        for s in r.skipped.iter().take(40) { println!("  skip {s}"); }
    }
}
