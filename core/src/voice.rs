//! Talking to Lodestone (23 Dec 2026, he asked by voice: "click a button … and say, for the next little while, I want all
//! mana flasks to show … it can be anything"). Words -> what to change in the filter, for how long, and how to put it back.
//! Plain requests are read here (`quick`); looser ones go to Claude, which fills in the same `Ask` (`schema`, `system`).

use crate::ask::COLOURS;
use crate::item::Item;
use crate::rules::{add_rule, custom_rule, quick_rule, same_slot, Action, Beam, CustomStyle, MatchOpts, Minimap, Rule, Sound, When};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// "For a little while", when no time is given.
pub const A_WHILE: u32 = 60;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(default)]
pub struct Target { pub name: String, pub rarity: Option<String> }

/// What was said, in parts.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(default)]
pub struct Ask {
    /// "change", "undo", "yes", "no" or "unclear".
    pub kind: String,
    /// "show", "hide", "highlight", "louder", "quieter" or "icon".
    pub intent: String,
    pub targets: Vec<Target>,
    pub colour: Option<String>,
    pub min_stack: Option<u32>,
    pub below_stack: Option<u32>,
    pub when: Option<When>,
    /// None = until changed.
    pub minutes: Option<u32>,
    /// For "unclear": what to say back.
    pub say: String,
}

/// The names the filter in use understands: item classes, and base name -> class ("" when not known).
#[derive(Debug, Clone, Default)]
pub struct Names {
    pub classes: Vec<String>,
    pub bases: BTreeMap<String, String>,
    /// Names the filter only uses as a part of others ("Uncut Skill Gem"): never with `==`, the game would refuse the filter.
    pub parts: Vec<String>,
    /// The same for item classes.
    pub part_classes: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
enum Found {
    One { class: String, base: String },
    /// Several items sharing a name: what to call them, the condition, how many kinds (0 = not known).
    Family { called: String, line: String, kinds: usize, sample: String },
}

fn norm(s: &str) -> String {
    let t: String = s.to_lowercase().chars().filter(|c| *c != '\'' && *c != '’').map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect();
    t.split_whitespace().map(|w| match w { "two" | "2" | "2h" => "2h", "one" | "1" | "1h" => "1h", w => w }).filter(|w| !matches!(*w, "hand" | "handed" | "the"))
        .map(|w| if w.len() > 3 && !w.ends_with("ss") { w.strip_suffix("ves").map(|x| format!("{x}ff")).filter(|x| x.ends_with("staff")).unwrap_or_else(|| w.trim_end_matches('s').to_string()) } else { w.to_string() })
        .collect::<Vec<_>>().join(" ")
}

/// What players call a class, when it isn't its name.
const CALLED: [(&str, &str); 22] = [
    ("currency", "Stackable Currency"), ("chest", "Body Armours"), ("chest piece", "Body Armours"), ("body armor", "Body Armours"), ("helm", "Helmets"),
    ("ammy", "Amulets"), ("shoe", "Boots"), ("focus", "Foci"), ("map", "Maps"), ("way stone", "Waystones"), ("map", "Waystones"), ("logbook", "Expedition Logbook"),
    ("tablet", "Tablet"), ("omen", "Omen"), ("quarter staff", "Quarterstaves"), ("health flask", "Life Flasks"), ("health pot", "Life Flasks"),
    ("life pot", "Life Flasks"), ("mana pot", "Mana Flasks"), ("mana potion", "Mana Flasks"), ("div card", "Divination Cards"), ("card", "Divination Cards"),
];

impl Names {
    /// A name exactly as the game has it (plural or not, "2h" for "two hand").
    fn exact(&self, said: &str) -> Vec<Found> {
        let n = norm(said);
        if n.is_empty() { return vec![]; }
        if n == "flask" { return self.classes.iter().filter(|c| c.ends_with("Flasks")).map(|c| Found::One { class: c.clone(), base: String::new() }).collect(); }
        // A currency's own name before a class ("Gold", "Chaos Orb"): gold is matched by name.
        let short: &[(&str, &str)] = &[("chao", "Chaos Orb"), ("divine", "Divine Orb"), ("exalted", "Exalted Orb"), ("exalt", "Exalted Orb"), ("gold", "Gold")];
        let n2 = short.iter().find(|(s, _)| *s == n).map(|(_, b)| norm(b)).unwrap_or_else(|| n.clone());
        if let Some(c) = self.classes.iter().find(|c| norm(c) == n && *c != "Gold") { return vec![Found::One { class: c.clone(), base: String::new() }]; }
        if let Some((b, c)) = self.bases.iter().find(|(b, _)| norm(b) == n2) { return vec![Found::One { class: c.clone(), base: b.clone() }]; }
        if n == "gold" { return vec![Found::One { class: String::new(), base: "Gold".into() }]; }
        CALLED.iter().filter(|(s, _)| norm(s) == n).find_map(|(_, c)| self.classes.iter().find(|x| x == c))
            .map(|c| vec![Found::One { class: c.clone(), base: String::new() }]).unwrap_or_else(|| self.family(&n).into_iter().collect())
    }

    /// "Runes", "uncut gems", "soul cores": every item with those words in its name.
    fn family(&self, n: &str) -> Option<Found> {
        let want: Vec<&str> = n.split(' ').collect();
        // One loose word like "greater" or "old" isn't an item.
        if want.iter().all(|w| w.len() < 4 || matches!(*w, "greater" | "lesser" | "perfect" | "item" | "stuff" | "thing" | "good" | "loot" | "gear" | "drop")) { return None; }
        let all_in = |b: &&String| { let b = norm(b); want.iter().all(|w| b.split(' ').any(|x| x == *w)) };
        let quoted = |l: &[&String]| l.iter().map(|b| format!("\"{}\"", b.replace('"', ""))).collect::<Vec<_>>().join(" ");
        let exact: Vec<&String> = self.bases.keys().filter(all_in).collect();
        let parts: Vec<&String> = self.parts.iter().filter(all_in).collect();
        let (list, line) = if !exact.is_empty() { let l = format!("BaseType == {}", quoted(&exact)); (exact, l) } else if !parts.is_empty() { let l = format!("BaseType {}", quoted(&parts)); (parts.clone(), l) } else { return None };
        let called = if list.len() == 1 { list[0].clone() } else { n.split(' ').map(|w| w[..1].to_uppercase() + &w[1..]).collect::<Vec<_>>().join(" ") };
        Some(Found::Family { called, line, kinds: if parts.len() == list.len() { 0 } else { list.len() }, sample: list[list.len() - 1].clone() })
    }

    /// An item whose picture stands for a class.
    fn sample(&self, class: &str) -> Option<String> {
        // Kinds whose own names the lists leave out, or have no picture for.
        const PICS: [(&str, &str); 7] = [("Mana Flasks", "Gargantuan Mana Flask"), ("Life Flasks", "Gargantuan Life Flask"), ("Rings", "Ruby Ring"), ("Amulets", "Gold Amulet"),
            ("Belts", "Wide Belt"), ("Jewels", "Ruby"), ("Stackable Currency", "Chaos Orb")];
        if let Some((_, b)) = PICS.iter().find(|(c, _)| *c == class) { return Some(b.to_string()); }
        self.bases.iter().filter(|(_, c)| *c == class).map(|(b, _)| b).last()
            .or_else(|| { let n = norm(class); self.bases.keys().filter(|b| norm(b).split(' ').any(|w| w == n)).last() }).cloned()
    }
}

fn number(w: &str) -> Option<u32> {
    const W: [(&str, u32); 14] = [("a", 1), ("an", 1), ("one", 1), ("two", 2), ("three", 3), ("four", 4), ("five", 5), ("ten", 10), ("fifteen", 15), ("twenty", 20), ("thirty", 30), ("forty", 40), ("half", 30), ("sixty", 60)];
    w.parse().ok().or_else(|| W.iter().find(|x| x.0 == w).map(|x| x.1))
}

/// Takes "for the next hour" / "for a little while" off the words: (words without it, minutes).
fn time_off(words: &[&str]) -> (Vec<String>, Option<u32>) {
    for i in 0..words.len() {
        if words[i] != "for" { continue; }
        let mut j = i + 1;
        while matches!(words.get(j), Some(&("the" | "next" | "about" | "like" | "another"))) { j += 1; }
        let rest = &words[j..];
        let (mins, n) = match rest {
            [a, b, c, ..] if *a == "half" && *b == "an" && *c == "hour" => (Some(30), 3),
            [a, b, c, ..] if *a == "a" && matches!(*b, "little" | "short") && matches!(*c, "while" | "bit") => (Some(A_WHILE), 3),
            [a, b, ..] if matches!(*a, "little" | "short") && matches!(*b, "while" | "bit") => (Some(A_WHILE), 2),
            [a, b, ..] if *a == "a" && matches!(*b, "while" | "bit") => (Some(A_WHILE), 2),
            ["now", ..] => (Some(A_WHILE), 1),
            ["a", "couple", "of", u, ..] if u.starts_with("hour") => (Some(120), 4),
            ["couple", "of", u, ..] if u.starts_with("hour") => (Some(120), 3),
            [a, b, ..] if number(a).is_some() && b.starts_with("min") => (number(a), 2),
            [a, b, ..] if number(a).is_some() && b.starts_with("hour") => (number(a).map(|n| n * 60), 2),
            ["hour", ..] => (Some(60), 1),
            _ => (None, 0),
        };
        if mins.is_some() {
            let out = words[..i].iter().chain(&words[j + n..]).map(|s| s.to_string()).collect();
            return (out, mins);
        }
    }
    (words.iter().map(|s| s.to_string()).collect(), None)
}

/// A plain request, read here: only when every word is understood. Anything else is None (Claude's turn).
pub fn quick(text: &str, names: &Names) -> Option<Ask> {
    let clean: String = text.to_lowercase().replace(['’', '\''], "").chars().map(|c| if c.is_alphanumeric() || c == '-' { c } else { ' ' }).collect();
    let all = clean.split_whitespace().collect::<Vec<_>>();
    let line = all.join(" ");
    let one = |kind: &str| Some(Ask { kind: kind.into(), ..Default::default() });
    match line.as_str() {
        "yes" | "yeah" | "yep" | "yes please" | "yeah sure" | "sure" | "do it" | "ok" | "okay" | "go ahead" | "yes do it" => return one("yes"),
        "no" | "nope" | "cancel" | "never mind" | "nevermind" | "stop" | "dont" | "no thanks" => return one("no"),
        "undo" | "undo that" | "undo it" | "put it back" | "put that back" | "change it back" | "back to normal" => return one("undo"),
        _ => {}
    }
    let (words, minutes) = time_off(&all);
    let mut w: Vec<&str> = words.iter().map(String::as_str).collect();
    // Politeness at the start, and "please" at the end.
    loop {
        let n = [&["can", "you"][..], &["could", "you"], &["i", "want", "you", "to"], &["i", "want", "to", "see"], &["i", "want"], &["id", "like"], &["please"], &["lodestone"], &["hey"], &["ok"], &["okay"], &["um"], &["uh"], &["so"], &["just"]]
            .iter().find(|p| w.starts_with(p)).map(|p| p.len());
        match n { Some(n) => { let see = w.starts_with(&["i", "want", "to", "see"]) || (w.starts_with(&["i", "want"]) && w.last() == Some(&"show")); w.drain(..n); if see { if w.last() == Some(&"show") { w.pop(); if w.last() == Some(&"to") { w.pop(); } } w.insert(0, "show"); } }, None => break }
    }
    while matches!(w.last(), Some(&("please" | "thanks" | "again"))) { w.pop(); }
    let starts: [(&[&str], &str); 11] = [(&["stop", "showing", "me"], "hide"), (&["stop", "showing"], "hide"), (&["dont", "show", "me"], "hide"), (&["dont", "show"], "hide"),
        (&["get", "rid", "of"], "hide"), (&["show", "me"], "show"), (&["show"], "show"), (&["hide"], "hide"), (&["highlight"], "highlight"), (&["mute"], "quieter"), (&["unhide"], "show")];
    let (p, intent) = starts.iter().find(|(p, _)| w.starts_with(p))?;
    let mut intent = *intent;
    w.drain(..p.len());
    while matches!(w.first(), Some(&("all" | "every" | "any" | "the" | "my" | "of"))) { w.remove(0); }
    let mut colour = None;
    if w.len() > 2 && matches!(w[w.len() - 2], "in" | "as") {
        if let Some(c) = COLOURS.iter().find(|c| c.eq_ignore_ascii_case(w[w.len() - 1])) {
            colour = Some(c.to_string()); w.truncate(w.len() - 2);
            if intent == "show" { intent = "highlight"; }
        }
    }
    let rarity = w.first().and_then(|x| match *x { "white" | "normal" => Some("Normal"), "blue" | "magic" => Some("Magic"), "yellow" | "rare" => Some("Rare"), "unique" => Some("Unique"), _ => None });
    if names.exact(&w.join(" ")).is_empty() { if rarity.is_some() { w.remove(0); } } else if rarity.is_some() { return None; }
    let name = w.join(" ");
    // Hiding every rarity of a kind of gear, uniques too, is hardly ever what was meant: ask Claude to read it.
    if names.exact(&name).is_empty() { return None; }
    Some(Ask { kind: "change".into(), intent: intent.into(), targets: vec![Target { name, rarity: rarity.map(String::from) }], colour, minutes, ..Default::default() })
}

/// The form Claude fills in.
pub fn schema() -> serde_json::Value {
    let or_null = |mut v: serde_json::Value| { let t = v["type"].take(); v["type"] = serde_json::json!([t, "null"]); v };
    let listed = |l: Vec<&str>| { let mut l: Vec<serde_json::Value> = l.into_iter().map(|s| s.into()).collect(); l.push(serde_json::Value::Null); serde_json::json!({ "type": ["string", "null"], "enum": l }) };
    serde_json::json!({ "type": "object", "additionalProperties": false,
        "required": ["kind", "intent", "targets", "colour", "min_stack", "below_stack", "when", "minutes", "say"],
        "properties": {
            "kind": { "type": "string", "enum": ["change", "undo", "yes", "no", "unclear"] },
            "intent": { "type": "string", "enum": ["show", "only_show", "hide", "highlight", "louder", "quieter", "icon"] },
            "targets": { "type": "array", "items": { "type": "object", "additionalProperties": false, "required": ["name", "rarity"], "properties": {
                "name": { "type": "string" }, "rarity": listed(vec!["Normal", "Magic", "Rare", "Unique"]) } } },
            "colour": listed(COLOURS.to_vec()),
            "min_stack": or_null(serde_json::json!({ "type": "integer" })), "below_stack": or_null(serde_json::json!({ "type": "integer" })),
            "when": listed(vec!["levelling", "maps"]),
            "minutes": or_null(serde_json::json!({ "type": "integer" })),
            "say": { "type": "string" } } })
}

/// What Claude is told.
pub fn system(names: &Names, poe2: bool) -> String {
    format!("You turn a Path of Exile{} player's spoken words into one change to their loot filter. The words come from speech recognition while a game plays: \
        read misheard item names generously.\n\
        kind: change, or undo (put the last change back), yes, no, or unclear.\n\
        intent: show = it's hidden and should show plainly; highlight = make it stand out, in a colour; icon = only a beam and map icon.\n\
        targets: only what they named, nothing extra. name is one of these item classes exactly: {}. Or one item's own base name (\"Chaos Orb\", \"Ruby Ring\"; gold on the ground is \"Gold\"). \
        Or a word many items share, on its own: \"Rune\", \"Essence\", \"Soul Core\", \"Uncut Gem\", \"Catalyst\".\n\
        \"only show X over 500\" = intent only_show with min_stack 500.\n\
        rarity: only if they said one (white = Normal, blue = Magic, yellow = Rare). minutes: \"a while\", \"a bit\", \"for now\" = {A_WHILE}, \"a couple of hours\" = 120; null when they gave no time.\n\
        min_stack and below_stack are only for how many are in a stack, never a tier, level or quality.\n\
        A filter can't know an item's price or its mod rolls. If the words ask for that, for a tier, level or quality, or for something that isn't a loot filter change, or you can't tell: \
        kind unclear, no targets, and in say one short plain sentence (under 20 words) on what you couldn't do. Otherwise say is empty.",
        if poe2 { " 2" } else { "" }, names.classes.join(", "))
}

/// An `Ask` made into filter edits.
#[derive(Debug, Clone, PartialEq)]
pub struct Made {
    pub rules: Vec<Rule>,
    /// "Showing all Mana Flasks for an hour".
    pub words: String,
    /// Wait for a yes first: it hides something, or covers a lot.
    pub ask_first: bool,
    /// Items whose pictures show what it's about.
    pub pics: Vec<String>,
}

pub fn length(minutes: u32) -> String {
    match minutes { 60 => "an hour".into(), 30 => "half an hour".into(), 1 => "a minute".into(), m if m % 60 == 0 => format!("{} hours", m / 60), m if m > 60 => format!("{} h {} min", m / 60, m % 60), m => format!("{m} minutes") }
}

pub fn make(ask: &Ask, names: &Names) -> Result<Made, String> {
    // "Only show gold over 500" = hide the smaller stacks. Claude can also get that the wrong way round ("hide 10 or more", "show under 500"),
    // and nobody means those: hiding only the big stacks, or showing only the small ones.
    let turned = match (ask.intent.as_str(), ask.min_stack, ask.below_stack) {
        ("only_show", None, None) => Some(Ask { intent: "show".into(), ..ask.clone() }),
        ("only_show", n, b) | ("hide", n @ Some(_), b @ None) => Some(Ask { intent: "hide".into(), min_stack: None, below_stack: n.or(b), ..ask.clone() }),
        (i, None, Some(_)) if i != "hide" => Some(Ask { intent: "hide".into(), ..ask.clone() }),
        _ => None,
    };
    let ask = turned.as_ref().unwrap_or(ask);
    let mut rules = vec![];
    let (mut said, mut pics, mut wide): (Vec<String>, Vec<String>, bool) = (vec![], vec![], false);
    if ask.targets.is_empty() { return Err("I didn't catch which item you meant".into()); }
    if ask.targets.len() > 8 { return Err("That's a lot at once: try a few items at a time".into()); }
    let plain = |hidden: bool| CustomStyle { font_size: 40, text: [235, 235, 235, 255], border: Some([150, 150, 150, 255]), background: [20, 20, 20, 235],
        beam: hidden.then(|| Beam { colour: ask.colour.clone().unwrap_or_else(|| "Purple".into()), temp: false }),
        minimap: hidden.then(|| Minimap { size: 1, colour: ask.colour.clone().unwrap_or_else(|| "Purple".into()), shape: "Star".into() }), sound: Sound::Off, label_hidden: hidden };
    let opts = |r: bool| MatchOpts { same_rarity: r, min_stack: ask.min_stack, below_stack: ask.below_stack, when: ask.when.unwrap_or_default(), ..Default::default() };
    for t in &ask.targets {
        let found = names.exact(&t.name);
        if found.is_empty() { return Err(format!("I don't know an item called “{}”", t.name.trim())); }
        for f in found {
            // Only these come in stacks: a number about anything else was a tier or a level.
            if let Found::One { class, .. } = &f {
                if (ask.min_stack.is_some() || ask.below_stack.is_some()) && !matches!(class.as_str(), "" | "Stackable Currency" | "Augment" | "Omen" | "Divination Cards" | "Map Fragments") {
                    return Err(format!("I can't go by tier or level yet, only by stack size, so {class} are as they were"));
                }
            }
            let who = |what: String, all: bool| match &t.rarity { Some(r) if all => format!("all {} {what}", r.to_lowercase()), Some(r) => format!("{} {what}", r.to_lowercase()), None if all => format!("all {what}"), None => what };
            let (item, family) = match &f {
                Found::One { class, base } => {
                    pics.extend(if base.is_empty() { names.sample(class) } else { Some(base.clone()) });
                    said.push(if base.is_empty() { who(class.clone(), true) } else { who(base.clone(), false) });
                    (Item { item_class: class.clone(), base_type: base.clone(), rarity: t.rarity.clone().unwrap_or_default(), ..Default::default() }, None)
                }
                Found::Family { called, line, kinds, sample } => {
                    pics.push(sample.clone());
                    wide |= *kinds > 40;
                    said.push(if *kinds == 1 || line.matches('"').count() == 2 { who(called.clone(), false) } else if *kinds > 0 { format!("{} ({kinds} kinds)", who(format!("{called} items"), true)) } else { who(format!("{called} items"), true) });
                    // A stand-in name, swapped for the real condition below.
                    (Item { base_type: called.clone(), rarity: t.rarity.clone().unwrap_or_default(), ..Default::default() }, Some((called, line)))
                }
            };
            let o = opts(t.rarity.is_some());
            let mut rule = match ask.intent.as_str() {
                "hide" => quick_rule(&item, Action::Hide, None, &o),
                "show" => custom_rule(&item, &plain(false), &o),
                "icon" => custom_rule(&item, &plain(true), &o),
                "louder" => quick_rule(&item, Action::Louder, None, &o),
                "quieter" => quick_rule(&item, Action::Quieter, None, &o),
                _ => quick_rule(&item, Action::Highlight, Some(ask.colour.as_deref().unwrap_or("Purple")), &o),
            };
            if let (Some((called, line)), Rule::Override { label, conditions, .. }) = (family, &mut rule) {
                // "Preset:" = covers many items: listed and removable in My edits, not opened as one item.
                *label = format!("Preset: {called} items, by voice ({})", ask.intent);
                for c in conditions.iter_mut().filter(|c| c.starts_with("BaseType")) { *c = line.clone(); }
            }
            if let Rule::Override { conditions, .. } = &mut rule {
                if names.part_classes.contains(&item.item_class) { for c in conditions { if c.starts_with("Class == ") { *c = c.replacen("== ", "", 1); } } }
            }
            rules.push(rule);
        }
    }
    said.dedup();
    let list = match said.split_last() { Some((l, rest)) if !rest.is_empty() => format!("{} and {l}", rest.join(", ")), Some((l, _)) => l.clone(), None => String::new() };
    let mut words = match ask.intent.as_str() {
        "hide" => format!("Hiding {list}"), "show" => format!("Showing {list}"), "icon" => format!("Showing only a beam and map icon for {list}"),
        "louder" => format!("Making {list} bigger and louder"), "quieter" => format!("Making {list} small and silent"),
        _ => format!("Highlighting {list} in {}", ask.colour.as_deref().unwrap_or("Purple").to_lowercase()),
    };
    match (ask.min_stack, ask.below_stack) {
        (Some(a), Some(b)) => words.push_str(&format!(", stacks of {a} to {}", b.saturating_sub(1))),
        (Some(a), None) => words.push_str(&format!(", stacks of {a} or more")), (None, Some(b)) => words.push_str(&format!(", stacks under {b}")), _ => {}
    }
    match ask.when { Some(When::Levelling) => words.push_str(", while levelling"), Some(When::Maps) => words.push_str(", in maps"), _ => {} }
    if let Some(m) = ask.minutes { words.push_str(&format!(" for {}", length(m.clamp(1, 24 * 60)))); }
    let ask_first = matches!(ask.intent.as_str(), "hide" | "icon") || wide || rules.len() > 3;
    pics.truncate(4);
    Ok(Made { rules, words, ask_first, pics })
}

// ---------- putting it in, and back ----------

/// One edit put in, and what it replaced (where it was in the list).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Swap { pub new: Rule, #[serde(default)] pub old: Vec<(usize, Rule)> }

/// A change made by voice, until it's put back.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Change { pub id: u64, pub profile: String, pub words: String, #[serde(default)] pub until: Option<u64>, pub swaps: Vec<Swap> }

/// The same item, or the same family of items, as an edit already there.
fn same(a: &Rule, b: &Rule) -> bool {
    same_slot(a, b) || matches!((a, b), (Rule::Override { conditions: x, .. }, Rule::Override { conditions: y, .. }) if x == y)
}

pub fn put_in(rules: &mut Vec<Rule>, new: &[Rule]) -> Vec<Swap> {
    new.iter().map(|n| {
        let old = rules.iter().enumerate().filter(|(_, r)| same(r, n)).map(|(i, r)| (i, r.clone())).collect();
        rules.retain(|r| !same(r, n));
        add_rule(rules, n.clone());
        Swap { new: n.clone(), old }
    }).collect()
}

/// Puts a change back. An edit changed or removed since is left alone. True when anything changed.
pub fn put_back(rules: &mut Vec<Rule>, swaps: &[Swap]) -> bool {
    let mut any = false;
    for s in swaps.iter().rev() {
        let Some(i) = rules.iter().position(|r| *r == s.new) else { continue };
        rules.remove(i);
        for (at, r) in &s.old { let at = (*at).min(rules.len()); rules.insert(at, r.clone()); }
        any = true;
    }
    any
}

/// A newer change over the same item as a running one takes its place: what goes back later is what was there before both.
pub fn take_over(running: &mut Vec<Change>, newer: &mut Change) {
    for s in &mut newer.swaps {
        for c in running.iter_mut().filter(|c| c.profile == newer.profile) {
            if let Some(i) = c.swaps.iter().position(|x| s.old.iter().any(|(_, o)| *o == x.new)) { s.old = c.swaps.remove(i).old; }
        }
    }
    running.retain(|c| !c.swaps.is_empty());
}

#[cfg(test)]
mod tests {
    use super::*;
    fn names() -> Names {
        Names { classes: ["Amulets", "Body Armours", "Life Flasks", "Mana Flasks", "Quarterstaves", "Rings", "Stackable Currency", "Two Hand Maces", "Waystones"].map(String::from).to_vec(),
            bases: [("Chaos Orb", "Stackable Currency"), ("Gold", ""), ("Ruby Ring", "Rings"), ("Ultimate Mana Flask", "Mana Flasks"), ("Adept Rune", ""), ("Healing Runes", "")].map(|(a, b)| (a.to_string(), b.to_string())).into(),
            part_classes: vec!["Rings".into()], parts: ["Rune", "Uncut Skill Gem", "Uncut Spirit Gem"].map(String::from).to_vec() }
    }
    fn say(t: &str) -> String { match quick(t, &names()) { Some(a) if a.kind == "change" => make(&a, &names()).unwrap().words, Some(a) => a.kind, None => "claude".into() } }

    #[test]
    fn plain_requests_are_read_here() {
        assert_eq!(say("For the next little while, I want all mana flasks to show."), "Showing all Mana Flasks for an hour");
        assert_eq!(say("Show me mana flasks for 20 minutes"), "Showing all Mana Flasks for 20 minutes");
        assert_eq!(say("hide white rings"), "Hiding all normal Rings");
        assert_eq!(say("Can you highlight chaos orbs in red for two hours, please?"), "Highlighting Chaos Orb in red for 2 hours");
        assert_eq!(say("stop showing two-handed maces for half an hour"), "Hiding all Two Hand Maces for half an hour");
        assert_eq!(say("show all flasks for now"), "Showing all Life Flasks and all Mana Flasks for an hour");
        assert_eq!(say("show gold"), "Showing Gold");
        assert_eq!(say("show quarterstaffs"), "Showing all Quarterstaves");
        assert_eq!((say("Undo that."), say("Yeah, sure."), say("Cancel")), ("undo".into(), "yes".into(), "no".into()));
    }

    #[test]
    fn families_of_items() {
        assert_eq!(say("show me runes for a couple of hours"), "Showing all Rune items (2 kinds) for 2 hours");
        assert_eq!(say("show uncut gems"), "Showing all Uncut Gem items");
        assert_eq!(say("highlight uncut spirit gems in blue"), "Highlighting Uncut Spirit Gem in blue");
        let line = |t: &str| match &make(&quick(t, &names()).unwrap(), &names()).unwrap().rules[0] { Rule::Override { conditions, .. } => conditions.join(" | "), _ => unreachable!() };
        assert_eq!(line("show runes"), "BaseType == \"Adept Rune\" \"Healing Runes\"");
        // Part names never with ==: the game would refuse the whole filter.
        assert_eq!(line("show uncut gems"), "BaseType \"Uncut Skill Gem\" \"Uncut Spirit Gem\"");
        assert_eq!((line("hide rings"), line("hide amulets")), ("Class \"Rings\"".into(), "Class == \"Amulets\"".into()));
        let mut rules = vec![];
        put_in(&mut rules, &make(&quick("show runes", &names()).unwrap(), &names()).unwrap().rules);
        put_in(&mut rules, &make(&quick("hide runes", &names()).unwrap(), &names()).unwrap().rules);
        assert_eq!(rules.len(), 1, "asked again: one edit, not two");
    }

    #[test]
    fn anything_else_is_for_claude() {
        for t in ["stop showing me white rings and stuff unless it's worth something", "show rings but not the bad ones", "I want more currency", "open my shop", "hide it", ""] { assert_eq!(say(t), "claude", "{t}"); }
    }

    #[test]
    fn hiding_waits_for_a_yes() {
        let m = |t: &str| make(&quick(t, &names()).unwrap(), &names()).unwrap().ask_first;
        assert!(m("hide rings") && !m("show rings") && !m("highlight chaos orbs"));
        let a = Ask { kind: "change".into(), intent: "show".into(), targets: vec![Target { name: "Ring of Nonsense".into(), rarity: None }], ..Default::default() };
        assert!(make(&a, &names()).is_err(), "a name the filter wouldn't take never gets in");
    }

    #[test]
    fn claudes_answer_reads_in() {
        let a: Ask = serde_json::from_str(r#"{"kind":"change","intent":"hide","targets":[{"name":"Rings","rarity":"Normal"},{"name":"Amulets","rarity":null}],"colour":null,"min_stack":null,"below_stack":null,"when":"maps","minutes":null,"say":""}"#).unwrap();
        let m = make(&a, &names()).unwrap();
        assert_eq!(m.words, "Hiding all normal Rings and all Amulets, in maps");
        assert!(m.ask_first && m.rules.len() == 2);
    }

    #[test]
    fn numbers_are_stacks() {
        let a = |intent: &str, name: &str| make(&Ask { kind: "change".into(), intent: intent.into(), targets: vec![Target { name: name.into(), rarity: None }], below_stack: Some(500), ..Default::default() }, &names());
        let m = a("show", "Gold").unwrap();
        assert_eq!((m.words.as_str(), m.ask_first), ("Hiding Gold, stacks under 500", true));
        assert!(a("hide", "Waystones").is_err());
        let b = |intent: &str| make(&Ask { kind: "change".into(), intent: intent.into(), targets: vec![Target { name: "Chaos Orb".into(), rarity: None }], min_stack: Some(10), ..Default::default() }, &names()).unwrap().words;
        assert_eq!((b("only_show").as_str(), b("hide").as_str(), b("highlight").as_str()), ("Hiding Chaos Orb, stacks under 10", "Hiding Chaos Orb, stacks under 10", "Highlighting Chaos Orb in purple, stacks of 10 or more"));
    }

    #[test]
    fn it_goes_back_to_how_it_was() {
        let r = |t: &str| make(&quick(t, &names()).unwrap(), &names()).unwrap().rules;
        let mut rules = vec![r("hide mana flasks").remove(0), r("show gold").remove(0)];
        let before = rules.clone();
        let ch = |id, swaps| Change { id, profile: "p".into(), words: String::new(), until: Some(1), swaps };
        let mut a = ch(1, put_in(&mut rules, &r("show mana flasks")));
        assert_eq!(rules.len(), 2);
        // An edit of his own meanwhile stays.
        add_rule(&mut rules, r("hide rings").remove(0));
        // Asked again before the first ran out: only the first state comes back, once.
        let mut b = ch(2, put_in(&mut rules, &r("highlight mana flasks")));
        let mut running = vec![a.clone()];
        take_over(&mut running, &mut b);
        assert!(running.is_empty());
        assert!(!put_back(&mut rules, &a.swaps), "the first is gone already");
        assert!(put_back(&mut rules, &b.swaps));
        assert_eq!(rules[..2], before[..]);
        assert_eq!(rules.len(), 3);
        a.swaps.clear();
    }

    /// Dev check on a copy of his real filters, written to a temp folder: PROFILES=<profiles.json> OUT=<empty folder>.
    #[test]
    #[ignore]
    fn on_his_real_filter() {
        use crate::evaluate::{evaluate, Ctx};
        let out = std::path::PathBuf::from(std::env::var("OUT").unwrap());
        let mut store = crate::profiles::Store::load(std::path::Path::new(&std::env::var("PROFILES").unwrap()));
        let id = store.active.clone().unwrap();
        let read = |f: &str| crate::filter::parse_filter(&std::fs::read_to_string(out.join(f)).unwrap());
        let file = store.profiles[&id].output_file.clone();
        let look = |class: &str, base: &str, rarity: &str| { let i = Item { item_class: class.into(), base_type: base.into(), rarity: rarity.into(), item_level: Some(80), ..Default::default() };
            evaluate(&read(&file), &Ctx { item: &i, area_level: Some(80), stack: Some(1), from_screen: false }).visibility };
        let mut n = names();
        n.bases.clear();
        for s in crate::filter::parse_filter(&std::fs::read_to_string(&store.profiles[&id].base_file).unwrap()) { if let crate::filter::Segment::Block(b) = s {
            if b.lines.iter().any(|l| l.contains("BaseType ==")) { for x in b.base_types() { n.bases.insert(x, String::new()); } } } }
        crate::profiles::build(&store, &id, &out).unwrap();
        let first = std::fs::read(out.join(&file)).unwrap();
        for (say, class, base, rarity) in [("for the next little while I want all mana flasks to show", "Mana Flasks", "Lesser Mana Flask", "Normal"), ("hide runes for an hour", "Augment", "Adept Rune", "Currency"),
            ("hide divine orbs", "Stackable Currency", "Divine Orb", "Currency"), ("show white rings", "Rings", "Ruby Ring", "Normal")] {
            let a = quick(say, &n).unwrap();
            let made = make(&a, &n).unwrap();
            let before = look(class, base, rarity);
            let swaps = put_in(&mut store.profiles.get_mut(&id).unwrap().rules, &made.rules);
            crate::profiles::build(&store, &id, &out).unwrap();
            let now = look(class, base, rarity);
            assert_eq!(now, if a.intent == "hide" { "Hide" } else { "Show" }, "{say}");
            assert!(put_back(&mut store.profiles.get_mut(&id).unwrap().rules, &swaps));
            crate::profiles::build(&store, &id, &out).unwrap();
            println!("{}: {before} -> {now} -> {}", made.words, look(class, base, rarity));
            assert!(std::fs::read(out.join(&file)).unwrap() == first, "{say}: the file is back to exactly what it was");
        }
    }
}
