//! PoE 2 Runeshape Combinations prices (15 Dec 2026; he asked for prices next to each row, like the
//! RuneshapePriceChecker tool he used, but in Lodestone). The app reads the panel's text off the screen; this finds the
//! panel, reads each "2x Chaos Orb" row and prices it from the PoE 2 price file (exalted).

use crate::prices::PriceFile;
use serde::Serialize;

/// One priced row of the panel.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Row {
    /// What the row says, cleaned ("2x Chaos Orb").
    pub text: String,
    pub count: u32,
    /// The item it was matched to ("" = no match).
    pub name: String,
    /// Worth of the whole row in exalted (count x each). For "Unique …" rows: the cheapest.
    pub value: Option<f64>,
    /// "Unique …" rows: the dearest one of that kind.
    pub high: Option<f64>,
    /// Few sold a day: the price may be off.
    pub thin: bool,
    /// The best row of the panel.
    pub best: bool,
    /// Where the row's text is, in the read picture: [x, y, w, h].
    pub area: [f32; 4],
    /// "Skill: Repulsion" / "Support: Concussive Runes" (16 Dec: a remnant offering only gems got no prices at all).
    /// poe.ninja has no price for these, so the app asks the trade site; `name` is the gem as read.
    pub gem: bool,
}

/// Is this the panel's title? The reader garbles the fancy font ("Ruweshape Combimüows"), so loosely.
pub fn is_title(t: &str) -> bool {
    let l = t.to_lowercase();
    l.contains("runeshape") || (l.contains("shape") && l.contains("comb"))
}

/// The title's box, if the panel is on screen.
pub fn title(lines: &[(String, [f32; 4])]) -> Option<[f32; 4]> {
    lines.iter().find(|(t, _)| is_title(t)).map(|(_, b)| *b)
}

/// "2x Chaos Orb" / "lx Swift Alloy" (the reader sees 1 as l, I or |) → (2, "Chaos Orb").
pub fn parse_row(t: &str) -> Option<(u32, String)> {
    let t = t.trim().trim_start_matches(['—', '-', '\'', '.', ' ']);
    let (q, rest) = t.split_once(|c: char| c == 'x' || c == 'X')?;
    let q = q.trim();
    let count = match q {
        "l" | "I" | "i" | "|" | "1" | "t" | "L" => 1,
        "o" | "O" => 2,
        _ => q.parse::<u32>().ok().filter(|n| (1..=99).contains(n))?,
    };
    let name = rest.trim();
    // "x " must start the name part: "2x Chaos Orb", not "Exalted" split at its x.
    if !rest.starts_with(' ') || name.len() < 3 { return None; }
    Some((count, name.to_string()))
}

/// "Skill: Repulsion" / "Support: Concussive Runes" (the reader may write "SkiII;" or put a stray mark in front) →
/// the gem's name.
pub fn parse_gem(t: &str) -> Option<String> {
    let (head, name) = t.split_once([':', ';'])?;
    let head: String = head.chars().filter_map(|c| match c {
        'I' | '|' | '1' | '!' => Some('l'),
        '0' => Some('o'),
        c if c.is_alphabetic() => Some(c.to_ascii_lowercase()),
        _ => None,
    }).collect();
    let name = name.trim();
    ((head.ends_with("skill") || head.ends_with("support")) && name.chars().filter(|c| c.is_alphabetic()).count() >= 3)
        .then(|| name.to_string())
}

/// The reader sometimes splits one row in two ("Skill:" and "Conductive Runes" side by side, 16 Dec): lines at the
/// same height with only a small gap between them become one line, left to right.
fn join_rows(lines: &[&(String, [f32; 4])]) -> Vec<(String, [f32; 4])> {
    let mut v: Vec<(String, [f32; 4])> = lines.iter().map(|l| (*l).clone()).collect();
    v.sort_by(|a, b| a.1[0].total_cmp(&b.1[0]));
    let mut out: Vec<(String, [f32; 4])> = Vec::new();
    for (t, b) in v {
        let cy = b[1] + b[3] / 2.0;
        let near = out.iter_mut().find(|(_, o)| {
            let h = o[3].max(b[3]);
            (o[1] + o[3] / 2.0 - cy).abs() < h * 0.5 && b[0] - (o[0] + o[2]) < h * 1.5
        });
        match near {
            Some((ot, o)) => {
                ot.push(' ');
                ot.push_str(&t);
                let (x2, y2) = ((o[0] + o[2]).max(b[0] + b[2]), (o[1] + o[3]).max(b[1] + b[3]));
                o[1] = o[1].min(b[1]);
                o[2] = x2 - o[0];
                o[3] = y2 - o[1];
            }
            None => out.push((t, b)),
        }
    }
    out
}

/// The name in `names` the reader meant (exact, else one or two letters off), e.g. a gem from the trade site's list.
pub fn closest<'a>(names: &'a [String], read: &str) -> Option<&'a String> {
    let n = norm(read);
    if let Some(m) = names.iter().find(|m| norm(m) == n) { return Some(m); }
    let (best, d) = names.iter().map(|m| (m, distance(&norm(m), &n))).min_by_key(|x| x.1)?;
    (d * 6 <= n.len().max(6)).then_some(best)
}

fn norm(s: &str) -> String {
    s.to_lowercase().chars().filter(|c| c.is_alphanumeric() || *c == ' ').collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ")
}

fn distance(a: &str, b: &str) -> usize {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.iter().enumerate() {
        let mut cur = vec![i + 1];
        for (j, cb) in b.iter().enumerate() {
            cur.push((prev[j] + (ca != cb) as usize).min(prev[j + 1] + 1).min(cur[j] + 1));
        }
        prev = cur;
    }
    prev[b.len()]
}

/// The price file's item for a row name: exact, else the closest name (the reader drops or swaps a letter or two).
fn find<'a>(file: &'a PriceFile, name: &str) -> Option<&'a crate::prices::PriceItem> {
    let n = norm(name);
    let plain = file.items.iter().filter(|i| i.variant.is_none() && !i.cat.starts_with("Unique"));
    if let Some(i) = plain.clone().find(|i| norm(&i.name) == n) { return Some(i); }
    let (best, d) = plain.map(|i| (i, distance(&norm(&i.name), &n))).min_by_key(|x| x.1)?;
    (d * 6 <= n.len().max(6)).then_some(best)
}

/// "Unique Jewellery" and friends: which price-file group holds them.
fn unique_group(name: &str) -> Option<&'static str> {
    let l = name.to_lowercase();
    let kind = l.strip_prefix("unique ")?;
    Some(if ["jewellery", "jewelry", "amulet", "ring", "belt"].iter().any(|k| kind.contains(k)) { "UniqueAccessories" }
        else if kind.contains("jewel") { "UniqueJewels" }
        else if kind.contains("flask") { "UniqueFlasks" }
        else if kind.contains("charm") { "UniqueCharms" }
        else if ["armour", "helmet", "glove", "boot", "shield", "focus", "buckler"].iter().any(|k| kind.contains(k)) { "UniqueArmours" }
        else { "UniqueWeapons" })
}

/// Below this many sold a day a price is a guess.
const THIN: f64 = 5.0;

/// The panel's rows with their prices, or None when the panel isn't in these lines. Rows are the lines below the title
/// and left of where the title ends plus a margin (the map's quest list on the right is ignored): "Nx Name" rows,
/// "Skill: Name" / "Support: Name" gems (priced by `gem_value`: exalted and whether few are listed, once the app knows),
/// and plain names ("Verisium Pile") that end where the other rows end (the panel's text is right-aligned).
pub fn price_rows(lines: &[(String, [f32; 4])], file: &PriceFile, gem_value: impl Fn(&str) -> Option<(f64, bool)>) -> Option<Vec<Row>> {
    let t = title(lines)?;
    let right = t[0] + t[2] * 3.0;
    let below: Vec<&(String, [f32; 4])> = lines.iter().filter(|(_, b)| b[1] > t[1] + t[3] * 0.5 && b[0] < right).collect();
    let joined = join_rows(&below);
    let row = |text: String, count: u32, b: &[f32; 4]| Row { text, count, name: String::new(), value: None, high: None, thin: false, best: false, area: *b, gem: false };
    // Where the counted and gem rows end, so a plain name lined up with them counts as a row too.
    let mut ends: Vec<f32> = joined.iter().filter(|(text, _)| parse_row(text).is_some() || parse_gem(text).is_some()).map(|(_, b)| b[0] + b[2]).collect();
    ends.sort_by(f32::total_cmp);
    let edge = ends.get(ends.len() / 2).copied();
    let mut rows: Vec<Row> = joined.iter().filter_map(|(text, b)| {
        if let Some(name) = parse_gem(text) {
            let mut r = row(text.trim().to_string(), 1, b);
            r.gem = true;
            if let Some((v, thin)) = gem_value(&name) { r.value = Some(v); r.thin = thin; }
            r.name = name;
            return Some(r);
        }
        let Some((count, name)) = parse_row(text) else {
            // A plain name: only when it lines up with the other rows' ends (the panel's own text, not the screen's).
            let lined_up = edge.is_some_and(|e| (b[0] + b[2] - e).abs() < t[3] * 0.5);
            let letters = text.chars().filter(|c| c.is_alphabetic()).count();
            if !lined_up || letters < 4 { return None; }
            let mut r = row(text.trim().to_string(), 1, b);
            if let Some(i) = find(file, text) {
                r.name = i.name.clone();
                r.value = Some(i.value);
                r.thin = i.volume.is_some_and(|v| v < THIN);
            }
            return Some(r);
        };
        let mut r = row(format!("{count}x {name}"), count, b);
        if let Some(group) = unique_group(&name) {
            let vals: Vec<f64> = file.items.iter().filter(|i| i.cat == group && i.value > 0.0).map(|i| i.value).collect();
            if !vals.is_empty() {
                r.name = name.clone();
                r.value = vals.iter().cloned().reduce(f64::min);
                r.high = vals.iter().cloned().reduce(f64::max);
            }
        } else if let Some(i) = find(file, &name) {
            r.text = format!("{count}x {}", i.name);
            r.name = i.name.clone();
            r.value = Some(i.value * count as f64);
            r.thin = i.volume.is_some_and(|v| v < THIN);
        }
        Some(r)
    }).collect();
    if rows.is_empty() { return Some(rows); }
    rows.sort_by(|a, b| a.area[1].total_cmp(&b.area[1]));
    // Best: the most worth, not counting "Unique …" gambles.
    if let Some(i) = (0..rows.len()).filter(|&i| rows[i].high.is_none() && rows[i].value.is_some())
        .max_by(|&a, &b| rows[a].value.unwrap().total_cmp(&rows[b].value.unwrap())) { rows[i].best = true; }
    Some(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::prices::PriceItem;

    fn item(name: &str, cat: &str, value: f64, volume: f64) -> PriceItem {
        serde_json::from_value(serde_json::json!({ "name": name, "base": name, "cat": cat, "value": value, "volume": volume })).unwrap()
    }

    /// What the reader saw on his screen (Alt+R, 15 Dec, 4K), with the map's quest list on the right.
    fn his_lines() -> Vec<(String, [f32; 4])> {
        let raw = "—DETONATOR|613,0,231,34;Ruweshape Combimüows|411,242,340,44;GAME PAUSED|1682,283,476,53;liff€y|98,1628,93,53;\
            lx Swift Alloy|846,328,225,39;2x Chaos Orb|850,423,220,30;3x Orb of Alchemy|760,518,313,39;3x Exalted Orb|831,613,240,32;\
            lx Orb of Alchemy|765,708,307,39;lx Chaos Orb|856,803,215,30;2x Exalted Orb|831,898,240,30;lx Runic Alloy|837,993,236,39;\
            lx Regal Orb|865,1088,206,39;lx Exalted Orb|835,1183,235,30;25|832,2093,36,25;Monster Level: 69|3540,142,270,31;\
            Reach the Wellof Souls|3382,995,358,27";
        raw.split(';').map(|p| {
            let (t, b) = p.split_once('|').unwrap();
            let n: Vec<f32> = b.split(',').map(|x| x.trim().parse().unwrap()).collect();
            (t.trim().to_string(), [n[0], n[1], n[2], n[3]])
        }).collect()
    }

    fn file() -> PriceFile {
        serde_json::from_value(serde_json::json!({ "game": "poe2", "league": "x", "updated": "", "unit": "exalted", "items": [] })).map(|mut f: PriceFile| {
            f.items = vec![item("Chaos Orb", "Currency", 5.34, 5e6), item("Exalted Orb", "Currency", 1.0, 1e7), item("Orb of Alchemy", "Currency", 1.58, 9e4),
                item("Regal Orb", "Currency", 0.52, 1e4), item("Swift Alloy", "Verisium", 2.04, 278.0), item("Runic Alloy", "Verisium", 2.23, 3.0),
                item("Mageblood", "UniqueAccessories", 9000.0, 1.0), item("Bloodstone Amulet Unique", "UniqueAccessories", 1.0, 50.0)];
            f
        }).unwrap()
    }

    #[test]
    fn his_runeshape_panel() {
        let rows = price_rows(&his_lines(), &file(), |_| None).unwrap();
        let texts: Vec<&str> = rows.iter().map(|r| r.text.as_str()).collect();
        assert_eq!(texts, ["1x Swift Alloy", "2x Chaos Orb", "3x Orb of Alchemy", "3x Exalted Orb", "1x Orb of Alchemy", "1x Chaos Orb",
            "2x Exalted Orb", "1x Runic Alloy", "1x Regal Orb", "1x Exalted Orb"]);
        let best: Vec<&str> = rows.iter().filter(|r| r.best).map(|r| r.text.as_str()).collect();
        assert_eq!(best, ["2x Chaos Orb"]);
        assert!((rows[1].value.unwrap() - 10.68).abs() < 0.01);
        assert!(rows[7].thin && !rows[0].thin, "Runic Alloy sells 3 a day");
        // Without the panel: nothing.
        let none: Vec<(String, [f32; 4])> = his_lines().into_iter().filter(|(t, _)| !is_title(t)).collect();
        assert!(price_rows(&none, &file(), |_| None).is_none());
    }

    /// A remnant offering only gems and a Verisium Pile (Alt+R, 16 Dec, 4K): no row had a count, so none was priced.
    /// The reader split two rows in two ("Skill:" beside "Conductive Runes").
    fn gem_lines() -> Vec<(String, [f32; 4])> {
        let raw = "150|3157,51,120,58;Kl LLS|3176,128,76,22;Ruweshape Combimüows|411,242,340,44;Verisium Pile|846,328,225,30;\
            Support: Concussive Runes|612,426,460,36;Skill:|673,518,77,30;Conductive Runes|767,518,304,30;Skill: Repulsion|812,613,257,38;\
            GAME PAUSED|1682,283,476,53;ec pop t|2020,362,110,24;Skill:|595,803,77,30;Skill: Frostflame Nova|700,708,372,30;\
            Fragments Of The Past|690,803,383,39;Skill: Eternal March|738,898,332,30;Skill: Detonate Living|712,993,361,39;\
            Life|93,1634,56,30;Shield|92,1679,100,30;4891489|280,1682,128,36;42|723,2097,46,29;25|832,2093,36,25;\
            Reach the Western Gateway|3313,1003,428,35";
        raw.split(';').map(|p| {
            let (t, b) = p.split_once('|').unwrap();
            let n: Vec<f32> = b.split(',').map(|x| x.trim().parse().unwrap()).collect();
            (t.trim().to_string(), [n[0], n[1], n[2], n[3]])
        }).collect()
    }

    #[test]
    fn gem_rows() {
        // Before the trade site answers: every row is there, gems marked, nothing priced or starred.
        let rows = price_rows(&gem_lines(), &file(), |_| None).unwrap();
        let texts: Vec<&str> = rows.iter().map(|r| r.text.as_str()).collect();
        assert_eq!(texts, ["Verisium Pile", "Support: Concussive Runes", "Skill: Conductive Runes", "Skill: Repulsion", "Skill: Frostflame Nova",
            "Skill: Fragments Of The Past", "Skill: Eternal March", "Skill: Detonate Living"]);
        assert!(!rows[0].gem && rows[1..].iter().all(|r| r.gem));
        assert_eq!(rows[5].name, "Fragments Of The Past");
        assert!(rows.iter().all(|r| r.value.is_none() && !r.best));
        // Once it has: gem prices, the dearest starred.
        let rows = price_rows(&gem_lines(), &file(), |g| match g { "Repulsion" => Some((5.3, false)), "Eternal March" => Some((3.0, true)), _ => None }).unwrap();
        assert_eq!(rows[3].value, Some(5.3));
        assert!(rows[3].best && rows[6].thin);
        // A plain name the price file knows is priced as one.
        let mut lines = gem_lines();
        lines.push(("Exalted Orb".into(), [835.0, 1088.0, 235.0, 30.0]));
        let rows = price_rows(&lines, &file(), |_| None).unwrap();
        assert_eq!((rows.last().unwrap().text.as_str(), rows.last().unwrap().value), ("Exalted Orb", Some(1.0)));
    }

    #[test]
    fn gems_read_loosely() {
        assert_eq!(parse_gem("Skill: Repulsion").as_deref(), Some("Repulsion"));
        assert_eq!(parse_gem("SkiII; Frostflame Nova").as_deref(), Some("Frostflame Nova"));
        assert_eq!(parse_gem("— Support: Concussive Runes").as_deref(), Some("Concussive Runes"));
        assert_eq!(parse_gem("Monster Level: 73"), None);
        assert_eq!(parse_gem("Skill:"), None);
        let names = vec!["Repulsion".to_string(), "Fragments Of The Past".to_string(), "Frost Wall".to_string()];
        assert_eq!(closest(&names, "Fragments of the Past").map(|s| s.as_str()), Some("Fragments Of The Past"));
        assert_eq!(closest(&names, "Repulslon").map(|s| s.as_str()), Some("Repulsion"));
        assert!(closest(&names, "Detonate Living").is_none());
    }

    #[test]
    fn rows_read_loosely() {
        assert_eq!(parse_row("lx Swift Alloy"), Some((1, "Swift Alloy".into())));
        assert_eq!(parse_row("12x Orb of Transmutation"), Some((12, "Orb of Transmutation".into())));
        assert_eq!(parse_row("Exalted Orb"), None);
        assert_eq!(parse_row("Monster Level: 69"), None);
        let f = file();
        assert_eq!(find(&f, "Chaos 0rb").map(|i| i.name.as_str()), Some("Chaos Orb"));
        assert!(find(&f, "Deforestation").is_none());
        let lines = vec![("Runeshape Combinations".to_string(), [400.0, 240.0, 340.0, 44.0]), ("1x Unique Jewellery".to_string(), [700.0, 330.0, 300.0, 39.0])];
        let r = &price_rows(&lines, &f, |_| None).unwrap()[0];
        assert_eq!((r.value, r.high, r.best), (Some(1.0), Some(9000.0), false));
    }
}
