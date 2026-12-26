import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { friendly } from "./errors";
import { addGuideFromPage, loadGuides } from "./GuideView";
import { useIcons } from "./icons";
import type { WebTool } from "./webTools";
import { addToWishlist, useTradeTabs, type TradeTabsState } from "./TradeWish";
import TradeSide from "./TradeSide";
import type { Kind, WishItem } from "./wishlistGuides";
import { allItems, KIND_CLASS, levelPhases, START_POE1, START_POE2, type SavedList } from "./Wishlist";
import { plainName } from "./resellStore";
import { tabKind } from "./tabKind";
import { ItemPic } from "./ItemPic";
import { usePersist } from "./usePersist";
import "./web-tools.css";

/** Each call to the window gets a newer number, so a late "hide" can't undo a newer "show". */
let seq = 0;
const next = () => (seq = Math.max(seq + 1, Date.now()));
// No site page is open: a site's window still showing would sit over every page with nothing to hide it. As the main window
// (re)loads (25 Dec 2026), and each time you come back to it or click in it: minimised with the trade page open, Windows
// puts that window back by itself, also when the page behind it had gone to Home meanwhile, and clicking Home again did
// nothing (26 Dec 2026).
const clear = () => { if (!document.querySelector(".webtool-area")) invoke("webtool_hide", { seq: next() }).catch(() => {}); };
try {
  const W = window as unknown as { __webtoolClear?: boolean };
  if (getCurrentWindow().label === "main") {
    clear();
    if (!W.__webtoolClear) { window.addEventListener("focus", clear); window.addEventListener("pointerdown", clear); document.addEventListener("visibilitychange", clear); }
    W.__webtoolClear = true;
  }
} catch { /* the preview has no window */ }

/** The trade page's tabs (19 Dec 2026, his pick A of mockups/buy-tabs.html: "tabs like a browser, then we can open and
 *  close as many as we like"). Every Buy link opens one; each tab is its own window of the trade site's browser
 *  (webtools.rs), so they share the login and extensions. Middle-click closes, like a browser. */
function TradeTabs({ t, poe2 }: { t: TradeTabsState | null; poe2: boolean }) {
  const icons = useIcons();
  // What each wishlist item is, for the names' colours. Read again when the tabs change.
  const wishes = useMemo(() => {
    const m = new Map<string, Kind>(), pics = new Map<string, string>();
    try {
      const lists = JSON.parse(localStorage.getItem(`wishlists${poe2 ? ".poe2" : ""}`) ?? "null") as SavedList[] | null ?? (poe2 ? START_POE2 : START_POE1);
      for (const l of lists) for (const it of allItems(levelPhases(l, null))) if (!it.md) {
        const nm = plainName(it.name, it.kind).toLowerCase();
        m.set(nm, it.kind);
        if (it.icon) pics.set(nm, it.icon); // a rare's tab: its base's picture
      }
    } catch { /* no colours */ }
    return { m, pics };
  }, [poe2, t]);
  if (!t) return null;
  const close = (key: number) => invoke("webtool_tab_close", { key }).catch(() => {});
  return (
    <div className="webtool-tabs" role="tablist">
      {t.tabs.map((x) => {
        const kind = x.key === 0 ? null : tabKind(x.title, x.icon, wishes.m, icons[x.title]);
        return (
        <div key={x.key} role="tab" aria-selected={x.key === t.active} className={`webtool-tab ${x.key === 0 ? "site" : ""} ${x.key === t.active ? "on" : ""}`} title={x.title}
          onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); close(x.key); } }}
          onClick={() => { if (x.key !== t.active) invoke("webtool_tab_select", { key: x.key }).catch(() => {}); }}>
          {x.key !== 0 && <ItemPic src={x.icon} name={x.title} base={wishes.pics.get(x.title.toLowerCase()) ?? x.title} size={38} />}
          <span className={`webtool-tab-name ${kind ? KIND_CLASS[kind] : ""}`}>{x.title}</span>
          <button className="webtool-tab-x" title="Close this tab" aria-label={`Close ${x.title}`} onClick={(e) => { e.stopPropagation(); close(x.key); }}>×</button>
        </div>);
      })}
      <button className="webtool-tab-new" title="A new tab on the trade site" aria-label="New tab" onClick={() => invoke("webtool_tab_new").catch(() => {})}>+</button>
    </div>
  );
}

/** A yes/no setting as two buttons in the bar (both on by default). */
function SettingSeg({ field, label, yes, no, title }: { field: "trade_links_here" | "trade_vs"; label: string; yes: string; no: string; title: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => { invoke<Record<string, unknown>>("get_settings").then((s) => setOn((s[field] as boolean | undefined) ?? true)).catch(() => {}); }, [field]);
  if (on === null) return null;
  const set = async (v: boolean) => {
    setOn(v);
    const s = await invoke<Record<string, unknown>>("get_settings");
    await invoke("save_settings", { settings: { ...s, [field]: v } }).catch(() => {});
  };
  return (
    <span className="webtool-links" title={title}>
      <span className="muted small">{label}</span>
      <span className="seg">
        <button className={on ? "on" : ""} onClick={() => set(true)}>{yes}</button>
        <button className={on ? "" : "on"} onClick={() => set(false)}>{no}</button>
      </span>
    </span>
  );
}

type GearView = { source: "worn" | "pob" | "build" | ""; who: string; at: number | null; poe2: boolean };

const agoWords = (secs: number) => {
  const m = Math.max(0, Math.round((Date.now() / 1000 - secs) / 60));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** Where "Each listing vs My gear" gets your gear (trade_helper.rs), as a link in the trade page's bar. */
function GearLabel({ game, rev, onClick }: { game: string | null; rev: number; onClick: () => void }) {
  const [v, setV] = useState<GearView | null>(null);
  useEffect(() => { invoke<GearView>("trade_gear").then(setV).catch(() => {}); }, [game, rev]);
  if (!v) return null;
  const label = v.source === "" ? "Your gear: not known yet"
    : v.source === "build" ? "Your build's gear (My build)"
    : v.source === "pob" ? `Your gear: from Path of Building${v.at ? `, ${agoWords(v.at)}` : ""}`
    : `Your gear${v.at ? `, ${agoWords(v.at)}` : ""}`;
  return (
    <button className={`link small ${v.source === "" ? "webtool-gear-none" : ""}`} onClick={onClick}
      title={(v.who || "Lodestone doesn't know what you wear yet.") + "\n\nClick to paste your character's Path of Building code."}>{label}</button>
  );
}

/** Under the bar: paste your character from Path of Building. pathofexile.com has no PoE 2 characters, so in PoE 2
 *  this is how the trade page learns what you wear. */
function GearPaste({ poe2, onDone }: { poe2: boolean; onDone: (saved: boolean) => void }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const save = async () => {
    try { await invoke<GearView>("trade_gear_paste", { code }); onDone(true); }
    catch (e) { setErr(String(e)); }
  };
  return (
    <div className="note small webtool-gear-paste">
      <span>In <b>Path of Building</b>{poe2 ? " for PoE 2" : ""}: Import/Export Build, import your character from your account, then <b>Copy</b>, and paste it here.</span>
      <input className="text" placeholder="Paste your character's Path of Building code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus
        onKeyDown={(e) => { if (e.key === "Enter" && code.trim()) save(); if (e.key === "Escape") onDone(false); }} />
      <button className="small primary" disabled={!code.trim()} onClick={save}>Use this gear</button>
      <button className="link small" onClick={() => onDone(false)}>Cancel</button>
      {err && <span className="error small">{err}</span>}
    </div>
  );
}

type Ext = { dir: string; name: string; version: string; description: string; on: boolean; id: string | null; error: string | null; store: string | null };

/** A web tool's page (11 Dec 2026): Back, Forward, Reload, Home, Open in browser, who makes it, and the area the
 *  site's own window sits over (see webtools.rs: the site can't be put in the page itself). `covered`: something of
 *  ours is over the page (Search), so the site steps aside until it closes. `game`: the trade site follows it.
 *  19 Dec 2026: the page has no title block any more ("use the whole screen minus our headers"): `pin` sits in the bar. */
export default function WebToolPage({ tool, covered, game, pin }: { tool: WebTool; covered: boolean; game: string | null; pin?: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const split = useRef<HTMLDivElement>(null);
  const tabs = useTradeTabs(tool.id === "trade");
  // The wishlist down the side of the trade page (19 Dec, his pick A); the ★ button folds it away.
  const [wishOn, setWishOn] = usePersist("trade.wishlist", true);
  const [error, setError] = useState("");
  const [exts, setExts] = useState(false);
  const [gearOpen, setGearOpen] = useState(false);
  const [gearRev, setGearRev] = useState(0);
  const [optsOpen, setOptsOpen] = usePersist("trade.options", false);
  // "+ Wishlist" on a trade listing (trade_helper.js -> trade_helper.rs): the wishlist column takes it when it's
  // open (it holds the lists), otherwise it goes straight into the saved list.
  useEffect(() => {
    if (tool.id !== "trade") return;
    const un = listen<{ poe2: boolean; item: WishItem }>("trade-wish-add", (e) => {
      const detail = { ...e.payload, handled: false };
      window.dispatchEvent(new CustomEvent("trade-wish-add", { detail }));
      if (!detail.handled) addToWishlist(detail.poe2, detail.item);
    });
    return () => { un.then((f) => f()).catch(() => {}); };
  }, [tool.id]);
  const [added, setAdded] = useState("");
  const [adding, setAdding] = useState(false);
  const addGuide = async () => {
    setAdding(true); setError(""); setAdded("");
    try { const g = await addGuideFromPage(); setAdded(`Added “${g.title}” to My build: ${g.stages.length} stage${g.stages.length === 1 ? "" : "s"}, ${g.rewards.length} quest rewards.`); }
    catch (e) { setError(friendly(e)); } finally { setAdding(false); }
  };
  const hidden = covered || exts;
  const wishTool = tool.id === "trade" && (game === "Poe1" || game === "Poe2");
  const wishShown = wishTool && wishOn && !exts;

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
  const [loginPage, setLoginPage] = useState<"poe1" | "poe2" | "refused" | null>(null);
  const [signing, setSigning] = useState(false);
  const loginFailed = useRef(false);
  useEffect(() => {
    if (tool.id !== "trade") return;
    const a = listen<"poe1" | "poe2" | "refused" | null>("webtool-trade-login", (e) => {
      setLoginPage(e.payload);
      if (!e.payload && loginFailed.current) { loginFailed.current = false; setError(""); } // signed in after all
    });
    const b = listen<{ ok: boolean; error: string | null }>("poe-login", (e) => {
      setSigning(false);
      if (e.payload.ok) invoke("webtool_relogin").then(() => setLoginPage(null)).catch((x) => { loginFailed.current = true; setError(friendly(x)); });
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
      const el = area.current, sp = split.current;
      if (!el || !sp) return;
      // The row (side list, tabs and site) fills the window below the bars; the site takes what's left of it. Whole
      // pixels, from the window's real inside height, and back at the top if the window was ever scrolled (it can't be
      // now: see eclipse.css), so the site stays exactly over its place.
      if (window.scrollY) window.scrollTo(0, 0);
      sp.style.height = `${Math.max(220, Math.floor(document.documentElement.clientHeight - sp.getBoundingClientRect().top - 10))}px`;
      const r = el.getBoundingClientRect();
      const a = { x: r.left, y: r.top, w: r.width, h: r.height };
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
    try { await invoke("open_in_browser", { url: await invoke<string>("webtool_url", { id: tool.id }) }); }
    catch (e) { setError(friendly(e)); }
  };

  // The trade page's bar holds its tabs; what's rarely changed folds away under Options (23 Dec, look B of mockups/trade-tidy).
  const trade = tool.id === "trade";
  const shared = <>
        {tool.extensions && (
          <button className={exts ? "on" : ""} onClick={() => setExts(!exts)} title="Add trade extensions, switch them off or remove them">
            {exts ? `Back to the ${tool.name.toLowerCase()}` : "Extensions"}
          </button>
        )}
        <button className="link small" onClick={outside} title="Open this page in your normal web browser">Open in browser ↗</button>
  </>;

  return (
    <div className="webtool">
      <div className="webtool-bar">
        <button title="Back" disabled={exts} onClick={() => nav("back")}>←</button>
        <button title="Forward" disabled={exts} onClick={() => nav("forward")}>→</button>
        <button title="Reload the page" disabled={exts} onClick={() => nav("reload")}>⟳</button>
        {!trade && <button title={`Back to ${tool.name}'s start page`} disabled={exts} onClick={() => nav("home")}>Home</button>}
        {wishTool && <button className={wishShown ? "on" : ""} disabled={exts} onClick={() => setWishOn(!wishOn)}
          title={wishShown ? "Fold the side list away for a wider trade site" : "Show the side list beside the trade site: your wishlist, favourites, recent searches, live hits and ignored sellers"}>★ Side list</button>}
        {trade && !exts ? <TradeTabs t={tabs} poe2={game === "Poe2"} /> : <span className="webtool-fan muted small" title={tool.hint}>{tool.by}</span>}
        {guide && <button className="small" disabled={exts} onClick={() => invoke("webtool_go", { id: tool.id, url: guide.url }).catch((e) => setError(friendly(e)))}
          title={`Open ${guide.title}, the guide in My build`}>Your guide</button>}
        {tool.id === "mobalytics" && <button className="primary small" disabled={adding} onClick={addGuide} title="Bring the build guide open here into My build">{adding ? "Reading…" : "Add this guide to My build"}</button>}
        {trade ? <button className={`webtool-opt ${optsOpen ? "on" : ""}`} aria-expanded={optsOpen} onClick={() => setOptsOpen(!optsOpen)}
          title="Compare with your gear, where Buy links open, extensions, open in your browser">Options {optsOpen ? "▴" : "▾"}</button> : shared}
        {pin}
      </div>
      {trade && optsOpen && <div className="webtool-bar webtool-opts">
        {!exts && <SettingSeg field="trade_vs" label="Each listing vs" yes="My gear" no="Off"
          title={"Each listing gets a box: better or worse than what you wear in that slot, stat by stat.\nPoE 1 reads your gear from pathofexile.com. That site has no PoE 2 characters, so in PoE 2 paste your character's Path of Building code (the Your gear link next to this). Without either, the gear of the build shown on My build."} />}
        {!exts && <GearLabel game={game} rev={gearRev} onClick={() => setGearOpen(!gearOpen)} />}
        {!exts && <SettingSeg field="trade_links_here" label="Buy links open" yes="Here" no="In your browser" title="Where Buy links from the Wishlist, Ctrl+D and Resell open" />}
        {shared}
      </div>}
      {error && <div className="error small">{error}</div>}
      {tool.id === "trade" && !exts && gearOpen && <GearPaste poe2={game === "Poe2"} onDone={(saved) => { setGearOpen(false); if (saved) setGearRev((r) => r + 1); }} />}
      {seNote !== null && (
        <div className="note small"><b>Your build is copied.</b> Click the <b>build name</b> at the top left of Solved Exile, pick <b>Import</b>,
          open <b>Paste a build</b>, press <b>Ctrl+V</b>, then <b>Import as new build</b>.
          {seNote && " Each stage of the guide is its own loadout there (next to the level). Gem levels are a guess, and gear only has the mods the guide names."}
          {" "}<button className="link small" onClick={() => setSeNote(null)}>Got it</button></div>
      )}
      {loginPage === "poe2" && !exts && (
        <div className="note small">This is the <b>new PoE 2 site</b> (pathofexile2.com). It has its own sign-in, so Lodestone's saved pathofexile.com login
          can't be used here. Sign in on this page once and it keeps you signed in, and it offers to remember your password. Don't know your password?
          Chrome keeps it: in Chrome open <b>Settings → Passwords</b> (Google Password Manager) and search <b>pathofexile</b>.</div>
      )}
      {loginPage === "refused" && !exts && (
        <div className="note small">The trade site didn't take your saved login. <b>Sign in on this page once</b>, the same way you do in Chrome, and it goes on to your search.
          Or <button className="link small" onClick={outside}>open it in your browser ↗</button></div>
      )}
      {loginPage === "poe1" && !exts && (
        <div className="note small">Password not filling in? <button className="primary small" disabled={signing} onClick={signIn}>{signing ? "Waiting for you to sign in…" : "Sign in with your saved login"}</button> opens Lodestone's own pathofexile.com sign-in, which remembers your password. Once you're in, the trade site opens signed in.</div>
      )}
      {tool.id === "mobalytics" && guide === null && !added && (
        <div className="note small">Open the guide of the build you follow and press <b>Add this guide to My build</b>. From then on Mobalytics opens on it, and its stages show in My build and on F8.</div>
      )}
      {added && <div className="note small">{added} <button className="link small" onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "build" }))}>Open My build</button></div>}
      {exts ? <Extensions /> : (
        <div ref={split} className="webtool-split">
          {wishShown && <TradeSide game={game as "Poe1" | "Poe2"} tabs={tabs} />}
          <div className="webtool-col">
            <div ref={area} className="webtool-area">
              <span className="muted small">Loading {tool.name}…</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Trade extensions: add from a Chrome Web Store link, a .zip/.crx file or a folder; switch off; remove. */
/** Picked 19 Dec 2026 from a look at every trade extension (he asked for "the best ones or the best parts of each
 *  one"; skip bookmarking, the game saves searches now). Both run on the new pathofexile2.com site and work on the page
 *  itself (no pop-up needed), and they don't overlap. The original Better Trading (fhlinfpmdlijegjlpgedcmglkakaghnk)
 *  doesn't start on the new site (it waits for #trade and a /trade2 address); this rewrite by Vali-98 does. */
const PICKS = [
  { id: "hmgpegkeakiodbinnnljjaemfbcfhpjb", slug: "better-pathofexile-trading", icon: "/ext-icons/better-trading.png", name: "Better PathOfExile Trading",
    by: "the newer one, by Vali-98", what: "The Better Trading you know, rebuilt for the new site: pin items, every price in one currency, similar listings grouped, the mods you searched for lit up, plus price trends and wiki links." },
  { id: "gglcnglencknfbdejeepmfibimnlicjd", slug: "tierfill", icon: "/ext-icons/tierfill.png", name: "TierFill",
    by: "by Sknoww", what: "Pick a tier on a stat filter and it fills in the minimum for you; results show each mod's tier." },
];
const OLD_BPT = "fhlinfpmdlijegjlpgedcmglkakaghnk";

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
        <h3>Recommended</h3>
        <p className="muted small">The best two for the new PoE 2 trade site (checked 19 Dec): they work together and run on the page itself.</p>
        {PICKS.map((x) => {
          const have = list.some((e) => e.store === x.id);
          return (
            <div key={x.id} className="webtool-pick">
              <img src={x.icon} alt="" width={36} height={36} />
              <div className="webtool-ext-text">
                <div><b>{x.name}</b> <span className="muted small">{x.by}</span></div>
                <div className="muted small">{x.what}</div>
              </div>
              {have ? <span className="webtool-pick-have small">Added ✓</span>
                : <button className="primary small" disabled={busy}
                    onClick={() => run(() => invoke<Ext>("webtool_ext_add_store", { link: `https://chromewebstore.google.com/detail/${x.slug}/${x.id}` }))}>Add</button>}
            </div>
          );
        })}
        {list.some((e) => e.store === OLD_BPT) && (
          <div className="note small">The <b>older</b> Better PathOfExile Trading you added doesn't work on the new site. Add the newer one above,
            then remove the old one below (two of them at once would double up on the page).</div>
        )}
      </div>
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
