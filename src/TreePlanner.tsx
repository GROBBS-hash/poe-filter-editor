/** Planning your own tree in My build (15 Dec 2026, option D of the mock-up): click passives on the real tree, the
 *  shortest way is taken; a weapon set switch; points counted against the stage before; undo; start from a blank tree,
 *  another guide's stage or a Path of Building code (a top player's, from poe.ninja). Saved into the stage. */
import { type MouseEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import TreeCanvas, { NodeTip, type Attr } from "./TreeCanvas";
import { loadTree, forClass, type TreeData } from "./TreeView";
import { cleanSets, type Guide, type GuideTree } from "./mobaGuide";
import { addPreview, addTo, emptyTree, pointCount, removeFrom, routeOf, treeAll, treeFromPob, type RouteStep } from "./ownTree";
import { SetNote } from "./GuideParts";
import { lockOrder } from "./treeLocks";

const SET = ["Shared", "Weapon set I", "Weapon set II"];

/** The tree of the stage before `stage` that has one (what "new" and "take back" are measured against). */
export const treeBefore = (g: Guide, stage: number) => g.stages.slice(0, stage).reverse().find((s) => s.tree)?.tree ?? null;

export default function TreePlanner({ g, stage, guides, onSave, onClose }: {
  g: Guide; stage: number; guides: Guide[]; onSave: (t: GuideTree) => void; onClose: () => void;
}) {
  const [tree, setTree] = useState<TreeData | null>(null);
  const [t, setT] = useState<GuideTree>(() => cleanSets(g.stages[stage]?.tree ?? treeBefore(g, stage) ?? emptyTree()));
  const [undo, setUndo] = useState<GuideTree[]>([]);
  const [set, setSet] = useState<0 | 1 | 2>(0);
  const [hover, setHover] = useState<string | null>(null);
  const [from, setFrom] = useState(false);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { loadTree("Poe2").then((x) => setTree(forClass(x, g.cls || undefined))).catch(() => setTree(null)); }, [g.cls]);

  const before = treeBefore(g, stage);
  const change = (n: GuideTree) => { setUndo((u) => [...u.slice(-49), t]); setT(n); setMsg(""); };
  const have = useMemo(() => new Set(treeAll(t).map(String)), [t]);
  const preview = useMemo(() => (tree && hover && !have.has(hover) && !tree.nodes[hover]?.[5] ? addPreview(tree, g.cls, t, hover, set) : []), [tree, hover, t, set, have, g.cls]);
  const pick = (id: string) => {
    if (!tree || tree.nodes[id]?.[5] || tree.nodes[id]?.[2] === 5) return;
    if (have.has(id)) { change(removeFrom(tree, g.cls, t, id)); return; }
    const n = addTo(tree, g.cls, t, id, set);
    if (n === t) setMsg("There's no way there from your tree on this weapon set."); else change(n);
  };
  const sets = useMemo(() => {
    const o: Record<string, 1 | 2> = {};
    t.set1.forEach((x) => { o[String(x)] = 1; }); t.set2.forEach((x) => { o[String(x)] = 2; });
    return o;
  }, [t]);
  const attrs = useMemo(() => Object.fromEntries(t.attrs.filter((a) => /^(str|dex|int)$/.test(a.attr)).map((a) => [String(a.id), a.attr as Attr])), [t]);
  const badges = useMemo(() => (tree ? Object.fromEntries(lockOrder(tree, t.order.filter((o) => have.has(String(o.id))), (o) => o.id).map((o, i) => [String(o.id), i + 1])) : {}), [tree, t, have]);
  const extra = useMemo(() => {
    const o: Record<string, string> = {};
    if (hover) o[hover] = have.has(hover) ? "Click: take it back (and what hangs off it)" : preview.length ? `Click: take it, ${preview.length} point${preview.length > 1 ? "s" : ""}${set ? ` on ${SET[set]}` : ""}` : "";
    return o;
  }, [hover, have, preview, set]);
  const was = new Set(treeAll(before).map(String));
  const added = [...have].filter((x) => !was.has(x)).length;
  const back = before ? [...was].filter((x) => !have.has(x)).length : 0;

  const startFrom = async (what: "blank" | "before" | "pob" | { g: Guide; s: number }) => {
    setMsg("");
    try {
      if (what === "blank") change(emptyTree());
      else if (what === "before") change(cleanSets(before ?? emptyTree()));
      else if (what === "pob") {
        if (!tree) return;
        const r = await treeFromPob(code, tree);
        if (r.cls && g.cls && r.cls !== g.cls) setMsg(`Note: that build is a ${r.asc || r.cls}, this one is a ${g.asc || g.cls}.`);
        change(r.t); setCode("");
      } else change(cleanSets(JSON.parse(JSON.stringify(what.g.stages[what.s].tree))));
      setFrom(false);
    } catch (e) { setMsg(String(e).replace(/^Error: /, "")); }
  };
  const others = guides.flatMap((x) => x.stages.map((s, i) => ({ g: x, s: i, title: s.title })).filter((o) => o.g.stages[o.s].tree && !(o.g === g && o.s === stage)));

  return (
    <div className="tp">
      <div className="tp-bar">
        <b>Planning: {g.stages[stage]?.title}</b>
        <span className="tp-sets">Add to:
          {([0, 1, 2] as const).map((k) => <button key={k} className={`small tc-set-btn s${k} ${set === k ? "on" : ""}`} onClick={() => setSet(k)}>{SET[k]}</button>)}
        </span>
        <span className="tp-count"><b>{pointCount(t)}</b> points{before ? <> · <span className="tp-add">+{added} new</span>{back ? <> · <span className="tp-back">{back} to take back</span></> : null}</> : null}</span>
        <span className="grow" />
        <button className="small" disabled={!undo.length} onClick={() => { setT(undo[undo.length - 1]); setUndo(undo.slice(0, -1)); }}>Undo</button>
        <button className="small" onClick={() => setFrom(!from)}>Start from…</button>
        <button className="small primary" onClick={() => onSave(t)}>Save to My build</button>
        <button className="link small" onClick={onClose}>Cancel</button>
      </div>
      {from && (
        <div className="tp-from">
          <button className="small" onClick={() => startFrom("blank")}>A blank tree</button>
          {before && <button className="small" onClick={() => startFrom("before")}>The stage before</button>}
          {others.map((o) => <button key={`${o.g.url}-${o.s}`} className="small" onClick={() => startFrom(o)}>{o.g === g ? "" : `${o.g.author || o.g.title}: `}{o.title}</button>)}
          <div className="row">
            <input className="text grow" placeholder="Or paste a Path of Building code (poe.ninja: open a character, Path of Building export, Copy)" value={code} onChange={(e) => setCode(e.target.value)} />
            <button className="small primary" disabled={!code.trim() || !tree} onClick={() => startFrom("pob")}>Use this tree</button>
          </div>
        </div>
      )}
      <p className="muted small tp-help">Click a passive to take it: the shortest way there is added (shown in white first). Click one you have to take it back. {set ? `New points go on ${SET[set]}.` : "Pick a weapon set above for points that only work on that set."}</p>
      {msg && <p className="note small">{msg}</p>}
      {/* Ascendancy points ride along so the tree knows what they unlock (The Unseen Path); they aren't drawn here. */}
      <TreeCanvas nodes={[...treeAll(t), ...(t.asc ?? [])]} previous={before ? [...treeAll(before), ...(before.asc ?? [])] : undefined} cls={g.cls || undefined} sets={sets} attrs={attrs} badges={badges} extra={extra}
        minHeight={420} onPick={pick} onHoverNode={setHover} preview={preview} />
    </div>
  );
}

/** Your route to this stage's tree (option D): take back first, then each notable with the points on the way, ticked
 *  off as you go. The first step not ticked is "next". The box ticks a step; its name shows it on the tree, and hovering
 *  it says what it does (25 Dec 2026: the whole row only ticked). */
export function RoutePanel({ g, stage, done, tick, onPick }: { g: Guide; stage: number; done: Set<string>; tick: (key: string) => void; onPick: (id: number) => void }) {
  const [tip, setTip] = useState<{ id: number; x: number; y: number } | null>(null);
  const [tree, setTree] = useState<TreeData | null>(null);
  useEffect(() => { loadTree("Poe2").then((x) => setTree(forClass(x, g.cls || undefined))).catch(() => setTree(null)); }, [g.cls]);
  const t = g.stages[stage]?.tree;
  if (!t) return <p className="muted small">No tree planned for this stage yet. Press <b>Edit tree</b> on the tree.</p>;
  if (!tree) return <p className="muted small">Loading the tree…</p>;
  const before = treeBefore(g, stage);
  const r = routeOf(tree, g.cls, before, cleanSets(t));
  const key = (s: RouteStep | "back") => `route:${stage}:${s === "back" ? "back" : s.id ?? "rest"}`;
  const names = (ids: number[]) => {
    const big = ids.filter((x) => { const k = tree.nodes[String(x)]?.[2]; return k === 1 || k === 2; }).map((x) => tree.nodes[String(x)][3]);
    const small = ids.length - big.length;
    return [...big, small ? `${small} small` : ""].filter(Boolean).join(", ");
  };
  const steps: { k: string; n: number; text: ReactNode; set: number; at?: number; id?: number }[] = [];
  if (r.back.length) steps.push({ k: key("back"), n: r.back.length, set: 0, at: r.back[0], text: <><b className="tp-back">Take back {r.back.length}</b> <span className="muted">({names(r.back)})</span></> });
  r.steps.forEach((s) => steps.push({ k: key(s), n: s.points.length, set: s.set, at: s.id ?? s.points[0], id: s.id ?? undefined, text: <><b>{s.name}</b>{s.points.length > 1 && <span className="muted"> · {s.points.length - (s.id ? 1 : 0)} on the way</span>}</> }));
  const next = steps.findIndex((s) => !done.has(s.k));
  let total = 0;
  const left = steps.filter((s) => !done.has(s.k) && s.k !== key("back")).reduce((a, s) => a + s.n, 0);
  const tipNode = tip && tree.nodes[String(tip.id)];
  /** A step's name as a button: click for the tree, hover for what the passive does. */
  const see = (s: (typeof steps)[number], cls: string, body: ReactNode) => {
    const move = (e: MouseEvent) => { if (s.id != null) setTip({ id: s.id, x: e.clientX, y: e.clientY }); };
    return <button className={`tp-see ${cls}`} disabled={s.at == null} title={s.id == null ? "See it on the tree" : undefined}
      onClick={() => { setTip(null); if (s.at != null) onPick(s.at); }} onMouseEnter={move} onMouseMove={move} onMouseLeave={() => setTip(null)}>{body}</button>;
  };
  return (
    <div className="tp-route">
      {tip && tipNode && createPortal(<NodeTip key={tip.id} x={tip.x} y={tip.y} kind={tipNode[2]} name={tipNode[3]} stats={tipNode[4]} taken={false} lines={["Click to see it on the tree"]} tag={null} />, document.body)}
      {next >= 0 ? see(steps[next], "tp-next", <>Next: {steps[next].text} <span className="muted">({steps[next].n} point{steps[next].n > 1 ? "s" : ""})</span></>)
        : <div className="tp-next">All done for this stage.</div>}
      <div className="muted small">{left} points left to spend{before ? ` from ${g.stages.slice(0, stage).reverse().find((s) => s.tree)?.title}` : ""}. Click a name to see it on the tree. Tick the box once you have it in game.</div>
      <SetNote stages={g.stages} stage={stage} t={cleanSets(t)} />
      {steps.map((s, i) => {
        if (s.k !== key("back")) total += s.n;
        return (
          <div key={s.k} className={`tp-step ${done.has(s.k) ? "done" : ""} ${i === next ? "next" : ""}`}>
            <label className="tp-tick" title="Tick it once you have it"><input type="checkbox" aria-label={`Step ${i + 1} taken`} checked={done.has(s.k)} onChange={() => tick(s.k)} /></label>
            {see(s, "grow", <>
              <span className="tp-step-n">{i + 1}</span>
              <span className="tp-step-pts">{s.k === key("back") ? `−${s.n}` : `${s.n} pt`}</span>
              <span className="grow">{s.text}{s.set ? <b className={`gd-set s${s.set}`}>{s.set === 1 ? "I" : "II"}</b> : null}</span>
              {s.k !== key("back") && <span className="muted small" title="Points from the start of this route">{total}</span>}
            </>)}
          </div>
        );
      })}
    </div>
  );
}
