//! Home's "Worth a flip" under Swap or hold? (25 Dec 2026, his idea by voice: "if for some weird reason it's worth spending
//! all my chaos to buy fracturing orbs and then converting them to divines, I want to know that"): PoE 2 only, a way from
//! chaos, exalted or divines to another of them through any item, when it beats swapping straight by a lot.
//!
//! Averages can't be trusted here: on two weeks of real hours nearly every item "paid" 15 to 40%, always the same way round,
//! because most trades happen at the price people queue for, not the one you can take at once. So a flip counts at the worst
//! price anyone took that hour on both trades. Asking for 10% there, two hours in a row, and 100 divines traded on both sides
//! left one in about a fifth of the hours. Two hours later 68% still paid at the worst prices, all of them at the average.

use crate::exchange::name_of;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

const MONEY: [&str; 3] = ["Chaos Orb", "Exalted Orb", "Divine Orb"];
const DIV: usize = 2;
/// This much more than swapping straight, at the worst prices.
const MORE: f64 = 0.10;
/// Divines that changed hands in each of the two markets in the hour.
const BUSY: f64 = 100.0;
/// An average this far over a straight swap is a broken market, not a flip.
const SILLY: f64 = 3.0;

/// One item against chaos, exalted or divines (`m`) in one hour: how many of each traded, and the lowest and highest price of
/// one, in `m`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Quote { x: String, m: usize, n: f64, paid: f64, lo: f64, hi: f64 }

/// Every market of one hour's digest that has chaos, exalted or divines on a side.
pub fn quotes(digest: &Value, league: &str) -> Vec<Quote> {
    let mut out = Vec::new();
    for m in digest["markets"].as_array().into_iter().flatten().filter(|m| m["league"].as_str() == Some(league)) {
        let (Some(a), Some(b)) = (m["market_pair"][0].as_str(), m["market_pair"][1].as_str()) else { continue };
        let num = |part: &str, id: &str| m[part][id].as_f64().filter(|v| *v > 0.0);
        let price = |part: &str, x: &str, y: &str| Some(num(part, y)? / num(part, x)?);
        for (x, y) in [(a, b), (b, a)] {
            let Some(money) = MONEY.iter().position(|o| *o == name_of(true, y)) else { continue };
            let (Some(n), Some(paid), Some(p), Some(q)) = (num("volume_traded", x), num("volume_traded", y), price("lowest_ratio", x, y), price("highest_ratio", x, y)) else { continue };
            out.push(Quote { x: name_of(true, x), m: money, n, paid, lo: p.min(q), hi: p.max(q) });
        }
    }
    out
}

/// Buy `via` with `from`, sell it for `to`.
#[derive(Debug, Clone, Serialize)]
pub struct Flip {
    pub from: &'static str, pub via: String, pub to: &'static str,
    /// The most to pay for one `via` (in `from`) and the least to take for it (in `to`): still `least` % over a straight swap.
    pub pay: f64, pub take: f64,
    /// How much more `to` than swapping straight, in %: at those prices, and at the average ones.
    pub least: f64, pub usual: f64,
    /// How many `via` traded in the quieter of the two markets that hour.
    pub traded: f64,
}

/// Every way round that hour that clears the bar.
fn hour(q: &[Quote]) -> Vec<Flip> {
    let mut by: HashMap<&str, [Option<&Quote>; 3]> = HashMap::new();
    for x in q { by.entry(&x.x).or_default()[x.m] = Some(x); }
    let avg = |q: &Quote| q.paid / q.n;
    let straight = |a: usize, c: usize| by.get(MONEY[a]).and_then(|r| r[c]).map(avg);
    let div = |m: usize| if m == DIV { Some(1.0) } else { straight(m, DIV) };
    let mut out = Vec::new();
    for (x, r) in &by {
        if MONEY.contains(x) { continue; }
        for (a, c) in [(0, 1), (0, 2), (1, 0), (1, 2), (2, 0), (2, 1)] {
            let (Some(p), Some(s), Some(d), Some(da), Some(dc)) = (r[a], r[c], straight(a, c), div(a), div(c)) else { continue };
            let (least, usual) = (s.lo / p.hi / d - 1.0, avg(s) / avg(p) / d - 1.0);
            if least < MORE || usual > SILLY || p.paid * da < BUSY || s.paid * dc < BUSY { continue; }
            out.push(Flip { from: MONEY[a], via: x.to_string(), to: MONEY[c], pay: p.hi, take: s.lo, least: least * 100.0, usual: usual * 100.0, traded: p.n.min(s.n) });
        }
    }
    out
}

/// The flips that were there in both of the last two hours, best first, one for each item, three at most.
pub fn flips(newest: &[Quote], before: &[Quote]) -> Vec<Flip> {
    let old = hour(before);
    let mut out: Vec<Flip> = hour(newest).into_iter().filter(|f| old.iter().any(|o| o.via == f.via && o.from == f.from && o.to == f.to)).collect();
    out.sort_by(|a, b| b.least.total_cmp(&a.least).then_with(|| a.via.cmp(&b.via)));
    let mut seen = Vec::new();
    out.retain(|f| !seen.contains(&f.via) && { seen.push(f.via.clone()); true });
    out.truncate(3);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn q(x: &str, m: usize, n: f64, avg: f64, lo: f64, hi: f64) -> Quote { Quote { x: x.into(), m, n, paid: n * avg, lo, hi } }
    /// 1 divine = 300 exalted = 25 chaos, so an exalted is 1/12 chaos.
    fn money() -> Vec<Quote> {
        vec![q("Exalted Orb", 2, 9e6, 1.0 / 300.0, 0.0033, 0.0034), q("Chaos Orb", 2, 9e6, 0.04, 0.039, 0.041), q("Exalted Orb", 0, 9e6, 1.0 / 12.0, 0.08, 0.09)]
    }
    fn with(more: Vec<Quote>) -> Vec<Quote> { let mut m = money(); m.extend(more); m }

    #[test]
    fn a_flip_must_pay_at_the_worst_prices_two_hours_running() {
        // 750 exalted at worst, sold for 70 chaos at worst: 750 exalted straight are 62.5 chaos, so 12% more.
        let good = with(vec![q("Fracturing Orb", 1, 200.0, 730.0, 700.0, 750.0), q("Fracturing Orb", 0, 3000.0, 72.0, 70.0, 75.0)]);
        let f = flips(&good, &good);
        assert_eq!(f.len(), 1, "{f:?}");
        assert_eq!((f[0].from, f[0].via.as_str(), f[0].to, f[0].pay, f[0].take, f[0].traded), ("Exalted Orb", "Fracturing Orb", "Chaos Orb", 750.0, 70.0, 200.0));
        assert!((f[0].least - 12.0).abs() < 0.01 && f[0].usual > f[0].least, "{f:?}");
        assert!(flips(&good, &money()).is_empty(), "only one hour of it");
        // The average pays 18%, the worst prices don't.
        let wide = with(vec![q("Fracturing Orb", 1, 200.0, 730.0, 700.0, 800.0), q("Fracturing Orb", 0, 3000.0, 72.0, 66.0, 75.0)]);
        assert!(flips(&wide, &wide).is_empty());
        // The same prices with hardly any trade.
        let thin = with(vec![q("Fracturing Orb", 1, 20.0, 730.0, 700.0, 750.0), q("Fracturing Orb", 0, 3000.0, 72.0, 70.0, 75.0)]);
        assert!(flips(&thin, &thin).is_empty());
    }

    #[test]
    fn a_digest_is_read_both_ways_round() {
        let (c, d) = ("Metadata/Items/Currency/CurrencyRerollRare", "Metadata/Items/Currency/CurrencyModValues");
        assert_eq!((name_of(true, c).as_str(), name_of(true, d).as_str()), ("Chaos Orb", "Divine Orb"));
        let v = serde_json::json!({ "markets": [{ "league": "L", "market_pair": [c, d], "volume_traded": { c: 250, d: 10 },
            "lowest_ratio": { c: 20, d: 1 }, "highest_ratio": { c: 30, d: 1 } }, { "league": "Other", "market_pair": [c, d] }] });
        let q = quotes(&v, "L");
        assert_eq!(q.len(), 2);
        assert_eq!(q[0], Quote { x: "Chaos Orb".into(), m: 2, n: 250.0, paid: 10.0, lo: 1.0 / 30.0, hi: 0.05 });
        assert_eq!(q[1], Quote { x: "Divine Orb".into(), m: 0, n: 10.0, paid: 250.0, lo: 20.0, hi: 30.0 });
    }
}
