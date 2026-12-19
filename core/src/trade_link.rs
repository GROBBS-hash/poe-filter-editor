//! Links to PoE 2's trade site, which moved to **pathofexile2.com/trade** (19 Dec 2026; he asked to move every buy
//! link there: the old pathofexile.com/trade2 has no live search and some trade extensions only work on the new one).
//!
//! The new site doesn't read `?q=`. A link carries the search in its last part, packed the way the site's own Search
//! button packs it (`stateUrl` in its script): the query (no sort) as JSON, gzipped, then base64 with `-` and `_` and
//! no `=` at the end, as in `/trade/search/poe2/<league>/H4sI…`. The site sends that part to its server, which reads it
//! back. It always opens a search cheapest first (it ignores any sort), and bulk exchange the same way.
//!
//! Only links moved: the site's own API on pathofexile2.com needs its login (`/api/trade/data/leagues` answers
//! "Unauthorized"), so the app's searches stay on pathofexile.com/api/trade2, which still works without one.
use base64::Engine;
use serde_json::Value;
use std::io::{Read, Write};

pub const POE2_SITE: &str = "https://pathofexile2.com/trade";

fn enc(s: &str) -> String {
    s.bytes().map(|b| match b {
        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
        _ => format!("%{b:02X}"),
    }).collect()
}

/// The query of a search body ({query, sort}), or the body itself when it's a bare query.
fn query_of(q: &Value) -> &Value {
    if q["query"].is_object() { &q["query"] } else { q }
}

/// A search packed for a link: gzipped JSON in base64 for links.
pub fn pack(v: &Value) -> String {
    let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::best());
    let _ = gz.write_all(v.to_string().as_bytes());
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(gz.finish().unwrap_or_default())
}

/// The other way (tests, and reading a link he pastes).
pub fn unpack(s: &str) -> Option<Value> {
    let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(s.trim_end_matches('=')).ok()?;
    let mut out = String::new();
    flate2::read::GzDecoder::new(&bytes[..]).read_to_string(&mut out).ok()?;
    serde_json::from_str(&out).ok()
}

/// The trade site with a search filled in. Takes a search body or a bare query (already made fit for PoE 2:
/// `trade_api::for_game`).
pub fn poe2_search(league: &str, q: &Value) -> String {
    format!("{POE2_SITE}/search/poe2/{}/{}", enc(league), pack(query_of(q)))
}

/// Bulk exchange with the search filled in. Takes the app's exchange body ({query: {status, have, want, minimum}}),
/// the old `?q=` shape ({exchange: {…}}) or a bare one. The site's own links call the minimum stock `stock`.
pub fn poe2_exchange(league: &str, q: &Value) -> String {
    let mut e = if q["exchange"].is_object() { q["exchange"].clone() } else { query_of(q).clone() };
    if let Some(o) = e.as_object_mut() {
        if let Some(m) = o.remove("minimum") { o.insert("stock".into(), m); }
    }
    format!("{POE2_SITE}/exchange/poe2/{}/{}", enc(league), pack(&e))
}

/// A search the site already has (made through the API), by its id: for when the app no longer has the query.
pub fn poe2_search_id(league: &str, id: &str) -> String {
    format!("{POE2_SITE}/search/poe2/{}/{id}", enc(league))
}

pub fn poe2_exchange_id(league: &str, id: &str) -> String {
    format!("{POE2_SITE}/exchange/poe2/{}/{id}", enc(league))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_the_sites_own_link() {
        // The new site's Search button made this (his link, 19 Dec): a search with nothing filled in.
        let v = unpack("H4sIAAAAAAAACqtWKi5JLCktVrKqVsovKMnMz1OyUkrMq1Sq1QHLFCtZRVcrlVQWpILFU5R0lNIyc0pSi0ASsbWxtQADy6BQQQAAAA").unwrap();
        assert_eq!(v, json!({ "status": { "option": "any" }, "stats": [{ "type": "and", "filters": [] }] }));
    }

    #[test]
    fn search_link() {
        let body = json!({ "query": { "status": { "option": "securable" }, "name": "Sovereign's Demand", "type": "Diamond" }, "sort": { "price": "asc" } });
        let url = poe2_search("Conquerors of Wraeclast", &body);
        let state = url.strip_prefix("https://pathofexile2.com/trade/search/poe2/Conquerors%20of%20Wraeclast/").unwrap();
        assert!(state.starts_with("H4sI"), "{state}");
        assert!(!state.contains(['+', '/', '=', '?']), "{state}");
        // The query alone: the site always sorts cheapest first.
        assert_eq!(unpack(state).unwrap(), body["query"]);
        // A bare query packs the same.
        assert_eq!(poe2_search("Conquerors of Wraeclast", &body["query"]), url);
    }

    #[test]
    fn exchange_link() {
        let body = json!({ "query": { "status": { "option": "online" }, "have": ["divine"], "want": ["chaos"], "minimum": 10 }, "sort": { "have": "asc" }, "engine": "new" });
        let url = poe2_exchange("Conquerors of Wraeclast", &body);
        let state = url.strip_prefix("https://pathofexile2.com/trade/exchange/poe2/Conquerors%20of%20Wraeclast/").unwrap();
        assert_eq!(unpack(state).unwrap(), json!({ "status": { "option": "online" }, "have": ["divine"], "want": ["chaos"], "stock": 10 }));
        let old = json!({ "exchange": { "status": { "option": "online" }, "have": ["exalted"], "want": ["divine"] } });
        let url = poe2_exchange("Standard", &old);
        assert_eq!(unpack(url.rsplit('/').next().unwrap()).unwrap(), old["exchange"]);
    }
}
