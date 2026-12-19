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

/** Starts loading every picture (call once the candidates are known, so the first match is quick). */
export function preload(cands: Candidate[]) { for (const c of new Set(cands.map((c) => c.icon))) void picture(c); }
