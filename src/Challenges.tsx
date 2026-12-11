// League challenges (10 Dec 2026, GROBBS: "easier to see what we've got left, which maps and mods to combine to get as
// many challenges done as efficiently as possible"). Look A (this page) + B (the in-game window) + C (Ctrl+D on a map)
// from the mock-ups, plus the window works as an optional tracker like the map tracker. Logic: core challenges.rs.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { WinBar, useFitHeight } from "./WinFrame";
import "./play.css";
import "./challenges.css";

type Mode = "each" | "any" | "total";
type StepStatus = { name: string; times: number | null; done: boolean; count: number | null; from: string | null };
type Status = { name: string; desc: string; mode: Mode; need: number; unit: string | null; done: boolean; have: number; manual: boolean; steps: StepStatus[]; said?: string | null; guide?: Guide | null };
type Guide = { rating: string | null; skip36: boolean; tips: string[]; step_tips: Record<string, string>; easiest: string[] };

/** Viron's guide tips for one challenge. */
function GuideTips({ s, open = false }: { s?: Status; open?: boolean }) {
  const g = s?.guide;
  if (!g?.tips.length) return null;
  return (
    <details className="chl-guide" open={open}>
      <summary>Viron's guide{g.rating ? ` · ${g.rating}` : ""}{g.skip36 ? " · skip it if you only want 36/40" : ""}</summary>
      <ul>{g.tips.map((x) => <li key={x}>{x}</li>)}</ul>
    </details>
  );
}
/** "Tier 3 Fate" in a challenge (Overpowering Omens, Brilliant Branding, Grand Goal): what it means, with a picture (10 Dec, he asked). */
const T3 = /tier 3 fate/i;
function FateHelp({ open = false }: { open?: boolean }) {
  return (
    <details className="chl-fate" open={open}>
      <summary>What's a tier 3 Fate?</summary>
      <p>Not an Omen: it's a <b>Fate</b>, the Covens league mechanic. Clear the Coven packs at the cauldrons in a map to collect Fates,
        then put them on the boss (up to 3 in maps). <b>Put 2 of the same Fate on the boss</b> and they merge into one tier 3 Fate.</p>
      <div className="chl-fate-eg">
        <span className="chl-fate-card">Crowkeeper</span><span className="muted">+</span><span className="chl-fate-card">Crowkeeper</span>
        <span className="muted">=</span><span className="chl-fate-card t3">Crowkeeper tier 3</span><span className="chl-fate-yes">counts</span>
      </div>
      <div className="chl-fate-eg">
        <span className="chl-fate-card">Crowkeeper</span><span className="muted">+</span><span className="chl-fate-card">Dryad</span>
        <span className="muted">+</span><span className="chl-fate-card">Butcher</span><span className="chl-fate-no">doesn't count</span>
      </div>
      <p className="muted small">So in the map, keep a doubled pair for the boss. Brilliant Branding needs the named Fate doubled (2 Crowkeeper for Crowkeeper).</p>
    </details>
  );
}
export type Hit = { challenge: string; what: string; needs?: string[] };
type Plan = { map: string; kind: string; setup: string[]; hits: Hit[]; score: number };
type CurrentMap = { name: string; hits: Hit[]; could: Hit[]; checked: boolean };
type View = {
  league: string; done: number; of: number; site_total: number | null; next_reward: [number, string] | null; rewards?: [number, string][]; read_at: number | null;
  list: Status[]; plans: Plan[]; current: CurrentMap | null; logged_in: boolean;
  moves?: Move[]; moves_at?: number | null; moves_map?: string | null; missed?: string[]; auto_note?: string | null; auto?: boolean;
  setup?: SetupPart[]; threads?: ThreadPick[]; poe2?: boolean; starts?: string | null; last?: LastOne[]; last_drop?: string[];
};
type LastOne = { challenge: string; finishes: boolean; steps: string[] };

/** "Last map for …": what your next map finishes, going by the last read, so you know before running it (10 Dec, he asked). */
function LastMap({ v, compact = false }: { v: View; compact?: boolean }) {
  const last = v.last ?? [];
  if (!last.length) return null;
  const fin = last.filter((l) => l.finishes);
  return (
    <div className={`chl-last ${compact ? "compact" : ""}`}>
      <div className="chl-last-head">🏁 {fin.length ? `Last map for ${fin.map((l) => l.challenge).join(" and ")}` : "Your next map finishes a step"}</div>
      {last.map((l) => (
        <div key={l.challenge} className="chl-last-row">
          <b>{l.challenge}</b>: {l.steps.join(" and ")} {l.finishes ? "· this map finishes the challenge" : "· finishes this step"}
        </div>
      ))}
      {v.last_drop && v.last_drop.length > 0 && <div className="chl-last-drop">After it you can drop: {v.last_drop.join(", ")}.</div>}
      {!compact && <div className="muted small">Going by the read after your last map{v.read_at ? ` (${new Date(v.read_at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})` : ""}: a map run the usual way (see Best runs) finishes it.</div>}
    </div>
  );
}
type ThreadPick = { name: string; why: string[]; pick: boolean; todo?: string; do_it?: boolean };

/** Which Thread types to put in, and why (closest to finishing first). */
function ThreadTypes({ v, compact = false }: { v: View; compact?: boolean }) {
  const all = v.threads ?? [];
  if (!all.length) return null;
  const picks = all.filter((p) => p.pick), rest = all.filter((p) => !p.pick);
  const tangled = v.list.find((x) => x.name === "Tangled Threads" && !x.done);
  const fill = tangled || picks.length >= 3;
  if (compact) return <div className="pw-small chl-threads-mini">Threads: <b>{picks.map((p) => p.name).join(" + ")}</b>{fill ? ", fill every slot" : ""}
    {picks.some((p) => p.do_it) ? <> · do the {picks.filter((p) => p.do_it).map((p) => p.name).join(" + ")} encounters</> : <> · no mechanics to do</>}</div>;
  return (
    <div className="chl-threads">
      <div className="small"><b>Which Threads:</b> put these in your slots, 8 each. They count for the challenges below{tangled ? `, and every Thread you add also counts for Tangled Threads (${num(tangled.have)}/${num(tangled.need)}), so fill every slot` : ""}.</div>
      {picks.map((p, i) => (
        <div key={p.name} className="chl-thread pick">
          <span className="chl-thread-n">{i + 1}</span>
          <b>{p.name}</b>
          <span className={`chl-thread-do ${p.do_it ? "yes" : ""}`}>{p.do_it ? "Do the mechanic" : "Just the Threads"}</span>
          <span className="chl-thread-why">{p.why.map((w) => <span key={w}>{w}</span>)}</span>
          {p.todo && <span className="chl-thread-todo">{p.todo}</span>}
        </div>
      ))}
      {rest.length > 0 && <div className="muted small">Also still counts: {rest.map((p) => `${p.name} (${p.why.map((w) => w.split(": ")[1]).join(", ")})`).join("; ")}.</div>}
    </div>
  );
}
type SetupPart = { what: string; need: string[]; done: string[] };

/** Your map setup part by part: what you still need and what you can drop now (it changes as challenges finish). */
function Setup({ v, compact = false }: { v: View; compact?: boolean }) {
  const parts = v.setup ?? [];
  if (!parts.length) return null;
  const justDone = new Set((v.moves ?? []).filter((m) => m.finished).map((m) => m.challenge));
  const drop = parts.filter((p) => !p.need.length);
  const keep = parts.filter((p) => p.need.length);
  const prog = (c: string) => { const s = v.list.find((x) => x.name === c); return s ? ` ${num(Math.min(s.have, s.need))}/${num(s.need)}` : ""; };
  // When the only challenge left wanting it is one of map lists, it only matters on those maps.
  const onlyOn = (need: string[]) => {
    if (need.length !== 1 || !["Overpowering Omens", "Nightmarish Nests", "Unequaled Uniques"].includes(need[0])) return "";
    const s = v.list.find((x) => x.name === need[0]);
    const left = s?.steps.filter((x) => !x.done).map((x) => x.name) ?? [];
    return left.slice(0, 6).join(", ") + (left.length > 6 ? ` and ${left.length - 6} more` : "");
  };
  if (compact) {
    const types = keep.some((p) => p.what === "All 8 Threads the same type") ? <ThreadTypes v={v} compact /> : null;
    if (!drop.length) return types ? <div className="trk-sec">{types}</div> : null;
    return (
      <div className="trk-sec">
        {types}
        <div className="pw-small">You can skip now</div>
        {drop.map((p) => <div key={p.what} className="chl-drop-mini">{p.done.some((c) => justDone.has(c)) && <span className="chl-new">new</span>}{p.what}</div>)}
      </div>
    );
  }
  return (
    <div className="card chl-setup-card">
      <h2>Your map setup now</h2>
      <p className="muted small">As challenges finish, parts of the setup stop mattering. Drop them to run maps faster, or swap them for something that helps another challenge.</p>
      {keep.some((p) => p.what === "All 8 Threads the same type") && <ThreadTypes v={v} />}
      <div className="chl-setup-cols">
        <div>
          <div className="chl-setup-h keep">Still worth it</div>
          {keep.map((p) => (
            <div key={p.what} className="chl-part">
              <b>{p.what}</b>
              <span className="muted small">for {p.need.map((c) => c + prog(c)).join(", ")}</span>
              {onlyOn(p.need) && <span className="small chl-only">Only on these maps: {onlyOn(p.need)}. Skip it on the rest.</span>}
            </div>
          ))}
        </div>
        <div>
          <div className="chl-setup-h drop">You can drop</div>
          {!drop.length && <div className="muted small">Nothing yet: every part still helps a challenge.</div>}
          {drop.map((p) => (
            <div key={p.what} className="chl-part dropped">
              <b>{p.done.some((c) => justDone.has(c)) && <span className="chl-new">new</span>}{p.what}</b>
              <span className="muted small">{p.done.length ? `done: ${p.done.join(", ")}` : "no challenge needs it"}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
type Move = { challenge: string; from: number; to: number; need: number; unit: string | null; finished: boolean };

/** What moved at the last read: after a map, what it counted for (and what it should have but didn't). */
function Moves({ v, compact = false }: { v: View; compact?: boolean }) {
  const moves = v.moves ?? [], missed = v.missed ?? [];
  if (!v.moves_at && !v.auto_note) return null;
  const head = v.moves_map ? `After ${v.moves_map}` : "Last read";
  return (
    <div className={compact ? "trk-sec chl-moves compact" : "card chl-moves"}>
      {v.moves_at && <div className="chl-moves-head"><b>{head}</b> <span className="muted small">{ago(v.moves_at)}</span></div>}
      {v.moves_at && !moves.length && <div className="muted small">Nothing moved on the website yet. It can lag a few minutes: the next map's read will catch it.</div>}
      {moves.map((m) => (
        <div key={m.challenge} className={`chl-move ${m.finished ? "fin" : ""}`}>
          <div className="chl-move-top">
            <span className="chl-move-name">{m.finished ? "🏆 " : ""}{m.challenge}</span>
            {m.to > m.from && <span className="chl-gain">+{num(m.to - m.from)}{compact ? "" : unitText(m.unit)}</span>}
            <span className="chl-move-num">
              {m.finished ? <b>Done!</b> : <>{!compact && <><span className="chl-was">{num(m.from)}</span> <span className="muted">→</span> </>}<b>{num(m.to)}</b></>}
              <span className="chl-goal" title="The finish">🏁 {num(m.need)}</span>
            </span>
          </div>
          {/* Grey: where you were. Green: what this map added. Dark: left to the finish (the 🏁 end). */}
          <div className="chl-track">
            <i className="was" style={{ width: `${Math.min(100, (m.from / m.need) * 100)}%` }} />
            <i className="gain" style={{ width: `${Math.max(m.to > m.from ? 1.2 : 0, Math.min(100, ((m.to - m.from) / m.need) * 100))}%` }} />
          </div>
        </div>
      ))}
      {missed.length > 0 && <div className="chl-missed">Didn't count: {missed.join(", ")}.{compact ? "" : " Check its How list under Best runs (Fate tier, Atlas Drops, rare, tier 16)."}</div>}
      {v.auto_note && <div className="chl-missed">{v.auto_note}</div>}
    </div>
  );
}

function useChallenges() {
  const [v, setV] = useState<View | null>(null);
  useEffect(() => {
    const load = () => invoke<View>("challenges_view").then(setV).catch(() => {});
    load();
    const un = listen("challenges-update", load);
    const un2 = listen("play-shown", load);
    const un3 = listen("play-update", load);
    const poll = window.setInterval(load, 20000);
    return () => { un.then((f) => f()); un2.then((f) => f()); un3.then((f) => f()); window.clearInterval(poll); };
  }, []);
  return [v, setV] as const;
}

const ago = (t: number) => {
  const m = Math.round((Date.now() / 1000 - t) / 60);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 60 * 24 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const num = (n: number) => n.toLocaleString();
/** "12 / 50 Fate bosses", "3 / 5". */
const progressText = (s: Status) => `${num(Math.min(s.have, s.need))} / ${num(s.need)}${unitText(s.unit)}`;
const unitText = (u: string | null) => !u ? "" : u.startsWith("%") ? u : ` ${u}`;
const short = (name: string) => name.replace(/^(The |Act \d+: )/, "");

/** Challenges by name, the hits each gets (one chip per challenge). */
function HitChips({ hits, max = 99 }: { hits: Hit[]; max?: number }) {
  const by = new Map<string, string[]>();
  for (const h of hits) by.set(h.challenge, [...(by.get(h.challenge) ?? []), h.what]);
  const list = [...by.entries()];
  return (
    <span className="chl-chips">
      {list.slice(0, max).map(([c, w]) => <span key={c} className="chl-chip" title={[w.join(", "), ...hits.filter((h) => h.challenge === c).flatMap((h) => h.needs ?? [])].filter((x, i, a) => a.indexOf(x) === i).join("\n")}>{c}{w.some((x) => x.startsWith("+")) ? ` ${w.join(" ")}` : ""}</span>)}
      {list.length > max && <span className="chl-chip more">+{list.length - max}</span>}
    </span>
  );
}

/** One run's challenges as rows: what it adds, progress before and after, and what the run needs for it to count. */
function RunHits({ hits, list }: { hits: Hit[]; list: Status[] }) {
  const by = new Map<string, Hit[]>();
  for (const h of hits) by.set(h.challenge, [...(by.get(h.challenge) ?? []), h]);
  return (
    <div className="chl-hits">
      {[...by.entries()].map(([c, hs]) => {
        const s = list.find((x) => x.name === c);
        const needs = [...new Set(hs.flatMap((h) => h.needs ?? []))];
        const adds = hs.map((h) => h.what);
        let now = "", after = "";
        if (s) {
          const plus = adds.filter((a) => a.startsWith("+")).reduce((n, a) => n + (parseInt(a.slice(1).replace(/\D/g, "")) || 0), 0);
          const stepped = hs.map((h) => s.steps.find((x) => x.name === h.what)).filter(Boolean) as StepStatus[];
          const counted = stepped.find((x) => x.times);
          if (s.mode === "total") { now = num(s.have); after = num(Math.min(s.need, s.have + plus)); }
          // Grand Goal's Threads step counts each full slot of 8, so a 3-slot map is +3.
          else if (counted) { const per = /8 Threads of one mechanic/.test(counted.name) ? 3 : 1;
            now = `${counted.count ?? 0}`; after = `${Math.min(counted.times!, (counted.count ?? 0) + per)} of ${counted.times}`; }
          else { now = `${s.have}`; after = `${Math.min(s.need, s.have + stepped.length)} of ${s.need}`; }
          if (s.mode === "total") after += ` of ${num(s.need)}${unitText(s.unit)}`;
        }
        return (
          <div key={c} className="chl-hit">
            <div className="chl-hit-head">
              <span className="chl-hit-name">{c}</span>
              <span className="chl-hit-what">{adds.map((a) => a.startsWith("+") ? a.replace(/%$/, "") + unitText(s?.unit ?? null) : short(a)).join(", ")}</span>
              {s && <span className="chl-hit-prog">{now} <span className="muted">→</span> <b>{after}</b></span>}
            </div>
            <div className="chl-needs">
              <span className="muted small">How:</span>
              {needs.map((n) => <span key={n} className="chl-need">{n}</span>)}
            </div>
            {hs.map((h) => s?.guide?.step_tips[h.what]).filter(Boolean).map((x) => <div key={x} className="chl-steptip">💡 {x}</div>)}
            {needs.some((n) => T3.test(n)) && <FateHelp />}
            <div className="chl-hit-more">
              <GuideTips s={s} />
              {s?.said && <details className="chl-said"><summary>The game's wording</summary>“{s.said}”</details>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The Challenges page. */
export default function Challenges() {
  const [v, setV] = useChallenges();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [runOpen, setRunOpen] = useState(0);
  useEffect(() => {
    const un = listen<{ ok: boolean; message: string }>("challenges-read", (e) => {
      setMsg(e.payload);
      if (e.payload.ok || !/wants you/.test(e.payload.message)) setReading(false);
    });
    return () => { un.then((f) => f()); };
  }, []);
  if (!v) return <div className="card"><p className="muted">Loading your challenges…</p></div>;
  const read = () => { setReading(true); setMsg(null); invoke("challenges_read").catch((e) => { setReading(false); setMsg({ ok: false, message: String(e) }); }); };
  const tick = (name: string, step: string | null, done: boolean | null) =>
    invoke<View>("challenges_tick", { name, step, done }).then(setV).catch(() => {});
  const left = v.list.filter((s) => !s.done).sort((a, b) => b.have / b.need - a.have / a.need);
  const done = v.list.filter((s) => s.done);
  // A new league whose list isn't out yet (PoE 2 1.0 before launch): say when, and that it fills in by itself.
  if (!v.list.length) return (
    <div className="chl">
      <div className="card chl-soon">
        <h2>{v.league} challenges</h2>
        <p>The challenge list isn't out yet{v.starts ? <>: the league starts <b>{v.starts}</b></> : ""}.</p>
        {(v.rewards ?? []).length > 0 && <>
          <h3>Rewards</h3>
          <ul className="chl-soon-rewards">{(v.rewards ?? []).map(([n, what]) => <li key={n + what}><b>{n}</b> {n === 1 ? "challenge" : "challenges"}: {what}</li>)}</ul>
        </>}
        <p className="muted small">Lodestone checks for the list every hour and fills this page in by itself once it's out, with the same
          checklist, steps and in-game tracker as PoE 1. Nothing to update or install.</p>
      </div>
    </div>
  );
  return (
    <div className="chl">
      <div className="chl-stats">
        <div className="chl-stat"><span>Done</span><b>{v.done} / {v.of}</b></div>
        <div className="chl-stat"><span>Next reward</span><b className="sm">{v.next_reward ? `${v.next_reward[0]}: ${v.next_reward[1]}` : "All rewards earned"}</b></div>
        {!v.poe2 && <div className="chl-stat">
          <span>From pathofexile.com</span>
          <b className="sm">{v.read_at ? ago(v.read_at) : "Not read yet"}{v.site_total != null && v.site_total !== v.done ? ` · site says ${v.site_total}` : ""}</b>
        </div>}
      </div>
      {v.poe2 ? <p className="muted small">PoE 2's challenges aren't on the website as far as we know, so tick them yourself below as you finish
        them (press H in game to see where you are). The steps, tips and tracker work the same.</p> : <>
      <div className="row">
        <button className="primary" onClick={read} disabled={reading}>{reading ? "Reading your challenges…" : "Read my progress from pathofexile.com"}</button>
        {!v.logged_in && <button onClick={() => invoke("poe_login")}>Log in with pathofexile.com</button>}
        {msg && <span className={`small ${msg.ok ? "good" : "muted"}`}>{msg.message}</span>}
      </div>
      <p className="muted small">Opens your challenge page in a hidden window and reads it. If the website wants a human check, the window shows up: tick it and
        the read carries on. Your map tracker fills in maps you've run, and you can tick anything yourself below.</p>

      <label className="check small chl-auto"><input type="checkbox" checked={v.auto ?? true} onChange={async (e) => {
        const on = e.target.checked;
        const s = await invoke<Record<string, unknown>>("get_settings");
        await invoke("save_settings", { settings: { ...s, challenges_auto: on } });
        invoke<View>("challenges_view").then(setV);
      }} /><span>Update by itself after each map (reads the website quietly 30 seconds after you finish a map; never pops up a window)</span></label>
      </>}
      <LastMap v={v} />
      <Moves v={v} />
      <Setup v={v} />

      {v.plans.length > 0 && <div className="card">
        <h2>Best runs: one map, many challenges</h2>
        <p className="muted small">Each run is set up to count for as many unfinished challenges as it can. Done ones drop out as you go.</p>
        {v.plans.map((p, i) => (
          <div key={i} className="chl-plan">
            <span className="chl-rank">{i + 1}</span>
            <div className="chl-plan-body">
              <div><b>{p.map || "Any tier 16 map"}</b> <span className="muted small">{p.kind}</span></div>
              <div className="small chl-setup">{p.setup.slice(1).join(" · ")}</div>
              {runOpen === i ? <RunHits hits={p.hits} list={v.list} /> : <HitChips hits={p.hits} />}
              <button className="link small chl-more" onClick={() => setRunOpen(runOpen === i ? -1 : i)}>
                {runOpen === i ? "Hide what each needs" : "Show what each challenge needs"}</button>
            </div>
            <span className="chl-score">{p.score} at once</span>
          </div>
        ))}
        <p className="muted small">To check a run counted: after it, the numbers on the left of each arrow should have moved to the ones on the right. With "Update by itself" on, the read happens for you after every map and shows what moved above.</p>
      </div>}

      <div className="card">
        <h2>What's left <span className="muted small">({left.length}, closest to done first)</span></h2>
        {left.map((s) => <Row key={s.name} s={s} open={open === s.name} toggle={() => setOpen(open === s.name ? null : s.name)} tick={tick} />)}
        {done.length > 0 && <button className="link" onClick={() => setShowDone(!showDone)}>{showDone ? "Hide done" : `Show done (${done.length})`}</button>}
        {showDone && done.map((s) => <Row key={s.name} s={s} open={open === s.name} toggle={() => setOpen(open === s.name ? null : s.name)} tick={tick} />)}
        {v.list.some((s) => s.manual || s.steps.some((x) => x.from === "you")) &&
          <p className="muted small">Your own ticks win over the website's.{" "}
            <button className="link" onClick={() => invoke<View>("challenges_clear_ticks").then(setV)}>Clear my ticks</button></p>}
      </div>
    </div>
  );
}

function Row({ s, open, toggle, tick }: { s: Status; open: boolean; toggle: () => void; tick: (n: string, st: string | null, d: boolean | null) => void }) {
  const pct = Math.min(100, Math.round((s.have / s.need) * 100));
  const many = s.steps.length > 24;
  const leftSteps = s.steps.filter((x) => !x.done);
  return (
    <div className={`chl-row ${s.done ? "done" : ""}`}>
      <div className="chl-row-head" onClick={toggle} role="button" aria-expanded={open}>
        <span className="chl-name">{s.name}{s.guide?.skip36 && !s.done && <span className="chl-skip" title="Viron's guide: skip this one if you only want 36/40 (all the armour pieces)">40/40 only</span>}</span>
        <span className="muted small chl-hint">{s.done ? "done" : s.mode === "any" ? `any ${s.need} of ${s.steps.length}` : s.steps.length && !many ? leftSteps.slice(0, 3).map((x) => short(x.name)).join(", ") + (leftSteps.length > 3 ? "…" : "") : s.desc}</span>
        <span className="chl-bar"><i style={{ width: `${pct}%` }} /></span>
        <span className="chl-num">{progressText(s)}</span>
      </div>
      {open && (
        <div className="chl-detail">
          <div className="muted small">{s.said ? `The game: “${s.said}”` : s.desc}</div>
          <GuideTips s={s} open />
          {!s.done && (T3.test(s.desc) || s.steps.some((x) => !x.done && T3.test(x.name))) && <FateHelp />}
          {s.steps.length > 0 && (
            <div className={`chl-steps ${many ? "many" : ""}`}>
              {(many ? leftSteps : s.steps).map((x) => (
                <label key={x.name} className={`chl-step ${x.done ? "done" : ""}`} title={x.from ? `From ${x.from === "you" ? "your tick" : x.from === "site" ? "pathofexile.com" : "your map tracker"}` : undefined}>
                  <input type="checkbox" checked={x.done} onChange={(e) => tick(s.name, x.name, e.target.checked)} />
                  <span>{s.guide?.easiest.includes(x.name) && <span className="chl-easy" title="One of the guide's easiest picks">★ </span>}{x.name}{x.times ? <span className="muted"> · {x.count ?? 0} / {x.times}</span> : null}
                    {s.guide?.step_tips[x.name] && !x.done && <span className="chl-steptip block">💡 {s.guide.step_tips[x.name]}</span>}</span>
                  {x.from === "you" && <button className="link small" onClick={(e) => { e.preventDefault(); tick(s.name, x.name, null); }}>undo</button>}
                </label>
              ))}
            </div>
          )}
          {many && <div className="muted small">{leftSteps.length} left. Maps you've run with the map tracker are ticked for you.</div>}
          <div className="row">
            {s.manual
              ? <button className="small" onClick={() => tick(s.name, null, null)}>Back to what the site says</button>
              : <button className="small" onClick={() => tick(s.name, null, !s.done)}>{s.done ? "Mark not done" : "Mark whole challenge done"}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Ctrl+D on a map: what it counts for. */
export function MapChallenges({ hits }: { hits: Hit[] }) {
  if (!hits?.length) return null;
  const n = new Set(hits.map((h) => h.challenge)).size;
  return (
    <div className="chl-map">
      <div><b className="good">Counts for {n} challenge{n > 1 ? "s" : ""}</b> <span className="muted small">with 8 Threads of one type and a tier 3 Fate on the boss</span></div>
      <HitChips hits={hits} />
    </div>
  );
}

/** The challenge tracker over the game. */
export function ChallengesWindow() {
  const [v] = useChallenges();
  const [key, setKey] = useState("");
  useFitHeight(300, 140);
  useEffect(() => { invoke<Record<string, string>>("get_settings").then((s) => setKey(s?.key_challenges ?? "")).catch(() => {}); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") invoke("play_hide", { label: "challenges" }); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const hide = () => invoke("play_hide", { label: "challenges" });
  if (!v) return <div className="bo pw" />;
  const plan = v.plans[0];
  const close = v.list.filter((s) => !s.done).sort((a, b) => b.have / b.need - a.have / a.need).slice(0, 3);
  return (
    <div className="bo pw chl-win">
      <WinBar title={`Challenges ${v.done}/${v.of}`} hint={`Esc${key ? ` / ${key}` : ""} hides`} onClose={hide} compact />
      <div className="bo-body">
        {!v.list.length && <div className="pw-small">{v.league}: the challenge list isn't out yet{v.starts ? ` (starts ${v.starts})` : ""}. It fills in by itself.</div>}
        {v.next_reward && <div className="pw-small">Next reward at {v.next_reward[0]}: {v.next_reward[1]}</div>}
        <LastMap v={v} compact />
        {v.moves_at && Date.now() / 1000 - v.moves_at < 3 * 3600 && <Moves v={v} compact />}
        <Setup v={v} compact />
        {v.current && (
          <div className="trk-sec">
            <div className="pw-row between"><b className="trk-name">{v.current.name}</b><span className="pw-small">this map</span></div>
            {v.current.hits.length ? <HitChips hits={v.current.hits} /> : <div className="pw-small">Counts for nothing new as it is.</div>}
            {v.current.could.length > 0 && <div className="pw-small chl-could">With 8 Threads + a tier 3 Fate also: {[...new Set(v.current.could.map((h) => h.challenge))].join(", ")}</div>}
            {!v.current.checked && <div className="pw-small">Ctrl+D a map before you open it to count its tier and Atlas Drops.</div>}
          </div>
        )}
        {plan && (
          <div className="trk-sec">
            <div className="pw-row between"><b>Next run</b><span className="pw-tag good">{plan.score} challenges</span></div>
            <ul className="chl-check">{plan.setup.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        )}
        {close.length > 0 && (
          <div className="trk-sec">
            <div className="pw-small">Closest to done</div>
            {close.map((s) => (
              <div key={s.name} className="chl-mini"><span>{s.name}</span><span className="pw-small">{progressText(s)}</span></div>
            ))}
          </div>
        )}
        {!v.read_at && <div className="pw-small trk-sec">Read your progress on the Challenges page to fill this in.</div>}
      </div>
    </div>
  );
}
