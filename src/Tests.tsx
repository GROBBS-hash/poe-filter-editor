/** Tests page (15 Dec 2026, "I forget, there's too many things we're trying... a checkbox, notes, as evidence"): the
 *  things Claude asks him to try in game (testsList.ts) plus his own, each with a tick, a row per run for the numbers
 *  that matter, notes and a verdict. Saved in tests.json (tests_app.rs) so Claude can read the results. */
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { TESTS, type TestDef } from "./testsList";
import "./wishlist.css";

type Run = Record<string, string>;
type TestState = { done?: boolean; notes?: string; runs?: Run[]; verdict?: string; at?: string };
type Store = { state: Record<string, TestState>; own: TestDef[] };

export default function Tests() {
  const [store, setStore] = useState<Store | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState<{ title: string; why: string } | null>(null);
  const timer = useRef<number>(0);
  useEffect(() => { invoke<Store>("tests_get").then((s) => setStore({ state: s?.state ?? {}, own: s?.own ?? [] })).catch(() => setStore({ state: {}, own: [] })); }, []);
  if (!store) return <p className="muted">Loading…</p>;

  // Saved a moment after the last change (typing notes doesn't write on every key).
  const put = (s: Store) => {
    setStore(s);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => invoke("tests_save", { v: s }).catch(() => {}), 400);
  };
  const change = (id: string, f: (t: TestState) => TestState) =>
    put({ ...store, state: { ...store.state, [id]: { ...f(store.state[id] ?? {}), at: new Date().toISOString() } } });

  const all = [...TESTS, ...store.own];
  const groups = [...new Set(all.map((t) => t.group))];
  const doneCount = all.filter((t) => store.state[t.id]?.done).length;

  const card = (t: TestDef) => {
    const s = store.state[t.id] ?? {};
    const runs = s.runs ?? [];
    const own = store.own.some((o) => o.id === t.id);
    return (
      <div key={t.id} className={`ts-card ${s.done ? "done" : ""}`}>
        <div className="ts-head">
          <input type="checkbox" checked={!!s.done} onChange={() => change(t.id, (x) => ({ ...x, done: !x.done }))} title="Tick when you've done it" />
          {t.icon ? <img className="ts-pic" src={t.icon} alt="" /> : <span className="ts-pic ts-pic-none">?</span>}
          <div className="grow">
            <b>{t.title}</b>
            <div className="muted small">{t.why}</div>
          </div>
          <span className="muted small nowrap">{own ? "yours" : `added ${t.added}`}{s.at ? ` · changed ${new Date(s.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : ""}</span>
        </div>
        {t.steps.length > 0 && <ol className="ts-steps">{t.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>}
        {t.fields && t.fields.length > 0 && (
          <div className="ts-runs">
            <table>
              <thead><tr><th>#</th>{t.fields.map((f) => <th key={f}>{f}</th>)}<th /></tr></thead>
              <tbody>
                {runs.map((r, i) => (
                  <tr key={i}>
                    <td className="muted">{i + 1}</td>
                    {t.fields!.map((f) => <td key={f}><input className="text" value={r[f] ?? ""} onChange={(e) => change(t.id, (x) => ({ ...x, runs: (x.runs ?? []).map((y, j) => (j === i ? { ...y, [f]: e.target.value } : y)) }))} /></td>)}
                    <td><button className="link small" title="Remove this run" onClick={() => change(t.id, (x) => ({ ...x, runs: (x.runs ?? []).filter((_, j) => j !== i) }))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="small" onClick={() => change(t.id, (x) => ({ ...x, runs: [...(x.runs ?? []), {}] }))}>+ Add a run</button>
          </div>
        )}
        <textarea className="text ts-notes" rows={2} placeholder="Notes: what you saw, anything odd" value={s.notes ?? ""} onChange={(e) => change(t.id, (x) => ({ ...x, notes: e.target.value }))} />
        <div className="row">
          <input className="text grow" placeholder="Verdict, in a few words (e.g. Ire wins, 20% faster)" value={s.verdict ?? ""} onChange={(e) => change(t.id, (x) => ({ ...x, verdict: e.target.value }))} />
          {own && <button className="link small" onClick={() => { if (confirm(`Remove your test "${t.title}"?`)) put({ ...store, own: store.own.filter((o) => o.id !== t.id) }); }}>Remove</button>}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="card">
        <div className="row">
          <span><b>{doneCount}</b> of {all.length} done. Everything you write here is saved, and Claude reads it as evidence for the next change.</span>
          <span className="grow" />
          <label className="small"><input type="checkbox" checked={showDone} onChange={() => setShowDone(!showDone)} /> Show done</label>
          <button className="small primary" onClick={() => setAdding({ title: "", why: "" })}>+ My own test</button>
        </div>
        {adding && (
          <div className="ts-add">
            <input className="text" autoFocus placeholder="What to test (e.g. Is Herald of Plague worth its spirit?)" value={adding.title} onChange={(e) => setAdding({ ...adding, title: e.target.value })} />
            <input className="text" placeholder="Why, or what you're hoping to find out" value={adding.why} onChange={(e) => setAdding({ ...adding, why: e.target.value })} />
            <div className="row">
              <button className="primary small" disabled={!adding.title.trim()} onClick={() => {
                const t: TestDef = { id: `own-${Date.now()}`, group: "My own tests", title: adding.title.trim(), why: adding.why.trim(), added: new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" }), steps: [], fields: ["What I tried", "Result"] };
                put({ ...store, own: [t, ...store.own] }); setAdding(null);
              }}>Add</button>
              <button className="link small" onClick={() => setAdding(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
      {groups.map((gr) => {
        const list = all.filter((t) => t.group === gr && (showDone || !store.state[t.id]?.done));
        const total = all.filter((t) => t.group === gr);
        if (!list.length && !showDone) return (
          <div key={gr} className="card"><h2>{gr}</h2><p className="muted small">All {total.length} done. Tick "Show done" to see your notes.</p></div>
        );
        return (
          <div key={gr} className="card">
            <h2>{gr} <span className="muted small">{total.filter((t) => store.state[t.id]?.done).length} of {total.length} done</span></h2>
            {list.map(card)}
          </div>
        );
      })}
    </>
  );
}
