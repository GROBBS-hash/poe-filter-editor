import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { note } from "./timedCore";
import { Flicker } from "./healthRules";
import { invoke } from "@tauri-apps/api/core";
import { emptyMemory, remember, settle, type Glance } from "./favourMemory";
import { bestMatch, filled, fromBytes, matchOnSquare, onSquareSure, preload, type Candidate } from "./iconMatch";

/** `gem`: a "Skill: …" / "Support: …" row, priced from the trade site (16 Dec); `pending`: still asking it. */
export type RuneRow = { y: number; h: number; text: string; value: number | null; high: number | null; thin: boolean; best: boolean; icon: string | null; gem?: boolean; pending?: boolean };

/** What hovering a pill would say (the window lets clicks through, so it's for the preview and the record). */
function rowTip(r: RuneRow): string {
  if (r.pending) return `${r.text}: asking the trade site…`;
  if (r.gem) return r.value == null ? `${r.text}: no one is selling it on the trade site` : `${r.text}: trade site, 3rd cheapest seller`;
  return r.value == null ? `${r.text}: no price for this` : r.text;
}
/** `ex_icon` / `div_icon`: the orbs' pictures, shown after each price instead of "ex" / "div" (17 Dec, he asked: "it
 *  doesn't show the exalted orb icon or the chaos orb icon … it should probably show the icon of the currency"). */
export type RunePanel = { rows: RuneRow[]; divine: number | null; ex_icon?: string | null; div_icon?: string | null };
type Orbs = { divine: number | null; ex_icon?: string | null; div_icon?: string | null };

/** Exalted, or divines once it's worth one: the number, then the orb's picture (its name when there's no picture). */
function Worth({ v, o }: { v: number; o: Orbs }) {
  const div = !!o.divine && v >= o.divine;
  const n = div ? (v / o.divine!).toFixed(v / o.divine! < 10 ? 1 : 0) : v < 10 ? (Math.round(v * 10) / 10).toString() : Math.round(v).toString();
  const icon = div ? o.div_icon : o.ex_icon;
  return <>{n}{icon ? <img className="rs-cur" src={icon} alt={div ? " div" : " ex"} title={div ? "Divine Orb" : "Exalted Orb"} /> : div ? " div" : " ex"}</>;
}
/** Colour by worth, like RuneshapePriceChecker: grey < 0.5 ex, orange < 1, yellow < 5, green 5+. */
const tier = (v: number) => v < 0.5 ? "low" : v < 1 ? "meh" : v < 5 ? "ok" : "good";

/** PoE 2 Runeshape Combinations: a price beside each row of the panel (15 Dec, like the RuneshapePriceChecker tool
 *  he used, in our style: the item's picture, a coloured price, a star on the best pick, a warning when few sell).
 *  The window never takes clicks and never shows in screen reads. */
export function RuneshapeWindow({ start }: { start?: RunePanel }) {
  const [p, setP] = useState<RunePanel | null>(start ?? null);
  useEffect(() => {
    const un = listen<RunePanel>("runeshape-rows", (e) => setP(e.payload));
    return () => { un.then((f) => f()); };
  }, []);
  if (!p) return null;
  // The game sends screen pixels; the page counts in Windows-scaled pixels (his 4K screen is at 150%).
  const k = 1 / (window.devicePixelRatio || 1);
  return <div className="rs-panel">{p.rows.map((r, i) => {
    const size = Math.round(r.h * 1.05 * k);
    return (
      <div key={i} className={`rs-tag ${r.value == null ? (r.pending ? "none pending" : "none") : r.high != null ? "range" : tier(r.value)} ${r.best ? "best" : ""}`}
        style={{ top: r.y * k, fontSize: size, ["--rs-h" as string]: `${size}px` }} title={rowTip(r)}>
        {r.best && <span className="rs-star" aria-label="Best pick">★</span>}
        {r.icon && <img src={r.icon} alt="" />}
        <b>{r.pending ? "…" : r.value == null ? "?" : r.high != null ? <><Worth v={r.value} o={p} /> – <Worth v={r.high} o={p} /></> : <Worth v={r.value} o={p} />}</b>
        {r.gem && !r.pending && r.value != null && <span className="rs-src" title="Price from the trade site">trade</span>}
        {r.thin && <span className="rs-thin" title="Few sell each day: this price may be off">⚠</span>}
      </div>
    );
  })}</div>;
}

/** `deferred`: the game's ritual mark is in its bottom right corner (Ritual window, 19 Dec). */
export type SpoilCell = { row: number; col: number; px: number[]; count: number | null; deferred?: boolean };
/** A unique the app found by its picture (17 Dec): top left square, size in squares, price of the most-listed one;
 *  `more`: one with the same picture (a Runemastered one) sells for this much; `fell`: poe.ninja's price fell this
 *  many percent this week (50 or more), so it may already sell for less (19 Dec). */
export type SpoilUnique = { row: number; col: number; w: number; h: number; name: string; value: number; more: number | null; sure: boolean; fell?: number | null; deferred?: boolean };
/** A Ctrl+D price (Ritual window, 19 Dec): the price window's "sells for about" for the item on that square, with its
 *  own mods, in exalted. */
export type SpoilChecked = { row: number; col: number; name: string; value: number };
/** `value` -1: a thing with no price (waystones, uncut gems), so it isn't mistaken for a priced one. `cells`: only
 *  the filled squares no unique was found in. */
export type SpoilsView = { cells: SpoilCell[]; pitch: number; size: number; cands: Candidate[]; divine: number | null;
  cols?: number; rows?: number; uniques?: SpoilUnique[]; ex_icon?: string | null; div_icon?: string | null; favours?: boolean; checked?: SpoilChecked[];
  /** Squares with the ritual mark (an item he deferred: the mark sits on its bottom right square). */
  deferred?: [number, number][];
  /** What each square looks like, row by row: the same number for the same look, 0 for empty (Ritual window). */
  looks?: number[];
  /** The same by shape alone, grey or in colour; which Ritual window this is; and its empty square (20 x 20 RGB). */
  shapes?: number[]; window?: number; empty?: number[] };
export type Priced = { row: number; col: number; w: number; h: number; name: string; tiers: boolean; more: number | null; count: number | null; value: number; best: boolean; sure: boolean;
  fell: number | null; checked: boolean; deferred: boolean; /** An omen the game has drained of colour. */ grey?: boolean };

/** What hovering a tag would say (the window lets clicks through, so it's for the preview and the record). */
function spoilTip(p: Priced): string {
  const ex = `${Math.round(p.value * 10) / 10} ex`;
  if (p.checked) return `${p.name}: ${ex} for this one's own mods (your Ctrl+D)`;
  if (p.fell != null) return `${p.name}: poe.ninja's price fell ${Math.round(-p.fell)}% this week, so it may sell for less than ${ex}: Ctrl+D it to check`;
  return p.more ? `${p.name} (a Runemastered one: ${Math.round(p.more * 10) / 10} ex)` : p.name;
}

/** PoE 2 War Spoils ("Take 1 item", 15 Dec): each stack recognised by its picture and priced, the most worth framed
 *  in gold with a star. Greater/Perfect orbs share the plain orb's picture: priced as the plain one, marked "+".
 *  A chest of gear (17 Dec): the app finds the uniques by their pictures; each gets a price, the same way.
 *  The Ritual "Favours" window (19 Dec, he picked this look over a name banner and a ranked list): the same, uniques
 *  and stacks together (`favours`).
 *  The window sits exactly over the grid, never takes clicks and never shows in screen reads. */
export function WarSpoilsWindow({ start, look }: { start?: SpoilsView; look?: Glance }) {
  const [v, setV] = useState<SpoilsView | null>(start ?? null);
  const [priced, setPriced] = useState<Priced[]>([]);
  const [loose, setLoose] = useState<[number, number][]>([]);
  // The tags last shown, to note in overlays.log the ones that came or went (19 Dec: still "flickering around").
  const shownTags = useRef(new Set<string>());
  const noteTags = (tags: string[]) => {
    const now = new Set(tags), came = [...now].filter((t) => !shownTags.current.has(t)), went = [...shownTags.current].filter((t) => !now.has(t));
    if (came.length || went.length) invoke("overlay_note", { text: `tags${came.length ? ` + ${came.join(", ")}` : ""}${went.length ? ` - ${went.join(", ")}` : ""}` }).catch(() => {});
    shownTags.current = now;
  };
  // Prices already found, by the item's look (26 Dec, he asked: "is there any way we can cache pricing?").
  const memory = useRef(emptyMemory());
  const [glance, setGlance] = useState<Glance | null>(null);
  // The problem spotter (27 Dec): the Ritual prices really on show, so one that keeps coming and going by itself is written
  // down. War Spoils doesn't say where the mouse is, and hovering hides prices there too, so it isn't watched.
  const flicker = useRef(new Flicker()), onShow = useRef<{ tags: string[]; hovering: boolean } | null>(null);
  useEffect(() => {
    const o = onShow.current;
    onShow.current = null;
    const bad = o && flicker.current.look(Date.now() / 1000, o.tags, o.hovering);
    if (o && !o.hovering) noteTags(o.tags);
    if (bad) note("ritual-flicker", "Ritual prices flickered", bad.replace(/ at \d+,\d+$/, ""), { shot: true });
  });
  useEffect(() => { if (look) setGlance(look); }, [look]);
  useEffect(() => {
    const un = [listen<SpoilsView>("warspoils-cells", (e) => setV(e.payload)), listen<Glance>("warspoils-glance", (e) => setGlance(e.payload))];
    return () => { un.forEach((u) => u.then((f) => f())); };
  }, []);
  useEffect(() => {
    if (!v) return;
    let gone = false;
    preload(v.cands);
    (async () => {
      const value = new Map(v.cands.map((c) => [c.name, c.value]));
      const out: Priced[] = (v.uniques ?? []).map((u) => ({ row: u.row, col: u.col, w: u.w, h: u.h, name: u.name, tiers: false, more: u.more,
        count: 1, value: u.value, best: false, sure: u.sure, fell: u.fell ?? null, checked: false, deferred: !!u.deferred }));
      // The Ritual window mixes gear with stacks: a rare's square must not pass for currency, so only sure matches.
      const empty = v.favours ? fromBytes(v.empty ?? []) : null;
      for (const c of v.cells) {
        const f = fromBytes(c.px);
        if (!filled(f)) continue;
        if (empty) {
          const m = await matchOnSquare(f, v.cands, empty, !!c.deferred);
          if (!m) continue;
          if (!onSquareSure(m)) {
            // A deferred one shows no price anyway.
            if (m.d < 0.3 && !c.deferred) note("ritual-missed", "A Ritual item got no price", `Looks like ${m.names[0]} (row ${c.row + 1}, column ${c.col + 1})`, { times: 3, shot: true });
            continue;
          }
          if (m.names.some((n) => (value.get(n) ?? 0) < 0)) continue;
          const name = m.names.reduce((a, b) => ((value.get(a) ?? 0) <= (value.get(b) ?? 0) ? a : b));
          out.push({ row: c.row, col: c.col, w: 1, h: 1, name, tiers: m.names.length > 1, more: null, count: c.count, value: (value.get(name) ?? 0) * (c.count ?? 1), best: false, sure: true,
            fell: null, checked: false, deferred: !!c.deferred, grey: m.grey });
          continue;
        }
        const m = await bestMatch(f, v.cands, !!c.deferred);
        if (!m) continue;
        const sure = m.d < 0.03 || m.margin > 0.02;
        // Looks most like something with no price (a waystone, an uncut gem): no price rather than a wrong one.
        if (m.names.some((n) => (value.get(n) ?? 0) < 0)) continue;
        // Same picture: the cheapest (the plain orb) is what it most likely is.
        const name = m.names.reduce((a, b) => ((value.get(a) ?? 0) <= (value.get(b) ?? 0) ? a : b));
        out.push({ row: c.row, col: c.col, w: 1, h: 1, name, tiers: m.names.length > 1, more: null, count: c.count, value: (value.get(name) ?? 0) * (c.count ?? 1), best: false, sure,
          fell: null, checked: false, deferred: !!c.deferred });
      }
      // Counts the reader missed: the most common count read (War Spoils stacks are usually all the same size).
      const seen = out.filter((p) => p.w * p.h === 1 && !p.more).map((p) => p.count).filter((n): n is number => n != null);
      const usual = seen.sort((a, b) => seen.filter((x) => x === b).length - seen.filter((x) => x === a).length)[0];
      for (const p of out) if (p.count == null && usual) { p.count = usual; p.value *= usual; }
      // Ctrl+D in the Ritual window (19 Dec): the price for that item's own mods replaces its picture's price (he
      // checked a Greentusk the tag put at poe.ninja's 27 ex: 14 ex for his). A rare gets a tag this way.
      for (const c of v.checked ?? []) {
        const on = out.find((p) => c.row >= p.row && c.row < p.row + p.h && c.col >= p.col && c.col < p.col + p.w);
        if (on) Object.assign(on, { name: c.name, value: c.value, count: 1, tiers: false, more: null, sure: true, fell: null, checked: true });
        else out.push({ row: c.row, col: c.col, w: 1, h: 1, name: c.name, tiers: false, more: null, count: 1, value: c.value, best: false, sure: true, fell: null, checked: true,
          deferred: (v.deferred ?? []).some(([r, cc]) => r === c.row && cc === c.col) });
      }
      if (v.looks?.length) remember(memory.current, out, v.looks, v.cols ?? 12, v.shapes?.length ? v.shapes : v.looks, v.window);
      // No star on a deferred item: it shows no price (below).
      const top = out.filter((p) => !p.deferred).reduce<Priced | null>((a, b) => (!a || b.value > a.value ? b : a), null);
      if (top && out.length > 1) top.best = true;
      // Deferred items with no price (rares, or one the app didn't know): the badge alone, on the square with the mark.
      const loose = (v.deferred ?? []).filter(([r, c]) => !out.some((p) => r >= p.row && r < p.row + p.h && c >= p.col && c < p.col + p.w));
      if (!gone) {
        // The Ritual window's are noted as shown (below), not as read.
        if (!v.favours) noteTags(out.map((p) => `${p.name} at ${p.row},${p.col}`));
        setPriced(out); setLoose(loose);
        // The first look only: a glance is always newer than the picture that was just matched.
        if (v.looks?.length) { const first = { looks: v.looks, shapes: v.shapes, window: v.window, deferred: v.deferred ?? [], mouse: null }; setGlance((g) => g ?? first); }
      }
    })();
    return () => { gone = true; };
  }, [v]);
  if (!v) return null;
  // Screen pixels in, Windows-scaled pixels on the page (150% on his 4K screen).
  const k = 1 / (window.devicePixelRatio || 1);
  const font = Math.max(11, Math.round(v.size * k * 0.2));
  const sq = (row: number, col: number, w: number, h: number) => ({ left: col * v.pitch * k, top: row * v.pitch * k, width: (w * v.pitch - (v.pitch - v.size)) * k, height: (h * v.pitch - (v.pitch - v.size)) * k });
  // Deferred (19 Dec, he asked: "we also want that to be apparent that we keep deferring those and not forgetting them"):
  // a violet frame and a "Deferred" badge, so each one is deferred again until it's cheap enough to take.
  // One square has no room for the word (the star sits top right): the sign alone, with the frame. No price on a deferred
  // item (19 Dec, he asked: on his deferred charm the badge and the price ran into each other, and "if we've already
  // deferred them" the price matters less): just the frame and the badge.
  const badge = (wide: boolean) => <span className="ws-defer" style={{ fontSize: Math.max(10, font * 0.8) }} title="Deferred: defer it again each time and it gets cheaper until you can take it">{wide ? "↻ Deferred" : "↻"}</span>;
  // The Ritual window: what is on show now, with the remembered ones put back and the covered ones gone.
  const now = v.favours && glance?.looks.length ? settle(memory.current, priced, (v.shapes?.length ? v.shapes : v.looks) ?? [], glance, v.cols ?? 12) : { tags: priced, loose };
  if (v.favours && glance?.looks.length) {
    const m = glance.mouse, cols = v.cols ?? 12, c = m ? Math.floor(m[0] / v.pitch) : -1, r = m ? Math.floor(m[1] / v.pitch) : -1;
    onShow.current = { tags: now.tags.filter((p) => !p.deferred).map((p) => `${p.name} at ${p.row},${p.col}`), hovering: c >= 0 && c < cols && r >= 0 && !!glance.looks[r * cols + c] };
  }
  // The price sits at the bottom of its item: gone while the mouse is on it (26 Dec: "I don't want our overlay to be over my mouse").
  const under = (p: Priced) => {
    const m = v.favours ? glance?.mouse : null;
    return !!m && m[0] >= p.col * v.pitch && m[0] < (p.col + p.w) * v.pitch && m[1] >= (p.row + p.h - 0.45) * v.pitch && m[1] < (p.row + p.h) * v.pitch;
  };
  return <div className="ws-grid">{now.loose.map(([r, c]) => (
    <div key={`d-${r}-${c}`} className="ws-cell deferred" style={sq(r, c, 1, 1)}>{badge(false)}</div>
  ))}{now.tags.filter((p) => !under(p)).map((p) => (
    p.deferred ? <div key={`${p.row}-${p.col}`} className="ws-cell deferred" style={sq(p.row, p.col, p.w, p.h)}>{badge(p.w * p.h > 1)}</div> :
    <div key={`${p.row}-${p.col}`} className={`ws-cell ${p.best ? "best" : ""} ${p.w * p.h > 1 ? "big" : ""} ${p.fell != null ? "fell" : ""} ${p.checked ? "checked" : ""}`}
      style={sq(p.row, p.col, p.w, p.h)}
      title={spoilTip(p)}>
      {p.best && <span className="ws-star" style={{ fontSize: font * 1.4 }}>★</span>}
      <span className={`ws-price ${tier(p.value)}`} style={{ fontSize: p.w * p.h > 1 ? font * 1.15 : font }}>
        {/* Crashing this week (19 Dec): poe.ninja runs behind after a crash, so the tag is faded with a down arrow. */}
        {p.fell != null && <span className="ws-fell" aria-label={`Price fell ${Math.round(-p.fell)}% this week`}>▼</span>}
        <span className="ws-amt"><Worth v={p.value} o={v} /></span>{(p.tiers || p.more) && <sup title={p.more ? "A Runemastered one sells for more: hover it to check" : "Greater and Perfect look the same: hover it to check"}>+</sup>}{!p.sure && "?"}
        {p.checked && <span className="ws-checked" aria-label="Your Ctrl+D price">✓</span>}
        {/* Ritual stacks are nearly always one (omens), and his pick showed none: "each" only in War Spoils. */}
        {p.count == null && !v.favours && <small className="ws-each"> each</small>}
      </span>
    </div>
  ))}</div>;
}
