import type { AtlasData } from "./AtlasTreeView";

/**
 * Reads which atlas points you have from a screenshot of the in-game Atlas Skills window (zoomed all the way out).
 * pathofexile.com has no page that gives your atlas tree (tried 6 Dec), so we read the picture: taken points are
 * joined by light-blue lines, the rest by dull brown ones. Found the tree's place and size in the picture first
 * (each blue bit "votes" for where the centre would be, then a finer search), then every line of the tree is
 * checked: a line lit along its middle means both its ends are taken.
 * His 6 Dec screenshot (2000×1233): 150 points, all joined up, 8 off his optimiser tree.
 */
export type ShotRead = {
  /** Taken points, the start point included (like a saved tree's nodes). */
  nodes: number[];
  /** Lines of the tree that were off the picture or too short to read. */
  unseen: number;
  /** Where the tree sat: start point at (cx, cy) px, s px per tree unit. */
  fit: { s: number; cx: number; cy: number };
};

/** Light blue (taken lines and points), not the brown of the rest or the blue-grey background. */
const isBlue = (r: number, g: number, b: number) => b > 90 && b - r > 35 && b > g + 12;

/** Lines shorter than this on screen are too small to tell lit from dark (and a tree read too small would light them all). */
const MIN_PX = 6;

type Seg = { a: number; b: number; pts: [number, number][]; mid: [number, number]; len: number };

/** Points along the middle of each line (from 20% to 80%, so the round point icons at the ends don't count). */
function segments(tree: AtlasData): Seg[] {
  const st = tree.nodes[String(tree.start)];
  const out: Seg[] = [];
  for (const e of tree.edges) {
    if (e.length === 3) continue; // gateway pairs: no line
    const na = tree.nodes[String(e[0])], nb = tree.nodes[String(e[1])];
    if (!na || !nb) continue;
    const at = (t: number): [number, number] => {
      if (e.length === 5) {
        const [, , ex, ey, r] = e;
        const a1 = Math.atan2(na[1] - ey, na[0] - ex), a2 = Math.atan2(nb[1] - ey, nb[0] - ex);
        let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        const a = a1 + d * t;
        return [ex + r * Math.cos(a) - st[0], ey + r * Math.sin(a) - st[1]];
      }
      return [na[0] + (nb[0] - na[0]) * t - st[0], na[1] + (nb[1] - na[1]) * t - st[1]];
    };
    const pts: [number, number][] = [];
    for (let i = 0; i <= 12; i++) pts.push(at(0.2 + i * 0.05));
    const [p0, p1] = [at(0), at(1)];
    out.push({ a: e[0], b: e[1], pts, mid: at(0.5), len: Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) });
  }
  return out;
}

export async function readAtlasShot(pic: Blob, tree: AtlasData): Promise<ShotRead> {
  const bmp = await createImageBitmap(pic);
  const W = bmp.width, H = bmp.height;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("Couldn't open the picture");
  g.drawImage(bmp, 0, 0);
  const px = g.getImageData(0, 0, W, H).data;
  const blue = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (isBlue(px[i * 4], px[i * 4 + 1], px[i * 4 + 2])) blue[i] = 1;

  const segs = segments(tree);
  const hit = (x: number, y: number) => {
    const X = Math.round(x), Y = Math.round(y);
    if (X < 1 || Y < 1 || X >= W - 1 || Y >= H - 1) return -1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (blue[(Y + dy) * W + X + dx]) return 1;
    return 0;
  };

  // 1. Rough place and size, on a small copy: every blue cell votes for the start point's place, once per line middle.
  const k = Math.max(1, Math.ceil(Math.max(W, H) / 420));
  const lw = Math.ceil(W / k), lh = Math.ceil(H / k);
  const cells: number[] = [];
  {
    const low = new Uint8Array(lw * lh);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (blue[y * W + x]) low[((y / k) | 0) * lw + ((x / k) | 0)] = 1;
    for (let i = 0; i < low.length; i++) if (low[i]) cells.push(i);
  }
  if (cells.length < 40) throw new Error("No atlas tree found in that picture");
  // The whole tree is about 15,000 units tall; in game, zoomed out, it fills most of the screen's height.
  const [, by0, , by1] = tree.bounds;
  const tall = by1 - by0;
  const acc = new Uint16Array(lw * lh);
  type Cand = { s: number; cx: number; cy: number; v: number };

  /** Rough place for each size in this range (as a share of the picture's height), best first. */
  const rough = (lo: number, hi: number) => {
    const cands: Cand[] = [];
    for (let f = lo; f <= hi; f *= 1.025) {
      const sl = (f * H) / tall / k;
      // Line middles that land on the same small cell count once.
      const offs = new Set<number>();
      for (const sg of segs) offs.add((Math.round(sg.mid[1] * sl) + 4096) * 8192 + Math.round(sg.mid[0] * sl) + 4096);
      const offX: number[] = [], offY: number[] = [];
      for (const o of offs) { offX.push((o % 8192) - 4096); offY.push(Math.floor(o / 8192) - 4096); }
      acc.fill(0);
      for (const cell of cells) {
        const bx = cell % lw, by = (cell / lw) | 0;
        for (let i = 0; i < offX.length; i++) {
          const x = bx - offX[i], y = by - offY[i];
          if (x >= 0 && y >= 0 && x < lw && y < lh) acc[y * lw + x]++;
        }
      }
      let best = 0, at = 0;
      for (let i = 0; i < acc.length; i++) if (acc[i] > best) { best = acc[i]; at = i; }
      cands.push({ s: sl * k, cx: (at % lw) * k + k / 2, cy: ((at / lw) | 0) * k + k / 2, v: best });
    }
    return cands.sort((x, y) => y.v - x.v);
  };

  // 2. Finer, on the full picture: how many line middles are blue.
  const mids = (s: number, cx: number, cy: number) => {
    let n = 0;
    for (const sg of segs) if (sg.len * s >= MIN_PX && hit(cx + sg.mid[0] * s, cy + sg.mid[1] * s) === 1) n++;
    return n;
  };
  // 3. Finest: whole lines, lit along 80%+ of their middle (-1: can't tell).
  const lines = (s: number, cx: number, cy: number) => segs.map((sg) => {
    if (sg.len * s < MIN_PX) return -1;
    let n = 0, seen = 0;
    for (const [x, y] of sg.pts) { const h = hit(cx + x * s, cy + y * s); if (h >= 0) { seen++; n += h; } }
    return seen < 7 ? -1 : n / seen;
  });

  /** The tree read at its best place for one rough guess: only points joined to the start count. */
  const readAt = (cd: Cand) => {
    let best: Cand = { ...cd, v: -1 };
    for (let fs = 0.97; fs <= 1.0301; fs += 0.005) for (let dy = -2 * k; dy <= 2 * k; dy++) for (let dx = -2 * k; dx <= 2 * k; dx++) {
      const s = cd.s * fs, v = mids(s, cd.cx + dx, cd.cy + dy);
      if (v > best.v) best = { s, cx: cd.cx + dx, cy: cd.cy + dy, v };
    }
    let fine: Cand = { ...best, v: -1 };
    for (let fs = 0.994; fs <= 1.0061; fs += 0.001) for (let dy = -1.5; dy <= 1.5; dy += 0.5) for (let dx = -1.5; dx <= 1.5; dx += 0.5) {
      const s = best.s * fs, v = lines(s, best.cx + dx, best.cy + dy).filter((f) => f > 0.8).length;
      if (v > fine.v) fine = { s, cx: best.cx + dx, cy: best.cy + dy, v };
    }
    const fr = lines(fine.s, fine.cx, fine.cy);
    const lit = new Set<number>([tree.start]);
    segs.forEach((sg, i) => { if (fr[i] > 0.8) { lit.add(sg.a); lit.add(sg.b); } });
    // Joined up: a tree in game always is. Two taken points next to each other are joined even when their line
    // didn't read (the long curved lines of the big ring are drawn a little differently in game).
    const next = new Map<number, number[]>();
    for (const sg of segs) if (lit.has(sg.a) && lit.has(sg.b)) {
      next.set(sg.a, [...(next.get(sg.a) ?? []), sg.b]); next.set(sg.b, [...(next.get(sg.b) ?? []), sg.a]);
    }
    const on = new Set([tree.start]), todo = [tree.start];
    while (todo.length) for (const n of next.get(todo.pop()!) ?? []) if (!on.has(n)) { on.add(n); todo.push(n); }
    const unseen = segs.filter((sg, i) => fr[i] < 0 && (on.has(sg.a) || on.has(sg.b))).length;
    return { on, unseen, fit: { s: fine.s, cx: fine.cx, cy: fine.cy } };
  };

  // Zoomed all the way out, the tree is about 95% of the game window's height (his 2000×1233 screenshot). Look near
  // that first; a cut-out part of the screen or a zoomed-in tree needs the wider search.
  let got: ReturnType<typeof readAt> | null = null;
  for (const [lo, hi] of [[0.8, 1.2], [0.35, 1.7]]) {
    for (const cd of rough(lo, hi).slice(0, 3)) {
      const r = readAt(cd);
      if (!got || r.on.size > got.on.size) got = r;
    }
    if (got && got.on.size >= 25) break;
  }
  // Fewer than 25 points: most likely not the atlas at all (the editor's own page read as 22).
  if (!got || got.on.size < 25) throw new Error("No atlas tree found in that picture");
  return { nodes: [...got.on].sort((x, y) => x - y), unseen: got.unseen, fit: got.fit };
}
