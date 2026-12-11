import React, { useEffect, useRef, useState } from "react";
import { Responsive, type Layout, type Layouts } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";


export type Panel = { id: string; title: string; body: React.ReactNode; /** the body fills the panel (the tree) instead of scrolling */ fill?: boolean };

// Rows are 30px plus a 10px gap. "lg" is his 2560x1440 screen: the tree and what you need while levelling fill the
// first screen, the rest is below. "md" is an upright 1440-wide screen (or a smaller window): taller, two columns.
const L = (id: string, x: number, y: number, w: number, h: number): Layout => ({ i: id, x, y, w, h, minW: 2, minH: 3 });
const DEFAULTS: Layouts = {
  lg: [L("tree", 0, 0, 7, 20), L("notables", 7, 0, 2, 20), L("gems", 9, 0, 3, 10), L("gear", 9, 10, 3, 10),
    L("search", 0, 20, 4, 6), L("look", 4, 20, 5, 6), L("where", 9, 20, 3, 8), L("how", 0, 26, 6, 8),
    L("asc", 6, 26, 3, 8), L("rewards", 0, 34, 12, 8), L("notes", 0, 42, 12, 6)],
  md: [L("tree", 0, 0, 8, 22), L("notables", 8, 0, 4, 22), L("gems", 0, 22, 6, 10), L("gear", 6, 22, 6, 10),
    L("search", 0, 32, 6, 6), L("look", 6, 32, 6, 6), L("where", 0, 38, 6, 8), L("how", 6, 38, 6, 8),
    L("asc", 0, 46, 4, 8), L("rewards", 4, 46, 8, 8), L("notes", 0, 54, 12, 6)],
  sm: [L("tree", 0, 0, 1, 14), L("notables", 0, 14, 1, 8), L("gems", 0, 22, 1, 8), L("gear", 0, 30, 1, 8),
    L("search", 0, 38, 1, 5), L("look", 0, 43, 1, 6), L("where", 0, 49, 1, 6), L("how", 0, 55, 1, 6),
    L("asc", 0, 61, 1, 7), L("rewards", 0, 68, 1, 8), L("notes", 0, 76, 1, 5)],
};
const KEY = "guide-panels-v1";
const load = (): Layouts => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return DEFAULTS; } };

/** My build's guide as panels he moves and sizes himself (12 Dec 2026, after "even on my one big screen I still have
 *  to scroll" and "a little bit cluttered"): drag a panel by its title, drag its edge or corner to size it. Where he puts
 *  them is remembered for each screen width; "Reset layout" puts them back. Panels a stage has nothing for are left out,
 *  and keep their place for the stages that do. */
export default function GuidePanels({ panels }: { panels: Panel[] }) {
  const [layouts, setLayouts] = useState<Layouts>(load);
  const [bp, setBp] = useState("lg");
  // The grid follows its box's width (the page can change width without the window resizing: side bar, scroll bar).
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.floor(el.getBoundingClientRect().width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [gen, setGen] = useState(0); // a new grid on "Reset layout": the grid keeps its own copy otherwise
  const change = (_cur: Layout[], all: Layouts) => {
    // Keep the spots of panels not shown this stage.
    const merged: Layouts = {};
    for (const k of Object.keys(DEFAULTS)) {
      const now = all[k] ?? [];
      const old = (layouts[k] ?? DEFAULTS[k]).filter((l) => !now.some((n) => n.i === l.i));
      merged[k] = [...now, ...old];
    }
    setLayouts(merged);
    try { localStorage.setItem(KEY, JSON.stringify(merged)); } catch { /* full */ }
  };
  const reset = () => { localStorage.removeItem(KEY); setLayouts(JSON.parse(JSON.stringify(DEFAULTS))); setGen((x) => x + 1); };
  return (
    <div className="gpn">
      <div className="gpn-bar muted small">
        Drag a panel by its title to move it, and drag its edge or corner to make it bigger or smaller. Your layout is remembered.
        <button className="small" onClick={reset}>Reset layout</button>
      </div>
      <div ref={box}>
      {width > 0 && <Responsive key={gen} width={width} className="gpn-grid" layouts={layouts} breakpoints={{ lg: 1800, md: 1000, sm: 0 }} cols={{ lg: 12, md: 12, sm: 1 }}
        rowHeight={30} margin={[10, 10]} containerPadding={[0, 0]} draggableHandle=".gpn-head" draggableCancel="button,input,a"
        resizeHandles={["se", "e", "s"]} onLayoutChange={change} onBreakpointChange={setBp} compactType="vertical">
        {panels.map((p) => (
          <div key={p.id} className={`gpn-panel ${p.fill ? "fill" : ""}`} data-bp={bp}>
            <div className="gpn-head" title="Drag to move"><span className="gpn-grip">⠿</span>{p.title}</div>
            <div className="gpn-body">{p.body}</div>
          </div>
        ))}
      </Responsive>}
      </div>
    </div>
  );
}
