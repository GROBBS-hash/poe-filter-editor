import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ItemIcon, poe2Art } from "./icons";
import { WithOrbs } from "./wishPrices";
import { WinBar, useFitHeight } from "./WinFrame";
import { openStep, setDone, useNext, type Next, type Step } from "./nextList";
import "./next-steps.css";

/** "What do I do now?" (22 Dec 2026): his gear laid out with the problem slots numbered (My build), and the same steps
 *  as a tick list over the game (Alt+N). */

const RES = ["Fire", "Cold", "Lightning", "Chaos"];
const ago = (secs: number) => {
  const m = Math.max(0, Math.round((Date.now() / 1000 - secs) / 60));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
/** Where each slot sits, like the game's own inventory. */
const PLACE: [string, string, string][] = [
  ["Weapon 1", "Main hand", "w1"], ["Helmet", "Helmet", "he"], ["Weapon 2", "Off hand", "w2"], ["Body Armour", "Body", "bo"], ["Ring 1", "Ring", "r1"], ["Ring 2", "Ring", "r2"],
  ["Amulet", "Amulet", "am"], ["Gloves", "Gloves", "gl"], ["Belt", "Belt", "be"], ["Boots", "Boots", "bt"]];
const CHARMS: [string, string, string][] = [["Charm 1", "Charm", "c1"], ["Charm 2", "Charm", "c2"], ["Charm 3", "Charm", "c3"]];

function Pic({ s, size, poe2 }: { s: Step; size: number; poe2: boolean }) {
  const img = s.img ?? (poe2 ? poe2Art(s.art) : null);
  return img ? <img src={img} alt="" width={size} height={size} loading="lazy" /> : <ItemIcon name={s.art} base={s.art} size={size} />;
}

function AddGear({ n, compact }: { n: Next; compact?: boolean }) {
  const { v } = n;
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const readSite = async () => { setBusy(true); setErr(""); try { await invoke("next_read"); } catch (e) { setErr(String(e)); } finally { setBusy(false); } };
  if (v.copying) return (
    <div className="nx-copy on" role="status">
      <b>In game: open your inventory, hover each piece you wear and press Ctrl+C.</b>
      <span>{v.copied.length ? `${v.copied.length} added. ` : ""}{v.note || "Waiting for the first one."}</span>
      <button className="primary" onClick={() => invoke("next_copy", { on: false })}>Done</button>
    </div>
  );
  if (compact && v.pieces.length) return null;
  return (
    <div className="nx-copy">
      <b>{v.pieces.length ? "Changed something?" : "First, show Lodestone what you wear"}</b>
      <span>{v.login ? "Your gear is read from pathofexile.com." : `Press Add my gear, then hover each piece in game and press Ctrl+C. ${v.poe2 ? "The site doesn't share PoE 2 characters yet, so it takes this once." : ""}`}</span>
      {v.login ? <button className={v.pieces.length ? "" : "primary"} disabled={busy} onClick={readSite}>{busy ? "Reading…" : "Read my gear"}</button>
        : <button className={v.pieces.length ? "" : "primary"} onClick={() => invoke("next_copy", { on: true })}>Add my gear</button>}
      {err && <span className="nx-err">{err}</span>}
    </div>
  );
}

/** Your resistances: the bars, or four boxes to type them in. */
function Sheet({ n }: { n: Next }) {
  const { sheet } = n.v;
  const [edit, setEdit] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const typing = edit ?? (sheet ? null : ["", "", "", ""]);
  const save = () => {
    const values = typing!.map((x) => Number(x.replace(/[%\s]/g, "")));
    if (typing!.some((x) => !x.trim()) || values.some((x) => !Number.isInteger(x) || Math.abs(x) > 400)) { setErr("Fill in all four, just the number, like 48"); return; }
    invoke("next_sheet", { values }).then(() => { setEdit(null); setErr(""); }).catch((e) => setErr(String(e)));
  };
  if (typing) return (
    <form className="nx-res nx-type" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <p>Type in the resistances on your character sheet in game. If it shows a second, higher number, use that one. Gear you swap later is added by itself.</p>
      {RES.map((r, i) => <label key={r}><span>{r}</span><input className="text" inputMode="numeric" placeholder="%" value={typing[i]}
        onChange={(e) => setEdit(typing.map((x, k) => (k === i ? e.target.value : x)))} /></label>)}
      <button className="primary" type="submit">Save</button>
      {sheet && <button type="button" className="link" onClick={() => { setEdit(null); setErr(""); }}>Cancel</button>}
      {err && <span className="nx-err">{err}</span>}
    </form>
  );
  return (
    <div className="nx-res">
      {RES.map((r, i) => {
        const x = sheet![i], cls = i === 3 ? (x < 0 ? "low" : "calm") : x >= 75 ? "ok" : x >= 60 ? "near" : "low";
        return <div key={r} className={cls}><span>{r}<b>{x}%</b></span><div className="nx-bar"><i style={{ width: `${Math.max(0, Math.min(100, (x / 75) * 100))}%` }} /></div></div>;
      })}
      <button className="link small" onClick={() => setEdit(sheet!.map(String))}>Correct these</button>
    </div>
  );
}

/** My build › What do I do now? */
export function NextPage() {
  const [n] = useNext();
  const [err, setErr] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  if (!n) return <p className="muted">Looking at your gear…</p>;
  const { v } = n;
  const left = n.steps.filter((s) => !n.skipped.includes(s.id));
  const gone = n.steps.filter((s) => n.skipped.includes(s.id));
  const at = (slot: string) => left.findIndex((s) => s.slots.includes(slot));
  const cells = [...PLACE, ...(v.poe2 ? CHARMS : [])];
  return (
    <section className="nx">
      <div className="nx-head"><h2>What do I do now?</h2><span>{v.character && !v.by_hand ? `${v.character} · ` : ""}{n.who}</span>
        {v.at != null && <em>Gear {v.by_hand ? "last added" : "saved by the site"} {ago(v.at)}</em>}</div>
      <AddGear n={n} />
      {v.pieces.length > 0 && <div className="nx-main">
        <div className={`nx-doll ${v.poe2 ? "p2" : ""}`}>
          {cells.map(([slot, label, area]) => {
            const p = v.pieces.find((x) => x.slot === slot), i = at(slot);
            return (
              <div key={slot} className={`nx-slot ${i >= 0 ? left[i].tone : ""} ${p ? p.rarity : "none"}`} style={{ gridArea: area }} title={p ? `${p.name}${p.base && p.base !== p.name ? `, ${p.base}` : ""}` : undefined}>
                {p ? (p.icon ? <img src={p.icon} alt={p.name} /> : <>{v.poe2 && p.rarity !== "unique" && poe2Art(p.base) ? <img src={poe2Art(p.base)!} alt="" /> : <ItemIcon name={p.name} base={p.base} size={96} />}<small>{p.name}</small></>)
                  : <span>{label}<br />{i >= 0 || !v.by_hand ? "empty" : "not added"}</span>}
                {i >= 0 && <b>{i + 1}</b>}
                {p && v.by_hand && <button className="nx-x" aria-label={`Take ${p.name} off this list`} title="Not wearing this" onClick={() => invoke("next_forget", { slot }).catch((e) => setErr(String(e)))}>✕</button>}
              </div>
            );
          })}
        </div>
        <ol className="nx-list">
          {left.map((s, i) => (
            <li key={s.id}>
              <span className={`nx-n ${s.tone}`}>{i + 1}</span>
              <div><h3><WithOrbs text={s.title} /></h3><p>{s.text}</p></div>
              <span className="nx-act">
                {s.button && <button className={i === 0 ? "primary" : ""} onClick={() => openStep(n, s).catch((e) => setErr(String(e)))}>{s.button}</button>}
                <button className="link small" onClick={() => setDone(n, s, true)}>{s.wish ? "Got it" : "Skip"}</button>
              </span>
            </li>
          ))}
          {!left.length && <li className="nx-clear"><div><h3>Nothing to fix right now</h3><p>{v.sheet ? "Your gear is in order. Add your next goal to the wishlist and it shows up here." : "Type in your resistances below so they can be checked too."}</p></div></li>}
          {gone.length > 0 && <li className="nx-gone"><button className="link small" onClick={() => setPick(pick ? null : "gone")}>{gone.length} skipped</button>
            {pick && gone.map((s) => <button key={s.id} className="link small" title="Put it back on the list" onClick={() => setDone(n, s, false)}>↩ {s.title}</button>)}</li>}
        </ol>
      </div>}
      {err && <p className="nx-err">{err}</p>}
      {v.pieces.length > 0 && <Sheet n={n} />}
      {v.pieces.length > 0 && v.by_hand && <button className="link small nx-reset" onClick={() => { if (confirm("Clear the gear and resistances you added? You'd add them again for another character.")) invoke("next_forget", { slot: null }).catch((e) => setErr(String(e))); }}>Playing another character? Start again</button>}
    </section>
  );
}

/** The same steps over the game. */
export function NextWindow() {
  const [n] = useNext();
  const [key, setKey] = useState("Alt+N");
  const [got, setGot] = useState<Step | null>(null);
  const [err, setErr] = useState("");
  useFitHeight(380, 120);
  const hide = () => invoke("play_hide", { label: "next" });
  useEffect(() => {
    invoke<Record<string, string>>("get_settings").then((s) => setKey(s?.key_next ?? "Alt+N")).catch(() => {});
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (!n) return <div className="bo pw" />;
  const open = n.steps.filter((s) => !n.skipped.includes(s.id)).slice(0, 5);
  const done = [...n.steps.filter((s) => n.skipped.includes(s.id)), ...(got && !n.steps.some((s) => s.id === got.id) ? [got] : [])].slice(-2);
  const tick = (s: Step, on: boolean) => { if (s.wish) setGot(on ? s : null); setDone(n, s, on); };
  const row = (s: Step, on: boolean) => (
    <div key={s.id} className={`nxw-row ${s.tone} ${on ? "done" : ""}`}>
      <button className="nxw-go" disabled={on || !s.button} onClick={() => openStep(n, s).catch((e) => setErr(String(e)))}>
        <span className="nxw-pic"><Pic s={s} size={36} poe2={n.v.poe2} /></span><span><b><WithOrbs text={s.title} /></b><small>{on ? "Done" : s.text}</small></span></button>
      <input type="checkbox" checked={on} aria-label={`${s.title}: done`} onChange={(e) => tick(s, e.target.checked)} />
    </div>
  );
  return (
    <div className="bo pw nxw">
      <WinBar title="What do I do now?" hint={n.who} onClose={hide} compact />
      <div className="bo-body">
        <AddGear n={n} compact />
        {!n.v.copying && <>{open.map((s) => row(s, false))}{done.map((s) => row(s, true))}</>}
        {!n.v.copying && n.v.pieces.length > 0 && !n.v.sheet && <p className="nxw-note">Type your resistances in on My build to have them checked too.</p>}
        {!n.v.copying && n.v.pieces.length > 0 && !open.length && <p className="nxw-note">Nothing to fix right now.</p>}
        {err && <p className="nx-err">{err}</p>}
        <div className="nxw-foot"><span>Click a line to search trade</span><span>{key ? `${key} hides` : "✕ hides"}</span></div>
      </div>
    </div>
  );
}
