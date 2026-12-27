/** Ritual "Favours" prices, remembered while they're useful (26 Dec 2026). He asked: "is there any way we can cache
 *  pricing ... if I click defer and it messes up because I'm mousing over stuff ... it will remember where the spots were.
 *  And then if we go to a second ritual window, that cache can go away unless the same items are in the second window."
 *
 *  The app numbers each square by how it looks (core/src/looks.rs): the same look has the same number wherever it is. A
 *  price is remembered by its item's numbers. So: an item seen again, in this window or the next, has its price at once;
 *  one with the game's item box over it has other numbers and shows none; a different item in its place never gets it.
 *
 *  27 Dec: "sometimes it shows some items it didn't show just before, and it was still flickering a bit". The window drains
 *  the colour of all he can't pay for, and gives it back, at nearly every click: other numbers, so every price went until
 *  the next full read. So a price also stays with its square (`spots`) while the shape there is the same, grey or not. */
import type { Priced } from "./Runeshape";

/** `looks`: a number per square, row by row (0: empty). `deferred`: squares with the ritual mark. `mouse`: in the grid. */
export type Glance = { looks: number[]; shapes?: number[]; window?: number; deferred: [number, number][]; mouse: [number, number] | null };
type Known = { tag: Priced; times: number };
/** The item on a square: its price and its shape's numbers. `other`: another name a grey one was read as, once. */
type Spot = { tag: Priced; shape: string; other?: string };
/** `byLook`: item numbers ("2x3:4,5,...") to its price. `spots`: by top left square ("4,0"), for the window open now. */
export type Memory = { byLook: Map<string, Known>; spots: Map<string, Spot>; window: number };
export const emptyMemory = (): Memory => ({ byLook: new Map(), spots: new Map(), window: 0 });

/** Another Ritual window was opened: other items on its squares, so only the looks are kept. */
function windowOf(m: Memory, w?: number) { if (w != null && w > m.window) { m.window = w; m.spots.clear(); } }

/** The item's numbers, or null when part of it is an empty square. */
export function lookOf(looks: number[], cols: number, p: { row: number; col: number; w: number; h: number }): string | null {
  const ids: number[] = [];
  for (let r = p.row; r < p.row + p.h; r++) for (let c = p.col; c < p.col + p.w; c++) ids.push(looks[r * cols + c] ?? 0);
  return ids.every((n) => n > 0) ? `${p.w}x${p.h}:${ids.join(",")}` : null;
}

/** After a full read: keep the sure ones. Another name for the same look takes over once it has been read twice. A
 *  Ctrl+D price (`checked`) belongs to that one item on that one square, so it isn't kept here. */
export function remember(m: Memory, tags: Priced[], looks: number[], cols: number, shapes: number[] = looks, window?: number) {
  windowOf(m, window);
  for (const t of tags) {
    if (!t.sure || t.checked) continue;
    // A read that finished after the next window opened says nothing about that one's squares.
    if (window == null || window === m.window) spot(m, t, lookOf(shapes, cols, t));
    // Grey omens of one shape look alike whatever their colour (a 10 ex one and a 1,786 ex one), so not by their look.
    if (t.grey) continue;
    const k = lookOf(looks, cols, t);
    if (!k) continue;
    const had = m.byLook.get(k);
    if (had && had.tag.name !== t.name && had.times > 1) { had.times = 1; continue; }
    m.byLook.delete(k);
    m.byLook.set(k, { tag: { ...t, best: false, deferred: false }, times: Math.min(3, (had?.tag.name === t.name ? had.times : 0) + 1) });
  }
  while (m.byLook.size > 300) m.byLook.delete(m.byLook.keys().next().value!);
}

function spot(m: Memory, t: Priced, shape: string | null) {
  if (!shape) return;
  const at = `${t.row},${t.col}`, had = m.spots.get(at);
  // Grey says less than the colour it had: another name for it only counts the second time running.
  if (had && had.shape === shape && had.tag.name !== t.name && t.grey && had.other !== t.name) { had.other = t.name; return; }
  for (const [k, s] of m.spots) if (s.tag.row < t.row + t.h && t.row < s.tag.row + s.tag.h && s.tag.col < t.col + t.w && t.col < s.tag.col + s.tag.w) m.spots.delete(k);
  m.spots.set(at, { tag: { ...t, best: false, deferred: false }, shape });
}

/** What to show now. `tags`: from the last full read; `then`: what the squares' shapes were at that read. `loose`: deferred
 *  items with no price, for the badge alone. */
export function settle(m: Memory, tags: Priced[], then: number[], g: Glance, cols: number): { tags: Priced[]; loose: [number, number][] } {
  windowOf(m, g.window);
  const shapes = g.shapes?.length ? g.shapes : g.looks;
  const rows = Math.floor(g.looks.length / cols), mark = new Set(g.deferred.map(([r, c]) => `${r},${c}`));
  const out: Priced[] = [], used = new Set<string>();
  const squares = (p: { row: number; col: number; w: number; h: number }) => Array.from({ length: p.w * p.h }, (_, i) => `${p.row + Math.floor(i / p.w)},${p.col + (i % p.w)}`);
  const put = (p: Priced) => {
    const sq = squares(p);
    if (sq.some((s) => used.has(s))) return;
    sq.forEach((s) => used.add(s));
    out.push({ ...p, best: false, deferred: mark.has(sq[sq.length - 1]) });
  };
  const checked = tags.filter((t) => t.checked);
  const putPriced = (p: Priced) => {
    const mine = checked.find((c) => c.row >= p.row && c.row < p.row + p.h && c.col >= p.col && c.col < p.col + p.w);
    put(mine ? { ...mine, row: p.row, col: p.col, w: p.w, h: p.h } : p);
  };
  // Remembered ones first, the biggest first, so a price can't sit on part of a bigger item.
  const bySize = [...m.byLook].map(([k, v]) => ({ ids: k.slice(k.indexOf(":") + 1).split(","), k, v })).sort((a, b) => b.ids.length - a.ids.length);
  const at = new Map<string, number[]>();
  g.looks.forEach((n, i) => { if (n) { const l = at.get(String(n)); if (l) l.push(i); else at.set(String(n), [i]); } });
  for (const { ids, k, v } of bySize) for (const i of at.get(ids[0]) ?? []) {
    const p = { ...v.tag, row: Math.floor(i / cols), col: i % cols };
    if (p.col + p.w > cols || p.row + p.h > rows || lookOf(g.looks, cols, p) !== k) continue;
    putPriced(p);
  }
  // The ones whose colour went or came back since they were read: the same shape on the same square.
  for (const { tag, shape } of m.spots.values()) if (lookOf(shapes, cols, tag) === shape) putPriced(tag);
  // Then the ones just read that aren't sure enough to remember, or have a Ctrl+D price.
  for (const t of tags) if (t.checked || !t.sure) { const k = lookOf(shapes, cols, t); if (k && k === lookOf(then, cols, t)) put(t); }
  // The best of what shows a price.
  const top = out.filter((p) => !p.deferred).reduce<Priced | null>((a, b) => (!a || b.value > a.value ? b : a), null);
  if (top && out.length > 1) top.best = true;
  return { tags: out, loose: g.deferred.filter(([r, c]) => !used.has(`${r},${c}`)) };
}
