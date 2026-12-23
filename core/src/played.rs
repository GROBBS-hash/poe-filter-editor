//! Hours played, from the game's log (23 Dec 2026, for the sales log's "per hour played"): the gaps between log lines,
//! except a silence over `splits::IDLE` (a break), as the campaign timer counts it.

use crate::{journey, splits::IDLE};

/// Seconds played in each hour of the log's clock that had any: (start of the hour, seconds).
pub fn hours<'a>(lines: impl Iterator<Item = &'a str>, since: i64) -> Vec<(i64, i64)> {
    let mut out = std::collections::BTreeMap::new();
    let mut last = 0;
    for line in lines {
        if line.contains("***** LOG FILE OPENING *****") { last = 0; continue; }
        let Some(t) = journey::log_time(line) else { continue };
        let mut a = last.max(since);
        if last > 0 && t - last <= IDLE {
            while a < t {
                let hour = a - a.rem_euclid(3600);
                let b = t.min(hour + 3600);
                *out.entry(hour).or_insert(0) += b - a;
                a = b;
            }
        }
        last = t;
    }
    out.into_iter().collect()
}

#[test]
fn breaks_dont_count() {
    let log = ["2026/12/23 12:50:00 1 a", "2026/12/23 12:55:00 1 b", "2026/12/23 13:02:00 1 c", "no time", "2026/12/23 13:30:00 1 back", "2026/12/23 13:31:00 1 d",
        "2026/12/23 13:32:00 ***** LOG FILE OPENING *****", "2026/12/23 13:33:00 1 e"];
    let noon = journey::log_time("2026/12/23 12:00:00").unwrap();
    assert_eq!(hours(log.iter().copied(), 0), [(noon, 600), (noon + 3600, 180)]);
    // Only from a moment on.
    assert_eq!(hours(log.iter().copied(), noon + 3600), [(noon + 3600, 180)]);
}

/// Dev check on his own log: cargo test -p filter-core --lib played_his_log -- --ignored --nocapture
#[test]
#[ignore]
fn played_his_log() {
    let Some(p) = crate::area::find_log(true, &[]) else { return };
    let all = p.with_file_name("Client.txt");
    let t0 = std::time::Instant::now();
    let b = std::fs::read(if all.is_file() { all } else { p }).unwrap();
    let h = hours(String::from_utf8_lossy(&b).lines(), 0);
    let last = h.last().map(|x| x.0).unwrap_or(0);
    let mut days = std::collections::BTreeMap::new();
    for (a, s) in &h { if last - a < 6 * 86400 { *days.entry((last / 86400) - a / 86400).or_insert(0) += s; } }
    println!("{} MB in {:?}; hours per day, today first: {:?}; most in one hour {:?}", b.len() / 1_000_000, t0.elapsed(), days.values().map(|s| s / 360).map(|x| x as f32 / 10.0).collect::<Vec<_>>(), h.iter().map(|x| x.1).max());
}
