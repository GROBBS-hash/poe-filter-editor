//! Flip (PoE 2, 23 Dec 2026, he asked by voice; picked look B, `mockups/flip-b.png`): things worth a look before their price
//! moves. Two signs: an item named in a creator's new video (YouTube's own feeds), and one whose sellers are drying up while
//! its price hasn't moved (poe.ninja's counts, from our price file). A week of prices said not to list what already jumped:
//! those mostly fell after. Every pick is scored 1, 2 and 3 days on, in divines. poe.ninja's who-wears-what and Mobalytics are
//! closed to programs, and Reddit to our tools: not read.

use super::*;
use filter_core::prices::{PriceFile, PriceItem};
use std::collections::{BTreeMap, HashMap};

const DAY: u64 = 86_400;
/// PoE creators and their YouTube channels.
const WHO: &[(&str, &str)] = &[
    ("Ruetoo", "UCho8rtuq76CDu6Y2FEbTaVg"), ("KallTorak", "UCtW1biibXQB2vDt1NhuPMvw"), ("GhazzyTV", "UCoZit1xdwD_46j8sZWRKhoA"),
    ("Fubgun", "UCPC9EGNDaVOJJyavLfVQpZg"), ("Goratha", "UCqAJ4uINwVtBXnKT_DzRwHw"), ("Lolcohol", "UCW1ulY8s-PJU8oL4F3eS9tA"),
    ("Palsteron", "UCXp5YOW329ysRDl_LK9P1_g"), ("Zizaran", "UCAG3CiKOUkQysyKCXSFEBPA"), ("jungroan", "UCT6RRo37G6e7GoeZv5pJFBQ"),
    ("Empyrian", "UCBoc4AvMx_90sNek61-9jzA"), ("Raxxanterax", "UCs20qCPrd1AXRviSTdVCoAg"), ("subtractem", "UCkjbN2BlTwm7XknNjLOj7Hg"),
    ("sirgog", "UC1SoHjGhDqK6h980sYsXjhg"), ("ShaydPoE", "UCQ8tq3VRjeIcE3OC4yPe1VA"), ("GuyThatDies", "UChY3npZDc7QmlsbwEBCT45g"),
    ("tytykiller", "UCfKc26fpQg6S1yoiDJNeeZw"), ("Snapow", "UC_L7E263NMk8YyuXAU0u6Cg"), ("KyBV", "UC1QbncQVnE_PCCWmUhRcvdA"),
];

#[derive(Serialize, serde::Deserialize, Clone, Default)]
#[serde(default)]
pub struct Pick {
    name: String,
    /// "video" or "fewer".
    why: String,
    /// When the video came out, or the sellers dried up.
    at: u64,
    by: String,
    title: String,
    video: String,
    /// How many were for sale the day before, and then.
    was: u32,
    left: u32,
    /// Its price that day, in divines, and what it had done 1, 2 and 3 days on (percent).
    start: f64,
    after: [Option<f64>; 3],
}

#[derive(Serialize, serde::Deserialize, Default)]
#[serde(default)]
struct Kept { league: String, read: BTreeMap<String, u64>, counts: Vec<(u64, HashMap<String, (f64, u32)>)>, picks: Vec<Pick> }

struct Video { id: String, title: String, about: String, at: u64 }

fn between<'a>(s: &'a str, a: &str, b: &str) -> Option<&'a str> { let i = s.find(a)? + a.len(); Some(&s[i..i + s[i..].find(b)?]) }
fn plain(s: &str) -> String {
    s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'").replace("&amp;", "&").replace('\u{2019}', "'")
}
fn videos(feed: &str) -> Vec<Video> {
    feed.split("<entry>").skip(1).filter_map(|e| Some(Video {
        id: between(e, "<yt:videoId>", "</")?.into(), title: plain(between(e, "<title>", "</title>")?),
        about: plain(between(e, "<media:description>", "</media:description>").unwrap_or("")), at: trade_helper::iso_secs(between(e, "<published>", "</")?)?.max(0) as u64,
    })).collect()
}

/// Whole words only: "Duality" isn't in "Dualitys".
fn has(text: &str, name: &str) -> bool {
    text.match_indices(name).any(|(i, _)| !text[..i].chars().next_back().is_some_and(char::is_alphanumeric) && !text[i + name.len()..].chars().next().is_some_and(char::is_alphanumeric))
}

/// The items each new PoE 2 video names: in its title, or in the text under it when that isn't what this creator writes under every video.
fn named<'a>(vs: &'a [Video], names: &[&str], now: u64) -> Vec<(&'a Video, String)> {
    let poe2 = |v: &Video| { let t = format!("{} {}", v.title, v.about).to_lowercase(); ["poe2", "poe 2", "path of exile 2"].iter().any(|k| t.contains(k)) };
    let mut out = vec![];
    for v in vs.iter().filter(|v| now.saturating_sub(v.at) < 6 * DAY && poe2(v)) {
        let title = v.title.to_lowercase();
        let got: Vec<&&str> = names.iter().filter(|n| (n.contains(' ') && has(&title, &n.to_lowercase())) || has(&v.title, n)
            || (has(&v.about, n) && vs.iter().filter(|o| has(&o.about, n)).count() < 3)).collect();
        // A long list is patch notes or a shopping list, not a tip.
        if got.len() <= 8 { out.extend(got.into_iter().map(|n| (v, n.to_string()))); }
    }
    out
}

fn is_gear(i: &PriceItem) -> bool { (i.cat.starts_with("Unique") || i.cat == "LineageSupportGems") && i.name.len() > 5 }
/// One of each name: the one most people sell.
fn gear(f: &PriceFile) -> BTreeMap<&str, &PriceItem> {
    let mut m: BTreeMap<&str, &PriceItem> = BTreeMap::new();
    for i in f.items.iter().filter(|i| is_gear(i)) { let e = m.entry(&i.name).or_insert(i); if i.listings > e.listings { *e = i; } }
    m
}

/// Its price `ago` days back, in divines, from poe.ninja's week line.
fn price_then(i: &PriceItem, divine: f64, ago: u64) -> Option<f64> {
    let v = i.value / divine;
    if ago == 0 { return Some(v); }
    let t = i.trend.as_ref().filter(|t| t.len() == 7)?;
    let (then, today) = (1.0 + t.get(6usize.checked_sub(ago as usize)?)? / 100.0, 1.0 + t[6] / 100.0);
    (then > 0.0 && today > 0.0).then(|| v * then / today)
}
fn days(from: u64, to: u64) -> u64 { (to.saturating_sub(from) + DAY / 2) / DAY }

fn score(p: &mut Pick, i: &PriceItem, divine: f64, now: u64) {
    for n in 1..=3u64 {
        if p.after[n as usize - 1].is_some() || now < p.at + n * DAY || p.start <= 0.0 { continue; }
        if let Some(v) = price_then(i, divine, days(p.at + n * DAY, now)) { p.after[n as usize - 1] = Some(((v / p.start - 1.0) * 1000.0).round() / 10.0); }
    }
}

/// Far fewer for sale than a day ago (at least 40 then, at most 60% now) while the price hasn't moved: someone is buying.
fn drying(before: &HashMap<String, (f64, u32)>, now: &HashMap<String, (f64, u32)>) -> Vec<(String, u32, u32)> {
    let mut v: Vec<_> = now.iter().filter_map(|(n, &(p, left))| {
        let &(q, was) = before.get(n)?;
        // poe.ninja counts to 10,000 and no further.
        ((40..9_500).contains(&was) && left * 10 <= was * 6 && p >= 0.1 && (0.9..=1.15).contains(&(p / q))).then(|| (n.clone(), was, left))
    }).collect();
    v.sort_by_key(|x| x.2 * 1000 / x.1);
    v.truncate(5);
    v
}

fn file(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("flip_poe2.json") }

/// The hourly look. None when there are no PoE 2 prices yet.
pub fn look(app: &AppHandle) -> Option<String> {
    let f = app.state::<AppState>().prices.lock().unwrap().get(&Game::Poe2)?.clone();
    let divine = f.items.iter().find(|i| i.name == "Divine Orb").map(|i| i.value).filter(|v| *v > 0.0)?;
    let items = gear(&f);
    let names: Vec<&str> = items.keys().copied().collect();
    let mut k: Kept = filter_core::keep::load(&file(app)).unwrap_or_default();
    if k.league != f.league { k = Kept { league: f.league.clone(), read: std::mem::take(&mut k.read), ..Default::default() }; k.read.clear(); }
    let now = agents_app::now();
    let had = k.picks.len();

    // YouTube's feeds answer about one time in four: two tries an hour until one does, then not again for three hours.
    let mut heard = 0;
    for (by, id) in WHO {
        if now.saturating_sub(k.read.get(*id).copied().unwrap_or(0)) < 3 * 3600 { heard += 1; continue; }
        // Paused, or the game opened, on the way.
        if !agents_app::may_run(app, "flip") { break; }
        for q in [format!("channel_id={id}"), format!("playlist_id=UULF{}", &id[2..])] {
            thread::sleep(Duration::from_secs(1));
            let Some(x) = ureq::get(&format!("https://www.youtube.com/feeds/videos.xml?{q}")).timeout(Duration::from_secs(10)).call().ok().and_then(|r| r.into_string().ok()) else { continue };
            let vs = videos(&x);
            if vs.is_empty() { continue; }
            k.read.insert(id.to_string(), now);
            heard += 1;
            for (v, n) in named(&vs, &names, now) {
                if k.picks.iter().any(|p| p.name == n && p.by == *by) { continue; }
                let start = items.get(n.as_str()).and_then(|i| price_then(i, divine, days(v.at, now))).unwrap_or(0.0);
                k.picks.push(Pick { name: n, why: "video".into(), at: v.at, by: by.to_string(), title: v.title.clone(), video: v.id.clone(), start, ..Default::default() });
            }
            break;
        }
    }

    let counts: HashMap<String, (f64, u32)> = items.iter().filter_map(|(n, i)| Some((n.to_string(), (i.value / divine, i.listings?)))).filter(|(_, c)| c.0 >= 0.02).collect();
    if let Some((_, before)) = k.counts.iter().filter(|(t, _)| (20 * 3600..30 * 3600).contains(&now.saturating_sub(*t))).min_by_key(|(t, _)| now.saturating_sub(*t).abs_diff(DAY)) {
        for (n, was, left) in drying(before, &counts) {
            if k.picks.iter().any(|p| p.name == n && p.why == "fewer" && now.saturating_sub(p.at) < 4 * DAY) { continue; }
            let start = counts[&n].0;
            k.picks.push(Pick { name: n, why: "fewer".into(), at: now, was, left, start, ..Default::default() });
        }
    }
    if k.counts.last().is_none_or(|(t, _)| now.saturating_sub(*t) >= 3 * 3600) { k.counts.push((now, counts)); }
    k.counts.retain(|(t, _)| now.saturating_sub(*t) < 30 * 3600);

    let fresh = k.picks.len() - had;
    for p in k.picks.iter_mut() { if let Some(i) = items.get(p.name.as_str()) { score(p, i, divine, now); } }
    k.picks.retain(|p| now.saturating_sub(p.at) < 45 * DAY);
    k.picks.sort_by_key(|p| std::cmp::Reverse(p.at));
    let _ = filter_core::keep::save(&file(app), &k, false);
    let _ = app.emit("flip-changed", ());
    Some(format!("{} · {heard} of {} creators read", match fresh { 0 => "Nothing new".into(), 1 => "1 new item".into(), n => format!("{n} new items") }, WHO.len()))
}

#[derive(Serialize)]
pub struct Row { #[serde(flatten)] pick: Pick, base: String, unique: bool, /** In chaos. */ each: Option<f64>, listings: Option<u32>, points: Vec<f64>, since: Option<f64>, /** You have one for sale. */ mine: bool }
#[derive(Serialize)]
pub struct Flips { rows: Vec<Row>, divine: Option<f64>, league: String }

#[tauri::command]
pub fn flip_view(app: AppHandle) -> Flips {
    let k: Kept = filter_core::keep::load(&file(&app)).unwrap_or_default();
    let mine: Vec<String> = poe2_listed::poe2_listed_get(app.clone()).map(|l| l.items.into_iter().map(|i| i.name).collect()).unwrap_or_default();
    let state = app.state::<AppState>();
    let prices = state.prices.lock().unwrap();
    let Some(f) = prices.get(&Game::Poe2).filter(|f| f.league == k.league) else { return Flips { rows: vec![], divine: None, league: String::new() } };
    let (items, per) = (gear(f), filter_core::prices::chaos_per_unit(f));
    let divine = f.items.iter().find(|i| i.name == "Divine Orb").map(|i| i.value).unwrap_or(0.0);
    let rows = k.picks.into_iter().map(|p| {
        let i = items.get(p.name.as_str());
        Row { base: i.map(|i| i.base.clone()).unwrap_or_default(), unique: i.is_none_or(|i| i.cat.starts_with("Unique")), each: i.map(|i| i.value * per), listings: i.and_then(|i| i.listings),
            points: i.and_then(|i| i.trend.clone()).unwrap_or_default(),
            since: i.filter(|_| p.start > 0.0 && divine > 0.0).map(|i| (i.value / divine / p.start - 1.0) * 100.0),
            mine: mine.iter().any(|m| has(m, &p.name)), pick: p }
    }).collect();
    Flips { rows, divine: (divine > 0.0).then_some(divine * per), league: f.league_name.clone().unwrap_or_else(|| f.league.clone()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(name: &str, value: f64, trend: &[f64]) -> PriceItem {
        serde_json::from_value(serde_json::json!({ "name": name, "base": "", "cat": "UniqueArmours", "value": value, "listings": 50, "trend": trend })).unwrap()
    }
    fn video(id: &str, title: &str, about: &str, at: u64) -> Video { Video { id: id.into(), title: title.into(), about: about.into(), at } }

    #[test]
    fn a_feed_as_youtube_sends_it() {
        let v = videos("<feed><title>Ch</title><entry><yt:videoId>abc</yt:videoId><title>PoE 2 &amp; Goldrim&#39;s</title><published>2026-12-19T16:41:00+00:00</published><media:group><media:description>Uses Pale Sovereign’s Demand</media:description></media:group></entry></feed>");
        assert_eq!((v[0].id.as_str(), v[0].title.as_str(), v[0].about.as_str()), ("abc", "PoE 2 & Goldrim's", "Uses Pale Sovereign's Demand"));
        assert!(videos("<html>503</html>").is_empty());
    }

    #[test]
    fn items_a_video_names() {
        let now = 100 * DAY;
        let vs = [video("a", "PoE 2: PALE SOVEREIGN'S DEMAND is insane", "gear: Duality, Svalinn", now - DAY), video("b", "PoE 2 b", "gear: Svalinn", now - DAY),
            video("c", "PoE 2 c", "Svalinn. Dualitys", now), video("d", "PoE 1 Duality", "", now), video("e", "PoE 2 Duality", "", now - 9 * DAY)];
        let got: Vec<_> = named(&vs, &["Pale Sovereign's Demand", "Duality", "Svalinn"], now).into_iter().map(|(v, n)| (v.id.clone(), n)).collect();
        // Svalinn is under every video of theirs; d is the other game, e is old.
        assert_eq!(got, [("a".into(), "Pale Sovereign's Demand".into()), ("a".into(), "Duality".to_string())]);
    }

    #[test]
    fn scored_from_the_week_line() {
        let now = 100 * DAY;
        // Doubled two days ago, and fell back by half since.
        let i = item("Goldrim", 300.0, &[0.0, 0.0, 0.0, 0.0, 100.0, 50.0, 0.0]);
        assert_eq!(price_then(&i, 300.0, 2), Some(2.0));
        assert_eq!(price_then(&i, 300.0, 7), None);
        let mut p = Pick { name: "Goldrim".into(), at: now - 3 * DAY, start: 1.0, ..Default::default() };
        score(&mut p, &i, 300.0, now);
        assert_eq!(p.after, [Some(100.0), Some(50.0), Some(0.0)]);
        let mut q = Pick { at: now - DAY / 2, start: 1.0, ..Default::default() };
        score(&mut q, &i, 300.0, now);
        assert_eq!(q.after, [None; 3]);
    }

    #[test]
    fn sellers_drying_up() {
        let m = |v: &[(&str, f64, u32)]| v.iter().map(|x| (x.0.to_string(), (x.1, x.2))).collect::<HashMap<_, _>>();
        let before = m(&[("dry", 1.0, 100), ("jumped", 1.0, 100), ("few", 1.0, 20), ("same", 1.0, 100), ("cheap", 0.05, 100), ("full", 1.0, 10_000)]);
        let now = m(&[("dry", 1.05, 50), ("jumped", 2.0, 50), ("few", 1.0, 5), ("same", 1.0, 90), ("cheap", 0.05, 10), ("full", 1.0, 100)]);
        assert_eq!(drying(&before, &now), [("dry".to_string(), 100, 50)]);
    }

    /// Dev check, no network needed: PRICES=<prices_poe2.json> FEED=<a saved feed>.
    #[test]
    #[ignore]
    fn a_real_feed() {
        let f: PriceFile = serde_json::from_str(&std::fs::read_to_string(std::env::var("PRICES").unwrap()).unwrap()).unwrap();
        let items = gear(&f);
        let names: Vec<&str> = items.keys().copied().collect();
        let divine = f.items.iter().find(|i| i.name == "Divine Orb").unwrap().value;
        let vs = videos(&std::fs::read_to_string(std::env::var("FEED").unwrap()).unwrap());
        println!("{} videos", vs.len());
        for (v, n) in named(&vs, &names, agents_app::now()) { println!("{n}: {:?} div then, {:.2} now | {}", price_then(items[n.as_str()], divine, days(v.at, agents_app::now())), items[n.as_str()].value / divine, v.title); }
    }
}
