/** Best gains first (15 Dec 2026, option E of mockups/best-gains-first.html): "once we know what we're aiming for, a
 *  priority list: the biggest upgrades for the easiest; it takes time to get 30 more skill points, it takes time to
 *  save 50 divines, but I might have 1 or 2 or 3 now". Path of Building for PoE 2 scores, on his own character:
 *  the steps of the route to the planned tree (a respec first), the planned gem links, and the cheapest trade
 *  listings of each wishlist item it can try in a slot. Then: what you can do now with your divines and points,
 *  biggest gain first; the rest after, best value first. */
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { cleanSets, type Guide, type GuideTree } from "./mobaGuide";
import { routeOf, treeAll, treeFromPob } from "./ownTree";
import { loadTree, forClass } from "./TreeView";
import { GUIDES, type WishItem } from "./wishlistGuides";

type Nums = { dps: number; ehp: number; life: number; es: number; error?: string; missing?: number };
type Gains = { base: Nums; full: boolean; changes: Nums[] };
type Listing = { text: string; name: string; amount: number; currency: string; div: number | null; mods: string[] };
type Kind = "tree" | "gem" | "gear" | "info";
/** One row of the list. Cost: divines (gear, gems) or new passive points (tree); respecs cost gold only. */
export type GainRow = {
  key: string; kind: Kind; name: string; sub: string; icon?: string | null; badge?: string;
  div: number; points: number; respec: number; dps: number; ehp: number; error?: string;
};
export type GainResult = { at: string; base: { dps: number; ehp: number }; rows: GainRow[]; notes: string[] };

/** Wishlist items Path of Building can try in a slot (the Rage list's ids). Coins, soul cores and anoints it can't. */
const SLOT: Record<string, string> = { daggers: "Weapon 1", gloves: "Gloves", rings: "Ring 1", amulet: "Amulet", bristleboar: "Body Armour", ngamahu: "Charm 1" };

/** The XML of a PoB code (same packing as guidePob). */
async function pobXml(code: string) {
  const b64 = code.trim().replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).text();
}

/** The build with one skill's supports swapped for the planned ones (the skill found by its gem's name). */
function withLinks(xml: string, skill: string, supports: string[]): string | null {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  // The skill set in use (a build can keep several: PoB's "Skill sets"), else every skill.
  const skills = doc.querySelector("Skills");
  const sets = Array.from(doc.querySelectorAll("Skills > SkillSet"));
  const set = sets.find((x) => x.getAttribute("id") === skills?.getAttribute("activeSkillSet")) ?? sets[sets.length - 1] ?? skills;
  if (!set) return null;
  // Its group with this skill; the one with the most gems when it's in more than one.
  const groups = Array.from(set.querySelectorAll("Skill")).filter((s) => Array.from(s.querySelectorAll("Gem")).some((g) => g.getAttribute("nameSpec") === skill));
  const group = groups.sort((x, y) => y.querySelectorAll("Gem").length - x.querySelectorAll("Gem").length)[0];
  if (!group) return null;
  const gems = Array.from(group.querySelectorAll("Gem"));
  const main = gems.find((g) => g.getAttribute("nameSpec") === skill)!;
  const have = gems.filter((g) => g !== main).map((g) => g.getAttribute("nameSpec") ?? "");
  if (supports.every((s) => have.includes(s)) && have.length === supports.length) return null;
  gems.filter((g) => g !== main).forEach((g) => g.remove());
  for (const s of supports) {
    const g = doc.createElement("Gem");
    for (const [k, v] of Object.entries({ nameSpec: s, level: "20", quality: "0", enabled: "true", count: "1" })) g.setAttribute(k, v);
    group.appendChild(g);
  }
  return new XMLSerializer().serializeToString(doc);
}

const wishItems = (): WishItem[] => GUIDES.find((x) => x.id === "rage-poison-assassin")?.phases.flatMap((p) => p.groups.flatMap((gr) => gr.items)) ?? [];
const plain = (s: string) => s.replace(/\*\*/g, "");

/** Works the whole list out (a minute or two: the trade searches wait their turn). `say` reports progress. */
export async function measure(g: Guide, target: number, say: (t: string) => void): Promise<GainResult> {
  const code = g.charPob?.code;
  if (!code) throw new Error("Paste your character's Path of Building code first.");
  const xml = await pobXml(code);
  const tree = forClass(await loadTree("Poe2"), g.cls || undefined);
  const mine = (await treeFromPob(code, tree)).t;
  const goal = g.stages[target]?.tree;
  const notes: string[] = [];
  const changes: Record<string, unknown>[] = [];
  const rows: (GainRow & { at: number; prev: number })[] = [];

  // 1. The route from your tree to the planned one: a respec first, then each step on top of the last.
  if (goal) {
    const r = routeOf(tree, g.cls, mine, cleanSets(goal));
    let added: number[] = [];
    const removed = r.back;
    if (removed.length) {
      // Taking back N points and spending the same N on the first steps of the route.
      let refill: number[] = [], used = 0;
      for (const s of r.steps) { if (used + s.points.length > removed.length) break; refill = [...refill, ...s.points]; used += s.points.length; }
      const names = r.steps.filter((s) => refill.includes(s.points[s.points.length - 1]) && s.id).map((s) => s.name);
      changes.push({ remove: removed, add: refill });
      rows.push({ key: "respec", kind: "tree", name: `Respec ${removed.length} points${names.length ? ` into ${names.join(", ")}` : ""}`, sub: "Your route, first step: take back, spend them again",
        badge: String(removed.length), div: 0, points: 0, respec: removed.length, dps: 0, ehp: 0, at: changes.length - 1, prev: -1 });
      added = refill;
    }
    const done = new Set(added);
    let prev = removed.length ? changes.length - 1 : -1;
    for (const s of r.steps) {
      if (s.points.every((p) => done.has(p))) continue;
      const pts = s.points.filter((p) => !done.has(p));
      added = [...added, ...pts];
      pts.forEach((p) => done.add(p));
      changes.push({ remove: removed, add: added });
      rows.push({ key: `tree-${s.id ?? "rest"}`, kind: "tree", name: s.name, sub: `Your route · ${pts.length} point${pts.length > 1 ? "s" : ""}${s.set ? ` on weapon set ${s.set === 1 ? "I" : "II"}` : ""}`,
        badge: String(pts.length), div: 0, points: pts.length, respec: 0, dps: 0, ehp: 0, at: changes.length - 1, prev });
      prev = changes.length - 1;
    }
  } else notes.push("The stage you aim for has no tree yet: plan it with Edit tree to see passive steps here.");

  // 2. The planned gem links, one skill at a time.
  const items = wishItems();
  const gemCost = (name: string) => items.find((w) => w.kind === "gem" && w.name.startsWith(name))?.div ?? 0;
  for (const gm of g.stages[target]?.gems ?? []) {
    const v = withLinks(xml, gm.skill, gm.supports);
    if (!v) continue;
    changes.push({ xml: v });
    const cost = gm.supports.reduce((a, s) => a + gemCost(s), 0);
    rows.push({ key: `gem-${gm.skill}`, kind: "gem", name: `${gm.skill}: ${gm.supports.join(", ")}`, sub: "Gem links from the plan", icon: gm.icon,
      div: cost, points: 0, respec: 0, dps: 0, ehp: 0, at: changes.length - 1, prev: -1 });
  }

  // 3. Wishlist gear Path of Building can try: the cheapest few listings of each, the best one kept.
  const gearAt: { w: WishItem; list: Listing[]; from: number }[] = [];
  for (const w of items) {
    const slot = SLOT[w.id];
    const q = w.buy?.find((b) => b.q)?.q;
    if (!slot || !q) continue;
    say(`Looking on the trade site: ${plain(w.name)}…`);
    try {
      const list = await invoke<Listing[]>("gain_listings", { query: q, league: "Conquerors of Wraeclast", n: 4 });
      gearAt.push({ w, list, from: changes.length });
      list.forEach((l) => changes.push({ slot, item: l.text }));
    } catch (e) { notes.push(`${plain(w.name)}: the trade site said ${String(e).replace(/^Error: /, "")}`); }
  }

  say("Path of Building is trying each one on your character…");
  const res = await invoke<Gains>("pob2_gains", { xml, changes });
  const pct = (v: number, b: number) => (b > 0 ? (v / b) * 100 : 0);
  const out: GainRow[] = rows.map(({ at, prev, ...r }) => {
    const now = res.changes[at], was = prev >= 0 ? res.changes[prev] : res.base;
    if (!now || now.error || (was && was.error)) return { ...r, error: now?.error ?? was?.error ?? "no answer" };
    return { ...r, dps: pct(now.dps - was.dps, res.base.dps), ehp: pct(now.ehp - was.ehp, res.base.ehp) };
  });
  for (const { w, list, from } of gearAt) {
    let best: GainRow | null = null;
    list.forEach((l, i) => {
      const n = res.changes[from + i];
      if (!n || n.error) return;
      const row: GainRow = { key: `gear-${w.id}`, kind: "gear", name: plain(w.name), sub: `${l.name} · ${l.amount} ${l.currency}`, icon: w.art || w.icon || null,
        div: l.div ?? w.div, points: 0, respec: 0, dps: pct(n.dps - res.base.dps, res.base.dps), ehp: pct(n.ehp - res.base.ehp, res.base.ehp) };
      if (!best || row.dps > best.dps) best = row;
    });
    const failed = list.length && list.every((_, i) => res.changes[from + i]?.error);
    out.push(best ?? { key: `gear-${w.id}`, kind: "gear", name: plain(w.name), sub: failed ? "Path of Building couldn't read these items: update Path of Building for PoE 2 (open it, it offers the update)" : "None found on the trade site",
      icon: w.art || w.icon || null, div: w.div, points: 0, respec: 0, dps: 0, ehp: 0, error: failed ? "can't read" : "none listed" });
  }
  // 4. The rest of the wishlist: not something PoB can try here, shown with its price.
  for (const w of items) {
    if (SLOT[w.id] || w.kind === "gem" || w.kind === "normal") continue;
    out.push({ key: `info-${w.id}`, kind: "info", name: plain(w.name), sub: "Path of Building can't try this one here: see the wishlist beside the trade site", icon: w.art || w.icon || null,
      div: w.div, points: 0, respec: 0, dps: 0, ehp: 0 });
  }
  if (!res.base.dps) notes.push("Path of Building shows 0 damage for this build: in Path of Building, set your main skill (the one with the most supports) and copy the code again.");
  return { at: new Date().toISOString(), base: { dps: res.base.dps, ehp: res.base.ehp }, rows: out, notes };
}

type Rank = "dps" | "ehp" | "both";
const gainOf = (r: GainRow, k: Rank) => (k === "dps" ? r.dps : k === "ehp" ? r.ehp : (r.dps + r.ehp) / 2);
const fmt = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v) < 10 ? Math.abs(v).toFixed(1) : Math.round(Math.abs(v))}%`;
const money = (d: number) => (d <= 0 ? "free" : d < 0.1 ? `~${(d * 139).toFixed(0)} ex` : `~${d < 10 ? d.toFixed(1) : Math.round(d)} div`);

/** The panel: your character, what you have now, the list. */
export default function BestGains({ g, stage, putGuide }: { g: Guide; stage: number; putGuide: (g: Guide) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [found, setFound] = useState<boolean | null>(null);
  const [rank, setRank] = useState<Rank>(() => (localStorage.getItem("gains-rank") as Rank) || "dps");
  const [divs, setDivs] = useState(() => Number(localStorage.getItem("gains-div") ?? 2));
  const [pts, setPts] = useState(() => Number(localStorage.getItem("gains-pts") ?? 0));
  useEffect(() => { invoke<boolean>("pob2_found").then(setFound).catch(() => setFound(null)); }, []);
  useEffect(() => { localStorage.setItem("gains-rank", rank); localStorage.setItem("gains-div", String(divs)); localStorage.setItem("gains-pts", String(pts)); }, [rank, divs, pts]);
  // The stage aimed at: this one, or (on "Your tree now") the next one with a plan.
  const target = stage > 0 ? stage : Math.max(1, g.stages.findIndex((s, i) => i > 0 && s.tree));
  const res = g.gains as GainResult | undefined;

  const saveChar = async () => {
    setErr("");
    try {
      const tree = forClass(await loadTree("Poe2"), g.cls || undefined);
      const r = await treeFromPob(code, tree);
      putGuide({ ...g, charPob: { code: code.trim(), at: new Date().toISOString(), title: r.title, points: treeAll(r.t).length } });
      setCode("");
    } catch (e) { setErr(String(e).replace(/^Error: /, "")); }
  };
  const useAsNow = async () => {
    if (!g.charPob) return;
    const tree = forClass(await loadTree("Poe2"), g.cls || undefined);
    const t: GuideTree = (await treeFromPob(g.charPob.code, tree)).t;
    putGuide({ ...g, stages: g.stages.map((s, i) => (i === 0 ? { ...s, tree: t } : s)) });
  };
  const run = async () => {
    setErr(""); setBusy("Starting Path of Building…");
    try { const r = await measure(g, target, setBusy); putGuide({ ...g, gains: r }); }
    catch (e) { setErr(String(e).replace(/^Error: /, "")); } finally { setBusy(""); }
  };

  if (found === false) return <div className="bg"><p>This needs <b>Path of Building for PoE 2</b> on this PC (pathofbuilding.community, the PoE 2 one). Install it, then come back.</p></div>;

  const charBox = (
    <div className="bg-char">
      {g.charPob ? <span className="small">Your character: <b>{g.charPob.title || "from Path of Building"}</b>, {g.charPob.points} points · saved {new Date(g.charPob.at).toLocaleDateString()}
        {" "}<button className="link small" onClick={useAsNow} title="Make the first stage's tree match your character">Use as "{g.stages[0]?.title}"</button></span>
        : <span className="small"><b>First, your character.</b> In Path of Building for PoE 2: Import/Export Build, import your character from your account, then Copy, and paste here.</span>}
      <div className="row">
        <input className="text grow" placeholder={g.charPob ? "Paste a newer code after you level or change gear" : "Paste your character's Path of Building code"} value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="small primary" disabled={!code.trim()} onClick={saveChar}>Save</button>
      </div>
    </div>
  );

  const rows = res?.rows ?? [];
  const can = (r: GainRow) => r.kind !== "info" && !r.error && r.div <= divs + 1e-9 && r.points <= pts;
  const measured = rows.filter((r) => r.kind !== "info" && !r.error);
  const now = measured.filter(can).sort((a, b) => gainOf(b, rank) - gainOf(a, rank));
  const value = (r: GainRow) => gainOf(r, rank) / Math.max(0.05, r.div + r.points / 10);
  const later = measured.filter((r) => !can(r)).sort((a, b) => value(b) - value(a));
  const rest = rows.filter((r) => r.kind === "info" || r.error);
  const top = Math.max(1, ...measured.map((r) => gainOf(r, rank)));
  const row = (r: GainRow, i: number, on: boolean) => (
    <div key={r.key} className={`bg-row ${on ? "now" : "later"}`}>
      <span className="bg-n">{i + 1}</span>
      <span className={`bg-pic ${r.kind === "tree" ? "tree" : ""}`}>{r.kind === "tree" ? r.badge : r.icon ? <img src={r.icon} alt="" /> : r.kind === "gem" ? "G" : "?"}</span>
      <span className="bg-what"><b>{r.name}</b><span className="bg-tag">{r.kind === "tree" ? "tree" : r.kind}</span><div className="muted small">{r.sub}</div></span>
      <span className={r.kind === "tree" ? "bg-cost-t" : "bg-cost-d"}>{r.respec ? `respec ${r.respec}` : r.kind === "tree" ? `${r.points} point${r.points === 1 ? "" : "s"}` : money(r.div)}</span>
      <span className="bg-gain">{r.error ? <span className="muted small">{r.error}</span> : r.kind === "info" ? <span className="muted small">not measured</span> : <>
        <b className={gainOf(r, rank) >= 0 ? "up" : "down"}>{fmt(gainOf(r, rank))}</b>
        <div className="bg-bar" style={{ width: `${Math.max(0, Math.min(100, (gainOf(r, rank) / top) * 100))}%` }} /></>}</span>
    </div>
  );
  return (
    <div className="bg">
      {charBox}
      <div className="bg-bar-top">
        <span>I have now:</span>
        <input className="bg-num" type="number" min={0} step={0.5} value={divs} onChange={(e) => setDivs(Math.max(0, Number(e.target.value)))} /> divines ·
        <input className="bg-num" type="number" min={0} value={pts} onChange={(e) => setPts(Math.max(0, Math.round(Number(e.target.value))))} /> free passive points
        <span className="muted">· Rank by:</span>
        {(["dps", "ehp", "both"] as const).map((k) => <button key={k} className={`small tc-set-btn ${rank === k ? "on" : ""}`} onClick={() => setRank(k)}>{{ dps: "Damage", ehp: "Toughness", both: "Both" }[k]}</button>)}
        <span className="grow" />
        <button className="small primary" disabled={!g.charPob || !!busy} onClick={run}>{busy ? "Working…" : res ? "Work it out again" : "Work it out"}</button>
      </div>
      <p className="muted small">Aiming for <b>{g.stages[target]?.title}</b> (pick another stage tab to aim for it).{res ? ` Worked out ${new Date(res.at).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} on your character: ${Math.round(res.base.dps).toLocaleString()} damage, ${Math.round(res.base.ehp).toLocaleString()} effective hit pool.` : " Path of Building tries each route step, the planned gem links and the cheapest trade listings of your wishlist gear on your character (a minute or two)."}</p>
      {busy && <p className="note small">{busy}</p>}
      {err && <p className="uf-err">{err}</p>}
      {res && <>
        {now.length > 0 && <div className="bg-sub">You can do these now, biggest gain first</div>}
        {now.map((r, i) => row(r, i, true))}
        {later.length > 0 && <div className="bg-sub">When you have more divines or points, best value first</div>}
        {later.map((r, i) => row(r, now.length + i, false))}
        {rest.length > 0 && <div className="bg-sub">Not measured</div>}
        {rest.map((r, i) => row(r, now.length + later.length + i, false))}
        {res.notes.map((n) => <p key={n} className="muted small">{n}</p>)}
        <p className="muted small">Gear: the best of the cheapest few listings for each wishlist search, tried in your slot. A respec costs gold, not points. Passive steps go in route order, each on top of the one before.</p>
      </>}
    </div>
  );
}
