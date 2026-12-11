import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { friendly } from "./errors";
import { addGuideFromPage } from "./GuideView";
import type { WebTool } from "./webTools";
import "./web-tools.css";

/** Each call to the window gets a newer number, so a late "hide" can't undo a newer "show". */
let seq = Date.now();
const next = () => ++seq;

/** A web tool's page (11 Dec 2026): Back, Forward, Reload, Home, Open in browser, the fan-site note, and the area the
 *  site's own window sits over (see webtools.rs: the site can't be put in the page itself). `covered`: something of
 *  ours is over the page (Search), so the site steps aside until it closes. */
export default function WebToolPage({ tool, covered }: { tool: WebTool; covered: boolean }) {
  const area = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [added, setAdded] = useState("");
  const [adding, setAdding] = useState(false);
  const addGuide = async () => {
    setAdding(true); setError(""); setAdded("");
    try { const g = await addGuideFromPage(); setAdded(`Added “${g.title}” to My build: ${g.stages.length} stage${g.stages.length === 1 ? "" : "s"}, ${g.rewards.length} quest rewards.`); }
    catch (e) { setError(friendly(e)); } finally { setAdding(false); }
  };

  useEffect(() => {
    if (covered) { invoke("webtool_hide", { seq: next() }).catch(() => {}); return; }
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
      invoke("webtool_show", { id: tool.id, area: a, seq: next() }).catch((e) => setError(friendly(e)));
    };
    measure();
    const t = window.setInterval(measure, 150);
    window.addEventListener("resize", measure);
    return () => {
      clearInterval(t);
      window.removeEventListener("resize", measure);
      invoke("webtool_hide", { seq: next() }).catch(() => {});
    };
  }, [tool.id, covered]);

  const nav = (what: string) => invoke("webtool_nav", { id: tool.id, what }).catch((e) => setError(friendly(e)));
  const outside = async () => {
    try { await invoke("open_url", { url: await invoke<string>("webtool_url", { id: tool.id }) }); }
    catch (e) { setError(friendly(e)); }
  };

  return (
    <div className="webtool">
      <div className="webtool-bar">
        <button title="Back" onClick={() => nav("back")}>←</button>
        <button title="Forward" onClick={() => nav("forward")}>→</button>
        <button title="Reload the page" onClick={() => nav("reload")}>⟳</button>
        <button title={`Back to ${tool.name}'s start page`} onClick={() => nav("home")}>Home</button>
        <span className="webtool-fan muted small">
          A fan site by {tool.by}, not made by Lodestone. Its sign-in is kept between restarts.
        </span>
        {tool.id === "mobalytics" && <button className="primary small" disabled={adding} onClick={addGuide} title="Bring the build guide open here into My build">{adding ? "Reading…" : "Add this guide to My build"}</button>}
        <button className="link small" onClick={outside} title="Open this page in your normal web browser">Open in browser ↗</button>
      </div>
      {error && <div className="error small">{error}</div>}
      {added && <div className="note small">{added} <button className="link small" onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "build" }))}>Open My build</button></div>}
      <div ref={area} className="webtool-area">
        <span className="muted small">Loading {tool.name}…</span>
      </div>
    </div>
  );
}
