//! PoE 2 shop tools (23 Dec 2026, he asked, for his hands and wrists). 1: one key (Alt+S). He hovers an item in his bag with
//! a shop tab open; the key puts it in and fills in the number and the orb. It never presses List Item: he does.
//! 2: a small window (Alt+P) that drops every price in the open shop tab by a percentage, after showing him the list.
//! 3: the same window puts what's on Resell from his bag into the open shop tab, at the prices he saw.
//!
//! Everything goes by what is on screen: the "Set Item Price" box is found by its words, the orb is picked by reading
//! the open list, and what ended up in the box is read back. It stops at once when he presses Escape, moves the mouse or
//! leaves the game. Sizes are from his 3840x2160 pictures of 23 Dec and scale with the height of the game.

use super::*;
use serde::Deserialize;
// Click randomness for grid tiles; see jitter.rs to tune it.
#[cfg(windows)]
use crate::jitter;

/// From the middle of the box's title, in pixels at 2160 high. The row with the number, the orb and List Item is this far
/// down for a small item only: the box is taller for a tall one (589 for a body armour, his pictures of 23 Dec 18:19), so
/// the row is found on screen each time (`PriceBox::row`) and these heights count from it.
const NUMBER: (f32, f32) = (-402.0, 475.0);
const ORB: (f32, f32) = (-84.0, 475.0);
const LIST_ITEM: (f32, f32) = (318.0, 475.0);
const CLOSE: (f32, f32) = (465.0, 4.0);
/// Where the orb names start, in the box and in its open list.
const ORB_LEFT: f32 = -273.0;
/// The part of the screen that is read: this far either side of the middle, and these heights.
const HALF: f32 = 480.0;
const TOP: f32 = 640.0;
const BOTTOM: f32 = 2140.0;

type Line = (String, [f32; 4]);

/// The price box as read off the screen, in screen pixels.
#[derive(Debug, Clone, PartialEq)]
pub struct PriceBox {
    /// The middle of its title.
    at: (f32, f32),
    /// The item in it ("Prospero's Coin"; a rare's name and base).
    name: String,
    /// The orb it is set to ("Exalted Orb").
    orb: String,
    /// The open list's orbs: name and height on screen.
    list: Vec<(String, f32)>,
    /// How far the number, the orb and List Item are below the title (at 2160 high).
    row: f32,
}

/// The price box in these lines (None when it isn't open). `s`: the game's height / 2160.
/// `known`: that row, from an earlier look at this same box, for when it can't be read now.
fn find_box(lines: &[Line], s: f32, known: Option<f32>) -> Option<PriceBox> {
    let mid = |b: &[f32; 4]| (b[0] + b[2] / 2.0, b[1] + b[3] / 2.0);
    let word = |t: &str| t.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect::<String>();
    let at = lines.iter().find(|(t, _)| word(t) == "setitemprice").map(|(_, b)| mid(b))?;
    let below = |b: &[f32; 4]| (mid(b).1 - at.1) / s;
    let mut names: Vec<&Line> = lines.iter().filter(|(_, b)| (175.0..262.0).contains(&below(b)) && ((mid(b).0 - at.0) / s).abs() < 60.0).collect();
    names.sort_by(|a, b| a.1[1].total_cmp(&b.1[1]));
    // An orb's name starts at the same place in the box and the list, so half a name ("Chaos Orb" of "Greater Chaos
    // Orb") never counts as the whole.
    let orbs: Vec<(String, f32)> = lines.iter().filter_map(|(t, b)| {
        let left = (b[0] - at.0) / s;
        if (left - ORB_LEFT).abs() < 14.0 { return Some((t.trim().to_string(), mid(b).1)); }
        // Read as one with the number before it, from inside the number's own box (26 Dec 2026, his Agnar: "IO Divine Orb"
        // for a 10 next to Divine Orb. It was picked each time, but not known, so it went on picking it).
        ((left - NUMBER.0).abs() < 58.0).then(|| Some((after_number(t)?, mid(b).1))).flatten()
    }).collect();
    // Down where List Item is; else where the first orb's name is (the closed box is above its list).
    let deep = |b: &[f32; 4]| Some(below(b)).filter(|d| (400.0..900.0).contains(d));
    let row = lines.iter().filter(|(t, b)| same_orb(t, "LIST ITEM") && ((mid(b).0 - at.0) / s - LIST_ITEM.0).abs() < 60.0).find_map(|(_, b)| deep(b))
        .or(known)
        .or_else(|| orbs.iter().filter(|(t, _)| t.to_lowercase().contains("orb")).map(|(_, y)| (y - at.1) / s).filter(|d| (400.0..900.0).contains(d)).min_by(f32::total_cmp))?;
    let orb = orbs.iter().find(|(_, y)| ((y - at.1) / s - row).abs() < 24.0).map(|o| o.0.clone()).unwrap_or_default();
    let list = orbs.into_iter().filter(|(_, y)| (y - at.1) / s > row + 34.0).collect();
    Some(PriceBox { at, name: names.iter().map(|l| l.0.trim()).collect::<Vec<_>>().join(" "), orb, list, row })
}

/// "IO Divine Orb" -> "Divine Orb": what's after the number in a line that starts with one. None when it doesn't.
fn after_number(t: &str) -> Option<String> {
    let num = |w: &&str| w.chars().all(|c| c.is_ascii_digit() || "OoIilSBZ|.,[]".contains(c));
    let words: Vec<&str> = t.split_whitespace().collect();
    let n = words.iter().take_while(|w| num(w)).count();
    (n > 0 && n < words.len()).then(|| words[n..].join(" "))
}

/// "divine" -> the name in the game's list.
fn orb_name(cur: &str) -> Option<&'static str> {
    match cur { "exalted" => Some("Exalted Orb"), "chaos" => Some("Chaos Orb"), "divine" => Some("Divine Orb"), _ => None }
}

/// The same orb, give or take how the reader writes it ("chaos 0rb"). Never "Greater Chaos Orb" for "Chaos Orb".
fn same_orb(read: &str, orb: &str) -> bool {
    let p = |t: &str| t.to_lowercase().replace('0', "o").chars().filter(|c| c.is_alphanumeric()).collect::<Vec<_>>();
    let (a, b) = (p(read), p(orb));
    a.len() == b.len() && a.iter().zip(&b).filter(|(x, y)| x != y).count() <= 1
}

/// His Agnar's box, as it was read three times on 26 Dec 2026: the number and the orb as one line.
#[test]
fn an_orb_read_together_with_its_number() {
    let l = |t: &str, x: f32, y: f32, w: f32| (t.to_string(), [x, y, w, 30.0]);
    let with = |row: Line| find_box(&[l("SET ITEM PRICE", 330.0, 60.0, 298.0), l("Agnar Vampiric Longsword", 247.0, 257.0, 466.0), row, l("LIST ITEM", 722.0, 744.0, 150.0)], 1.0, None).unwrap().orb;
    assert_eq!(with(l("IO Divine Orb", 37.0, 744.0, 350.0)), "Divine Orb");
    assert_eq!(with(l("88 Greater Chaos Orb", 37.0, 744.0, 420.0)), "Greater Chaos Orb");
    assert_eq!(with(l("Divine Orb", 206.0, 744.0, 180.0)), "Divine Orb");
    // Half a name, or something else over there, still isn't an orb.
    assert_eq!(with(l("Greater Chaos Orb", 37.0, 744.0, 420.0)), "");
    assert_eq!(with(l("10", 37.0, 744.0, 30.0)), "");
}

/// The orbs at the top of the list, in its order; a row is 52.6 high.
#[cfg_attr(not(windows), allow(dead_code))]
const ROWS: [&str; 7] = ["Exalted Orb", "Greater Exalted Orb", "Perfect Exalted Orb", "Divine Orb", "Chaos Orb", "Greater Chaos Orb", "Perfect Chaos Orb"];

/// The height of this orb's row in the open list. `guess`: when its name isn't read, from the rows that are.
#[cfg_attr(not(windows), allow(dead_code))]
fn row_of(b: &PriceBox, orb: &str, s: f32, guess: bool) -> Option<f32> {
    if let Some(o) = b.list.iter().find(|o| same_orb(&o.0, orb)) { return Some(o.1); }
    let nth = |t: &str| ROWS.iter().position(|r| same_orb(t, r));
    if !guess || b.list.len() < 3 { return None; }
    let want = nth(orb)? as f32;
    let at: Vec<f32> = b.list.iter().filter_map(|o| Some(o.1 + (want - nth(&o.0)? as f32) * 52.6 * s)).collect();
    // Two rows have to agree.
    let y = *at.first()?;
    // And it has to be in the list, not scrolled out above it.
    (at.len() >= 2 && at.iter().all(|a| (a - y).abs() < 16.0 * s) && y > b.at.1 + (b.row + 34.0) * s).then_some(y)
}

/// The number at the start of a read line. The reader takes a lone 0 or 1 for a letter.
fn number_in(t: &str) -> Option<u32> {
    let first = t.split_whitespace().next()?;
    let d: String = first.chars().filter(|c| !matches!(c, ',' | '.' | '|' | '[' | ']')).map(|c| match c { 'O' | 'o' => '0', 'l' | 'I' | 'i' => '1', 'S' => '5', 'B' => '8', 'Z' => '2', c => c }).collect();
    if !first.chars().any(|c| c.is_ascii_digit()) && first.len() > 2 { return None; }
    d.parse().ok()
}

/// A part of a BGRA picture, made `k` times bigger with smooth edges.
fn bigger(px: &[u8], w: i32, h: i32, k: i32) -> (Vec<u8>, i32, i32) {
    let (bw, bh) = (w * k, h * k);
    let mut out = vec![255u8; (bw * bh * 4) as usize];
    for y in 0..bh {
        let fy = ((y as f32 + 0.5) / k as f32 - 0.5).clamp(0.0, (h - 1) as f32);
        let (y0, ty) = (fy as i32, fy.fract());
        let y1 = (y0 + 1).min(h - 1);
        for x in 0..bw {
            let fx = ((x as f32 + 0.5) / k as f32 - 0.5).clamp(0.0, (w - 1) as f32);
            let (x0, tx) = (fx as i32, fx.fract());
            let x1 = (x0 + 1).min(w - 1);
            for c in 0..3 {
                let p = |x: i32, y: i32| px[((y * w + x) * 4 + c) as usize] as f32;
                let v = (p(x0, y0) * (1.0 - tx) + p(x1, y0) * tx) * (1.0 - ty) + (p(x0, y1) * (1.0 - tx) + p(x1, y1) * tx) * ty;
                out[((y * bw + x) * 4 + c) as usize] = v as u8;
            }
        }
    }
    (out, bw, bh)
}

#[derive(Serialize, Clone)]
struct Ask { id: u32, text: String, name: String, poe2: bool, league: String }

/// The editor's answer: what to ask for it, and where that price comes from.
#[derive(Deserialize, Clone, Debug)]
pub struct Answer { n: Option<u32>, cur: Option<String>, from: Option<String>, error: Option<String> }

static BUSY: AtomicBool = AtomicBool::new(false);
static ASKED: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
static ANSWER: Mutex<Option<(u32, Answer)>> = Mutex::new(None);

#[tauri::command]
pub fn shop_answer(id: u32, answer: Answer) { *ANSWER.lock().unwrap() = Some((id, answer)); }

/// The shop key: fills in the open price box. Says what it did (or why not) in a note over the game.
pub fn price_key(app: AppHandle) {
    thread::spawn(move || {
        if BUSY.swap(true, Ordering::Relaxed) { return; }
        let said = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| fill(&app))).unwrap_or_else(|_| Err("Something went wrong: price this one by hand".into()));
        BUSY.store(false, Ordering::Relaxed);
        key_log(&app, &format!("shop key: {said:?}"));
        match said { Ok(m) => game_note(&app, m, 6), Err(m) => game_note(&app, m, 6) }
    });
}

#[cfg(not(windows))]
fn fill(_app: &AppHandle) -> Result<String, String> { Err("Only on Windows".into()) }

#[cfg(windows)]
fn fill(app: &AppHandle) -> Result<String, String> {
    let (poe2, league) = trade_league(app);
    if !poe2 { return Err("The shop key is for Path of Exile 2".into()); }
    if !game_back_in_front(app) { return Err("Path of Exile isn't in front".into()); }
    fill_box(&Game::new(app), league)
}

#[cfg(windows)]
fn fill_box(w: &dyn World, league: String) -> Result<String, String> {
    let mut hand = Hand::new(w)?;
    // His own Alt (of Alt+S) has to be up: Alt+click and Alt+typing do other things.
    hand.keys_up()?;
    let mut open = hand.look()?;
    let mut text = String::new();
    if open.is_none() {
        // Hovering it in the bag: the game copies it there (it doesn't in the price box: 0 letters, 23 Dec).
        text = hand.copy_here()?;
        if text.is_empty() {
            // The box may be open under the item's own tooltip (his picture of 12:17): look again from beside it.
            hand.go((hand.rect.0 + hand.rect.2 / 2, hand.rect.1 + (905.0 * hand.s) as i32))?;
            hand.wait_game(150)?;
            open = hand.look()?;
            if open.is_none() { return Err("Open your shop tab, hover an item in your bag and press the key".into()); }
        }
    }
    let name = open.as_ref().map(|b| b.name.clone()).unwrap_or_default();
    w.log(&format!("shop key: box has \"{name}\", copied {} letters", text.len()));

    // The editor's window knows Resell and the last price checks, and asks the trade site when neither has it.
    let id = ASKED.fetch_add(1, Ordering::Relaxed) + 1;
    w.ask(Ask { id, text, name: name.clone(), poe2: true, league })?;
    let start = w.now();
    let mut told = false;
    let a = loop {
        if let Some(a) = w.answer(id) { break a; }
        if w.now() - start > Duration::from_secs(25) { return Err("No price came back: try again in a moment".into()); }
        if !told && w.now() - start > Duration::from_millis(500) { told = true; w.note("Looking up the price…".into(), 25); }
        hand.wait(30)?;
    };
    if let Some(e) = a.error { return Err(e); }
    let (n, cur) = (a.n.filter(|n| *n > 0).ok_or("No price found for it")?, a.cur.unwrap_or_default());
    let orb = orb_name(&cur).ok_or("No price found for it")?;
    let from = a.from.map(|f| format!(" ({f})")).unwrap_or_default();

    let b = if open.is_some() {
        let b = hand.look()?.ok_or("The price box closed, so nothing was filled in")?;
        if b.name != name { return Err("Another item is in the box now: press the key again".into()); }
        b
    } else {
        // Into the open shop tab, which asks for the price.
        hand.press_with_ctrl(enigo::Button::Left)?;
        hand.wait_box(1600)?.ok_or_else(|| format!("No price box opened. Is a shop tab open, with room in it? The price is {n} {orb}{from}"))?
    };
    let seen = hand.set_price(&b, n, orb)?;
    hand.keep_picture(&format!("Shop key: filled in {n} {orb}, read back {seen:?}"));
    if let Some(x) = seen.filter(|x| *x != n) { return Err(format!("Check the number: it should be {n} {orb}{from}, the box looks like {x}")); }
    hand.go(hand.spot(&b, LIST_ITEM))?;
    Ok(format!("{n} {orb}{from}. {}Click to list it.", if seen.is_none() { "Couldn't read the number back, so check it. " } else { "" }))
}

/// Ctrl+Alt+C on what's under the mouse, his clipboard put back after. "" when the game copied nothing.
#[cfg(windows)]
fn copy_hovered(app: &AppHandle) -> String {
    let before = app.clipboard().read_text().unwrap_or_default();
    let _ = app.clipboard().write_text(String::new());
    send_ctrl_alt_c();
    let mut text = String::new();
    for _ in 0..10 {
        thread::sleep(Duration::from_millis(30));
        text = app.clipboard().read_text().unwrap_or_default();
        if !text.is_empty() { break; }
    }
    let _ = app.clipboard().write_text(before);
    text
}

// ---------- Reprice a shop tab ----------

/// The merchant tab's grid at 2160 high: left edge, top edge, and its size (12 squares of 105).
const TAB: (f32, f32, f32) = (36.0, 325.0, 1260.0);

/// One item to reprice: where it is, what it asks now and what it should ask.
#[derive(Deserialize, Clone, Debug)]
pub struct Job { id: String, name: String, x: u32, y: u32, w: u32, h: u32, old_n: f64, old_cur: String, n: u32, cur: String }

#[derive(Serialize, Clone)]
struct Step { id: String, state: &'static str, why: String }

#[derive(Serialize)]
pub struct ShopView {
    listed: Option<poe2_listed::Listed>,
    /// Chaos per one.
    divine: Option<f64>,
    exalted: Option<f64>,
    /// The shop tab open in the game, told by which squares are full.
    open: Option<String>,
    poe2: bool,
}

/// What the repricing window shows: everything listed (as last read), the rates and which tab is open.
#[tauri::command(async)]
pub fn shop_view(app: AppHandle) -> ShopView {
    let (poe2, _) = trade_league(&app);
    let rates = currency_rates(&app);
    let listed = poe2_listed::poe2_listed_get(app);
    let open = listed.as_ref().and_then(|l| open_tab(&l.items));
    ShopView { listed, divine: rates.get("divine").copied(), exalted: rates.get("exalted").copied(), open, poe2 }
}

/// How many squares a side: a tab with something past the twelfth is a big one.
fn side(items: &[&poe2_listed::ListedItem]) -> u32 { if items.iter().any(|i| i.x + i.w > 12 || i.y + i.h > 12) { 24 } else { 12 } }

/// The middle of an item on screen.
fn middle(rect: (i32, i32, i32, i32), side: u32, x: u32, y: u32, w: u32, h: u32) -> (i32, i32) {
    let s = rect.3 as f32 / 2160.0;
    let c = TAB.2 / side as f32;
    (rect.0 + ((TAB.0 + (x as f32 + w as f32 / 2.0) * c) * s).round() as i32, rect.1 + ((TAB.1 + (y as f32 + h as f32 / 2.0) * c) * s).round() as i32)
}

/// Two spots in each square (top right and bottom left corners, clear of stack numbers), like his auto-clicker.
fn corners(rect: (i32, i32, i32, i32), side: u32) -> Vec<(i32, i32)> {
    let s = rect.3 as f32 / 2160.0;
    let c = TAB.2 / side as f32;
    let at = |x: f32, y: f32| (rect.0 + ((TAB.0 + x * c) * s).round() as i32, rect.1 + ((TAB.1 + y * c) * s).round() as i32);
    (0..side * side).flat_map(|i| { let (x, y) = ((i % side) as f32, (i / side) as f32); [at(x + 0.9, y + 0.1), at(x + 0.1, y + 0.9)] }).collect()
}

/// Which squares have something in them, from the colours at `corners`: an empty one is dark grey.
fn full_squares(colours: &[[u8; 3]]) -> Vec<bool> {
    let empty = |c: &[u8; 3]| c.iter().all(|v| *v < 0x24) && c[0].abs_diff(c[2]) < 0x0C && c[0].abs_diff(c[1]) < 0x0C;
    colours.chunks(2).map(|c| !c.iter().all(empty)).collect()
}

/// How alike a tab's listings and the squares on screen are, 0 to 1.
fn likeness(items: &[&poe2_listed::ListedItem], side: u32, full: &[bool]) -> f32 {
    let mut want = vec![false; (side * side) as usize];
    for i in items { for y in i.y..i.y + i.h { for x in i.x..i.x + i.w { if x < side && y < side { want[(y * side + x) as usize] = true; } } } }
    let both = want.iter().zip(full).filter(|(a, b)| **a && **b).count();
    let any = want.iter().zip(full).filter(|(a, b)| **a || **b).count();
    if any == 0 { 0.0 } else { both as f32 / any as f32 }
}

/// The best fitting tab, when it fits well and no other comes near.
fn best_tab(items: &[poe2_listed::ListedItem], full: &dyn Fn(u32) -> Option<Vec<bool>>) -> Option<String> {
    let mut tabs: std::collections::BTreeMap<&str, Vec<&poe2_listed::ListedItem>> = Default::default();
    for i in items { tabs.entry(&i.tab).or_default().push(i); }
    let mut fits: Vec<(f32, &str)> = tabs.into_iter().filter_map(|(t, v)| { let n = side(&v); Some((likeness(&v, n, &full(n)?), t)) }).collect();
    fits.sort_by(|a, b| b.0.total_cmp(&a.0));
    let best = fits.first()?;
    (best.0 >= 0.7 && fits.get(1).is_none_or(|x| best.0 - x.0 >= 0.1)).then(|| best.1.to_string())
}

fn seen_squares(side: u32) -> Option<Vec<bool>> {
    let rect = game_client_rect()?;
    screen::sample_points(&corners(rect, side)).ok().map(|c| full_squares(&c))
}

fn open_tab(items: &[poe2_listed::ListedItem]) -> Option<String> { best_tab(items, &seen_squares) }

/// Same item? The box shows a coin without its skill, and the reader can miss a letter.
fn same_name(listed: &str, shown: &str) -> bool {
    let p = |t: &str| t.to_lowercase().chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>();
    let (a, b) = (p(listed), p(shown));
    if b.len() < 4 || a.is_empty() { return false; }
    if a.contains(&b) || b.contains(&a) { return true; }
    if a.len().abs_diff(b.len()) > 2 { return false; }
    a.chars().zip(b.chars()).filter(|(x, y)| x != y).count() <= 2
}

/// Reprices these, one after another. `one`: only the first, filled in and left for him to confirm.
#[tauri::command]
pub fn shop_reprice(app: AppHandle, jobs: Vec<Job>, big: bool, one: bool) -> Result<(), String> {
    if jobs.is_empty() { return Err("Nothing is ticked".into()); }
    poe2_listed::forget(&app, &jobs.iter().map(|j| j.id.as_str()).collect::<Vec<_>>());
    away(app, "reprice", one, move |app| reprice(&Game::new(app), &jobs, big, one))
}

/// Does `f` with the window out of the way (it would cover the shop and what is read off the screen), then says how it
/// went. `stay`: the window stays away, for him to click in the game.
fn away(app: AppHandle, what: &'static str, stay: bool, f: impl FnOnce(&AppHandle) -> Result<String, String> + Send + 'static) -> Result<(), String> {
    if BUSY.swap(true, Ordering::Relaxed) { return Err("It's already busy".into()); }
    thread::spawn(move || {
        let w = app.get_webview_window("shoptab");
        if let Some(w) = &w { let _ = w.hide(); }
        let said = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| f(&app))).unwrap_or_else(|_| Err("Something went wrong, so it stopped".into()));
        BUSY.store(false, Ordering::Relaxed);
        key_log(&app, &format!("{what}: {said:?}"));
        let text = match said { Ok(m) | Err(m) => m };
        game_note(&app, text.clone(), 6);
        let _ = app.emit_to("shoptab", "shop-done", text);
        if !stay { if let Some(w) = &w { win_place::show_over_game(&app, w); } }
    });
    Ok(())
}

#[cfg(not(windows))]
fn reprice(_w: &Game, _jobs: &[Job], _big: bool, _one: bool) -> Result<String, String> { Err("Only on Windows".into()) }

#[cfg(windows)]
fn reprice(w: &dyn World, jobs: &[Job], big: bool, one: bool) -> Result<String, String> {
    let mut hand = Hand::in_game(w)?;
    let side = if big { 24 } else { 12 };
    let full = tab_squares(&mut hand, jobs, side)?;
    let there = |j: &Job| full.get((j.y * side + j.x) as usize).copied().unwrap_or(false);

    let (mut done, mut skipped, mut in_a_row) = (0, 0, 0);
    let step = |j: &Job, state, why: &str| { w.step(Step { id: j.id.clone(), state, why: why.into() }); w.log(&format!("reprice {},{} {state} {why}", j.x, j.y)); };
    for (i, j) in jobs.iter().enumerate() {
        let count = |m: String| format!("{m} {done} changed{}.", if skipped > 0 { format!(", {skipped} skipped") } else { String::new() });
        if in_a_row > 0 { if let Some(b) = hand.look()? { hand.close(&b)?; } }
        let r = one_item(&mut hand, j, side, there(j), one);
        match r {
            Ok(Done::Changed) => { done += 1; in_a_row = 0; step(j, "done", ""); }
            Ok(Done::Waiting(m)) => { step(j, "wait", ""); return Ok(m); }
            Ok(Done::Skipped(why)) => {
                skipped += 1; in_a_row += 1;
                step(j, "skip", &why);
                if one { return Err(why); }
                // The same trouble again and again isn't about one item.
                if in_a_row >= 3 { return Err(format!("Stopped, three in a row didn't work: {why}. {done} changed.")); }
            }
            Err(why) => { step(j, "stop", &why); return Err(count(format!("{why}."))); }
        }
        if i % 3 == 0 { w.note(format!("Repricing: {} of {}. Escape or a big mouse move stops it.", i + 1, jobs.len()), 20); }
    }
    Ok(format!("Finished: {done} changed{}.", if skipped > 0 { format!(", {skipped} skipped") } else { String::new() }))
}

/// Which of the tab's squares are full, when it is the tab these are in.
#[cfg(windows)]
fn tab_squares(hand: &mut Hand, jobs: &[Job], side: u32) -> Result<Vec<bool>, String> {
    // Off the shop first, so no tooltip hides a square.
    hand.go((hand.rect.0 + hand.rect.2 / 2, hand.rect.1 + (560.0 * hand.s) as i32))?;
    hand.wait_game(200)?;
    if hand.look()?.is_some() { return Err("Close the price box first".into()); }
    let full = full_squares(&hand.w.colours(&corners(hand.rect, side))?);
    let found = jobs.iter().filter(|j| full.get((j.y * side + j.x) as usize) == Some(&true)).count();
    if found * 10 < jobs.len() * 8 { return Err("That shop tab isn't open in the game, or a lot has sold: open it, then press Read my shop again".into()); }
    Ok(full)
}

// ---------- His way: out, and back in ----------

/// His own way of repricing, as in his video (23 Dec): Ctrl held down once while the mouse goes over them all, out into
/// the bag; the price set on the first; Ctrl held down once more while the rest are right-clicked back in at that price.
/// One price at a time, so it never matters which of them is which. `one`: only the first, and he clicks List Item.
#[tauri::command]
pub fn shop_relist(app: AppHandle, mut jobs: Vec<Job>, big: bool, one: bool) -> Result<(), String> {
    if jobs.is_empty() { return Err("Nothing is ticked".into()); }
    jobs.sort_by(|a, b| (&a.cur, a.n).cmp(&(&b.cur, b.n)));
    poe2_listed::forget(&app, &jobs.iter().map(|j| j.id.as_str()).collect::<Vec<_>>());
    away(app, "relist", one, move |app| relist(&Game::new(app), &jobs, big, one))
}

#[cfg(not(windows))]
fn relist(_w: &Game, _jobs: &[Job], _big: bool, _one: bool) -> Result<String, String> { Err("Only on Windows".into()) }

#[cfg(windows)]
fn relist(w: &dyn World, jobs: &[Job], big: bool, one: bool) -> Result<String, String> {
    let mut hand = Hand::in_game(w)?;
    let side = if big { 24 } else { 12 };
    let mut full = tab_squares(&mut hand, jobs, side)?;
    let sq = |j: &Job| (j.y * side + j.x) as usize;
    let step = |j: &Job, state, why: &str| { w.step(Step { id: j.id.clone(), state, why: why.into() }); w.log(&format!("relist {},{} {state} {why}", j.x, j.y)); };
    let (mut done, mut skipped) = (0, 0);
    let mut last: Option<(u32, String)> = None;
    // Each with how often it wouldn't come out.
    let mut todo: std::collections::VecDeque<(&Job, u32)> = jobs.iter().take(if one { 1 } else { jobs.len() }).map(|j| (j, 0)).collect();
    // This round: the bag before it, and what was clicked out (all of it once `sure`).
    let (mut before, mut out, mut sure): (Vec<bool>, Vec<&Job>, bool) = (vec![], vec![], false);
    let r = (|| -> Result<Option<String>, String> {
        while let Some(&(first, _)) = todo.front() {
            hand.park()?;
            before = full_squares(&w.colours(&bag_corners(hand.rect))?);
            let mut free = before.iter().filter(|f| !**f).count();
            if free == 0 { return Err("No room in your bag, or it isn't open. Open your inventory and make some room".into()); }
            // The same price, as many as there is room for.
            let mut round: Vec<(&Job, u32)> = vec![];
            while let Some(&(j, tries)) = todo.front() {
                if (j.n, &j.cur) != (first.n, &first.cur) { break; }
                if full.get(sq(j)) != Some(&true) { todo.pop_front(); skipped += 1; step(j, "skip", "it isn't there any more (sold?)"); continue; }
                let size = (j.w * j.h) as usize;
                if size > free { break; }
                free -= size;
                round.push((j, tries));
                todo.pop_front();
            }
            if round.is_empty() {
                match todo.front() { Some(&(j, _)) if (j.n, &j.cur) == (first.n, &first.cur) => return Err(format!("No room in your bag for {}", j.name)), _ => continue }
            }
            w.note(format!("Taking out {}: {} to go. Escape or a big mouse move stops it.", round.len(), todo.len()), 30);
            (out, sure) = (round.iter().map(|r| r.0).collect(), false);
            let (now, cells) = take_out(&mut hand, &out, side, &before)?;
            full = now;
            // Stayed in the shop: once more in the next round (a big one may not have fitted), else left alone.
            for (j, tries) in round.iter().rev().filter(|r| full[sq(r.0)]) {
                if *tries == 0 && j.w * j.h > 1 && !cells.is_empty() { todo.push_front((j, 1)); }
                else { skipped += 1; step(j, "skip", "it didn't come out (still locked?)"); }
            }
            out.retain(|j| !full[sq(j)]);
            sure = true;
            if out.is_empty() { continue; }
            w.note(format!("Putting back {} at {} {}. Escape or a big mouse move stops it.", out.len(), first.n, first.cur), 30);
            if let Some(m) = put_back(&mut hand, &out, cells, one, last.as_ref() == Some(&(first.n, first.cur.clone())))? { step(first, "wait", ""); return Ok(Some(m)); }
            last = Some((first.n, first.cur.clone()));
            done += out.len();
            for j in out.drain(..) { step(j, "done", ""); }
        }
        Ok(None)
    })();
    let skips = |n: u32| if n > 0 { format!(", {n} skipped") } else { String::new() };
    match r {
        Ok(Some(m)) => Ok(m),
        Ok(None) => Ok(format!("Finished: {done} changed{}.", skips(skipped))),
        Err(why) => {
            // What's left in the bag, where it can be seen: only squares that were empty before this round.
            let mut bag = String::new();
            if !out.is_empty() {
                w.sleep(250);
                // Stopped while taking out: only some of them had left the shop. Those are told by their empty squares, when
                // that adds up with the bag (25 Dec: all 39 rows said "look in your bag" with 2 in it).
                if !sure && w.in_front() {
                    let look = |at: Vec<(i32, i32)>| w.colours(&at).ok().map(|c| full_squares(&c));
                    if let (Some(tab), Some(now)) = (look(corners(hand.rect, side)), look(bag_corners(hand.rect))) {
                        let gone: Vec<&Job> = out.iter().copied().filter(|j| !tab[sq(j)]).collect();
                        let new = now.iter().zip(&before).filter(|(now, was)| **now && !**was).count();
                        if gone.iter().map(|j| (j.w * j.h) as usize).sum::<usize>() == new { out = gone; }
                    }
                }
                let seen = if w.in_front() { w.colours(&bag_corners(hand.rect)).ok().map(|c| full_squares(&c)) } else { None };
                let left = seen.map(|s| s.iter().zip(&before).filter(|(now, was)| **now && !**was).count());
                bag = match left {
                    Some(n) if n <= out.len() && out.iter().all(|j| j.w * j.h == 1) => {
                        if sure { done += out.len() - n; }
                        match n { 0 => String::new(), 1 => " One is in your bag, not for sale.".into(), n => format!(" {n} are in your bag, not for sale.") }
                    }
                    _ => " Look in your bag: some may be there, not for sale.".into(),
                };
                for j in &out { if bag.is_empty() && sure { step(j, "done", ""); } else { step(j, "stop", "look in your bag: not for sale"); } }
            }
            Err(format!("{why}. {done} changed{}.{bag}", skips(skipped)))
        }
    }
}

/// Ctrl+clicks these out of the shop, Ctrl held all the way (those that stayed are tried again, until two goes in a row move nothing). The tab's squares
/// afterwards, and the bag's squares they landed in. Err when the two don't add up: then nothing in the bag is touched.
#[cfg(windows)]
fn take_out(hand: &mut Hand, jobs: &[&Job], side: u32, before: &[bool]) -> Result<(Vec<bool>, Vec<u32>), String> {
    let mut left: Vec<&Job> = jobs.to_vec();
    let mut seen = (vec![], vec![]);
    let mut stuck = 0;
    while stuck < 2 {
        let cell = TAB.2 / side as f32 * hand.s;
        let spots = left.iter().map(|j| (j.x, j.y, jitter::nudge(middle(hand.rect, side, j.x, j.y, j.w, j.h), cell))).collect();
        hand.sweep(spots, enigo::Button::Left)?;
        hand.park()?;
        let (mut same, mut adds_up) = (0, false);
        for _ in 0..25 {
            hand.wait_game(80)?;
            let tab = full_squares(&hand.w.colours(&corners(hand.rect, side))?);
            let bag = full_squares(&hand.w.colours(&bag_corners(hand.rect))?);
            let cells: Vec<u32> = (0..60u32).filter(|i| bag[*i as usize] && !before[*i as usize]).collect();
            let gone: u32 = jobs.iter().filter(|j| !tab[(j.y * side + j.x) as usize]).map(|j| j.w * j.h).sum();
            adds_up = gone as usize == cells.len();
            let now = (tab, cells);
            same = if now == seen { same + 1 } else { 0 };
            seen = now;
            // All of them out, or nothing has moved for a good while (a slow server: one that lands later would be left in the bag).
            if adds_up && same >= if gone == jobs.iter().map(|j| j.w * j.h).sum::<u32>() { 1 } else { 10 } { break; }
        }
        if !adds_up { return Err("What left the shop isn't what's new in your bag (did one just sell?)".into()); }
        let had = left.len();
        left.retain(|j| seen.0[(j.y * side + j.x) as usize]);
        stuck = if left.len() < had { 0 } else { stuck + 1 };
        if left.is_empty() { break; }
    }
    Ok(seen)
}

/// Puts what is in these squares of the bag in the shop: the price on the first (unless the game's last price is this one
/// already), and the rest with Ctrl held and right clicks. Some(what to say) = he clicks List Item himself.
#[cfg(windows)]
fn put_back(hand: &mut Hand, out: &[&Job], mut cells: Vec<u32>, one: bool, again: bool) -> Result<Option<String>, String> {
    let at = |rect: (i32, i32, i32, i32), c: u32| jitter::nudge(bag_at(rect, (c % 12) as f32 + 0.5, (c / 12) as f32 + 0.5), BAG.2 * rect.3 as f32 / 2160.0);
    let big = out.iter().any(|j| j.w * j.h > 1);
    if !again {
        let c = cells[0];
        hand.go(at(hand.rect, c))?;
        let text = hand.copy_when(|t| out.iter().any(|j| same_name(&j.name, &called(t))))?;
        let name = called(&text);
        if name.is_empty() { return Err(format!("Couldn't read what came out ({}), so it stopped", out[0].name)); }
        let Some(j) = out.iter().find(|j| same_name(&j.name, &name)) else { return Err(format!("\"{name}\" came out where {} should be, so it stopped", out[0].name)); };
        let s = Sell { id: j.id.clone(), name: j.name.clone(), x: c % 12, y: c / 12, text, n: j.n, cur: j.cur.clone(), also: vec![] };
        match sell_one(hand, &s, one, false)? {
            Done::Changed => { cells.remove(0); }
            Done::Waiting(m) => return Ok(Some(m)),
            Done::Skipped(why) => return Err(format!("{}: {why}", j.name)),
        }
        // A big one was in more squares than that (the screen is dark for a moment after the price box).
        if big { cells = hand.still_full(&cells)?; }
    }
    let mut stuck = 0;
    while !cells.is_empty() {
        hand.sweep(cells.iter().map(|c| (c % 12, c / 12, at(hand.rect, *c))).collect(), enigo::Button::Right)?;
        hand.park()?;
        let left = hand.still_full(&cells)?;
        stuck = if left.len() < cells.len() { 0 } else { stuck + 1 };
        if stuck > 1 { return Err("They didn't go into the shop (is the tab full?)".into()); }
        cells = left;
    }
    Ok(None)
}

/// The name in what the game copied, over one or two lines.
#[cfg_attr(not(windows), allow(dead_code))]
fn called(text: &str) -> String {
    text.lines().take_while(|l| !l.starts_with("---")).filter(|l| !l.starts_with("Item Class:") && !l.starts_with("Rarity:")).map(str::trim).collect::<Vec<_>>().join(" ")
}

#[cfg(windows)]
enum Done { Changed, Waiting(String), Skipped(String) }

/// Err = stop everything; Skipped = leave this one and carry on.
#[cfg(windows)]
fn one_item(hand: &mut Hand, j: &Job, side: u32, there: bool, one: bool) -> Result<Done, String> {
    if !there { return Ok(Done::Skipped("it isn't there any more (sold?)".into())); }
    let (orb, old) = (orb_name(&j.cur).ok_or("That orb isn't known")?, orb_name(&j.old_cur));
    hand.click_with(jitter::nudge(middle(hand.rect, side, j.x, j.y, j.w, j.h), TAB.2 / side as f32 * hand.s), enigo::Button::Right)?;
    let Some(mut b) = hand.wait_box(900)? else {
        // Open, with the item's tooltip over its title?
        hand.go((hand.rect.0 + hand.rect.2 / 2, hand.rect.1 + (905.0 * hand.s) as i32))?;
        // Or only slow: a box that comes up later would get the next item's price.
        match hand.wait_box(1100)? {
            Some(b) => return finish(hand, j, b, orb, old, one),
            None => return Ok(Done::Skipped("no price box opened (still on its cooldown?)".into())),
        }
    };
    if b.name.is_empty() {
        hand.go((hand.rect.0 + hand.rect.2 / 2, hand.rect.1 + (905.0 * hand.s) as i32))?;
        hand.wait_game(150)?;
        b = hand.look()?.ok_or("The price box closed")?;
    }
    finish(hand, j, b, orb, old, one)
}

#[cfg(windows)]
fn finish(hand: &mut Hand, j: &Job, b: PriceBox, orb: &str, old: Option<&str>, one: bool) -> Result<Done, String> {
    let b = hand.settled(b, |b, n| same_name(&j.name, &b.name) && old == Some(b.orb.as_str()) && n.map(f64::from) == Some(j.old_n))?;
    if !same_name(&j.name, &b.name) {
        hand.close(&b)?;
        return Ok(Done::Skipped(format!("another item is on that square ({})", b.name)));
    }
    // It has to ask what the trade site says it asks: the new price was worked out from that.
    let was = hand.number(&b);
    if old != Some(b.orb.as_str()) || was.map(f64::from) != Some(j.old_n) {
        hand.keep_picture(&format!("Reprice: expected {} {}, saw {was:?} {}", j.old_n, j.old_cur, b.orb));
        hand.close(&b)?;
        return Ok(Done::Skipped(format!("its price in the game reads {} {}, not {} {}", was.map_or("?".into(), |n| n.to_string()), b.orb, j.old_n, old.unwrap_or(&j.old_cur))));
    }
    let seen = hand.set_price(&b, j.n, orb)?;
    hand.keep_picture(&format!("Reprice: {} {orb}, read back {seen:?}", j.n));
    if seen != Some(j.n) {
        hand.close(&b)?;
        return Err(format!("The new price didn't read back right ({} {orb}), so it wasn't confirmed", j.n));
    }
    if one {
        hand.go(hand.spot(&b, LIST_ITEM))?;
        return Ok(Done::Waiting(format!("{} is set to {} {orb}. Check it, then click to confirm.", b.name, j.n)));
    }
    hand.click(hand.spot(&b, LIST_ITEM))?;
    for _ in 0..12 {
        hand.wait_game(100)?;
        if hand.look()?.is_none() { return Ok(Done::Changed); }
    }
    Err("The price box stayed open after confirming".into())
}

// ---------- Sell from my bag ----------

/// The bag's 12 by 5 squares at 2160 high: how far its right edge is from the game's, its top edge, one square.
const BAG: (f32, f32, f32) = (35.0, 1182.0, 105.0);

/// A place in the bag on screen, in squares from its top left.
fn bag_at(rect: (i32, i32, i32, i32), x: f32, y: f32) -> (i32, i32) {
    let s = rect.3 as f32 / 2160.0;
    (rect.0 + rect.2 - ((BAG.0 + (12.0 - x) * BAG.2) * s).round() as i32, rect.1 + ((BAG.1 + y * BAG.2) * s).round() as i32)
}

/// Two spots in each of the bag's squares, as `corners`.
fn bag_corners(rect: (i32, i32, i32, i32)) -> Vec<(i32, i32)> {
    (0..60).flat_map(|i| { let (x, y) = ((i % 12) as f32, (i / 12) as f32); [bag_at(rect, x + 0.9, y + 0.1), bag_at(rect, x + 0.1, y + 0.9)] }).collect()
}

/// Every name on PoE 2's trade site (league_app keeps it). Empty when it was never fetched.
fn trade_names(app: &AppHandle) -> Vec<String> {
    std::fs::read_to_string(app.state::<AppState>().data_dir.join("poe2_trade_items.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/// What can be sold, and what can't: quest items (his Temple Door Idol and the quest's own Barya, 23 Dec), which the
/// trade site has no name for.
fn sellable(items: Vec<BagItem>, names: &[String]) -> (Vec<BagItem>, Vec<BagItem>) {
    let names: Vec<String> = names.iter().filter(|n| n.len() > 3).map(|n| n.to_lowercase()).collect();
    items.into_iter().partition(|i| {
        let head: Vec<String> = i.text.lines().take_while(|l| !l.starts_with("---")).map(|l| l.trim().to_lowercase()).collect();
        if head.iter().any(|l| l.starts_with("item class: quest") || l.starts_with("rarity: quest")) { return false; }
        let called: Vec<&String> = head.iter().filter(|l| !l.starts_with("item class:") && !l.starts_with("rarity:")).collect();
        names.is_empty() || called.is_empty() || called.iter().any(|l| names.iter().any(|n| l.contains(n.as_str())))
    })
}

/// Something in the bag: its first square and what the game says it is.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct BagItem { id: String, x: u32, y: u32, text: String, cells: Vec<u32> }

/// Squares next to each other with the same words are one item.
fn bag_items(squares: &[String]) -> Vec<BagItem> {
    let mut seen = vec![false; squares.len()];
    let mut out = vec![];
    for i in 0..squares.len() {
        if seen[i] || squares[i].is_empty() { continue; }
        let (mut todo, mut cells) = (vec![i], vec![]);
        seen[i] = true;
        while let Some(j) = todo.pop() {
            cells.push(j as u32);
            let (x, y) = (j % 12, j / 12);
            for n in [(x > 0).then(|| j - 1), (x < 11).then_some(j + 1), (y > 0).then(|| j - 12), (j + 12 < squares.len()).then_some(j + 12)].into_iter().flatten() {
                if !seen[n] && squares[n] == squares[i] { seen[n] = true; todo.push(n); }
            }
        }
        out.push(BagItem { id: format!("bag{i}"), x: (i % 12) as u32, y: (i / 12) as u32, text: squares[i].clone(), cells });
    }
    out
}

/// The PoE 2 trade league, to price the bag's items in.
#[tauri::command]
pub fn shop_league(app: AppHandle) -> String { trade_league(&app).1 }

/// Hovers everything in the bag and sends what it is to the window ("shop-bag").
#[tauri::command]
pub fn shop_bag(app: AppHandle) -> Result<(), String> {
    away(app, "bag", false, |app| {
        let (items, out) = sellable(read_bag(&Game::new(app))?, &trade_names(app));
        for i in &out { key_log(app, &format!("bag: can't be sold: {}", i.text.lines().take(4).collect::<Vec<_>>().join(" | "))); }
        let n = items.len();
        app.emit_to("shoptab", "shop-bag", items).map_err(err)?;
        Ok(format!("Read your bag: {n} {}{}.", if n == 1 { "item" } else { "items" }, if out.is_empty() { String::new() } else { format!(", and {} that can't be sold", out.len()) }))
    })
}

#[cfg(not(windows))]
fn read_bag(_w: &Game) -> Result<Vec<BagItem>, String> { Err("Only on Windows".into()) }

#[cfg(windows)]
fn read_bag(w: &dyn World) -> Result<Vec<BagItem>, String> {
    let mut hand = Hand::in_game(w)?;
    // Off the bag first, so no tooltip hides a square.
    hand.go((hand.rect.0 + hand.rect.2 / 2, hand.rect.1 + (560.0 * hand.s) as i32))?;
    hand.wait_game(200)?;
    let full = full_squares(&w.colours(&bag_corners(hand.rect))?);
    w.note("Looking in your bag. Escape or a big mouse move stops it.".into(), 30);
    let mut squares = vec![String::new(); 60];
    let mut nothing = 0;
    // Down and up the columns: the shortest way round.
    for c in 0..12usize { for r in 0..5usize {
        let i = (if c % 2 == 0 { r } else { 4 - r }) * 12 + c;
        if !full[i] { continue; }
        hand.go(jitter::nudge(bag_at(hand.rect, c as f32 + 0.5, (i / 12) as f32 + 0.5), BAG.2 * hand.s))?;
        squares[i] = hand.copy_when(|t| !t.is_empty())?;
        nothing = if squares[i].is_empty() { nothing + 1 } else { 0 };
        if nothing >= 4 && squares.iter().all(|t| t.is_empty()) { return Err("Couldn't see your bag: open your inventory and try again".into()); }
    } }
    Ok(bag_items(&squares))
}

/// One item to put in the shop: where it is, what it has to say it is, and what to ask.
#[derive(Deserialize, Clone, Debug)]
pub struct Sell { id: String, name: String, x: u32, y: u32, text: String, n: u32, cur: String,
    /// Its other squares: what is still in them once it's listed is another one just like it, and goes in too.
    #[serde(default)] also: Vec<u32> }

/// Puts these in the open shop tab, one after another. `one`: only the first, and he clicks List Item himself.
#[tauri::command]
pub fn shop_sell(app: AppHandle, jobs: Vec<Sell>, one: bool, quick: bool) -> Result<(), String> {
    if jobs.is_empty() { return Err("Nothing is ticked".into()); }
    away(app, "sell", one, move |app| sell(&Game::new(app), &jobs, one, quick))
}

#[cfg(not(windows))]
fn sell(_w: &Game, _jobs: &[Sell], _one: bool, _quick: bool) -> Result<String, String> { Err("Only on Windows".into()) }

#[cfg(windows)]
fn sell(w: &dyn World, jobs: &[Sell], one: bool, quick: bool) -> Result<String, String> {
    let mut hand = Hand::in_game(w)?;
    if hand.look()?.is_some() { return Err("Close the price box first".into()); }
    let (mut done, mut skipped) = (0, 0);
    // The price the game used last, once it was read back and listed: Ctrl+right-click asks that again.
    let mut last: Option<(u32, String)> = None;
    let step = |j: &Sell, state, why: &str| { w.step(Step { id: j.id.clone(), state, why: why.into() }); w.log(&format!("sell {},{} {state} {why}", j.x, j.y)); };
    let mut todo: std::collections::VecDeque<Sell> = jobs.iter().cloned().collect();
    let mut i = 0;
    while let Some(j) = todo.pop_front() {
        let (j, all) = (&j, i + todo.len() + 1);
        if i % 3 == 0 { w.note(format!("Selling: {} of {}. Escape or a big mouse move stops it.", i + 1, all), 30); }
        i += 1;
        let again = quick && last.as_ref().is_some_and(|l| l.0 == j.n && l.1 == j.cur);
        match sell_one(&mut hand, j, one, again) {
            Ok(Done::Changed) => {
                done += 1;
                last = Some((j.n, j.cur.clone()));
                step(j, "done", "");
                if !j.also.is_empty() {
                    let full = full_squares(&w.colours(&bag_corners(hand.rect))?);
                    let mut left: Vec<u32> = j.also.iter().copied().filter(|c| full.get(*c as usize) == Some(&true)).collect();
                    left.sort_unstable();
                    if let Some((&c, rest)) = left.split_first() { todo.push_front(Sell { x: c % 12, y: c / 12, also: rest.to_vec(), ..j.clone() }); }
                }
            }
            Ok(Done::Waiting(m)) => { step(j, "wait", ""); return Ok(m); }
            Ok(Done::Skipped(why)) => { skipped += 1; step(j, "skip", &why); if one { return Err(why); } }
            // Anything else stops it all: the next item could go somewhere it shouldn't.
            Err(why) => { step(j, "stop", &why); return Err(format!("{why}. {done} listed.")); }
        }
    }
    Ok(format!("Finished: {done} listed{}.", if skipped > 0 { format!(", {skipped} skipped") } else { String::new() }))
}

#[cfg(windows)]
fn sell_one(hand: &mut Hand, j: &Sell, one: bool, again: bool) -> Result<Done, String> {
    let orb = orb_name(&j.cur).ok_or("That orb isn't known")?;
    if j.n == 0 || j.x > 11 || j.y > 4 { return Err("That price or place can't be right".into()); }
    hand.go(jitter::nudge(bag_at(hand.rect, j.x as f32 + 0.5, j.y as f32 + 0.5), BAG.2 * hand.s))?;
    let now = hand.copy_when(|t| t == j.text)?;
    if now != j.text { return Ok(Done::Skipped("it isn't in that square any more".into())); }
    if again {
        // His own way (23 Dec): the game lists it at the last price, without asking.
        hand.press_with_ctrl(enigo::Button::Right)?;
        for _ in 0..15 {
            hand.wait_game(80)?;
            if hand.copy_here()?.is_empty() { return Ok(Done::Changed); }
        }
        return Err("It didn't go into the shop (is the tab full?)".into());
    }
    hand.press_with_ctrl(enigo::Button::Left)?;
    let b = hand.wait_box(1600)?.ok_or("No price box opened, so it stopped. Open a shop tab with room in it (it may have gone into an ordinary tab)")?;
    let mut b = hand.settled(b, |b, _| b.name.is_empty() || same_name(&j.name, &b.name))?;
    if b.name.is_empty() {
        // The mouse is still on the item, so its tooltip can lie over the name (28 Dec 2026, his Thunderstep boots).
        hand.go((hand.rect.0 + hand.rect.2 / 2, hand.rect.1 + (905.0 * hand.s) as i32))?;
        hand.wait_game(150)?;
        b = hand.look()?.ok_or("The price box closed, so it stopped")?;
        b = hand.settled(b, |b, _| same_name(&j.name, &b.name))?;
        if b.name.is_empty() { b.name = hand.name_alone(&b)?; }
    }
    if !same_name(&j.name, &b.name) {
        hand.keep_picture(&format!("Sell: the box should say {}, read \"{}\"", j.name, b.name));
        if b.name.is_empty() { return Err(format!("Couldn't read the name in the price box ({}), so nothing was listed. Close the box and try again", j.name)); }
        return Err(format!("The price box shows \"{}\", not {}: check it yourself", b.name, j.name));
    }
    let seen = hand.set_price(&b, j.n, orb)?;
    hand.keep_picture(&format!("Sell: {} {orb}, read back {seen:?}", j.n));
    if seen != Some(j.n) { return Err(format!("The price didn't read back right, so it wasn't listed: it should be {} {orb}", j.n)); }
    if one {
        hand.go(hand.spot(&b, LIST_ITEM))?;
        return Ok(Done::Waiting(format!("{} is set to {} {orb}. Check it, then click to list it.", b.name, j.n)));
    }
    hand.click(hand.spot(&b, LIST_ITEM))?;
    for _ in 0..12 {
        hand.wait_game(100)?;
        if hand.look()?.is_none() { return Ok(Done::Changed); }
    }
    Err("The price box stayed open after List Item".into())
}

/// The mouse and eyes: moves and clicks only while the game is in front and he hasn't taken over.
#[cfg(windows)]
struct Hand<'a> { w: &'a dyn World, rect: (i32, i32, i32, i32), s: f32, last: (i32, i32),
    /// How far our own settle/move pauses are scaled, from his Shop speed slider (lower = faster).
    pace: f32,
    /// The price box seen last: its title's height on screen, and its row.
    seen: std::cell::Cell<Option<(f32, f32)>>,
    /// Nudges of the mouse waited out so far, and the time that took (see `check`).
    nudges: std::cell::Cell<u32>, waited: std::cell::Cell<Duration> }

/// What the hand sees and touches: the real game (`Game`), or the pretend shop the tests use (shop_pretend.rs).
#[cfg(windows)]
trait World {
    /// The game's picture on screen.
    fn rect(&self) -> Option<(i32, i32, i32, i32)>;
    fn in_front(&self) -> bool;
    fn to_front(&self);
    fn now(&self) -> Duration;
    fn sleep(&self, ms: u64);
    /// His "Shop speed" setting (1.0 = normal; higher = faster). Sets how far our own pauses shrink.
    fn shop_speed(&self) -> f32;
    fn mouse(&self) -> (i32, i32);
    fn put_mouse(&self, to: (i32, i32)) -> Result<(), String>;
    /// Escape is down, or was tapped since this was last asked (reading the screen takes a moment).
    fn escape(&self) -> bool;
    fn held(&self, vk: i32) -> bool;
    /// One click where the mouse is.
    fn tap(&self, b: enigo::Button) -> Result<(), String>;
    /// The mouse wheel, this many notches up.
    fn wheel_up(&self, notches: u32) -> Result<(), String>;
    fn ctrl(&self, down: bool) -> Result<(), String>;
    /// Empties the box he would be typing in.
    fn clear(&self) -> Result<(), String>;
    fn type_in(&self, t: &str) -> Result<(), String>;
    /// What the game copies for the item under the mouse ("" = nothing).
    fn copy(&self) -> String;
    fn grab(&self, x: i32, y: i32, w: i32, h: i32) -> Result<screen::Grab, String>;
    fn read(&self, x: i32, y: i32, w: i32, h: i32) -> Result<screen::Grab, String>;
    fn colours(&self, at: &[(i32, i32)]) -> Result<Vec<[u8; 3]>, String>;
    fn ask(&self, a: Ask) -> Result<(), String>;
    fn answer(&self, id: u32) -> Option<Answer>;
    fn log(&self, what: &str);
    fn note(&self, text: String, secs: u64);
    fn step(&self, s: Step);
    fn keep(&self, g: screen::Grab, why: &str);
}

/// The real game.
struct Game<'a> {
    #[cfg_attr(not(windows), allow(dead_code))]
    app: &'a AppHandle,
    /// Holds Ctrl down: enigo lets go of its keys when it's dropped.
    #[cfg(windows)]
    ctrl: std::cell::RefCell<Option<enigo::Enigo>>,
    #[cfg(windows)]
    start: std::time::Instant,
}

impl<'a> Game<'a> {
    #[cfg(windows)]
    fn new(app: &'a AppHandle) -> Self { Self { app, ctrl: Default::default(), start: std::time::Instant::now() } }
    #[cfg(not(windows))]
    fn new(app: &'a AppHandle) -> Self { Self { app } }
}

#[cfg(windows)]
fn fingers() -> Result<enigo::Enigo, String> { enigo::Enigo::new(&enigo::Settings::default()).map_err(err) }

#[cfg(windows)]
impl World for Game<'_> {
    fn rect(&self) -> Option<(i32, i32, i32, i32)> { game_client_rect() }
    fn in_front(&self) -> bool { game_in_front() }
    fn to_front(&self) { focus_game(); }
    fn now(&self) -> Duration { self.start.elapsed() }
    fn sleep(&self, ms: u64) { thread::sleep(Duration::from_millis(ms)); }
    fn shop_speed(&self) -> f32 { self.app.state::<AppState>().store.lock().unwrap().settings.shop_speed }
    fn mouse(&self) -> (i32, i32) {
        let mut p = windows::Win32::Foundation::POINT::default();
        unsafe { let _ = windows::Win32::UI::WindowsAndMessaging::GetCursorPos(&mut p); }
        (p.x, p.y)
    }
    fn put_mouse(&self, to: (i32, i32)) -> Result<(), String> { unsafe { windows::Win32::UI::WindowsAndMessaging::SetCursorPos(to.0, to.1).map_err(err) } }
    fn escape(&self) -> bool { (unsafe { windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(0x1B) }) != 0 }
    fn held(&self, vk: i32) -> bool { key_held(vk) }
    fn tap(&self, b: enigo::Button) -> Result<(), String> {
        use enigo::{Direction, Mouse};
        let mut e = fingers()?;
        e.button(b, Direction::Press).map_err(err)?;
        self.sleep(20);
        e.button(b, Direction::Release).map_err(err)
    }
    fn wheel_up(&self, notches: u32) -> Result<(), String> {
        use enigo::Mouse;
        let mut e = fingers()?;
        for _ in 0..notches { e.scroll(-1, enigo::Axis::Vertical).map_err(err)?; self.sleep(12); }
        Ok(())
    }
    fn ctrl(&self, down: bool) -> Result<(), String> {
        use enigo::{Direction, Key, Keyboard};
        let mut held = self.ctrl.borrow_mut();
        if down {
            let mut e = fingers()?;
            e.key(Key::Control, Direction::Press).map_err(err)?;
            *held = Some(e);
            return Ok(());
        }
        match held.take() { Some(mut e) => e.key(Key::Control, Direction::Release).map_err(err), None => Ok(()) }
    }
    fn clear(&self) -> Result<(), String> {
        use enigo::{Direction, Key, Keyboard};
        let mut e = fingers()?;
        e.key(Key::Control, Direction::Press).map_err(err)?;
        let a = e.key(Key::Unicode('a'), Direction::Click);
        e.key(Key::Control, Direction::Release).map_err(err)?;
        a.map_err(err)?;
        e.key(Key::Backspace, Direction::Click).map_err(err)
    }
    fn type_in(&self, t: &str) -> Result<(), String> { use enigo::Keyboard; fingers()?.text(t).map_err(err) }
    fn copy(&self) -> String { copy_hovered(self.app) }
    fn grab(&self, x: i32, y: i32, w: i32, h: i32) -> Result<screen::Grab, String> { screen::grab(x, y, w, h) }
    fn read(&self, x: i32, y: i32, w: i32, h: i32) -> Result<screen::Grab, String> { screen::grab_and_read(x, y, w, h) }
    fn colours(&self, at: &[(i32, i32)]) -> Result<Vec<[u8; 3]>, String> { screen::sample_points(at) }
    fn ask(&self, a: Ask) -> Result<(), String> {
        *ANSWER.lock().unwrap() = None;
        self.app.emit_to("main", "shop-ask", a).map_err(err)
    }
    fn answer(&self, id: u32) -> Option<Answer> { ANSWER.lock().unwrap().take_if(|x| x.0 == id).map(|x| x.1) }
    fn log(&self, what: &str) { key_log(self.app, what); }
    fn note(&self, text: String, secs: u64) { game_note(self.app, text, secs); }
    fn step(&self, s: Step) { let _ = self.app.emit_to("shoptab", "shop-step", s); }
    fn keep(&self, g: screen::Grab, why: &str) {
        let read = screen::ScreenRead { text: String::new(), colours: None, snapshot: Some((g.px, g.w, g.h, 0, 0, vec![])) };
        let _ = screen::save_snapshot(&self.app.state::<AppState>().data_dir.join("shop-pictures"), &read, why);
    }
}

/// Our own settle and move pauses (`fn wait`) are scaled per run from his "Shop speed" slider (23 Dec 2026:
/// "it's pretty slow, speed it up quite a bit", then a slider so he can tune it himself). At the slider's
/// middle (speed 1.0) the scale is this, about twice as quick as the first go; `Hand::pace` is `BASE_PACE /
/// speed`, so turning the slider up shrinks the pauses further and turning it down lengthens them. Only
/// these little pauses change: `wait_game` (the price box opening, the box settling, the orb list) keeps its
/// full budget, so going faster doesn't make it miss things.
#[cfg(windows)]
const BASE_PACE: f32 = 0.5;

/// How long the mouse has to lie still before the tools start (ms).
#[cfg(windows)]
const STILL: u64 = 250;

/// This far from where we put the mouse (at 2160 high), he has taken it.
#[cfg(windows)]
const TAKEN: f32 = 400.0;

/// Orders grid squares into one of three human sweeps, picked at random each time so the path isn't the
/// same every run: across each row (snaking down), down each column (snaking across), or an outside-in
/// spiral. Each square given is visited once; a safety pass appends any a pattern somehow missed, so
/// nothing is ever skipped. Takes (column, row, where on screen) and returns the screen points in order.
#[cfg(windows)]
fn in_pattern(cells: &[(u32, u32, (i32, i32))]) -> Vec<(i32, i32)> {
    if cells.is_empty() { return vec![]; }
    let (minc, maxc) = (cells.iter().map(|c| c.0).min().unwrap(), cells.iter().map(|c| c.0).max().unwrap());
    let (minr, maxr) = (cells.iter().map(|c| c.1).min().unwrap(), cells.iter().map(|c| c.1).max().unwrap());
    let find = |col: u32, row: u32| cells.iter().find(|c| c.0 == col && c.1 == row).map(|c| c.2);
    let mut seq: Vec<(i32, i32)> = vec![];
    match (jitter::unit() * 3.0) as u32 {
        0 => for (i, row) in (minr..=maxr).enumerate() {
            let cols: Vec<u32> = if i % 2 == 0 { (minc..=maxc).collect() } else { (minc..=maxc).rev().collect() };
            for col in cols { if let Some(p) = find(col, row) { seq.push(p); } }
        },
        1 => for (i, col) in (minc..=maxc).enumerate() {
            let rows: Vec<u32> = if i % 2 == 0 { (minr..=maxr).collect() } else { (minr..=maxr).rev().collect() };
            for row in rows { if let Some(p) = find(col, row) { seq.push(p); } }
        },
        _ => {
            let (mut top, mut btm, mut left, mut right) = (minr as i32, maxr as i32, minc as i32, maxc as i32);
            while top <= btm && left <= right {
                for col in left..=right { if let Some(p) = find(col as u32, top as u32) { seq.push(p); } }
                for row in (top + 1)..=btm { if let Some(p) = find(right as u32, row as u32) { seq.push(p); } }
                if top < btm { for col in (left..right).rev() { if let Some(p) = find(col as u32, btm as u32) { seq.push(p); } } }
                if left < right { for row in ((top + 1)..btm).rev() { if let Some(p) = find(left as u32, row as u32) { seq.push(p); } } }
                top += 1; btm -= 1; left += 1; right -= 1;
            }
        }
    }
    for c in cells { if !seq.contains(&c.2) { seq.push(c.2); } }
    seq
}

#[cfg(windows)]
impl<'a> Hand<'a> {
    fn new(w: &'a dyn World) -> Result<Self, String> {
        let rect = w.rect().ok_or("Can't find the game window")?;
        w.escape(); // forget an Escape from before
        // Faster slider = smaller pace = shorter pauses. Clamped so a stray setting can't make it reckless or glacial.
        let pace = (BASE_PACE / w.shop_speed().clamp(0.5, 2.0)).clamp(0.1, 1.2);
        Ok(Self { w, rect, s: rect.3 as f32 / 2160.0, last: w.mouse(), pace, seen: Default::default(), nudges: Default::default(), waited: Default::default() })
    }
    /// With the game brought to the front and his keys up.
    fn in_game(w: &'a dyn World) -> Result<Self, String> {
        if !w.in_front() { w.to_front(); }
        for _ in 0..40 { if w.in_front() { break; } w.sleep(25); }
        let mut hand = Self::new(w)?;
        hand.keys_up()?;
        hand.mouse_still()?;
        Ok(hand)
    }
    /// Waits for the mouse to lie still: his hand is still on it from clicking our button, and that last bit of movement
    /// counted as taking over (25 Dec: stopped a second after he pressed Lower, two coins left in the bag).
    fn mouse_still(&mut self) -> Result<(), String> {
        let mut since = self.w.now();
        let end = since + Duration::from_secs(4);
        while self.w.now() < end {
            if self.w.escape() { return Err("Stopped: you pressed Escape".into()); }
            let m = self.w.mouse();
            // A hand resting on it isn't moving it.
            if self.off_by(m) > (4.0 * self.s).max(2.0) as i32 { (self.last, since) = (m, self.w.now()); }
            if self.w.now() - since >= Duration::from_millis(STILL) { self.last = m; return Ok(()); }
            self.w.sleep(15);
        }
        Err("The mouse kept moving, so it didn't start. Let go of it and try again".into())
    }
    /// What the game copies for the item under the mouse, once `good`; else what it last gave. The game needs a moment to
    /// see the mouse there, whatever the Shop speed: at 1.5 it was asked after 26 ms and gave nothing (25 Dec).
    fn copy_when(&self, good: impl Fn(&str) -> bool) -> Result<String, String> {
        let mut text = String::new();
        for ms in [60, 120, 250] {
            self.wait_game(ms)?;
            text = self.copy_here()?;
            if good(&text) { break; }
        }
        Ok(text)
    }
    fn spot(&self, b: &PriceBox, d: (f32, f32)) -> (i32, i32) { {
        let y = if d.1 == ORB.1 { b.row } else { d.1 };
        ((b.at.0 + d.0 * self.s).round() as i32, (b.at.1 + y * self.s).round() as i32)
    } }
    /// What the game copies for the item under the mouse; asked again when the mouse was nudged meanwhile (another item's).
    fn copy_here(&self) -> Result<String, String> {
        loop {
            let before = self.nudges.get();
            let text = self.w.copy();
            self.check()?;
            if self.nudges.get() == before { return Ok(text); }
            self.wait_game(80)?;
        }
    }
    /// How far this is from where we put the mouse.
    fn off_by(&self, m: (i32, i32)) -> i32 { (m.0 - self.last.0).abs().max((m.1 - self.last.1).abs()) }
    /// Err = stop now. A nudge isn't taking over (26 Dec 2026: "it's saying you stopped your mouse every single time. You need
    /// to make it so that it has a bit of leniency"): the least touch lands in the middle of one of our moves, and Windows
    /// puts the mouse back where it was a step ago, over 100 px away. Waited out, put back, and on we go.
    fn check(&self) -> Result<(), String> {
        if self.w.escape() { return Err("Stopped: you pressed Escape".into()); }
        if self.off_by(self.w.mouse()) > (10.0 * self.s).max(6.0) as i32 { self.wait_out()?; }
        if !self.w.in_front() { return Err("Stopped: the game isn't in front".into()); }
        Ok(())
    }
    /// The mouse isn't where we put it: nothing is clicked until it lies still, then it goes back. A big move, or one that
    /// goes on, is him taking over.
    fn wait_out(&self) -> Result<(), String> {
        let start = self.w.now();
        let (mut at, mut since) = (self.w.mouse(), start);
        loop {
            if self.off_by(at) > (TAKEN * self.s) as i32 || self.w.now() - start > Duration::from_millis(2500) {
                self.w.log(&format!("the mouse was at {at:?}, not {:?}", self.last));
                return Err("Stopped: you moved the mouse".into());
            }
            if self.w.now() - since >= Duration::from_millis(60) { break; }
            self.w.sleep(12);
            if self.w.escape() { return Err("Stopped: you pressed Escape".into()); }
            if !self.w.in_front() { return Err("Stopped: the game isn't in front".into()); }
            let m = self.w.mouse();
            if m != at { (at, since) = (m, self.w.now()); }
        }
        self.w.put_mouse(self.last)?;
        self.nudges.set(self.nudges.get() + 1);
        self.waited.set(self.waited.get() + (self.w.now() - start));
        if self.nudges.get() <= 5 { self.w.log(&format!("a nudge to {at:?}, back to {:?}", self.last)); }
        Ok(())
    }
    /// A pause of our own between moves and clicks: shorter the faster his Shop speed is (see `Hand::pace`).
    fn wait(&self, ms: u64) -> Result<(), String> { self.wait_game(((ms as f32 * self.pace) as u64).max(1)) }
    /// Time the game needs (a box fading in, the orb list opening, items landing): never shortened. Halving these too
    /// made the pretend shop give up on slow boxes (23 Dec).
    fn wait_game(&self, ms: u64) -> Result<(), String> {
        let end = self.w.now() + Duration::from_millis(ms);
        loop {
            self.check()?;
            let left = end.saturating_sub(self.w.now());
            if left.is_zero() { return Ok(()); }
            self.w.sleep(left.as_millis().clamp(1, 15) as u64);
        }
    }
    /// Waits for Ctrl, Alt and Shift to be let go.
    fn keys_up(&mut self) -> Result<(), String> {
        for _ in 0..100 {
            if ![0x10, 0x11, 0x12].iter().any(|k| self.w.held(*k)) { self.last = self.w.mouse(); return Ok(()); }
            self.w.sleep(15);
        }
        Err("Let go of the keys and try again".into())
    }
    fn go(&mut self, to: (i32, i32)) -> Result<(), String> {
        self.check()?;
        // Every mouse move the shop automation makes comes through here, so this is where the human
        // movement lives: a small anti-"same pixel" wobble on the target, then a travel that's sometimes
        // a quick flick and sometimes an easier glide, with a slight random bow to the path and a little
        // speed variation — so no two moves are identical and nothing runs dead straight. Grid squares
        // are already scattered off-centre by jitter::nudge before they reach here. Whatever the path, the
        // move always ENDS exactly on the target, so buttons and squares are still hit precisely.
        let to = jitter::wobble(to, (6.0 * self.s).max(3.0));
        let from = self.last;
        // Already there (e.g. a Ctrl+click where the mouse sits): don't crawl through steps to the same spot.
        if (from.0 - to.0).abs() <= 1 && (from.1 - to.1).abs() <= 1 { self.last = to; return Ok(()); }
        let flick = jitter::unit() < 0.5;
        let (dx, dy) = ((to.0 - from.0) as f32, (to.1 - from.1) as f32);
        let len = (dx * dx + dy * dy).sqrt().max(1.0);
        // A bow perpendicular to the straight line, bigger on an easy glide than on a flick, and kept
        // proportional to the distance so short hops don't loop wildly.
        let bow = (if flick { 0.10 } else { 0.35 }) * (jitter::unit() * 2.0 - 1.0) * len.min(90.0 * self.s);
        let (nx, ny) = (-dy / len, dx / len);
        let cx = (from.0 as f32 + to.0 as f32) / 2.0 + nx * bow;
        let cy = (from.1 as f32 + to.1 as f32) / 2.0 + ny * bow;
        // Fewer, quicker steps on a flick; more and smoother on a glide.
        let base = if flick { 3 } else { 7 };
        let steps = (base + (len / (120.0 * self.s)) as i32).clamp(2, if flick { 6 } else { 16 });
        for i in 1..=steps {
            let p = if i == steps { to } else {
                let t = i as f32 / steps as f32;
                let u = 1.0 - t;
                ((u * u * from.0 as f32 + 2.0 * u * t * cx + t * t * to.0 as f32).round() as i32,
                 (u * u * from.1 as f32 + 2.0 * u * t * cy + t * t * to.1 as f32).round() as i32)
            };
            self.w.put_mouse(p)?;
            self.last = p;
            self.wait(if flick { 4 } else { 9 })?;
        }
        Ok(())
    }
    /// Off the shop and the bag, so no item's box hides a square.
    fn park(&mut self) -> Result<(), String> { self.go((self.rect.0 + self.rect.2 / 2, self.rect.1 + (560.0 * self.s) as i32)) }
    /// Ctrl+clicks each of these squares, Ctrl held from first to last, as his F1 / F12 keys do. The order
    /// is a random human sweep — rows, columns or a spiral (see `in_pattern`) — and the travel between
    /// squares is the flicky human move from `go`, so it looks like a hand sweeping the bag rather than a
    /// machine hitting dead centres in a fixed order. Each square still gets its own click, so nothing is
    /// missed. Ctrl always comes up again. Each cell is (column, row, where on screen).
    fn sweep(&mut self, cells: Vec<(u32, u32, (i32, i32))>, b: enigo::Button) -> Result<(), String> {
        self.check()?;
        let spots = in_pattern(&cells);
        self.w.ctrl(true)?;
        let r = (|| {
            self.wait(30)?;
            for to in spots {
                self.go(to)?;       // flicky human travel (Ctrl stays held throughout)
                self.wait(18)?;     // a touch of settle so the click lands in the square
                self.w.tap(b)?;
                // Took the mouse during the click itself: seen before the next move puts it back.
                self.check()?;
            }
            self.wait(20)
        })();
        self.w.ctrl(false)?;
        r
    }
    /// Which of these bag squares are still full, once that has stopped changing (at most 2 seconds). Nothing may be over the bag.
    fn still_full(&self, cells: &[u32]) -> Result<Vec<u32>, String> {
        let (mut seen, mut same) = (cells.to_vec(), 0);
        for _ in 0..25 {
            self.wait_game(80)?;
            let full = full_squares(&self.w.colours(&bag_corners(self.rect))?);
            let now: Vec<u32> = cells.iter().copied().filter(|c| full[*c as usize]).collect();
            same = if now == seen { same + 1 } else { 0 };
            seen = now;
            // 8 looks: past a server that takes 600 ms, now that the mouse gets here sooner.
            if same >= if seen.is_empty() { 3 } else { 8 } { break; }
        }
        Ok(seen)
    }
    fn click(&mut self, to: (i32, i32)) -> Result<(), String> { self.click_with(to, enigo::Button::Left) }
    fn click_with(&mut self, to: (i32, i32), b: enigo::Button) -> Result<(), String> {
        self.go(to)?;
        self.wait(40)?;
        self.w.tap(b)
    }
    /// Ctrl+click where the mouse is. Ctrl always comes up again.
    fn press_with_ctrl(&mut self, b: enigo::Button) -> Result<(), String> {
        self.check()?;
        self.w.ctrl(true)?;
        self.w.sleep(30);
        let r = self.click_with(self.last, b);
        self.w.sleep(20);
        self.w.ctrl(false)?;
        r
    }
    fn wait_box(&self, ms: u64) -> Result<Option<PriceBox>, String> {
        let (end, waited) = (self.w.now() + Duration::from_millis(ms), self.waited.get());
        loop {
            self.wait(90)?;
            if let Some(b) = self.look()? { return Ok(Some(b)); }
            // A nudge waited out doesn't count against the game.
            if self.w.now() > end + (self.waited.get() - waited) { return Ok(None); }
        }
    }
    /// The box once it is as expected: while it fades in, half its words read wrong (the pretend shop, 23 Dec). After a
    /// second and a half it is what it is.
    fn settled(&self, mut b: PriceBox, good: impl Fn(&PriceBox, Option<u32>) -> bool) -> Result<PriceBox, String> {
        let end = self.w.now() + Duration::from_millis(1500);
        while !good(&b, self.number(&b)) && self.w.now() < end {
            self.wait(90)?;
            if let Some(x) = self.look()? { b = x; }
        }
        Ok(b)
    }
    /// Its red X.
    fn close(&mut self, b: &PriceBox) -> Result<(), String> { self.click(self.spot(b, CLOSE))?; self.wait_game(150) }
    /// The closed box is set to this orb. Waits while it shows none yet (it fades in: a dark one reads as nothing).
    fn orb_is(&self, orb: &str, looks: u32) -> Result<bool, String> {
        for _ in 0..looks {
            if let Some(x) = self.look()? {
                if x.list.len() < 3 && same_orb(&x.orb, orb) { return Ok(true); }
                if !x.orb.is_empty() { return Ok(false); }
            }
            self.wait_game(60)?;
        }
        Ok(false)
    }
    /// Opens the orb list and picks one. 23 Dec, his first tries: "Couldn't find Chaos Orb in the list" each time the orb
    /// had to change. One click just as the box opened, and nothing kept to show why; so it opens the list again when it
    /// stays shut, and what it saw is logged and kept.
    fn pick_orb(&mut self, b: &PriceBox, n: u32, orb: &str) -> Result<(), String> {
        let mut saw = String::new();
        for go in 1..=4 {
            self.wait_game(120 * go)?;
            self.click(self.spot(b, ORB))?;
            let mut row = None;
            for k in 0..7 {
                self.wait_game(90)?;
                let Some(x) = self.look()? else { saw = "no box".into(); continue };
                saw = format!("orb {:?}, list {:?}", x.orb, x.list.iter().map(|o| o.0.as_str()).collect::<Vec<_>>());
                row = row_of(&x, orb, self.s, k >= 3);
                if row.is_some() { break; }
            }
            if row.is_none() { row = self.scroll_list(b, orb)?; }
            let Some(y) = row else {
                self.w.log(&format!("orb list, try {go}: no {orb}. {saw}"));
                self.keep_picture(&format!("Orb list, try {go}: looking for {orb}. {saw}"));
                // It may have been the right one all along.
                if self.orb_is(orb, 1)? { return Ok(()); }
                continue;
            };
            self.click((self.spot(b, ORB).0, y.round() as i32))?;
            for _ in 0..8 {
                self.wait_game(90)?;
                if self.orb_is(orb, 1)? { self.w.log(&format!("orb list, try {go}: {orb} picked")); return Ok(()); }
            }
            self.w.log(&format!("orb list, try {go}: {orb} clicked, but the box isn't set to it"));
            self.keep_picture(&format!("Orb list, try {go}: clicked {orb}"));
        }
        Err(format!("The price is {n} {orb}, but it couldn't be filled in: set it yourself"))
    }
    /// The list opens at the orb the box is set to, so the ones we use can be above it (26 Dec 2026, his Damnation Prism: on
    /// Orb of Chance, it began at Regal Orb and Divine Orb was never found). Scrolls up to it. When the wheel does nothing,
    /// the top orb in sight is picked instead: the list opens further up next time. Nothing is listed by that.
    fn scroll_list(&mut self, b: &PriceBox, orb: &str) -> Result<Option<f32>, String> {
        let Some(mut x) = self.look()? else { return Ok(None) };
        if x.list.len() < 3 || x.list.iter().any(|o| same_orb(&o.0, ROWS[0])) { return Ok(None); }
        let top = |x: &PriceBox| x.list.iter().min_by(|a, b| a.1.total_cmp(&b.1)).cloned().unwrap_or_default();
        let mid = x.list.iter().map(|o| o.1).sum::<f32>() / x.list.len() as f32;
        self.go((self.spot(b, ORB).0, mid.round() as i32))?;
        for turn in 0..5 {
            let was = top(&x);
            self.check()?;
            self.w.wheel_up(5)?;
            self.wait_game(160)?;
            let Some(now) = self.look()? else { return Ok(None) };
            if let Some(y) = row_of(&now, orb, self.s, true) { self.w.log(&format!("orb list: scrolled up to {orb}")); return Ok(Some(y)); }
            if now.list.len() < 3 { return Ok(None); }
            if same_orb(&top(&now).0, &was.0) {
                if turn == 0 {
                    self.w.log(&format!("orb list: the wheel did nothing, picking {} to get further up", was.0));
                    self.click((self.spot(b, ORB).0, was.1.round() as i32))?;
                }
                return Ok(None);
            }
            x = now;
        }
        Ok(None)
    }
    /// Sets the orb, then the number. What the number reads as afterwards (None = couldn't be read).
    fn set_price(&mut self, b: &PriceBox, n: u32, orb: &str) -> Result<Option<u32>, String> {
        if !self.orb_is(orb, 10)? { self.pick_orb(b, n, orb)?; }
        self.click(self.spot(b, NUMBER))?;
        self.wait(80)?;
        self.w.clear()?;
        self.wait(40)?;
        self.w.type_in(&n.to_string())?;
        self.wait_game(160)?;
        let seen = self.number(b);
        let end = self.look()?.ok_or("The price box closed before it was finished")?;
        if !same_orb(&end.orb, orb) { return Err(format!("Check the orb: it should be {n} {orb}")); }
        Ok(seen)
    }
    /// The part of the screen the box and its list are in.
    fn area(&self) -> (i32, i32, i32, i32) {
        let (x, y, w, _) = self.rect;
        let left = x + w / 2 - (HALF * self.s) as i32;
        (left, y + (TOP * self.s) as i32, (2.0 * HALF * self.s) as i32, ((BOTTOM - TOP) * self.s) as i32)
    }
    fn look(&self) -> Result<Option<PriceBox>, String> {
        let (x, y, w, h) = self.area();
        let g = self.w.read(x, y, w, h)?;
        let lines: Vec<Line> = g.lines.into_iter().map(|(t, b)| (t, [b[0] + g.x as f32, b[1] + g.y as f32, b[2], b[3]])).collect();
        // The same box is at the same height; a taller one starts higher.
        let title = |b: &PriceBox| b.at.1;
        let first = find_box(&lines, self.s, None);
        let old = self.seen.get();
        let b = match (first, old) {
            (Some(b), _) => Some(b),
            (None, Some((_, row))) => find_box(&lines, self.s, Some(row)).filter(|b| old.is_some_and(|o| (o.0 - title(b)).abs() < 8.0 * self.s)),
            (None, None) => None,
        };
        if let Some(b) = &b { self.seen.set(Some((title(b), b.row))); }
        Ok(b)
    }
    /// The name in the box, from that part of the screen alone: the reader can lose a line in the whole picture that it
    /// reads on its own (28 Dec 2026, the same day as his War Spoils title).
    fn name_alone(&self, b: &PriceBox) -> Result<String, String> {
        let g = self.w.read((b.at.0 - 330.0 * self.s) as i32, (b.at.1 + 160.0 * self.s) as i32, (660.0 * self.s) as i32, (115.0 * self.s) as i32)?;
        Ok(g.lines.iter().map(|l| l.0.trim()).collect::<Vec<_>>().join(" "))
    }
    /// The number in the box now (None = couldn't be read).
    fn number(&self, b: &PriceBox) -> Option<u32> {
        let (x, y, w, h) = number_area(b, self.s);
        let g = self.w.grab(x, y, w, h).ok()?;
        read_number(&g.px, g.w, g.h)
    }
    fn keep_picture(&self, why: &str) {
        let (x, y, w, h) = self.area();
        if let Ok(g) = self.w.grab(x, y, w, h) { self.w.keep(g, why); }
    }
}

/// Inside the number's frame, on screen: x, y, w, h.
#[cfg_attr(not(windows), allow(dead_code))]
fn number_area(b: &PriceBox, s: f32) -> (i32, i32, i32, i32) {
    let (w, h) = (92.0 * s, 52.0 * s);
    ((b.at.0 + NUMBER.0 * s - w / 2.0).round() as i32, (b.at.1 + b.row * s - h / 2.0).round() as i32, w as i32, h as i32)
}

/// The number in a small picture of the number box. Windows' reader doesn't see a lone digit, so the number is cut out
/// and put next to itself ("7" as "777", "15" as "151515"). Two readings have to agree.
#[cfg(windows)]
fn read_number(px: &[u8], w: i32, h: i32) -> Option<u32> {
    let at = |x: i32, y: i32| ((y * w + x) * 4) as usize;
    // Only the white is kept: the number can be selected, white on orange (his picture of 13:17, a 4 that wasn't read).
    let mut white: Vec<u8> = px.chunks(4).flat_map(|c| { let v = (c[0].min(c[1]).min(c[2]).saturating_sub(120) as u32 * 255 / 135) as u8; [v, v, v, 255] }).collect();
    let mut plain = px.to_vec();
    // The text cursor blinks beside the number and reads as a 1: it's taller than any digit (43 of 52 against 27).
    for x in 0..w {
        if (0..h).filter(|y| white[at(x, *y)] > 60).count() as f32 > h as f32 * 0.68 {
            for y in 0..h { white[at(x, y)..at(x, y) + 3].fill(0); plain[at(x, y)..at(x, y) + 3].copy_from_slice(&px[..3]); }
        }
    }
    // As it was, when nothing is selected: an 11 only reads that way.
    let orange = px.chunks(4).filter(|c| c[2] > 180 && c[0] < 140).count() > 20;
    read_copies(&white, w, h).or_else(|| if orange { None } else { read_copies(&plain, w, h) })
}

#[cfg(windows)]
fn read_copies(px: &[u8], w: i32, h: i32) -> Option<u32> {
    let lit = |x: i32, y: i32| { let i = ((y * w + x) * 4) as usize; px[i..i + 3].iter().all(|c| *c > 90) };
    let cols: Vec<i32> = (0..w).filter(|x| (0..h).filter(|y| lit(*x, *y)).count() >= 2).collect();
    let (l, r) = ((cols.first()? - 2).max(0), (cols.last()? + 3).min(w));
    let cw = r - l;
    let mut seen: Vec<u32> = vec![];
    for (k, times) in [(2, 1), (2, 3), (3, 3), (2, 4), (3, 1), (3, 4), (4, 3), (3, 2), (4, 2), (2, 2), (4, 1)] {
        // Room either side in the box's own dark colour (its top left corner).
        let pad = 40;
        let ww = cw * times + pad * 2;
        let mut wide: Vec<u8> = px[..4].iter().copied().cycle().take((ww * h * 4) as usize).collect();
        for y in 0..h { for t in 0..times {
            let (d, s) = (((y * ww + pad + t * cw) * 4) as usize, ((y * w + l) * 4) as usize);
            wide[d..d + (cw * 4) as usize].copy_from_slice(&px[s..s + (cw * 4) as usize]);
        } }
        let (big, bw, bh) = bigger(&wide, ww, h, k);
        let Ok(lines) = screen::read_bgra(big, bw, bh) else { continue };
        let all: String = lines.iter().flat_map(|l| l.0.chars()).filter(|c| !c.is_whitespace()).collect();
        let Some(n) = copies_of(&all, times as usize) else { continue };
        if seen.contains(&n) { return Some(n); }
        seen.push(n);
    }
    None
}

/// "777" read off three copies is 7. None when the copies differ.
fn copies_of(t: &str, times: usize) -> Option<u32> {
    let t: Vec<char> = t.chars().filter(|c| !matches!(c, ',' | '.')).collect();
    if t.is_empty() || t.len() % times != 0 { return None; }
    let one = &t[..t.len() / times];
    if !t.chunks(one.len()).all(|c| c == one) { return None; }
    number_in(&one.iter().collect::<String>())
}

#[cfg(all(test, windows))]
#[path = "shop_pretend.rs"]
mod pretend;

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    /// A PNG as BGRA.
    fn png(path: &std::path::Path) -> (Vec<u8>, i32, i32) {
        let i = image::open(path).unwrap().to_rgba8();
        let (w, h) = (i.width() as i32, i.height() as i32);
        (i.pixels().flat_map(|p| [p[2], p[1], p[0], 255]).collect(), w, h)
    }
    fn shop(file: &str) -> PriceBox {
        let (px, w, h) = png(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/shop").join(file));
        let lines = screen::read_bgra(px, w, h).unwrap();
        find_box(&lines, 1.0, None).unwrap_or_else(|| panic!("{lines:?}"))
    }

    #[test]
    fn finds_the_orbs_row() {
        let o = shop("price-box-list.png");
        for (orb, y) in [("Exalted Orb", 710.0), ("Divine Orb", 868.0), ("Chaos Orb", 920.0)] {
            assert!((row_of(&o, orb, 1.0, false).unwrap() - y).abs() < 14.0);
            // Its name not read: from the others.
            let mut x = o.clone();
            x.list.retain(|r| r.0 != orb);
            assert_eq!(row_of(&x, orb, 1.0, false), None);
            assert!((row_of(&x, orb, 1.0, true).unwrap() - y).abs() < 14.0, "{orb}");
        }
        assert_eq!(row_of(&shop("price-box.png"), "Chaos Orb", 1.0, true), None);
        assert!(same_orb("chaos 0rb", "Chaos Orb") && same_orb("Chaos Orb", "Chaos Orb"));
        assert!(!same_orb("Greater Chaos Orb", "Chaos Orb") && !same_orb("", "Chaos Orb") && !same_orb("Divine Orb", "Chaos Orb"));
    }

    #[test]
    fn quest_items_arent_for_sale() {
        let item = |t: &str| BagItem { id: t.into(), x: 0, y: 0, text: t.into(), cells: vec![] };
        let names: Vec<String> = ["Djinn Barya", "Bear Idol", "Heavy Belt", "Prospero's Coin", "Felt Cap", "Map"].iter().map(|s| s.to_string()).collect();
        let bag = || vec![item("Item Class: Belts\nRarity: Magic\nStout Heavy Belt of the Fox\n--------\nx"), item("Item Class: Helmets\nRarity: Unique\nGoldrim\nFelt Cap\n--------\nx"),
            item("Item Class: X\nRarity: Normal\nTemple Door Idol\n--------\nBear Idol"), item("Item Class: X\nRarity: Currency\nBalbala's Barya\n--------\nx"),
            item("Item Class: X\nRarity: Currency\nDjinn Barya\n--------\nx"), item("Item Class: Quest Items\nRarity: Normal\nHeavy Belt\n--------\nx")];
        let (yes, no) = sellable(bag(), &names);
        assert_eq!((yes.len(), no.len()), (3, 3), "{no:?}");
        // The site's names not here yet: only what says it's a quest item.
        assert_eq!(sellable(bag(), &[]).1.len(), 1);
    }

    /// Dev check: how the orbs read when the picture is a little different (fading in, moved, darker).
    #[test]
    #[ignore]
    fn orbs_read_many_ways() {
        for file in ["price-box-list.png", "price-box-4.png", "price-box.png"] {
            let (px, w, h) = png(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/shop").join(file));
            let mut seen: std::collections::BTreeMap<String, u32> = Default::default();
            for (cut_x, cut_y) in [(0, 0), (1, 0), (0, 1), (3, 2), (7, 5), (12, 9)] { for pct in [100u32, 85, 70, 55, 40, 25] {
                let (nw, nh) = (w - cut_x * 2, h - cut_y);
                let v: Vec<u8> = (0..nh).flat_map(|y| { let i = (((y + cut_y) * w + cut_x) * 4) as usize; px[i..i + (nw * 4) as usize].iter().map(|c| (*c as u32 * pct / 100) as u8).collect::<Vec<_>>() }).collect();
                let lines = screen::read_bgra(v, nw, nh).unwrap();
                match find_box(&lines, 1.0, None) {
                    None => *seen.entry(format!("no box at {pct}%")).or_default() += 1,
                    Some(b) => { *seen.entry(format!("orb {:?}", b.orb)).or_default() += 1; for o in &b.list { if o.0.to_lowercase().contains("haos") || o.0.contains("Div") { *seen.entry(format!("list {:?}", o.0)).or_default() += 1; } } }
                }
            } }
            println!("{file}: {seen:#?}");
        }
    }

    /// His Alt+R pictures of 23 Dec: the price box, and the box with its orbs open.
    #[test]
    fn reads_his_price_box() {
        let b = shop("price-box.png");
        assert_eq!((b.name.as_str(), b.orb.as_str(), b.list.len()), ("Prospero's Coin", "Exalted Orb", 0), "{b:?}");
        let o = shop("price-box-list.png");
        assert_eq!((o.name.as_str(), o.orb.as_str()), ("Prospero's Coin", "Exalted Orb"), "{o:?}");
        // In the picture the list's rows are at 1350, 1508 and 1560 on screen (the picture starts at 640).
        for (orb, y) in [("Exalted Orb", 710.0), ("Divine Orb", 868.0), ("Chaos Orb", 920.0)] {
            let at: Vec<f32> = o.list.iter().filter(|x| x.0 == orb).map(|x| x.1).collect();
            assert_eq!(at.len(), 1, "{orb}: {:?}", o.list);
            assert!((at[0] - y).abs() < 14.0, "{orb} at {}", at[0]);
        }
        // Nothing is typed in the box, so nothing is read there.
        let (px, w, h) = png(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/shop/price-box.png"));
        let (x, y, nw, nh) = number_area(&b, 1.0);
        let cut: Vec<u8> = (y..y + nh).flat_map(|r| px[((r * w + x) * 4) as usize..((r * w + x + nw) * 4) as usize].to_vec()).collect();
        assert!(h > y + nh);
        assert_eq!(read_number(&cut, nw, nh), None);
    }

    fn listed(tab: &str, x: u32, y: u32, w: u32, h: u32) -> poe2_listed::ListedItem { poe2_listed::ListedItem { tab: tab.into(), x, y, w, h, ..Default::default() } }

    /// His COINS tab (Alt+R, 23 Dec): 30 coins and a ring, and the square each click goes to.
    #[test]
    fn tells_which_tab_is_open() {
        let (px, w, _) = png(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/shop/merchant-tab.png"));
        let rect = (0, 0, 3840, 2160);
        let see = |side: u32| Some(full_squares(&corners(rect, side).iter().map(|(x, y)| { let i = (((y - 325) * w + x) * 4) as usize; [px[i + 2], px[i + 1], px[i]] }).collect::<Vec<_>>()));
        let full = see(12).unwrap();
        let rows: Vec<String> = full.chunks(12).map(|r| r.iter().map(|f| if *f { '#' } else { '.' }).collect()).collect();
        assert_eq!(rows, [".##........#", "###.........", "##..........", "###.........", "###.........", "#.#....##...",
            "##..........", "##.......#..", "##..........", "##..........", "##..........", "##.........#"]);
        let mut items: Vec<_> = (0..144u32).filter(|i| full[*i as usize]).map(|i| listed("COINS", i % 12, i / 12, 1, 1)).collect();
        items.extend((0..5).map(|i| listed("JEWELZ", i, 0, 1, 1)));
        items.extend((0..4).map(|i| listed("4", i * 2, 3, 2, 3)));
        assert_eq!(best_tab(&items, &see).as_deref(), Some("COINS"));
        // Three sold since it was read: still that tab. Only other tabs known: none.
        let sold: Vec<_> = items.iter().cloned().chain([listed("COINS", 5, 5, 1, 1), listed("COINS", 6, 5, 1, 1), listed("COINS", 6, 6, 1, 1)]).collect();
        assert_eq!(best_tab(&sold, &see).as_deref(), Some("COINS"));
        items.retain(|i| i.tab != "COINS");
        assert_eq!(best_tab(&items, &see), None);
        assert_eq!(middle(rect, 12, 11, 11, 1, 1), (1244, 1533));
        assert_eq!(middle((100, 0, 2560, 1440), 12, 0, 0, 2, 3), (194, 322));
    }

    /// His bag (Alt+R, 23 Dec): which squares are full, and where they are on other screens.
    #[test]
    fn sees_what_is_in_his_bag() {
        let (px, w, _) = png(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/shop/bag.png"));
        let c: Vec<[u8; 3]> = bag_corners((0, 0, 3840, 2160)).iter().map(|(x, y)| { let i = (((y - 1150) * w + x - 2540) * 4) as usize; [px[i + 2], px[i + 1], px[i]] }).collect();
        let rows: Vec<String> = full_squares(&c).chunks(12).map(|r| r.iter().map(|f| if *f { '#' } else { '.' }).collect()).collect();
        assert_eq!(rows, ["########....", "##..####....", "##..#.......", "##..#.......", "##..#......."]);
        assert_eq!((bag_at((0, 0, 3840, 2160), 0.5, 0.5), bag_at((100, 50, 2560, 1440), 12.0, 0.0)), ((2597, 1235), (2637, 838)));
    }

    #[test]
    fn one_item_over_more_squares() {
        let mut sq = vec![String::new(); 60];
        for i in [4, 5, 16, 17] { sq[i] = "horn".into(); }
        sq[11] = "ring".into(); sq[12] = "ring".into(); // the end of one row and the start of the next aren't neighbours
        sq[0] = "coin".into(); sq[1] = "gem".into();
        let got: Vec<(String, u32, u32)> = bag_items(&sq).into_iter().map(|b| (b.text, b.x, b.y)).collect();
        let mut horn = bag_items(&sq)[2].cells.clone();
        horn.sort();
        assert_eq!(horn, [4, 5, 16, 17]);
        assert_eq!(got, [("coin".into(), 0, 0), ("gem".into(), 1, 0), ("horn".into(), 4, 0), ("ring".into(), 11, 0), ("ring".into(), 0, 1)]);
    }

    #[test]
    fn the_same_item() {
        assert!(same_name(" Prospero's Coin - Strike Twice", "Prospero's Coin"));
        assert!(same_name("Storm Whorl Ruby Ring", "Storm Whorl Rubv Ring"));
        assert!(!same_name("Storm Whorl Ruby Ring", "Prospero's Coin"));
        assert!(!same_name("Goldrim Felt Cap", ""));
    }

    /// The first real one (23 Dec, 13:17): 4 chaos, the number selected.
    #[test]
    fn reads_a_selected_number() {
        let b = shop("price-box-4.png");
        assert_eq!((b.name.as_str(), b.orb.as_str()), ("Prospero's Coin", "Chaos Orb"), "{b:?}");
        let (px, w, _) = png(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/shop/price-box-4.png"));
        let (x, y, nw, nh) = number_area(&b, 1.0);
        let cut: Vec<u8> = (y..y + nh).flat_map(|r| px[((r * w + x) * 4) as usize..((r * w + x + nw) * 4) as usize].to_vec()).collect();
        assert_eq!(read_number(&cut, nw, nh), Some(4));
        // The same with the cursor blinked away.
        let mut off = cut.clone();
        for r in 0..nh { for c in 0..nw { if (y + r) >= 0 && c + x == 56 { let i = ((r * nw + c) * 4) as usize; let j = ((r * nw + c + 2) * 4) as usize; let v = cut[j..j + 4].to_vec(); off[i..i + 4].copy_from_slice(&v); } } }
        assert_eq!(read_number(&off, nw, nh), Some(4));
    }

    #[test]
    fn copies_have_to_agree() {
        assert_eq!((copies_of("777", 3), copies_of("151515", 3), copies_of("1,200", 1)), (Some(7), Some(15), Some(1200)));
        assert_eq!((copies_of("771", 3), copies_of("77", 3), copies_of("", 1), copies_of("ab", 1)), (None, None, None, None));
    }

    #[test]
    fn no_box_no_answer() {
        assert!(find_box(&[("INVENTORY".into(), [0.0, 0.0, 10.0, 10.0]), ("Exalted Orb".into(), [0.0, 50.0, 10.0, 10.0])], 1.0, None).is_none());
    }

    /// Dev check: SHOP_NUMS=<folder of 15.png, 7.png…> cargo test -p poe-filter-editor shop_numbers -- --ignored --nocapture
    #[test]
    #[ignore]
    fn shop_numbers() {
        let Ok(dir) = std::env::var("SHOP_NUMS") else { return };
        let (mut right, mut none, mut wrong) = (0, vec![], vec![]);
        for f in std::fs::read_dir(dir).unwrap().flatten() {
            let Ok(n) = f.path().file_stem().unwrap().to_string_lossy().parse::<u32>() else { continue };
            let (px, w, h) = png(&f.path());
            match read_number(&px, w, h) { Some(x) if x == n => right += 1, None => none.push(n), Some(x) => wrong.push((n, x)) }
        }
        println!("right {right}, unread {none:?}, wrong {wrong:?}");
    }
}
