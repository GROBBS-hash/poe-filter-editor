import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { type CSSProperties, useEffect, useState } from "react";
import { cardClass, cardName, classLook } from "./buildCards";
import { type GuideStore, emptyStore, loadGuides, saveGuides } from "./GuideView";

type Pob = { id: string; name: string; class: string; active: boolean; old?: string | null };
export type F6Show = "guide" | "pob";

/** Which build the F6 window shows (22 Dec 2026, he asked by voice: My build has the choice, F6 didn't, and he swaps
 *  between two or three characters). This game's guides and saved Path of Building builds; picking one picks it on My
 *  build too. `show` says which kind is up, remembered per game: a Path of Building build unless you picked a guide. */
export function useBuildChoice() {
  const [game, setGame] = useState<string | null>(null);
  const [store, setStore] = useState<GuideStore>(emptyStore);
  const [pobs, setPobs] = useState<Pob[]>([]);
  const [picked, setPicked] = useState<F6Show | null>(null);
  useEffect(() => {
    let n = 0;
    const load = async () => {
      const me = ++n;
      const [g, s, p] = await Promise.all([
        invoke<{ game: string }>("game_mode").then((m) => m?.game ?? null).catch(() => null),
        loadGuides(), invoke<Pob[]>("pob_list").then((l) => l ?? []).catch(() => [] as Pob[])]);
      if (me !== n) return; // a newer read is on its way
      setGame(g); setStore(s); setPobs(p);
      const was = localStorage.getItem(`f6.show.${g}`);
      setPicked(was === "guide" || was === "pob" ? was : null);
    };
    load();
    const un = ["guides-changed", "pob-imported", "build-shown", "game-changed", "active-changed"].map((e) => listen(e, load));
    return () => { n = -1e9; un.forEach((u) => u.then((f) => f())); };
  }, []);
  const guides = store.list.filter((g) => !game || (g.game ?? "Poe2") === game);
  const builds = pobs.filter((b) => !b.old || b.active);
  const show: F6Show = picked === "guide" && guides.length ? "guide" : picked === "pob" && builds.length ? "pob" : pobs.some((b) => b.active) ? "pob" : "guide";
  const keep = (k: F6Show) => { setPicked(k); try { localStorage.setItem(`f6.show.${game}`, k); } catch { /* not kept */ } };
  const pickGuide = async (url: string) => {
    keep("guide");
    // The newest copy: ticks or a stage may have changed since this was read.
    const s = { ...(await loadGuides()), active: url };
    setStore(s);
    await saveGuides(s);
  };
  const pickPob = async (id: string) => {
    keep("pob");
    if (pobs.find((b) => b.id === id)?.active) return;
    setPobs(pobs.map((b) => ({ ...b, active: b.id === id })));
    await invoke("pob_switch", { id });
  };
  return { show, guides, builds, activeGuide: store.active ?? store.list[0]?.url ?? null, pickGuide, pickPob };
}

export function BuildPicker({ c }: { c: ReturnType<typeof useBuildChoice> }) {
  const [err, setErr] = useState("");
  if (c.guides.length + c.builds.length < 2) return null;
  // The same portrait and colour as My build's cards (25 Dec 2026), small.
  const pill = (key: string, on: boolean, look: ReturnType<typeof classLook>, tag: string, name: string, title: string, go: () => Promise<void>) => (
    <button key={key} role="tab" aria-selected={on} className={`gw-guide ${on ? "on" : ""}`} title={title} style={look.color ? { "--c": look.color } as CSSProperties : undefined}
      onClick={() => { setErr(""); go().catch((e) => setErr(String(e))); }}>
      {look.img && <img src={look.img} alt="" />}<span className="gw-guide-name">{name}</span>{tag && <span className="gw-guide-asc">{tag}</span>}</button>
  );
  return (
    <div className="gw-guides bo-builds" role="tablist" aria-label="Which build to show">
      {c.guides.map((g) => pill(g.url, c.show === "guide" && g.url === c.activeGuide, classLook(g.asc, g.cls), cardClass(g), cardName(g), g.title, () => c.pickGuide(g.url)))}
      {c.builds.map((b) => pill(b.id, c.show === "pob" && b.active, classLook(b.class), "PoB", b.name, `${b.name} (Path of Building, ${b.class})`, () => c.pickPob(b.id)))}
      {err && <span className="gw-bad">{err}</span>}
    </div>
  );
}
