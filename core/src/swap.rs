//! Home's "Swap or hold?" (25 Dec 2026, his idea by voice: "if I have like 2000 chaos, sometimes it's not a good idea to
//! convert because they're becoming worth more"): which of Divine, Exalted and Chaos Orbs is gaining on the others in
//! PoE 2, from what really traded on the Currency Exchange each hour (exchange.rs).
//!
//! The rule was tried on every hour of the league's first two weeks: what one of them did against another in the last
//! day, it did again the next day about 7 times in 10; two or three days ahead it was as often wrong as right. So it
//! looks one day back and speaks of one day ahead, and counts how often it was right, a day at a time, to say so.
//!
//! Later that day he asked for "a few more of the major currencies that you're going to have bulk of". Tried the same way
//! on twelve: swapping any of them into the best of chaos, exalted and divines was right 67% of the time; into whichever
//! of the twelve rose most, 50%, and it lost on average. So the others are things you have, never things to swap to.

use crate::exchange::Market;
use serde::Serialize;
use std::collections::BTreeMap;

/// What you may have a lot of. The first three are what everything trades for, and all that is ever advised to swap to.
pub const ORBS: [&str; 12] = ["Chaos Orb", "Exalted Orb", "Divine Orb", "Orb of Annulment", "Perfect Exalted Orb", "Perfect Chaos Orb",
    "Greater Exalted Orb", "Greater Chaos Orb", "Perfect Jeweller's Orb", "Fracturing Orb", "Vaal Orb", "Orb of Chance"];
const MONEY: usize = 3;
const DIV: usize = 2;
const DAY: i64 = 86400;
/// A smaller move in a day than this says nothing.
const MOVE: f64 = 0.03;
/// Days looked back for the score.
pub const DAYS: i64 = 14;
/// Divines that must have changed hands in a market (three hours) for its own rate to be shown.
const THIN: f64 = 30.0;

/// What traded in one hour, per orb of `ORBS`: against chaos, exalted and divines, so many of it for so many of them.
pub type Hour = Vec<[f64; 6]>;

pub fn hour(markets: &[Market]) -> Hour {
    let mut h = vec![[0.0; 6]; ORBS.len()];
    let at = |n: &str| ORBS.iter().position(|o| *o == n);
    for m in markets {
        let (Some(a), Some(b)) = (at(&m.a), at(&m.b)) else { continue };
        if b < MONEY { h[a][b * 2] = m.va; h[a][b * 2 + 1] = m.vb; }
        if a < MONEY { h[b][a * 2] = m.vb; h[b][a * 2 + 1] = m.va; }
    }
    h
}

/// The hours a rate at `t` is read from (three, so one odd hour doesn't set it).
fn around(t: i64) -> [i64; 3] { [t, t - 3600, t - 7200] }

/// Every hour needed for an answer at `t`: today, and the same time of day on the days before.
pub fn wanted(t: i64) -> Vec<i64> { (0..=DAYS).flat_map(|d| around(t - d * DAY)).collect() }

/// How many of `x` traded for how many of `m` (chaos, exalted or divines) around `t`.
fn traded(h: &BTreeMap<i64, Hour>, x: usize, m: usize, t: i64) -> (f64, f64) {
    around(t).iter().filter_map(|t| h.get(t)?.get(x)).fold((0.0, 0.0), |(a, b), v| (a + v[m * 2], b + v[m * 2 + 1]))
}

type Worth = [Option<f64>; ORBS.len()];

/// What one of each is worth in divines around `t`: chaos and exalted from their own markets with divines, the rest from
/// all three of theirs together. None without chaos or exalted.
fn worth(h: &BTreeMap<i64, Hour>, t: i64) -> Option<Worth> {
    let mut w = [None; ORBS.len()];
    w[DIV] = Some(1.0);
    for x in [0, 1] {
        let (a, b) = traded(h, x, DIV, t);
        if a <= 0.0 || b <= 0.0 { return None; }
        w[x] = Some(b / a);
    }
    for x in MONEY..ORBS.len() {
        let (n, d) = (0..MONEY).fold((0.0, 0.0), |(n, d), m| { let (a, b) = traded(h, x, m, t); (n + a, d + b * w[m].unwrap()) });
        if n > 0.0 && d > 0.0 { w[x] = Some(d / n); }
    }
    Some(w)
}

/// How `to` did against `from` between two moments: 0.05 is 5% dearer.
fn gain(a: &Worth, b: &Worth, from: usize, to: usize) -> Option<f64> { Some((b[to]? / b[from]?) / (a[to]? / a[from]?) - 1.0) }

/// What `x` can be swapped to.
fn money(x: usize) -> impl Iterator<Item = usize> { (0..MONEY).filter(move |m| *m != x) }

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Call { Swap, Hold, Wait }

/// The call for one of them from a day's moves, and the one it's about (the one doing best).
fn call(a: &Worth, b: &Worth, from: usize) -> Option<(Call, usize, f64)> {
    let (to, g) = money(from).filter_map(|x| Some((x, gain(a, b, from, x)?))).max_by(|x, y| x.1.total_cmp(&y.1))?;
    Some((if g >= MOVE { Call::Swap } else if g <= -MOVE { Call::Hold } else { Call::Wait }, to, g))
}

/// One thing yours could become: how many one gets now, and how much more (or less) that is than a day ago, in %.
#[derive(Debug, Clone, Serialize)]
pub struct Into { pub to: &'static str, pub rate: f64, pub day: f64 }

#[derive(Debug, Clone, Serialize)]
pub struct Swap {
    pub have: &'static str,
    /// What to swap to, or what it's measured against.
    pub to: &'static str,
    /// How many `to` one `have` gets now.
    pub rate: f64,
    /// How much more (or less) of `to` one `have` gets than a day ago, in %.
    pub day: f64,
    /// The rest of chaos, exalted and divines.
    pub also: Vec<Into>,
    /// The rate at this time of day, a week ago to now (gaps left out).
    pub week: Vec<f64>,
    pub call: Call,
    /// The same call on the days before: how often the next day proved it right.
    pub right: u32,
    pub of: u32,
    /// It moved enough for a call, but that call has been wrong as often as right lately: said, and not advised.
    pub shaky: bool,
}

/// All of them that traded, at the newest hour. Empty when there's no rate for now and a day ago.
pub fn swaps(h: &BTreeMap<i64, Hour>, now: i64) -> Vec<Swap> {
    let days: Vec<Option<Worth>> = (0..=DAYS).map(|d| worth(h, now - d * DAY)).collect();
    let (Some(today), Some(before)) = (&days[0], &days[1]) else { return Vec::new() };
    let into = |x: usize, to: usize| -> Option<Into> {
        // Their own market's rate, when enough changed hands in it.
        let (a, b) = traded(h, x, to, now);
        let own = a > 0.0 && b > 0.0 && (x < MONEY || b * today[to]? >= THIN);
        Some(Into { to: ORBS[to], rate: if own { b / a } else { today[x]? / today[to]? }, day: (1.0 / (1.0 + gain(before, today, x, to)?) - 1.0) * 100.0 })
    };
    (0..ORBS.len()).filter_map(|x| {
        let (c, to, _) = call(before, today, x)?;
        let (mut right, mut of) = (0, 0);
        if c != Call::Wait {
            for d in 1..DAYS as usize {
                let (Some(a), Some(b), Some(n)) = (&days[d + 1], &days[d], &days[d - 1]) else { continue };
                let Some((was, t, _)) = call(a, b, x) else { continue };
                if was != c || n[x].is_none() { continue; }
                of += 1;
                let up = |y: usize| gain(b, n, x, y).unwrap_or(0.0);
                if if c == Call::Swap { up(t) > 0.0 } else { money(x).all(|y| up(y) < 0.0) } { right += 1; }
            }
        }
        // Annulments were called 2 of 3 right here and 39% on every hour of the two weeks: the rest need more days.
        let shaky = c != Call::Wait && (of < if x < MONEY { 3 } else { 5 } || right * 5 < of * 3);
        let best = into(x, to)?;
        Some(Swap { have: ORBS[x], to: best.to, rate: best.rate, day: best.day, also: money(x).filter(|y| *y != to).filter_map(|y| into(x, y)).collect(),
            week: (0..=7).rev().filter_map(|d| { let w = days[d].as_ref()?; Some(w[x]? / w[to]?) }).collect(), call: c, right, of, shaky })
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
            let m = |a: &str, b: &str, va: f64, vb: f64| Market { a: a.into(), b: b.into(), va, vb };
            let made = hour(&[m("Chaos Orb", "Divine Orb", 1000.0, 1000.0 * c), m("Divine Orb", "Exalted Orb", 9000.0 * e, 9000.0), m("Chaos Orb", "Exalted Orb", 1000.0, 1000.0 * c / e),
                m("Orb of Annulment", "Chaos Orb", 500.0, 500.0 * 0.4 / c), m("Orb of Annulment", "Exalted Orb", 1.0, 0.4 / e)]);
            for t in around(now - i as i64 * DAY) { h.insert(t, made.clone()); }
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
        // The other two of the three are there as well (exalted to chaos, he asked).
        assert_eq!((c.also.len(), c.also[0].to), (1, "Exalted Orb"));
        assert!((s[1].also[0].rate - 0.004 / d[9].0).abs() < 1e-9 && s[1].also[0].to == "Divine Orb" || s[1].to == "Divine Orb", "{:?}", s[1]);
        // Annulments are always worth 0.4 divines: held against chaos, nothing in it against divines.
        let a = s.iter().find(|x| x.have == "Orb of Annulment").unwrap();
        assert_eq!((a.call, a.also.len()), (Call::Wait, 2));
        assert!(a.also.iter().chain([&Into { to: a.to, rate: a.rate, day: a.day }]).any(|i| i.to == "Divine Orb" && (i.rate - 0.4).abs() < 1e-9), "{a:?}");
        assert_eq!(s.len(), 4, "the ones that didn't trade aren't shown");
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

    /// RATES=<file of {hour: 12 x [6 numbers]}> cargo test -p filter-core swap -- --ignored --nocapture
    #[test]
    #[ignore]
    fn on_real_hours() {
        let h: BTreeMap<i64, Hour> = serde_json::from_str(&std::fs::read_to_string(std::env::var("RATES").unwrap()).unwrap()).unwrap();
        let now = *h.iter().rev().find(|(_, v)| v[0][4] > 0.0).unwrap().0;
        for s in swaps(&h, now) { println!("{s:?}"); }
    }
}
