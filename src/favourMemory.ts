/** Ritual "Favours" prices, remembered while they're useful (26 Dec 2026). He asked: "is there any way we can cache
 *  pricing ... if I click defer and it messes up because I'm mousing over stuff ... it will remember where the spots were.
 *  And then if we go to a second ritual window, that cache can go away unless the same items are in the second window."
 *
 *  The app numbers each square by how it looks (core/src/looks.rs): the same look has the same number wherever it is. A
 *  price is remembered by its item's numbers. So: an item seen again, in this window or the next, has its price at once;
 *  one with the game's item box over it has other numbers and shows none; a different item in its place never gets it. */
import type { Priced } from "./Runeshape";

/** `looks`: a number per square, row by row (0: empty). `deferred`: squares with the ritual mark. `mouse`: in the grid. */
export type Glance = { looks: number[]; deferred: [number, number][]; mouse: [number, number] | null };
type Known = { tag: Priced; times: number };
/** `byLook`: item numbers ("2x3:4,5,...") to its price. */
export type Memory = { byLook: Map<string, Known> };
export const emptyMemory = (): Memory => ({ byLook: new Map() });

/** The item's numbers, or null when part of it is an empty square. */
export function lookOf(looks: number[], cols: number, p: { row: number; col: number; w: number; h: number }): string | null {
  const ids: number[] = [];
  for (let r = p.row; r < p.row + p.h; r++) for (let c = p.col; c < p.col + p.w; c++) ids.push(looks[r * cols + c] ?? 0);
  return ids.every((n) => n > 0) ? `${p.w}x${p.h}:${ids.join(",")}` : null;
}

/** After a full read: keep the sure ones. Another name for the same look takes over once it has been read twice. A
 *  Ctrl+D price (`checked`) belongs to that one item on that one square, so it isn't kept here. */
export function remember(m: Memory, tags: Priced[], looks: number[], cols: number) {
  for (const t of tags) {
    if (!t.sure || t.checked) continue;
    const k = lookOf(looks, cols, t);
    if (!k) continue;
    const had = m.byLook.get(k);
    if (had && had.tag.name !== t.name && had.times > 1) { had.times = 1; continue; }
    m.byLook.delete(k);
    m.byLook.set(k, { tag: { ...t, best: false, deferred: false }, times: Math.min(3, (had?.tag.name === t.name ? had.times : 0) + 1) });
  }
  while (m.byLook.size > 300) m.byLook.delete(m.byLook.keys().next().value!);
}

/** What to show now. `tags`: from the last full read; `then`: what the squares looked like at that read. `loose`: deferred
 *  items with no price, for the badge alone. */
export function settle(m: Memory, tags: Priced[], then: number[], g: Glance, cols: number): { tags: Priced[]; loose: [number, number][] } {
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
  // Remembered ones first, the biggest first, so a price can't sit on part of a bigger item.
  const bySize = [...m.byLook].map(([k, v]) => ({ ids: k.slice(k.indexOf(":") + 1).split(","), k, v })).sort((a, b) => b.ids.length - a.ids.length);
  const at = new Map<string, number[]>();
  g.looks.forEach((n, i) => { if (n) { const l = at.get(String(n)); if (l) l.push(i); else at.set(String(n), [i]); } });
  for (const { ids, k, v } of bySize) for (const i of at.get(ids[0]) ?? []) {
    const p = { ...v.tag, row: Math.floor(i / cols), col: i % cols };
    if (p.col + p.w > cols || p.row + p.h > rows || lookOf(g.looks, cols, p) !== k) continue;
    const mine = checked.find((c) => c.row >= p.row && c.row < p.row + p.h && c.col >= p.col && c.col < p.col + p.w);
    put(mine ? { ...mine, row: p.row, col: p.col, w: p.w, h: p.h } : p);
  }
  // Then the ones just read that aren't sure enough to remember, or have a Ctrl+D price.
  for (const t of tags) if (t.checked || !t.sure) { const k = lookOf(g.looks, cols, t); if (k && k === lookOf(then, cols, t)) put(t); }
  // The best of what shows a price.
  const top = out.filter((p) => !p.deferred).reduce<Priced | null>((a, b) => (!a || b.value > a.value ? b : a), null);
  if (top && out.length > 1) top.best = true;
  return { tags: out, loose: g.deferred.filter(([r, c]) => !used.has(`${r},${c}`)) };
}
