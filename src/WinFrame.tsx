import { ArrowLeft, ArrowRight, Contrast, PanelLeft, Search } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { VoiceButton } from "./Voice";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The title bar every window over the game shares: drag it to move the window, ✕ hides it.
 * `children` sit between the hint and the ✕ (e.g. a tick box or "Clear all").
 * Where it was and how big it was are remembered by the app (win_place.rs). The ◐ button makes the window see-through.
 */
export function WinBar({ title, hint, onClose, closeTip = "Hide", compact, children }: {
  title: ReactNode; hint?: string; onClose: () => void; closeTip?: string; compact?: boolean; children?: ReactNode;
}) {
  return (
    <div className={`bo-bar win-bar ${compact ? "compact" : ""}`}
      onMouseDown={(e) => {
        if (e.button === 0 && (e.target as HTMLElement).closest("button, select, label, input, a") == null) getCurrentWindow().startDragging();
      }}>
      <span className="bo-title">{title}</span>
      {hint && <span className="muted small win-hint">{hint}</span>}
      <span className="win-extra">{children}</span>
      <SeeThrough />
      <button className="link bo-close" title={closeTip} onClick={onClose}>✕</button>
    </div>
  );
}

/** This window's name ("level", "build"…), for keeping its own settings; "page" outside the app (the browser preview). */
function winLabel() { try { return getCurrentWindow().label; } catch { return "page"; } }

/** How solid the window's background is, 0.15 to 1, kept per window on this PC. */
function loadAlpha(label: string) {
  try { const v = parseFloat(localStorage.getItem(`win-alpha.${label}`) ?? ""); return v >= 0.15 && v <= 1 ? v : 1; } catch { return 1; }
}
function applyAlpha(a: number) {
  const el = document.documentElement;
  el.style.setProperty("--win-a", String(a));
  el.classList.toggle("see-through", a < 0.99);
  el.classList.toggle("see-through-lots", a < 0.6);
}

/**
 * See-through windows over the game (17 Dec 2026, his F8 screenshot: "I can't make it more transparent, less
 * transparent"). The ◐ button opens a slider: the window's background fades so the game shows behind it, while its words
 * and pictures stay solid (with a dark outline when it's very see-through). Each window keeps its own setting.
 */
function SeeThrough() {
  const label = useRef(winLabel()).current;
  const [a, setA] = useState(() => loadAlpha(label));
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    applyAlpha(a);
    try { localStorage.setItem(`win-alpha.${label}`, String(a)); } catch { /* not kept */ }
  }, [a, label]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("mousedown", away);
    return () => window.removeEventListener("mousedown", away);
  }, [open]);
  const pct = Math.round(a * 100);
  return (
    <span className="win-fade" ref={box}>
      <button className={`link win-fade-btn ${a < 0.99 ? "on" : ""}`} title={`See-through (background ${pct}%)`} aria-label="See-through"
        aria-expanded={open} onClick={() => {
          // Too short a window for the slider (batch, earnings): each click steps 100% → 80% → 60% → 40% and back.
          if (window.innerHeight < 170) setA(a >= 0.99 ? 0.8 : a > 0.65 ? 0.6 : a > 0.45 ? 0.4 : 1); else setOpen(!open);
        }}><Contrast size={15} /></button>
      {open && (
        <span className="win-fade-pop" role="group" aria-label="How see-through this window is">
          <span className="win-fade-top"><b>Background</b><span className="muted small">{a >= 0.99 ? "solid" : `${pct}%`}</span></span>
          <input type="range" min={15} max={100} step={5} value={pct} aria-label="Background, from see-through to solid"
            onChange={(e) => setA(Number(e.target.value) / 100)} />
          <span className="win-fade-ends muted small"><span>See-through</span><span>Solid</span></span>
          {a < 0.99 && <button className="link small" onClick={() => setA(1)}>Back to solid</button>}
        </span>
      )}
    </span>
  );
}

type Dir = "East" | "South" | "West" | "SouthEast" | "SouthWest";

/**
 * Resize handles for a window without a frame: easy-to-grab left, right and bottom edges, and a
 * visible grip in the bottom-right corner that resizes both ways at once.
 * Put it inside the window's outer box (which needs `position: relative`).
 */
export function ResizeGrips() {
  const start = (dir: Dir) => (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    getCurrentWindow().startResizeDragging(dir).catch(() => {});
  };
  return (
    <>
      <div className="rg rg-e" onMouseDown={start("East")} />
      <div className="rg rg-w" onMouseDown={start("West")} />
      <div className="rg rg-s" onMouseDown={start("South")} />
      <div className="rg rg-sw" onMouseDown={start("SouthWest")} />
      <div className="rg rg-se" onMouseDown={start("SouthEast")} title="Drag to resize">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M15 5 5 15M15 9.5 9.5 15M15 13.5 13.5 15" />
        </svg>
      </div>
    </>
  );
}

/**
 * The editor's own title bar (the window has no Windows frame), in the same gold-trimmed style as the windows over the
 * game: drag it to move, double-click to maximise, and minimise / maximise / close (close hides to the tray, as before).
 */
export function MainTitleBar({ back, forward, search, home, menu }: {
  back?: () => void; forward?: () => void; search?: () => void; home?: () => void;
  /** The menu's hide box (19 Dec 2026, "just like Claude has on the left"). */
  menu?: { hidden: boolean; toggle: () => void };
} = {}) {
  const w = getCurrentWindow();
  const [max, setMax] = useState(false);
  useEffect(() => {
    w.isMaximized().then(setMax).catch(() => {});
    const un = w.onResized(() => { w.isMaximized().then(setMax).catch(() => {}); });
    return () => { un.then((f) => f()).catch(() => {}); };
  }, []);
  return (
    <div className="mt-bar" onMouseDown={(e) => {
        if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
        if (e.detail === 2) w.toggleMaximize(); else w.startDragging();
      }}>
      {menu && <button className={`mt-menu ${menu.hidden ? "" : "on"}`} onClick={menu.toggle} aria-pressed={!menu.hidden}
        title={menu.hidden ? "Show the menu (Ctrl+B)" : "Hide the menu for more room (Ctrl+B)"}><PanelLeft size={18} /></button>}
      <button className="ec-brand" onClick={home} disabled={!home} aria-label="PoE Lodestone home">
        <img src="/lodestone.svg" alt="" width="34" height="34" />
        <span>Lodestone<small>Path of Exile</small></span>
      </button>
      {search && <>
        <div className="ec-arrows">
          <button title="Back (Alt+Left)" disabled={!back} onClick={back}><ArrowLeft /></button>
          <button title="Forward (Alt+Right)" disabled={!forward} onClick={forward}><ArrowRight /></button>
        </div>
        <button className="ec-search" onClick={search}>
          <Search size={16}/><span>Search items, tools and help</span><kbd>Ctrl F</kbd>
        </button>
        <VoiceButton />
        <GameSwitch />
      </>}
      <span className="mt-btns">
        <button className="mt-btn" title="Minimise" onClick={() => w.minimize()}><svg viewBox="0 0 12 12" width="12" height="12"><path d="M2 6.5h8" /></svg></button>
        <button className="mt-btn" title={max ? "Restore" : "Maximise"} onClick={() => w.toggleMaximize()}>
          {max ? <svg viewBox="0 0 12 12" width="12" height="12"><path d="M3.5 4.5h5v5h-5zM5 4.5V3h4.5v4.5H8.5" /></svg>
            : <svg viewBox="0 0 12 12" width="12" height="12"><path d="M2.5 2.5h7v7h-7z" /></svg>}</button>
        <button className="mt-btn close" title="Close (keeps running in the tray)" onClick={() => w.close()}><svg viewBox="0 0 12 12" width="12" height="12"><path d="M3 3l6 6M9 3l-6 6" /></svg></button>
      </span>
    </div>
  );
}
const SCALES = [1, 1.2, 1.4, 1.6, 1.8, 2];

/**
 * Bigger / smaller for a window over the game (23 Nov: "can we have an option to enlarge" the map tracker): scales the
 * text and pictures and grows the window to match, from its normal size `base` (logical pixels). Remembered on this PC.
 */
export function useWinScale(key: string, base: [number, number]) {
  const [scale, setScale] = useState(() => {
    try { const v = parseFloat(localStorage.getItem(`scale-${key}`) ?? ""); return SCALES.includes(v) ? v : 1; } catch { return 1; }
  });
  useEffect(() => {
    document.documentElement.style.setProperty("zoom", String(scale));
    import("@tauri-apps/api/dpi").then(({ LogicalSize }) =>
      getCurrentWindow().setSize(new LogicalSize(Math.round(base[0] * scale), Math.round(base[1] * scale)))).catch(() => {});
    try { localStorage.setItem(`scale-${key}`, String(scale)); } catch { /* not kept */ }
  }, [scale]); // eslint-disable-line react-hooks/exhaustive-deps
  const i = SCALES.indexOf(scale);
  return { scale, bigger: () => setScale(SCALES[Math.min(SCALES.length - 1, i + 1)]), smaller: () => setScale(SCALES[Math.max(0, i - 1)]),
    canBigger: i < SCALES.length - 1, canSmaller: i > 0 };
}

/** The A− / A+ buttons for a window's title bar. */
export function SizeButtons({ s }: { s: ReturnType<typeof useWinScale> }) {
  return (
    <span className="win-size" title={`Size ${Math.round(s.scale * 100)}%`}>
      <button className="link" onClick={s.smaller} disabled={!s.canSmaller} aria-label="Smaller">A−</button>
      <button className="link" onClick={s.bigger} disabled={!s.canBigger} aria-label="Bigger">A+</button>
    </span>
  );
}

/**
 * A window over the game that grows (or shrinks) to fit everything it shows, so nothing needs scrolling (23 Nov: "make
 * the window a little bigger to fit the whole picture" of the map tracker). Keeps its width; never taller than the screen.
 */
export function useFitHeight(width: number, min = 200) {
  useEffect(() => {
    let last = 0;
    let later: ReturnType<typeof setTimeout> | undefined;
    const size = (want: number) => {
      last = want;
      import("@tauri-apps/api/dpi").then(({ LogicalSize }) => getCurrentWindow().setSize(new LogicalSize(width, want))).catch(() => {});
    };
    const fit = () => {
      const bar = document.querySelector<HTMLElement>(".bo-bar");
      const body = document.querySelector<HTMLElement>(".bo-body");
      if (!body) return;
      // The content itself (not the box, which is as tall as the window): the bottom of its last child, plus padding.
      const last2 = body.lastElementChild as HTMLElement | null;
      const pad = parseFloat(getComputedStyle(body).paddingBottom) || 0;
      const content = last2 ? last2.getBoundingClientRect().bottom - body.getBoundingClientRect().top + body.scrollTop + pad : body.scrollHeight;
      const want = Math.max(min, Math.min(window.screen.availHeight - 40, Math.ceil((bar?.offsetHeight ?? 0) + content + 4)));
      clearTimeout(later);
      if (Math.abs(want - last) < 3) return;
      // Taller straight away; shorter only once it has stayed shorter (no jumping while a map's numbers come and go).
      if (want > last) size(want); else later = setTimeout(() => size(want), 1500);
    };
    const ro = new ResizeObserver(fit);
    const body = document.querySelector<HTMLElement>(".bo-body");
    if (body) { ro.observe(body); Array.from(body.children).forEach((c) => ro.observe(c)); }
    const mo = new MutationObserver(() => { fit(); const b = document.querySelector<HTMLElement>(".bo-body"); if (b) Array.from(b.children).forEach((c) => ro.observe(c)); });
    mo.observe(document.body, { childList: true, subtree: true });
    fit();
    return () => { clearTimeout(later); ro.disconnect(); mo.disconnect(); };
  }, [width, min]);
}

type GameMode = { game: "Poe1" | "Poe2"; auto: boolean; has_filter: boolean };

/**
 * PoE 1 / PoE 2 switch in the title bar (7 Dec, he asked for "a nice clean toggle at the top"). "Auto" switches by itself
 * when a game's window comes to the front. Sets body.game-poe2, which recolours the app so you can tell at a glance.
 */
export function GameSwitch() {
  const [m, setM] = useState<GameMode | null>(null);
  const load = () => { invoke<GameMode>("game_mode").then(setM).catch(() => {}); };
  useEffect(() => {
    load();
    const a = listen("game-changed", load);
    const b = listen("active-changed", load);
    return () => { a.then((f) => f()); b.then((f) => f()); };
  }, []);
  useEffect(() => { document.body.classList.toggle("game-poe2", m?.game === "Poe2"); }, [m?.game]);
  if (!m) return null;
  const pick = (game: GameMode["game"]) => { if (game !== m.game) invoke("set_game", { game }).then(load).catch(() => {}); };
  return (
    <span className="gs" role="radiogroup" aria-label="Which game">
      <button role="radio" aria-checked={m.game === "Poe1"} className={`gs-opt ${m.game === "Poe1" ? "on" : ""}`} onClick={() => pick("Poe1")}
        title="Path of Exile 1: prices, trade, logs and windows for PoE 1">PoE 1</button>
      <button role="radio" aria-checked={m.game === "Poe2"} className={`gs-opt p2 ${m.game === "Poe2" ? "on" : ""}`} onClick={() => pick("Poe2")}
        title="Path of Exile 2: prices, trade, logs and windows for PoE 2">PoE 2</button>
      <button className={`gs-auto ${m.auto ? "on" : ""}`} onClick={() => invoke("set_game_auto", { on: !m.auto }).then(load).catch(() => {})}
        title={m.auto ? "Automatic: switches by itself to the game you have open. Click to switch it off." : "Off: stays on the game you pick. Click to switch by itself to the game you have open."}>
        <span className="gs-dot" />Auto
      </button>
    </span>
  );
}

/** True while the app is in PoE 2 (any window), for hiding PoE 1-only parts. */
export function useIsPoe2() {
  const [poe2, setPoe2] = useState(false);
  useEffect(() => {
    const load = () => { invoke<GameMode>("game_mode").then((m) => setPoe2(m.game === "Poe2")).catch(() => {}); };
    load();
    const un = listen("game-changed", load);
    return () => { un.then((f) => f()); };
  }, []);
  return poe2;
}
