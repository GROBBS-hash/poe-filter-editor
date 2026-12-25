//! Home's "Swap or hold?" (25 Dec 2026, his idea by voice: "if I have like 2000 chaos, sometimes it's not a good idea to
//! convert because they're becoming worth more"): which of Divine, Exalted and Chaos Orbs is gaining on the others in
//! PoE 2, from what really traded on the Currency Exchange each hour (exchange.rs).
//!
//! The rule was tried on every hour of the league's first two weeks: what one of them did against another in the last
//! day, it did again the next day about 7 times in 10; two or three days ahead it was as often wrong as right. So it
//! looks one day back and speaks of one day ahead, and counts how often it was right, a day at a time, to say so.

use crate::exchange::Market;
use serde::Serialize;
use std::collections::BTreeMap;

pub const ORBS: [&str; 3] = ["Chaos Orb", "Exalted Orb", "Divine Orb"];
const DAY: i64 = 86400;
/// A smaller move in a day than this says nothing.
const MOVE: f64 = 0.03;
/// Days looked back for the score.
pub const DAYS: i64 = 14;

/// What traded in one hour in the three markets: chaos and divines, exalted and divines, chaos and exalted.
pub type Hour = [f64; 6];

pub fn hour(markets: &[Market]) -> Hour {
    let pair = |x: &str, y: &str| markets.iter().find_map(|m| {
        if m.a == x && m.b == y { Some((m.va, m.vb)) } else if m.a == y && m.b == x { Some((m.vb, m.va)) } else { None }
    }).unwrap_or((0.0, 0.0));
    let (cd, ed, ce) = (pair(ORBS[0], ORBS[2]), pair(ORBS[1], ORBS[2]), pair(ORBS[0], ORBS[1]));
    [cd.0, cd.1, ed.0, ed.1, ce.0, ce.1]
}

/// The hours a rate at `t` is read from (three, so one odd hour doesn't set it).
fn around(t: i64) -> [i64; 3] { [t, t - 3600, t - 7200] }

/// Every hour needed for an answer at `t`: today, and the same time of day on the days before.
pub fn wanted(t: i64) -> Vec<i64> { (0..=DAYS).flat_map(|d| around(t - d * DAY)).collect() }

/// How many `to` one `from` got around `t`, in their own market.
fn rate(h: &BTreeMap<i64, Hour>, from: usize, to: usize, t: i64) -> Option<f64> {
    let (at, turned) = match (from, to) { (0, 2) => (0, false), (2, 0) => (0, true), (1, 2) => (2, false), (2, 1) => (2, true), (0, 1) => (4, false), (1, 0) => (4, true), _ => return None };
    let (mut a, mut b) = (0.0, 0.0);
    for x in around(t).iter().filter_map(|x| h.get(x)) { a += x[at]; b += x[at + 1]; }
    if a <= 0.0 || b <= 0.0 { return None; }
    Some(if turned { a / b } else { b / a })
}

/// What one of each is worth in divines around `t`.
fn worth(h: &BTreeMap<i64, Hour>, t: i64) -> Option<[f64; 3]> { Some([rate(h, 0, 2, t)?, rate(h, 1, 2, t)?, 1.0]) }

/// How `to` did against `from` between two moments: 0.05 is 5% dearer.
fn gain(a: &[f64; 3], b: &[f64; 3], from: usize, to: usize) -> f64 { (b[to] / b[from]) / (a[to] / a[from]) - 1.0 }

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Call { Swap, Hold, Wait }

/// The call for one of them from a day's moves, and the other one it's about (the one doing best).
fn call(a: &[f64; 3], b: &[f64; 3], from: usize) -> (Call, usize, f64) {
    let (to, g) = (0..3).filter(|x| *x != from).map(|x| (x, gain(a, b, from, x))).max_by(|x, y| x.1.total_cmp(&y.1)).unwrap();
    (if g >= MOVE { Call::Swap } else if g <= -MOVE { Call::Hold } else { Call::Wait }, to, g)
}

#[derive(Debug, Clone, Serialize)]
pub struct Swap {
    pub have: &'static str,
    /// What to swap to, or what it's measured against.
    pub to: &'static str,
    /// How many `to` one `have` gets now.
    pub rate: f64,
    /// How much more (or less) of `to` one `have` gets than a day ago, in %.
    pub day: f64,
    /// The rate at this time of day, a week ago to now (gaps left out).
    pub week: Vec<f64>,
    pub call: Call,
    /// The same call on the days before: how often the next day proved it right.
    pub right: u32,
    pub of: u32,
    /// It moved enough for a call, but that call has been wrong as often as right lately: said, and not advised.
    pub shaky: bool,
}

/// The three of them, at the newest hour. Empty when there's no rate for now and a day ago.
pub fn swaps(h: &BTreeMap<i64, Hour>, now: i64) -> Vec<Swap> {
    let day = |d: i64| worth(h, now - d * DAY);
    let (Some(today), Some(before)) = (day(0), day(1)) else { return Vec::new() };
    let days: Vec<Option<[f64; 3]>> = (0..=DAYS).map(day).collect();
    (0..3).filter_map(|x| {
        let (c, to, _) = call(&before, &today, x);
        let (mut right, mut of) = (0, 0);
        if c != Call::Wait {
            for d in 1..DAYS as usize {
                let (Some(a), Some(b), Some(n)) = (&days[d + 1], &days[d], &days[d - 1]) else { continue };
                let (was, t, _) = call(a, b, x);
                if was != c { continue; }
                of += 1;
                let ok = if c == Call::Swap { gain(b, n, x, t) > 0.0 } else { (0..3).filter(|y| *y != x).all(|y| gain(b, n, x, y) < 0.0) };
                if ok { right += 1; }
            }
        }
        let shaky = c != Call::Wait && (of < 3 || right * 5 < of * 3);
        let r = rate(h, x, to, now).unwrap_or(today[x] / today[to]);
        Some(Swap { have: ORBS[x], to: ORBS[to], rate: r, day: (1.0 / (1.0 + gain(&before, &today, x, to)) - 1.0) * 100.0,
            week: (0..=7).rev().filter_map(|d| days[d].map(|w| w[x] / w[to])).collect(), call: c, right, of, shaky })
    }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Chaos and exalted worth so many divines on each day (today last), every hour the same.
    fn hours(days: &[(f64, f64)]) -> (BTreeMap<i64, Hour>, i64) {
        let now = 1_798_182_000;
        let mut h = BTreeMap::new();
        for (i, (c, e)) in days.iter().rev().enumerate() {
            for t in around(now - i as i64 * DAY) { h.insert(t, [1000.0, 1000.0 * c, 9000.0, 9000.0 * e, 1000.0, 1000.0 * c / e]); }
        }
        (h, now)
    }

    #[test]
    fn falling_chaos_is_swapped_and_the_score_counts_days() {
        // Chaos loses 10% a day against divines; exalted keep up with divines.
        let d: Vec<(f64, f64)> = (0..10).map(|i| (0.05 * 0.9f64.powi(i), 0.004)).collect();
        let (h, now) = hours(&d);
        let s = swaps(&h, now);
        let c = &s[0];
        assert_eq!((c.have, c.call, c.shaky), ("Chaos Orb", Call::Swap, false));
        assert!((c.day + 10.0).abs() < 0.01, "{}", c.day);
        assert_eq!((c.right, c.of), (8, 8), "one call a day, today's not known yet");
        assert_eq!(c.week.len(), 8);
        // Divines aren't gaining on exalted, only on chaos: nothing better to hold, nothing to swap for either.
        assert_eq!(s[2].call, Call::Wait);
        assert!((s[2].rate - 250.0).abs() < 1e-6, "1 divine is 250 exalted: {}", s[2].rate);
    }

    #[test]
    fn rising_is_held_and_a_call_that_was_often_wrong_is_shaky() {
        let up: Vec<(f64, f64)> = (0..8).map(|i| (0.05 * 1.08f64.powi(i), 0.004)).collect();
        let (h, now) = hours(&up);
        assert_eq!((swaps(&h, now)[0].call, swaps(&h, now)[0].shaky), (Call::Hold, false));
        // Up one day, down the next: yesterday says nothing about tomorrow.
        let zig: Vec<(f64, f64)> = (0..12).map(|i| (if i % 2 == 0 { 0.05 } else { 0.056 }, 0.004)).collect();
        let (h, now) = hours(&zig);
        let c = &swaps(&h, now)[0];
        assert!(c.call == Call::Hold && c.shaky && c.right == 0, "{c:?}");
    }

    #[test]
    fn quiet_or_unknown_days_say_nothing() {
        let (h, now) = hours(&[(0.05, 0.004), (0.0505, 0.00402)]);
        assert!(swaps(&h, now).iter().all(|s| s.call == Call::Wait && !s.shaky));
        let (h, now) = hours(&[(0.05, 0.004)]);
        assert!(swaps(&h, now).is_empty(), "no yesterday");
        // A new league's third day: moved, but too few days to trust it.
        let (h, now) = hours(&[(0.05, 0.004), (0.045, 0.004), (0.04, 0.004)]);
        assert!(swaps(&h, now)[0].shaky);
    }

    /// RATES=<file of {hour: [6 numbers]}> cargo test -p filter-core swap -- --ignored --nocapture
    #[test]
    #[ignore]
    fn on_real_hours() {
        let h: BTreeMap<i64, Hour> = serde_json::from_str(&std::fs::read_to_string(std::env::var("RATES").unwrap()).unwrap()).unwrap();
        let now = *h.iter().rev().find(|(_, v)| v[0] > 0.0).unwrap().0;
        for s in swaps(&h, now) { println!("{s:?}"); }
    }
}
