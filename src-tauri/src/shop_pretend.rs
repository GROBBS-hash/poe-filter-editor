//! A pretend shop (23 Dec 2026, he asked): the shop tools run on it exactly as they run on the game, but the bag, the
//! shop, the mouse, the clock and the picture on screen are all made up here. Nothing real is touched. The picture is
//! put together from his own Alt+R pictures, so the reading is the real reading.
//!
//! What it knows about the game is what was seen in his pictures and logs. Guesses are marked GUESS: a test that passes
//! here says the tools cope with the game behaving this way, not that the game does.

use super::*;
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::sync::LazyLock;

// ---------- The picture ----------

struct Pic { px: Vec<u8>, w: i32, h: i32 }

fn pic(file: &str) -> Pic {
    let i = image::open(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/shop").join(file)).unwrap().to_rgba8();
    let (w, h) = (i.width() as i32, i.height() as i32);
    Pic { px: i.pixels().flat_map(|p| [p[2], p[1], p[0], 255]).collect(), w, h }
}
static CLOSED: LazyLock<Pic> = LazyLock::new(|| pic("price-box.png"));
static OPEN: LazyLock<Pic> = LazyLock::new(|| pic("price-box-list.png"));
/// The list as it opens on Orb of Chance (his, 26 Dec 2026): from Regal Orb, the eighth, on.
static LOW: LazyLock<Pic> = LazyLock::new(|| pic("price-box-list-low.png"));
const REGAL: usize = 7;
const CHANCE: usize = 16;
static BAG_PIC: LazyLock<Pic> = LazyLock::new(|| pic("bag.png"));
static TAB_PIC: LazyLock<Pic> = LazyLock::new(|| pic("merchant-tab.png"));

impl Pic {
    fn row(&self, x: i32, y: i32, n: i32) -> std::ops::Range<usize> { let i = ((y * self.w + x) * 4) as usize; i..i + (n * 4) as usize }
    fn put(&mut self, from: &Pic, src: (i32, i32, i32, i32), to: (i32, i32)) {
        for r in 0..src.3 { let d = self.row(to.0, to.1 + r, src.2); self.px[d].copy_from_slice(&from.px[from.row(src.0, src.1 + r, src.2)]); }
    }
    fn fill(&mut self, at: (i32, i32, i32, i32), c: [u8; 3]) {
        let line: Vec<u8> = [c[0], c[1], c[2], 255].repeat(at.2 as usize);
        for r in 0..at.3 { let d = self.row(at.0, at.1 + r, at.2); self.px[d].copy_from_slice(&line); }
    }
    /// Words in the game's kind of letters, their middle (or left, `mid` false) at `at`. How wide they came out.
    fn words(&mut self, t: &str, at: (i32, i32), high: i32, mid: bool, c: [u8; 3]) -> i32 {
        use windows::Win32::Graphics::Gdi::*;
        use windows::core::HSTRING;
        let (w, h) = (900, high * 2);
        let mut mask = vec![0u8; (w * h * 4) as usize];
        let mut wide = windows::Win32::Foundation::SIZE::default();
        unsafe {
            let dc = CreateCompatibleDC(None);
            let info = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..Default::default() }, ..Default::default() };
            let mut bits = std::ptr::null_mut();
            let bmp = CreateDIBSection(Some(dc), &info, DIB_RGB_COLORS, &mut bits, None, 0).unwrap();
            let font = CreateFontW(high, 0, 0, 0, 400, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY, 0, &HSTRING::from("Georgia"));
            let (a, b) = (SelectObject(dc, bmp.into()), SelectObject(dc, font.into()));
            SetTextColor(dc, windows::Win32::Foundation::COLORREF(0xFFFFFF));
            SetBkMode(dc, TRANSPARENT);
            let s: Vec<u16> = t.encode_utf16().collect();
            let _ = GetTextExtentPoint32W(dc, &s, &mut wide);
            let _ = TextOutW(dc, 0, 0, &s);
            let _ = GdiFlush();
            mask = std::slice::from_raw_parts(bits as *const u8, mask.len()).to_vec();
            SelectObject(dc, a); SelectObject(dc, b);
            let _ = DeleteObject(bmp.into()); let _ = DeleteObject(font.into()); let _ = DeleteDC(dc);
        }
        let (ox, oy) = (if mid { at.0 - wide.cx / 2 } else { at.0 }, at.1 - wide.cy / 2);
        for y in 0..h.min(wide.cy) { for x in 0..w.min(wide.cx) {
            let m = mask[((y * w + x) * 4) as usize] as u32;
            if m == 0 || ox + x < 0 || ox + x >= self.w { continue; }
            let i = (((oy + y) * self.w + ox + x) * 4) as usize;
            for k in 0..3 { self.px[i + k] = ((c[k] as u32 * m + self.px[i + k] as u32 * (255 - m)) / 255) as u8; }
        } }
        wide.cx
    }
}

/// The middle of the screen, as the reader grabs it, starts here.
const AT: (i32, i32) = (1440, 640);
/// The row of the closed box, and of the list's first orb, in that part.
const ROW: i32 = 653;
const FIRST: i32 = 710;

#[derive(Clone, PartialEq, Eq, Hash, Default)]
struct Scene { shown: Option<(String, usize, String, bool, bool, bool)>, light: u32, tall: bool, low: bool }
/// A tall item's box is higher at the top and lower at the bottom, by this much each (his pictures: 589 against 475).
const TALLER: i32 = 57;
/// Where a small item's box is pulled apart for it: under the item.
const SPLIT: i32 = 560;

fn paint(s: &Scene) -> Pic {
    if s.tall {
        let small = paint(&Scene { tall: false, ..s.clone() });
        let mut out = Pic { px: small.px.clone(), w: 960, h: 1500 };
        out.put(&small, (0, TALLER, 960, SPLIT - TALLER), (0, 0));
        for y in SPLIT - TALLER..SPLIT + TALLER { out.put(&small, (0, SPLIT, 960, 1), (0, y)); }
        out.put(&small, (0, SPLIT, 960, 1500 - SPLIT - TALLER), (0, SPLIT + TALLER));
        return out;
    }
    let mut out = Pic { px: CLOSED.px.clone(), w: 960, h: 1500 };
    // The floor under the box, over it.
    let bare = |p: &mut Pic| p.put(&CLOSED, (0, 740, 960, 600), (0, 130));
    let Some((name, orb, number, selected, cursor, list)) = &s.shown else { bare(&mut out); return out };
    if *list { out.px.copy_from_slice(if s.low { &LOW.px } else { &OPEN.px }); }
    if *orb >= REGAL { out.put(&LOW, (146, FIRST + ((*orb - REGAL) as f32 * 52.6) as i32 - 24, 420, 48), (146, ROW - 24)); }
    else if *orb > 0 { out.put(&OPEN, (146, FIRST + (*orb as f32 * 52.6) as i32 - 24, 420, 48), (146, ROW - 24)); }
    if name != "Prospero's Coin" {
        out.fill((200, 385, 560, 62), [42, 47, 50]);
        let lines: Vec<&str> = name.split('\n').collect();
        for (i, l) in lines.iter().enumerate() { out.words(l, (480, if lines.len() == 1 { 417 } else { 385 + 44 * i as i32 }), 38, true, [255, 200, 170]); }
    }
    if !number.is_empty() {
        let mut p = Pic { px: out.px.clone(), w: out.w, h: out.h };
        let wide = p.words(number, (38, ROW), 38, false, [255, 255, 255]);
        if *selected { out.fill((36, ROW - 21, wide + 3, 43), [115, 185, 250]); }
        out.words(number, (38, ROW), 38, false, [255, 255, 255]);
        if *cursor { out.fill((40 + wide, ROW - 21, 2, 43), [255, 255, 255]); }
    } else if *cursor { out.fill((38, ROW - 21, 2, 43), [255, 255, 255]); }
    if s.light < 100 {
        // Fading in: the box mixed with what is behind it.
        let mut floor = Pic { px: CLOSED.px.clone(), w: 960, h: 1500 };
        bare(&mut floor);
        for (a, b) in out.px.iter_mut().zip(&floor.px) { *a = ((*a as u32 * s.light + *b as u32 * (100 - s.light)) / 100) as u8; }
    }
    out
}

/// The same picture reads the same: read once, and remembered for the other tests.
type Read = (Vec<Line>, Vec<u8>);
static READ: LazyLock<Mutex<HashMap<Scene, Read>>> = LazyLock::new(Default::default);
fn read(s: &Scene) -> Read {
    if let Some(r) = READ.lock().unwrap().get(s) { return r.clone(); }
    let p = paint(s);
    // Kept for the number: only the row it is in.
    let at = ROW + if s.tall { TALLER } else { 0 };
    let row = p.px[p.row(0, at - 40, 960).start..p.row(0, at + 40, 960).start].to_vec();
    let r = (screen::read_bgra(p.px, p.w, p.h).unwrap(), row);
    READ.lock().unwrap().insert(s.clone(), r.clone());
    r
}

// ---------- The game ----------

#[derive(Clone, Debug)]
struct Thing { id: usize, name: &'static str, x: u32, y: u32, w: u32, h: u32, n: u32, orb: usize, locked: bool }

impl Thing {
    fn text(&self) -> String { format!("Item Class: X\nRarity: Unique\n{}\n--------\nItem Level: {}\n", self.name, 60 + self.id) }
    fn on(&self, x: u32, y: u32) -> bool { (self.x..self.x + self.w).contains(&x) && (self.y..self.y + self.h).contains(&y) }
}
fn thing(id: usize, name: &'static str, x: u32, y: u32) -> Thing { Thing { id, name, x, y, w: 1, h: 1, n: 0, orb: 0, locked: false } }
fn asks(mut t: Thing, n: u32, orb: usize) -> Thing { t.n = n; t.orb = orb; t }

const EX: usize = 0;
const DIV: usize = 3;
const CHAOS: usize = 4;
fn cur(orb: usize) -> &'static str { match orb { EX => "exalted", DIV => "divine", _ => "chaos" } }

struct PriceWin { id: usize, bag: bool, open: u64, orb: usize, number: String, selected: bool, focus: bool, list: Option<u64>, gone: Option<u64>, orb_clicks: u32, low: bool }

/// He takes over at this moment.
#[derive(Clone, Copy, Debug)]
enum Hey { Mouse, Escape, OtherWindow, Nudge }

/// How the game behaves this time (milliseconds).
#[derive(Clone, Debug)]
struct Ways { dead_wheel: bool, box_after: u64, fade: u64, list_after: u64, close_after: u64, deaf_orb_clicks: u32, lose_digit: bool, full: bool, locked_stay: bool, ordinary_tab: bool, list_stuck: bool, lag: u64, miss: usize, hover: u64, shaky: u64, tip: bool, blind: bool, stop: Option<(u64, Hey)> }
impl Default for Ways { fn default() -> Self { Self { dead_wheel: false, box_after: 120, fade: 150, list_after: 80, close_after: 120, deaf_orb_clicks: 0, lose_digit: false, full: false, locked_stay: true, ordinary_tab: false, list_stuck: false, lag: 0, miss: 0, hover: 0, shaky: 0, tip: false, blind: false, stop: None } } }

struct State { bag: Vec<Thing>, shop: Vec<Thing>, win: Option<PriceWin>, last: Option<(u32, usize)>, sold_at: Vec<(usize, u32, usize)>, acts: Vec<(u64, String)>, log: Vec<String>, steps: Vec<(String, &'static str, String)>, ctrl: bool, ctrl_downs: u32,
    /// Ctrl+clicks the server still has to answer (`lag`): when, which, out of the shop or into it.
    moving: Vec<(u64, usize, bool)>, ctrl_clicks: usize }

struct Pretend { ways: Ways, t: Cell<u64>, came: Cell<u64>, at: Cell<(i32, i32)>, hit: Cell<bool>, esc: Cell<bool>, away: Cell<bool>, s: RefCell<State>, price: Option<(u32, &'static str)> }

const SCREEN: (i32, i32, i32, i32) = (0, 0, 3840, 2160);

impl Pretend {
    fn new(bag: Vec<Thing>, shop: Vec<Thing>, ways: Ways) -> Self {
        Self { ways, t: Cell::new(0), came: Cell::new(0), at: Cell::new((1900, 500)), hit: Cell::new(false), esc: Cell::new(false), away: Cell::new(false), price: None,
            s: RefCell::new(State { bag, shop, win: None, last: None, sold_at: vec![], acts: vec![], log: vec![], steps: vec![], ctrl: false, ctrl_downs: 0, moving: vec![], ctrl_clicks: 0 }) }
    }
    fn pass(&self, ms: u64) {
        // A hand that never quite lies still: a touch every so often.
        if self.ways.shaky > 0 && self.t.get() / self.ways.shaky != (self.t.get() + ms) / self.ways.shaky { let p = self.at.get(); self.at.set((p.0 - 70, p.1 + 40)); }
        self.t.set(self.t.get() + ms);
        if let Some((at, hey)) = self.ways.stop {
            if self.t.get() >= at && !self.hit.replace(true) {
                match hey { Hey::Mouse => { let p = self.at.get(); self.at.set((p.0 + 700, p.1 - 90)); } Hey::Nudge => { let p = self.at.get(); self.at.set((p.0 + 160, p.1 - 90)); } Hey::Escape => self.esc.set(true), Hey::OtherWindow => self.away.set(true) }
            }
        }
        let mut s = self.s.borrow_mut();
        if s.win.as_ref().is_some_and(|w| w.gone.is_some_and(|g| self.t.get() >= g)) { s.win = None; }
        let now = self.t.get();
        let due: Vec<_> = s.moving.iter().filter(|m| m.0 <= now).copied().collect();
        s.moving.retain(|m| m.0 > now);
        drop(s);
        for (_, id, out) in due { self.moved(id, out); }
    }
    /// The server's answer to a Ctrl+click.
    fn moved(&self, id: usize, out: bool) {
        if !out {
            let last = self.s.borrow().last;
            let there = self.s.borrow().bag.iter().any(|i| i.id == id);
            if let (Some((n, orb)), true) = (last, there) { self.list(id, n, orb); }
            return;
        }
        let mut s = self.s.borrow_mut();
        let Some(it) = s.shop.iter().find(|i| i.id == id).cloned() else { return };
        if let Some((x, y)) = Self::room(&s.bag, it.w, it.h, (12, 5), true) {
            s.shop.retain(|i| i.id != id);
            s.bag.push(Thing { x, y, ..it });
        }
    }
    fn send(&self, id: usize, out: bool) {
        let n = { let mut s = self.s.borrow_mut(); s.ctrl_clicks += 1; s.ctrl_clicks };
        if self.ways.miss > 0 && n % self.ways.miss == 0 { return; }
        if self.ways.lag == 0 { return self.moved(id, out); }
        self.s.borrow_mut().moving.push((self.t.get() + self.ways.lag, id, out));
    }
    fn act(&self, what: String) { self.s.borrow_mut().acts.push((self.t.get(), what)); }
    fn square(origin: (f32, f32), n: (u32, u32), p: (i32, i32)) -> Option<(u32, u32)> {
        let (x, y) = ((p.0 as f32 - origin.0) / 105.0, (p.1 as f32 - origin.1) / 105.0);
        (x >= 0.0 && y >= 0.0 && x < n.0 as f32 && y < n.1 as f32).then_some((x as u32, y as u32))
    }
    fn bag_square(p: (i32, i32)) -> Option<(u32, u32)> { Self::square((2545.0, 1182.0), (12, 5), p) }
    fn shop_square(p: (i32, i32)) -> Option<(u32, u32)> { Self::square((36.0, 325.0), (12, 12), p) }
    fn scene(&self) -> Scene {
        let (s, t) = (self.s.borrow(), self.t.get());
        let Some(w) = s.win.as_ref().filter(|w| t >= w.open) else { return Scene::default() };
        let all = if w.bag { &s.bag } else { &s.shop };
        let name = all.iter().find(|x| x.id == w.id).map(|x| x.name.to_string()).unwrap_or_default();
        // The tooltip of the item under the mouse, over the name.
        let name = if self.ways.tip && Self::bag_square(self.at.get()).is_some() { String::new() } else { name };
        let light = if t >= w.open + self.ways.fade { 100 } else { 25 * (1 + 3 * (t - w.open) / self.ways.fade) as u32 };
        Scene { shown: Some((name, w.orb, w.number.clone(), w.selected, w.focus && t / 530 % 2 == 0, w.list.is_some_and(|l| t >= l))), light, tall: self.tall(w), low: w.low }
    }
    fn tall(&self, w: &PriceWin) -> bool { let s = self.s.borrow(); s.bag.iter().chain(&s.shop).any(|i| i.id == w.id && i.h >= 3) }
    /// Free squares for this size, row by row. GUESS for the bag: the real one fills columns first.
    fn room(all: &[Thing], w: u32, h: u32, size: (u32, u32), columns: bool) -> Option<(u32, u32)> {
        let free = |x: u32, y: u32| x + w <= size.0 && y + h <= size.1 && !(x..x + w).any(|a| (y..y + h).any(|b| all.iter().any(|t| t.on(a, b))));
        if columns { (0..size.0).flat_map(|x| (0..size.1).map(move |y| (x, y))).find(|p| free(p.0, p.1)) }
        else { (0..size.1).flat_map(|y| (0..size.0).map(move |x| (x, y))).find(|p| free(p.0, p.1)) }
    }
    fn list(&self, id: usize, n: u32, orb: usize) -> bool {
        let mut s = self.s.borrow_mut();
        if let Some(i) = s.bag.iter().position(|x| x.id == id) {
            let Some((x, y)) = (if self.ways.full { None } else { Self::room(&s.shop, s.bag[i].w, s.bag[i].h, (12, 12), false) }) else { return false };
            let mut t = s.bag.remove(i);
            (t.x, t.y) = (x, y);
            s.shop.push(t);
        }
        let Some(t) = s.shop.iter_mut().find(|x| x.id == id) else { return false };
        (t.n, t.orb, t.locked) = (n, orb, true);
        s.last = Some((n, orb));
        s.sold_at.push((id, n, orb));
        true
    }
    fn open(&self, id: usize, bag: bool, n: Option<u32>, orb: usize) {
        let t = self.t.get() + self.ways.box_after;
        self.s.borrow_mut().win = Some(PriceWin { id, bag, open: t, orb, number: n.map(|n| n.to_string()).unwrap_or_default(), selected: n.is_some(), focus: true, list: None, gone: None, orb_clicks: 0, low: false });
    }
    fn click(&self, right: bool) {
        let (p, t, ctrl) = (self.at.get(), self.t.get(), self.s.borrow().ctrl);
        if self.s.borrow().win.is_some() {
            if right || ctrl { return; }
            let mut list = None;
            let tall = self.tall(self.s.borrow().win.as_ref().unwrap());
            {
                let mut s = self.s.borrow_mut();
                let w = s.win.as_mut().unwrap();
                // Not there yet, or fading: it doesn't hear the click. GUESS, what his Chaos Orb trouble looked like.
                if t < w.open + self.ways.fade || w.gone.is_some() { return; }
                let mut q = (p.0 - AT.0, p.1 - AT.1);
                if tall { q.1 += if q.1 < SPLIT { TALLER } else { -TALLER }; }
                let on = |x0: i32, x1: i32, y0: i32, y1: i32| (x0..x1).contains(&q.0) && (y0..y1).contains(&q.1);
                if w.list.is_some_and(|l| t >= l) && on(141, 630, FIRST - 26, FIRST - 26 + 13 * 53) {
                    w.orb = ((q.1 - (FIRST - 26)) as f32 / 52.6) as usize + if w.low { REGAL } else { 0 };
                    w.list = None;
                } else if on(141, 652, 620, 686) {
                    w.orb_clicks += 1;
                    w.low = w.orb > 12;
                    if w.orb_clicks > self.ways.deaf_orb_clicks { w.list = if w.list.is_some() { None } else { Some(t + self.ways.list_after) }; }
                } else if w.list.is_some() { w.list = None; }
                else if on(27, 129, 620, 686) { (w.focus, w.selected) = (true, false); }
                else if on(915, 960, 155, 215) { w.gone = Some(t + self.ways.close_after); }
                else if on(663, 934, 620, 686) && !self.ways.list_stuck { if let Ok(n) = w.number.parse::<u32>() { if n > 0 { list = Some((w.id, n, w.orb)); w.gone = Some(t + self.ways.close_after); } } }
            }
            if let Some((id, n, orb)) = list { self.list(id, n, orb); }
            return;
        }
        if let Some((x, y)) = Self::bag_square(p) {
            let Some(it) = self.s.borrow().bag.iter().find(|i| i.on(x, y)).cloned() else { return };
            if !ctrl { return; }
            if self.ways.ordinary_tab { self.s.borrow_mut().bag.retain(|i| i.id != it.id); return; }
            if self.ways.full { return; }
            let last = self.s.borrow().last;
            match (right, last) { (true, Some(_)) => self.send(it.id, false), _ => self.open(it.id, true, None, last.map_or(EX, |l| l.1)) }
        } else if let Some((x, y)) = Self::shop_square(p) {
            let Some(it) = self.s.borrow().shop.iter().find(|i| i.on(x, y)).cloned() else { return };
            if right && !ctrl && !it.locked { self.open(it.id, false, Some(it.n), it.orb); }
            // GUESS: a locked price keeps the item in the shop too.
            if ctrl && !right && !(it.locked && self.ways.locked_stay) { self.send(it.id, true); }
        }
    }
}

impl World for Pretend {
    fn rect(&self) -> Option<(i32, i32, i32, i32)> { Some(SCREEN) }
    fn in_front(&self) -> bool { !self.away.get() }
    fn to_front(&self) {}
    fn now(&self) -> Duration { Duration::from_millis(self.t.get()) }
    fn sleep(&self, ms: u64) { self.pass(ms); }
    fn shop_speed(&self) -> f32 { 1.0 }
    fn mouse(&self) -> (i32, i32) { self.at.get() }
    fn put_mouse(&self, to: (i32, i32)) -> Result<(), String> { self.at.set(to); self.came.set(self.t.get()); Ok(()) }
    fn escape(&self) -> bool { self.esc.replace(false) }
    fn held(&self, _vk: i32) -> bool { false }
    fn tap(&self, b: enigo::Button) -> Result<(), String> {
        let right = b == enigo::Button::Right;
        self.act(format!("{}{} click at {:?}", if self.s.borrow().ctrl { "ctrl+" } else { "" }, if right { "right" } else { "left" }, self.at.get()));
        self.click(right);
        self.pass(35);
        Ok(())
    }
    fn wheel_up(&self, _: u32) -> Result<(), String> {
        self.act("wheel up".into());
        let (p, t) = (self.at.get(), self.t.get());
        if let Some(w) = self.s.borrow_mut().win.as_mut().filter(|w| !self.ways.dead_wheel && w.list.is_some_and(|l| t >= l) && (AT.0 + 141..AT.0 + 630).contains(&p.0) && p.1 > AT.1 + FIRST) { w.low = false; }
        Ok(())
    }
    fn ctrl(&self, down: bool) -> Result<(), String> { let mut s = self.s.borrow_mut(); s.ctrl = down; s.ctrl_downs += down as u32; Ok(()) }
    fn clear(&self) -> Result<(), String> {
        self.act("clear".into());
        if let Some(w) = self.s.borrow_mut().win.as_mut().filter(|w| w.focus) { w.number.clear(); w.selected = false; }
        Ok(())
    }
    fn type_in(&self, t: &str) -> Result<(), String> {
        self.act(format!("type {t}"));
        let t = if self.ways.lose_digit { &t[1..] } else { t };
        if let Some(w) = self.s.borrow_mut().win.as_mut().filter(|w| w.focus) { if w.selected { w.number.clear(); w.selected = false; } w.number.push_str(t); }
        Ok(())
    }
    fn copy(&self) -> String {
        let text = {
            let s = self.s.borrow();
            let p = self.at.get();
            // The mouse only just got there: the game hasn't seen it yet.
            if s.win.is_some() || self.t.get() < self.came.get() + self.ways.hover { None }
            else if let Some((x, y)) = Self::bag_square(p) { s.bag.iter().find(|i| i.on(x, y)).map(|i| i.text()) }
            else { Self::shop_square(p).and_then(|(x, y)| s.shop.iter().find(|i| i.on(x, y)).map(|i| i.text())) }
        };
        self.pass(if text.is_some() { 30 } else { 300 });
        text.unwrap_or_default()
    }
    fn grab(&self, x: i32, y: i32, w: i32, h: i32) -> Result<screen::Grab, String> {
        let g = |px| screen::Grab { px, w, h, x, y, lines: vec![], mouse: (0, 0) };
        // The whole part is only grabbed to keep a picture of it.
        if h > 80 { return Ok(g(vec![])); }
        let row = Pic { px: read(&self.scene()).1, w: 960, h: 80 };
        let (l, t) = (x - AT.0, y - AT.1 - (ROW + if self.scene().tall { TALLER } else { 0 } - 40));
        self.pass(8);
        Ok(g((0..h).flat_map(|r| row.px[row.row(l, t + r, w)].to_vec()).collect()))
    }
    fn read(&self, x: i32, y: i32, w: i32, h: i32) -> Result<screen::Grab, String> {
        if h < 200 {
            // Only the name's part of it.
            let p = paint(&self.scene());
            let px = (0..h).flat_map(|r| p.px[p.row(x - AT.0, y - AT.1 + r, w)].to_vec()).collect();
            self.pass(30);
            return Ok(screen::Grab { px: vec![], w, h, x, y, lines: screen::read_bgra(px, w, h).unwrap(), mouse: (0, 0) });
        }
        assert_eq!((x, y, w, h), (AT.0, AT.1, 960, 1500));
        let mut lines = read(&self.scene()).0;
        // The name lost in the whole picture.
        if self.ways.blind { lines.retain(|l| !(330.0..450.0).contains(&l.1[1])); }
        self.pass(70);
        Ok(screen::Grab { px: vec![], w, h, x, y, lines, mouse: (0, 0) })
    }
    fn colours(&self, at: &[(i32, i32)]) -> Result<Vec<[u8; 3]>, String> {
        let s = self.s.borrow();
        let see = |p: &Pic, o: (i32, i32), (x, y): (i32, i32)| { let i = (((y - o.1) * p.w + x - o.0) * 4) as usize; [p.px[i + 2], p.px[i + 1], p.px[i]] };
        Ok(at.iter().map(|&p| {
            // The colours of a full and an empty square in his pictures.
            if let Some((x, y)) = Self::bag_square(p) {
                let to = if s.bag.iter().any(|i| i.on(x, y)) { 2 } else { 9 };
                see(&BAG_PIC, (2540, 1150), (p.0 + (to - x as i32) * 105, p.1 - y as i32 * 105))
            } else if let Some((x, y)) = Self::shop_square(p) {
                let to = if s.shop.iter().any(|i| i.on(x, y)) { 1 } else { 5 };
                see(&TAB_PIC, (0, 325), (p.0 + (to - x as i32) * 105, p.1 - y as i32 * 105))
            } else { [0, 0, 0] }
        }).collect())
    }
    fn ask(&self, _a: Ask) -> Result<(), String> { Ok(()) }
    fn answer(&self, _id: u32) -> Option<Answer> {
        Some(match self.price { Some((n, c)) => Answer { n: Some(n), cur: Some(c.into()), from: None, error: None }, None => Answer { n: None, cur: None, from: None, error: Some("No price".into()) } })
    }
    fn log(&self, what: &str) { self.s.borrow_mut().log.push(format!("{} {what}", self.t.get())); }
    fn note(&self, _text: String, _secs: u64) {}
    fn step(&self, s: Step) { self.s.borrow_mut().steps.push((s.id, s.state, s.why)); }
    fn keep(&self, _g: screen::Grab, _why: &str) {}
}

// ---------- The tests ----------

const COIN: &str = "Prospero's Coin";
const RING: &str = "Storm Whorl\nRuby Ring";

fn sells(w: &Pretend, prices: &[(u32, usize)]) -> Vec<Sell> {
    w.s.borrow().bag.iter().zip(prices).map(|(t, (n, orb))| Sell { id: t.id.to_string(), name: t.name.replace('\n', " "), x: t.x, y: t.y, text: t.text(), n: *n, cur: cur(*orb).into(), also: vec![] }).collect()
}
fn jobs(w: &Pretend, prices: &[(u32, usize)]) -> Vec<Job> {
    w.s.borrow().shop.iter().zip(prices).map(|(t, (n, orb))| Job { id: t.id.to_string(), name: t.name.replace('\n', " "), x: t.x, y: t.y, w: t.w, h: t.h, old_n: t.n as f64, old_cur: cur(t.orb).into(), n: *n, cur: cur(*orb).into() }).collect()
}
/// Whatever happened, nothing may be for sale at a price that wasn't asked for.
fn only_right_prices(w: &Pretend, want: &[(usize, u32, usize)], what: &str) {
    for l in &w.s.borrow().sold_at { assert!(want.contains(l), "{what}: listed {l:?}, wanted {want:?}\n{:#?}", w.s.borrow().log); }
}
/// After he took over, nothing more is clicked or typed (a click already on its way down may finish).
fn hands_off(w: &Pretend, what: &str) {
    let Some((at, _)) = w.ways.stop else { return };
    for a in &w.s.borrow().acts { assert!(a.0 <= at + 5, "{what}: {} at {} ms, he took over at {at}", a.1, a.0); }
}
fn four() -> Vec<Thing> { vec![thing(1, COIN, 0, 0), thing(2, RING, 1, 0), thing(3, COIN, 0, 3), thing(4, COIN, 11, 4)] }
const FOUR: [(u32, usize); 4] = [(1, CHAOS), (15, EX), (7, CHAOS), (120, DIV)];
fn wanted(p: &[(u32, usize)]) -> Vec<(usize, u32, usize)> { p.iter().enumerate().map(|(i, p)| (i + 1, p.0, p.1)).collect() }

#[test]
fn sells_at_the_prices_asked() {
    let w = Pretend::new(four(), vec![], Ways::default());
    let said = sell(&w, &sells(&w, &FOUR), false, false);
    assert_eq!(said, Ok("Finished: 4 listed.".into()), "{:#?}", w.s.borrow().log);
    assert_eq!(w.s.borrow().sold_at, wanted(&FOUR));
}

/// His Thunderstep boots (28 Dec 2026): the box's name read as nothing. Under the tooltip the mouse moves aside; lost by
/// the reader, that part is read alone. And another item's name still stops it.
#[test]
fn sells_when_the_name_reads_as_nothing() {
    let bag = || vec![thing(1, "Thunderstep Studded Boots", 1, 2), thing(2, RING, 4, 0), thing(3, COIN, 0, 3)];
    let p = [(9, CHAOS), (15, EX), (7, CHAOS)];
    for (what, ways) in [("tooltip", Ways { tip: true, ..Default::default() }), ("reader", Ways { blind: true, ..Default::default() })] {
        let w = Pretend::new(bag(), vec![], ways.clone());
        assert_eq!(sell(&w, &sells(&w, &p), false, false), Ok("Finished: 3 listed.".into()), "{what}: {:#?}", w.s.borrow().log);
        assert_eq!(w.s.borrow().sold_at, wanted(&p), "{what}");
        let w = Pretend::new(bag(), vec![], ways);
        let mut j = sells(&w, &p[..1]);
        j[0].name = "Storm Whorl Ruby Ring".into();
        assert!(sell(&w, &j, false, false).unwrap_err().contains("not Storm Whorl"), "{what}");
        assert!(w.s.borrow().sold_at.is_empty(), "{what}");
    }
}

#[test]
fn quick_add_lists_at_the_last_price() {
    let w = Pretend::new(four(), vec![], Ways::default());
    let p = [(1, CHAOS); 4];
    assert_eq!(sell(&w, &sells(&w, &p), false, true), Ok("Finished: 4 listed.".into()));
    // The quick-add sweep now lists the extras in a random human order (rows / columns / spiral),
    // so compare the set of listings without caring which order they went in.
    let (mut got, mut exp) = (w.s.borrow().sold_at.clone(), wanted(&p)); got.sort(); exp.sort();
    assert_eq!(got, exp);
    // One price box, then three Ctrl+right-clicks.
    assert_eq!(w.s.borrow().acts.iter().filter(|a| a.1.starts_with("ctrl+right")).count(), 3);
    // Two prices: never the first one's on the second.
    let w = Pretend::new(four(), vec![], Ways::default());
    let p = [(1, CHAOS), (1, CHAOS), (2, CHAOS), (2, EX)];
    assert_eq!(sell(&w, &sells(&w, &p), false, true), Ok("Finished: 4 listed.".into()));
    assert_eq!(w.s.borrow().sold_at, wanted(&p));
}

#[test]
fn a_quick_game() { slow_or_deaf(0); }
#[test]
fn a_slow_game() { slow_or_deaf(400); }
#[test]
fn a_very_slow_game() { slow_or_deaf(1200); }
fn slow_or_deaf(box_after: u64) {
    let mut bad = vec![];
    { for fade in [0, 300, 900] { for list_after in [0, 300, 900] { for deaf in [0, 1, 2] {
        let ways = Ways { box_after, fade, list_after, deaf_orb_clicks: deaf, ..Default::default() };
        let what = format!("{ways:?}");
        let w = Pretend::new(four(), vec![], ways);
        let said = sell(&w, &sells(&w, &FOUR[..2]), false, false);
        only_right_prices(&w, &wanted(&FOUR), &what);
        let r = Pretend::new(vec![], shop_of(), w.ways.clone());
        let again = reprice(&r, &jobs(&r, &LOWER[..2]), false, false);
        only_right_prices(&r, &wanted(&LOWER), &what);
        if again != Ok("Finished: 2 changed.".into()) { bad.push(format!("box {box_after} fade {fade} list {list_after} deaf {deaf}, reprice: {again:?} {:?}", r.s.borrow().steps)); }
        if said.is_err() { bad.push(format!("box {box_after} fade {fade} list {list_after} deaf {deaf}: {said:?}")); }
    } } } }
    println!("{} of 54 stopped: {bad:#?}", bad.len());
    assert!(bad.is_empty());
}

#[test]
fn stops_when_he_takes_over() {
    for hey in [Hey::Mouse, Hey::Escape, Hey::OtherWindow] { for at in (40..9000).step_by(97) {
        // Before it starts, a moving mouse is only waited for.
        if matches!(hey, Hey::Mouse) && at <= STILL + 20 { continue; }
        let what = format!("{hey:?} at {at}");
        let w = Pretend::new(four(), vec![], Ways { stop: Some((at, hey)), ..Default::default() });
        let said = sell(&w, &sells(&w, &FOUR), false, at % 2 == 0);
        // (Unless everything was in already.)
        assert!(said.is_err() || !w.hit.get() || w.s.borrow().sold_at.len() == 4, "{what}: {said:?}");
        hands_off(&w, &what);
        only_right_prices(&w, &wanted(&FOUR), &what);
        assert!(!w.s.borrow().ctrl, "{what}: Ctrl left down");
    } }
}

#[test]
fn when_the_game_does_something_else() {
    let try_it = |ways: Ways| { let w = Pretend::new(four(), vec![], ways); let r = sell(&w, &sells(&w, &FOUR), false, false); let n = w.s.borrow().sold_at.len(); (r, n, w) };
    let (r, n, _) = try_it(Ways { lose_digit: true, ..Default::default() });
    assert!(r.is_err() && n == 0, "a lost digit: {r:?}");
    let (r, n, _) = try_it(Ways { full: true, ..Default::default() });
    assert!(r.is_err() && n == 0, "{r:?}");
    // Only the first one goes into the wrong tab.
    let (r, _, w) = try_it(Ways { ordinary_tab: true, ..Default::default() });
    assert!(r.is_err() && w.s.borrow().bag.len() == 3, "{r:?}");
    let (r, n, _) = try_it(Ways { list_stuck: true, ..Default::default() });
    assert!(r.is_err() && n == 0, "{r:?}");
    // The bag changed since it was read.
    let w = Pretend::new(four(), vec![], Ways::default());
    let j = sells(&w, &FOUR);
    w.s.borrow_mut().bag[1].id = 9;
    assert_eq!(sell(&w, &j, false, false), Ok("Finished: 3 listed, 1 skipped.".into()));
}

fn shop_of() -> Vec<Thing> { vec![asks(thing(1, COIN, 0, 0), 5, CHAOS), asks(thing(2, RING, 1, 0), 40, EX), asks(thing(3, COIN, 0, 1), 1, DIV), asks(thing(4, COIN, 11, 11), 12, CHAOS), asks(thing(5, COIN, 3, 7), 9, CHAOS)] }
const LOWER: [(u32, usize); 5] = [(4, CHAOS), (36, EX), (11, CHAOS), (10, CHAOS), (8, CHAOS)];

#[test]
fn reprices_a_tab() {
    let w = Pretend::new(vec![], shop_of(), Ways::default());
    assert_eq!(reprice(&w, &jobs(&w, &LOWER), false, false), Ok("Finished: 5 changed.".into()), "{:#?}", w.s.borrow().log);
    assert_eq!(w.s.borrow().sold_at, wanted(&LOWER));
    // One sold, one locked, one that isn't at the price it should be.
    let w = Pretend::new(vec![], shop_of(), Ways::default());
    let j = jobs(&w, &LOWER);
    { let mut s = w.s.borrow_mut(); s.shop[1].locked = true; s.shop[3].n = 11; s.shop.remove(0); }
    assert_eq!(reprice(&w, &j, false, false), Ok("Finished: 2 changed, 3 skipped.".into()), "{:#?}", w.s.borrow().steps);
    only_right_prices(&w, &wanted(&LOWER), "mixed");
    // Another tab is open.
    let w = Pretend::new(vec![], vec![thing(1, COIN, 6, 6)], Ways::default());
    assert!(reprice(&w, &j, false, false).is_err() && w.s.borrow().acts.is_empty());
}

#[test]
fn repricing_stops_when_he_takes_over() {
    for hey in [Hey::Mouse, Hey::Escape, Hey::OtherWindow] { for at in (40..9000).step_by(131) {
        // Before it starts, a moving mouse is only waited for.
        if matches!(hey, Hey::Mouse) && at <= STILL + 20 { continue; }
        let what = format!("{hey:?} at {at}");
        let w = Pretend::new(vec![], shop_of(), Ways { stop: Some((at, hey)), ..Default::default() });
        let said = reprice(&w, &jobs(&w, &LOWER), false, false);
        assert!(said.is_err() || !w.hit.get() || w.s.borrow().sold_at.len() == 5, "{what}: {said:?}");
        hands_off(&w, &what);
        only_right_prices(&w, &wanted(&LOWER), &what);
    } }
}

#[test]
fn reads_the_bag() {
    let mut b = four();
    b.push(Thing { w: 2, h: 3, ..thing(5, RING, 5, 1) });
    let w = Pretend::new(b, vec![], Ways::default());
    let got = read_bag(&w).unwrap();
    assert_eq!(got.iter().map(|i| (i.x, i.y, i.cells.len())).collect::<Vec<_>>(), [(0, 0, 1), (1, 0, 1), (5, 1, 6), (0, 3, 1), (11, 4, 1)]);
    assert!(w.s.borrow().acts.is_empty(), "looking never clicks");
}

#[test]
fn the_shop_key_fills_in_and_leaves_the_click() {
    let mut w = Pretend::new(four(), vec![], Ways::default());
    w.price = Some((3, "chaos"));
    w.at.set(bag_at(SCREEN, 0.5, 0.5));
    assert!(fill_box(&w, "L".into()).unwrap().starts_with("3 Chaos Orb"));
    let s = w.s.borrow();
    let b = s.win.as_ref().unwrap();
    assert_eq!((b.number.as_str(), b.orb, s.sold_at.len()), ("3", CHAOS, 0));
}

/// A body armour's box is taller (23 Dec: Queen of the Forest, its orb was looked for 114 pixels too high).
#[test]
fn the_shop_key_in_a_tall_box() {
    for (n, cur, orb) in [(5, "exalted", EX), (3, "chaos", CHAOS), (12, "divine", DIV)] {
        let coat = Thing { w: 2, h: 3, ..thing(1, RING, 0, 0) };
        let mut w = Pretend::new(vec![coat], vec![], Ways::default());
        w.price = Some((n, cur));
        w.at.set(bag_at(SCREEN, 0.5, 0.5));
        let said = fill_box(&w, "L".into());
        assert!(said.is_ok(), "{said:?} {:?}", w.s.borrow().log);
        let s = w.s.borrow();
        let b = s.win.as_ref().unwrap();
        assert_eq!((b.number.parse(), b.orb, s.sold_at.len()), (Ok(n), orb, 0));
    }
}

/// The last price was in Orbs of Chance, so the list opens below the orbs we use (26 Dec, his Damnation Prism).
#[test]
fn the_shop_key_when_the_list_opens_further_down() {
    for dead_wheel in [false, true] { for list_after in [80, 500] { for (n, cur, orb) in [(5, "exalted", EX), (3, "chaos", CHAOS), (2, "divine", DIV)] {
        let mut w = Pretend::new(vec![thing(1, RING, 0, 0)], vec![], Ways { dead_wheel, list_after, ..Default::default() });
        w.s.borrow_mut().last = Some((1, CHANCE));
        w.price = Some((n, cur));
        w.at.set(bag_at(SCREEN, 0.5, 0.5));
        let said = fill_box(&w, "L".into());
        let s = w.s.borrow();
        assert!(said.is_ok(), "{dead_wheel} {list_after} {cur}: {said:?} {:#?}", s.log);
        let b = s.win.as_ref().unwrap();
        assert_eq!((b.number.parse(), b.orb, s.sold_at.len()), (Ok(n), orb, 0), "{:#?}", s.log);
    } } }
}

/// His way of repricing: everything ends up back in the shop, at its new price.
#[test]
fn out_and_back_in() {
    let run = |bag: Vec<Thing>, shop: Vec<Thing>, p: &[(u32, usize)], ways: Ways| {
        let w = Pretend::new(bag, shop, ways);
        let mut j = jobs(&w, p);
        j.sort_by(|a, b| (&a.cur, a.n).cmp(&(&b.cur, b.n)));
        let r = relist(&w, &j, false, false);
        (r, w)
    };
    // All one price: one price box, the rest Ctrl+right-click.
    let one = [(2, CHAOS); 5];
    let (r, w) = run(four().into_iter().map(|t| Thing { id: t.id + 50, ..t }).collect(), shop_of(), &one, Ways::default());
    assert_eq!(r, Ok("Finished: 5 changed.".into()), "{:#?}", w.s.borrow().log);
    let s = w.s.borrow();
    assert_eq!((s.sold_at.len(), s.bag.len(), s.shop.len()), (5, 4, 5));
    assert!(s.sold_at.iter().all(|l| (l.1, l.2) == (2, CHAOS)));
    assert_eq!(s.acts.iter().filter(|a| a.1.starts_with("ctrl+right")).count(), 4);
    // Ctrl held once for all of them out, once for the first one's price box, once for the rest.
    assert_eq!(s.ctrl_downs, 3);
    drop(s);
    // A server that takes its time, and clicks that don't land.
    for lag in [0, 60, 250, 600] { for miss in [0, 2, 3] {
        let (r, w) = run(four().into_iter().map(|t| Thing { id: t.id + 50, ..t }).collect(), shop_of(), &one, Ways { lag, miss, ..Default::default() });
        assert_eq!(r, Ok("Finished: 5 changed.".into()), "lag {lag} miss {miss} {:#?}", w.s.borrow().log);
        let s = w.s.borrow();
        assert_eq!((s.bag.len(), s.shop.len()), (4, 5));
        assert!(s.bag.iter().all(|t| t.id > 50), "his own things stay in the bag");
        assert!(s.sold_at.iter().all(|l| (l.1, l.2) == (2, CHAOS)));
    } }
    // Different prices.
    let (r, w) = run(vec![], shop_of(), &LOWER, Ways::default());
    assert_eq!(r, Ok("Finished: 5 changed.".into()));
    only_right_prices(&w, &wanted(&LOWER), "different");
    // A bag with three free squares: two rounds.
    let packed: Vec<Thing> = (0..57).map(|i| thing(100 + i as usize, COIN, i % 12, i / 12)).collect();
    let (r, w) = run(packed, shop_of(), &LOWER, Ways::default());
    assert_eq!(r, Ok("Finished: 5 changed.".into()));
    only_right_prices(&w, &wanted(&LOWER), "small bag");
    assert_eq!(w.s.borrow().bag.len(), 57);
    // No room, or no bag: nothing is touched.
    let (r, w) = run((0..60).map(|i| thing(100 + i as usize, COIN, i % 12, i / 12)).collect(), shop_of(), &LOWER, Ways::default());
    assert!(r.is_err() && w.s.borrow().acts.is_empty(), "{r:?}");
    // One is locked and stays; big ones too.
    let mut shop = shop_of();
    shop[1].locked = true;
    shop.push(asks(Thing { w: 2, h: 3, ..thing(6, RING, 5, 2) }, 9, CHAOS));
    let six = [LOWER[0], LOWER[1], LOWER[2], LOWER[3], LOWER[4], (8, CHAOS)];
    let (r, w) = run(four().into_iter().map(|t| Thing { id: t.id + 50, ..t }).collect(), shop, &six, Ways::default());
    assert_eq!(r, Ok("Finished: 5 changed, 1 skipped.".into()), "{:#?}", w.s.borrow().log);
    only_right_prices(&w, &wanted(&six), "locked and big");
    // A lost digit: it stops, says what's in the bag, and nothing is for sale at a wrong price.
    let (r, w) = run(vec![], shop_of(), &LOWER, Ways { lose_digit: true, ..Default::default() });
    assert!(r.clone().unwrap_err().ends_with("One is in your bag, not for sale."), "{r:?}");
    assert!(w.s.borrow().sold_at.is_empty());
}

#[test]
fn out_and_back_in_stops_when_he_takes_over() {
    for hey in [Hey::Mouse, Hey::Escape, Hey::OtherWindow] { for at in (40..11000).step_by(127) {
        // Before it starts, a moving mouse is only waited for.
        if matches!(hey, Hey::Mouse) && at <= STILL + 20 { continue; }
        let what = format!("{hey:?} at {at}");
        // Every price its own, and all the same.
        let want = if at % 2 == 0 { LOWER } else { [(2, CHAOS); 5] };
        let w = Pretend::new(vec![], shop_of(), Ways { stop: Some((at, hey)), ..Default::default() });
        let mut j = jobs(&w, &want);
        j.sort_by(|a, b| (&a.cur, a.n).cmp(&(&b.cur, b.n)));
        let said = relist(&w, &j, false, false);
        assert!(said.is_err() || !w.hit.get() || w.s.borrow().sold_at.len() == 5, "{what}: {said:?}");
        hands_off(&w, &what);
        only_right_prices(&w, &wanted(&want), &what);
        let s = w.s.borrow();
        assert_eq!(s.bag.len() + s.shop.len(), 5, "{what}: nothing goes missing");
        assert!(!s.ctrl, "{what}: Ctrl left down");
    } }
}

/// 25 Dec, his two tries at speed 1.5: the game copied nothing for a mouse that only just arrived, and his hand was still
/// on the mouse as it began.
#[test]
fn a_game_slow_to_see_the_mouse_and_a_hand_still_moving() {
    for hover in [30, 100, 300] {
        let w = Pretend::new(vec![], shop_of(), Ways { hover, ..Default::default() });
        assert_eq!(relist(&w, &jobs(&w, &[(2, CHAOS); 5]), false, false), Ok("Finished: 5 changed.".into()), "hover {hover}: {:#?}", w.s.borrow().log);
        let w = Pretend::new(four(), vec![], Ways { hover, ..Default::default() });
        assert_eq!(read_bag(&w).unwrap().len(), 4);
        assert_eq!(sell(&w, &sells(&w, &FOUR), false, false), Ok("Finished: 4 listed.".into()));
    }
    let w = Pretend::new(vec![], shop_of(), Ways { stop: Some((100, Hey::Mouse)), ..Default::default() });
    assert_eq!(relist(&w, &jobs(&w, &[(2, CHAOS); 5]), false, false), Ok("Finished: 5 changed.".into()));
}

/// 26 Dec: "it's saying you stopped your mouse every single time". A nudge, whenever it comes, only holds it up, and so does
/// a hand that keeps touching the mouse: everything still goes in, at the right prices.
fn nudged(ways: &Ways, what: &str) {
    {
        let w = Pretend::new(four(), vec![], ways.clone());
        assert_eq!(read_bag(&w).map(|b| b.len()), Ok(4), "{what}: reading");
        let w = Pretend::new(four(), vec![], ways.clone());
        assert_eq!(sell(&w, &sells(&w, &FOUR), false, false), Ok("Finished: 4 listed.".into()), "{what}: {:#?}", w.s.borrow().log);
        only_right_prices(&w, &wanted(&FOUR), what);
        let w = Pretend::new(vec![], shop_of(), ways.clone());
        assert_eq!(reprice(&w, &jobs(&w, &LOWER), false, false), Ok("Finished: 5 changed.".into()), "{what}: {:#?}", w.s.borrow().log);
        only_right_prices(&w, &wanted(&LOWER), what);
    }
}
#[test]
fn an_early_nudge_only_holds_it_up() { for at in (20..3500).step_by(173) { nudged(&Ways { stop: Some((at, Hey::Nudge)), ..Default::default() }, &format!("nudge at {at}")); } }
#[test]
fn a_late_nudge_only_holds_it_up() { for at in (3500..7000).step_by(181) { nudged(&Ways { stop: Some((at, Hey::Nudge)), ..Default::default() }, &format!("nudge at {at}")); } }
#[test]
fn a_shaky_hand_only_holds_it_up() { for shaky in [330, 470, 900, 2100] { nudged(&Ways { shaky, ..Default::default() }, &format!("shaky {shaky}")); } }

/// Stopped while taking them out: only what left the shop is said to be in the bag.
#[test]
fn only_what_came_out_is_said_to_be_in_the_bag() {
    let mut some = 0;
    for at in (STILL + 30..1500).step_by(13) {
        let w = Pretend::new(vec![], shop_of(), Ways { stop: Some((at, Hey::Escape)), ..Default::default() });
        if relist(&w, &jobs(&w, &[(2, CHAOS); 5]), false, false).is_ok() { continue; }
        let s = w.s.borrow();
        if !s.sold_at.is_empty() || s.win.is_some() { continue; }
        let mut said: Vec<String> = s.steps.iter().filter(|x| x.1 == "stop").map(|x| x.0.clone()).collect();
        let mut there: Vec<String> = s.bag.iter().map(|t| t.id.to_string()).collect();
        (said.sort(), there.sort());
        assert_eq!(said, there, "at {at}");
        some += (1..5).contains(&there.len()) as u32;
    }
    assert!(some > 0, "never stopped halfway");
}

/// Nightly check (tools/night): what every saved picture reads as now. PICS_DIR=<folder of .png>, PICS_OUT=<file.json>.
/// The script compares it with what they read as before; a price box is also held to what its note says was filled in.
#[test]
#[ignore]
fn saved_pictures() {
    let (Ok(dir), Ok(to)) = (std::env::var("PICS_DIR"), std::env::var("PICS_OUT")) else { return };
    let mut files: Vec<_> = std::fs::read_dir(dir).unwrap().flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|e| e == "png")).collect();
    files.sort();
    let next = std::sync::atomic::AtomicUsize::new(0);
    let all = Mutex::new(serde_json::Map::new());
    // A few at a time: he may be using the PC.
    thread::scope(|s| for _ in 0..4 { s.spawn(|| while let Some(f) = files.get(next.fetch_add(1, Ordering::Relaxed)) {
        let Ok(i) = image::open(f) else { continue };
        let i = i.to_rgba8();
        let p = Pic { w: i.width() as i32, h: i.height() as i32, px: i.pixels().flat_map(|p| [p[2], p[1], p[0], 255]).collect() };
        let mut out = serde_json::json!({ "size": [p.w, p.h] });
        let lines = match screen::read_bgra(p.px.clone(), p.w, p.h) { Ok(l) => l, Err(e) => { out["error"] = e.to_string().into(); vec![] } };
        // The shop tools' own pictures are the middle of a 4K screen, full pictures the whole of it.
        if let Some(b) = find_box(&lines, 1.0, None) {
            let (x, y, w, h) = number_area(&b, 1.0);
            let n = (x >= 0 && y >= 0 && x + w <= p.w && y + h <= p.h).then(|| read_number(&(y..y + h).flat_map(|r| p.px[p.row(x, r, w)].to_vec()).collect::<Vec<_>>(), w, h)).flatten();
            out["box"] = serde_json::json!({ "name": b.name, "orb": b.orb, "number": n, "list": b.list.iter().map(|o| &o.0).collect::<Vec<_>>() });
        }
        if (p.w, p.h) == (3840, 2160) {
            let see = |at: Vec<(i32, i32)>, side: usize| full_squares(&at.iter().map(|(x, y)| { let i = ((y * p.w + x) * 4) as usize; [p.px[i + 2], p.px[i + 1], p.px[i]] }).collect::<Vec<_>>())
                .chunks(side).map(|r| r.iter().map(|f| if *f { '#' } else { '.' }).collect::<String>()).collect::<Vec<_>>();
            out["bag"] = see(bag_corners(SCREEN), 12).into();
            out["tab"] = see(corners(SCREEN, 12), 12).into();
        }
        out["lines"] = lines.iter().map(|l| l.0.clone()).collect::<Vec<_>>().into();
        all.lock().unwrap().insert(f.file_stem().unwrap().to_string_lossy().into(), out);
    }); });
    let all = all.into_inner().unwrap();
    println!("{} pictures read", all.len());
    std::fs::write(to, serde_json::to_string_pretty(&all).unwrap()).unwrap();
}

/// Dev check: PRETEND_PICS=<folder> keeps what the pretend game looks like.
#[test]
#[ignore]
fn pretend_pictures() {
    let Ok(dir) = std::env::var("PRETEND_PICS") else { return };
    let one = |n: &str, o: usize, num: &str, sel, list, light| Scene { shown: Some((n.into(), o, num.into(), sel, true, list)), light, tall: false, low: false };
    for (i, s) in [Scene::default(), one(COIN, CHAOS, "15", true, false, 100), one(RING, DIV, "120", false, true, 100), one(COIN, EX, "7", false, false, 50)].iter().enumerate() {
        let p = paint(s);
        let px: Vec<u8> = p.px.chunks(4).flat_map(|c| [c[2], c[1], c[0], 255]).collect();
        image::RgbaImage::from_raw(p.w as u32, p.h as u32, px).unwrap().save(std::path::Path::new(&dir).join(format!("{i}.png"))).unwrap();
        println!("{i}: {:?}", find_box(&screen::read_bgra(p.px, p.w, p.h).unwrap(), 1.0, None));
    }
}
