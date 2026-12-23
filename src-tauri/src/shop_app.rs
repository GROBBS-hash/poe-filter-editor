//! PoE 2 shop tools (23 Dec 2026, he asked, for his hands and wrists). 1: one key (Alt+S). He puts an item in his merchant
//! tab, the game asks for a price, and the key fills in the number and the orb. It never presses List Item: he does.
//!
//! Everything goes by what is on screen: the "Set Item Price" box is found by its words, the orb is picked by reading
//! the open list, and what ended up in the box is read back. It stops at once when he presses Escape, moves the mouse or
//! leaves the game. Sizes are from his 3840x2160 pictures of 23 Dec and scale with the height of the game.

use super::*;
use serde::Deserialize;

/// From the middle of the box's title, in pixels at 2160 high.
const ITEM: (f32, f32) = (0.0, 308.0);
const NUMBER: (f32, f32) = (-402.0, 475.0);
const ORB: (f32, f32) = (-84.0, 475.0);
const LIST_ITEM: (f32, f32) = (318.0, 475.0);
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
}

/// The price box in these lines (None when it isn't open). `s`: the game's height / 2160.
fn find_box(lines: &[Line], s: f32) -> Option<PriceBox> {
    let mid = |b: &[f32; 4]| (b[0] + b[2] / 2.0, b[1] + b[3] / 2.0);
    let word = |t: &str| t.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect::<String>();
    let at = lines.iter().find(|(t, _)| word(t) == "setitemprice").map(|(_, b)| mid(b))?;
    let below = |b: &[f32; 4]| (mid(b).1 - at.1) / s;
    let mut names: Vec<&Line> = lines.iter().filter(|(_, b)| (175.0..262.0).contains(&below(b)) && ((mid(b).0 - at.0) / s).abs() < 60.0).collect();
    names.sort_by(|a, b| a.1[1].total_cmp(&b.1[1]));
    // An orb's name starts at the same place in the box and the list, so half a name ("Chaos Orb" of "Greater Chaos
    // Orb") never counts as the whole.
    let orbs: Vec<(String, f32)> = lines.iter().filter(|(_, b)| ((b[0] - at.0) / s - ORB_LEFT).abs() < 14.0)
        .map(|(t, b)| (t.trim().to_string(), mid(b).1)).collect();
    let orb = orbs.iter().find(|(_, y)| ((y - at.1) / s - ORB.1).abs() < 24.0).map(|o| o.0.clone()).unwrap_or_default();
    let list = orbs.into_iter().filter(|(_, y)| (y - at.1) / s > ORB.1 + 34.0).collect();
    Some(PriceBox { at, name: names.iter().map(|l| l.0.trim()).collect::<Vec<_>>().join(" "), orb, list })
}

/// "divine" -> the name in the game's list.
fn orb_name(cur: &str) -> Option<&'static str> {
    match cur { "exalted" => Some("Exalted Orb"), "chaos" => Some("Chaos Orb"), "divine" => Some("Divine Orb"), _ => None }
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
    use enigo::{Direction, Enigo, Key, Keyboard, Settings};
    let (poe2, league) = trade_league(app);
    if !poe2 { return Err("The shop key is for Path of Exile 2".into()); }
    if !game_back_in_front(app) { return Err("Path of Exile isn't in front".into()); }
    let mut hand = Hand::new()?;
    let b = hand.look()?.ok_or("Put an item in your shop first: the key fills in its Set Item Price box")?;
    // His own Alt (of Alt+S) has to be up: Alt+click and Alt+typing do other things.
    hand.keys_up()?;

    // The item itself, copied from the box: its own rolls. When the game doesn't copy there, its name has to do.
    hand.go(hand.spot(&b, ITEM))?;
    hand.wait(140)?;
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
    hand.check()?;
    key_log(app, &format!("shop key: box has \"{}\", copied {} letters", b.name, text.len()));

    // The editor's window knows Resell and the last price checks, and asks the trade site when neither has it.
    let id = ASKED.fetch_add(1, Ordering::Relaxed) + 1;
    *ANSWER.lock().unwrap() = None;
    app.emit_to("main", "shop-ask", Ask { id, text, name: b.name.clone(), poe2, league }).map_err(err)?;
    let start = std::time::Instant::now();
    let mut told = false;
    let a = loop {
        if let Some((_, a)) = ANSWER.lock().unwrap().take_if(|x| x.0 == id) { break a; }
        if start.elapsed() > Duration::from_secs(25) { return Err("No price came back: try again in a moment".into()); }
        if !told && start.elapsed() > Duration::from_millis(500) { told = true; game_note(app, "Looking up the price…".into(), 25); }
        hand.wait(30)?;
    };
    if let Some(e) = a.error { return Err(e); }
    let (n, cur) = (a.n.filter(|n| *n > 0).ok_or("No price found for it")?, a.cur.unwrap_or_default());
    let orb = orb_name(&cur).ok_or("No price found for it")?;

    // Still the same box? Then the orb first, the number last.
    let b2 = hand.look()?.ok_or("The price box closed, so nothing was filled in")?;
    if b2.name != b.name { return Err("Another item is in the box now: press the key again".into()); }
    if b2.orb != orb {
        hand.click(hand.spot(&b2, ORB))?;
        let mut row = None;
        for _ in 0..8 {
            hand.wait(90)?;
            row = hand.look()?.and_then(|x| x.list.iter().find(|o| o.0 == orb).map(|o| o.1));
            if row.is_some() { break; }
        }
        let y = row.ok_or_else(|| format!("Couldn't find {orb} in the list: pick it yourself, the price is {n}"))?;
        hand.click((hand.spot(&b2, ORB).0, y.round() as i32))?;
        let mut set = false;
        for _ in 0..8 {
            hand.wait(90)?;
            set = hand.look()?.is_some_and(|x| x.orb == orb && x.list.is_empty());
            if set { break; }
        }
        if !set { return Err(format!("Couldn't switch it to {orb}: pick it yourself, the price is {n}")); }
    }
    hand.click(hand.spot(&b2, NUMBER))?;
    hand.wait(80)?;
    let mut e = Enigo::new(&Settings::default()).map_err(err)?;
    let mut clear = || -> enigo::InputResult<()> {
        e.key(Key::Control, Direction::Press)?;
        let a = e.key(Key::Unicode('a'), Direction::Click);
        e.key(Key::Control, Direction::Release)?;
        a?;
        e.key(Key::Backspace, Direction::Click)
    };
    clear().map_err(err)?;
    hand.wait(40)?;
    e.text(&n.to_string()).map_err(err)?;
    hand.wait(160)?;

    // Read it back. The box is kept as a picture too, so the reader can be checked against real prices.
    let seen = hand.number(&b2);
    let end = hand.look()?.ok_or("The price box closed before it was finished")?;
    hand.keep_picture(app, &format!("Shop key: filled in {n} {orb}, read back {seen:?} {}", end.orb));
    let from = a.from.map(|f| format!(" ({f})")).unwrap_or_default();
    if end.orb != orb { return Err(format!("Check the orb: it should be {n} {orb}{from}")); }
    if let Some(x) = seen.filter(|x| *x != n) { return Err(format!("Check the number: it should be {n} {orb}{from}, the box looks like {x}")); }
    hand.go(hand.spot(&b2, LIST_ITEM))?;
    Ok(format!("{n} {orb}{from}. {}Click to list it.", if seen.is_none() { "Couldn't read the number back, so check it. " } else { "" }))
}

/// The mouse and eyes: moves and clicks only while the game is in front and he hasn't taken over.
#[cfg(windows)]
struct Hand { rect: (i32, i32, i32, i32), s: f32, last: (i32, i32) }

#[cfg(windows)]
fn mouse_at() -> (i32, i32) {
    let mut p = windows::Win32::Foundation::POINT::default();
    unsafe { let _ = windows::Win32::UI::WindowsAndMessaging::GetCursorPos(&mut p); }
    (p.x, p.y)
}

/// Escape is down, or was tapped since this was last asked (reading the screen takes a moment).
#[cfg(windows)]
fn escape() -> bool { (unsafe { windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(0x1B) }) != 0 }

#[cfg(windows)]
impl Hand {
    fn new() -> Result<Self, String> {
        let rect = game_client_rect().ok_or("Can't find the game window")?;
        escape(); // forget an Escape from before
        Ok(Self { rect, s: rect.3 as f32 / 2160.0, last: mouse_at() })
    }
    fn spot(&self, b: &PriceBox, d: (f32, f32)) -> (i32, i32) { ((b.at.0 + d.0 * self.s).round() as i32, (b.at.1 + d.1 * self.s).round() as i32) }
    /// Err = stop now.
    fn check(&self) -> Result<(), String> {
        if escape() { return Err("Stopped: you pressed Escape".into()); }
        let m = mouse_at();
        let far = (10.0 * self.s).max(6.0) as i32;
        if (m.0 - self.last.0).abs() > far || (m.1 - self.last.1).abs() > far { return Err("Stopped: you moved the mouse".into()); }
        if !game_in_front() { return Err("Stopped: the game isn't in front".into()); }
        Ok(())
    }
    fn wait(&self, ms: u64) -> Result<(), String> {
        let end = std::time::Instant::now() + Duration::from_millis(ms);
        loop {
            self.check()?;
            let left = end.saturating_duration_since(std::time::Instant::now());
            if left.is_zero() { return Ok(()); }
            thread::sleep(left.min(Duration::from_millis(15)));
        }
    }
    /// Waits for Ctrl, Alt and Shift to be let go.
    fn keys_up(&mut self) -> Result<(), String> {
        for _ in 0..100 {
            if ![0x10, 0x11, 0x12].iter().any(|k| key_held(*k)) { self.last = mouse_at(); return Ok(()); }
            thread::sleep(Duration::from_millis(15));
        }
        Err("Let go of the keys and try again".into())
    }
    fn go(&mut self, to: (i32, i32)) -> Result<(), String> {
        self.check()?;
        let from = self.last;
        for i in 1..=8 {
            let t = i as f32 / 8.0;
            let e = t * t * (3.0 - 2.0 * t);
            let p = (from.0 + ((to.0 - from.0) as f32 * e).round() as i32, from.1 + ((to.1 - from.1) as f32 * e).round() as i32);
            unsafe { windows::Win32::UI::WindowsAndMessaging::SetCursorPos(p.0, p.1).map_err(err)?; }
            self.last = p;
            self.wait(10)?;
        }
        Ok(())
    }
    fn click(&mut self, to: (i32, i32)) -> Result<(), String> {
        use enigo::{Button, Direction, Enigo, Mouse, Settings};
        self.go(to)?;
        self.wait(40)?;
        let mut e = Enigo::new(&Settings::default()).map_err(err)?;
        e.button(Button::Left, Direction::Press).map_err(err)?;
        thread::sleep(Duration::from_millis(35));
        e.button(Button::Left, Direction::Release).map_err(err)
    }
    /// The part of the screen the box and its list are in.
    fn area(&self) -> (i32, i32, i32, i32) {
        let (x, y, w, _) = self.rect;
        let left = x + w / 2 - (HALF * self.s) as i32;
        (left, y + (TOP * self.s) as i32, (2.0 * HALF * self.s) as i32, ((BOTTOM - TOP) * self.s) as i32)
    }
    fn look(&self) -> Result<Option<PriceBox>, String> {
        let (x, y, w, h) = self.area();
        let g = screen::grab_and_read(x, y, w, h)?;
        let lines: Vec<Line> = g.lines.into_iter().map(|(t, b)| (t, [b[0] + g.x as f32, b[1] + g.y as f32, b[2], b[3]])).collect();
        Ok(find_box(&lines, self.s))
    }
    /// The number in the box now (None = couldn't be read).
    fn number(&self, b: &PriceBox) -> Option<u32> {
        let (x, y, w, h) = number_area(b, self.s);
        let g = screen::grab(x, y, w, h).ok()?;
        read_number(&g.px, g.w, g.h)
    }
    fn keep_picture(&self, app: &AppHandle, why: &str) {
        let (x, y, w, h) = self.area();
        let Ok(g) = screen::grab(x, y, w, h) else { return };
        let read = screen::ScreenRead { text: String::new(), colours: None, snapshot: Some((g.px, g.w, g.h, 0, 0, vec![])) };
        let _ = screen::save_snapshot(&app.state::<AppState>().data_dir.join("shop-pictures"), &read, why);
    }
}

/// Inside the number's frame, on screen: x, y, w, h.
#[cfg_attr(not(windows), allow(dead_code))]
fn number_area(b: &PriceBox, s: f32) -> (i32, i32, i32, i32) {
    let (w, h) = (92.0 * s, 52.0 * s);
    ((b.at.0 + NUMBER.0 * s - w / 2.0).round() as i32, (b.at.1 + NUMBER.1 * s - h / 2.0).round() as i32, w as i32, h as i32)
}

/// The number in a small picture of the number box. Windows' reader doesn't see a lone digit, so the number is cut out
/// and put next to itself ("7" as "777", "15" as "151515"). Two readings have to agree.
#[cfg(windows)]
fn read_number(px: &[u8], w: i32, h: i32) -> Option<u32> {
    let lit = |x: i32, y: i32| { let i = ((y * w + x) * 4) as usize; px[i..i + 3].iter().all(|c| *c > 120) };
    let cols: Vec<i32> = (0..w).filter(|x| (0..h).filter(|y| lit(*x, *y)).count() >= 2).collect();
    let (l, r) = ((cols.first()? - 2).max(0), (cols.last()? + 3).min(w));
    let cw = r - l;
    let mut seen: Vec<u32> = vec![];
    for (k, times) in [(2, 1), (2, 3), (3, 3), (2, 4), (3, 1), (3, 4), (4, 3)] {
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
        find_box(&lines, 1.0).unwrap_or_else(|| panic!("{lines:?}"))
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

    #[test]
    fn copies_have_to_agree() {
        assert_eq!((copies_of("777", 3), copies_of("151515", 3), copies_of("1,200", 1)), (Some(7), Some(15), Some(1200)));
        assert_eq!((copies_of("771", 3), copies_of("77", 3), copies_of("", 1), copies_of("ab", 1)), (None, None, None, None));
    }

    #[test]
    fn no_box_no_answer() {
        assert!(find_box(&[("INVENTORY".into(), [0.0, 0.0, 10.0, 10.0]), ("Exalted Orb".into(), [0.0, 50.0, 10.0, 10.0])], 1.0).is_none());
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
