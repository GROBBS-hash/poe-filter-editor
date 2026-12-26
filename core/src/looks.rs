//! Knowing a grid square again by its look (26 Dec 2026, Ritual "Favours"). He asked for prices to be remembered while
//! the window is open: "if I click defer and it messes up because I'm mousing over stuff ... it will remember where the
//! spots were". Each square gets a number for how it looks; the same look later, here or in the next window, gets the
//! same number, so a price once found comes back at once, and a square with something over it (the game's item box) has
//! another number and shows none.

const N: usize = 20;
/// Alike enough to be the same look (1 is identical).
pub const SAME: f32 = 0.93;
const KEEP: usize = 800;

struct Look { id: u32, v: Vec<f32>, seen: u64 }

#[derive(Default)]
pub struct Looks { list: Vec<Look>, next: u32, tick: u64, last: Vec<(Vec<u8>, u32)>, same: (u64, u32) }

/// The square's middle as numbers around 0 with length 1, so a brighter or fainter one counts as the same. Left out:
/// the edge (frames when chosen or under the mouse) and the bottom right, where the ritual mark goes.
fn vector(px: &[u8]) -> Option<Vec<f32>> {
    if px.len() != N * N * 3 { return None; }
    let mut v = Vec::with_capacity(px.len());
    for y in 2..N - 2 { for x in 2..N - 2 {
        if x >= 11 && y >= 11 { continue; }
        for c in 0..3 { v.push(px[(y * N + x) * 3 + c] as f32); }
    } }
    let m = v.iter().sum::<f32>() / v.len() as f32;
    for a in &mut v { *a -= m; }
    let len = v.iter().map(|a| a * a).sum::<f32>().sqrt();
    if len < 1.0 { return None; }
    for a in &mut v { *a /= len; }
    Some(v)
}

/// How alike two squares (20 x 20 RGB) are, -1 to 1.
pub fn alike(a: &[u8], b: &[u8]) -> f32 {
    match (vector(a), vector(b)) { (Some(a), Some(b)) => a.iter().zip(&b).map(|(x, y)| x * y).sum(), _ => 0.0 }
}

impl Looks {
    /// How many times in a row the whole window came to this number (1 the first time).
    pub fn again(&mut self, key: u64) -> u32 {
        self.same = if self.same.0 == key { (key, self.same.1 + 1) } else { (key, 1) };
        self.same.1
    }
    /// A number for each square, 0 for an empty one (`filled` says which aren't). Call it with the whole grid each time.
    pub fn read(&mut self, cells: &[Vec<u8>], filled: &[bool]) -> Vec<u32> {
        self.tick += 1;
        let mut out = Vec::with_capacity(cells.len());
        for (i, px) in cells.iter().enumerate() {
            if !filled.get(i).copied().unwrap_or(false) { out.push(0); continue; }
            if let Some((p, id)) = self.last.get(i) { if p == px && *id != 0 {
                let id = *id;
                if let Some(l) = self.list.iter_mut().find(|l| l.id == id) { l.seen = self.tick; out.push(id); continue; }
            } }
            let Some(v) = vector(px) else { out.push(0); continue };
            // Between two that both fit, the one it had: otherwise it could swap from one read to the next.
            if let Some(l) = self.last.get(i).and_then(|(_, id)| self.list.iter_mut().find(|l| l.id == *id)) {
                if l.v.iter().zip(&v).map(|(x, y)| x * y).sum::<f32>() >= SAME { l.seen = self.tick; out.push(l.id); continue; }
            }
            let best = self.list.iter().enumerate().map(|(k, l)| (k, l.v.iter().zip(&v).map(|(x, y)| x * y).sum::<f32>())).max_by(|a, b| a.1.total_cmp(&b.1));
            out.push(match best {
                Some((k, s)) if s >= SAME => { self.list[k].seen = self.tick; self.list[k].id }
                _ => { self.next += 1; self.list.push(Look { id: self.next, v, seen: self.tick }); self.next }
            });
        }
        if self.list.len() > KEEP { self.list.sort_by_key(|l| std::cmp::Reverse(l.seen)); self.list.truncate(KEEP * 3 / 4); }
        self.last = cells.iter().cloned().zip(out.iter().copied()).collect();
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn square(seed: u32, gain: f32, add: f32) -> Vec<u8> {
        (0..N * N * 3).map(|i| { let k = (i as u32 / 37 + seed * 1000).wrapping_mul(2654435761); let r = ((k ^ (k >> 13)).wrapping_mul(1274126177) >> 24) as f32 / 2.0; (r * gain + add).clamp(0.0, 255.0) as u8 }).collect()
    }
    #[test]
    fn known_again() {
        let mut l = Looks::default();
        let on = vec![true; 3];
        let a = l.read(&[square(1, 1.0, 20.0), square(2, 1.0, 20.0), square(1, 1.0, 20.0)], &on);
        assert_eq!(a[0], a[2]); assert_ne!(a[0], a[1]);
        // Fainter, brighter, somewhere else, or with the ritual mark: the same. Covered: another. Empty: 0.
        let mut marked = square(2, 1.0, 20.0);
        for y in 12..20 { for x in 12..20 { for c in 0..3 { marked[(y * N + x) * 3 + c] = 255; } } }
        assert_eq!(l.read(&[marked, square(1, 0.5, 10.0), square(2, 1.2, 40.0)], &on), vec![a[1], a[0], a[1]]);
        let b = l.read(&[square(9, 1.0, 20.0), square(2, 1.0, 20.0), square(1, 1.0, 20.0)], &[true, true, false]);
        assert!(b[0] != a[0] && b[1] == a[1] && b[2] == 0);
        assert_eq!(l.read(&[square(1, 1.0, 20.0), square(2, 1.0, 20.0), square(1, 1.0, 20.0)], &on), a);
    }
}
