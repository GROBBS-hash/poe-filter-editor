//! NeverSink's filters straight from his GitHub: pick a strictness inside the
//! app and get his updates automatically (no FilterBlade round trip).

use crate::profiles::Game;

pub const STRICTNESS: [&str; 7] = ["SOFT", "REGULAR", "SEMI-STRICT", "STRICT", "VERY-STRICT", "UBER-STRICT", "UBER-PLUS-STRICT"];
pub const STRICTNESS_NAMES: [&str; 7] = ["Soft", "Regular", "Semi-Strict", "Strict", "Very Strict", "Uber Strict", "Uber Plus Strict"];

/// The file name NeverSink uses, e.g. "NeverSink's filter - 2-SEMI-STRICT.filter".
pub fn file_name(game: Game, level: u8) -> String {
    let n = level.min(6) as usize;
    match game {
        Game::Poe1 => format!("NeverSink's filter - {n}-{}.filter", STRICTNESS[n]),
        Game::Poe2 => format!("NeverSink's filter 2 - {n}-{}.filter", STRICTNESS[n]),
    }
}

/// Where to download it from (his GitHub, raw file).
pub fn url(game: Game, level: u8) -> String {
    let (repo, branch) = match game {
        Game::Poe1 => ("NeverSink-Filter", "master"),
        // Renamed from NeverSink-PoE2litefilter (the old name still redirects; checked 10 Dec).
        Game::Poe2 => ("NeverSink-Filter-for-PoE2", "main"),
    };
    let encoded = file_name(game, level).replace('\'', "%27").replace(' ', "%20");
    format!("https://raw.githubusercontent.com/NeverSinkDev/{repo}/{branch}/{encoded}")
}

/// "8.21.0e" from the "# VERSION:" line in the header.
pub fn version_of(text: &str) -> Option<String> {
    text.lines().take(30).find_map(|l| l.trim_start_matches(['#', ' ']).strip_prefix("VERSION:").map(|v| v.trim().to_string()))
}

/// The strictness from the header's "# TYPE:" line ("2-SEMI-STRICT", FilterBlade's "5-UBER STRICT").
pub fn level_of(text: &str) -> Option<u8> {
    let t = text.lines().take(30).find_map(|l| l.trim_start_matches(['#', ' ']).strip_prefix("TYPE:").map(|v| v.trim().to_string()))?;
    let name = t.split_once('-').map(|(_, n)| n).unwrap_or(&t).replace(' ', "-").to_uppercase();
    STRICTNESS.iter().position(|s| *s == name).map(|i| i as u8)
}

/// A filter file of your own made from an older NeverSink than the newest one here: (its version, the newest). Only the
/// first two numbers count (0.52 / 1.0): those come with a new league and its items, the rest is price moves.
/// 26 Dec: his "Red maps - d2 sounds" is a file from May, nothing said so, and newer items dropped in bright pink.
pub fn behind(head: &str, newest: &[String]) -> Option<(String, String)> {
    fn big(v: &str) -> Option<(u32, u32)> { let mut n = v.split('.').map(|x| x.parse::<u32>().ok()); Some((n.next()??, n.next()??)) }
    if !head.lines().take(10).any(|l| l.contains("NeverSink")) { return None; }
    let mine = version_of(head)?;
    let best = newest.iter().filter(|v| big(v).is_some()).max_by_key(|v| big(v))?;
    let short = |v: &str| big(v).map(|(a, b)| format!("{a}.{b}")).unwrap_or_default();
    (big(&mine)? < big(best)?).then(|| (short(&mine), short(best)))
}

/// A real NeverSink filter (not an error page or something else)?
pub fn looks_like_neversink(text: &str) -> bool {
    text.lines().take(10).any(|l| l.contains("NeverSink")) && text.contains("$type->")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn old_files_are_spotted() {
        let head = |v: &str, t: &str| format!("#====\n# NeverSink's Indepth Loot Filter - for Path of Exile 2\n#====\n# VERSION:  {v}\n# TYPE:     {t}\n");
        let new = vec!["1.0.0a".to_string(), "1.0.3b".into(), "1.0.3b".into()];
        assert_eq!(behind(&head("0.52.0b", "2-SEMI-STRICT"), &new), Some(("0.52".into(), "1.0".into())));
        assert_eq!(behind(&head("1.0.0a", "2-SEMI-STRICT"), &new), None);
        assert_eq!(behind(&head("8.17.0.2025.164.16", ""), &["8.21.2".into()]), Some(("8.17".into(), "8.21".into())));
        assert_eq!(behind("# My own filter\n# VERSION: 0.1.0", &new), None);
        assert_eq!(behind(&head("0.52.0b", ""), &[]), None);
        assert_eq!((level_of(&head("1", "2-SEMI-STRICT")), level_of(&head("1", "5-UBER STRICT")), level_of(&head("1", "CUSTOM"))), (Some(2), Some(5), None));
    }

    #[test]
    fn names_and_urls() {
        assert_eq!(file_name(Game::Poe1, 2), "NeverSink's filter - 2-SEMI-STRICT.filter");
        assert_eq!(url(Game::Poe2, 2), "https://raw.githubusercontent.com/NeverSinkDev/NeverSink-Filter-for-PoE2/main/NeverSink%27s%20filter%202%20-%202-SEMI-STRICT.filter");
        let t = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/poe1-semistrict.filter")).unwrap();
        assert_eq!(version_of(&t).as_deref(), Some("8.21.0e"));
        assert!(looks_like_neversink(&t));
        assert!(!looks_like_neversink("404: Not Found"));
    }
}
