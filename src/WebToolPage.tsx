import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState } from "react";
import { friendly } from "./errors";
import { addGuideFromPage, loadGuides } from "./GuideView";
import type { WebTool } from "./webTools";
import "./web-tools.css";

/** Each call to the window gets a newer number, so a late "hide" can't undo a newer "show". */
let seq = Date.now();
const next = () => ++seq;

type Ext = { dir: string; name: string; version: string; description: string; on: boolean; id: string | null; error: string | null; store: string | null };

/** A web tool's page (11 Dec 2026): Back, Forward, Reload, Home, Open in browser, who makes it, and the area the
 *  site's own window sits over (see webtools.rs: the site can't be put in the page itself). `covered`: something of
 *  ours is over the page (Search), so the site steps aside until it closes. `game`: the trade site follows it. */
export default function WebToolPage({ tool, covered, game }: { tool: WebTool; covered: boolean; game: string | null }) {
  const area = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [exts, setExts] = useState(false);
  const [added, setAdded] = useState("");
  const [adding, setAdding] = useState(false);
  const addGuide = async () => {
    setAdding(true); setError(""); setAdded("");
    try { const g = await addGuideFromPage(); setAdded(`Added “${g.title}” to My build: ${g.stages.length} stage${g.stages.length === 1 ? "" : "s"}, ${g.rewards.length} quest rewards.`); }
    catch (e) { setError(friendly(e)); } finally { setAdding(false); }
  };
  const hidden = covered || exts;

  // "Send to Solved Exile" in My build copies the build and comes here (12 Dec 2026): say where to paste it.
  const W = window as unknown as { __seNote?: boolean | null };
  const [seNote, setSeNote] = useState<boolean | null>(tool.id === "solvedexile" && W.__seNote != null ? W.__seNote : null);
  useEffect(() => {
    if (tool.id !== "solvedexile") return;
    W.__seNote = null;
    const f = (e: Event) => { setSeNote(!!(e as CustomEvent).detail); W.__seNote = null; };
    window.addEventListener("se-note", f);
    return () => window.removeEventListener("se-note", f);
  }, [tool.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mobalytics opens on the guide of the build he follows (My build > Build guides), for the game he's in (11 Dec 2026).
  const [guide, setGuide] = useState<{ url: string; title: string } | null | undefined>(tool.id === "mobalytics" ? undefined : null);
  useEffect(() => {
    if (tool.id !== "mobalytics") return;
    const load = () => loadGuides().then((s) => {
      const mine = s.list.filter((g) => g.game === game);
      const g = mine.find((g) => g.url === s.active) ?? mine[0];
      setGuide(g ? { url: g.url, title: g.title } : null);
    });
    load();
    const un = listen("guides-changed", load);
    return () => { un.then((f) => f()); };
  }, [tool.id, game]);
  const start = guide?.url ?? null;

  // The trade site's sign-in box doesn't have his saved password (it keeps its own storage), so on its sign-in page
  // the bar offers Lodestone's own login window, which does; its login is then copied in (11 Dec 2026).
  const [loginPage, setLoginPage] = useState(false);
  const [signing, setSigning] = useState(false);
  useEffect(() => {
    if (tool.id !== "trade") return;
    const a = listen<boolean>("webtool-trade-login", (e) => setLoginPage(e.payload));
    const b = listen<{ ok: boolean; error: string | null }>("poe-login", (e) => {
      setSigning(false);
      if (e.payload.ok) invoke("webtool_relogin").then(() => setLoginPage(false)).catch((x) => setError(friendly(x)));
      else if (e.payload.error) setError(e.payload.error);
    });
    return () => { a.then((f) => f()); b.then((f) => f()); };
  }, [tool.id]);
  const signIn = () => { setSigning(true); setError(""); invoke("poe_login").catch((e) => { setSigning(false); setError(friendly(e)); }); };

  const ready = tool.id !== "mobalytics" || guide !== undefined;

  useEffect(() => {
    if (hidden) { invoke("webtool_hide", { seq: next() }).catch(() => {}); return; }
    if (!ready) return; // Mobalytics waits to know his guide, so it opens there
    let last = "";
    // Measured often: the page slides in, bars come and go above it, the window resizes.
    const measure = () => {
      const el = area.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const h = Math.max(0, window.innerHeight - r.top - 14);
      el.style.height = `${h}px`;
      const a = { x: r.left, y: r.top, w: r.width, h };
      const key = [a.x, a.y, a.w, a.h].map(Math.round).join(",");
      if (key === last) return;
      last = key;
      invoke("webtool_show", { id: tool.id, area: a, seq: next(), start }).catch((e) => setError(friendly(e)));
    };
    measure();
    const t = window.setInterval(measure, 150);
    window.addEventListener("resize", measure);
    return () => {
      clearInterval(t);
      window.removeEventListener("resize", measure);
      invoke("webtool_hide", { seq: next() }).catch(() => {});
    };
  }, [tool.id, hidden, game, start, ready]);

  const nav = (what: string) => invoke("webtool_nav", { id: tool.id, what }).catch((e) => setError(friendly(e)));
  const outside = async () => {
    try { await invoke("open_url", { url: await invoke<string>("webtool_url", { id: tool.id }) }); }
    catch (e) { setError(friendly(e)); }
  };

  return (
    <div className="webtool">
      <div className="webtool-bar">
        <button title="Back" disabled={exts} onClick={() => nav("back")}>←</button>
        <button title="Forward" disabled={exts} onClick={() => nav("forward")}>→</button>
        <button title="Reload the page" disabled={exts} onClick={() => nav("reload")}>⟳</button>
        <button title={`Back to ${tool.name}'s start page`} disabled={exts} onClick={() => nav("home")}>Home</button>
        <span className="webtool-fan muted small">{tool.by}</span>
        {guide && <button className="small" disabled={exts} onClick={() => invoke("webtool_go", { id: tool.id, url: guide.url }).catch((e) => setError(friendly(e)))}
          title={`Open ${guide.title}, the guide in My build`}>Your guide</button>}
        {tool.id === "mobalytics" && <button className="primary small" disabled={adding} onClick={addGuide} title="Bring the build guide open here into My build">{adding ? "Reading…" : "Add this guide to My build"}</button>}
        {tool.extensions && (
          <button className={exts ? "on" : ""} onClick={() => setExts(!exts)} title="Add trade extensions, switch them off or remove them">
            {exts ? `Back to the ${tool.name.toLowerCase()}` : "Extensions"}
          </button>
        )}
        <button className="link small" onClick={outside} title="Open this page in your normal web browser">Open in browser ↗</button>
      </div>
      {error && <div className="error small">{error}</div>}
      {seNote !== null && (
        <div className="note small"><b>Your build is copied.</b> Click the <b>build name</b> at the top left of Solved Exile, pick <b>Import</b>,
          open <b>Paste a build</b>, press <b>Ctrl+V</b>, then <b>Import as new build</b>.
          {seNote && " Each stage of the guide is its own loadout there (next to the level). Gem levels are a guess, and gear only has the mods the guide names."}
          {" "}<button className="link small" onClick={() => setSeNote(null)}>Got it</button></div>
      )}
      {loginPage && !exts && (
        <div className="note small">Password not filling in? <button className="primary small" disabled={signing} onClick={signIn}>{signing ? "Waiting for you to sign in…" : "Sign in with your saved login"}</button> opens Lodestone's own pathofexile.com sign-in, which remembers your password. Once you're in, the trade site opens signed in.</div>
      )}
      {tool.id === "mobalytics" && guide === null && !added && (
        <div className="note small">Open the guide of the build you follow and press <b>Add this guide to My build</b>. From then on Mobalytics opens on it, and its stages show in My build and on F8.</div>
      )}
      {added && <div className="note small">{added} <button className="link small" onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "build" }))}>Open My build</button></div>}
      {exts ? <Extensions /> : (
        <div ref={area} className="webtool-area">
          <span className="muted small">Loading {tool.name}…</span>
        </div>
      )}
    </div>
  );
}

/** Trade extensions: add from a Chrome Web Store link, a .zip/.crx file or a folder; switch off; remove. */
function Extensions() {
  const [list, setList] = useState<Ext[]>([]);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => invoke<Ext[]>("webtool_ext_list").then(setList).catch(() => {});
  useEffect(() => {
    load();
    const un = listen("webtool-extensions", load);
    return () => { un.then((f) => f()); };
  }, []);

  const run = async (what: () => Promise<Ext>) => {
    setBusy(true); setMsg(null);
    try { const e = await what(); setMsg({ ok: true, text: `Added ${e.name}. It runs on the trade site from now on.` }); setLink(""); }
    catch (e) { setMsg({ ok: false, text: friendly(e) }); }
    setBusy(false);
    load();
  };
  const fromFile = async () => {
    const p = await open({ multiple: false, filters: [{ name: "Chrome extension", extensions: ["crx", "zip"] }] });
    if (typeof p === "string") run(() => invoke<Ext>("webtool_ext_add_file", { path: p }));
  };
  const fromFolder = async () => {
    const p = await open({ directory: true, multiple: false });
    if (typeof p === "string") run(() => invoke<Ext>("webtool_ext_add_folder", { path: p }));
  };

  return (
    <div className="webtool-exts">
      <div className="card">
        <h3>Trade extensions</h3>
        <p className="muted small">
          Chrome extensions that change how the trade site looks or works, running inside Lodestone's trade page.
          Lodestone can't use your Chrome's extensions or your Google account: add each one here.
        </p>
        <label className="small">Chrome Web Store link</label>
        <div className="row">
          <input className="text webtool-link" placeholder="https://chromewebstore.google.com/detail/…" value={link}
            onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && link.trim()) run(() => invoke<Ext>("webtool_ext_add_store", { link })); }} />
          <button className="primary" disabled={busy || !link.trim()} onClick={() => run(() => invoke<Ext>("webtool_ext_add_store", { link }))}>
            {busy ? "Adding…" : "Add"}
          </button>
        </div>
        <div className="row small">
          <span className="muted">Or from your PC:</span>
          <button className="link small" disabled={busy} onClick={fromFile}>a .crx or .zip file</button>
          <button className="link small" disabled={busy} onClick={fromFolder}>an unpacked folder</button>
        </div>
        {msg && <div className={msg.ok ? "note" : "error"}>{msg.text}</div>}
        <p className="muted small webtool-rules">
          Only add extensions that change what the page shows. Ones that send whispers or buy for you break GGG's
          rules. There's no extensions toolbar here, so an extension's own pop-up or settings page can't be opened:
          ones that work on the page itself work best.
        </p>
      </div>
      <div className="card">
        <h3>Added ({list.length})</h3>
        {list.length === 0 && <p className="muted small">None yet.</p>}
        {list.map((e) => (
          <div key={e.dir} className="webtool-ext">
            <label className="webtool-ext-on" title={e.on ? "Switch it off" : "Switch it on"}>
              <input type="checkbox" checked={e.on} onChange={(x) => invoke("webtool_ext_set", { dir: e.dir, on: x.target.checked }).then(load)} />
            </label>
            <div className="webtool-ext-text">
              <div>{e.name} <span className="muted small">{e.version}</span></div>
              {e.description && <div className="muted small">{e.description}</div>}
              {e.on && e.error && <div className="error small">{e.error}</div>}
            </div>
            <button className="link small" onClick={() => invoke("webtool_ext_remove", { dir: e.dir }).then(load)}>Remove</button>
          </div>
        ))}
      </div>
    </div>
  );
}
