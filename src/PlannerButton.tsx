/** "Show it in the game" on My build (25 Dec 2026): the guide's stages as files for the game's own Build Planner. */
import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import { friendly } from "./errors";
import { buildFiles, loadPlannerIds } from "./buildFile";
import type { Guide } from "./mobaGuide";
import { forClass, loadTree } from "./TreeView";

export default function PlannerButton({ g }: { g: Guide }) {
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  if (g.game !== "Poe2" || !g.stages.some((s) => s.tree)) return null;
  const go = async () => {
    setBusy(true); setMsg("");
    try {
      const [tree, ids] = await Promise.all([loadTree("Poe2"), loadPlannerIds()]);
      const { files, missing } = buildFiles(g, forClass(tree, g.cls || undefined), ids);
      const n = await invoke<number>("planner_save", { files });
      setMsg(`${n} stage${n > 1 ? "s" : ""} in the game now. Press P, then the blue Build Planner icon at the top left, and pick your stage.${missing.length ? ` Left out, the game has no name for: ${missing.join(", ")}.` : ""}`);
    } catch (e) { setMsg(friendly(e)); }
    setBusy(false);
  };
  return (
    <span className="gw-planner">
      <button className="gw-buy" disabled={busy} onClick={go} title="Puts this guide's stages in Path of Exile 2's own Build Planner: the tree lights up in game, step by step">Show it in the game<small>on the passive tree</small></button>
      {msg && <span className="gw-planner-msg" role="status">{msg} <button className="link small" onClick={() => setMsg("")}>OK</button></span>}
    </span>
  );
}
