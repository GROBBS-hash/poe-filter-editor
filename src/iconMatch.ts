// Recognising items by their picture (15 Dec 2026, for PoE 2 War Spoils: its stacks show no text, only pictures).
// Each inventory cell (shrunk to N x N by the app) and each candidate's poe.ninja picture are compared; the picture is
// laid over the cell's own background first, and the stack-size corner (top left) is left out.
// Greater/Perfect orbs share the plain orb's picture (the game's own art too), so those come back as one group.

export const N = 20;
/** Left out of the comparison: the stack size (top left); on a deferred item in the Ritual window (`mark`, 19 Dec) also
 *  the game's ritual mark over the bottom right and the white frame some have round the edge. */
const skip = (x: number, y: number, mark = false) => (x < 8 && y < 8) || (mark && (x === 0 || y === 0 || x === N - 1 || y === N - 1 || (x >= 11 && y >= 11)));

export type Rgb = Float32Array; // N*N*3, 0..1
export type Candidate = { name: string; icon: string; value: number };

/** A cell from the app: N*N RGB bytes. */
export function fromBytes(px: number[]): Rgb {
  const f = new Float32Array(N * N * 3);
  for (let i = 0; i < f.length; i++) f[i] = (px[i] ?? 0) / 255;
  return f;
}

/** The cell's background: its darkest corner (the picture covers the corners least). With the ritual mark, a step in
 *  from the two corners it leaves alone. */
export function background(f: Rgb, mark = false): [number, number, number] {
  const at = (x: number, y: number) => { const i = (y * N + x) * 3; return [f[i], f[i + 1], f[i + 2]] as [number, number, number]; };
  const corners = mark ? [at(N - 2, 1), at(1, N - 2)] : [at(N - 1, N - 1), at(N - 1, 0), at(0, N - 1)];
  return corners.reduce((a, b) => (a[0] + a[1] + a[2] <= b[0] + b[1] + b[2] ? a : b));
}

/** Empty War Spoils cells are dark grey; a filled one has a bright picture. */
export function filled(f: Rgb): boolean {
  let bright = 0;
  for (let i = 0; i < N * N; i++) if (f[i * 3] + f[i * 3 + 1] + f[i * 3 + 2] > 1.2) bright++;
  return bright > N * N * 0.12;
}

/** Each picture shrunk to N x N, RGBA 0..1 (straight alpha), loaded once. */
const pics = new Map<string, Promise<Float32Array | null>>();
function picture(url: string): Promise<Float32Array | null> {
  let p = pics.get(url);
  if (!p) {
    p = new Promise((res) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const c = document.createElement("canvas");
          c.width = N; c.height = N;
          const ctx = c.getContext("2d", { willReadFrequently: true })!;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, 0, 0, N, N);
          const d = ctx.getImageData(0, 0, N, N).data;
          res(Float32Array.from(d, (v) => v / 255));
        } catch { res(null); }
      };
      img.onerror = () => res(null);
      img.src = url;
    });
    pics.set(url, p);
  }
  return p;
}

function distance(cell: Rgb, pic: Float32Array, bg: [number, number, number], mark = false): number {
  // The game draws some items brighter than their stored picture (15 Dec: a Precursor Tablet in War Spoils was far
  // lighter, and lost to a fragment). The picture's own pixels get the gain that fits the cell best (0.6x to 1.8x).
  let num = 0, den = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (skip(x, y, mark)) continue;
    const i = y * N + x, a = pic[i * 4 + 3];
    for (let k = 0; k < 3; k++) { const p = pic[i * 4 + k] * a; num += p * (cell[i * 3 + k] - bg[k] * (1 - a)); den += p * p; }
  }
  const g = den > 0 ? Math.min(1.8, Math.max(0.6, num / den)) : 1;
  let s = 0, n = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (skip(x, y, mark)) continue;
    const i = y * N + x, a = pic[i * 4 + 3];
    for (let k = 0; k < 3; k++) s += (cell[i * 3 + k] - (Math.min(1, pic[i * 4 + k] * g) * a + bg[k] * (1 - a))) ** 2;
    n++;
  }
  return s / n;
}

export type Match = { names: string[]; d: number; margin: number };

/** The candidates whose picture fits the cell best (several when they share one picture), how close, and how far
 *  ahead of the next different picture. */
export async function bestMatch(cell: Rgb, cands: Candidate[], mark = false): Promise<Match | null> {
  const bg = background(cell, mark);
  const byIcon = new Map<string, string[]>();
  for (const c of cands) byIcon.set(c.icon, [...(byIcon.get(c.icon) ?? []), c.name]);
  let best: { icon: string; d: number } | null = null, next = Infinity;
  for (const icon of byIcon.keys()) {
    const p = await picture(icon);
    if (!p) continue;
    const d = distance(cell, p, bg, mark);
    if (!best || d < best.d) { if (best) next = best.d; best = { icon, d }; } else if (d < next) next = d;
  }
  return best && { names: byIcon.get(best.icon)!, d: best.d, margin: next - best.d };
}

/** How much of the square a picture leaves unexplained, 0 (it is this picture) to 1: the app's own way with the Ritual
 *  window's uniques (`left_over` in runeshape_app.rs), for its omens. The square less the empty one under it, against the
 *  picture laid over that, as bright and as see-through as fits best; `grey`: the picture without its colour. */
function leftOver(cell: Rgb, pic: Float32Array, empty: Rgb, mark: boolean, grey: boolean): number {
  let pp = 0, pe = 0, ee = 0, py = 0, ey = 0, all = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    // Deferred: the ritual mark, and the thick gold frame round the edge.
    if ((x < 8 && y < 8) || (mark && (x < 3 || y < 3 || x >= N - 3 || y >= N - 3 || (x >= 11 && y >= 11)))) continue;
    const i = y * N + x, a = pic[i * 4 + 3], m = (pic[i * 4] + pic[i * 4 + 1] + pic[i * 4 + 2]) / 3;
    for (let k = 0; k < 3; k++) {
      const e0 = empty[i * 3 + k], v = cell[i * 3 + k] - e0, p = a * (grey ? m : pic[i * 4 + k]), e = -a * e0;
      pp += p * p; pe += p * e; ee += e * e; py += p * v; ey += e * v; all += v * v;
    }
  }
  const det = pp * ee - pe * pe;
  if (det < 1e-6 || all < 1e-6) return 1;
  const t = Math.min(2, Math.max(0.02, (py * ee - ey * pe) / det)), s = Math.min(1, Math.max(0, (ey * pp - py * pe) / det));
  // The sum of (v - t p - s e) squared, multiplied out.
  return Math.max(0, all - 2 * (t * py + s * ey) + t * t * pp + 2 * t * s * pe + s * s * ee) / all;
}

/** An omen or other stack in the Ritual window. `d`: 0.02 to 0.17 on his windows of 27 Dec, in colour and grey; the next
 *  picture is always at least 1.3 times that, and things that aren't stacks are over 0.33. (`bestMatch` put the same omens
 *  at 0.040 to 0.055 with the line at 0.06, so a flicker of light lost them.) `grey`: the game has drained its colour. */
export async function matchOnSquare(cell: Rgb, cands: Candidate[], empty: Rgb, mark = false): Promise<(Match & { grey: boolean; next: number }) | null> {
  const byIcon = new Map<string, string[]>();
  for (const c of cands) byIcon.set(c.icon, [...(byIcon.get(c.icon) ?? []), c.name]);
  let best: { icon: string; d: number; grey: boolean } | null = null, next = 1;
  for (const icon of byIcon.keys()) {
    const p = await picture(icon);
    if (!p) continue;
    const c = leftOver(cell, p, empty, mark, false), g = leftOver(cell, p, empty, mark, true), d = Math.min(c, g);
    if (!best || d < best.d) { if (best) next = best.d; best = { icon, d, grey: g < c }; } else if (d < next) next = d;
  }
  return best && { names: byIcon.get(best.icon)!, d: best.d, margin: next - best.d, next, grey: best.grey };
}
/** Is it that picture beyond doubt? */
export const onSquareSure = (m: { d: number; next: number }) => m.d < 0.25 && m.next > 1.2 * m.d && m.next - m.d > 0.02;

/** Starts loading every picture (call once the candidates are known, so the first match is quick). */
export function preload(cands: Candidate[]) { for (const c of new Set(cands.map((c) => c.icon))) void picture(c); }
