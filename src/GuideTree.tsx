import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { friendly } from "./errors";
import { canPob, guidePobCode } from "./guidePob";
import TreeCanvas, { type Attr } from "./TreeCanvas";
import TreeView, { Ascendancy, loadTree, forClass, type TreeData } from "./TreeView";
import type { Guide, GuideTree } from "./mobaGuide";

const all = (t: GuideTree | null | undefined) => (t ? [...t.nodes, ...t.set1, ...t.set2, ...t.asc] : []);
export type TreeFocus = { id: number; n: number } | null;

/** What a stage's tree shows: its points, what's new since the last stage with a tree, the writer's order. */
function stageTree(g: Guide, stage: number) {
  const t = g.stages[stage]?.tree;
  if (!t) return null;
  const before = g.stages.slice(0, stage).reverse().find((x) => x.tree)?.tree ?? null;
  const prev = before ? new Set(all(before)) : null;
  const order = t.order.filter((p) => t.nodes.includes(p.id) || t.set1.includes(p.id) || t.set2.includes(p.id));
  const badges = Object.fromEntries(order.map((p, i) => [String(p.id), i + 1]));
  const extra: Record<string, string> = {};
  t.set1.forEach((id) => { extra[String(id)] = "Weapon set 1 point"; });
  t.set2.forEach((id) => { extra[String(id)] = "Weapon set 2 point"; });
  const attrs: Record<string, Attr> = {};
  t.attrs.forEach((a) => { if (a.attr === "str" || a.attr === "dex" || a.attr === "int") attrs[String(a.id)] = a.attr; });
  const isNew = (id: number) => !!prev && !prev.has(id);
  return { t, before, prev, order, badges, extra, attrs, isNew, main: t.nodes.length + t.set1.length + t.set2.length,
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
export function GuideTreeMap({ g, stage, focus, minHeight = 320, popped }: { g: Guide; stage: number; focus?: TreeFocus; minHeight?: number; popped?: boolean }) {
  const [msg, setMsg] = useState("");
  const st = stageTree(g, stage);
  if (!st) return <p className="muted small">This stage has no passive tree in the guide.</p>;
  const { t, before, badges, extra, attrs, main, prev, newCount } = st;
  const toSe = () => { setMsg(""); sendToSolvedExile(g, stage).catch((e) => setMsg(friendly(e))); };
  const toPob = async () => {
    setMsg("");
    try { await invoke("copy_text", { text: g.pob ?? await guidePobCode(g, stage) }); setMsg("Copied. In Path of Building: Import/Export Build, paste it in the box, then Import."); }
    catch (e) { setMsg(friendly(e)); }
  };
  return (
    <div className="gd-tree2">
      <div className="gd-tree-head">
        <span className="muted small">{main} points{t.asc.length ? ` · ${t.asc.length} ascendancy` : ""}{prev ? ` · ${newCount} new this stage` : ""}</span>
        <span className="grow" />
        {!popped && <button className="small" title="The tree in a window of its own, for a second screen. It follows the stage you pick." onClick={() => invoke("guide_tree_window").catch(() => {})}>Pop out</button>}
        {!popped && (g.pob || canPob(g)) && <>
          <button className="small primary" title="Copies the whole build (tree, gear, gems) and opens Solved Exile, ready to paste" onClick={toSe}>Send to Solved Exile</button>
          <button className="small" title="For Path of Building: Import/Export Build, then paste" onClick={toPob}>Copy PoB code</button>
        </>}
      </div>
      {msg && <p className="muted small">{msg} <button className="link small" onClick={() => setMsg("")}>OK</button></p>}
      {g.game === "Poe2"
        ? <TreeCanvas nodes={all(t)} previous={before ? all(before) : undefined} cls={g.cls || undefined} badges={badges} extra={extra} attrs={attrs} focus={focus} minHeight={minHeight} />
        : <TreeView nodes={all(t)} previous={before ? all(before) : undefined} height={minHeight} game={g.game} cls={g.cls || undefined} badges={badges} extra={{ ...extra, ...Object.fromEntries(Object.entries(attrs).map(([k, a]) => [k, `Pick: ${a}`])) }} />}
    </div>
  );
}

/** The notables and ascendancy points in the writer's order, like Mobalytics: click one to find it on the tree. */
export function GuideNotables({ g, stage, onPick }: { g: Guide; stage: number; onPick?: (id: number) => void }) {
  const st = stageTree(g, stage);
  if (!st) return null;
  const { t, order, isNew } = st;
  const row = (p: { id: number; name: string; icon?: string | null }, i: number, asc = false) => (
    <button key={p.id} className={`gd-pick ${asc ? "asc" : ""} ${isNew(p.id) ? "new" : ""} ${onPick && !asc ? "click" : ""}`}
      disabled={!onPick || asc} title={onPick && !asc ? "Show it on the tree" : undefined} onClick={() => onPick?.(p.id)}>
      <span className="gd-pick-n">{i + 1}</span>
      {p.icon ? <img src={p.icon} alt="" /> : <span className="gd-pick-dot" />}
      <span>{p.name}</span>
      {isNew(p.id) && <span className="gd-new">new</span>}
    </button>
  );
  return (
    <div className="gd-tree-side">
      {t.ascOrder.length > 0 && <>
        <div className="gd-tree-sub">Ascendancy, in this order</div>
        {t.ascOrder.map((p, i) => row(p, i, true))}
      </>}
      {order.length > 0 && <>
        <div className="gd-tree-sub">Notables, in this order{onPick && <span className="muted"> · click one to see it on the tree</span>}</div>
        <div className="gd-picks">{order.map((p, i) => row(p, i))}</div>
      </>}
      {(t.set1.length > 0 || t.set2.length > 0) && (
        <p className="muted small">Includes {t.set1.length} weapon set 1 and {t.set2.length} weapon set 2 points (hover a passive to see which).</p>
      )}
    </div>
  );
}

/** The ascendancy drawn on its own, taken points gold. */
export function GuideAscendancy({ g, stage }: { g: Guide; stage: number }) {
  const [tree, setTree] = useState<TreeData | null>(null);
  useEffect(() => { loadTree(g.game).then((x) => setTree(forClass(x, g.cls || undefined))).catch(() => setTree(null)); }, [g.game, g.cls]);
  const st = stageTree(g, stage);
  if (!st || !g.asc || !tree) return null;
  const have = new Set(all(st.t).map(String));
  const added = new Set([...have].filter((id) => st.prev && !st.prev.has(Number(id))));
  return <Ascendancy tree={tree} name={g.asc} have={have} added={added} />;
}

/** The pop-out window's tree: map and the ordered list side by side. */
export default function GuideTreeCard({ g, stage, height = 460, popped }: { g: Guide; stage: number; height?: number; popped?: boolean }) {
  const [focus, setFocus] = useState<TreeFocus>(null);
  if (!g.stages[stage]?.tree) return null;
  return (
    <div className="gd-card gd-tree">
      <div className="gd-tree-body">
        <div className="gd-tree-map"><GuideTreeMap g={g} stage={stage} focus={focus} minHeight={height} popped={popped} /></div>
        <GuideNotables g={g} stage={stage} onPick={(id) => setFocus((f) => ({ id, n: (f?.n ?? 0) + 1 }))} />
      </div>
    </div>
  );
}
