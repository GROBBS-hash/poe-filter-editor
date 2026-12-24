//! Click randomness for grid tiles.
//!
//! The shop and bag automation (shop_app.rs) normally aims for the dead centre of a grid square.
//! That makes every click land on the exact same pixel, run after run. This module adds a small
//! random nudge so clicks scatter a little inside the square they're meant for, while still landing
//! comfortably within it.
//!
//! It's deliberately kept as one small module so the behaviour is easy to find and adjust later:
//! change `SPREAD` to scatter more or less, or `nudge` to change the shape of the scatter. It's only
//! meant for grid tiles (inventory / shop squares), not for small fixed buttons like the price box.

use std::cell::Cell;

/// How far a click may wander from the exact centre of a square, as a fraction of one square on each
/// axis. 0.30 leaves a clear margin (about a fifth of a square) from every edge, so a nudged click
/// still lands well inside the square it's meant for. Raise it to scatter more, lower it to scatter
/// less; keep it below 0.5 so clicks can't reach a square's edge.
pub const SPREAD: f32 = 0.30;

/// Nudge a click away from the dead centre of a grid square by a small random amount, so repeated
/// clicks don't all land on the very same pixel. `cell` is one square's size on screen, in pixels;
/// the nudge stays within ±`SPREAD` of a square on each axis.
pub fn nudge(p: (i32, i32), cell: f32) -> (i32, i32) {
    let r = cell * SPREAD;
    let off = || ((next_unit() * 2.0 - 1.0) * r).round() as i32;
    (p.0 + off(), p.1 + off())
}

/// A small wobble of a few pixels, for targets that aren't grid squares: fixed buttons like the price
/// box's List Item / orb / close, the number field, and the resting spots the mouse parks on between
/// moves. `nudge` scatters across a whole square; this only keeps a click off the very same pixel, so
/// it stays small enough never to miss a button. `r` is the most it may move on each axis, in screen
/// pixels. Applied low down in `Hand::go`, so every mouse move the shop automation makes gets it.
pub fn wobble(p: (i32, i32), r: f32) -> (i32, i32) {
    let off = || ((next_unit() * 2.0 - 1.0) * r).round() as i32;
    (p.0 + off(), p.1 + off())
}

/// A random number in [0, 1), for the shop automation's own randomness (which sweep pattern to use,
/// how flicky a move is). Same tiny generator as the click scatter, so there's no extra crate.
pub fn unit() -> f32 { next_unit() }

/// A random number in [0, 1). A tiny xorshift kept here so clicking needs no extra crate; the seed is
/// set once per thread from the clock.
fn next_unit() -> f32 {
    thread_local!(static SEED: Cell<u64> = const { Cell::new(0) });
    SEED.with(|cell| {
        let mut x = cell.get();
        if x == 0 {
            x = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0x9E3779B97F4A7C15, |d| d.as_nanos() as u64)
                | 1;
        }
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        cell.set(x);
        // The top 24 bits, scaled into [0, 1).
        (x >> 40) as f32 / (1u32 << 24) as f32
    })
}
