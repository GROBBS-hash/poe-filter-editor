import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import GuideView, { type GuideStore, emptyStore, loadGuides, saveGuides } from "./GuideView";

/** Your Mobalytics guide in the F6 window (12 Dec 2026: in PoE 2 he follows a guide and has no Path of Building link,
 *  so F6 only said "No build yet"). The same guide, stage and ticks as My build; picking a stage here moves it there too.
 *  Nothing when no guide is added. */
export default function GuideInWindow({ empty }: { empty: React.ReactNode }) {
  const [store, setStore] = useState<GuideStore | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => {
    const get = () => loadGuides().then(setStore).catch(() => setStore(emptyStore));
    get();
    invoke<{ char_level: number | null }>("level_view").then((v) => setLevel(v.char_level)).catch(() => {});
    const a = listen("guides-changed", get);
    const b = listen("build-shown", get);
    return () => { a.then((f) => f()); b.then((f) => f()); };
  }, []);
  if (!store) return null;
  if (!store.list.length) return <>{empty}</>;
  const put = (s: GuideStore) => { setStore(s); saveGuides(s).catch(() => {}); };
  return <div className="guide-in-window"><GuideView store={store} setStore={put} level={level} inGame /></div>;
}
