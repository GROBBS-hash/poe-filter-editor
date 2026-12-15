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
    /// "Why did it come back?": the whole story, a line each.
    #[serde(default)]
    pub details: Vec<String>,
    /// NeverSink's tier it's in now (for "Open its tier" on the Tiers page).
    #[serde(default)]
    pub type_path: Vec<String>,
    #[serde(default)]
    pub tier: Option<String>,
    /// The other items in that tier: they may want showing too.
    #[serde(default)]
    pub nearby: Vec<Nearby>,
}

/// Another item in the same NeverSink tier.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Nearby {
    pub name: String,
    /// Each, in chaos.
    pub chaos: Option<f64>,
    /// NeverSink moved it up in the same update.
    pub moved_up: bool,
    /// One of your edits hides it by name.
    pub hidden_by_you: bool,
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

/// The NeverSink block that says most about an item: its best shown tier, else the first block naming it.
pub fn place<'a>(segs: &'a [Segment], item: &str, section: Option<&[String]>) -> Option<&'a Block> {
    let blocks = || segs.iter().filter_map(|s| if let Segment::Block(b) = s { Some(b) } else { None })
        .filter(move |b| section.map_or(true, |p| b.type_path == p) && names(b, item));
    blocks().filter(|b| b.visibility != "Hide").min_by_key(|b| b.tier.as_deref().and_then(tier_number).unwrap_or(99))
        .or_else(|| blocks().next())
}

/// "currency → trial → omen, tier t5 (hidden)".
pub fn block_words(b: &Block) -> String {
    let shown = if b.visibility == "Hide" { "hidden" } else { "shows" };
    let stack = b.lines.iter().find(|l| l.trim_start().starts_with("StackSize")).map(|l| format!(", stacks of {}", l.trim().trim_start_matches("StackSize").trim()))
        .unwrap_or_default();
    format!("{}, tier {}{stack} ({shown})", b.type_path.join(" → "), b.tier.as_deref().unwrap_or("?"))
}

/// Items a profile's edits hide by name (its own and its parents').
fn hidden_by(store: &Store, id: &str) -> Vec<String> {
    let mut out = vec![];
    let mut cur = store.profiles.get(id);
    let mut hops = 0;
    while let Some(p) = cur {
        out.extend(p.rules.iter().filter(|r| !r.is_off() && matches!(r, Rule::Override { show: false, .. })).flat_map(named_items));
        hops += 1;
        cur = if hops < 10 { p.parent.as_deref().and_then(|x| store.profiles.get(x)) } else { None };
    }
    out
}

fn each_chaos(prices: Option<&PriceFile>, item: &str) -> Option<f64> {
    let f = prices?;
    price_of(f, None, item, "Currency").filter(|v| *v > 0.0).map(|v| v * chaos_per_unit(f))
}

/// The other items in `b`, dearest first (at most 20).
fn nearby(b: &Block, item: &str, hidden: &[String], prices: Option<&PriceFile>, up: impl Fn(&str) -> bool) -> Vec<Nearby> {
    let mut v: Vec<Nearby> = b.base_types().into_iter().filter(|x| x != item).map(|name| Nearby {
        chaos: each_chaos(prices, &name), moved_up: up(&name), hidden_by_you: hidden.contains(&name), name,
    }).collect();
    v.sort_by(|a, b| b.hidden_by_you.cmp(&a.hidden_by_you).then(b.chaos.unwrap_or(0.0).total_cmp(&a.chaos.unwrap_or(0.0))));
    v.truncate(20);
    v
}

fn chaos_words(c: f64) -> String { if c >= 10.0 { format!("{}c", c.round()) } else { format!("{:.1}c", c) } }

fn edit_words(r: &Rule, filter: &str) -> String {
    match r {
        Rule::MoveBase { to_tier, .. } => format!("You had moved it down to tier {to_tier} in “{filter}” (My edits)."),
        _ => format!("You had hidden it by name in “{filter}”: the edit “{}” in My edits.", label(r)),
    }
}

/// Edits NeverSink's new file says hide something he now rates higher. Profiles built on `old`/`new` (same game and
/// strictness) are checked. Returns (profile id, rule index, note) for each edit to switch off.
pub fn check_neversink(store: &Store, ids: &[String], old: &[Segment], new: &[Segment], prices: Option<&PriceFile>, version: &str, now: u64) -> Vec<(String, usize, Rescued)> {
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
                let (was, now_b) = (place(old, &item, section), place(new, &item, section));
                let mut details = vec![edit_words(r, &p.name)];
                details.push(format!("NeverSink's update{}: before, it was in {}; now it's in {}.",
                    if version.is_empty() { String::new() } else { format!(" (version {version})") },
                    was.map_or("no tier".into(), block_words), now_b.map_or("no tier".into(), block_words)));
                details.push("When NeverSink moves something up, it's because it's worth more now, so the editor switched your edit off (it's kept in My edits, not deleted).".into());
                if let Some(c) = each_chaos(prices, &item) { details.push(format!("poe.ninja price now: about {} each.", chaos_words(c))); }
                let hidden = hidden_by(store, id);
                let near = now_b.map(|b| nearby(b, &item, &hidden, prices, |x| moved_up(standing(old, x, section), standing(new, x, section)))).unwrap_or_default();
                let with: Vec<&str> = near.iter().filter(|x| x.moved_up).map(|x| x.name.as_str()).collect();
                if !with.is_empty() { details.push(format!("He moved these up into the same tier too: {}.", with.join(", "))); }
                out.push((id.clone(), i, Rescued {
                    profile: id.clone(), filter: p.name.clone(), label: label(r), item: item.clone(),
                    why: format!("NeverSink moved it up to {} in his latest update", tier_words(n)), at: now, chaos: None, details,
                    type_path: now_b.map(|b| b.type_path.clone()).unwrap_or_default(), tier: now_b.and_then(|b| b.tier.clone()), nearby: near,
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
/// `bases`: each profile's NeverSink file (by profile id), to say where the item sits and what's next to it.
pub fn check_prices(store: &Store, game: Game, file: &PriceFile, limit: f64, bases: &std::collections::HashMap<String, Vec<Segment>>, now: u64) -> Vec<(String, usize, Rescued)> {
    check_inner(store, game, file, limit, &format!("{limit}c"), bases, now)
}

/// The limit in chaos for one game's setting (12 Dec: chaos is cheap in PoE 1 and dear in PoE 2, so each game has its
/// own amount and currency). `unit`: "chaos", "exalted" or "divine"; divine follows the market by itself. None when this
/// file can't price that currency yet (no Divine Orb on poe.ninja in the first hours of a league).
pub fn limit_in_chaos(file: &PriceFile, amount: f64, unit: &str) -> Option<f64> {
    let per = chaos_per_unit(file);
    let orb = |name: &str| price_of(file, None, name, "Currency").filter(|v| *v > 0.0).map(|v| v * per);
    match unit {
        "chaos" => Some(amount),
        "exalted" if file.unit == "exalted" => Some(amount * per),
        "exalted" => orb("Exalted Orb").map(|c| amount * c),
        "divine" => orb("Divine Orb").map(|c| amount * c),
        _ => Some(amount),
    }
}

/// How a limit reads in the notes: "20c", "15 ex", "0.1 div".
pub fn limit_words(amount: f64, unit: &str) -> String {
    let n = if amount.fract() == 0.0 { format!("{amount}") } else { format!("{}", (amount * 100.0).round() / 100.0) };
    match unit { "exalted" => format!("{n} ex"), "divine" => format!("{n} div"), _ => format!("{n}c") }
}

/// check_prices with one game's own setting (amount and currency).
pub fn check_prices_in(store: &Store, game: Game, file: &PriceFile, amount: f64, unit: &str, bases: &std::collections::HashMap<String, Vec<Segment>>, now: u64) -> Vec<(String, usize, Rescued)> {
    if amount <= 0.0 { return vec![]; }
    let Some(limit) = limit_in_chaos(file, amount, unit) else { return vec![] };
    check_inner(store, game, file, limit, &limit_words(amount, unit), bases, now)
}

fn check_inner(store: &Store, game: Game, file: &PriceFile, limit: f64, words: &str, bases: &std::collections::HashMap<String, Vec<Segment>>, now: u64) -> Vec<(String, usize, Rescued)> {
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
                let mut details = vec![edit_words(r, &p.name)];
                details.push(format!("poe.ninja ({} league, prices from {}) has one at about {}{}.", file.league_name.as_deref().unwrap_or(&file.league),
                    file.updated.replace('T', " ").trim_end_matches('Z'), chaos_words(each * per),
                    if stack > 1.0 { format!(", so the biggest stack your edit hid ({stack}) is about {}", chaos_words(worth)) } else { String::new() }));
                details.push(format!("That's at or over your limit of {words} (Home, or Settings → League and prices → Safety net), so the editor switched your edit off (it's kept in My edits, not deleted)."));
                if let Some(k) = kept { details.push(format!("You hid it again when it was worth {}; it's now more than double that.", chaos_words(k))); }
                let segs = bases.get(id);
                let b = segs.and_then(|s| place(s, &item, None));
                if let Some(b) = b { details.push(format!("NeverSink puts it in {}.", block_words(b))); }
                let hidden = hidden_by(store, id);
                let near = b.map(|b| nearby(b, &item, &hidden, Some(file), |_| false)).unwrap_or_default();
                out.push((id.clone(), i, Rescued {
                    profile: id.clone(), filter: p.name.clone(), label: label(r), item: item.clone(),
                    why: format!("{what} (your limit is {words})"), at: now, chaos: Some(worth), details,
                    type_path: b.map(|b| b.type_path.clone()).unwrap_or_default(), tier: b.and_then(|b| b.tier.clone()), nearby: near,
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

/// "Show this too" on a nearby item: switches off the edit (in this filter or one it builds on) that hides it by name.
/// Returns the filter whose edit it was.
pub fn show_too(store: &mut Store, profile: &str, item: &str) -> Option<String> {
    let mut id = profile.to_string();
    for _ in 0..10 {
        let p = store.profiles.get_mut(&id)?;
        if let Some(r) = p.rules.iter_mut().find(|r| !r.is_off() && matches!(r, Rule::Override { show: false, .. }) && named_items(r).iter().any(|x| x == item)) {
            r.set_off(true);
            return Some(p.name.clone());
        }
        id = p.parent.clone()?;
    }
    None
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
            output_file: "x.filter".into(), parent: None, rules, prices: None, theme: None, strictness: Some(5), levelling: None, base_picks: None });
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
        let b = place(&segs, "Jeweller's Orb", None).unwrap();
        assert_eq!(block_words(b), "currency → stackedsix, tier t5, stacks of >= 6 (shows)");
        let n = nearby(b, "Jeweller's Orb", &["Armourer's Scrap".into()], None, |_| false);
        assert_eq!(n.len(), 1);
        assert!(n[0].hidden_by_you);
    }

    #[test]
    fn neversink_moving_an_item_up_rescues_it() {
        let new = OLD.replace("$type->currency->trial->omen $tier->t5", "$type->currency->trial->omen $tier->t2")
            .replace("Hide # %H3", "Show # %H3");
        let store = profile(vec![hide("Omen of Return", &[]), hide("Jeweller's Orb", &[])]);
        let found = check_neversink(&store, &["red".into()], &parse_filter(OLD), &parse_filter(&new), None, "9.9", 1);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].1, 0);
        assert!(found[0].2.why.contains("tier 2"), "{}", found[0].2.why);
        let d = &found[0].2.details;
        assert!(d[1].contains("before, it was in currency → trial → omen, tier t5 (hidden)") && d[1].contains("now it's in currency → trial → omen, tier t2 (shows)"), "{d:?}");
        assert_eq!(found[0].2.type_path, vec!["currency", "trial", "omen"]);
        // Nothing changed: nothing rescued.
        assert!(check_neversink(&store, &["red".into()], &parse_filter(OLD), &parse_filter(OLD), None, "", 1).is_empty());
    }

    #[test]
    fn moved_bases_count_only_when_moved_down() {
        let p = |s: &str| s.split("->").map(String::from).collect::<Vec<_>>();
        let new = OLD.replace("$tier->t4 !c\n\tStackSize >= 6\n\tBaseType == \"Orb of Transmutation\"", "$tier->t2 !c\n\tStackSize >= 6\n\tBaseType == \"Orb of Transmutation\"");
        let down = Rule::MoveBase { type_path: p("currency->stackedsix"), base: "Orb of Transmutation".into(), to_tier: "t5".into(), off: false };
        let up = Rule::MoveBase { type_path: p("currency->stackedsix"), base: "Orb of Transmutation".into(), to_tier: "t1".into(), off: false };
        let store = profile(vec![down, up]);
        let found = check_neversink(&store, &["red".into()], &parse_filter(OLD), &parse_filter(&new), None, "9.9", 1);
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
        let bases: std::collections::HashMap<String, Vec<Segment>> = [("red".to_string(), parse_filter(OLD))].into();
        let found = check_prices(&store, Game::Poe1, &file, 20.0, &bases, 1);
        assert_eq!(found.iter().map(|f| f.1).collect::<Vec<_>>(), vec![0]);
        assert!(found[0].2.why.contains("45c"));
        assert!(found[0].2.details.iter().any(|d| d.contains("currency → trial → omen, tier t5 (hidden)")), "{:?}", found[0].2.details);
        assert_eq!(found[0].2.tier.as_deref(), Some("t5"));
        assert_eq!(apply(&mut store, found), vec!["red".to_string()]);
        assert!(store.profiles["red"].rules[0].is_off());
        assert_eq!(store.rescues.len(), 1);

        assert!(hide_again(&mut store, "red", "Hide: Omen of Return"));
        assert_eq!(show_too(&mut store, "red", "Portal Scroll").as_deref(), Some("Red-Maps"));
        assert!(store.profiles["red"].rules[1].is_off());
        store.profiles.get_mut("red").unwrap().rules[1].set_off(false);
        assert!(!store.profiles["red"].rules[0].is_off());
        assert!(store.rescues.is_empty());
        assert!(check_prices(&store, Game::Poe1, &file, 20.0, &bases, 2).is_empty(), "kept hidden at 45c");
        assert_eq!(check_prices(&store, Game::Poe1, &prices(&[("Omen of Return", 95.0)]), 20.0, &bases, 3).len(), 1);
        // A stack: 4 portal scrolls at 6c each are 24c.
        assert_eq!(check_prices(&store, Game::Poe1, &prices(&[("Portal Scroll", 6.0)]), 20.0, &bases, 3)[0].1, 1);
        assert!(check_prices(&store, Game::Poe1, &file, 0.0, &bases, 1).is_empty(), "0 = off");
        // Each game its own currency: 0.1 div with a 200c divine = 20c, same items found; exalted in a chaos file via its price.
        let mut f2 = file.clone();
        f2.items.push(crate::prices::PriceItem { name: "Divine Orb".into(), value: 200.0, ..f2.items[0].clone() });
        f2.items.push(crate::prices::PriceItem { name: "Exalted Orb".into(), value: 10.0, ..f2.items[0].clone() });
        assert_eq!(limit_in_chaos(&f2, 0.1, "divine"), Some(20.0));
        assert_eq!(limit_in_chaos(&f2, 2.0, "exalted"), Some(20.0));
        assert_eq!(limit_words(0.1, "divine"), "0.1 div");
        assert!(limit_in_chaos(&file, 1.0, "divine").is_none(), "no divine price yet: off, not everything");
    }
}
