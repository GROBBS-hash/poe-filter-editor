//! Trade helper, step 6: buying (20 Dec 2026, TRADE_HELPER_PLAN.md; he said "build it all" before going out).
//!
//! A whisper or a Travel to Hideout, from Lodestone's trade page (the site's own buttons), the Trades box over the
//! game, or typed in game (the game's log), starts a "contact". The Trades box shows it with a two-minute timer, and
//! the game's log tells what happens next: the seller answers (or the game's AFK / DND auto-reply), "is not online",
//! they join or leave your area, you go to a hideout, "Trade accepted.". After two minutes without an answer the
//! seller is noted as not answering (his own list; the trade page marks them) and "Next cheapest" jumps to the next
//! listing on the trade page. When a trade went through, or you came back from a shop you travelled to, "Bought it?"
//! asks once: Yes ticks the wishlist item and puts the price on Resell (both kept by the front end: `trade-bought`).
//!
//! Nothing here sends anything to the trade site or the game by itself: it only reads what the page and the log say.

use super::*;
use filter_core::whispers::{buy_signal, BuySignal};
use serde_json::{json, Value};
use std::sync::atomic::AtomicBool;

/// How long a seller gets to answer a whisper (seconds).
const WAIT: i64 = 120;
/// A contact is forgotten after this long (seconds), unless "Bought it?" is asking about it.
const KEEP: i64 = 40 * 60;

#[derive(Clone, Debug, Default, Serialize, serde::Deserialize)]
#[serde(default)]
pub struct Contact {
    key: u64,
    poe2: bool,
    /// The trade site's listing id ("" for a whisper only the game's log saw).
    id: String,
    name: String,
    base: String,
    art: String,
    /// "5 exalted" as the listing (or the whisper) says it.
    price: String,
    amount: f64,
    currency: String,
    /// The seller's account ("Name#1234"; "" when only the log knew them) and the character you whisper.
    account: String,
    #[serde(rename = "char")]
    char_name: String,
    /// "whisper", "travel", or "visit": a shop you went to from the game's own trade browser (23 Dec 2026), so what you
    /// bought isn't known: "Bought it?" asks.
    how: String,
    /// When (unix seconds); a second whisper to the same seller starts the timer again.
    at: i64,
    /// whisper: waiting → answered | afk | offline | met | visiting | silent; travel: going → there → back.
    /// Then bought or not.
    state: String,
    /// The seller's answer, word for word.
    reply: String,
    /// The trade tab and page it came from (Next cheapest goes back there).
    tab: Option<u32>,
    url: String,
    /// The wishlist item it meets ({name, id, list, art}), else null.
    wish: Value,
    /// unique / rare / magic / normal / gem / currency (Resell's kinds; "rare" when the log was all there was).
    kind: String,
    /// What "Bought it?" fills in: {n, cur} in chaos, exalted or divine (Resell's money), from the asking price.
    paid: Value,
    /// The item as the game would copy it, with each roll's range: Resell prices yours by its rolls (23 Dec 2026).
    item: String,
    /// Already shown over the game once (the box comes up by itself only once per contact).
    #[serde(skip)]
    shown: bool,
}

#[derive(Clone, Debug, Serialize, serde::Deserialize)]
struct Ask {
    /// The contacts it could be, likeliest first.
    keys: Vec<u64>,
    /// "trade" (Trade accepted), "back" (came back from a shop), "late" (a travel without a hideout seen).
    why: String,
    at: i64,
}

struct Buying {
    contacts: Vec<Contact>,
    ask: Option<Ask>,
    next: u64,
    /// Players who whispered you to buy something (name, when): one of them joining you makes "Trade accepted" a sale.
    buyers: Vec<(String, i64)>,
    /// When a buyer last came into your area.
    buyer_here: i64,
    /// Hideouts you went to and how often (your own is the one you're in most), and where you are now.
    places: std::collections::BTreeMap<String, u32>,
    here: String,
    /// When you arrived there (from the log watcher).
    came: i64,
}

static BUY: Mutex<Buying> = Mutex::new(Buying { contacts: Vec::new(), ask: None, next: 1, buyers: Vec::new(), buyer_here: 0,
    places: std::collections::BTreeMap::new(), here: String::new(), came: 0 });
static SWEEPING: AtomicBool = AtomicBool::new(false);

fn now() -> i64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) }

/// The site's item names can carry markup: "<<set:MS>><<set:M>><<set:S>>Gale Stride" → "Gale Stride".
fn plain(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find("<<") {
        out.push_str(&rest[..i]);
        match rest[i..].find(">>") { Some(j) => rest = &rest[i + j + 2..], None => { rest = ""; } }
    }
    out.push_str(rest);
    out.trim().to_string()
}

fn text(v: &Value, max: usize) -> String { v.as_str().unwrap_or("").chars().take(max).collect() }

/// "5 exalted", "1.5 divine".
fn price_words(amount: f64, currency: &str) -> String {
    if currency.is_empty() { return String::new(); }
    let n = if (amount - amount.round()).abs() < 0.001 { format!("{}", amount.round() as i64) } else { format!("{:.2}", amount).trim_end_matches('0').trim_end_matches('.').to_string() };
    format!("{n} {currency}")
}

/// A listing as the game copies an item, its rolls with their ranges ("+35(25-40)% to Fire Resistance"): PoE 2's site
/// sends each line's lowest and highest roll along. Lines made of several mods stay plain.
pub(crate) fn ranged_text(it: &Value) -> String {
    let mut it = it.clone();
    for key in ["implicitMods", "explicitMods", "fracturedMods", "desecratedMods"] {
        for m in it[key].as_array_mut().into_iter().flatten() {
            let (Some(d), Some([one])) = (m["description"].as_str().map(plain), m["mods"].as_array().map(|a| a.as_slice())) else { continue };
            let num = |v: &Value| v.as_f64().or_else(|| v.as_str().and_then(|s| s.parse::<f64>().ok()));
            let sizes: Vec<(f64, f64)> = one["magnitudes"].as_array().into_iter().flatten().filter_map(|x| Some((num(&x["min"])?, num(&x["max"])?))).collect();
            if let Some(t) = with_ranges(&d, &sizes) { m["description"] = json!(t); }
        }
    }
    filter_core::wealth::item_text(&it)
}

fn with_ranges(line: &str, sizes: &[(f64, f64)]) -> Option<String> {
    let mut out = String::new();
    let (mut n, mut rest) = (0, line);
    while let Some(at) = rest.find(|c: char| c.is_ascii_digit()) {
        let len = rest[at..].find(|c: char| !c.is_ascii_digit() && c != '.').unwrap_or(rest.len() - at);
        let len = rest[at..at + len].trim_end_matches('.').len();
        let v: f64 = rest[at..at + len].parse().ok()?;
        let (a, b) = *sizes.get(n)?;
        let (lo, hi) = (a.abs().min(b.abs()), a.abs().max(b.abs()));
        // Far outside: not this number's range after all (a unit the line shows another way), leave the line as it is. A bit
        // outside is a Vaal Orb's doing, and worth the most (Goldrim's resistances roll 25-35; at 38 they ask 8 divine, not 14 ex).
        if v < lo * 0.5 - 0.01 || v > hi * 2.0 + 0.01 { return None; }
        out.push_str(&rest[..at + len]);
        if lo != hi { out.push_str(&format!("({lo}-{hi})")); }
        rest = &rest[at + len..];
        n += 1;
    }
    (n > 0 && n == sizes.len()).then(|| out + rest)
}

/// A whisper or Travel to Hideout from Lodestone's trade page went through: `raw` is the site's listing.
pub fn from_page(app: &AppHandle, poe2: bool, how: &str, raw: &Value, url: &str, tab: Option<u32>) {
    let (ls, it) = (&raw["listing"], &raw["item"]);
    let id = text(&raw["id"], 100);
    if id.is_empty() { return; }
    let name = { let n = plain(&text(&it["name"], 160)); if n.is_empty() { plain(&text(&it["typeLine"], 160)) } else { n } };
    let amount = ls["price"]["amount"].as_f64().unwrap_or(0.0);
    let currency = text(&ls["price"]["currency"], 40);
    let wish = crate::trade_helper::answer(app, poe2, &[json!({ "id": id, "item": it })])[&id]["wish"].clone();
    // Not every mod the row asks for, but bought in the tab its Buy opened: still that row's.
    let wish = match tab.and_then(crate::webtools::tab_title) {
        Some(t) if wish.is_null() => crate::trade_helper::wish_of_tab(poe2, &t, it),
        _ => wish,
    };
    let kind = match (it["rarity"].as_str(), it["frameType"].as_u64()) {
        (Some("Unique"), _) | (_, Some(3)) => "unique", (Some("Magic"), _) | (_, Some(1)) => "magic", (Some("Normal"), _) | (_, Some(0)) => "normal",
        (_, Some(4)) => "gem", (_, Some(5)) => "currency", _ => "rare",
    };
    add(app, Contact {
        kind: kind.into(),
        poe2, id, name, base: plain(&text(&it["baseType"], 120)), art: text(&it["icon"], 600).chars().take(600).collect(),
        price: price_words(amount, &currency), amount, currency,
        account: text(&ls["account"]["name"], 80), char_name: text(&ls["account"]["lastCharacterName"], 60),
        how: how.into(), at: now(), state: if how == "travel" { "going" } else { "waiting" }.into(),
        // A unique without ranges (PoE 1's listings don't send them this way) says nothing about its rolls: Ctrl+D does.
        item: match kind {
            "unique" => Some(ranged_text(it)).filter(|t| t.contains(|c: char| c == '(') && t.contains("-")).unwrap_or_default(),
            "rare" | "magic" => ranged_text(it), _ => String::new(),
        }.chars().take(6000).collect(),
        tab, url: url.into(), wish, ..Default::default()
    });
}

/// Travel from the Trades box over the game (a live hit's listing).
#[tauri::command(async)]
pub fn trade_buy_travel(app: AppHandle, listing: Value, item: Option<Value>, search: String, url: String, tab: Option<u32>) {
    let poe2 = active_game(&app.state::<AppState>()) == Game::Poe2;
    let item = item.unwrap_or(Value::Null);
    let amount = listing["amount"].as_f64().unwrap_or(0.0);
    let currency = text(&listing["currency"], 40);
    let name = { let n = text(&item["name"], 160); if n.is_empty() { search.chars().take(160).collect() } else { n } };
    let wish = if item["wish"].is_object() { item["wish"].clone() } else { crate::trade_helper::wish_named(poe2, &name) };
    add(&app, Contact {
        poe2, id: text(&item["id"], 100), name, base: text(&item["base"], 120),
        art: text(&item["art"], 600).chars().take(600).collect(), price: price_words(amount, &currency), amount, currency,
        account: text(&listing["account"], 80), how: "travel".into(), at: now(), state: "going".into(),
        tab, url: if url.starts_with("https://") { url.chars().take(6000).collect() } else { String::new() }, wish, ..Default::default()
    });
}

/// A trade whisper you sent in game ("@To Seller: Hi, I would like to buy your …").
fn from_log(app: &AppHandle, poe2: bool, w: &filter_core::whispers::Whisper) {
    let mut c = of_whisper(poe2, w);
    c.wish = crate::trade_helper::wish_named(poe2, w.item.as_deref().unwrap_or(""));
    add(app, c);
}

fn of_whisper(poe2: bool, w: &filter_core::whispers::Whisper) -> Contact {
    let item = w.item.clone().unwrap_or_default();
    let (amount, currency) = w.price.as_deref().and_then(|p| {
        let (n, c) = p.split_once(' ')?;
        Some((n.parse::<f64>().ok()?, c.trim().to_string()))
    }).unwrap_or((0.0, String::new()));
    let (name, base) = match item.split_once(", ") { Some((n, b)) => (n.to_string(), b.to_string()), None => (item.clone(), String::new()) };
    Contact {
        poe2, name: name.chars().take(160).collect(), base: base.chars().take(120).collect(),
        price: w.price.clone().unwrap_or_default().chars().take(60).collect(), amount, currency,
        char_name: w.from.chars().take(60).collect(), how: "whisper".into(), at: now(), state: "waiting".into(), ..Default::default()
    }
}

/// The asking price in Resell's money: chaos, exalted or divine as asked, anything else turned into chaos (PoE 1)
/// or exalted (PoE 2) at today's poe.ninja rate.
fn paid_of(app: &AppHandle, poe2: bool, amount: f64, currency: &str) -> Value {
    if ["chaos", "exalted", "divine"].contains(&currency) { return json!({ "n": amount, "cur": currency }); }
    let rates = currency_rates(app);
    let Some(chaos) = rates.get(currency).map(|r| r * amount).filter(|c| *c > 0.0) else { return Value::Null };
    match rates.get("exalted").filter(|e| poe2 && **e > 0.0) {
        Some(e) => json!({ "n": (chaos / e * 100.0).round() / 100.0, "cur": "exalted" }),
        None => json!({ "n": (chaos * 100.0).round() / 100.0, "cur": "chaos" }),
    }
}

/// Your own hideout: the one you're in most (another player's has its own scene, often the same kind). None on a tie.
fn home(b: &Buying) -> Option<String> {
    let (p, n) = b.places.iter().max_by_key(|(_, n)| **n)?;
    (*n >= 3 && b.places.values().filter(|x| *x == n).count() == 1).then(|| p.clone())
}

// Kept over a restart (23 Dec 2026: an update closed the editor while he was in a shop, and "Bought it?" never came).
static KEPT: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

/// At the start, before the log is read: what you were buying.
pub fn keep_in(data_dir: &std::path::Path) {
    let path = data_dir.join("trade_buying.json");
    if let Some(v) = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
        let mut b = BUY.lock().unwrap();
        b.contacts = serde_json::from_value::<Vec<Contact>>(v["contacts"].clone()).unwrap_or_default().into_iter().filter(|c| now() - c.at < KEEP).collect();
        b.ask = serde_json::from_value::<Ask>(v["ask"].clone()).ok().filter(|a| a.keys.iter().any(|k| b.contacts.iter().any(|c| c.key == *k)));
        b.next = b.contacts.iter().map(|c| c.key).max().unwrap_or(0) + 1;
    }
    let _ = KEPT.set(path);
}

fn save() {
    let Some(path) = KEPT.get() else { return };
    let v = { let b = BUY.lock().unwrap(); json!({ "contacts": b.contacts, "ask": b.ask }) };
    let _ = std::fs::write(path, v.to_string());
}

/// After a restart: carry on with what you were buying. If you came home from the shop meanwhile, ask now.
pub fn carry_on(app: &AppHandle) {
    let (any, asks) = { let mut b = BUY.lock().unwrap(); let a = home_since(&mut b, now()); (!b.contacts.is_empty(), a || b.ask.is_some()) };
    if !any { return; }
    start_sweeping(app);
    changed(app, asks);
}

/// The log's end says you're in your own hideout, and a shop trip was still open: it's over.
fn home_since(b: &mut Buying, t: i64) -> bool {
    if home(b).is_none_or(|h| h != b.here) { return false; }
    let mut back = Vec::new();
    for c in b.contacts.iter_mut().filter(|c| c.how != "whisper" && c.state == "there") { c.state = "back".into(); back.push(c.key); }
    if back.is_empty() { return false; }
    ask(b, back, "back", t);
    true
}

/// The end of the game's log when the watcher starts: which hideout is yours, before you go anywhere.
pub fn prime(text: &str) {
    let mut b = BUY.lock().unwrap();
    b.places.clear();
    for line in text.lines().filter(|l| l.contains("[SCENE]")) {
        if let Some(BuySignal::Scene(p)) = buy_signal(line) { if p.contains("Hideout") { *b.places.entry(p.clone()).or_insert(0) += 1; } b.here = p; }
    }
}

/// The page says "travelled" about a second after the click, and a fast load has you in the shop by then (22 Dec 2026:
/// 22:47:46 in the log, 22:47:47 here, so his own hideout was taken for the shop). Just arrived in a hideout that
/// isn't yours: that's the shop.
fn already_there(b: &Buying, t: i64) -> bool {
    b.here.contains("Hideout") && t - b.came <= 5 && home(b).is_some_and(|h| h != b.here)
}

fn add(app: &AppHandle, mut c: Contact) {
    if c.paid.is_null() && c.amount > 0.0 { c.paid = paid_of(app, c.poe2, c.amount, &c.currency); }
    let (poe2, account, char_name) = (c.poe2, c.account.clone(), c.char_name.clone());
    let new = {
        let mut b = BUY.lock().unwrap();
        let t = now();
        let there = c.how == "travel" && already_there(&b, t);
        // The page told us after all: not a shop we know nothing about.
        if c.how == "travel" { b.contacts.retain(|x| x.how != "visit" || x.state != "there"); }
        let here = b.here.clone();
        if there { c.state = "there".into(); c.reply = here.clone(); }
        // One whisper seen twice (the page's button, then the game's log), or the same seller whispered again: one
        // contact, with what each knew, and its timer started again.
        let same = b.contacts.iter_mut().find(|x| x.poe2 == c.poe2 && !matches!(x.state.as_str(), "bought" | "not") && (
            (!c.id.is_empty() && x.id == c.id)
            || (!c.char_name.is_empty() && x.char_name.eq_ignore_ascii_case(&c.char_name) && (x.id.is_empty() || c.id.is_empty() || x.id == c.id) && t - x.at < KEEP)));
        match same {
            Some(x) => {
                if x.id.is_empty() { x.id = c.id; x.tab = c.tab; x.url = c.url; }
                if x.art.is_empty() { x.art = c.art; }
                if x.account.is_empty() { x.account = c.account; }
                if x.char_name.is_empty() { x.char_name = c.char_name; }
                if x.base.is_empty() { x.base = c.base; }
                if x.price.is_empty() || x.amount == 0.0 { x.price = c.price; x.amount = c.amount; x.currency = c.currency; x.paid = c.paid; }
                if x.kind.is_empty() { x.kind = c.kind; }
                if x.wish.is_null() { x.wish = c.wish; }
                // A second whisper (not the log's copy of the first): a new two minutes.
                if c.how == "whisper" && t - x.at > 15 { x.at = t; x.state = "waiting".into(); x.reply.clear(); x.shown = false; }
                if c.how == "travel" { x.how = "travel".into(); x.state = if there { "there" } else { "going" }.into(); x.at = t; if there { x.reply = here; } }
                false
            }
            None => {
                c.key = b.next;
                b.next += 1;
                b.contacts.insert(0, c);
                b.contacts.truncate(20);
                true
            }
        }
    };
    if new { crate::trade_helper::note_seller(app, poe2, &account, &char_name, "w"); }
    start_sweeping(app);
    changed(app, crate::game_in_front());
}

/// Every line of the game's log (from the log watcher in lib.rs).
pub fn on_line(app: &AppHandle, line: &str) {
    let Some(sig) = buy_signal(line) else { return };
    let poe2 = active_game(&app.state::<AppState>()) == Game::Poe2;
    if let BuySignal::Sent(w) = &sig {
        if w.item.is_some() { from_log(app, poe2, w); }
        return;
    }
    let step = apply(&mut BUY.lock().unwrap(), poe2, &sig, now());
    for (acc, ch, what) in step.notes { crate::trade_helper::note_seller(app, poe2, &acc, &ch, what); }
    if step.any || step.show { changed(app, step.show); }
}

/// What one log line changed: seller notes (account, character, "a" / "-s"), whether to show the box, anything new.
#[derive(Default, Debug)]
struct Step { notes: Vec<(String, String, &'static str)>, show: bool, any: bool }

/// The log line's meaning for what you're buying (no windows, no files: tested below).
fn apply(b: &mut Buying, poe2: bool, sig: &BuySignal, t: i64) -> Step {
    let mut st = Step::default();
    let open = |c: &Contact| c.poe2 == poe2 && !matches!(c.state.as_str(), "bought" | "not");
    match sig {
        BuySignal::Reply { from, message, away } => {
            // Someone asking to buy from you: if they come over, the next "Trade accepted" is a sale.
            if message.contains("like to buy your") {
                b.buyers.retain(|(n, at)| n != from && t - at < 3600);
                b.buyers.insert(0, (from.clone(), t));
                b.buyers.truncate(20);
            }
            for c in b.contacts.iter_mut().filter(|c| open(c) && c.how == "whisper" && c.char_name.eq_ignore_ascii_case(from)) {
                let was = c.state.clone();
                c.reply = message.chars().take(200).collect();
                if *away {
                    if was == "waiting" { c.state = "afk".into(); }
                } else if !matches!(was.as_str(), "met" | "visiting") {
                    c.state = "answered".into();
                    if was != "answered" { st.notes.push((c.account.clone(), c.char_name.clone(), "a")); }
                    if was == "silent" { st.notes.push((c.account.clone(), c.char_name.clone(), "-s")); }
                }
                st.show = true;
                st.any = true;
            }
        }
        BuySignal::NotOnline(name) => for c in b.contacts.iter_mut().filter(|c| open(c) && c.how == "whisper" && c.char_name.eq_ignore_ascii_case(name)) {
            c.state = "offline".into();
            st.show = true;
            st.any = true;
        },
        BuySignal::Joined(name) | BuySignal::Left(name) => {
            if b.buyers.iter().any(|(n, at)| n.eq_ignore_ascii_case(name) && t - at < 3600) { b.buyer_here = t; }
            for c in b.contacts.iter_mut().filter(|c| open(c) && c.how == "whisper" && c.char_name.eq_ignore_ascii_case(name) && c.state != "met") {
                if matches!(c.state.as_str(), "waiting" | "silent" | "afk") { st.notes.push((c.account.clone(), c.char_name.clone(), "a")); }
                if c.state == "silent" { st.notes.push((c.account.clone(), c.char_name.clone(), "-s")); }
                c.state = "met".into();
                st.any = true;
            }
        }
        BuySignal::Scene(place) => {
            let hideout = place.contains("Hideout");
            if hideout { *b.places.entry(place.clone()).or_insert(0) += 1; }
            let home = home(b);
            let elsewhere = hideout && home.as_deref() != Some(place.as_str());
            let mut back = Vec::new();
            for c in b.contacts.iter_mut().filter(|c| open(c)) {
                match (c.how.as_str(), c.state.as_str()) {
                    // Home without having seen the shop: you've been (or it didn't go through): ask.
                    ("travel", "going") if hideout && home.as_deref() == Some(place.as_str()) => { c.state = "back".into(); back.push(c.key); st.any = true; }
                    ("travel", "going") if hideout && t - c.at < 300 => { c.state = "there".into(); c.reply = place.clone(); st.any = true; }
                    ("travel", "there") => { c.state = "back".into(); back.push(c.key); st.any = true; }
                    // In and out in a few seconds: nothing bought.
                    ("visit", "there") => { c.state = if t - c.at >= 6 { back.push(c.key); "back" } else { "not" }.into(); st.any = true; }
                    _ => {}
                }
            }
            // Invited after a whisper: off to someone else's hideout. Whose? One seller: the one who answered, else the
            // newest whisper (contacts are newest first).
            if elsewhere {
                let pick = |s: &str| matches!(s, "answered" | "waiting" | "afk" | "silent");
                let k = b.contacts.iter().filter(|c| open(c) && c.how == "whisper" && t - c.at < 900 && pick(&c.state))
                    .min_by_key(|c| (c.state != "answered", -c.at)).map(|c| c.key);
                if let Some(c) = b.contacts.iter_mut().find(|c| Some(c.key) == k) { c.state = "visiting".into(); st.any = true; }
                // Someone else's hideout, and nothing here says why: a shop from the game's own trade browser (23 Dec: he
                // bought The Searing Touch that way and nothing asked). The log doesn't say what you buy there.
                if home.is_some() && k.is_none() && !b.contacts.iter().any(|c| open(c) && c.how == "travel" && c.state == "there") {
                    let key = b.next;
                    b.next += 1;
                    b.contacts.insert(0, Contact { key, poe2, how: "visit".into(), state: "there".into(), reply: place.clone(), at: t, ..Default::default() });
                    b.contacts.truncate(20);
                    st.any = true;
                }
            }
            b.here = place.clone();
            b.came = t;
            if !back.is_empty() { ask(b, back, "back", t); st.show = true; }
        }
        BuySignal::TradeAccepted => {
            // The whispers it could be, likeliest first: someone you met, went to, who answered, then the rest.
            let rank = |s: &str| match s { "met" => 0, "visiting" => 1, "answered" => 2, "afk" => 3, "waiting" => 4, "silent" => 5, _ => 9 };
            let mut c: Vec<&Contact> = b.contacts.iter().filter(|c| open(c) && c.how == "whisper" && t - c.at < 1200 && rank(&c.state) < 9).collect();
            c.sort_by_key(|c| (rank(&c.state), -c.at));
            let met = c.first().is_some_and(|x| x.state == "met");
            // A buyer came to you just now and none of your sellers did: you sold something.
            if !c.is_empty() && (met || t - b.buyer_here > 300) {
                let keys = c.iter().map(|c| c.key).take(6).collect();
                ask(b, keys, "trade", t);
                st.show = true;
                st.any = true;
            }
        }
        BuySignal::TradeCancelled | BuySignal::Sent(_) => {}
    }
    st
}

fn ask(b: &mut Buying, keys: Vec<u64>, why: &'static str, t: i64) {
    // A question already open: the new candidates join it.
    let mut all = keys;
    if let Some(a) = &b.ask { for k in &a.keys { if !all.contains(k) { all.push(*k); } } }
    b.ask = Some(Ask { keys: all, why: why.into(), at: t });
}

/// The timers: after two minutes a whisper with no answer is "silent" (noted against the seller), a travel with no
/// hideout seen asks anyway after five, old contacts go. Runs once a second while there is anything to watch.
fn sweep(app: &AppHandle) -> bool {
    let front = crate::game_in_front();
    let (step, busy) = { let mut b = BUY.lock().unwrap(); let s = timers(&mut b, now(), front); (s, !b.contacts.is_empty() || b.ask.is_some()) };
    for (acc, ch, poe2) in step.notes.iter().map(|(a, c, p)| (a, c, *p == "poe2")) { crate::trade_helper::note_seller(app, poe2, acc, ch, "s"); }
    if step.any || step.show { changed(app, step.show); }
    busy
}

/// The timers' part with no windows (tested below). Notes are (account, character, "poe1" / "poe2").
fn timers(b: &mut Buying, t: i64, front: bool) -> Step {
    let mut st = Step::default();
    let mut late = Vec::new();
    for c in b.contacts.iter_mut() {
        if c.how == "whisper" && c.state == "waiting" && t - c.at >= WAIT {
            c.state = "silent".into();
            st.notes.push((c.account.clone(), c.char_name.clone(), if c.poe2 { "poe2" } else { "poe1" }));
            st.any = true;
            st.show = true;
        }
        if c.how == "travel" && c.state == "going" && t - c.at >= 300 { c.state = "back".into(); late.push(c.key); st.any = true; }
    }
    if !late.is_empty() { ask(b, late, "late", t); st.show = true; }
    if b.ask.as_ref().is_some_and(|a| t - a.at > 15 * 60) { b.ask = None; st.any = true; }
    let asked: Vec<u64> = b.ask.as_ref().map(|a| a.keys.clone()).unwrap_or_default();
    let n = b.contacts.len();
    b.contacts.retain(|c| t - c.at < KEEP || asked.contains(&c.key));
    st.any |= n != b.contacts.len();
    // Something going on and you're in the game: the box comes up once for it.
    if front {
        for c in b.contacts.iter_mut().filter(|c| !c.shown && c.how != "visit" && matches!(c.state.as_str(), "waiting" | "going" | "there" | "answered" | "afk" | "offline")) {
            c.shown = true;
            st.show = true;
        }
    }
    st
}

fn start_sweeping(app: &AppHandle) {
    if SWEEPING.swap(true, Ordering::SeqCst) { return; }
    let app = app.clone();
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(std::time::Duration::from_secs(1));
            if !sweep(&app) { break; }
        }
        SWEEPING.store(false, Ordering::SeqCst);
    });
}

fn view() -> Value {
    let b = BUY.lock().unwrap();
    json!({ "contacts": b.contacts, "ask": b.ask, "wait": WAIT, "now": now() })
}

/// The whispers going on now, for the trade page's listings: {id, account, how, state, at}.
pub fn page_contacts(poe2: bool) -> Value {
    let b = BUY.lock().unwrap();
    json!(b.contacts.iter().filter(|c| c.poe2 == poe2).map(|c| json!({ "id": c.id, "account": c.account, "how": c.how, "state": c.state, "at": c.at, "wait": WAIT })).collect::<Vec<_>>())
}

/// Tells the Trades box (and shows it over the game when `show`) and the trade pages.
fn changed(app: &AppHandle, show: bool) {
    save();
    let v = view();
    if let Some(w) = app.get_webview_window("trades") {
        let _ = w.emit("trade-buys", &v);
        if show && !w.is_visible().unwrap_or(false) { win_place::show_over_game(app, &w); }
    }
    crate::trade_helper::push_marks(app);
}

#[tauri::command(async)]
pub fn trade_buys() -> Value { view() }

/// Yes to one: what else is still to ask. One "Trade accepted" is one of your whispers, so the others aren't asked, and
/// other sellers of the same thing you only whispered aren't needed any more. Each shop you travelled to is its own
/// question (25 Dec 2026: two Redbeaks from two shops in a row; yes to one threw the other away).
fn said_yes(b: &mut Buying, c: &Contact, named: bool) {
    b.contacts.retain(|x| x.key == c.key || x.how != "whisper" || x.poe2 != c.poe2 || x.name != c.name || x.state == "bought");
    let one_trade = c.how == "whisper" && !named;
    if let Some(a) = b.ask.as_mut() {
        let contacts = &b.contacts;
        a.keys.retain(|k| *k != c.key && contacts.iter().any(|x| x.key == *k && !(one_trade && x.how == "whisper")));
        if a.keys.is_empty() { b.ask = None; }
    }
}

/// `item`: what you say you bought ({name, base, kind}), for a shop the app knew nothing about.
/// "Bought it?": `paid` {n, cur} means yes (the wishlist item is ticked and the price goes on Resell), none means no.
#[tauri::command(async)]
pub fn trade_buy_answer(app: AppHandle, key: u64, paid: Option<Value>, item: Option<Value>) {
    let mut bought = None;
    let named = item.map(|i| (text(&i["name"], 160), text(&i["base"], 120), text(&i["kind"], 20))).filter(|n| !n.0.is_empty());
    let more = named.is_some();
    {
        let mut b = BUY.lock().unwrap();
        let b = &mut *b;
        let Some(c) = b.contacts.iter_mut().find(|c| c.key == key) else { return };
        match paid.filter(|p| p["n"].as_f64().is_some_and(|n| n >= 0.0 && n < 1e7) && p["cur"].is_string()) {
            Some(p) => {
                if let Some((name, base, kind)) = named {
                    c.wish = crate::trade_helper::wish_named(c.poe2, &name);
                    if name != c.name { c.item.clear(); }
                    (c.name, c.base, c.kind) = (name, base, kind);
                }
                if c.name.is_empty() { return; }
                c.state = "bought".into();
                bought = Some((c.clone(), p));
            }
            None => c.state = "not".into(),
        }
        if let Some((c, _)) = &bought {
            let c = c.clone();
            said_yes(b, &c, more);
        } else if let Some(a) = b.ask.as_mut() {
            a.keys.retain(|k| *k != key);
            if a.keys.is_empty() { b.ask = None; }
        }
    }
    if let Some((c, paid)) = bought {
        crate::trade_helper::note_seller(&app, c.poe2, &c.account, &c.char_name, "b");
        // A unique can be priced again later on Resell by its name and base.
        let buy = (c.kind == "unique" && !c.base.is_empty()).then(|| json!({ "label": "Buy", "q": { "name": c.name, "type": c.base } }));
        let kind = if c.kind.is_empty() { "rare" } else { c.kind.as_str() };
        let _ = app.emit("trade-bought", json!({ "poe2": c.poe2, "name": c.name, "base": c.base, "art": c.art, "paid": paid, "wish": c.wish,
            "price": c.price, "kind": kind, "buy": buy, "item": c.item }));
    }
    changed(&app, false);
}

/// × on a contact (or "Clear" with no key): forgets it here (the seller's record stays).
#[tauri::command(async)]
pub fn trade_buy_dismiss(app: AppHandle, key: Option<u64>) {
    {
        let mut b = BUY.lock().unwrap();
        let b = &mut *b;
        match key {
            Some(k) => {
                b.contacts.retain(|c| c.key != k);
                if let Some(a) = b.ask.as_mut() { a.keys.retain(|x| *x != k); if a.keys.is_empty() { b.ask = None; } }
            }
            None => { b.contacts.clear(); b.ask = None; }
        }
    }
    changed(&app, false);
}

/// "Next cheapest": the trade page the listing came from, scrolled to the next listing down that isn't from this
/// seller, a seller you ignore, or one who doesn't answer.
#[tauri::command(async)]
pub fn trade_buy_next(app: AppHandle, key: u64) -> Result<(), String> {
    let c = BUY.lock().unwrap().contacts.iter().find(|c| c.key == key).cloned().ok_or("That whisper is gone")?;
    if c.url.is_empty() && c.tab.is_none() { return Err("This one wasn't from Lodestone's trade page".into()); }
    let id = serde_json::to_string(&c.id).map_err(|e| e.to_string())?;
    let acc = serde_json::to_string(&c.account).map_err(|e| e.to_string())?;
    std::thread::spawn(move || crate::trade_helper::open_and_run(&app, c.tab, c.url, &format!("window.__lodestone ? window.__lodestone.next({id}, {acc}) : false")));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fresh() -> Buying { Buying { contacts: Vec::new(), ask: None, next: 1, buyers: Vec::new(), buyer_here: 0, places: Default::default(), here: String::new(), came: 0 } }
    fn whisper(key: u64, ch: &str, at: i64) -> Contact {
        Contact { key, poe2: true, name: format!("Item {key}"), char_name: ch.into(), account: format!("{ch}#1"), how: "whisper".into(), state: "waiting".into(), at, ..Default::default() }
    }
    fn reply(from: &str, m: &str, away: bool) -> BuySignal { BuySignal::Reply { from: from.into(), message: m.into(), away } }

    #[test]
    fn two_of_the_same_from_two_shops_are_both_asked() {
        let shop = |key: u64| Contact { name: "Redbeak".into(), how: "travel".into(), state: "back".into(), ..whisper(key, "", 1000) };
        let mut b = fresh();
        let mut other = whisper(3, "Seller", 1000);
        other.name = "Redbeak".into();
        b.contacts = vec![shop(2), shop(1), other];
        ask(&mut b, vec![1], "back", 1010);
        ask(&mut b, vec![2], "back", 1020);
        let c = b.contacts[1].clone();
        b.contacts[1].state = "bought".into();
        said_yes(&mut b, &c, false);
        assert_eq!(b.ask.as_ref().map(|a| a.keys.clone()), Some(vec![2]), "the second Redbeak is still asked");
        assert_eq!(b.contacts.iter().map(|c| c.key).collect::<Vec<_>>(), vec![2, 1], "the seller only whispered goes");
        let c = b.contacts[0].clone();
        b.contacts[0].state = "bought".into();
        said_yes(&mut b, &c, false);
        assert!(b.ask.is_none());
        // One trade window: which whisper was it? Yes to one answers it.
        let mut b = fresh();
        b.contacts = vec![whisper(1, "A", 1000), whisper(2, "B", 1000)];
        ask(&mut b, vec![1, 2], "trade", 1010);
        let c = b.contacts[0].clone();
        said_yes(&mut b, &c, false);
        assert!(b.ask.is_none() && b.contacts.len() == 2);
    }

    #[test]
    fn follows_a_whisper_through_the_log() {
        let mut b = fresh();
        b.contacts = vec![whisper(1, "Quick", 1000), whisper(2, "Slow", 1000), whisper(3, "Away", 1000), whisper(4, "Gone", 1000)];
        let s = apply(&mut b, true, &reply("Quick", "sure, sending invite", false), 1010);
        assert_eq!((b.contacts[0].state.as_str(), b.contacts[0].reply.as_str()), ("answered", "sure, sending invite"));
        assert_eq!(s.notes, vec![("Quick#1".to_string(), "Quick".to_string(), "a")]);
        apply(&mut b, true, &reply("Away", "This player is AFK.", true), 1011);
        assert_eq!(b.contacts[2].state, "afk");
        apply(&mut b, true, &BuySignal::NotOnline("Gone".into()), 1012);
        assert_eq!(b.contacts[3].state, "offline");
        // A PoE 1 line doesn't touch PoE 2 whispers.
        apply(&mut b, false, &reply("Slow", "hi", false), 1013);
        assert_eq!(b.contacts[1].state, "waiting");
        // Two minutes: no answer from Slow (noted), the others keep what they had.
        let s = timers(&mut b, 1000 + WAIT, false);
        assert_eq!(b.contacts[1].state, "silent");
        assert_eq!(s.notes, vec![("Slow#1".to_string(), "Slow".to_string(), "poe2")]);
        // Slow answers late: answered, and the "didn't answer" taken back.
        let s = apply(&mut b, true, &reply("Slow", "still there?", false), 1200);
        assert_eq!(b.contacts[1].state, "answered");
        assert!(s.notes.iter().any(|n| n.2 == "-s") && s.notes.iter().any(|n| n.2 == "a"));
        // Quick comes into your area, the trade goes through: "Bought it?" asks about Quick first.
        apply(&mut b, true, &BuySignal::Joined("Quick".into()), 1300);
        assert_eq!(b.contacts[0].state, "met");
        apply(&mut b, true, &BuySignal::TradeAccepted, 1310);
        let ask = b.ask.clone().expect("asks");
        assert_eq!((ask.why.as_str(), ask.keys[0]), ("trade", 1));
        assert!(!ask.keys.contains(&4), "not the seller who isn't online");
    }

    #[test]
    fn a_sale_is_not_a_purchase() {
        let mut b = fresh();
        b.contacts = vec![whisper(1, "Seller", 1000)];
        // Someone whispers you to buy, comes to your hideout, the trade goes through: you sold it.
        apply(&mut b, true, &reply("Buyer", "Hi, I would like to buy your Chaos Orb listed for 1 exalted in Standard", false), 1010);
        apply(&mut b, true, &BuySignal::Joined("Buyer".into()), 1020);
        apply(&mut b, true, &BuySignal::TradeAccepted, 1030);
        assert!(b.ask.is_none());
        assert_eq!(b.contacts[0].state, "waiting");
    }

    #[test]
    fn a_fast_load_beats_the_page() {
        let mut b = fresh();
        let go = |b: &mut Buying, p: &str, t: i64| apply(b, true, &BuySignal::Scene(p.into()), t);
        for i in 0..4 { go(&mut b, "The Sovereign Hideout", 900 + i); }
        // In the shop a second before the page says so.
        go(&mut b, "Shoreline Hideout", 1000);
        assert!(already_there(&b, 1001));
        assert!(!already_there(&b, 1010), "been there a while: this is a new trip");
        // Just home from one shop, off to the next: not there yet.
        go(&mut b, "The Sovereign Hideout", 1100);
        assert!(!already_there(&b, 1101));
        // The shop missed altogether: coming home asks.
        let mut t = whisper(7, "Shop", 1100);
        t.how = "travel".into();
        t.state = "going".into();
        b.contacts = vec![t];
        let s = go(&mut b, "The Sovereign Hideout", 1130);
        assert_eq!(b.contacts[0].state, "back");
        assert!(s.show && b.ask.is_some());
        // As many visits to a popular shop hideout as to yours: yours isn't known.
        let mut b = fresh();
        for i in 0..3 { go(&mut b, "Shoreline Hideout", 900 + i); go(&mut b, "The Sovereign Hideout", 910 + i); }
        assert_eq!(home(&b), None);
    }

    /// 23 Dec: bought from the game's own trade browser. The log only shows someone else's hideout.
    #[test]
    fn a_shop_from_the_games_own_browser_asks_too() {
        let mut b = fresh();
        let go = |b: &mut Buying, p: &str, t: i64| apply(b, true, &BuySignal::Scene(p.into()), t);
        for i in 0..4 { go(&mut b, "The Sovereign Hideout", 900 + i); }
        assert!(b.contacts.is_empty());
        let s = go(&mut b, "Canal Hideout", 1000);
        assert_eq!((b.contacts[0].how.as_str(), b.contacts[0].state.as_str(), s.show), ("visit", "there", false));
        assert!(!timers(&mut b, 1001, true).show, "nothing pops up while you shop");
        let s = go(&mut b, "The Sovereign Hideout", 1030);
        assert!(s.show && b.ask.is_some());
        // Straight out again: no question.
        let mut b2 = fresh();
        for i in 0..4 { go(&mut b2, "The Sovereign Hideout", 900 + i); }
        go(&mut b2, "Canal Hideout", 1000);
        assert!(!go(&mut b2, "The Sovereign Hideout", 1003).show);
        // The editor restarted while you were in the shop, and you're home by the time it's back.
        let mut b3 = fresh();
        for i in 0..4 { go(&mut b3, "The Sovereign Hideout", 900 + i); }
        let mut t = whisper(7, "Shop", 1000);
        t.how = "travel".into();
        t.state = "there".into();
        b3.contacts = serde_json::from_value(serde_json::to_value(vec![t]).unwrap()).unwrap();
        assert!(home_since(&mut b3, 1100));
        assert_eq!(b3.ask.unwrap().keys, vec![7]);
    }

    #[test]
    fn travel_asks_when_you_come_back() {
        let mut b = fresh();
        // Your own hideout, seen often.
        for i in 0..4 { apply(&mut b, true, &BuySignal::Scene("The Sovereign Hideout".into()), 900 + i); }
        let mut t = whisper(7, "Shop", 1000);
        t.how = "travel".into();
        t.state = "going".into();
        let w = whisper(8, "Other", 1000);
        b.contacts = vec![t, w];
        apply(&mut b, true, &BuySignal::Scene("Canal Hideout".into()), 1005);
        assert_eq!(b.contacts[0].state, "there");
        assert_eq!(b.contacts[1].state, "visiting", "a whisper's seller's hideout");
        let s = apply(&mut b, true, &BuySignal::Scene("The Sovereign Hideout".into()), 1010);
        assert_eq!(b.contacts[0].state, "back");
        assert!(s.show);
        assert_eq!(b.ask.as_ref().map(|a| (a.why.as_str(), a.keys.clone())), Some(("back", vec![7])));
        // Going home doesn't make a whisper "visiting".
        let mut b = fresh();
        for i in 0..4 { apply(&mut b, true, &BuySignal::Scene("The Sovereign Hideout".into()), 900 + i); }
        b.contacts = vec![whisper(1, "X", 1000)];
        apply(&mut b, true, &BuySignal::Scene("The Sovereign Hideout".into()), 1005);
        assert_eq!(b.contacts[0].state, "waiting");
    }

    #[test]
    fn old_contacts_go_but_not_while_asked_about() {
        let mut b = fresh();
        b.contacts = vec![whisper(1, "A", 0), whisper(2, "B", 0)];
        b.ask = Some(Ask { keys: vec![2], why: "trade".into(), at: KEEP });
        timers(&mut b, KEEP + 1, false);
        assert_eq!(b.contacts.iter().map(|c| c.key).collect::<Vec<_>>(), vec![2]);
    }

    /// His own log, replayed: what the helper would have said about each buy whisper. Run by hand:
    /// `BUY_LOG="C:\Steam\steamapps\common\Path of Exile\logs\Client.txt" cargo test -p poe-filter-editor --lib replay_his_log -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn replay_his_log() {
        let Ok(path) = std::env::var("BUY_LOG") else { return };
        let since = std::env::var("BUY_SINCE").unwrap_or_else(|_| "2026/11/01".into());
        let text = String::from_utf8_lossy(&std::fs::read(path).unwrap()).to_string();
        let mut b = fresh();
        let secs = |l: &str| -> i64 {
            let d = l.get(..19).unwrap_or("");
            let n = |r: std::ops::Range<usize>| d.get(r).and_then(|x| x.parse::<i64>().ok()).unwrap_or(0);
            ((n(0..4) * 372 + n(5..7) * 31 + n(8..10)) * 86400) + n(11..13) * 3600 + n(14..16) * 60 + n(17..19)
        };
        for line in text.lines().filter(|l| l.get(..10).is_some_and(|d| d >= since.as_str())) {
            let t = secs(line);
            let st = timers(&mut b, t, false);
            for n in st.notes { println!("{}  {} didn't answer in 2 minutes", &line[..19], n.1); }
            let Some(sig) = buy_signal(line) else { continue };
            if let BuySignal::Sent(w) = &sig {
                if w.item.is_none() { continue; }
                let mut c = of_whisper(true, w);
                c.at = t;
                c.key = b.next;
                b.next += 1;
                b.contacts.retain(|x| !x.char_name.eq_ignore_ascii_case(&c.char_name));
                println!("{}  whispered {} for {} ({})", &line[..19], c.char_name, c.name, c.price);
                b.contacts.insert(0, c);
                continue;
            }
            let before = b.ask.is_some();
            let st = apply(&mut b, true, &sig, t);
            for n in &st.notes { println!("{}  {} {}", &line[..19], n.1, if n.2 == "a" { "answered" } else { "answered late" }); }
            if let (false, Some(a)) = (before, &b.ask) {
                let names: Vec<String> = a.keys.iter().filter_map(|k| b.contacts.iter().find(|c| c.key == *k)).map(|c| format!("{} from {} [{}]", c.name, c.char_name, c.state)).collect();
                println!("{}  BOUGHT IT? ({}) {}", &line[..19], a.why, names.join(" | "));
                // As if he answered: the first one.
                let k = a.keys[0];
                b.contacts.retain(|c| c.key != k);
                b.ask = None;
            }
        }
    }

    #[test]
    fn a_purchase_keeps_its_rolls_and_ranges() {
        let it = json!({ "name": "Goldrim", "typeLine": "Felt Cap", "baseType": "Felt Cap", "rarity": "Unique", "frameType": 3, "ilvl": 20, "explicitMods": [
            { "description": "+34% to all [ElementalResistances|Elemental Resistances]", "mods": [{ "magnitudes": [{ "min": "25", "max": "40" }] }] },
            { "description": "Adds 3 to 6 Fire Damage", "mods": [{ "magnitudes": [{ "min": 2, "max": 4 }, { "min": 6, "max": 6 }] }] },
            { "description": "12% increased Rarity of Items found", "mods": [{ "magnitudes": [{ "min": "30", "max": "50" }] }] } ] });
        let t = ranged_text(&it);
        assert!(t.contains("+34(25-40)% to all Elemental Resistances"), "{t}");
        assert!(t.contains("Adds 3(2-4) to 6 Fire Damage"), "{t}");
        assert!(t.contains("12% increased Rarity"), "a range that doesn't hold it is left out: {t}");
        assert_eq!(with_ranges("+38% to all Elemental Resistances", &[(25.0, 35.0)]).as_deref(), Some("+38(25-35)% to all Elemental Resistances"));
        let s = filter_core::trade::setup(&t, &Default::default()).unwrap();
        assert_eq!((s.item.name.as_deref(), s.item.rarity.as_str()), (Some("Goldrim"), "Unique"));
    }

    #[test]
    fn site_names_lose_their_markup() {
        assert_eq!(plain("<<set:MS>><<set:M>><<set:S>>Gale Stride"), "Gale Stride");
        assert_eq!(plain("Gale Stride"), "Gale Stride");
        assert_eq!(price_words(5.0, "exalted"), "5 exalted");
        assert_eq!(price_words(1.5, "divine"), "1.5 divine");
        assert_eq!(price_words(0.25, "divine"), "0.25 divine");
    }
}
