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

/// The panel's rows with their prices, or None when the panel isn't in these lines. Rows are the "Nx Name" lines
/// below the title and left of where the title ends plus a margin (the map's quest list on the right is ignored).
pub fn price_rows(lines: &[(String, [f32; 4])], file: &PriceFile) -> Option<Vec<Row>> {
    let t = title(lines)?;
    let right = t[0] + t[2] * 3.0;
    let mut rows: Vec<Row> = lines.iter().filter(|(_, b)| b[1] > t[1] + t[3] * 0.5 && b[0] < right).filter_map(|(text, b)| {
        let (count, name) = parse_row(text)?;
        let mut r = Row { text: format!("{count}x {name}"), count, name: String::new(), value: None, high: None, thin: false, best: false, area: *b };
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
        let rows = price_rows(&his_lines(), &file()).unwrap();
        let texts: Vec<&str> = rows.iter().map(|r| r.text.as_str()).collect();
        assert_eq!(texts, ["1x Swift Alloy", "2x Chaos Orb", "3x Orb of Alchemy", "3x Exalted Orb", "1x Orb of Alchemy", "1x Chaos Orb",
            "2x Exalted Orb", "1x Runic Alloy", "1x Regal Orb", "1x Exalted Orb"]);
        let best: Vec<&str> = rows.iter().filter(|r| r.best).map(|r| r.text.as_str()).collect();
        assert_eq!(best, ["2x Chaos Orb"]);
        assert!((rows[1].value.unwrap() - 10.68).abs() < 0.01);
        assert!(rows[7].thin && !rows[0].thin, "Runic Alloy sells 3 a day");
        // Without the panel: nothing.
        let none: Vec<(String, [f32; 4])> = his_lines().into_iter().filter(|(t, _)| !is_title(t)).collect();
        assert!(price_rows(&none, &file()).is_none());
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
        let r = &price_rows(&lines, &f).unwrap()[0];
        assert_eq!((r.value, r.high, r.best), (Some(1.0), Some(9000.0), false));
    }
}
