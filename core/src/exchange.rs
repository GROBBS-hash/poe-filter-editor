//! Currency Exchange "Convert" (17 Dec 2026, idea from Arbiter): the cheapest way to turn one currency into another
//! on the game's own Currency Exchange, straight or through one or two others ("Chaos → Divine → Exalted" can beat
//! "Chaos → Exalted").
//!
//! The rates come from GGG's public hourly digest of the exchange (`web.poecdn.com/api/currency-exchange/poe2/{hour}`,
//! PoE 1 without "poe2/"): for each market (a pair of items) how much of each side was traded that hour. 1 A buys
//! traded[B] / traded[A] of B. The digest's lowest/highest ratios are left alone (they include bait orders).

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

/// One market over the hours read: the two items (by name) and how much of each changed hands.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Market { pub a: String, pub b: String, pub va: f64, pub vb: f64 }

/// One trade on a route: `rate` of `to` for each `from`, and how much traded in that market (both sides).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Step { pub from: String, pub to: String, pub rate: f64, pub traded_from: f64, pub traded_to: f64 }

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Route { pub steps: Vec<Step>, pub out: f64 }

type Names = HashMap<String, HashMap<String, String>>;

/// The names in use: the app's own list, or a newer one downloaded since (crate::datafeed).
static NAMES: crate::datafeed::Slot<Names> = crate::datafeed::Slot::new();

fn names() -> &'static Names { NAMES.get(|| parse(crate::datafeed::EXCHANGE).unwrap_or_default()) }

fn parse(text: &str) -> Result<Names, String> {
    let n: Names = serde_json::from_str(text).map_err(|e| e.to_string())?;
    if ["poe1", "poe2"].iter().any(|g| n.get(*g).is_none_or(|m| m.is_empty())) { return Err("no names".into()); }
    Ok(n)
}

pub(crate) fn check(text: &str) -> Result<(), String> { parse(text).map(|_| ()) }
pub(crate) fn install(text: &str) -> Result<(), String> { NAMES.set(parse(text)?); Ok(()) }

/// An item's name from its metadata path; one the list doesn't know yet gets its path's last word, spaced out
/// ("CurrencyNewOrb" → "New Orb").
pub fn name_of(poe2: bool, id: &str) -> String {
    let short = id.strip_prefix("Metadata/Items/").unwrap_or(id);
    if let Some(n) = names().get(if poe2 { "poe2" } else { "poe1" }).and_then(|m| m.get(short)) { return n.clone(); }
    let last = short.rsplit('/').next().unwrap_or(short).trim_start_matches("Currency");
    let mut out = String::new();
    for (i, c) in last.chars().enumerate() {
        if i > 0 && c.is_uppercase() { out.push(' '); }
        out.push(c);
    }
    out
}

/// The markets of one league from one hour's digest, by item name.
pub fn markets(digest: &Value, league: &str, poe2: bool) -> Vec<Market> {
    digest["markets"].as_array().into_iter().flatten().filter(|m| m["league"].as_str() == Some(league)).filter_map(|m| {
        let a = m["market_pair"][0].as_str()?;
        let b = m["market_pair"][1].as_str()?;
        let va = m["volume_traded"][a].as_f64().unwrap_or(0.0);
        let vb = m["volume_traded"][b].as_f64().unwrap_or(0.0);
        (va > 0.0 && vb > 0.0).then(|| Market { a: name_of(poe2, a), b: name_of(poe2, b), va, vb })
    }).collect()
}

/// Several hours added up (a market's volumes summed), so one odd hour doesn't set the rate.
pub fn combine(hours: &[Vec<Market>]) -> Vec<Market> {
    let mut out: Vec<Market> = Vec::new();
    let mut at: HashMap<(String, String), usize> = HashMap::new();
    for m in hours.iter().flatten() {
        let (k, va, vb) = if m.a <= m.b { ((m.a.clone(), m.b.clone()), m.va, m.vb) } else { ((m.b.clone(), m.a.clone()), m.vb, m.va) };
        match at.get(&k) {
            Some(&i) => { out[i].va += va; out[i].vb += vb; }
            None => { at.insert(k.clone(), out.len()); out.push(Market { a: k.0, b: k.1, va, vb }); }
        }
    }
    out
}

/// Items by how busy they are, for the pickers (most traded first): trades counted at their worth (chaos, `value`)
/// when known.
pub fn busiest(markets: &[Market], value: &dyn Fn(&str) -> Option<f64>) -> Vec<String> {
    let mut v: HashMap<&str, f64> = HashMap::new();
    for m in markets {
        *v.entry(&m.a).or_default() += m.va * value(&m.a).unwrap_or(0.001);
        *v.entry(&m.b).or_default() += m.vb * value(&m.b).unwrap_or(0.001);
    }
    let mut out: Vec<(&str, f64)> = v.into_iter().collect();
    out.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(b.0)));
    out.into_iter().map(|(n, _)| n.to_string()).collect()
}

/// The currencies routes may go through: the busiest ones worth no more than `top_chaos` each (a Divine), so they
/// split into small amounts (one trade of a Mirror or an expensive omen makes a busy-looking market you can't use).
pub fn hubs(markets: &[Market], value: &dyn Fn(&str) -> Option<f64>, top_chaos: f64, n: usize) -> Vec<String> {
    busiest(markets, value).into_iter().filter(|x| value(x).is_some_and(|c| c <= top_chaos * 1.001)).take(n).collect()
}

/// Routes from `from` to `to` for `amount`, best first: straight, or through one or two of the `hubs` (the busiest
/// currencies: real trades go round through those, not through a quiet rune market). A market counts only when it
/// can be trusted: both items have a poe.ninja price (`value`, chaos), at least `min_chaos` worth, and twice what
/// you're converting, went through it on each side, and its rate is within 2.5 times of what those prices say (a few
/// odd trades in quiet markets made "100 chaos → 11,000 exalted" routes on 17 Dec). `direct` is the straight market.
pub fn routes(markets: &[Market], from: &str, to: &str, amount: f64, value: &dyn Fn(&str) -> Option<f64>, min_chaos: f64,
    hubs: &[String], top: usize) -> (Option<Route>, Vec<Route>) {
    let need = min_chaos.max(2.0 * amount * value(from).unwrap_or(0.0));
    let ok_end = |n: &str| n == from || n == to || hubs.iter().any(|h| h == n);
    let trusted = |m: &Market| {
        let (Some(ca), Some(cb)) = (value(&m.a), value(&m.b)) else { return false };
        if !ok_end(&m.a) || !ok_end(&m.b) { return false; }
        if ca <= 0.0 || cb <= 0.0 || m.va * ca < need || m.vb * cb < need { return false; }
        let off = (m.vb / m.va) / (ca / cb);
        (0.4..=2.5).contains(&off)
    };
    let mut edges: HashMap<&str, Vec<Step>> = HashMap::new();
    for m in markets.iter().filter(|m| trusted(m)) {
        edges.entry(&m.a).or_default().push(Step { from: m.a.clone(), to: m.b.clone(), rate: m.vb / m.va, traded_from: m.va, traded_to: m.vb });
        edges.entry(&m.b).or_default().push(Step { from: m.b.clone(), to: m.a.clone(), rate: m.va / m.vb, traded_from: m.vb, traded_to: m.va });
    }
    let mut found: Vec<Route> = Vec::new();
    // Every route of up to three trades that never comes back to an item it already passed.
    // In the middle you hold whole items: a step that gives less than one of something can't be done.
    fn walk(edges: &HashMap<&str, Vec<Step>>, start: &str, at: &str, to: &str, path: &mut Vec<Step>, left: usize, found: &mut Vec<Route>, amount: f64) {
        for s in edges.get(at).into_iter().flatten() {
            if s.to == start || path.iter().any(|p| p.to == s.to) { continue; }
            path.push(s.clone());
            let have = amount * path.iter().map(|p| p.rate).product::<f64>();
            if s.to == to {
                found.push(Route { out: have, steps: path.clone() });
            } else if left > 1 && have >= 1.0 {
                walk(edges, start, &s.to, to, path, left - 1, found, amount);
            }
            path.pop();
        }
    }
    walk(&edges, from, from, to, &mut Vec::new(), 3, &mut found, amount);
    found.sort_by(|a, b| b.out.total_cmp(&a.out).then(a.steps.len().cmp(&b.steps.len())));
    let direct = found.iter().find(|r| r.steps.len() == 1).cloned();
    found.truncate(top);
    (direct, found)
}

/// What selling `qty` of an item brings in one currency (24 Dec 2026, the helper over the game's exchange window):
/// whole orbs only, `worth` in Divine Orbs. `live`: the rate was read off the game's window, not the hourly figures.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Sell { pub name: String, pub n: f64, pub worth: f64, pub live: bool }

/// A way round that brings a lot more than the best straight sale: what you'd hold after each trade.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Roundabout { pub steps: Vec<(String, f64)>, pub worth: f64, pub more: f64 }

pub const SELL_FOR: [&str; 3] = ["Divine Orb", "Exalted Orb", "Chaos Orb"];
/// He only wants to hear about a way round when it's "a massive outlier" (24 Dec): this much more than the best sale.
const OUTLIER: f64 = 1.3;

/// Whole pieces for a count; a hair of rounding doesn't cost one.
fn whole(n: f64) -> f64 { (n + 1e-6).floor() }

/// Which currency to sell `qty` of `have` for, best first, and a way round when one beats them all by far. `live`:
/// rates read off the game's window (currency, how many for one `have`); a currency only seen there gets a row too.
/// `value`: poe.ninja's chaos prices. Hourly rates count only from markets with real trade in them, near those prices.
pub fn sell(markets: &[Market], have: &str, qty: f64, live: &[(String, f64)], value: &dyn Fn(&str) -> Option<f64>) -> (Vec<Sell>, Option<Roundabout>) {
    const DIV: &str = "Divine Orb";
    let Some(div) = value(DIV).filter(|d| *d > 0.0) else { return (vec![], None) };
    // `from` → `to` by the hourly figures: at least `min` chaos traded on both sides, at most `off` times from the prices.
    let rate = |from: &str, to: &str, min: f64, off: f64| -> Option<f64> {
        let (va, vb) = markets.iter().find_map(|m| if m.a == from && m.b == to { Some((m.va, m.vb)) } else if m.a == to && m.b == from { Some((m.vb, m.va)) } else { None })?;
        let (ca, cb) = (value(from).filter(|c| *c > 0.0)?, value(to).filter(|c| *c > 0.0)?);
        if va <= 0.0 || va * ca < min || vb * cb < min { return None; }
        let r = vb / va;
        let o = r / (ca / cb);
        (o <= off && o >= 1.0 / off).then_some(r)
    };
    let sale = qty * value(have).unwrap_or(0.0);
    // A currency in divines: by its own market with Divine, else by poe.ninja.
    let in_div = |c: &str| if c == DIV { Some(1.0) } else { rate(c, DIV, div, 2.5).or_else(|| value(c).map(|v| v / div)) };
    let seen = |c: &str| live.iter().find(|(n, _)| n == c).map(|(_, r)| *r);

    let mut names: Vec<&str> = SELL_FOR.to_vec();
    names.extend(live.iter().map(|(n, _)| n.as_str()).filter(|n| !SELL_FOR.contains(n)));
    let mut rows: Vec<Sell> = names.iter().filter(|c| **c != have).filter_map(|c| {
        let r = seen(c);
        let n = whole(qty * r.or_else(|| rate(have, c, div * 0.5, 2.5))?);
        // Too little for even one (a Masterwork Rune for divines): no "0 Divine, least gold" line.
        if n < 1.0 { return None; }
        Some(Sell { name: c.to_string(), n, worth: n * in_div(c)?, live: r.is_some() })
    }).collect();
    rows.sort_by(|a, b| b.worth.total_cmp(&a.worth));
    let Some(best) = rows.first().map(|r| r.worth) else { return (rows, None) };

    // The ways round: any currency first, then one or two of the big three. Only through markets he could really use: five
    // divines' worth, 15 times what he sells and 20 pieces a side. (24 Dec, all 684 items on the exchange: with 3, 5 and no
    // count, eight notes, most from an odd trade or two: 1 Auric Gold once went for 8 Annulments.)
    let busy = (5.0 * div).max(15.0 * sale);
    let deep = |a: &str, b: &str| markets.iter().any(|m| (m.a == a && m.b == b || m.a == b && m.b == a) && m.va.min(m.vb) >= 20.0);
    let usable = |from: &str, to: &str, off: f64| rate(from, to, busy, off).filter(|_| deep(from, to));
    let mut top: Option<(f64, Vec<(String, f64)>)> = None;
    let firsts: Vec<&str> = markets.iter().filter_map(|m| if m.a == have { Some(m.b.as_str()) } else if m.b == have { Some(m.a.as_str()) } else { None }).collect();
    for y in firsts {
        // One of the big three that isn't believed above isn't believed here either.
        if SELL_FOR.contains(&y) && !rows.iter().any(|r| r.name == y) { continue; }
        let Some(n) = seen(y).or_else(|| usable(have, y, 5.0)).map(|r| whole(qty * r)).filter(|n| *n >= 1.0) else { continue };
        let mut paths = vec![vec![(y.to_string(), n)]];
        for _ in 0..2 {
            let mut next = Vec::new();
            for p in &paths {
                let (at, n) = p.last().unwrap();
                for z in SELL_FOR.iter().filter(|z| **z != have && p.iter().all(|s| s.0 != **z)) {
                    let Some(m) = usable(at, z, 2.5).map(|r| whole(n * r)).filter(|m| *m >= 1.0) else { continue };
                    let worth = m * in_div(z).unwrap_or(0.0);
                    let mut q = p.clone();
                    q.push((z.to_string(), m));
                    // A longer way has to earn its extra trade.
                    if top.as_ref().is_none_or(|t| worth > t.0 * if q.len() > t.1.len() { 1.05 } else { 1.0 }) { top = Some((worth, q.clone())); }
                    next.push(q);
                }
            }
            paths = next;
        }
    }
    let note = top.filter(|t| t.0 > 0.0 && t.0 >= best * OUTLIER).map(|(worth, steps)| Roundabout { more: if best > 0.0 { worth / best - 1.0 } else { 0.0 }, steps, worth });
    (rows, note)
}

/// The "Market ratio" line of the exchange window: how many wanted for one had ("404 : 1", "1.71 : 1", "1 : 23.5").
pub fn read_ratio(text: &str) -> Option<f64> {
    let (a, b) = text.split_once(':')?;
    let n = |s: &str| -> Option<f64> {
        let s: String = s.chars().filter(|c| !c.is_whitespace() && *c != ',')
            // The reader's favourite slips: "39 : I".
            .map(|c| match c { 'I' | 'l' | '|' => '1', 'O' | 'o' => '0', c => c }).collect();
        s.parse::<f64>().ok().filter(|v| *v > 0.0 && v.is_finite())
    };
    Some(n(a)? / n(b)?)
}

/// How many for one, exactly: the ratio is rounded ("1.71 : 1" for 12 for 7), so when the order's own amounts say the same
/// they are used. His own asking price typed below doesn't count: it isn't what the market pays.
pub fn exact_ratio(ratio: f64, want: Option<f64>, have: Option<f64>) -> f64 {
    match (want, have) {
        (Some(w), Some(h)) if h > 0.0 && w > 0.0 && ((w / h) / ratio - 1.0).abs() < 0.006 => w / h,
        _ => ratio,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn m(a: &str, b: &str, va: f64, vb: f64) -> Market { Market { a: a.into(), b: b.into(), va, vb } }

    #[test]
    fn finds_the_cheaper_way_round() {
        // The 17 Dec hour: chaos → exalted 7.38 straight; chaos → divine 0.0301, divine → exalted 222.8 (6.7 that way).
        let ms = vec![m("Chaos Orb", "Exalted Orb", 1000.0, 7380.0), m("Chaos Orb", "Divine Orb", 10000.0, 301.0),
            m("Divine Orb", "Exalted Orb", 100.0, 22280.0), m("Chaos Orb", "Regal Orb", 2.0, 400.0)];
        let value = |n: &str| match n { "Chaos Orb" => Some(1.0), "Exalted Orb" => Some(0.135), "Divine Orb" => Some(33.0), _ => None };
        let hubs = vec!["Divine Orb".to_string(), "Exalted Orb".to_string(), "Chaos Orb".to_string()];
        let (direct, best) = routes(&ms, "Chaos Orb", "Exalted Orb", 100.0, &value, 50.0, &hubs, 5);
        let d = direct.unwrap();
        assert!((d.out - 738.0).abs() < 0.5);
        assert_eq!(best[0], d, "straight is better here");
        assert_eq!(best[1].steps.iter().map(|s| s.to.as_str()).collect::<Vec<_>>(), ["Divine Orb", "Exalted Orb"]);
        assert!((best[1].out - 670.6).abs() < 1.0);
        // The other way round, the two-step route wins.
        let (_, back) = routes(&ms, "Exalted Orb", "Chaos Orb", 1000.0, &value, 50.0, &hubs, 5);
        assert_eq!(back[0].steps.len(), 2, "exalted → divine → chaos gives more chaos");
        // A market with 2 chaos through it isn't trusted: no route through Regal Orbs.
        assert!(routes(&ms, "Chaos Orb", "Regal Orb", 10.0, &value, 50.0, &hubs, 5).1.is_empty());
    }

    #[test]
    fn reads_a_digest_and_adds_hours_up() {
        let d: Value = serde_json::json!({ "markets": [
            { "league": "L", "market_pair": ["Metadata/Items/Currency/CurrencyRerollRare", "Metadata/Items/Currency/CurrencyAddModToRare"],
              "volume_traded": { "Metadata/Items/Currency/CurrencyRerollRare": 10, "Metadata/Items/Currency/CurrencyAddModToRare": 70 } },
            { "league": "Other", "market_pair": ["a", "b"], "volume_traded": { "a": 1, "b": 1 } },
        ]});
        let h = markets(&d, "L", true);
        assert_eq!(h, vec![m("Chaos Orb", "Exalted Orb", 10.0, 70.0)]);
        let flipped = vec![m("Exalted Orb", "Chaos Orb", 75.0, 10.0)];
        assert_eq!(combine(&[h, flipped]), vec![m("Chaos Orb", "Exalted Orb", 20.0, 145.0)]);
        assert_eq!(name_of(true, "Metadata/Items/Currency/CurrencyBrandNewOrb"), "Brand New Orb");
    }

    /// His Auric Gold (24 Dec): 404 exalted, 39 chaos or 12 divine for 7.
    fn auric() -> (Vec<Market>, Vec<(String, f64)>) {
        (vec![m("Divine Orb", "Exalted Orb", 1000.0, 293_400.0), m("Chaos Orb", "Divine Orb", 23_600.0, 1000.0), m("Chaos Orb", "Exalted Orb", 10_000.0, 124_000.0)],
            vec![("Exalted Orb".into(), 404.0), ("Chaos Orb".into(), 39.0), ("Divine Orb".into(), 12.0 / 7.0)])
    }
    fn auric_value(n: &str) -> Option<f64> {
        match n { "Chaos Orb" => Some(1.0), "Exalted Orb" => Some(0.0805), "Divine Orb" => Some(23.6), "Auric Gold" => Some(39.0), "Orb of Alchemy" => Some(0.01), _ => None }
    }

    #[test]
    fn sells_for_the_best_currency_in_whole_orbs() {
        let (ms, live) = auric();
        let (one, note) = sell(&ms, "Auric Gold", 1.0, &live, &auric_value);
        assert_eq!(one.iter().map(|r| (r.name.as_str(), r.n)).collect::<Vec<_>>(), [("Chaos Orb", 39.0), ("Exalted Orb", 404.0), ("Divine Orb", 1.0)]);
        assert!(note.is_none(), "nothing is far better: {note:?}");
        let (seven, _) = sell(&ms, "Auric Gold", 7.0, &live, &auric_value);
        assert_eq!((seven[0].name.as_str(), seven[0].n), ("Divine Orb", 12.0));
    }

    #[test]
    fn a_way_round_shows_only_when_it_is_far_better() {
        let (mut ms, live) = auric();
        // Alchemy: 39 chaos' worth is 3,900 of them. At 4,200 for one it isn't worth a word; at 9,000 it is.
        ms.push(m("Divine Orb", "Orb of Alchemy", 5000.0, 11_800_000.0));
        ms.push(m("Auric Gold", "Orb of Alchemy", 1000.0, 4_200_000.0));
        assert!(sell(&ms, "Auric Gold", 7.0, &live, &auric_value).1.is_none());
        ms.last_mut().unwrap().vb = 9_000_000.0;
        let note = sell(&ms, "Auric Gold", 7.0, &live, &auric_value).1.expect("a massive outlier");
        assert_eq!(note.steps, [("Orb of Alchemy".to_string(), 63_000.0), ("Divine Orb".to_string(), 26.0)]);
        assert!((note.more - (26.0 / 12.0 - 1.0)).abs() < 1e-9);
        // The same rate from a single odd trade is not believed.
        *ms.last_mut().unwrap() = m("Auric Gold", "Orb of Alchemy", 1.0, 9000.0);
        assert!(sell(&ms, "Auric Gold", 7.0, &live, &auric_value).1.is_none());
    }

    #[test]
    fn two_swaps_count_when_still_far_better() {
        // Alchemy only trades for Exalted, which is worth far more swapped on to Chaos than straight into Divine.
        let (mut ms, _) = auric();
        ms[0] = m("Divine Orb", "Exalted Orb", 1000.0, 600_000.0);
        ms.push(m("Orb of Alchemy", "Exalted Orb", 1_000_000.0, 124_000.0));
        ms.push(m("Auric Gold", "Orb of Alchemy", 1000.0, 7_000_000.0));
        let live = vec![("Chaos Orb".to_string(), 20.0), ("Divine Orb".to_string(), 1.0)];
        let note = sell(&ms, "Auric Gold", 10.0, &live, &auric_value).1.unwrap();
        assert_eq!(note.steps.iter().map(|s| s.0.as_str()).collect::<Vec<_>>(), ["Orb of Alchemy", "Exalted Orb", "Chaos Orb"]);
    }

    #[test]
    fn reads_the_market_ratio() {
        assert_eq!(read_ratio("404 : 1"), Some(404.0));
        assert_eq!(read_ratio("1 : 4"), Some(0.25));
        assert_eq!(read_ratio("39 : I"), Some(39.0));
        assert_eq!(read_ratio("1,204.5:1"), Some(1204.5));
        assert_eq!(read_ratio("404-3 1"), None);
        assert_eq!(exact_ratio(1.71, Some(12.0), Some(7.0)), 12.0 / 7.0);
        assert_eq!(exact_ratio(1.71, Some(20.0), Some(7.0)), 1.71, "his own asking price");
    }

    /// A real hour: `EXCHANGE_DIGEST=path EXCHANGE_LEAGUE="Conquerors of Wraeclast" cargo test -p filter-core --lib
    /// real_digest -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn real_digest() {
        let d: Value = serde_json::from_str(&std::fs::read_to_string(std::env::var("EXCHANGE_DIGEST").unwrap()).unwrap()).unwrap();
        let ms = markets(&d, &std::env::var("EXCHANGE_LEAGUE").unwrap(), true);
        let p: Value = serde_json::from_str(&std::fs::read_to_string(std::env::var("EXCHANGE_PRICES").unwrap()).unwrap()).unwrap();
        let chaos = p["items"].as_array().unwrap().iter().find(|i| i["name"] == "Chaos Orb").and_then(|i| i["value"].as_f64()).unwrap();
        let vals: HashMap<String, f64> = p["items"].as_array().unwrap().iter()
            .filter_map(|i| Some((i["name"].as_str()?.to_string(), i["value"].as_f64()? / chaos))).collect();
        let value = |n: &str| if n == "Chaos Orb" { Some(1.0) } else { vals.get(n).copied() };
        let div = value("Divine Orb").unwrap();
        let hubs = hubs(&ms, &value, value("Divine Orb").unwrap(), 3);
        println!("{} markets; hubs: {:?}", ms.len(), hubs);
        for (f, t, n) in [("Chaos Orb", "Exalted Orb", 100.0), ("Exalted Orb", "Divine Orb", 1000.0), ("Chaos Orb", "Divine Orb", 100.0), ("Divine Orb", "Exalted Orb", 1.0)] {
            let (d, best) = routes(&ms, f, t, n, &value, div * 0.5, &hubs, 4);
            println!("{n} {f} -> {t}: direct {:?}", d.map(|r| r.out));
            for r in best { println!("  {:.2} via {:?}", r.out, r.steps.iter().map(|s| s.to.as_str()).collect::<Vec<_>>()); }
        }
    }
}
