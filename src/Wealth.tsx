import { Spinner } from "./TradeWindow";
import { usePersist } from "./usePersist";
import { friendly } from "./errors";
import { ErrNote, PoeLogin } from "./LoginNeeded";
import { PageLoading } from "./Loading";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useMemo, useRef, useState } from "react";
import { CurrencyIcon } from "./icons";
import { useIsPoe2 } from "./WinFrame";
import Poe2Listed from "./Poe2Listed";
import { inSmall, moneyShortText, moneyText, MoneyShort, SmallPrice, useSmall } from "./money";
import SideList, { Part, useSidePart } from "./SideList";
import KeepSpend from "./KeepSpend";
import Convert from "./Convert";

export type Tab = { index: number; name: string; kind: string; colour: string; id?: string };
export type Snapshot = { time: number; league: string; total: number; divine: number | null; tabs: [string, number][]; profile?: string };
export type Valued = { tab: string; name: string; stack: number; value: number; x: number; y: number; listed: boolean; icon: string; places?: number; rare?: boolean };
export type ScanProfile = { name: string; tabs: number[] };
export type Session = { name: string; league: string; tabs: number[]; start: number; end: number | null; start_value: number; last_value: number;
  paused: number; paused_at: number | null };
export type WealthView = { account: string; has_sessid: boolean; league: string; tabs: Tab[]; tracked: number[]; min: number; minutes: number;
  snapshots: Snapshot[]; missed: Valued[]; sessions: Session[]; current: Session | null; strategies: [string, number, number, number][];
  divine: number | null; now: number; profiles?: ScanProfile[]; active?: string | null; last_items?: Valued[];
  rares?: number; rares_priced?: number; rares_todo?: number; count_rares?: boolean; guild?: boolean;
  cards?: CardSet[]; reprice?: Reprice[] };
type CardSet = { name: string; have: number; set: number; each: number; icon: string };
type Reprice = { name: string; tab: string; note: string; asking: number; worth: number; high: boolean; x: number; y: number };
type Alert = { name: string; when: "below" | "above"; value: number; unit: "chaos" | "divine"; last: number | null; fired: number | null };

/** Seconds a session has run (pauses taken out). */
export function seconds(s: Session, now: number) {
  const end = s.paused_at ?? s.end ?? now;
  return Math.max(0, end - s.start - s.paused);
}
export function perHour(s: Session, now: number) {
  const t = seconds(s, now);
  return t < 60 ? 0 : ((s.last_value - s.start_value) * 3600) / t;
}
export function clock(t: number) {
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = Math.floor(t % 60);
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(sec).padStart(2, "0")}s`;
}

/** "1,234c (5.9 div)" with orb icons. PoE 2 (mock-up A, 7 Dec): "12ex", or "61 div = 30,000ex" once it's a divine. */
export function Worth({ c, divine, big }: { c: number; divine: number | null; big?: boolean }) {
  const sm = useSmall();
  const sign = c < 0 ? "−" : "";
  const a = Math.abs(c);
  if (sm.id === "exalted") {
    const div = divine && a >= divine ? +(a / divine).toFixed(a / divine >= 10 ? 0 : 1) : null;
    return (
      <span className={big ? "w-big" : ""}>
        {div != null ? <>{sign}{div}<CurrencyIcon id="divine" /><span className="muted"> = {sign}<SmallPrice c={a} /></span></>
          : <>{sign}<SmallPrice c={a} /></>}
      </span>
    );
  }
  return (
    <span className={big ? "w-big" : ""}>
      {sign}{a >= 100 ? Math.round(a).toLocaleString() : +a.toFixed(1)}<CurrencyIcon id="chaos" />
      {divine ? <span className="muted"> = {sign}{+(a / divine).toFixed(a / divine >= 10 ? 0 : 2)}<CurrencyIcon id="divine" /></span> : null}
    </span>
  );
}

/** Stash worth over time: a small line chart. */
function History({ snaps, divine }: { snaps: Snapshot[]; divine: number | null }) {
  if (snaps.length < 2) return <p className="muted small">Scan again later to see your worth over time.</p>;
  const pts = snaps.slice(-60);
  const W = 560, H = 120, pad = 6;
  const lo = Math.min(...pts.map((p) => p.total)), hi = Math.max(...pts.map((p) => p.total));
  const t0 = pts[0].time, t1 = pts[pts.length - 1].time || t0 + 1;
  const x = (t: number) => pad + ((t - t0) / Math.max(1, t1 - t0)) * (W - 2 * pad);
  const y = (v: number) => H - pad - ((v - lo) / Math.max(1, hi - lo)) * (H - 2 * pad);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p.time).toFixed(1)},${y(p.total).toFixed(1)}`).join(" ");
  return (
    <div>
      <svg className="w-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <path d={d} fill="none" stroke="#e8c96a" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        {pts.map((p) => <circle key={p.time} cx={x(p.time)} cy={y(p.total)} r={2.5} fill="#e8c96a"><title>{new Date(p.time * 1000).toLocaleString()}: {moneyText(p.total, null)}</title></circle>)}
      </svg>
      <div className="muted small row-between"><span>{new Date(t0 * 1000).toLocaleDateString()}</span>
        <span>low <Worth c={lo} divine={divine} /> · high <Worth c={hi} divine={divine} /></span>
        <span>{new Date(t1 * 1000).toLocaleDateString()}</span></div>
    </div>
  );
}

/** What each tab is worth after a scan; pick one to see its items, most valuable first (same item stacks added up). */
function ByTab({ tabs, items, divine }: { tabs: [string, number][]; items: Valued[]; divine: number | null }) {
  const [pick, setPick] = useState<string | null>(null);
  const tab = pick && tabs.some(([t]) => t === pick) ? pick : tabs[0]?.[0] ?? null;
  const top = Math.max(...tabs.map(([, c]) => c), 1);
  const list = useMemo(() => {
    const groups: (Valued & { places: number })[] = [];
    for (const it of items.filter((i) => i.tab === tab)) {
      const g = groups.find((x) => x.name === it.name);
      if (g) { g.stack += it.stack; g.value += it.value; g.places += 1; g.listed = g.listed && it.listed; }
      else groups.push({ ...it, places: 1 });
    }
    return groups.sort((a, b) => b.value - a.value);
  }, [items, tab]);
  const total = tabs.find(([t]) => t === tab)?.[1] ?? 0;
  return (
    <div className="card">
      <h2>By tab</h2>
      <p className="muted small">What each tab was worth in your last scan. Click a tab to see what's in it.</p>
      <div className="w-bytab">
        {tabs.map(([t, c]) => (
          <button key={t} className={`w-bytab-chip ${t === tab ? "on" : ""}`} onClick={() => setPick(t)}>
            <span className="w-bytab-name">{t}</span>
            <span className="w-bytab-val"><Worth c={c} divine={null} /></span>
            <span className="w-bytab-bar"><span style={{ width: `${Math.max(3, (c / top) * 100)}%` }} /></span>
          </button>
        ))}
      </div>
      {tab && (
        <>
          <div className="row-between w-bytab-head">
            <b>{tab}</b>
            <span><Worth c={total} divine={divine} /> <span className="muted small">· {list.length} kinds of item</span></span>
          </div>
          {list.length === 0 ? <p className="muted small">Scan again to see this tab's items (older scans only kept the totals).</p> : (
            <table className="w-table w-missed"><tbody>
              {list.slice(0, 200).map((m, i) => (
                <tr key={i}>
                  <td>{m.icon && <img src={m.icon} alt="" width={24} height={24} />}</td>
                  <td>{m.name}{m.stack > 1 ? ` ×${m.stack}` : ""}{m.places > 1 && <span className="muted small"> in {m.places} places</span>}
                    {m.rare && <RareTag />}
                    {m.stack > 1 && <div className="muted small">{moneyText(m.value / m.stack, null)} each</div>}</td>
                  <td className="muted small">{m.listed ? <span className="w-listed">listed</span> : m.places === 1 ? `${m.x + 1},${m.y + 1}` : ""}</td>
                  <td><Worth c={m.value} divine={divine} /></td>
                </tr>
              ))}
            </tbody></table>
          )}
        </>
      )}
    </div>
  );
}

type Found = { tab_index: number; tab: string; name: string; kind: string; stack: number; x: number; y: number; icon: string;
  ilvl: number; mods: string; note: string; value: number | null };
type FindResult = { items: number; time: number; league: string; total: number; hits: Found[] };

/** Find in stash: every item from the last scans (all tabs), by name, kind, tab or mod. Like PoeStash's search. */
function FindInStash({ divine, scanned }: { divine: number | null; scanned: number }) {
  const [q, setQ] = usePersist("wealth.find", "");
  const [r, setR] = useState<FindResult | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  useEffect(() => {
    const t = setTimeout(() => invoke<FindResult>("wealth_find", { query: q }).then(setR).catch(() => {}), 120);
    return () => clearTimeout(t);
  }, [q, scanned]);
  const copy = (i: number, f: Found) => {
    // The game's stash search (Ctrl+F) lights up items matching this.
    invoke("copy_text", { text: `"${f.name.replace(/"/g, "")}"` }).then(() => { setCopied(i); setTimeout(() => setCopied(null), 1500); });
  };
  return (
    <div className="card">
      <h2>Find in stash</h2>
      <input className="text w-find" value={q} placeholder="Search every tab, e.g. divine, maximum life, ring -unique"
        onChange={(e) => { setQ(e.target.value); setOpen(null); }} />
      <p className="muted small">
        {!r || r.items === 0 ? "Scan your stash first: the search looks through what the last scan saw."
          : <>Searching {r.items.toLocaleString()} items from your scans ({new Date(r.time * 1000).toLocaleString()}). Names, kinds (rare, unique,
            gem…), tabs and mods all count; put a minus in front to leave a word out.</>}
      </p>
      {r && q.trim() && (r.total === 0 ? <p className="muted small">Nothing matches.</p> : (
        <>
          {r.total > r.hits.length && <p className="muted small">{r.total} found, showing the first {r.hits.length}.</p>}
          <table className="w-table w-missed"><tbody>
            {r.hits.map((f, i) => (
              <tr key={i} className="w-found" onClick={() => setOpen(open === i ? null : i)}>
                <td>{f.icon && <img src={f.icon} alt="" width={24} height={24} />}</td>
                <td>{f.name}{f.stack > 1 ? ` ×${f.stack}` : ""}
                  <div className="muted small">{f.kind}{f.ilvl ? ` · ilvl ${f.ilvl}` : ""}{f.note && ` · ${f.note}`}</div>
                  {open === i && f.mods && <pre className="w-mods">{f.mods}</pre>}</td>
                <td className="muted small">{f.tab || `Tab ${f.tab_index + 1}`} · {f.x + 1},{f.y + 1}</td>
                <td>{f.value != null ? <Worth c={f.value} divine={divine} /> : <span className="muted small">–</span>}</td>
                <td><button className="link small" title="Copies the name: paste it into the stash search in game (Ctrl+F) to light it up"
                  onClick={(e) => { e.stopPropagation(); copy(i, f); }}>{copied === i ? "Copied" : "Copy"}</button></td>
              </tr>
            ))}
          </tbody></table>
        </>
      ))}
    </div>
  );
}

/** A rare priced from similar items on the trade site: a rough guess. */
function RareTag() {
  return <span className="w-rare" title="Priced from similar rares for sale on the trade site (a rough guess)">rare · trade guess</span>;
}

/** Scan profiles, like WealthyExile: named sets of tabs ("Dump tabs", "Currency"), or the whole stash. */
function Profiles({ v, setV, setErr, busy }: { v: WealthView; setV: (w: WealthView) => void; setErr: (e: string) => void; busy: boolean }) {
  // Editing: [name, tabs, the name it had before (null for a new one)].
  const [edit, setEdit] = useState<[string, number[], string | null] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const list = v.profiles ?? [];
  const call = (cmd: string, args: Record<string, unknown>) => invoke<WealthView>(cmd, args).then((w) => { setV(w); setErr(""); return w; });
  const active = list.find((p) => p.name === v.active) ?? null;
  const set = (tabs: number[]) => setEdit((e) => e && [e[0], tabs, e[2]]);
  /** Reads the tab list again. The ticks follow their tabs: by the saved profile when it was just opened, else by the tab itself. */
  const refresh = async (opened: string | null) => {
    setRefreshing(true);
    try {
      const before = v.tabs;
      const w = await invoke<WealthView>("wealth_tabs_refresh");
      setV(w);
      const saved = opened ? (w.profiles ?? []).find((p) => p.name === opened) : undefined;
      const key = (t: Tab) => t.id || `${t.name}|${t.kind}`;
      setEdit((e) => {
        if (!e) return e;
        if (saved) return [e[0], saved.tabs, e[2]];
        const keys = before.filter((t) => e[1].includes(t.index)).map(key);
        return [e[0], w.tabs.filter((t) => keys.includes(key(t))).map((t) => t.index), e[2]];
      });
    } catch (e) { setErr(friendly(e)); }
    setRefreshing(false);
  };
  const open = (p: ScanProfile | null) => {
    setEdit(p ? [p.name, p.tabs, p.name] : ["", [], null]);
    refresh(p?.name ?? null);
  };
  // Two tabs with the same name: their place in the stash tells them apart.
  const twice = (t: Tab) => v.tabs.some((o) => o.index !== t.index && o.name === t.name);
  return (
    <div className="w-profiles">
      <div className="w-prof-row">
        <span className="muted small">Scan</span>
        <button className={`w-prof ${!active ? "on" : ""}`} disabled={busy} onClick={() => call("wealth_profile_use", { name: null })}>Whole stash</button>
        {list.map((p) => (
          <span key={p.name} className={`w-prof-chip ${active?.name === p.name ? "on" : ""} ${edit?.[2] === p.name ? "editing" : ""}`}>
            <button className="w-prof" disabled={busy}
              title={`Use this profile (${p.tabs.length} tab${p.tabs.length === 1 ? "" : "s"})`} onClick={() => call("wealth_profile_use", { name: p.name })}>{p.name}</button>
            <button className="w-prof-pen" disabled={busy || refreshing} onClick={() => open(p)}>Edit tabs</button>
          </span>
        ))}
        <button className="link small" disabled={busy || refreshing} onClick={() => open(null)}>+ New profile</button>
      </div>
      {edit && (
        <div className="w-prof-edit">
          <div className="row">
            <input className="text" autoFocus value={edit[0]} placeholder="Profile name, e.g. Dump tabs" onChange={(e) => setEdit([e.target.value, edit[1], edit[2]])} />
            <button className="link small" disabled={refreshing} onClick={() => refresh(null)}>
              {refreshing ? "Reading your tabs…" : "Refresh tab list"}</button>
            {!refreshing && v.tabs.length > 0 && <>
              <button className="link small" onClick={() => set(v.tabs.map((t) => t.index))}>Tick all</button>
              <button className="link small" disabled={edit[1].length === 0} onClick={() => set([])}>Untick all</button>
            </>}
          </div>
          <p className="muted small">Tick the tabs this profile scans. Its worth and history are kept apart from the whole stash's.</p>
          <div className="w-tabpick">
            {v.tabs.map((t) => (
              <label key={t.index} className={`w-tabchip ${edit[1].includes(t.index) ? "on" : ""}`} style={{ borderColor: t.colour }}>
                <input type="checkbox" checked={edit[1].includes(t.index)} disabled={refreshing}
                  onChange={() => set(edit[1].includes(t.index) ? edit[1].filter((x) => x !== t.index) : [...edit[1], t.index])} />
                {t.name || `Tab ${t.index + 1}`}{t.name && twice(t) && <span className="muted small"> (tab {t.index + 1})</span>}
              </label>
            ))}
          </div>
          <div className="row">
            <button className="primary" disabled={refreshing || !edit[0].trim() || edit[1].length === 0}
              onClick={() => call("wealth_profile_save", { name: edit[0], tabs: edit[1], old: edit[2] }).then(() => setEdit(null)).catch((e) => setErr(friendly(e)))}>
              {edit[2] ? "Save changes" : "Save profile"}</button>
            <button className="link small" onClick={() => setEdit(null)}>Cancel</button>
            {edit[2] && <button className="link small danger-text" onClick={() => call("wealth_profile_delete", { name: edit[2] }).then(() => setEdit(null))}>Delete profile</button>}
            <span className="muted small">{edit[1].length} tab{edit[1].length === 1 ? "" : "s"} ticked</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Wealth tracker page: stash worth, things worth selling, and earnings per strategy. */
export { PoeLogin } from "./LoginNeeded";

export default function Wealth() {
  const sm = useSmall(); // PoE 2 shows exalted (mock-up A)
  const poe2 = useIsPoe2();
  const [v, setV] = useState<WealthView | null>(null);
  const [account, setAccount] = useState("");
  const [sessid, setSessid] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [guildBusy, setGuildBusy] = useState(false);
  const [progress, setProgress] = useState<[number, number, string] | null>(null);
  const [name, setName] = useState("");
  const [now, setNow] = useState(Date.now() / 1000);
  const [showSetup, setShowSetup] = useState(false);

  useEffect(() => {
    invoke<WealthView>("wealth_get").then((w) => {
      setV(w); setAccount(w.account);
      // Logged in from Settings → Map tracker: read the tab list now, so the page is ready.
      if (w.has_sessid && w.account && w.tabs.length === 0) loggedIn(w.account);
    }).catch((e) => setErr(friendly(e)));
    const a = listen<[number, number, string]>("wealth-progress", (e) => setProgress(e.payload));
    const b = listen<WealthView>("earn-update", (e) => setV(e.payload));
    const c = listen<string>("earn-error", (e) => setErr(e.payload));
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => { a.then((f) => f()); b.then((f) => f()); c.then((f) => f()); clearInterval(t); };
  }, []);

  // Logged in through the "Log in with pathofexile.com" window: connect straight away.
  const loggedIn = (account: string) => { setAccount(account); run("setup", "wealth_setup", { account, sessid: null }).then((w) => { if (w) setShowSetup(false); }); };
  // What to do again after logging in from an expired-login message.
  const again = useRef<(() => void) | null>(null);
  const run = async (label: string, cmd: string, args: Record<string, unknown> = {}): Promise<WealthView | null> => {
    again.current = () => { run(label, cmd, args); };
    setBusy(label); setErr(""); setProgress(null);
    let out: WealthView | null = null;
    try { out = await invoke<WealthView>(cmd, args); setV(out); } catch (e) { setErr(friendly(e)); }
    setBusy(""); setProgress(null);
    return out;
  };
  // "Also price new rares": a scan goes straight on to pricing the rares that need it.
  const [autoRares, setAutoRares] = usePersist("wealth.autoRares", true);
  const scan = async () => {
    const w = await run("scan", "wealth_scan");
    if (w && autoRares && (w.rares_todo ?? 0) > 0) await run("rares", "wealth_price_rares");
  };
  const prefs = (p: Partial<{ tracked: number[]; min: number; minutes: number }>) => {
    if (!v) return;
    invoke<WealthView>("wealth_prefs", { tracked: p.tracked ?? v.tracked, min: p.min ?? v.min, minutes: p.minutes ?? v.minutes })
      .then(setV).catch((e) => setErr(friendly(e)));
  };
  const names = useMemo(() => [...new Set((v?.sessions ?? []).map((s) => s.name))], [v]);

  const [part, pick] = useSidePart("wealth", WEALTH_PARTS);
  // "Keep or spend" (17 Dec): things you're holding on to, left out of the spendable number.
  // One saved setting for both games: the page can open as PoE 1 and turn PoE 2 a moment later.
  const [keeps, setKeeps] = usePersist<{ poe1: string[]; poe2: string[] }>("wealth.keep", { poe1: [], poe2: [] });
  const keep = keeps[poe2 ? "poe2" : "poe1"] ?? [];
  const setKeep = (k: string[]) => setKeeps({ ...keeps, [poe2 ? "poe2" : "poe1"]: k });
  if (!v) return err ? <ErrNote msg={err} className="card" onRetry={() => { setErr(""); invoke<WealthView>("wealth_get").then(setV).catch((e) => setErr(friendly(e))); }} /> : <PageLoading />;
  const connected = v.has_sessid && v.account && v.tabs.length > 0;
  // History and totals for the profile in use ("" = whole stash) in this league.
  const mine = v.snapshots.filter((s) => s.league === v.league && (s.profile ?? "") === (v.active ?? ""));
  const last = mine[mine.length - 1];
  const prev = mine[mine.length - 2];
  const cur = v.current;

  return (
    <>
      {poe2 && <Poe2Listed account={v.account} divine={v.divine} />}
      {poe2 && <KeepSpend poe2 items={[]} divine={v.divine} keep={keep} setKeep={setKeep} />}
      {poe2 && <Convert poe2 />}
      {!poe2 && (!connected || showSetup) && (
        <div className="card">
          <h2>Connect your stash</h2>
          <p className="muted small">The wealth tracker (and the map tracker's loot count) reads your stash and character from
            pathofexile.com. Log in on the website's own page, in a small window here: the editor keeps your login and closes it.</p>
          <PoeLogin onDone={loggedIn} onError={setErr} big />
          <ul className="w-safe small">
            <li>You type your password into pathofexile.com itself, never into the editor. The editor only keeps the website's login code (POESESSID), on this PC only, and only ever sends it to pathofexile.com.</li>
            <li>The app only reads your stash and characters. Log out on pathofexile.com any time to cancel it, then log in here again.</li>
          </ul>
          <details className="small" style={{ marginTop: 6 }}><summary className="muted">Or paste your POESESSID yourself</summary>
          <ol className="muted small w-steps">
            <li>Log in on pathofexile.com in your browser: <button className="link small" onClick={() => invoke("open_url", { url: "https://www.pathofexile.com/login" })}>open pathofexile.com</button></li>
            <li>Press F12, open <b>Application</b> (Chrome/Edge) or <b>Storage</b> (Firefox), then <b>Cookies → pathofexile.com</b>.</li>
            <li>Copy the value next to <b>POESESSID</b> and paste it below. Logging out of the website ends it; just paste a new one.</li>
          </ol>
          <div className="w-form">
            <label><span>Account name</span><input className="text" value={account} placeholder="Name#1234" onChange={(e) => setAccount(e.target.value)} /></label>
            <label><span>POESESSID</span><input className="text" type="password" value={sessid}
              placeholder={v.has_sessid ? "saved (paste a new one to change it)" : "32 letters and numbers"} onChange={(e) => setSessid(e.target.value)} /></label>
          </div>
          <div className="row">
            <button className="primary" disabled={!!busy || !account.trim()} onClick={() => run("setup", "wealth_setup", { account, sessid: sessid || null }).then(() => { setSessid(""); setShowSetup(false); })}>
              {busy === "setup" ? "Checking…" : "Connect"}</button>
            <span className="muted small">League: {v.league} (change it in Settings, League and prices)</span>
          </div>
          </details>
        </div>
      )}
      <ErrNote msg={err} className="card note warn-text" onRetry={() => { setErr(""); if (again.current) again.current(); else invoke<WealthView>("wealth_get").then(setV).catch(() => {}); }} />
      {connected && last && (
        <div className="tiles">
          <div className="tile gold">
            <div className="tile-lab">{v.active ? v.active : "Stash"} worth</div>
            {sm.id === "exalted" && (v.divine ?? last.divine) && last.total >= (v.divine ?? last.divine)!
              ? <><div className="tile-val">{+(last.total / (v.divine ?? last.divine)!).toFixed(1)}<CurrencyIcon id="divine" /></div>
                <div className="tile-sub">= <SmallPrice c={last.total} /></div></>
              : <><div className="tile-val"><SmallPrice c={last.total} /></div>
                {(v.divine ?? last.divine) ? <div className="tile-sub">= {+(last.total / (v.divine ?? last.divine)!).toFixed(2)} div</div> : null}</>}
            {!poe2 && keep.length > 0 && <div className="tile-sub">{moneyShortText(last.total - (v.last_items ?? []).filter((i) => keep.includes(i.name)).reduce((a, i) => a + i.value, 0), v.divine ?? last.divine)} spendable</div>}
          </div>
          <div className="tile">
            <div className="tile-lab">Since the scan before</div>
            {prev ? <div className={`tile-val ${last.total >= prev.total ? "up" : "down"}`}>{last.total >= prev.total ? "+" : "−"}<MoneyShort c={Math.abs(last.total - prev.total)} divine={v.divine ?? last.divine} /></div>
              : <div className="tile-val muted">–</div>}
            <div className="tile-sub">scanned {new Date(last.time * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</div>
          </div>
          <div className="tile">
            <div className="tile-lab">Worth selling</div>
            <div className="tile-val">{v.missed.length}</div>
            <div className="tile-sub">{moneyShortText(v.missed.reduce((a, m) => a + m.value, 0), v.divine)} not listed yet</div>
          </div>
          <div className="tile">
            <div className="tile-lab">Earning now</div>
            {cur ? <div className="tile-val"><MoneyShort c={perHour(cur, now)} divine={v.divine} /><span className="tile-sub"> /h</span></div>
              : <div className="tile-val muted">–</div>}
            <div className="tile-sub">{cur ? `${cur.name} · ${clock(seconds(cur, now))}` : "Start a session below"}</div>
          </div>
        </div>
      )}

      {connected && <SideList page="wealth" label="Stash worth parts" part={part} onPick={pick}
        parts={WEALTH_PARTS.map((x) => x.key === "sell" ? { ...x, badge: v.missed.length || undefined } : x.key === "keep" || x.key === "convert" ? { ...x, hide: poe2 } : x)}>
      {part === "worth" && (
        <div className="card">
          <div className="row-between">
            <h2>{v.active ? `${v.active} is worth` : "Your stash is worth"}</h2>
            <button className="link small" onClick={() => setShowSetup(!showSetup)}>{v.account} · {v.league}</button>
          </div>
          <Profiles v={v} setV={setV} setErr={setErr} busy={!!busy} />
          {last ? (
            <div className="w-total">
              <div className="muted small">Scanned {new Date(last.time * 1000).toLocaleString()} · counts what poe.ninja prices (currency, uniques, cards, maps, fragments, gems…; not cards hardly anyone trades)
                {(v.rares ?? 0) === 0 || v.count_rares === false ? ", not rares"
                  : `, plus ${v.rares_priced ?? 0} of your ${v.rares} rares priced on the trade site`}.</div>
            </div>
          ) : <p className="muted">Scan your stash to see what it's worth.</p>}
          <div className="row">
            <button className="primary" disabled={!!busy} onClick={scan}>{busy === "scan" ? <><Spinner /> Scanning…</> : v.active ? `Scan ${v.active}` : "Scan whole stash"}</button>
            {progress && busy === "scan" && <span className="muted small">Tab {progress[0]} of {progress[1]} {progress[2] && `· ${progress[2]}`}</span>}
            {!busy && <label className="small muted" title="After the scan, look up the rares that don't have a recent trade price (about 10 a minute)">
              <input type="checkbox" checked={autoRares} onChange={(e) => setAutoRares(e.target.checked)} /> also price new rares</label>}
          </div>
          {(v.rares ?? 0) > 0 && (
            <div className="row">
              <button disabled={!!busy || (v.rares_todo ?? 0) === 0} onClick={() => run("rares", "wealth_price_rares")}
                title="Searches the trade site for each rare, like Ctrl+D does, and counts the going price">
                {busy === "rares" ? <><Spinner /> Pricing rares…</> : (v.rares_todo ?? 0) === 0 ? "Rares priced"
                  : `Price ${Math.min(40, v.rares_todo ?? 0)} rare${(v.rares_todo ?? 0) === 1 ? "" : "s"}`}</button>
              {busy === "rares" && progress
                ? <span className="muted small">{Math.min(progress[0] + 1, progress[1])} of {progress[1]} {progress[2] && `· ${progress[2]}`}</span>
                : <span className="muted small">{v.rares_priced ?? 0} of {v.rares} rares priced{(v.rares_todo ?? 0) > 40 ? " · 40 at a time" : ""}.
                  About 10 a minute (the trade site's limit); your own Ctrl+D checks still go first.</span>}
            </div>
          )}
          {(v.rares ?? 0) > 0 && (
            <label className="row small" title="Rare prices are rough guesses from similar items for sale. Unticked, they stay out of your worth, tabs and earnings, but still show in Worth selling and Find in stash.">
              <input type="checkbox" checked={v.count_rares ?? true} disabled={!!busy}
                onChange={(e) => invoke<WealthView>("wealth_count_rares", { count: e.target.checked }).then(setV).catch((x) => setErr(friendly(x)))} />
              Count rares in my worth</label>
          )}
          <label className="row small" title="Adds your guild stash tabs to the tab list, marked Guild ·. Scans, profiles and earnings can then include them. Off by default: guild items are not always yours.">
            <input type="checkbox" checked={v.guild ?? false} disabled={!!busy || guildBusy}
              onChange={(e) => { setGuildBusy(true); setErr("");
                invoke<WealthView>("wealth_guild", { on: e.target.checked }).then(setV).catch((x) => setErr(friendly(x))).finally(() => setGuildBusy(false)); }} />
            {guildBusy ? "Reading your guild stash…" : "Include my guild stash"}</label>
          {busy === "rares" && progress && <div className="w-bar"><div style={{ width: `${(progress[0] / Math.max(1, progress[1])) * 100}%` }} /></div>}
          {busy === "scan" && progress && <div className="w-bar"><div style={{ width: `${(progress[0] / Math.max(1, progress[1])) * 100}%` }} /></div>}
          <p className="muted small">pathofexile.com only allows so many requests a minute, so a big stash takes a few minutes. The app waits its turn.</p>
          <History snaps={mine} divine={v.divine} />
        </div>
      )}

      {part === "find" && <FindInStash divine={v.divine} scanned={last?.time ?? 0} />}

      {part === "find" && last && last.tabs.length > 0 && <ByTab tabs={last.tabs} items={v.last_items ?? []} divine={v.divine} />}

      {part === "sell" && (
        <div className="card">
          <h2>Worth selling ({v.missed.length})</h2>
          <p className="muted small">Items from your last scan worth at least
            <input className="num w-min" type="number" min={0} value={+inSmall(v.min).toFixed(2)} onChange={(e) => prefs({ min: +e.target.value / sm.per })} /> {sm.id}
            that don't have a price note yet. Scan again after changing this.</p>
          {v.missed.length > 0 && <HighlightInStash names={v.missed.map((m) => m.name)} />}
          {v.missed.length === 0 ? <p className="muted small">{last ? "Nothing unlisted above that value." : "Scan your stash first."}</p> : (
            <table className="w-table w-missed"><tbody>
              {v.missed.map((m, i) => (
                <tr key={i}>
                  <td>{m.icon && <img src={m.icon} alt="" width={24} height={24} />}</td>
                  <td>{m.name}{m.stack > 1 ? ` ×${m.stack}` : ""}{(m.places ?? 1) > 1 && <span className="muted small"> in {m.places} places</span>}
                    {m.rare && <RareTag />}
                    {m.stack > 1 && <div className="muted small">{moneyText(m.value / m.stack, null)} each</div>}</td>
                  <td className="muted small">{m.tab}{(m.places ?? 1) === 1 ? ` · ${m.x + 1},${m.y + 1}` : ""}</td>
                  <td><Worth c={m.value} divine={v.divine} /></td>
                </tr>
              ))}
            </tbody></table>
          )}
        </div>
      )}

      {part === "sell" && (v.reprice?.length ?? 0) > 0 && <RepriceCard list={v.reprice!} divine={v.divine} />}
      {part === "sell" && (v.cards?.length ?? 0) > 0 && <CardSets list={v.cards!} divine={v.divine} />}
      {part === "alerts" && <PriceAlerts divine={v.divine} />}
      {part === "convert" && !poe2 && <Convert poe2={false} />}
      {part === "keep" && !poe2 && <KeepSpend poe2={false} items={v.last_items ?? []} divine={v.divine} keep={keep} setKeep={setKeep} />}

      {part === "earn" && (
        <div className="card">
          <h2>Earnings per strategy</h2>
          <p className="muted small">Pick the tabs your loot goes into. Start a session named after what you're running.
            The app checks those tabs every {v.minutes} minutes and shows your chaos and divines per hour in a small overlay.
            Sell or move loot out of those tabs only after you stop, or it counts as a loss.</p>
          <div className="w-tabpick">
            {v.tabs.map((t) => (
              <label key={t.index} className={`w-tabchip ${v.tracked.includes(t.index) ? "on" : ""}`} style={{ borderColor: t.colour }}>
                <input type="checkbox" checked={v.tracked.includes(t.index)}
                  onChange={() => prefs({ tracked: v.tracked.includes(t.index) ? v.tracked.filter((x) => x !== t.index) : [...v.tracked, t.index] })} />
                {t.name || `Tab ${t.index + 1}`}
              </label>
            ))}
          </div>
          <div className="row">
            <span className="muted small">Check every</span>
            <input className="num" type="number" min={1} max={60} value={v.minutes} onChange={(e) => prefs({ minutes: +e.target.value })} />
            <span className="muted small">minutes</span>
          </div>

          {cur ? (
            <div className="w-session">
              <div className="row-between"><b>{cur.name}</b><span className="muted small">{cur.paused_at ? "Paused" : "Running"} · {clock(seconds(cur, now))}</span></div>
              <div className="w-session-nums">
                <div><span className="muted small">Made so far</span><Worth c={cur.last_value - cur.start_value} divine={v.divine} big /></div>
                <div><span className="muted small">Per hour</span><Worth c={perHour(cur, now)} divine={v.divine} big /></div>
              </div>
              <div className="row">
                <button onClick={() => run("check", "session_check")} disabled={!!busy}>{busy === "check" ? "Checking…" : "Check now"}</button>
                <button onClick={() => invoke<WealthView>("session_pause", { pause: !cur.paused_at }).then(setV)}>{cur.paused_at ? "Resume" : "Pause"}</button>
                <button onClick={() => invoke("earnings_overlay", { show: true })}>Show overlay</button>
                <button className="danger" disabled={!!busy} onClick={() => run("stop", "session_stop")}>{busy === "stop" ? "Stopping…" : "Stop & save"}</button>
              </div>
            </div>
          ) : (
            <div className="row">
              <input className="text" list="w-names" value={name} placeholder="Strategy name, e.g. Strand alch & go" onChange={(e) => setName(e.target.value)} />
              <datalist id="w-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
              <button className="primary" disabled={!!busy || v.tracked.length === 0} onClick={() => run("start", "session_start", { name })}>
                {busy === "start" ? "Starting…" : "Start session"}</button>
            </div>
          )}

          {v.strategies.length > 0 && (
            <>
              <h3>Best strategies</h3>
              <table className="w-table"><thead><tr><th>Strategy</th><th>Sessions</th><th>Hours</th><th>Per hour</th></tr></thead><tbody>
                {v.strategies.map(([n, count, hours, ph]) => (
                  <tr key={n}><td>{n}</td><td>{count}</td><td>{hours.toFixed(1)}</td><td><Worth c={ph} divine={v.divine} /></td></tr>
                ))}
              </tbody></table>
            </>
          )}
          {v.sessions.length > 0 && (
            <details className="w-tabs"><summary className="small">Past sessions ({v.sessions.length})</summary>
              <table className="w-table"><tbody>
                {[...v.sessions].reverse().map((s) => (
                  <tr key={s.start}><td>{s.name}</td><td className="muted small">{new Date(s.start * 1000).toLocaleString()} · {clock(seconds(s, now))}</td>
                    <td><Worth c={s.last_value - s.start_value} divine={v.divine} /></td><td><Worth c={perHour(s, now)} divine={v.divine} />/h</td>
                    <td><button className="link small" title="Delete this session" onClick={() => invoke<WealthView>("session_delete", { start: s.start }).then(setV)}>×</button></td></tr>
                ))}
              </tbody></table>
            </details>
          )}
        </div>
      )}
      </SideList>}
      {!connected && <PriceAlerts divine={v.divine} />}
    </>
  );
}

/** Stash worth in parts (28 Nov 2026, same side list as Atlas and Game windows); the four number tiles stay on top. */
const WEALTH_PARTS: Part[] = [
  { key: "worth", name: "Worth", icon: "M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3" },
  { key: "find", name: "Find and tabs", icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5" },
  { key: "keep", name: "Keep or spend", icon: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" },
  { key: "sell", name: "To sell", icon: "M20 12l-8 8-9-9V3h8zM7.5 7.5h.01" },
  { key: "convert", name: "Convert", icon: "M4 8h13l-3-3M20 16H7l3 3" },
  { key: "earn", name: "Earnings", icon: "M4 19V5M4 19h16M8 15l4-4 3 3 5-6" },
  { key: "alerts", name: "Price alerts", icon: "M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4" },
];

/** Lights these items up in the game's stash: types a search of their names into the stash search box (it's also
 *  copied). The game's box holds 250 characters, so a long list starts with the most valuable ones. */
export function HighlightInStash({ names }: { names: string[] }) {
  const [note, setNote] = useState("");
  const go = (typeIt: boolean) => {
    setNote("");
    invoke<[string, number]>("stash_highlight", { names, typeIt })
      .then(([, n]) => setNote(`${typeIt ? "Typed in game" : "Copied"}: ${n} of ${new Set(names).size} item names fit${n < new Set(names).size ? " (the game allows 250 characters)" : ""}.`))
      .catch((e) => setNote(friendly(e)));
  };
  return (
    <div className="row">
      <button onClick={() => go(true)} title="Open your stash in game first. Puts the search in with Ctrl+F.">Highlight in stash</button>
      <button className="link" onClick={() => go(false)}>Just copy the search</button>
      {note && <span className="muted small">{note}</span>}
    </div>
  );
}

/** Listed items priced well off poe.ninja: underpriced first (money left on the table). */
function RepriceCard({ list, divine }: { list: Reprice[]; divine: number | null }) {
  const [all, setAll] = useState(false);
  return (
    <div className="card">
      <h2>Check your prices ({list.length})</h2>
      <p className="muted small">Things you've listed for much less (under 70%) or much more (over 150%) than poe.ninja says they're worth, from your last scan.</p>
      <table className="w-table"><tbody>
        {(all ? list : list.slice(0, 8)).map((r, i) => (
          <tr key={i}>
            <td>{r.name}<div className="muted small">{r.tab} · {r.x + 1},{r.y + 1} · your note “{r.note}”</div></td>
            <td className={r.high ? "muted" : "w-low"}>{r.high ? "Priced high" : "Underpriced"}</td>
            <td className="small">you ask <Worth c={r.asking} divine={divine} /><br />worth <Worth c={r.worth} divine={divine} /></td>
          </tr>
        ))}
      </tbody></table>
      {list.length > 8 && <button className="link small" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${list.length}`}</button>}
    </div>
  );
}

/** Divination cards you hold, nearest a full set first. */
function CardSets({ list, divine }: { list: CardSet[]; divine: number | null }) {
  const [all, setAll] = useState(false);
  return (
    <div className="card">
      <h2>Divination cards</h2>
      <p className="muted small">How close you are to each full set (all tabs together), and what one card sells for. Full sets can be turned in to Navali or Tane.</p>
      <table className="w-table"><tbody>
        {(all ? list : list.slice(0, 10)).map((c) => (
          <tr key={c.name}>
            <td>{c.icon && <img src={c.icon} alt="" width={24} height={24} />}</td>
            <td>{c.name}<div className="w-setbar"><span style={{ width: `${Math.min(100, (c.have / c.set) * 100)}%` }} /></div></td>
            <td className={c.have >= c.set ? "w-full" : "muted small"}>{c.have >= c.set ? `Full set${c.have >= c.set * 2 ? ` ×${Math.floor(c.have / c.set)}` : ""}` : `${c.have}/${c.set}`}</td>
            <td className="small"><Worth c={c.each} divine={divine} /> each</td>
          </tr>
        ))}
      </tbody></table>
      {list.length > 10 && <button className="link small" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${list.length}`}</button>}
    </div>
  );
}

/** "Tell me when Mageblood drops under 150 divines": checked against poe.ninja every hour; the alert pops up over the game. */
function PriceAlerts({ divine }: { divine: number | null }) {
  const [list, setList] = useState<Alert[] | null>(null);
  useEffect(() => { invoke<Alert[]>("alerts_get").then((x) => setList(x ?? [])).catch(() => setList([])); }, []);
  if (!list) return <div className="card"><h2>Price alerts</h2><p className="muted small">Loading…</p></div>;
  const save = (l: Alert[]) => { setList(l); invoke<Alert[]>("alerts_save", { list: l }).then((x) => { if (x.length === l.length) setList(x); }).catch(() => {}); };
  const edit = (i: number, p: Partial<Alert>) => save(list.map((a, j) => j === i ? { ...a, ...p } : a));
  return (
    <div className="card">
      <h2>Price alerts</h2>
      <p className="muted small">Type the item's name as poe.ninja has it (a unique's name, a currency, a card). Checked every hour; when it crosses your line it pops up over the game, once.</p>
      {list.map((a, i) => (
        <div key={i} className="row">
          <input className="text" style={{ margin: 0, flex: 2 }} value={a.name} placeholder="Mageblood" onChange={(e) => setList(list.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} onBlur={() => save(list)} />
          <select value={a.when} onChange={(e) => edit(i, { when: e.target.value as Alert["when"] })}><option value="below">drops below</option><option value="above">goes above</option></select>
          <input className="num" type="number" min={0} value={a.value || ""} style={{ width: 80 }} onChange={(e) => setList(list.map((x, j) => j === i ? { ...x, value: +e.target.value } : x))} onBlur={() => save(list)} />
          <select value={a.unit} onChange={(e) => edit(i, { unit: e.target.value as Alert["unit"] })}><option value="chaos">chaos</option><option value="divine">divines</option></select>
          {a.last != null && <span className="muted small">now <Worth c={a.last} divine={divine} /></span>}
          <button className="link" title="Remove" onClick={() => save(list.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button onClick={() => setList([...list, { name: "", when: "below", value: 0, unit: "divine", last: null, fired: null }])}>Add an alert</button>
    </div>
  );
}
