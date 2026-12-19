import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadTree, forClass, type TreeData } from "./TreeView";
import { lineSet } from "./treeSets";
import { ascOnly, isLocked, keysOf, lockLine } from "./treeLocks";

/** GGG's own tree pictures (tools/build_tree_art_poe2.py): node icons and frames. */
type Art = { scale: number; icons: Record<string, [number, number, number]>; frames: Record<string, [number, number, number, number]> };
type Sheets = { art: Art; on: HTMLImageElement; off: HTMLImageElement; frame: HTMLImageElement };
let sheets: Promise<Sheets> | null = null;
const img = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const loadSheets = () => (sheets ??= Promise.all([
  fetch("/tree2/art.json").then((r) => r.json() as Promise<Art>), img("/tree2/skills.webp"), img("/tree2/skills-disabled.webp"), img("/tree2/frame.webp"),
]).then(([art, on, off, frame]) => ({ art, on, off, frame })));

export type Attr = "str" | "dex" | "int";
const ATTR_COL: Record<Attr, string> = { str: "#e0584c", dex: "#5cc85a", int: "#5a8ee8" };
const ATTR_LETTER: Record<Attr, string> = { str: "S", dex: "D", int: "I" };
// "New this stage" is bright blue and "take back" pink (12 Dec: he asked for the game's own weapon set colours, red for
// set I and green for set II, so green went to them). GREEN / RED keep their names for what they mean on the tree.
const GOLD = "#e8b44c", GREEN = "#45d0ff", RED = "#ff5ad1";
/** Weapon set I and II points (12 Dec, "does My build show weapon set 1 and 2 passives clearly?"). */
export const SET_COL: Record<1 | 2, string> = { 1: "#ff4a3d", 2: "#4fe05a" };
const SET_GLOW: Record<1 | 2, string> = { 1: "rgba(255,74,61,0.25)", 2: "rgba(79,224,90,0.25)" };
const SET_TAG: Record<1 | 2, string> = { 1: "I", 2: "II" };
/** How big a sprite pixel is on the tree (tuned by eye against the game's tree). */
const SIZE = 2;
/** A node's frame and icon size on the tree, by kind (0 small, 1 notable, 2 keystone, 4 jewel, 5 class start, 6 asc start). */
const FRAME: Record<number, [string, string]> = {
  0: ["PSSkillFrame", "PSSkillFrameActive"], 1: ["NotableFrameUnallocated", "NotableFrameAllocated"],
  2: ["KeystoneFrameUnallocated", "KeystoneFrameAllocated"], 4: ["JewelFrameUnallocated", "JewelFrameAllocated"],
};
const HIT = [55, 85, 120, 50, 85, 90, 60];
const LOCK_COL = "#c9ccd6";

/** A small padlock in a dark disc: a passive the game hides until the passives it needs are taken. */
function padlock(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = "#1b1d22"; ctx.fill();
  ctx.lineWidth = r * 0.14; ctx.strokeStyle = col; ctx.stroke();
  const s = r * 0.5;
  ctx.beginPath(); ctx.arc(x, y - s * 0.2, s * 0.5, Math.PI, 0); ctx.lineWidth = s * 0.28; ctx.stroke(); // shackle
  ctx.fillStyle = col; ctx.fillRect(x - s * 0.72, y - s * 0.2, s * 1.44, s * 1.05); // body
}

type View = { x: number; y: number; s: number }; // tree point at the centre, tree units per screen pixel

/** The passive tree drawn with the game's own art (12 Dec 2026, after "look at Solved Exile, look at Path of Building,
 *  it's very easy to see where we have to go"): your path bright and gold (new this stage green), everything else dim,
 *  the attribute you pick on each attribute passive as a coloured letter, the writer's order numbered, and the names of
 *  the notables you take written on the tree once you zoom in. `focus` flies to a passive (picked in the notables list). */
export default function TreeCanvas({ nodes, previous, cls, badges, extra, attrs, sets, focus, minHeight = 320, onPick, onHoverNode, preview }: {
  nodes: number[]; previous?: number[]; cls?: string;
  badges?: Record<string, number>; extra?: Record<string, string>; attrs?: Record<string, Attr>;
  /** Passives that only count with weapon set I or II. */
  sets?: Record<string, 1 | 2>;
  focus?: { id: number; n: number } | null; minHeight?: number;
  /** Planning (TreePlanner): a click on a passive, the passive under the mouse, and what a click would add (drawn white). */
  onPick?: (id: string) => void; onHoverNode?: (id: string | null) => void; preview?: string[];
}) {
  const [tree, setTree] = useState<TreeData | null>(null);
  const [art, setArt] = useState<Sheets | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [q, setQ] = useState("");
  // One weapon set at a time (12 Dec 2026): everything else fades, and every passive of that set is named, small ones too.
  const [only, setOnly] = useState<0 | 1 | 2>(0);
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const view = useRef<View | null>(null);
  const size = useRef({ w: 0, h: 0 });
  const raf = useRef(0);
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean } | null>(null);
  const anim = useRef<number>(0);
  const pulse = useRef<{ id: string; until: number } | null>(null);
  const draw = useRef<() => void>(() => {});

  useEffect(() => { loadTree("Poe2").then((t) => setTree(forClass(t, cls))).catch(() => setTree(null)); }, [cls]);
  useEffect(() => { loadSheets().then(setArt).catch(() => setArt(null)); }, []);

  const have = useMemo(() => new Set(nodes.map(String)), [nodes]);
  const before = useMemo(() => new Set((previous ?? []).map(String)), [previous]);
  const added = useMemo(() => new Set([...have].filter((n) => previous && !before.has(n))), [have, before, previous]);
  const removed = useMemo(() => new Set([...before].filter((n) => !have.has(n))), [have, before]);
  const adding = useMemo(() => new Set(preview ?? []), [preview]);
  // Passives the game hides right now (treeLocks.ts, 19 Dec 2026: Viridi's Boon only appears once you have Spring Forest
  // and Autumn Forest). `ghost`: drawn faint with a dashed ring and no lines. `hide`: only an ascendancy passive you don't
  // have unlocks it (The Unseen Path), so it isn't on your tree at all.
  const { ghost, hide } = useMemo(() => {
    const ghost = new Set<string>(), hide = new Set<string>();
    if (tree?.locks) for (const id of Object.keys(tree.locks)) if (tree.nodes[id] && isLocked(tree, id, have)) (ascOnly(tree, id) ? hide : ghost).add(id);
    return { ghost, hide };
  }, [tree, have]);
  /** A locked passive is taken or next to your points: the legend explains the padlock. */
  const lockNear = useMemo(() => !!tree?.locks && Object.keys(tree.locks).some((id) => tree.nodes[id] && !tree.nodes[id][5] && !hide.has(id)
    && (have.has(id) || keysOf(tree, id)!.some((k) => have.has(String(k))))), [tree, have, hide]);
  const needle = q.trim().toLowerCase();
  const found = useMemo(() => {
    if (!tree || needle.length < 3) return new Set<string>();
    return new Set(Object.entries(tree.nodes).filter(([id, n]) => !n[5] && !hide.has(id) && (n[3].toLowerCase().includes(needle) || n[4].some((s) => s.toLowerCase().includes(needle)))).map(([id]) => id));
  }, [tree, needle, hide]);

  const schedule = () => { cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(() => draw.current()); };
  /** Fits a box of the tree into the canvas. */
  const fitBox = (x0: number, y0: number, x1: number, y1: number) => {
    const { w, h } = size.current;
    if (!w || !h) return;
    view.current = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.max((x1 - x0) / w, (y1 - y0) / h) };
    schedule();
  };
  const fit = (all = false) => {
    if (!tree) return;
    const pts = all ? [] : [...have].map((id) => tree.nodes[id]).filter((n) => n && !n[5]);
    if (pts.length < 2) { const [x0, y0, x1, y1] = tree.bounds; fitBox(x0 - 300, y0 - 300, x1 + 300, y1 + 300); return; }
    const xs = pts.map((n) => n[0]), ys = pts.map((n) => n[1]);
    fitBox(Math.min(...xs) - 600, Math.min(...ys) - 600, Math.max(...xs) + 600, Math.max(...ys) + 600);
  };
  /** Glides to a point and scale. */
  const fly = (to: View) => {
    const from = view.current ?? to;
    const t0 = performance.now();
    cancelAnimationFrame(anim.current);
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 380), e = 1 - Math.pow(1 - k, 3);
      view.current = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, s: from.s * Math.pow(to.s / from.s, e) };
      draw.current();
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };

  // The canvas fills its panel and follows it as the panel is resized.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const first = !size.current.w;
      size.current = { w: r.width, h: r.height };
      const c = cv.current;
      if (c) { const d = window.devicePixelRatio || 1; c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); }
      if (first || !view.current) fit(); else schedule();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [tree]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (size.current.w) fit(); }, [tree, nodes.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const n = tree && focus ? tree.nodes[String(focus.id)] : null;
    if (!n || !size.current.w) return;
    pulse.current = { id: String(focus!.id), until: performance.now() + 2600 };
    fly({ x: n[0], y: n[1], s: Math.min(view.current?.s ?? 4, 2600 / size.current.w) });
    const t = window.setInterval(() => { draw.current(); if (!pulse.current || performance.now() > pulse.current.until) { pulse.current = null; clearInterval(t); draw.current(); } }, 50);
    return () => clearInterval(t);
  }, [focus?.n, tree]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scrolling over the tree zooms it; the page stays put.
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = view.current;
      if (!v) return;
      const r = c.getBoundingClientRect();
      const px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2;
      const f = e.deltaY > 0 ? 1.18 : 0.85;
      const s = Math.min(Math.max(v.s * f, 0.4), 40);
      view.current = { x: v.x + px * (v.s - s), y: v.y + py * (v.s - s), s };
      cancelAnimationFrame(anim.current);
      schedule();
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  }, [tree]); // eslint-disable-line react-hooks/exhaustive-deps

  draw.current = () => {
    const c = cv.current, v = view.current;
    if (!c || !v || !tree) return;
    const ctx = c.getContext("2d")!;
    const d = window.devicePixelRatio || 1;
    const { w, h } = size.current;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = "#08090c";
    ctx.fillRect(0, 0, w, h);
    // Tree units → screen pixels.
    const k = 1 / v.s;
    ctx.setTransform(d * k, 0, 0, d * k, d * (w / 2 - v.x * k), d * (h / 2 - v.y * k));
    const x0 = v.x - (w / 2) * v.s - 200, x1 = v.x + (w / 2) * v.s + 200, y0 = v.y - (h / 2) * v.s - 200, y1 = v.y + (h / 2) * v.s + 200;
    const inView = (n: { 0: number; 1: number }) => n[0] > x0 && n[0] < x1 && n[1] > y0 && n[1] < y1;
    const px = (p: number) => p * v.s; // a size in screen pixels, in tree units

    // Lines: the unpicked ones thin and dim, your path thick and bright on top.
    const path = (e: number[]) => {
      const a = tree.nodes[String(e[0])], b = tree.nodes[String(e[1])];
      if (e.length === 5) {
        const [, , cx, cy, r] = e;
        const a1 = Math.atan2(a[1] - cy, a[0] - cx), a2 = Math.atan2(b[1] - cy, b[0] - cx);
        let dd = a2 - a1; while (dd > Math.PI) dd -= 2 * Math.PI; while (dd < -Math.PI) dd += 2 * Math.PI;
        ctx.moveTo(a[0], a[1]); ctx.arc(cx, cy, r, a1, a1 + dd, dd < 0);
      } else { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    };
    const lines: Record<"off" | "on" | "new" | "gone" | "s1" | "s2", number[][]> = { off: [], on: [], new: [], gone: [], s1: [], s2: [] };
    for (const e of tree.edges) {
      const a = String(e[0]), b = String(e[1]);
      const na = tree.nodes[a], nb = tree.nodes[b];
      if (!na || !nb || na[5] || nb[5]) continue;
      if (!inView(na) && !inView(nb)) continue;
      if (ghost.has(a) || ghost.has(b) || hide.has(a) || hide.has(b)) continue; // the game draws no line to a hidden passive
      const ls = lineSet(a, b, have, sets);
      if (ls === 1 || ls === 2) { lines[ls === 1 ? "s1" : "s2"].push(e); continue; }
      if (ls === "split") { lines.off.push(e); continue; }
      const on = ls === 0;
      lines[on ? (added.has(a) || added.has(b) ? "new" : "on") : removed.has(a) && (removed.has(b) || have.has(b)) ? "gone" : "off"].push(e);
    }
    ctx.lineCap = "round";
    const stroke = (list: number[][], col: string, width: number) => {
      if (!list.length) return;
      ctx.beginPath(); list.forEach(path); ctx.strokeStyle = col; ctx.lineWidth = width; ctx.stroke();
    };
    ctx.globalAlpha = only ? 0.2 : 1;
    stroke(lines.off, "rgba(150,140,120,0.32)", Math.max(7, px(1.2)));
    stroke(lines.gone, "rgba(255,90,209,0.55)", Math.max(16, px(2)));
    ctx.globalAlpha = only ? 0.5 : 1; // the shared path stays readable: it's where the set starts from
    for (const [list, col] of [[lines.on, GOLD], [lines.new, GREEN]] as const) {
      stroke(list, col === GOLD ? "rgba(232,180,76,0.25)" : "rgba(69,208,255,0.25)", Math.max(40, px(8)));
      stroke(list, col, Math.max(14, px(3)));
    }
    for (const n of [1, 2] as const) {
      ctx.globalAlpha = only && only !== n ? 0.12 : 1;
      const list = lines[n === 1 ? "s1" : "s2"];
      stroke(list, SET_GLOW[n], Math.max(40, px(8)));
      stroke(list, SET_COL[n], Math.max(14, px(3)));
    }
    ctx.globalAlpha = 1;
    // What a click would add (planning): white, dashed.
    if (adding.size) {
      const pl = tree.edges.filter((e) => { const a = String(e[0]), b = String(e[1]); return (adding.has(a) || adding.has(b)) && (adding.has(a) || have.has(a) || tree.nodes[a]?.[2] === 5) && (adding.has(b) || have.has(b) || tree.nodes[b]?.[2] === 5); });
      ctx.setLineDash([px(6), px(5)]);
      stroke(pl, "rgba(255,255,255,0.9)", Math.max(14, px(3)));
      ctx.setLineDash([]);
    }

    // Passives.
    const small = 34 * SIZE / v.s < 5; // too small on screen for pictures: dots
    const labels: [number, number, string, string][] = [];
    const setTags: [number, number, 1 | 2][] = [];
    const lockTags: [number, number, string][] = [];
    for (const [id, n] of Object.entries(tree.nodes)) {
      if (n[5] || !inView(n) || hide.has(id)) continue;
      const on = have.has(id), isNew = added.has(id), gone = removed.has(id);
      const faint = ghost.has(id) && !on && !adding.has(id);
      if (faint && small && !found.has(id)) continue; // zoomed far out: hidden passives are left out
      const set = on ? sets?.[id] : undefined;
      const kind = n[2];
      const fade = only && set !== only ? (on && !set ? 0.55 : 0.18) : 1;
      ctx.globalAlpha = fade;
      if (small || !art || kind === 5) {
        const r = (kind === 2 ? 70 : kind === 1 ? 48 : kind === 5 ? 60 : 30) * (small ? 1.4 : 1);
        ctx.beginPath(); ctx.arc(n[0], n[1], Math.max(r, px(on ? 2.5 : 1.5)), 0, Math.PI * 2);
        ctx.fillStyle = on ? (set ? SET_COL[set] : isNew ? GREEN : GOLD) : gone ? RED : kind === 5 ? "#3a3f4a" : "rgba(120,120,130,0.5)";
        ctx.fill();
      } else {
        const ic = art.art.icons[id];
        const fr = FRAME[kind] ?? FRAME[0];
        const f = art.art.frames[fr[on ? 1 : 0]];
        ctx.globalAlpha = (on || found.has(id) ? 1 : faint ? 0.22 : 0.6) * fade;
        if (ic) {
          const s = ic[2] * SIZE;
          ctx.save(); ctx.beginPath(); ctx.arc(n[0], n[1], s / 2, 0, Math.PI * 2); ctx.clip();
          ctx.drawImage(on ? art.on : art.off, ic[0], ic[1], ic[2], ic[2], n[0] - s / 2, n[1] - s / 2, s, s);
          ctx.restore();
        }
        if (f) {
          const fw = f[2] * SIZE, fh = f[3] * SIZE;
          ctx.drawImage(art.frame, f[0], f[1], f[2], f[3], n[0] - fw / 2, n[1] - fh / 2, fw, fh);
        }
        ctx.globalAlpha = fade;
      }
      const R = (kind === 2 ? 115 : kind === 1 || kind === 4 ? 78 : 52);
      if (set) {
        ctx.beginPath(); ctx.arc(n[0], n[1], R + (isNew ? 30 : 8), 0, Math.PI * 2); ctx.strokeStyle = SET_COL[set]; ctx.lineWidth = Math.max(14, px(2.5)); ctx.stroke();
        if (!small && (!only || only === set)) setTags.push([n[0] - R * 0.95, n[1] + R * 0.95, set]);
      }
      if (faint) {
        ctx.setLineDash([px(4), px(3)]);
        ctx.beginPath(); ctx.arc(n[0], n[1], R + 6, 0, Math.PI * 2); ctx.strokeStyle = "rgba(201,204,214,0.6)"; ctx.lineWidth = Math.max(8, px(1.5)); ctx.stroke();
        ctx.setLineDash([]);
      }
      if (keysOf(tree, id) && !small) lockTags.push([n[0] - R * 0.95, n[1] - R * 0.95, on ? (isNew ? GREEN : GOLD) : LOCK_COL]);
      if (isNew || gone) { ctx.beginPath(); ctx.arc(n[0], n[1], R + 6, 0, Math.PI * 2); ctx.strokeStyle = isNew ? GREEN : RED; ctx.lineWidth = Math.max(10, px(2)); ctx.stroke(); }
      if (adding.has(id)) { ctx.beginPath(); ctx.arc(n[0], n[1], R + 14, 0, Math.PI * 2); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(10, px(2)); ctx.stroke(); }
      if (found.has(id)) { ctx.beginPath(); ctx.arc(n[0], n[1], R + 26, 0, Math.PI * 2); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(12, px(2.5)); ctx.stroke(); }
      ctx.globalAlpha = 1;
      if (only ? set === only : on && (kind === 1 || kind === 2)) labels.push([n[0], n[1] + R + 20, n[3], set ? SET_COL[set] : isNew ? GREEN : GOLD]);
    }

    // Padlocks on passives the game hides until others are taken.
    for (const [x, y, col] of lockTags) padlock(ctx, x, y, Math.max(34, px(7)), col);
    // "I" / "II" on weapon set passives.
    for (const [x, y, set] of setTags) {
      const r = Math.max(34, px(7));
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = SET_COL[set]; ctx.fill();
      ctx.lineWidth = Math.max(4, px(1)); ctx.strokeStyle = "#111"; ctx.stroke();
      ctx.fillStyle = "#0b0d12"; ctx.font = `800 ${r * (set === 1 ? 1.25 : 1.05)}px Georgia, serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(SET_TAG[set], x, y + r * 0.06);
    }
    // The attribute you pick on each attribute passive.
    if (attrs) for (const [id, a] of Object.entries(attrs)) {
      const n = tree.nodes[id];
      if (!n || !inView(n)) continue;
      const r = Math.max(26, px(6));
      ctx.beginPath(); ctx.arc(n[0], n[1], r, 0, Math.PI * 2); ctx.fillStyle = ATTR_COL[a]; ctx.fill();
      ctx.lineWidth = Math.max(4, px(1)); ctx.strokeStyle = "#111"; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = `bold ${r * 1.25}px Segoe UI, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(ATTR_LETTER[a], n[0], n[1] + r * 0.06);
    }
    // Names of the notables you take, once there's room to read them.
    const fs = Math.max(60, px(11));
    if ((only ? fs / v.s >= 5 : fs / v.s >= 9) && fs < 160) {
      ctx.font = `600 ${fs}px Segoe UI, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.lineJoin = "round"; ctx.lineWidth = fs * 0.28; ctx.strokeStyle = "rgba(0,0,0,0.85)";
      for (const [x, y, t, col] of labels) { ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); }
    }
    // The writer's order.
    if (badges) for (const [id, num] of Object.entries(badges)) {
      const n = tree.nodes[id];
      if (!n || n[5] || !inView(n) || hide.has(id)) continue;
      const r = Math.max(50, px(9)), bx = n[0] + Math.max(85, px(11)), by = n[1] - Math.max(85, px(11));
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fillStyle = "#1b1d22"; ctx.fill();
      ctx.lineWidth = Math.max(6, px(1.4)); ctx.strokeStyle = added.has(id) ? GREEN : GOLD; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = `bold ${r * 1.15}px Segoe UI, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(num), bx, by + r * 0.06);
    }
    // The passive picked in the list: a pulsing ring.
    const p = pulse.current && tree.nodes[pulse.current.id];
    if (p) {
      const t = (performance.now() % 900) / 900;
      ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(90, px(14)) * (1 + t * 0.8), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,255,255,${1 - t})`; ctx.lineWidth = Math.max(14, px(3)); ctx.stroke();
    }
  };
  useEffect(() => { schedule(); }); // redraw after every render (new stage, search, art loaded)

  const at = (cx: number, cy: number) => {
    const c = cv.current!, v = view.current!;
    const r = c.getBoundingClientRect();
    const x = v.x + (cx - r.left - r.width / 2) * v.s, y = v.y + (cy - r.top - r.height / 2) * v.s;
    let best: string | null = null, bd = Infinity;
    for (const [id, n] of Object.entries(tree!.nodes)) {
      if (n[5] || hide.has(id)) continue;
      const dd = Math.hypot(n[0] - x, n[1] - y);
      const lim = Math.max(HIT[n[2]] ?? 40, 8 * v.s);
      if (dd < lim && dd < bd) { bd = dd; best = id; }
    }
    return best;
  };
  const zoom = (f: number) => { const v = view.current; if (v) { view.current = { ...v, s: Math.min(Math.max(v.s * f, 0.4), 40) }; schedule(); } };

  const hovered = hover && tree?.nodes[hover.id];
  const ordinal = (k: number) => `${k}${k % 100 >= 11 && k % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][k % 10] ?? "th"}`;
  return (
    <div className="tc">
      <div className="tv-tools">
        <input placeholder="Find on the tree (e.g. life, cast speed)…" value={q} onChange={(e) => setQ(e.target.value)} />
        {needle.length >= 3 && <span className="muted small">{found.size} found</span>}
        <span className="grow" />
        <button className="link small" title="Zoom in" onClick={() => zoom(0.7)}>＋</button>
        <button className="link small" title="Zoom out" onClick={() => zoom(1.4)}>－</button>
        <button className="link small" onClick={() => fit()}>My points</button>
        <button className="link small" onClick={() => fit(true)}>Whole tree</button>
      </div>
      {sets && Object.keys(sets).length > 0 && (
        <div className="tc-sets small">
          <span className="muted">Show:</span>
          {([0, 1, 2] as const).filter((k) => !k || Object.values(sets).includes(k)).map((k) => {
            const count = k ? Object.values(sets).filter((x) => x === k).length : 0;
            return <button key={k} className={`tc-set-btn s${k} ${only === k ? "on" : ""}`} onClick={() => {
              setOnly(k);
              if (k && tree) {
                const pts = Object.entries(sets).filter(([, x]) => x === k).map(([id]) => tree.nodes[id]).filter(Boolean);
                if (pts.length) { const xs = pts.map((n) => n[0]), ys = pts.map((n) => n[1]); fitBox(Math.min(...xs) - 900, Math.min(...ys) - 900, Math.max(...xs) + 900, Math.max(...ys) + 900); }
              } else fit();
            }}>{k ? `Weapon set ${k === 1 ? "I" : "II"} (${count})` : "Everything"}</button>;
          })}
          {only > 0 && <span className="muted">every weapon set {only === 1 ? "I" : "II"} point is named, small ones too</span>}
        </div>
      )}
      <div className="tv-legend small">
        <span><i className="dot on" /> your path</span>
        {sets && Object.values(sets).includes(1) && <span><i className="dot" style={{ background: SET_COL[1] }} /> weapon set I</span>}
        {sets && Object.values(sets).includes(2) && <span><i className="dot" style={{ background: SET_COL[2] }} /> weapon set II</span>}
        {previous && <span><i className="dot" style={{ background: GREEN }} /> new this stage ({added.size})</span>}
        {previous && removed.size > 0 && <span><i className="dot" style={{ background: RED }} /> take back ({removed.size})</span>}
        {attrs && Object.keys(attrs).length > 0 && <span className="tc-attrs">attribute to pick: <b style={{ background: ATTR_COL.str }}>S</b><b style={{ background: ATTR_COL.dex }}>D</b><b style={{ background: ATTR_COL.int }}>I</b></span>}
        {badges && Object.keys(badges).length > 0 && <span><i className="tc-num">1</i> take in this order</span>}
        {lockNear && <span title="The game hides these passives until you have the passives they need (hover one to see which)"><LockIcon /> hidden in game until its neighbours are taken</span>}
        <span className="muted">scroll to zoom · drag to move</span>
      </div>
      <div ref={wrap} className="tc-wrap" style={{ minHeight }}>
        {!tree && <div className="empty">Loading the tree…</div>}
        <canvas ref={cv}
          onMouseDown={(e) => { if (view.current) drag.current = { x: e.clientX, y: e.clientY, v: view.current, moved: false }; }}
          onMouseMove={(e) => {
            const g = drag.current;
            if (g && (e.buttons & 1)) {
              if (Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 3) g.moved = true;
              view.current = { ...g.v, x: g.v.x - (e.clientX - g.x) * g.v.s, y: g.v.y - (e.clientY - g.y) * g.v.s };
              cancelAnimationFrame(anim.current); schedule(); setHover(null);
              return;
            }
            if (!tree || !view.current) return;
            const id = at(e.clientX, e.clientY);
            setHover(id ? { id, x: e.clientX, y: e.clientY } : null);
            onHoverNode?.(id);
          }}
          style={onPick ? { cursor: hover ? "pointer" : "grab" } : undefined}
          onMouseUp={(e) => {
            const g = drag.current; drag.current = null;
            if (onPick && g && !g.moved && tree && view.current) { const id = at(e.clientX, e.clientY); if (id) onPick(id); }
          }}
          onMouseLeave={() => { drag.current = null; setHover(null); onHoverNode?.(null); }} />
      </div>
      {hovered && hover && createPortal(<NodeTip key={hover.id} x={hover.x} y={hover.y} kind={hovered[2]} name={hovered[3]} stats={hovered[4]}
        taken={have.has(hover.id)} set={have.has(hover.id) ? sets?.[hover.id] : undefined}
        lines={[
          attrs?.[hover.id] ? `Pick: ${{ str: "Strength", dex: "Dexterity", int: "Intelligence" }[attrs[hover.id]]}` : "",
          extra?.[hover.id] ?? "", badges?.[hover.id] ? `Take this ${ordinal(badges[hover.id])}` : "",
          tree ? lockLine(tree, hover.id) : "",
        ].filter(Boolean)}
        tag={added.has(hover.id) ? ["New this stage", GREEN] : removed.has(hover.id) ? ["Take this back this stage", RED] : null} />, document.body)}
    </div>
  );
}

/** The padlock as a little picture, for legends and lists. */
export function LockIcon({ size = 12, colour = LOCK_COL }: { size?: number; colour?: string }) {
  return (
    <svg className="tc-lock" width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3.6 5.4V4a2.4 2.4 0 0 1 4.8 0v1.4" fill="none" stroke={colour} strokeWidth="1.5" />
      <rect x="2.2" y="5.3" width="7.6" height="5.6" rx="1" fill={colour} />
    </svg>
  );
}

const KIND_NAME: Record<number, string> = { 0: "Passive", 1: "Notable passive", 2: "Keystone", 3: "Mastery", 4: "Jewel socket", 5: "Class start", 6: "Ascendancy start" };

/** The box on hovering a passive, like Solved Exile's (12 Dec, "I can't mouse over the tree and see what the nodes
 *  are"): its name in a header coloured by kind, its stats, then what the guide says about it. Drawn on the page itself
 *  (a panel you can move clips anything inside it, which hid the old box), kept inside the window. */
export function NodeTip({ x, y, kind, name, stats, taken, set, lines, tag }: {
  x: number; y: number; kind: number; name: string; stats: string[]; taken: boolean; set?: 1 | 2; lines: string[]; tag: [string, string] | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x + 16, top: y + 16 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const left = x + 16 + r.width > window.innerWidth - 8 ? Math.max(8, x - 16 - r.width) : x + 16;
    const top = y + 16 + r.height > window.innerHeight - 8 ? Math.max(8, y - 16 - r.height) : y + 16;
    setPos({ left, top });
  }, [x, y]);
  return (
    <div ref={box} className={`tc-tip k${kind}`} style={pos}>
      <div className="tc-tip-head">
        <span className="tc-tip-name">{name || KIND_NAME[kind] || "Passive"}</span>
        <span className="tc-tip-kind">{KIND_NAME[kind] ?? "Passive"}{taken ? " · taken" : ""}{set ? ` · weapon set ${set === 1 ? "I" : "II"}` : ""}</span>
      </div>
      {stats.length > 0 && <div className="tc-tip-stats">{stats.map((t, i) => <div key={i}>{t}</div>)}</div>}
      {(lines.length > 0 || tag) && <div className="tc-tip-guide">
        {lines.map((t) => <div key={t}>{t}</div>)}
        {tag && <div style={{ color: tag[1] }}>{tag[0]}</div>}
      </div>}
    </div>
  );
}
