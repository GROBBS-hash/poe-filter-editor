/** The guide's passive tree in its own window (11 Dec 2026), for a second screen: "Pop out" on the tree in
 * My build > Build guides. Follows the stage picked there (guides-changed), and picking a stage here moves that too. */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import GuideTreeCard from "./GuideTree";
import { type GuideStore, emptyStore, loadGuides, saveGuides } from "./GuideView";
import { stageFor } from "./mobaGuide";
import "./guide.css";

export default function GuideTreeWindow() {
  const [store, setStore] = useState<GuideStore>(emptyStore);
  const [level, setLevel] = useState<number | null>(null);
  const [h, setH] = useState(window.innerHeight);
  useEffect(() => {
    const read = () => loadGuides().then(setStore);
    read();
    invoke<{ char_level: number | null }>("level_view").then((v) => setLevel(v.char_level)).catch(() => {});
    const un = listen("guides-changed", read);
    const f = () => setH(window.innerHeight);
    window.addEventListener("resize", f);
    return () => { un.then((u) => u()); window.removeEventListener("resize", f); };
  }, []);
  const g = store.list.find((x) => x.url === (store.active ?? store.list[0]?.url));
  if (!g) return <div className="gtw"><p className="muted">Add a build guide in My build first; its passive tree shows here.</p></div>;
  const here = level ? stageFor(g, level) : null;
  const pick = Math.min(store.stage[g.url] ?? here ?? 0, g.stages.length - 1);
  const setStage = (i: number) => { const s = { ...store, stage: { ...store.stage, [g.url]: i } }; setStore(s); saveGuides(s).catch(() => {}); };
  return (
    <div className="gtw gd gd-wide">
      <div className="gd-head"><b className="gd-title">{g.title}</b>{(g.asc || g.cls) && <span className="gd-chip">{g.asc || g.cls}</span>}</div>
      <div className="gd-tabs small" role="tablist">
        {g.stages.map((x, i) => (
          <button key={i} role="tab" aria-selected={i === pick} className={`gd-tab ${i === pick ? "on" : ""}`} onClick={() => setStage(i)}>
            {x.title}{here === i && <span className="gd-you">you're here</span>}
          </button>
        ))}
      </div>
      <GuideTreeCard g={g} stage={pick} height={Math.max(300, h - 230)} popped />
    </div>
  );
}
