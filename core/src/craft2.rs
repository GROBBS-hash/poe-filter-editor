//! PoE 2 crafting (17 Dec 2026, idea from Arbiter): which mods can roll on a base at an item level, how likely the
//! next random mod is each one, and the ways to get a mod (essences, Exalted / Chaos / Regal / Transmutation, side omens).
//! Data: core/data/poe2_craft.json, built by tools/build_craft_data2.py from the game's files (RePoE) and poe2db.
//! GGG keeps PoE 2's spawn weights out of the game files, so how common each mod is comes from poe2db's estimates
//! (1000 common … 250 rare): the chances are a guide, not exact.
//! Rules used (PoE 2): magic items hold 1 prefix + 1 suffix, rares 3 + 3. Transmutation makes a normal item magic with
//! 1 mod, Augmentation adds one to a magic item, Regal makes it rare adding one, Exalted adds one to a rare, Chaos
//! removes a random mod and adds one. Essences turn a magic item rare with their mod; Perfect (and the special) ones
//! remove a random mod from a rare and add theirs.
use crate::craft::{first_bottom, first_top, shape, Way};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Deserialize)]
struct RawMod { name: String, gen: String, lvl: u32, text: String, group: String, r#type: String, tags: Vec<String>, sw: Vec<(String, f64)>,
    #[serde(default)] essence: bool }
#[derive(Debug, Deserialize)]
struct RawEssMod { text: String, affix: String }
#[derive(Debug, Deserialize)]
struct RawEssence { name: String, #[serde(default)] perfect: bool, mods: HashMap<String, RawEssMod> }
#[derive(Debug, Deserialize)]
struct RawOmen { name: String, text: String }
#[derive(Debug, Deserialize)]
struct Data { bases: HashMap<String, (String, u32, Vec<String>)>, mods: Vec<RawMod>, weights: HashMap<String, f64>, essences: Vec<RawEssence>, omens: Vec<RawOmen> }

/// The data in use: the app's own copy, or a newer one downloaded since (crate::datafeed).
static DATA: crate::datafeed::Slot<Data> = crate::datafeed::Slot::new();

fn data() -> &'static Data { DATA.get(|| parse(crate::datafeed::CRAFT2).expect("poe2_craft.json")) }

fn parse(text: &str) -> Result<Data, String> {
    let d: Data = serde_json::from_str(text).map_err(|e| e.to_string())?;
    if d.bases.is_empty() || d.mods.is_empty() || d.essences.is_empty() || d.omens.is_empty() {
        return Err("no bases, mods, essences or omens".into());
    }
    Ok(d)
}

pub(crate) fn check(text: &str) -> Result<(), String> { parse(text).map(|_| ()) }
pub(crate) fn install(text: &str) -> Result<(), String> { DATA.set(parse(text)?); Ok(()) }

/// Most prefixes (and suffixes) on a rare.
pub const SIDE: usize = 3;

/// The base's item class as the crafting data writes it ("Body Armour", PoE 2's "TowerShield").
pub fn base_class(base: &str) -> Option<String> { data().bases.get(base).map(|b| b.0.clone()) }

pub fn base_names() -> Vec<String> {
    let mut v: Vec<String> = data().bases.keys().cloned().collect();
    v.sort();
    v
}

/// The base in a copied item's name ("Hale Expert Leather Vest of the Fox" -> "Expert Leather Vest").
pub fn find_base(name: &str) -> Option<String> {
    let d = data();
    if d.bases.contains_key(name) { return Some(name.to_string()) }
    d.bases.keys().filter(|b| name.contains(b.as_str())).max_by_key(|b| b.len()).cloned()
}

/// poe2db's estimate for this tier ("Family|level"), else the family's, else a common mod's.
fn weight(m: &RawMod) -> f64 {
    let d = data();
    d.weights.get(&format!("{}|{}", m.group, m.lvl)).or_else(|| d.weights.get(&m.group)).copied().unwrap_or(1000.0)
}

/// The base's item class and the mods that can roll on it (first matching spawn tag decides, like the game).
fn base_mods(base: &str) -> Option<(String, Vec<usize>)> {
    let d = data();
    let (class, _, tags) = d.bases.get(base)?;
    let tags: HashSet<&str> = tags.iter().map(|t| t.as_str()).collect();
    let list = d.mods.iter().enumerate()
        .filter(|(_, m)| !m.essence && m.sw.iter().find(|(t, _)| tags.contains(t.as_str())).is_some_and(|(_, w)| *w > 0.0))
        .map(|(i, _)| i).collect();
    Some((class.clone(), list))
}

/// "Body Armour" and friends: the class names the essence data uses.
fn class_key(class: &str) -> &str { class }

/// One tier of a mod on this base. Tier 1 is the best.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Tier { pub tier: u32, pub name: String, pub lvl: u32, pub text: String, pub weight: f64, pub ok: bool }

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Essence { pub name: String, pub text: String, pub perfect: bool, pub like_tier: Option<u32>, pub price: Option<f64> }

/// All tiers of one mod ("+# to maximum Life").
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Family {
    pub key: String,
    /// "prefix" / "suffix".
    pub affix: String,
    /// The best tier at this item level (or the essence's text when only an essence gives it).
    pub text: String,
    pub tags: Vec<String>,
    pub tiers: Vec<Tier>,
    /// Chance the next random mod (Exalted / Regal / Transmutation, see `Pool::per`) is this one, any tier, 0–1.
    pub chance: f64,
    /// Tier on your item now.
    pub have: Option<u32>,
    /// Why it can't roll right now ("on your item", "3 prefixes already").
    pub blocked: Option<String>,
    pub essences: Vec<Essence>,
}

/// A mod line on the item you brought.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ItemMod { pub text: String, pub affix: Option<String>, pub tier: Option<u32>, pub key: Option<String>, pub fractured: bool }

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Omen { pub name: String, pub text: String, pub price: Option<f64>,
    /// The currency it changes: "Exalted Orb", "Chaos Orb", "Orb of Annulment", "Regal Orb", "Essence" or "Other".
    pub uses: String }

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Pool { pub base: String, pub class: String, pub ilvl: u32, pub rarity: String, pub families: Vec<Family>, pub item_mods: Vec<ItemMod>,
    pub prefixes: usize, pub suffixes: usize, pub side: usize,
    /// The orb the "chance" column is for: "Exalted Orb" (a rare, or no item), "Regal Orb" (magic), "Orb of Transmutation" (normal).
    pub per: String,
    pub omens: Vec<Omen>,
    /// Prices of the basic orbs, for the page.
    pub orbs: Vec<(String, Option<f64>)> }

/// What's on your item: groups taken, prefixes and suffixes used.
#[derive(Default, Clone)]
struct ItemState { groups: HashSet<String>, sides: Vec<(Option<String>, Option<String>)>, mods: Vec<ItemMod> }
impl ItemState {
    fn count(&self, side: &str) -> usize { self.sides.iter().filter(|(_, a)| a.as_deref() == Some(side)).count() }
    fn without(&self, i: usize) -> ItemState {
        let mut s = self.clone();
        let (g, _) = s.sides.remove(i);
        if let Some(g) = g { if !s.sides.iter().any(|(x, _)| x.as_deref() == Some(g.as_str())) { s.groups.remove(&g); } }
        s
    }
}

/// Tier numbers for each mod type on this base: highest level first.
fn tier_numbers(list: &[usize]) -> HashMap<usize, u32> {
    let d = data();
    let mut by: HashMap<&str, Vec<usize>> = HashMap::new();
    for &i in list { by.entry(d.mods[i].r#type.as_str()).or_default().push(i) }
    let mut out = HashMap::new();
    for (_, mut v) in by {
        v.sort_by(|a, b| d.mods[*b].lvl.cmp(&d.mods[*a].lvl));
        for (n, i) in v.into_iter().enumerate() { out.insert(i, n as u32 + 1); }
    }
    out
}

/// Every mod that can roll on this base, tier 1 (best) first: (prefix?, [(tier, item level, text)]), one list per
/// mod type ("IncreasedLife"). For the trade helper's tier picker (TRADE_HELPER_PLAN.md step 7).
pub fn tier_lists(base: &str) -> Vec<(bool, Vec<(u32, u32, String)>)> {
    let d = data();
    let Some((_, list)) = base_mods(base) else { return vec![] };
    let mut by: std::collections::BTreeMap<&str, Vec<usize>> = Default::default();
    for &i in &list { by.entry(d.mods[i].r#type.as_str()).or_default().push(i) }
    by.into_values().map(|mut v| {
        v.sort_by(|a, b| d.mods[*b].lvl.cmp(&d.mods[*a].lvl));
        let prefix = d.mods[v[0]].gen == "prefix";
        (prefix, v.into_iter().enumerate().map(|(n, i)| (n as u32 + 1, d.mods[i].lvl, d.mods[i].text.clone())).collect())
    }).collect()
}

/// The mod (of `list`) a line of item text is, picking the tier whose range holds its number.
fn match_line(list: &[usize], line: &str) -> Option<usize> {
    let d = data();
    let want = shape(line);
    let value = first_top(line);
    let hits: Vec<usize> = list.iter().copied().filter(|&i| d.mods[i].text.split('\n').any(|l| shape(l) == want)).collect();
    if hits.len() <= 1 { return hits.first().copied() }
    let Some(v) = value else { return hits.first().copied() };
    let line_of = |i: usize| d.mods[i].text.split('\n').find(|l| shape(l) == want).unwrap_or("").to_string();
    hits.iter().copied().find(|&i| { let l = line_of(i); first_bottom(&l).is_some_and(|b| v >= b.min(first_top(&l).unwrap_or(b))) && first_top(&l).is_some_and(|t| v <= t.max(first_bottom(&l).unwrap_or(t))) })
        .or_else(|| hits.iter().copied().min_by(|&a, &b| {
            let da = (first_top(&line_of(a)).unwrap_or(0.0) - v).abs();
            let db = (first_top(&line_of(b)).unwrap_or(0.0) - v).abs();
            da.total_cmp(&db)
        }))
}

fn read_item(list: &[usize], have: &[String]) -> ItemState {
    let d = data();
    let tiers = tier_numbers(list);
    let mut st = ItemState::default();
    for line in have {
        let (mut affix, mut rest) = (None, line.as_str());
        for a in ["prefix", "suffix"] { if let Some(r) = rest.strip_prefix(&format!("{a}|")) { affix = Some(a.to_string()); rest = r; } }
        let fractured = rest.starts_with("fractured|");
        let rest = rest.trim_start_matches("fractured|").trim_start_matches("crafted|");
        let hit = match_line(list, rest);
        let affix = affix.or_else(|| hit.map(|i| d.mods[i].gen.clone()));
        let key = hit.map(|i| d.mods[i].r#type.clone());
        let group = hit.map(|i| d.mods[i].group.clone());
        // A two-line mod shows as two lines: count it once.
        let dup = group.as_ref().is_some_and(|g| st.groups.contains(g)) && key.as_ref().is_some_and(|k| st.mods.iter().any(|m| m.key.as_ref() == Some(k)));
        st.mods.push(ItemMod { text: rest.to_string(), affix: affix.clone(), tier: hit.and_then(|i| tiers.get(&i).copied()), key, fractured });
        if dup { continue }
        if let Some(g) = &group { st.groups.insert(g.clone()); }
        st.sides.push((group, affix));
    }
    st
}

/// The mods that can be added now, with their weights: not a group the item has, on a side with room.
fn candidates(list: &[usize], ilvl: u32, st: &ItemState, cap: usize, only: Option<&str>) -> Vec<(usize, f64)> { candidates_from(list, ilvl, st, cap, only, 0) }

/// The same, for Greater (mods of level 35+) and Perfect (50+) orbs.
fn candidates_from(list: &[usize], ilvl: u32, st: &ItemState, cap: usize, only: Option<&str>, min_lvl: u32) -> Vec<(usize, f64)> {
    let d = data();
    let (pre, suf) = (st.count("prefix"), st.count("suffix"));
    list.iter().copied().filter(|&i| {
        let m = &d.mods[i];
        m.lvl <= ilvl && m.lvl >= min_lvl && !st.groups.contains(&m.group) && only.is_none_or(|o| m.gen == o)
            && if m.gen == "prefix" { pre < cap } else { suf < cap }
    }).map(|i| (i, weight(&d.mods[i]))).collect()
}

fn chance_of(c: &[(usize, f64)], hit: &dyn Fn(usize) -> bool) -> f64 {
    let all: f64 = c.iter().map(|(_, w)| w).sum();
    if all <= 0.0 { return 0.0 }
    c.iter().filter(|(i, _)| hit(*i)).map(|(_, w)| w).sum::<f64>() / all
}

/// Chaos Orb: a random mod goes (each equally likely), then a random one is added.
/// `remove`: an omen makes it take only a prefix (or suffix). `min_lvl`: Greater / Perfect Chaos Orb.
fn chaos_chance(list: &[usize], ilvl: u32, st: &ItemState, hit: &dyn Fn(usize) -> bool, remove: Option<&str>, min_lvl: u32) -> f64 {
    let picks: Vec<usize> = (0..st.sides.len()).filter(|&r| remove.is_none_or(|s| st.sides[r].1.as_deref() == Some(s))).collect();
    if picks.is_empty() { return 0.0 }
    picks.iter().map(|&r| chance_of(&candidates_from(list, ilvl, &st.without(r), SIDE, None, min_lvl), hit)).sum::<f64>() / picks.len() as f64
}

/// The plain orb and its Greater (35+) and Perfect (50+) versions.
const GRADES: [(&str, u32); 3] = [("", 0), ("Greater ", 35), ("Perfect ", 50)];

/// An essence's mod for this class, as one of the base's tiers (or an essence-only mod).
fn essence_mod(list: &[usize], text: &str) -> Option<usize> {
    let d = data();
    let norm = |s: &str| s.replace(['—', '–'], "-");
    let t = norm(text);
    list.iter().copied().find(|&i| norm(&d.mods[i].text) == t)
        .or_else(|| d.mods.iter().position(|m| m.essence && norm(&m.text) == t))
        .or_else(|| { let s = shape(&t); d.mods.iter().position(|m| m.essence && shape(&m.text) == s) })
}

fn omen_uses(text: &str) -> &'static str {
    if text.contains("Waystone") { return "Other" }
    for k in ["Exalted Orb", "Chaos Orb", "Orb of Annulment", "Regal Orb", "Essence", "Orb of Alchemy", "Orb of Transmutation", "Orb of Augmentation"] {
        if text.contains(k) { return match k { "Orb of Alchemy" | "Orb of Transmutation" | "Orb of Augmentation" => "Other", _ => k_static(k) } }
    }
    "Other"
}
fn k_static(k: &str) -> &'static str {
    match k { "Exalted Orb" => "Exalted Orb", "Chaos Orb" => "Chaos Orb", "Orb of Annulment" => "Orb of Annulment", "Regal Orb" => "Regal Orb", _ => "Essence" }
}

/// The omen that makes `orb` add (or remove) only a prefix (or suffix), from its own text: Sinistral / Dextral
/// Exaltation, Coronation, Erasure.
fn side_omen(orb: &str, side: &str) -> Option<&'static RawOmen> {
    data().omens.iter().find(|o| o.text.contains(&format!("next {orb} will")) && o.text.contains(&format!("only {side} modifiers")))
}

fn per_orb(rarity: &str) -> (&'static str, usize) {
    match rarity { "Magic" => ("Regal Orb", SIDE), "Normal" => ("Orb of Transmutation", 1), _ => ("Exalted Orb", SIDE) }
}

pub fn pool(base: &str, ilvl: u32, have: &[String], rarity: &str, price: &dyn Fn(&str) -> Option<f64>) -> Option<Pool> {
    let d = data();
    let (class, list) = base_mods(base)?;
    let tiers = tier_numbers(&list);
    let st = read_item(&list, have);
    let (per, cap) = per_orb(rarity);
    let cands = candidates(&list, ilvl, &st, cap, None);
    let (pre, suf) = (st.count("prefix"), st.count("suffix"));

    let mut by: HashMap<String, Vec<usize>> = HashMap::new();
    for &i in &list { by.entry(d.mods[i].r#type.clone()).or_default().push(i) }
    // Essences, matched to these families (or their own essence-only ones).
    let mut ess: HashMap<String, Vec<Essence>> = HashMap::new();
    let mut extra: HashMap<String, (usize, String)> = HashMap::new();
    for e in &d.essences {
        let Some(em) = e.mods.get(class_key(&class)) else { continue };
        let Some(i) = essence_mod(&list, &em.text) else { continue };
        let key = d.mods[i].r#type.clone();
        if !by.contains_key(&key) { extra.insert(key.clone(), (i, em.affix.clone())); }
        ess.entry(key).or_default().push(Essence { name: e.name.clone(), text: em.text.clone(), perfect: e.perfect, like_tier: tiers.get(&i).copied(), price: price(&e.name) });
    }

    let mut families: Vec<Family> = by.into_iter().map(|(key, mut v)| {
        v.sort_by(|a, b| d.mods[*b].lvl.cmp(&d.mods[*a].lvl));
        let m0 = &d.mods[v[0]];
        let best = v.iter().find(|&&i| d.mods[i].lvl <= ilvl).copied().unwrap_or(*v.last().unwrap());
        let set: HashSet<usize> = v.iter().copied().collect();
        let have = st.mods.iter().find(|m| m.key.as_deref() == Some(key.as_str())).map(|m| m.tier.unwrap_or(0));
        let blocked = if have.is_some() { Some("on your item".to_string()) }
            else if st.groups.contains(&m0.group) { Some("your item has a mod that blocks it".to_string()) }
            else if m0.gen == "prefix" && pre >= cap { Some(format!("{pre} prefixes already")) }
            else if m0.gen == "suffix" && suf >= cap { Some(format!("{suf} suffixes already")) }
            else { None };
        let mut e = ess.remove(&key).unwrap_or_default();
        e.sort_by(|a, b| a.like_tier.unwrap_or(99).cmp(&b.like_tier.unwrap_or(99)));
        Family {
            affix: m0.gen.clone(), text: d.mods[best].text.clone(), tags: m0.tags.clone(),
            tiers: v.iter().map(|&i| Tier { tier: tiers[&i], name: d.mods[i].name.clone(), lvl: d.mods[i].lvl, text: d.mods[i].text.clone(), weight: weight(&d.mods[i]), ok: d.mods[i].lvl <= ilvl }).collect(),
            chance: chance_of(&cands, &|i| set.contains(&i)), have, blocked, essences: e, key,
        }
    }).collect();
    for (key, (i, affix)) in extra {
        let e = ess.remove(&key).unwrap_or_default();
        let have = st.mods.iter().find(|m| m.key.as_deref() == Some(key.as_str())).map(|_| 0);
        families.push(Family { key, affix: if affix.is_empty() { d.mods[i].gen.clone() } else { affix }, text: e.first().map(|x| x.text.clone()).unwrap_or_else(|| d.mods[i].text.clone()),
            tags: d.mods[i].tags.clone(), tiers: vec![], chance: 0.0, have, blocked: None, essences: e });
    }
    families.sort_by(|a, b| b.chance.total_cmp(&a.chance).then(a.text.cmp(&b.text)));

    let mut omens: Vec<Omen> = d.omens.iter().map(|o| Omen { name: o.name.clone(), text: o.text.clone(), price: price(&o.name), uses: omen_uses(&o.text).to_string() }).collect();
    omens.sort_by(|a, b| a.uses.cmp(&b.uses).then(a.name.cmp(&b.name)));
    let orbs = ["Orb of Transmutation", "Orb of Augmentation", "Regal Orb", "Exalted Orb", "Chaos Orb", "Orb of Annulment", "Divine Orb"]
        .iter().map(|n| (n.to_string(), price(n))).collect();
    Some(Pool { base: base.to_string(), class, ilvl, rarity: rarity.to_string(), families, item_mods: st.mods.clone(), prefixes: pre, suffixes: suf, side: cap,
        per: per.to_string(), omens, orbs })
}

/// The ways to get tier `min_tier` or better of one mod, cheapest first.
pub fn ways(base: &str, ilvl: u32, key: &str, min_tier: u32, have: &[String], rarity: &str, price: &dyn Fn(&str) -> Option<f64>) -> Vec<Way> {
    let d = data();
    let Some((class, list)) = base_mods(base) else { return vec![] };
    let tiers = tier_numbers(&list);
    let st = read_item(&list, have);
    let target: HashSet<usize> = list.iter().copied().filter(|&i| d.mods[i].r#type == key && d.mods[i].lvl <= ilvl && tiers.get(&i).is_some_and(|t| *t <= min_tier)).collect();
    let hit = |i: usize| target.contains(&i);
    let side = list.iter().find(|&&i| d.mods[i].r#type == key).map(|&i| d.mods[i].gen.clone());
    let rare = rarity == "Rare" || rarity.is_empty();
    let mut out: Vec<Way> = vec![];
    let mut add = |group: &str, method: String, chance: f64, cost_each: Option<f64>, note: String| {
        if chance <= 0.0 { return }
        out.push(Way { group: group.into(), method, chance, average: cost_each.map(|c| c / chance), cost_each, note, ..Default::default() });
    };

    // Essences: the guaranteed way.
    for e in &d.essences {
        let Some(em) = e.mods.get(class_key(&class)) else { continue };
        let Some(i) = essence_mod(&list, &em.text) else { continue };
        if d.mods[i].r#type != key || tiers.get(&i).is_some_and(|t| *t > min_tier) { continue }
        // Normal essences need a magic item, Perfect ones a rare: on the wrong one it's a way for another item.
        let fits = rarity.is_empty() || if e.perfect { rarity == "Rare" } else { rarity != "Rare" };
        let note = if e.perfect {
            format!("On a rare: removes one of its mods at random, then adds {}. An omen can make it take only a prefix or only a suffix.{}", em.text,
                if fits { "" } else { " Yours isn't rare yet." })
        } else {
            format!("On a magic item: it turns rare, keeps its mods and adds {}.{}", em.text, if rarity == "Rare" { " Yours is rare already: start from a magic one." } else { "" })
        };
        add(if fits { "Guaranteed" } else { "Another item" }, e.name.clone(), 1.0, price(&e.name), note);
    }
    let have_it = st.mods.iter().any(|m| m.key.as_deref() == Some(key) && m.tier.is_some_and(|t| t <= min_tier));
    if have_it { return out }

    if rare {
        let on = if rarity.is_empty() { "a rare with none of its mods yet" } else { "your item" };
        for (g, min) in GRADES {
            let orb = format!("{g}Exalted Orb");
            let lv = if min > 0 { format!(" Only mods of level {min}+ can come.") } else { String::new() };
            add("Add a mod", orb.clone(), chance_of(&candidates_from(&list, ilvl, &st, SIDE, None, min), &hit), price(&orb), format!("Adds one random mod to {on}.{lv}"));
            if let Some(sd) = side.as_deref() {
                if let Some(o) = side_omen("Exalted Orb", sd) {
                    let cost = price(&orb).zip(price(&o.name)).map(|(a, b)| a + b);
                    add("Add a mod", format!("{} + {orb}", o.name), chance_of(&candidates_from(&list, ilvl, &st, SIDE, Some(sd), min), &hit), cost,
                        format!("The omen makes it add a {sd}, so only {sd}es can come.{lv}"));
                }
            }
        }
        if rarity == "Rare" && !st.sides.is_empty() {
            for (g, min) in GRADES {
                let orb = format!("{g}Chaos Orb");
                let lv = if min > 0 { format!(" The new one is level {min}+.") } else { String::new() };
                let plain = chaos_chance(&list, ilvl, &st, &hit, None, min);
                add("Reroll", orb.clone(), plain, price(&orb), format!("Removes one of your mods at random and adds a random one: it can take a mod you want.{lv}"));
                // With the target's side full, an omen that removes only from that side makes room every time.
                if let Some(sd) = side.as_deref() {
                    if let Some(o) = side_omen("Chaos Orb", sd) {
                        let c = chaos_chance(&list, ilvl, &st, &hit, Some(sd), min);
                        if c > plain * 1.05 {
                            let cost = price(&orb).zip(price(&o.name)).map(|(a, b)| a + b);
                            add("Reroll", format!("{} + {orb}", o.name), c, cost, format!("The omen makes it remove one of your {sd}es, which makes room for this one.{lv}"));
                        }
                    }
                }
            }
        }
    }
    if rarity == "Magic" {
        for (g, min) in GRADES {
            let orb = format!("{g}Regal Orb");
            let lv = if min > 0 { format!(" Only mods of level {min}+ can come.") } else { String::new() };
            add("Add a mod", orb.clone(), chance_of(&candidates_from(&list, ilvl, &st, SIDE, None, min), &hit), price(&orb), format!("Makes your magic item rare and adds one random mod.{lv}"));
            if let Some(sd) = side.as_deref() {
                if let Some(o) = side_omen("Regal Orb", sd) {
                    let cost = price(&orb).zip(price(&o.name)).map(|(a, b)| a + b);
                    add("Add a mod", format!("{} + {orb}", o.name), chance_of(&candidates_from(&list, ilvl, &st, SIDE, Some(sd), min), &hit), cost,
                        format!("Makes it rare, and the omen makes the new mod a {sd}.{lv}"));
                }
            }
        }
        if st.sides.len() < 2 {
            let c = candidates(&list, ilvl, &st, 1, None);
            add("Add a mod", "Orb of Augmentation".into(), chance_of(&c, &hit), price("Orb of Augmentation"), "Adds a second mod to your magic item (the side it doesn't have yet).".into());
        }
    }
    if rarity == "Normal" || rarity.is_empty() {
        let empty = ItemState::default();
        let c1 = candidates(&list, ilvl, &empty, 1, None);
        let p1 = chance_of(&c1, &hit);
        // Transmute, then Augment: the second mod comes from the other side.
        let all: f64 = c1.iter().map(|(_, w)| w).sum();
        let p2 = if all > 0.0 { c1.iter().filter(|(i, _)| !hit(*i)).map(|(i, w)| {
            let mut s = ItemState::default();
            s.groups.insert(d.mods[*i].group.clone());
            s.sides.push((Some(d.mods[*i].group.clone()), Some(d.mods[*i].gen.clone())));
            w / all * chance_of(&candidates(&list, ilvl, &s, 1, None), &hit)
        }).sum::<f64>() } else { 0.0 };
        add("Start", "Orb of Transmutation".into(), p1, price("Orb of Transmutation"), "Makes a normal item magic with one random mod.".into());
        let cost = price("Orb of Transmutation").zip(price("Orb of Augmentation")).map(|(a, b)| a + b);
        add("Start", "Orb of Transmutation + Orb of Augmentation".into(), p1 + p2, cost, "A magic item with two random mods (one prefix, one suffix).".into());
    }
    let later = |w: &Way| w.group == "Another item";
    out.sort_by(|a, b| later(a).cmp(&later(b)).then_with(|| match (a.average, b.average) {
        (Some(x), Some(y)) => x.total_cmp(&y),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        _ => b.chance.total_cmp(&a.chance),
    }));
    out
}

/// A copied PoE 2 item, ready for the Crafting page.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Start { pub base: String, pub ilvl: u32, pub have: Vec<String>, pub name: String, pub rarity: String, pub corrupted: bool }

pub fn start(text: &str) -> Option<Start> {
    let item = crate::item::parse_item(text)?;
    let base = find_base(&item.base_type).or_else(|| item.name.as_deref().and_then(find_base))?;
    let have = crate::trade::mods(text).into_iter().filter(|m| m.kind == "explicit" || m.kind == "fractured")
        .map(|m| {
            let kind = if m.kind == "fractured" { "fractured|" } else { "" };
            match m.affix.as_deref() { Some(a @ ("prefix" | "suffix")) => format!("{a}|{kind}{}", m.text), _ => format!("{kind}{}", m.text) }
        }).collect();
    Some(Start { base, ilvl: item.item_level.unwrap_or(80), have, name: item.name.clone().unwrap_or_else(|| item.base_type.clone()), rarity: item.rarity.clone(), corrupted: item.corrupted })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn no_price(_: &str) -> Option<f64> { None }

    #[test]
    fn a_body_armour_rolls_life_and_life_is_likelier_than_a_rare_mod() {
        let base = base_names().into_iter().find(|b| data().bases[b].0 == "Body Armour" && data().bases[b].2.iter().any(|t| t == "str_armour")).expect("a body armour");
        let p = pool(&base, 82, &[], "", &no_price).unwrap();
        let life = p.families.iter().find(|f| f.key == "IncreasedLife").expect("life rolls");
        assert!(life.chance > 0.0 && life.tiers.len() >= 8, "{life:?}");
        assert_eq!(life.tiers[0].tier, 1);
        assert!(life.tiers[0].lvl > life.tiers.last().unwrap().lvl);
        let total: f64 = p.families.iter().map(|f| f.chance).sum();
        assert!((total - 1.0).abs() < 1e-6, "chances add up to {total}");
        assert!(life.essences.iter().any(|e| e.name.contains("Essence of the Body")), "{:?}", life.essences);
    }

    #[test]
    fn mods_on_your_item_are_crossed_off_and_a_full_side_stops_more() {
        let base = base_names().into_iter().find(|b| data().bases[b].0 == "Body Armour" && data().bases[b].2.iter().any(|t| t == "str_armour")).unwrap();
        let have = vec!["prefix|+85 to maximum Life".to_string(), "prefix|+40 to Armour".to_string(), "prefix|50% increased Armour".to_string()];
        let p = pool(&base, 82, &have, "Rare", &no_price).unwrap();
        assert_eq!(p.prefixes, 3, "{:?}", p.item_mods);
        let life = p.families.iter().find(|f| f.key == "IncreasedLife").unwrap();
        assert!(life.have.is_some() && life.chance == 0.0, "{life:?}");
        assert!(p.families.iter().filter(|f| f.affix == "prefix").all(|f| f.chance == 0.0));
        let total: f64 = p.families.iter().filter(|f| f.affix == "suffix").map(|f| f.chance).sum();
        assert!((total - 1.0).abs() < 1e-6);
        // A suffix: Exalted, the suffix omen (better odds) and Chaos.
        let res = p.families.iter().find(|f| f.text.contains("Fire Resistance") && f.tiers.len() > 1).unwrap();
        let w = ways(&base, 82, &res.key, 3, &have, "Rare", &no_price);
        let ex = w.iter().find(|w| w.method == "Exalted Orb").unwrap();
        assert!(w.iter().any(|w| w.method == "Chaos Orb"));
        if let Some(om) = w.iter().find(|w| w.method.ends_with("+ Exalted Orb")) { assert!((om.chance - ex.chance).abs() < 1e-9, "suffixes only either way"); }
    }

    #[test]
    fn reads_a_copied_item() {
        let base = base_names().into_iter().find(|b| data().bases[b].0 == "Gloves").unwrap();
        let text = format!("Item Class: Gloves\nRarity: Rare\nGrim Grip\n{base}\n--------\nItem Level: 81\n--------\n+33 to maximum Life\n+25% to Cold Resistance\n");
        let s = start(&text).unwrap();
        assert_eq!((s.base.as_str(), s.ilvl, s.rarity.as_str()), (base.as_str(), 81, "Rare"));
        let p = pool(&s.base, s.ilvl, &s.have, &s.rarity, &no_price).unwrap();
        assert_eq!((p.prefixes, p.suffixes), (1, 1), "{:?}", p.item_mods);
        assert!(p.item_mods.iter().all(|m| m.key.is_some() && m.tier.is_some()));
    }
}

#[cfg(test)]
mod show {
    use super::*;
    /// `cargo test -p filter-core --lib craft2::show -- --ignored --nocapture`: one base's mods and ways, to eyeball.
    #[test]
    #[ignore]
    fn show_a_base() {
        let base = std::env::var("CRAFT2_BASE").unwrap_or_else(|_| "Expert Hexer's Robe".into());
        let base = find_base(&base).unwrap_or_else(|| base_names().into_iter().find(|b| data().bases[b].0 == "Body Armour").unwrap());
        let p = pool(&base, 82, &[], "", &|_| None).unwrap();
        println!("{base}: {} families", p.families.len());
        for f in p.families.iter().take(40) {
            println!("{:>6.2}% {} {} T{} | essences: {}", f.chance * 100.0, &f.affix[..1], f.text.replace('\n', " / "), f.tiers.len(),
                f.essences.iter().map(|e| format!("{}{}", e.name, e.like_tier.map(|t| format!(" (T{t})")).unwrap_or_default())).collect::<Vec<_>>().join(", "));
        }
        for f in p.families.iter().filter(|f| f.tiers.is_empty()) { println!("essence only: {} {:?}", f.text, f.essences.iter().map(|e| &e.name).collect::<Vec<_>>()); }
        let f = p.families.iter().find(|f| f.key == "IncreasedLife" || f.key == "IncreasedEnergyShield").unwrap();
        for w in ways(&base, 82, &f.key, 2, &[], "", &|_| Some(1.0)) { println!("  {} {:.3} {}", w.method, w.chance, w.note); }
        println!("omens: {:?}", p.omens.iter().map(|o| format!("{} [{}]", o.name, o.uses)).collect::<Vec<_>>());
        // CRAFT2_JSON=public: a rare with three mods, for the page preview (public/_craft2_*.json, not committed).
        if let Ok(dir) = std::env::var("CRAFT2_JSON") {
            let have: Vec<String> = ["prefix|+184 to maximum Life", "suffix|+38% to Fire Resistance", "suffix|+29 to Intelligence"].iter().map(|s| s.to_string()).collect();
            let price = |n: &str| Some(match n { "Exalted Orb" => 1.0, "Greater Exalted Orb" => 4.5, "Perfect Exalted Orb" => 38.0, "Chaos Orb" => 6.0, "Greater Chaos Orb" => 9.0,
                "Perfect Chaos Orb" => 60.0, "Regal Orb" => 0.4, "Orb of Transmutation" => 0.02, "Orb of Augmentation" => 0.03, "Orb of Annulment" => 9.0, "Divine Orb" => 210.0,
                n if n.starts_with("Omen of") => 2.5, n if n.starts_with("Perfect Essence") => 40.0, n if n.starts_with("Greater Essence") => 1.5, _ => 0.3 });
            let p = pool(&base, 82, &have, "Rare", &price).unwrap();
            let f = p.families.iter().find(|f| f.key.contains("ColdResistance") || f.text.contains("Cold Resistance")).unwrap();
            let w = ways(&base, 82, &f.key, 3, &have, "Rare", &price);
            std::fs::write(format!("{dir}/_craft2_pool.json"), serde_json::to_string(&p).unwrap()).unwrap();
            std::fs::write(format!("{dir}/_craft2_ways.json"), serde_json::to_string(&w).unwrap()).unwrap();
            println!("wrote preview data, picked {}", f.key);
        }
    }
}
