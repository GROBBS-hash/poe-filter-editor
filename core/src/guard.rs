//! Safety net for items hidden by name (11 Dec). Hiding a whole NeverSink tier follows his updates: an item he moves
//! up leaves the hidden tier. Hiding one item by name (or moving it down a tier) doesn't, so an item worthless when it
//! was hidden stays hidden after it gets valuable. This finds those edits again when NeverSink moves the item up or
//! its price passes a limit, and switches them off with a note saying why.

use crate::filter::{quoted_values, Block, Segment};
use crate::prices::{chaos_per_unit, price_of, PriceFile};
use crate::profiles::{Game, Store};
use crate::rules::Rule;
use serde::{Deserialize, Serialize};

/// An edit switched off by the safety net, for the editor's note.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Rescued {
    pub profile: String,
    pub filter: String,
    /// The edit's label (hides) or the item (moved bases): how the edit is found again.
    pub label: String,
    pub item: String,
    pub why: String,
    pub at: u64,
    /// Its price then, in chaos (price rescues), so "hide it again" knows what it was worth.
    #[serde(default)]
    pub chaos: Option<f64>,
}

/// The items an edit hides or pushes down by name. Only hides and moved bases count; looks and shows don't hide.
pub fn named_items(rule: &Rule) -> Vec<String> {
    match rule {
        Rule::Override { show: false, conditions, .. } => conditions.iter()
            .filter(|c| c.trim_start().starts_with("BaseType")).flat_map(|c| quoted_values(c)).collect(),
        Rule::MoveBase { base, .. } => vec![base.clone()],
        _ => vec![],
    }
}

/// Where NeverSink shows an item: its best shown tier number (t1 best) and whether one on its own shows.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Standing { pub best: Option<u32>, pub single_shown: bool }

/// "t3" -> 3, "t7chance" -> 7, "exhide" -> None.
fn tier_number(tier: &str) -> Option<u32> {
    let d: String = tier.strip_prefix('t')?.chars().take_while(|c| c.is_ascii_digit()).collect();
    d.parse().ok()
}

fn names(b: &Block, item: &str) -> bool { b.base_types().iter().any(|x| x == item) }

/// The item's standing in a NeverSink file, in one section only when `section` is given (moved bases).
pub fn standing(segs: &[Segment], item: &str, section: Option<&[String]>) -> Standing {
    let mut s = Standing::default();
    for seg in segs {
        let Segment::Block(b) = seg else { continue };
        if section.is_some_and(|p| b.type_path != p) || !names(b, item) { continue; }
        // Hidden tiers don't count: NeverSink reshuffling his hidden tiers (t8 -> t7chance) isn't a promotion.
        if b.visibility == "Hide" { continue; }
        if let Some(n) = b.tier.as_deref().and_then(tier_number) { s.best = Some(s.best.map_or(n, |m| m.min(n))); }
        if !b.lines.iter().any(|l| l.trim_start().starts_with("StackSize")) { s.single_shown = true; }
    }
    s
}

/// Did NeverSink move the item up between two of his files?
pub fn moved_up(old: Standing, new: Standing) -> bool {
    (new.single_shown && !old.single_shown) || match (old.best, new.best) { (Some(o), Some(n)) => n < o, (None, Some(_)) => true, _ => false }
}

fn tier_words(s: Standing) -> String {
    match s.best { Some(n) => format!("tier {n}"), None => "a shown tier".into() }
}

/// Edits NeverSink's new file says hide something he now rates higher. Profiles built on `old`/`new` (same game and
/// strictness) are checked. Returns (profile id, rule index, note) for each edit to switch off.
pub fn check_neversink(store: &Store, ids: &[String], old: &[Segment], new: &[Segment], now: u64) -> Vec<(String, usize, Rescued)> {
    let mut out = vec![];
    for id in ids {
        let Some(p) = store.profiles.get(id) else { continue };
        for (i, r) in p.rules.iter().enumerate() {
            if r.is_off() { continue; }
            let section = match r { Rule::MoveBase { type_path, .. } => Some(type_path.as_slice()), _ => None };
            for item in named_items(r) {
                let (o, n) = (standing(old, &item, section), standing(new, &item, section));
                if !moved_up(o, n) { continue; }
                // A base you moved UP (to a better tier than NeverSink's new one) isn't hiding anything.
                if let Rule::MoveBase { to_tier, .. } = r {
                    if let (Some(to), Some(best)) = (tier_number(to_tier), n.best) { if to <= best { continue; } }
                }
                out.push((id.clone(), i, Rescued {
                    profile: id.clone(), filter: p.name.clone(), label: label(r), item: item.clone(),
                    why: format!("NeverSink moved it up to {} in his latest update", tier_words(n)), at: now, chaos: None,
                }));
                break;
            }
        }
    }
    out
}

/// How a hidden stack's size limits it: "StackSize < 5" hides stacks of up to 4.
fn biggest_hidden_stack(conditions: &[String]) -> f64 {
    for c in conditions {
        let t: Vec<&str> = c.split_whitespace().collect();
        if t.first() == Some(&"StackSize") {
            let n: f64 = t.last().and_then(|x| x.parse().ok()).unwrap_or(1.0);
            return match t.get(1).copied() { Some("<") => (n - 1.0).max(1.0), Some("<=") => n, _ => 1.0 };
        }
    }
    1.0
}

/// Hides by name of items now worth `limit` chaos or more (the biggest hidden stack's worth). Rares and uniques are
/// left out: a base's price says nothing about a rare, and uniques have their own price tiers. `kept`: items you hid
/// again after a rescue, with their worth then; they come back only once they're worth twice that.
pub fn check_prices(store: &Store, game: Game, file: &PriceFile, limit: f64, now: u64) -> Vec<(String, usize, Rescued)> {
    let mut out = vec![];
    if limit <= 0.0 { return out; }
    let per = chaos_per_unit(file);
    for (id, p) in &store.profiles {
        if p.game != game { continue; }
        for (i, r) in p.rules.iter().enumerate() {
            let Rule::Override { show: false, conditions, off: false, .. } = r else { continue };
            if conditions.iter().any(|c| c.starts_with("Rarity") && (c.contains("Rare") || c.contains("Unique"))) { continue; }
            let stack = biggest_hidden_stack(conditions);
            for item in named_items(r) {
                let Some(each) = price_of(file, None, &item, "Currency").filter(|v| *v > 0.0) else { continue };
                let worth = each * per * stack;
                let kept = store.kept_hidden.get(&kept_key(game, &item)).copied();
                if worth < limit || kept.is_some_and(|k| worth < k * 2.0) { continue; }
                let what = if stack > 1.0 { format!("a stack of {stack} is worth about {}c", worth.round()) }
                    else { format!("it's worth about {}c now", worth.round()) };
                out.push((id.clone(), i, Rescued {
                    profile: id.clone(), filter: p.name.clone(), label: label(r), item: item.clone(),
                    why: format!("{what} (your limit is {limit}c)"), at: now, chaos: Some(worth),
                }));
                break;
            }
        }
    }
    out
}

pub fn label(r: &Rule) -> String {
    match r { Rule::Override { label, .. } => label.clone(), Rule::MoveBase { base, .. } => base.clone(), Rule::Tier { tier, .. } => tier.clone() }
}

pub fn kept_key(game: Game, item: &str) -> String { format!("{}|{item}", if game == Game::Poe1 { "poe1" } else { "poe2" }) }

/// Switches the found edits off and keeps their notes. Returns the profiles changed.
pub fn apply(store: &mut Store, found: Vec<(String, usize, Rescued)>) -> Vec<String> {
    let mut changed = vec![];
    for (id, i, note) in found {
        let Some(r) = store.profiles.get_mut(&id).and_then(|p| p.rules.get_mut(i)) else { continue };
        r.set_off(true);
        store.rescues.retain(|n| !(n.profile == note.profile && n.label == note.label));
        store.rescues.push(note);
        if !changed.contains(&id) { changed.push(id); }
    }
    changed
}

/// The edit a note is about, if it's still there.
fn find<'a>(store: &'a mut Store, note: &Rescued) -> Option<&'a mut Rule> {
    store.profiles.get_mut(&note.profile)?.rules.iter_mut().find(|r| label(r) == note.label && named_items(r).contains(&note.item))
}

/// "Hide it again": switches the edit back on. A price rescue remembers the worth, so it only comes back when it doubles.
pub fn hide_again(store: &mut Store, profile: &str, label_: &str) -> bool {
    let Some(pos) = store.rescues.iter().position(|n| n.profile == profile && n.label == label_) else { return false };
    let note = store.rescues.remove(pos);
    let game = store.profiles.get(profile).map(|p| p.game);
    let found = find(store, &note).map(|r| r.set_off(false)).is_some();
    if let (Some(c), Some(g)) = (note.chaos, game) { store.kept_hidden.insert(kept_key(g, &note.item), c); }
    found
}

/// "OK": the note goes, the item stays shown.
pub fn dismiss(store: &mut Store, profile: &str, label_: &str) {
    store.rescues.retain(|n| !(n.profile == profile && n.label == label_));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::filter::parse_filter;
    use crate::profiles::Profile;

    const OLD: &str = "Show # %DS4 $type->currency->stackedsix $tier->t5 !c\n\tStackSize >= 6\n\tBaseType == \"Jeweller's Orb\" \"Armourer's Scrap\"\n\n\
Hide # %H2 $type->currency $tier->t7chance !c\n\tBaseType == \"Jeweller's Orb\"\n\n\
Hide # %H3 $type->currency->trial->omen $tier->t5 !c\n\tBaseType == \"Omen of Return\"\n\n\
Show # $type->currency->stackedsix $tier->t4 !c\n\tStackSize >= 6\n\tBaseType == \"Orb of Transmutation\"\n\n\
Show # $type->currency->stackedsix $tier->t5 !c\n\tStackSize >= 6\n\tBaseType == \"Portal Scroll\"\n\n";

    fn profile(rules: Vec<Rule>) -> Store {
        let mut s = Store::default();
        s.profiles.insert("red".into(), Profile { id: "red".into(), name: "Red-Maps".into(), game: Game::Poe1, base_file: String::new(),
            output_file: "x.filter".into(), parent: None, rules, prices: None, theme: None, strictness: Some(5), levelling: None });
        s
    }
    fn hide(item: &str, extra: &[&str]) -> Rule {
        let mut c = vec![format!("BaseType == \"{item}\"")];
        c.extend(extra.iter().map(|s| s.to_string()));
        Rule::Override { label: format!("Hide: {item}"), show: false, conditions: c, actions: vec![], off: false, look: None }
    }

    #[test]
    fn standing_reads_tiers() {
        let segs = parse_filter(OLD);
        assert_eq!(standing(&segs, "Jeweller's Orb", None), Standing { best: Some(5), single_shown: false });
        assert_eq!(standing(&segs, "Nothing", None), Standing::default());
    }

    #[test]
    fn neversink_moving_an_item_up_rescues_it() {
        let new = OLD.replace("$type->currency->trial->omen $tier->t5", "$type->currency->trial->omen $tier->t2")
            .replace("Hide # %H3", "Show # %H3");
        let store = profile(vec![hide("Omen of Return", &[]), hide("Jeweller's Orb", &[])]);
        let found = check_neversink(&store, &["red".into()], &parse_filter(OLD), &parse_filter(&new), 1);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].1, 0);
        assert!(found[0].2.why.contains("tier 2"), "{}", found[0].2.why);
        // Nothing changed: nothing rescued.
        assert!(check_neversink(&store, &["red".into()], &parse_filter(OLD), &parse_filter(OLD), 1).is_empty());
    }

    #[test]
    fn moved_bases_count_only_when_moved_down() {
        let p = |s: &str| s.split("->").map(String::from).collect::<Vec<_>>();
        let new = OLD.replace("$tier->t4 !c\n\tStackSize >= 6\n\tBaseType == \"Orb of Transmutation\"", "$tier->t2 !c\n\tStackSize >= 6\n\tBaseType == \"Orb of Transmutation\"");
        let down = Rule::MoveBase { type_path: p("currency->stackedsix"), base: "Orb of Transmutation".into(), to_tier: "t5".into(), off: false };
        let up = Rule::MoveBase { type_path: p("currency->stackedsix"), base: "Orb of Transmutation".into(), to_tier: "t1".into(), off: false };
        let store = profile(vec![down, up]);
        let found = check_neversink(&store, &["red".into()], &parse_filter(OLD), &parse_filter(&new), 1);
        assert_eq!(found.iter().map(|f| f.1).collect::<Vec<_>>(), vec![0]);
    }

    fn prices(items: &[(&str, f64)]) -> PriceFile {
        let items: Vec<String> = items.iter().map(|(n, v)| format!("{{\"name\":\"{n}\",\"base\":\"{n}\",\"cat\":\"Currency\",\"value\":{v}}}")).collect();
        serde_json::from_str(&format!("{{\"game\":\"poe1\",\"league\":\"L\",\"updated\":\"x\",\"unit\":\"chaos\",\"items\":[{}]}}", items.join(","))).unwrap()
    }

    #[test]
    fn valuable_hidden_items_are_rescued_and_hide_again_sticks_until_it_doubles() {
        let mut store = profile(vec![hide("Omen of Return", &[]), hide("Portal Scroll", &["StackSize < 5"]), hide("Rare Thing", &["Rarity = Rare"])]);
        let file = prices(&[("Omen of Return", 45.0), ("Portal Scroll", 0.1), ("Rare Thing", 500.0)]);
        let found = check_prices(&store, Game::Poe1, &file, 20.0, 1);
        assert_eq!(found.iter().map(|f| f.1).collect::<Vec<_>>(), vec![0]);
        assert!(found[0].2.why.contains("45c"));
        assert_eq!(apply(&mut store, found), vec!["red".to_string()]);
        assert!(store.profiles["red"].rules[0].is_off());
        assert_eq!(store.rescues.len(), 1);

        assert!(hide_again(&mut store, "red", "Hide: Omen of Return"));
        assert!(!store.profiles["red"].rules[0].is_off());
        assert!(store.rescues.is_empty());
        assert!(check_prices(&store, Game::Poe1, &file, 20.0, 2).is_empty(), "kept hidden at 45c");
        assert_eq!(check_prices(&store, Game::Poe1, &prices(&[("Omen of Return", 95.0)]), 20.0, 3).len(), 1);
        // A stack: 4 portal scrolls at 6c each are 24c.
        assert_eq!(check_prices(&store, Game::Poe1, &prices(&[("Portal Scroll", 6.0)]), 20.0, 3)[0].1, 1);
        assert!(check_prices(&store, Game::Poe1, &file, 0.0, 1).is_empty(), "0 = off");
    }
}
