import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import { friendly } from "./errors";
import { canPob, guidePobCode } from "./guidePob";
import TreeView from "./TreeView";
import type { Guide, GuideStage, GuideTree } from "./mobaGuide";

const ATTR: Record<string, string> = { str: "Strength", dex: "Dexterity", int: "Intelligence" };
const all = (t: GuideTree | null | undefined) => (t ? [...t.nodes, ...t.set1, ...t.set2, ...t.asc] : []);

/** A guide stage's passive tree (11 Dec 2026): the writer's points drawn on the game's tree (new this stage green),
 * their "take these in this order" passives numbered on it and listed, and the ascendancy points in order. */
export default function GuideTreeCard({ g, stage, height = 460, popped }: { g: Guide; stage: number; height?: number; popped?: boolean }) {
  const [sent, setSent] = useState<"" | "se" | "pob">("");
  const [err, setErr] = useState("");
  const s: GuideStage | undefined = g.stages[stage];
  const t = s?.tree;
  if (!t) return null;
  /** Copies a PoB code: the writer's own when the guide has one, else one made from the guide's trees (this stage open). */
  const copy = async (to: "se" | "pob") => {
    setErr("");
    try {
      const code = g.pob ?? await guidePobCode(g, stage);
      await invoke("copy_text", { text: code });
      setSent(to);
    } catch (e) { setErr(friendly(e)); }
  };
  const made = !g.pob;
  // The last earlier stage that has a tree: what's new since then.
  const before = g.stages.slice(0, stage).reverse().find((x) => x.tree)?.tree ?? null;
  const prev = before ? new Set(all(before)) : null;
  const order = t.order.filter((p) => t.nodes.includes(p.id) || t.set1.includes(p.id) || t.set2.includes(p.id));
  const badges = Object.fromEntries(order.map((p, i) => [String(p.id), i + 1]));
  const extra: Record<string, string> = {};
  t.attrs.forEach((a) => { extra[String(a.id)] = `Pick: ${ATTR[a.attr] ?? a.attr}`; });
  t.set1.forEach((id) => { extra[String(id)] = "Weapon set 1 point"; });
  t.set2.forEach((id) => { extra[String(id)] = "Weapon set 2 point"; });
  const main = t.nodes.length + t.set1.length + t.set2.length;
  const isNew = (id: number) => !!prev && !prev.has(id);
  const newCount = prev ? all(t).filter((id) => !prev.has(id)).length : 0;
  const ascPicks = t.ascOrder.length ? t.ascOrder : [];

  return (
    <div className="gd-card gd-tree">
      <div className="gd-tree-head">
        <h3>Passive tree <span className="muted small">{main} points{t.asc.length ? ` · ${t.asc.length} ascendancy` : ""}{prev ? ` · ${newCount} new this stage` : ""}</span></h3>
        <span className="grow" />
        {!popped && <button className="small" title="The tree in a window of its own, for a second screen. It follows the stage you pick." onClick={() => invoke("guide_tree_window").catch(() => {})}>Pop out</button>}
        {!popped && (g.pob || canPob(g)) && <>
          <button className="small primary" title="Copies the build code, then shows you where to paste it in Solved Exile" onClick={() => copy("se")}>Open in Solved Exile</button>
          <button className="small" title="For Path of Building: Import/Export Build, then paste" onClick={() => copy("pob")}>Copy PoB code</button>
        </>}
      </div>
      {sent && (
        <div className="gd-tree-sent">
          <b>Code copied{made ? " (the whole build: tree, gear and gems for every stage, this one open)" : ""}.</b>{" "}
          {sent === "se"
            ? <>In Solved Exile: click the <b>build name</b> at the top left (folder picture), pick <b>Import</b>, open <b>Paste a build</b> at the bottom, press <b>Ctrl+V</b>, then <b>Import as new build</b>. Each stage is its own loadout there (the button next to the level), so you can compare your gear against it.</>
            : <>In Path of Building: <b>Import/Export Build</b>, paste it in the box, then <b>Import</b>.</>}
          {made && <span className="muted"> Gem levels are a guess from the stage's level, and gear only has the mods the guide names.</span>}
          <div className="gd-actions">
            {sent === "se" && <button className="small primary" onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "solvedexile" }))}>Go to Solved Exile</button>}
            <button className="small" onClick={() => setSent("")}>Close</button>
          </div>
        </div>
      )}
      {err && <p className="muted small">{err}</p>}
      <div className="gd-tree-body">
        <div className="gd-tree-map">
          <TreeView nodes={all(t)} previous={before ? all(before) : undefined} height={height} game={g.game} cls={g.cls || undefined}
            ascendancy={g.asc || undefined} badges={badges} extra={extra} />
        </div>
        <div className="gd-tree-side">
          {ascPicks.length > 0 && (
            <>
              <div className="gd-tree-sub">Ascendancy, in this order</div>
              {ascPicks.map((p, i) => (
                <div key={p.id} className={`gd-pick asc ${isNew(p.id) ? "new" : ""}`}>
                  <span className="gd-pick-n">{i + 1}</span>
                  {p.icon ? <img src={p.icon} alt="" /> : <span className="gd-pick-dot" />}
                  <span>{p.name}</span>
                  {isNew(p.id) && <span className="gd-new">new</span>}
                </div>
              ))}
            </>
          )}
          {order.length > 0 && (
            <>
              <div className="gd-tree-sub">Notables, in this order</div>
              <div className="gd-picks">
                {order.map((p, i) => (
                  <div key={p.id} className={`gd-pick ${isNew(p.id) ? "new" : ""}`}>
                    <span className="gd-pick-n">{i + 1}</span>
                    {p.icon ? <img src={p.icon} alt="" /> : <span className="gd-pick-dot" />}
                    <span>{p.name}</span>
                    {isNew(p.id) && <span className="gd-new">new</span>}
                  </div>
                ))}
              </div>
            </>
          )}
          {(t.set1.length > 0 || t.set2.length > 0) && (
            <p className="muted small">Includes {t.set1.length} weapon set 1 and {t.set2.length} weapon set 2 points (hover a passive to see which).</p>
          )}
          {t.attrs.length > 0 && <p className="muted small">Attribute passives: hover one to see which attribute to pick.</p>}
        </div>
      </div>
    </div>
  );
}
