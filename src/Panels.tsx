import React, { useEffect, useRef, useState } from "react";
import { Responsive, type Layout, type Layouts } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import "./panels.css";

export type Panel = { id: string; title: string; body: React.ReactNode; /** the body fills the panel (a tree) instead of scrolling */ fill?: boolean };
export type { Layouts };

/** A panel's spot: column, row, width, height (rows are 30px plus a 10px gap; 12 columns, 1 on a narrow window). */
export const spot = (min: Record<string, [number, number]>) => (id: string, x: number, y: number, w: number, h: number): Layout =>
  ({ i: id, x, y, w, h, minW: min[id]?.[0] ?? 2, minH: min[id]?.[1] ?? 3 });

/** The saved layout, with any panel squashed below its smallest size put back where it starts (12 Dec: a stage with
 *  no tree hid the tree panels, and coming back the grid gave them its 1x1 default, leaving two empty title bars). */
function load(key: string, defaults: Layouts, min: Record<string, [number, number]>): Layouts {
  let saved: Layouts = {};
  try { saved = JSON.parse(localStorage.getItem(key) ?? "{}"); } catch { /* none */ }
  const out: Layouts = {};
  for (const k of Object.keys(defaults)) {
    const cols = k === "sm" ? 1 : 2;
    out[k] = (saved[k] ?? defaults[k]).map((l) => {
      const d = defaults[k].find((x) => x.i === l.i);
      const [mw, mh] = min[l.i] ?? [cols, 3];
      return d && (l.w < Math.min(mw, d.w) || l.h < mh) ? { ...d } : { ...l, minW: d?.minW, minH: d?.minH };
    }).filter((l) => defaults[k].some((d) => d.i === l.i));
    for (const d of defaults[k]) if (!out[k].some((l) => l.i === d.i)) out[k].push({ ...d });
  }
  return out;
}

/** Panels he moves and sizes himself (12 Dec 2026: My build first, after "even on my one big screen I still have to
 *  scroll"; then Home and the F7 atlas window, "make all our windows modular like the build one"): drag a panel by
 *  its title, drag its edge or corner to size it. Where he puts them is remembered under `storeKey` for each width
 *  (lg from 1800px, md from 1000px, sm narrower); "Reset layout" puts them back. Panels with nothing to show are left
 *  out and keep their place. */
export default function Panels({ storeKey, defaults, min = {}, title, compactBreakpoints, panels: all, hint = true, defaultHidden = [] }: {
  title?: string; compactBreakpoints?: boolean; storeKey: string; defaults: Layouts; min?: Record<string, [number, number]>; panels: Panel[]; hint?: boolean;
  /** Panels hidden until he shows them (the in-game windows start with fewer). */
  defaultHidden?: string[];
}) {
  const [layouts, setLayouts] = useState<Layouts>(() => load(storeKey, defaults, min));
  // Panels he hid with their "Hide" button, listed in the bar to show again (12 Dec: pages in game keep only what you
  // glance at mid-map).
  const hideKey = `${storeKey}-hidden`;
  const [hidden, setHidden] = useState<string[]>(() => { try { const h = localStorage.getItem(hideKey); return h ? JSON.parse(h) : defaultHidden; } catch { return defaultHidden; } });
  const putHidden = (h: string[]) => { setHidden(h); try { localStorage.setItem(hideKey, JSON.stringify(h)); } catch { /* full */ } };
  const panels = all.filter((p) => !hidden.includes(p.id));
  const off = all.filter((p) => hidden.includes(p.id));
  // Which layout is showing, worked out from the width in the same render the grid gets it (12 Dec: kept as state it
  // lagged a render behind, so when the editor started minimised (narrow) and then opened full size, the panels took
  // the narrow layout's spots into the wide one: one thin column, every restart). Same rule as the grid's own.
  const widths = compactBreakpoints ? {lg: 1130, md: 735, sm: 0} : {lg: 1800, md: 1000, sm: 0};
  const bpOf = (w: number) => (w > widths.lg ? "lg" : w > widths.md ? "md" : "sm");
  // The grid follows its box's width (the page can change width without the window resizing: side bar, scroll bar).
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Measured again whenever the window shows or resizes, and every second as a backstop: the F6 window is measured
  // while hidden (12 Dec: the guide came up as one 160px-wide column on his 2000px-wide F6 window).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => { const w = Math.floor(el.getBoundingClientRect().width); if (w > 0) setWidth((old) => (old === w ? old : w)); };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    window.addEventListener("focus", measure);
    document.addEventListener("visibilitychange", measure);
    const t = window.setInterval(measure, 1000);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); window.removeEventListener("focus", measure); document.removeEventListener("visibilitychange", measure); clearInterval(t); };
  }, []);
  const [gen, setGen] = useState(0); // a new grid on "Reset layout": the grid keeps its own copy otherwise
  const change = (_cur: Layout[], all: Layouts) => {
    // Keep the spots of panels not shown this stage.
    const merged: Layouts = {};
    for (const k of Object.keys(defaults)) {
      const now = all[k] ?? [];
      const old = (layouts[k] ?? defaults[k]).filter((l) => !now.some((n) => n.i === l.i));
      merged[k] = [...now, ...old];
    }
    setLayouts(merged);
    try { localStorage.setItem(storeKey, JSON.stringify(merged)); } catch { /* full */ }
  };
  const reset = () => { localStorage.removeItem(storeKey); localStorage.removeItem(hideKey); setHidden(defaultHidden); setLayouts(JSON.parse(JSON.stringify(defaults))); setGen((x) => x + 1); };
  return (
    <div className="gpn">
      <div className="gpn-bar muted small">
        {title && <h2>{title}</h2>}
        {hint && "Drag a panel by its title to move it, and drag its edge or corner to make it bigger or smaller. Your layout is remembered."}
        {off.length > 0 && <span className="gpn-off">Hidden:{off.map((p) => (
          <button key={p.id} className="small" title="Show this panel again" onClick={() => putHidden(hidden.filter((h) => h !== p.id))}>+ {p.title}</button>
        ))}</span>}
        <button className="small gpn-reset" onClick={reset}>Reset layout</button>
      </div>
      <div ref={box}>
      {width > 0 && (() => { const bp = bpOf(width); return <Responsive key={gen} width={width} className="gpn-grid" layouts={layouts} breakpoints={widths} cols={{ lg: 12, md: 12, sm: 1 }}
        rowHeight={30} margin={[10, 10]} containerPadding={[0, 0]} draggableHandle=".gpn-head" draggableCancel="button,input,a"
        resizeHandles={["se", "e", "s"]} onLayoutChange={change} compactType="vertical">
        {panels.map((p) => (
          // Its saved spot goes with it: a panel back after a stage without it otherwise comes back 1x1.
          <div key={p.id} className={`gpn-panel ${p.fill ? "fill" : ""}`} data-bp={bp}
            data-grid={(layouts[bp] ?? defaults[bp]).find((l) => l.i === p.id) ?? defaults[bp].find((l) => l.i === p.id)}>
            <div className="gpn-head" title="Drag to move"><span className="gpn-grip">⠿</span><span className="gpn-title">{p.title}</span>
              <button className="gpn-hide" title="Hide this panel (show it again from the bar above)" onClick={() => putHidden([...hidden, p.id])}>–</button></div>
            <div className="gpn-body">{p.body}</div>
          </div>
        ))}
      </Responsive>; })()}
      </div>
    </div>
  );
}
