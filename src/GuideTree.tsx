import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { friendly } from "./errors";
import { canPob, guidePobCode } from "./guidePob";
import TreeCanvas, { LockIcon, NodeTip, type Attr } from "./TreeCanvas";
import { keysOf, lockLine, lockOrder } from "./treeLocks";
import TreeView, { Ascendancy, loadTree, forClass, type TreeData } from "./TreeView";
import { setPlan } from "./treeSets";
import { cleanSets, type Guide, type GuideTree } from "./mobaGuide";

const all = (t: GuideTree | null | undefined) => (t ? [...t.nodes, ...t.set1, ...t.set2, ...t.asc] : []);
const ordinal = (k: number) => `${k}${k % 100 >= 11 && k % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][k % 10] ?? "th"}`;
export type TreeFocus = { id: number; n: number } | null;

/** The stage whose tree to show for `stage`: itself, or the last one before it with a tree (12 Dec: GuyThatDies left
 *  Level 52-65's tree empty, and the panel just vanished). -1 when no stage up to here has one. */
export function treeStage(g: Guide, stage: number) {
  for (let i = Math.min(stage, g.stages.length - 1); i >= 0; i--) if (g.stages[i]?.tree) return i;
  return -1;
}

/** "GuyThatDies hasn't added a tree for this stage yet: showing Level 14-51's tree." */
export function TreeFallbackNote({ g, stage }: { g: Guide; stage: number }) {
  const from = treeStage(g, stage);
  if (from < 0 || from === stage) return null;
  return <p className="gd-tree-fallback small">{g.author || "The writer"} hasn't added a tree for this stage yet: showing <b>{g.stages[from].title}</b>'s tree.</p>;
}

/** The guide's tree data (cached), for the class's start passives and which passives the game hides. */
function useGuideTree(g: Guide) {
  const [tree, setTree] = useState<TreeData | null>(null);
  useEffect(() => { loadTree(g.game).then((x) => setTree(forClass(x, g.cls || undefined))).catch(() => setTree(null)); }, [g.game, g.cls]);
  return tree;
}

/** What a stage's tree shows: its points, what's new since the last stage with a tree, the writer's order (a passive
 *  the game hides until others are taken moved after them, 19 Dec 2026). */
function stageTree(g: Guide, stage: number, tree: TreeData | null) {
  const raw = g.stages[stage]?.tree;
  if (!raw) return null;
  const t = cleanSets(raw);
  const before = g.stages.slice(0, stage).reverse().find((x) => x.tree)?.tree ?? null;
  const prev = before ? new Set(all(before)) : null;
  const inTree = t.order.filter((p) => t.nodes.includes(p.id) || t.set1.includes(p.id) || t.set2.includes(p.id));
  const order = tree ? lockOrder(tree, inTree, (p) => p.id) : inTree;
  const badges = Object.fromEntries(order.map((p, i) => [String(p.id), i + 1]));
  const extra: Record<string, string> = {};
  t.set1.forEach((id) => { extra[String(id)] = "Weapon set I point: only while you use weapon set I"; });
  t.set2.forEach((id) => { extra[String(id)] = "Weapon set II point: only while you use weapon set II"; });
  const sets: Record<string, 1 | 2> = {};
  t.set1.forEach((id) => { sets[String(id)] = 1; });
  t.set2.forEach((id) => { sets[String(id)] = 2; });
  const setOf = (id: number) => sets[String(id)];
  const attrs: Record<string, Attr> = {};
  t.attrs.forEach((a) => { if (a.attr === "str" || a.attr === "dex" || a.attr === "int") attrs[String(a.id)] = a.attr; });
  const isNew = (id: number) => !!prev && !prev.has(id);
  return { t, before, prev, order, badges, extra, attrs, isNew, sets, setOf, main: t.nodes.length + t.set1.length + t.set2.length,
    newCount: prev ? all(t).filter((id) => !prev.has(id)).length : 0 };
}

/** The build into Solved Exile in one click (12 Dec 2026): the code is copied, Solved Exile opens, and a note there says
 *  where to paste it. */
export const SE_NOTE = "se-note";
export async function sendToSolvedExile(g: Guide, stage: number) {
  const code = g.pob ?? await guidePobCode(g, stage);
  await invoke("copy_text", { text: code });
  (window as unknown as Record<string, unknown>).__seNote = !g.pob;
  window.dispatchEvent(new CustomEvent("goto-tab", { detail: "solvedexile" }));
  window.dispatchEvent(new CustomEvent(SE_NOTE, { detail: !g.pob }));
}

/** The tree itself, with the game's art, and the buttons that take the build elsewhere. */
export function GuideTreeMap({ g, stage, focus, minHeight = 320, popped, onEdit }: { g: Guide; stage: number; focus?: TreeFocus; minHeight?: number; popped?: boolean; onEdit?: () => void }) {
  const [msg, setMsg] = useState("");
  const st = stageTree(g, stage, useGuideTree(g));
  if (!st) return <p className="muted small">This stage has no passive tree in the guide.</p>;
  const { t, before, badges, extra, attrs, prev, newCount, sets } = st;
  const toSe = () => { setMsg(""); sendToSolvedExile(g, stage).catch((e) => setMsg(friendly(e))); };
  const toPob = async () => {
    setMsg("");
    try { await invoke("copy_text", { text: g.pob ?? await guidePobCode(g, stage) }); setMsg("Copied. In Path of Building: Import/Export Build, paste it in the box, then Import."); }
    catch (e) { setMsg(friendly(e)); }
  };
  return (
    <div className="gd-tree2">
      <div className="gd-tree-head">
        <span className="muted small">{t.nodes.length} points{t.set1.length ? <> · <b className="gd-set s1">I</b> {t.set1.length}</> : null}{t.set2.length ? <> · <b className="gd-set s2">II</b> {t.set2.length}</> : null}{t.asc.length ? ` · ${t.asc.length} ascendancy` : ""}{prev ? ` · ${newCount} new this stage` : ""}</span>
        <span className="grow" />
        {onEdit && <button className="small primary" title="Plan this stage's tree: click passives, the shortest way is taken" onClick={onEdit}>Edit tree</button>}
        {!popped && <button className="small" title="The tree in a window of its own, for a second screen. It follows the stage you pick." onClick={() => invoke("guide_tree_window").catch(() => {})}>Pop out</button>}
        {!popped && (g.pob || canPob(g)) && <>
          <button className="small primary" title="Copies the whole build (tree, gear, gems) and opens Solved Exile, ready to paste" onClick={toSe}>Send to Solved Exile</button>
          <button className="small" title="For Path of Building: Import/Export Build, then paste" onClick={toPob}>Copy PoB code</button>
        </>}
      </div>
      {msg && <p className="muted small">{msg} <button className="link small" onClick={() => setMsg("")}>OK</button></p>}
      {g.game === "Poe2"
        ? <TreeCanvas nodes={all(t)} previous={before ? all(before) : undefined} cls={g.cls || undefined} badges={badges} extra={extra} attrs={attrs} sets={sets} focus={focus} minHeight={minHeight} />
        : <TreeView nodes={all(t)} previous={before ? all(before) : undefined} height={minHeight} game={g.game} cls={g.cls || undefined} badges={badges} extra={{ ...extra, ...Object.fromEntries(Object.entries(attrs).map(([k, a]) => [k, `Pick: ${a}`])) }} />}
    </div>
  );
}

/** "Maximum Impales ×2" for the small passives of a set. */
function smallNames(ids: number[], tree: TreeData) {
  const c = new Map<string, number>();
  for (const id of ids) { const n = tree.nodes[String(id)]?.[3] ?? "a small passive"; c.set(n, (c.get(n) ?? 0) + 1); }
  return [...c].map(([n, k]) => (k > 1 ? `${n} ×${k}` : n)).join(", ");
}

/** The notables and ascendancy points in the writer's order, like Mobalytics: click one to find it on the tree. Each
 *  weapon set notable says which set it goes on and names the small passives of the same set joined to it, and set
 *  smalls joined to no notable are listed after (12 Dec 2026: "it's confusing to understand visually"). */
export function GuideNotables({ g, stage, onPick }: { g: Guide; stage: number; onPick?: (id: number) => void }) {
  const tree = useGuideTree(g);
  // 17 Dec 2026, "when I mouse over the ascendancy in this order, or click them, they do nothing and don't tell me what
  // they are": hovering a row shows the passive's box, as on the tree, and clicking an ascendancy point opens its stats.
  const [tip, setTip] = useState<{ id: number; x: number; y: number } | null>(null);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const st = stageTree(g, stage, tree);
  if (!st) return null;
  const { t, order, isNew, setOf } = st;
  const kind = (id: number) => tree?.nodes[String(id)]?.[2];
  const ids = order.map((p) => p.id);
  const plans = tree && g.game === "Poe2" ? ([1, 2] as const).map((k) => setPlan(tree.edges, kind, k === 1 ? t.set1 : t.set2, ids)) : null;
  const stats = (id: number) => tree?.nodes[String(id)]?.[4] ?? [];
  const toggle = (id: number) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const hover = (id: number) => ({
    onMouseEnter: (e: MouseEvent) => setTip({ id, x: e.clientX, y: e.clientY }),
    onMouseMove: (e: MouseEvent) => setTip({ id, x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setTip(null),
  });
  const tipNode = tip && tree?.nodes[String(tip.id)];
  const ascAt = tip ? t.ascOrder.findIndex((p) => p.id === tip.id) : -1;
  const tipAsc = ascAt >= 0;
  const tipN = tipAsc ? ascAt : tip ? order.findIndex((p) => p.id === tip.id) : -1;
  const SET = ["", "I", "II"];
  const via = (id: number) => {
    const k = setOf(id);
    if (!k || !plans || !tree) return null;
    const smalls = plans[k - 1].byNotable[id] ?? [];
    return (
      <div className={`gd-pick-via s${k}`}>Take on <b>weapon set {SET[k]}</b>
        {smalls.length > 0 && <>, plus {smalls.length === 1 ? "1 small" : `${smalls.length} smalls`} joined to it, also set {SET[k]}: {smallNames(smalls, tree)}</>}
      </div>
    );
  };
  /** Where a loose set small sits: beside a passive you take with a name. */
  const near = (id: number) => {
    if (!tree) return "";
    const have = new Set(all(t));
    for (const e of tree.edges) {
      const o = e[0] === id ? e[1] : e[1] === id ? e[0] : null;
      if (o != null && have.has(o) && (kind(o) === 1 || kind(o) === 2)) return ` (beside ${tree.nodes[String(o)][3]})`;
    }
    return "";
  };
  const row = (p: { id: number; name: string; icon?: string | null }, i: number, asc = false) => {
    const clickable = asc ? stats(p.id).length > 0 : !!onPick;
    return (
      <div key={p.id} className="gd-pick-wrap" {...hover(p.id)}>
        <button className={`gd-pick ${asc ? "asc" : ""} ${isNew(p.id) ? "new" : ""} ${clickable ? "click" : ""} ${asc && open.has(p.id) ? "open" : ""}`}
          disabled={!clickable} onClick={() => (asc ? toggle(p.id) : onPick?.(p.id))}>
          <span className="gd-pick-n">{i + 1}</span>
          {p.icon ? <img src={p.icon} alt="" /> : <span className="gd-pick-dot" />}
          <span>{p.name}</span>
          {setOf(p.id) && <b className={`gd-set s${setOf(p.id)}`} title={`Weapon set ${SET[setOf(p.id)!]} only`}>{SET[setOf(p.id)!]}</b>}
          {isNew(p.id) && <span className="gd-new">new</span>}
        </button>
        {asc && open.has(p.id) && <div className="gd-pick-stats">{stats(p.id).map((s, k) => <div key={k}>{s}</div>)}</div>}
        {tree && keysOf(tree, p.id) && <div className="gd-pick-lock"><LockIcon />{lockLine(tree, p.id, true)}</div>}
        {!asc && via(p.id)}
      </div>
    );
  };
  return (
    <div className="gd-tree-side">
      {tip && tipNode && createPortal(<NodeTip key={tip.id} x={tip.x} y={tip.y} kind={tipNode[2]} name={tipNode[3]} stats={tipNode[4]}
        taken set={setOf(tip.id)}
        lines={[tipN >= 0 ? `Take this ${ordinal(tipN + 1)}` : "", tree ? lockLine(tree, tip.id) : "", tipAsc ? (open.has(tip.id) ? "Click to close" : "Click to keep this open") : onPick ? "Click to see it on the tree" : ""].filter(Boolean)}
        tag={isNew(tip.id) ? ["New this stage", "#45d0ff"] : null} />, document.body)}
      {t.ascOrder.length > 0 && <>
        <div className="gd-tree-sub">Ascendancy, in this order{t.ascOrder.some((p) => stats(p.id).length > 0) && <span className="muted"> · click one to see what it does</span>}</div>
        {t.ascOrder.map((p, i) => row(p, i, true))}
      </>}
      {order.length > 0 && <>
        <div className="gd-tree-sub">Notables, in this order{onPick && <span className="muted"> · click one to see it on the tree</span>}</div>
        <div className="gd-picks">{order.map((p, i) => row(p, i))}</div>
      </>}
      {plans && tree && plans.map((pl, i) => pl.loose.length > 0 && (
        <div key={i} className={`gd-pick-via loose s${i + 1}`}>Also on <b>weapon set {SET[i + 1]}</b>: {pl.loose.map((id) => `${tree.nodes[String(id)]?.[3] ?? "a small passive"}${near(id)}`).join(", ")}</div>
      ))}
      {(t.set1.length > 0 || t.set2.length > 0) && (
        <p className="muted small gd-set-note"><b>{t.nodes.length}</b> shared points
          {t.set1.length > 0 && <> · <b className="gd-set s1">I</b> {t.set1.length} on weapon set I</>}
          {t.set2.length > 0 && <> · <b className="gd-set s2">II</b> {t.set2.length} on weapon set II</>}. Weapon set points work only while you hold that set.</p>
      )}
    </div>
  );
}

/** The ascendancy drawn on its own, taken points gold. */
export function GuideAscendancy({ g, stage }: { g: Guide; stage: number }) {
  const tree = useGuideTree(g);
  const st = stageTree(g, stage, tree);
  if (!st || !g.asc || !tree) return null;
  const have = new Set(all(st.t).map(String));
  const added = new Set([...have].filter((id) => st.prev && !st.prev.has(Number(id))));
  return <Ascendancy tree={tree} name={g.asc} have={have} added={added} />;
}

/** The pop-out window's tree: map and the ordered list side by side. */
export default function GuideTreeCard({ g, stage, height = 460, popped }: { g: Guide; stage: number; height?: number; popped?: boolean }) {
  const [focus, setFocus] = useState<TreeFocus>(null);
  const ti = treeStage(g, stage);
  if (ti < 0) return null;
  return (
    <div className="gd-card gd-tree">
      <TreeFallbackNote g={g} stage={stage} />
      <div className="gd-tree-body">
        <div className="gd-tree-map"><GuideTreeMap g={g} stage={ti} focus={focus} minHeight={height} popped={popped} /></div>
        <GuideNotables g={g} stage={ti} onPick={(id) => setFocus((f) => ({ id, n: (f?.n ?? 0) + 1 }))} />
      </div>
    </div>
  );
}
