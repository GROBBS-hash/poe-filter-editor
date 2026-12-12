import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ResizeGrips, WinBar } from "./WinFrame";
import Panels, { spot, type Layouts, type Panel } from "./Panels";
import AtlasTreeView, { AtlasStore, ChoiceList, StepBar, StepList, StrategyNotes, currentStrategy, useStep } from "./AtlasTreeView";

// The F7 window as panels he arranges (12 Dec 2026, "make all our windows modular like the build one"): the tree,
// its steps, the notables and choices, and the notes, all at once (notes used to be a tab of their own).
const ATLAS_MIN: Record<string, [number, number]> = { tree: [3, 8] };
const A = spot(ATLAS_MIN);
const ATLAS_LAYOUT: Layouts = {
  lg: [A("steps", 0, 0, 2, 24), A("tree", 2, 0, 7, 24), A("choices", 9, 0, 3, 14), A("notes", 9, 14, 3, 10)],
  md: [A("steps", 0, 0, 3, 22), A("tree", 3, 0, 9, 22), A("choices", 0, 22, 7, 12), A("notes", 7, 22, 5, 12)],
  sm: [A("tree", 0, 0, 1, 14), A("steps", 0, 14, 1, 10), A("choices", 0, 24, 1, 10), A("notes", 0, 34, 1, 10)],
};

/** Gives its child the height it has to draw in. */
function TreeFill({ children }: { children: (h: number) => React.ReactNode }) {
  const [ref, size] = useSize<HTMLDivElement>();
  return <div className="ao-treebox" ref={ref}>{size.h > 0 && children(size.h)}</div>;
}

/** Size of an element, kept up to date as the window is resized. */
function useSize<T extends HTMLElement>(): [(el: T | null) => void, { w: number; h: number }] {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const watch = useRef<ResizeObserver | null>(null);
  // Called when the element comes and goes, not on every draw; the same size changes nothing (it used to redraw for ever).
  const ref = useCallback((el: T | null) => {
    watch.current?.disconnect();
    watch.current = null;
    if (!el) return;
    watch.current = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize((s) => (s.w === r.width && s.h === r.height ? s : { w: r.width, h: r.height }));
    });
    watch.current.observe(el);
  }, []);
  return [ref, size];
}

/**
 * The atlas strategy window over the game (F7): steps on the left, the tree up to the chosen step on the
 * right, notes on their own tab. Nothing scrolls the whole window: the tree fits the space, lists scroll in place.
 * Opens without taking the game's focus; remembers its size and place (atlas_app.rs).
 */
export default function AtlasOverlay() {
  const [store, setStore] = useState<AtlasStore | null>(null);
  const [key, setKey] = useState("F7");

  const load = () => {
    invoke<AtlasStore>("atlas_list").then(setStore).catch(() => setStore(null));
    invoke<{ key_atlas?: string }>("get_settings").then((s) => setKey(s?.key_atlas || "F7")).catch(() => {});
  };
  useEffect(() => {
    load();
    const un = listen("atlas-changed", load);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") invoke("hide_atlas_window"); };
    window.addEventListener("keydown", onKey);
    return () => { un.then((f) => f()); window.removeEventListener("keydown", onKey); };
  }, []);

  const s = currentStrategy(store);
  const vi = s && store ? Math.max(0, Math.min(store.active === s.id ? store.variant : 0, s.variants.length - 1)) : 0;
  const v = s?.variants[vi];
  const steps = v?.steps ?? [];
  const [step, setStep] = useStep(`${s?.id ?? 0}-${vi}`, steps.length);
  const [find, setFind] = useState<{ id: number; n: number } | null>(null);
  const finder = (id: number) => setFind((f) => ({ id, n: (f?.n ?? 0) + 1 }));

  return (
    <div className="bo ao">
      <WinBar title={<span title={s?.name}>{s ? s.name : "Atlas strategy"}</span>} hint={`drag to move · Esc / ${key} to hide`}
        onClose={() => invoke("hide_atlas_window")} />
      {!s ? (
        <div className="ao-empty"><div className="empty">No atlas strategy yet. Paste a maxroll or pathofexile.com link on the Atlas tree page.<br />
          <button className="primary empty-go" onClick={() => invoke("open_editor", { tab: "atlas" })}>Open the Atlas tree page</button></div></div>
      ) : (
        <>
          <div className="ao-head">
            {store && store.list.length > 1 && (
              <select value={s.id} onChange={(e) => invoke<AtlasStore>("atlas_use", { id: Number(e.target.value), variant: 0 }).then(setStore)}>
                {store.list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            )}
            {s.variants.length > 1 && (
              <select value={vi} onChange={(e) => invoke<AtlasStore>("atlas_use", { id: s.id, variant: Number(e.target.value) }).then(setStore)}>
                {s.variants.map((x, i) => <option key={i} value={i}>{x.name}</option>)}
              </select>
            )}
            <span className="grow" />
          </div>
          <div className="ao-body ao-panels">
            <Panels storeKey="atlas-panels-v1" defaults={ATLAS_LAYOUT} min={ATLAS_MIN} hint={false} panels={([
              { id: "tree", title: "Tree", fill: true, body: <>
                {steps.length > 0 && <StepBar steps={steps} step={step} onStep={setStep} />}
                <TreeFill>{(h) => v && <AtlasTreeView key={`${s.id}-${vi}`} nodes={v.nodes} choices={v.choices}
                  steps={steps} step={step} height={Math.max(160, h - 34)} compact find={find} />}</TreeFill>
              </> },
              steps.length > 0 && { id: "steps", title: `Steps · ${steps[steps.length - 1].total} points`, body: <StepList steps={steps} step={step} onStep={setStep} /> },
              v && { id: "choices", title: "Notables and choices", body: <ChoiceList nodes={v.nodes} choices={v.choices} steps={steps} step={step} onFind={finder} /> },
              { id: "notes", title: "Notes", body: <div className="ao-notes"><StrategyNotes s={s} v={v} /></div> },
            ] as (Panel | false | undefined)[]).filter((x): x is Panel => !!x)} />
          </div>
        </>
      )}
      <ResizeGrips />
    </div>
  );
}
