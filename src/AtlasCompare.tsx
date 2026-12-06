import { useEffect, useMemo, useRef, useState } from "react";
import AtlasTreeView, { type AtlasData, type AtlasStore, loadAtlas } from "./AtlasTreeView";
import AtlasTotals from "./AtlasTotals";
import { readAtlasShot } from "./atlasShot";

/** A saved tree: strategy id and which of its trees ("Early", "Late"…). */
type Ref = { id: number; v: number };
const KEY = "atlas-compare";
const refKey = (r: Ref) => `${r.id}:${r.v}`;
const parse = (s: string): Ref => { const [id, v] = s.split(":").map(Number); return { id, v: v || 0 }; };

/** Your in-game tree, read from a screenshot (atlasShot.ts): it joins the list as "Your game" (id -1). */
type GameTree = { nodes: number[]; at: number; unseen: number };
const GAME = -1, GAME_KEY = "atlas-ingame";
function readGame(): GameTree | null {
  try { const x = JSON.parse(localStorage.getItem(GAME_KEY) ?? "null"); return x && Array.isArray(x.nodes) ? x as GameTree : null; } catch { return null; }
}
const when = (t: number) => new Date(t).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function read(): [Ref, Ref] | null {
  try { const x = JSON.parse(localStorage.getItem(KEY) ?? "null"); return Array.isArray(x) && x.length === 2 ? x as [Ref, Ref] : null; } catch { return null; }
}

/** One tree of the pair, with what only it has coloured. */
function Side({ tag, title, nodes, choices, only, kind, find }: {
  tag: "A" | "B"; title: string; nodes: number[]; choices: [number, number][]; only: number[]; kind: "gain" | "lost";
  find: { id: number; n: number } | null;
}) {
  return (
    <div className="acmp-side">
      <div className="acmp-title"><span className={`acmp-chip ${kind}`}>{tag}</span><b>{title}</b><span className="muted small">{Math.max(0, nodes.length - 1)} points</span></div>
      <AtlasTreeView nodes={nodes} choices={choices} height={430} hint={kind === "gain" ? { add: only, cut: [] } : { add: [], cut: only }} find={find} />
      <div className="small muted">{kind === "lost" ? "Red: only in A" : "Green: only in B"}</div>
    </div>
  );
}

/**
 * Atlas page: two saved trees side by side (he picked mock-up B, 26 Nov, with the Compare / with dropdowns): what only A has
 * in red, what only B has in green, the notables that differ, and the totals A → B.
 */
export default function AtlasCompare({ store, shown, pick }: { store: AtlasStore; shown: number | null; pick?: { id: number; n: number } | null }) {
  const [game, setGame] = useState<GameTree | null>(readGame);
  const saved = useMemo(() => store.list.flatMap((s) => s.variants.map((v, i) => ({
    ref: { id: s.id, v: i }, label: s.variants.length > 1 ? `${s.name} · ${v.name}` : s.name, nodes: v.nodes, choices: v.choices,
  }))), [store]);
  const all = useMemo(() => game
    ? [{ ref: { id: GAME, v: 0 }, label: `Your game (screenshot, ${when(game.at)})`, nodes: game.nodes, choices: [] as [number, number][] }, ...saved]
    : saved, [game, saved]);
  const [pair, setPair] = useState<[Ref, Ref] | null>(read);
  const [reading, setReading] = useState<string | null>(null);
  const [shotMsg, setShotMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const [tree, setTree] = useState<AtlasData | null>(null);
  const [find, setFind] = useState<{ side: "A" | "B"; id: number; n: number } | null>(null);
  useEffect(() => { loadAtlas().then(setTree).catch(() => setTree(null)); }, []);

  // Trees that are gone (deleted) fall back to the one shown and the one in game, or the first two.
  const has = (r: Ref | undefined) => !!r && all.some((x) => refKey(x.ref) === refKey(r));
  const firstOther = (not: Ref) => all.find((x) => refKey(x.ref) !== refKey(not))?.ref;
  let a = pair?.[0], b = pair?.[1];
  if (!has(a)) a = all.find((x) => x.ref.id === shown)?.ref ?? all[0]?.ref;
  if (!has(b) || (a && b && refKey(a) === refKey(b))) b = (store.active != null && store.active !== a?.id ? all.find((x) => x.ref.id === store.active)?.ref : undefined) ?? (a ? firstOther(a) : undefined);
  const A = all.find((x) => a && refKey(x.ref) === refKey(a));
  const B = all.find((x) => b && refKey(x.ref) === refKey(b));

  const save = (p: [Ref, Ref]) => { setPair(p); try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* fine */ } };
  const card = useRef<HTMLDivElement | null>(null);
  // "Compare" on a strategy: it becomes A (B stays, unless it's the same tree), and the page goes there.
  useEffect(() => {
    if (!pick || !a || !b) return;
    const na: Ref = { id: pick.id, v: 0 };
    save([na, refKey(b) === refKey(na) ? (refKey(a) !== refKey(na) ? a : firstOther(na) ?? b) : b]);
    window.setTimeout(() => card.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }, [pick?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Read a screenshot: it becomes A, the closest saved tree B. */
  const fromPicture = async (pic: Blob) => {
    setShotMsg(null); setReading("Reading your screenshot…");
    await new Promise((r) => window.setTimeout(r, 30)); // let "Reading…" show first
    try {
      const t = tree ?? await loadAtlas();
      const r = await readAtlasShot(pic, t);
      const g: GameTree = { nodes: r.nodes, at: Date.now(), unseen: r.unseen };
      try { localStorage.setItem(GAME_KEY, JSON.stringify(g)); } catch { /* fine */ }
      setGame(g);
      const mine = new Set(r.nodes);
      const off = (n: number[]) => { const o = new Set(n); return n.filter((x) => !mine.has(x)).length + r.nodes.filter((x) => !o.has(x)).length; };
      const near = [...saved].sort((x, y) => off(x.nodes) - off(y.nodes))[0];
      if (near) save([{ id: GAME, v: 0 }, near.ref]);
      const pts = r.nodes.length - 1;
      setShotMsg({ ok: true, text: `Read ${pts} point${pts === 1 ? "" : "s"} from your screenshot` +
        (near ? `. Closest saved tree: ${near.label}, ${off(near.nodes)} point${off(near.nodes) === 1 ? "" : "s"} different.` : ".") +
        " Check the count against the game's (top of Atlas Skills): a point under a button or off the picture can't be read." });
      window.setTimeout(() => card.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    } catch (e) {
      setShotMsg({ ok: false, text: `${e instanceof Error ? e.message : String(e)}. Open Atlas Skills in game, zoom all the way out (scroll down), press Print Screen, then Ctrl+V here.` });
    } finally { setReading(null); }
  };
  // Ctrl+V anywhere on this page with a picture copied (Print Screen, Win+Shift+S).
  useEffect(() => {
    const on = (e: ClipboardEvent) => {
      const pic = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"))?.getAsFile();
      if (!pic) return;
      e.preventDefault();
      void fromPicture(pic);
    };
    document.addEventListener("paste", on);
    return () => document.removeEventListener("paste", on);
  });

  const shotBox = (
    <div className="acmp-shot">
      <div><b>Compare with your game.</b> <span className="muted">Open Atlas Skills in game, zoom all the way out, press <kbd>Print Screen</kbd>, then come here and press <kbd>Ctrl</kbd>+<kbd>V</kbd>.</span></div>
      <div className="row acmp-shot-row">
        <button onClick={() => file.current?.click()} disabled={!!reading}>Pick a screenshot…</button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromPicture(f); }} />
        {game && !reading && <button className="link small" onClick={() => { setGame(null); setShotMsg(null); try { localStorage.removeItem(GAME_KEY); } catch { /* fine */ } }}>Forget the screenshot</button>}
        {reading && <span className="muted small">{reading}</span>}
      </div>
      {shotMsg && <div className={`small ${shotMsg.ok ? "" : "ff-dn"}`}>{shotMsg.text}</div>}
    </div>
  );
  if (!A || !B) return <div className="card acmp" ref={card}><h2>Compare two trees</h2>{shotBox}</div>;

  const inA = new Set(A.nodes), inB = new Set(B.nodes);
  const onlyA = A.nodes.filter((n) => !inB.has(n)), onlyB = B.nodes.filter((n) => !inA.has(n));
  const same = A.nodes.filter((n) => inB.has(n)).length;
  const notable = (id: number) => { const n = tree?.nodes[String(id)]; return !!n && (n[2] === 1 || n[2] === 2); };
  const name = (id: number) => tree?.nodes[String(id)]?.[3] ?? String(id);
  const chips = (ids: number[], kind: "gain" | "lost", side: "A" | "B") => {
    const list = ids.filter(notable).sort((x, y) => name(x).localeCompare(name(y)));
    if (list.length === 0) return <span className="muted small">No notables, only small points.</span>;
    return list.map((id) => (
      <button key={id} className={`acmp-note ${kind}`} title={`${(tree?.nodes[String(id)]?.[4] ?? []).join("\n")}\n\nClick: show it on tree ${side}`}
        onClick={() => setFind((f) => ({ side, id, n: (f?.n ?? 0) + 1 }))}>{kind === "gain" ? "+" : "−"} {name(id)}</button>
    ));
  };
  const select = (r: Ref, set: (r: Ref) => void) => (
    <select value={refKey(r)} onChange={(e) => set(parse(e.target.value))}>
      {all.map((x) => <option key={refKey(x.ref)} value={refKey(x.ref)}>{x.label}</option>)}
    </select>
  );

  return (
    <div className="card acmp" ref={card}>
      <h2>Compare two trees</h2>
      {shotBox}
      <div className="row acmp-pick">
        <span className="muted">Compare</span>{select(A.ref, (r) => save([r, B.ref]))}
        <button className="link" title="Swap A and B" onClick={() => save([B.ref, A.ref])}>⇄</button>
        <span className="muted">with</span>{select(B.ref, (r) => save([A.ref, r]))}
      </div>
      {refKey(A.ref) === refKey(B.ref) ? <p className="muted small">Pick two different trees.</p> : <>
        <div className="acmp-sum">
          {onlyB.length > 0 && <span><b className="ff-up">+{onlyB.length}</b> points only in B</span>}
          {onlyA.length > 0 && <span><b className="ff-dn">−{onlyA.length}</b> only in A</span>}
          <span><b>{Math.max(0, same - 1)}</b> in both</span>
        </div>
        <div className="acmp-two">
          <Side tag="A" title={A.label} nodes={A.nodes} choices={A.choices} only={onlyA} kind="lost" find={find?.side === "A" ? find : null} />
          <Side tag="B" title={B.label} nodes={B.nodes} choices={B.choices} only={onlyB} kind="gain" find={find?.side === "B" ? find : null} />
        </div>
        <div className="acmp-two">
          <div><div className="acmp-h">Notables only in A</div><div className="acmp-notes">{chips(onlyA, "lost", "A")}</div></div>
          <div><div className="acmp-h">Notables only in B</div><div className="acmp-notes">{chips(onlyB, "gain", "B")}</div></div>
        </div>
        <AtlasTotals nodes={B.nodes} choices={B.choices} base={{ nodes: A.nodes, choices: A.choices }} label="What changes going from A to B" />
      </>}
    </div>
  );
}
