import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import TradeWish, { type TradeTabsState } from "./TradeWish";
import { SoundButton } from "./SoundPicker";
import type { Sound } from "./StyleEditor";
import { usePersist } from "./usePersist";
import { HOW, useWishLive } from "./wishLive";
import { CurrencyIcon, ItemIcon } from "./icons";
import { BuyButton, RARITY, slotName, type PobState } from "./BuildView";

/** A pinned item or a live search hit (trade_helper.rs keeps them; the page sent them). */
type Hit = { id: string; name: string; base: string; price: string; seller: string; art: string; url: string; mods: string[]; at: number;
  /** Live hits: the trade tab it came in on, and its search in words. */
  tab?: number | null; search?: string };
/** A recent or saved search (its query stays in Lodestone; the side list opens it by id). */
type Search = { id: string; label: string; league: string; total?: number | null; at: number; folder?: string };
/** A live search running in a trade tab, with its alert switches (step 5). */
type Running = { id: string; label: string; tab: number | null; alert: boolean; sound: boolean; game: boolean };
/** A seller who didn't answer your whispers more often than they did (step 6). */
type Silent = { account: string; key: string; char?: string; s: number; a?: number; w?: number; last: number };
type Lists = { pins: Hit[]; ignored: { account: string; at: number }[]; recent: Search[]; saved: Search[]; live: Hit[];
  searches: Running[]; sound: Sound; silent?: Silent[] };
type Room = { left: number; of: number; window: number; blocked: number };
type Side = "wish" | "build" | "fav" | "recent" | "live" | "ignored";

const SIDES: { id: Side; icon: string; name: string; tip: string }[] = [
  { id: "wish", icon: "★", name: "Wishlist", tip: "Your wishlist: click an item to search for it" },
  { id: "build", icon: "⚔", name: "Build", tip: "Your Path of Building build's gear: one search per slot" },
  { id: "fav", icon: "♥", name: "Favourites", tip: "Searches you saved (in folders) and items you pinned" },
  { id: "recent", icon: "↺", name: "Recent", tip: "Every search you ran, newest first, with Back and Forward" },
  { id: "live", icon: "●", name: "Live", tip: "New listings from every live search you run, in one list" },
  { id: "ignored", icon: "⦸", name: "Ignored", tip: "Sellers you hid with the ⦸ Seller button" },
];

/** Seconds or milliseconds (pins keep the page's time) to "5 min ago". */
function ago(at: number) {
  const s = at > 1e12 ? at / 1000 : at;
  const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2880 ? "a day ago" : `${Math.round(m / 1440)} days ago`;
}
const PERMANENT = /^(standard|hardcore|solo self-found|ssf |hardcore ssf)/i;

/** The column beside the trade site (step 4 of TRADE_HELPER_PLAN.md, 19 Dec 2026): the wishlist plus tabs named after
 *  the in-game Market's: Favourites (saved searches in folders, pinned items), Recent (with Back and Forward), Live
 *  (every live search's new listings, merged) and the ignore list. Everything comes from what the trade site's own
 *  pages did (trade_helper.js); nothing here asks the trade site itself. */
export default function TradeSide({ game, tabs }: { game: "Poe1" | "Poe2"; tabs: TradeTabsState | null }) {
  const p2 = game === "Poe2";
  const [side, setSide] = usePersist<Side>("trade.side", "wish");
  const wishLive = useWishLive(p2);
  const [lists, setLists] = useState<Lists | null>(null);
  const [league, setLeague] = useState<string | null>(null);
  const [seenLive, setSeenLive] = useState<string | null>(null);
  const [pos, setPos] = useState(0);
  const top = useRef<string | null>(null);
  // Requests left on the trade site, shared with Ctrl+D (checked every few seconds: a local count, nothing asked).
  const [room, setRoom] = useState<{ search: Room; fetch: Room } | null>(null);
  useEffect(() => {
    const load = () => invoke<{ search: Room; fetch: Room }>("trade_room").then(setRoom).catch(() => {});
    load();
    const t = window.setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => { invoke<{ league?: string }>("wealth_get").then((w) => setLeague(w?.league || null)).catch(() => {}); }, [game]);
  useEffect(() => {
    let live = true;
    const load = () => invoke<Lists>("trade_lists", { poe2: p2 }).then((l) => { if (live) setLists(l); }).catch(() => {});
    load();
    const un = listen<{ poe2: boolean }>("trade-lists", (e) => { if (e.payload.poe2 === p2) load(); });
    return () => { live = false; un.then((f) => f()).catch(() => {}); };
  }, [p2]);
  // A new search on the site starts Back / Forward again from the top.
  useEffect(() => {
    const first = lists?.recent[0]?.id ?? null;
    if (first !== top.current) { top.current = first; setPos(0); }
  }, [lists]);
  // Live hits count as seen once the Live tab is open.
  useEffect(() => { if (side === "live" && lists) setSeenLive(lists.live[0]?.id ?? null); }, [side, lists]);

  const edit = (op: Record<string, unknown>) => invoke<Lists>("trade_lists_edit", { poe2: p2, op }).then(setLists).catch(() => {});
  const openSearch = async (s: Search, newTab = false) => {
    try {
      const url = await invoke<string>("trade_search_url", { poe2: p2, id: s.id, league });
      if (newTab) await invoke("webtool_tab_open", { url, title: s.label.split(" · ")[0].slice(0, 40), icon: null });
      else await invoke("webtool_go", { id: "trade", url });
    } catch { /* the search went (cleared) */ }
  };
  const openHit = (h: Hit) => {
    const t = h.tab != null ? tabs?.tabs.find((x) => x.key === h.tab) : undefined;
    if (t) { invoke("webtool_tab_select", { key: t.key }).catch(() => {}); return; }
    if (h.url) invoke("webtool_tab_open", { url: h.url, title: h.name.slice(0, 40), icon: h.art || null }).catch(() => {});
  };

  const newLive = lists ? (() => { const i = lists.live.findIndex((h) => h.id === seenLive); return i < 0 ? lists.live.length : i; })() : 0;

  return (
    <aside className="twish" aria-label="Trade lists">
      <div className="tside-tabs" role="tablist">
        {SIDES.map((s) => (
          <button key={s.id} role="tab" aria-selected={side === s.id} className={`tside-tab ${side === s.id ? "on" : ""}`} title={s.tip} onClick={() => setSide(s.id)}>
            <span className="ic">{s.icon}</span><span>{s.name}</span>
            {s.id === "live" && side !== "live" && newLive > 0 && <span className="tside-badge">{newLive > 99 ? "99+" : newLive}</span>}
          </button>
        ))}
      </div>
      <TradeWish game={game} tabs={tabs} hidden={side !== "wish"} live={wishLive} />
      {side === "build" && <BuildGear />}
      {side === "fav" && lists && <Favourites lists={lists} league={league} p2={p2} edit={edit} openSearch={openSearch} openHit={openHit} />}
      {side === "recent" && lists && (
        <>
          <div className="tside-head">
            <button className="small" disabled={pos + 1 >= lists.recent.length} title="The search before this one"
              onClick={() => { const i = pos + 1; const s = lists.recent[i]; if (!s) return; setPos(i); edit({ t: "opening", id: s.id }); openSearch(s); }}>← Back</button>
            <button className="small" disabled={pos <= 0} title="The search after this one"
              onClick={() => { const i = pos - 1; const s = lists.recent[i]; if (!s) return; setPos(i); edit({ t: "opening", id: s.id }); openSearch(s); }}>Forward →</button>
            <span className="tside-grow" />
            {lists.recent.length > 0 && <button className="link small" onClick={() => edit({ t: "clear_recent" })}>Clear</button>}
          </div>
          <div className="tside-list">
            {lists.recent.length === 0 && <p className="tside-empty">Every search you run on the trade site shows here, newest first. Click one to run it again; Back and Forward step through them.</p>}
            {lists.recent.map((s, i) => {
              const saved = lists.saved.some((x) => x.id === s.id);
              return (
                <div key={s.id} className={`tside-row ${i === pos ? "on" : ""}`} title={`${s.label}\n\nClick to run it again here.`}
                  onClick={(e) => { if ((e.target as HTMLElement).closest("button")) return; setPos(i); edit({ t: "opening", id: s.id }); openSearch(s); }}>
                  <div className="tside-text">
                    <span className="tside-nm">{s.label}</span>
                    <span className="tside-sub">{ago(s.at)}{s.total != null ? ` · ${s.total.toLocaleString()} found` : ""}{s.league ? ` · ${s.league}` : ""}</span>
                  </div>
                  <span className="tside-acts">
                    <button className={saved ? "on" : ""} title={saved ? "In Favourites" : "Save it in Favourites"} onClick={() => !saved && edit({ t: "save", id: s.id })}>{saved ? "♥" : "♡"}</button>
                    <button title="Run it in a new tab" onClick={() => openSearch(s, true)}>⧉</button>
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}
      {side === "live" && lists && (
        <>
          <div className="tside-head">
            <span className="muted small tside-grow">{lists.live.length ? `${lists.live.length} new listing${lists.live.length === 1 ? "" : "s"}` : "Live searches"}</span>
            {lists.live.length > 0 && <button className="link small" onClick={() => edit({ t: "clear_live" })}>Clear</button>}
          </div>
          {lists.searches.length + wishLive.lives.length > 0 && (
            <div className="tside-running">
              {lists.searches.map((r) => (
                <div key={`${r.tab}-${r.id}`} className="tside-run">
                  <span className="tside-run-dot" title="Running now" />
                  <span className="tside-run-nm" title={r.label}>{r.label}</span>
                  <span className="tside-run-sw">
                    <button className={r.alert ? "on" : ""} title={r.alert ? "Pops up over the game: click to stop" : "Doesn't pop up: click to pop up over the game"}
                      onClick={() => edit({ t: "live_set", id: r.id, field: "alert", on: !r.alert })}>{r.alert ? "🔔" : "🔕"}</button>
                    <button className={r.sound ? "on" : ""} disabled={!r.alert} title={r.sound ? "With a sound: click for none" : "No sound: click for a sound"}
                      onClick={() => edit({ t: "live_set", id: r.id, field: "sound", on: !r.sound })}>{r.sound ? "🔊" : "🔈"}</button>
                    <button className={r.game ? "on" : ""} disabled={!r.alert} title={r.game ? "Only while you play (the game in front): click to pop up anywhere" : "Pops up anywhere: click for only while you play"}
                      onClick={() => edit({ t: "live_set", id: r.id, field: "game", on: !r.game })}>{r.game ? "🎮" : "🖥"}</button>
                  </span>
                </div>
              ))}
              {wishLive.lives.map((l) => (
                <div key={l.key} className="tside-run">
                  <span className={`tside-run-dot ${l.how === "instant" ? "" : "slow"}`} title={HOW[l.how]} />
                  <span className="tside-run-nm" title={`From your wishlist. ${HOW[l.how]}`}>★ {l.name}, {l.n}<CurrencyIcon id={l.cur} size={13} /> or less</span>
                  <span className="tside-run-sw"><button className="on" title="Stop watching for it" onClick={() => wishLive.off([l.key])}>×</button></span>
                </div>
              ))}
              <div className="tside-run-sound small muted">Alert sound <SoundButton value={lists.sound} onChange={(v) => edit({ t: "live_sound", sound: v })} /></div>
            </div>
          )}
          <div className="tside-list">
            {lists.live.length === 0 && <p className="tside-empty">Start a live search on the trade site (the <b>Activate Live Search</b> button next to Search), or press <b>Live search</b> on a wishlist item. Each new listing it finds comes here, from every tab at once, even the ones in the background.</p>}
            {lists.live.map((h) => <HitRow key={h.id} h={h} sub={[h.price, h.seller, ago(h.at)].filter(Boolean).join(" · ")} extra={h.search}
              tip={`${[h.name, h.base !== h.name ? h.base : "", ...h.mods].filter(Boolean).join("\n")}\n\n${h.tab != null && tabs?.tabs.some((t) => t.key === h.tab) ? "Click: to its tab." : "Click: open its search."}`}
              onClick={() => openHit(h)} />)}
          </div>
        </>
      )}
      {side === "ignored" && lists && (
        <div className="tside-list">
          {lists.ignored.length === 0 && <p className="tside-empty">No one yet. The <b>⦸ Seller</b> button under a listing's price hides every listing from that seller.</p>}
          {lists.ignored.map((x) => (
            <div key={x.account} className="tside-row plain">
              <div className="tside-text"><span className="tside-nm">{x.account}</span><span className="tside-sub">ignored {ago(x.at)}</span></div>
              <button className="small" onClick={() => edit({ t: "unignore", account: x.account })}>Stop ignoring</button>
            </div>
          ))}
          {(lists.silent?.length ?? 0) > 0 && <>
            <div className="tside-group static" title="Sellers you whispered who didn't answer within two minutes. Their listings say so, and Next cheapest skips them.">
              <span>⌛ Didn't answer you</span><span className="tside-count">{lists.silent!.length}</span></div>
            {lists.silent!.map((x) => (
              <div key={x.key} className="tside-row plain">
                <div className="tside-text"><span className="tside-nm">{x.char || x.account}</span>
                  <span className="tside-sub">{x.s}× no answer{x.a ? `, answered ${x.a}×` : ""} · last {ago(x.last)}{x.char && !x.key.startsWith("@") ? ` · ${x.account}` : ""}</span></div>
                {!x.key.startsWith("@") && <button className="small" title="Hide all their listings" onClick={() => edit({ t: "ignore", account: x.account })}>⦸</button>}
                <button className="small" title="Take them off this list" onClick={() => edit({ t: "forget_seller", key: x.key })}>×</button>
              </div>
            ))}
          </>}
        </div>
      )}
      {room && <RoomMeter room={room} />}
    </aside>
  );
}

/** "Trade site: 6 searches left" under the side list: what's left by the tightest limit, Ctrl+D and this page together. */
function RoomMeter({ room }: { room: { search: Room; fetch: Room } }) {
  const s = room.search, f = room.fetch;
  const win = (w: number) => (w >= 3600 ? `${Math.round(w / 3600)} h` : w >= 60 ? `${Math.round(w / 60)} min` : `${w} s`);
  const blocked = Math.max(s.blocked, f.blocked);
  const low = blocked > 0 || (s.of > 0 && s.left <= Math.max(1, Math.floor(s.of / 4)));
  const tip = `What the trade site still allows, counting your price checks (Ctrl+D) and this page together.\n` +
    `Searches: ${s.left} of ${s.of} left (its ${win(s.window)} limit)\nItem looks: ${f.left} of ${f.of} left (its ${win(f.window)} limit)` +
    (blocked ? `\n\nThe site asked to slow down: wait ${blocked}s before searching again.` : "");
  return (
    <div className={`tside-room ${low ? "low" : ""}`} title={tip}>
      <span>{blocked ? <>Trade site: wait <b>{blocked}s</b> before searching</>
        : <>Trade site: <b>{s.left}</b> search{s.left === 1 ? "" : "es"} left · <b>{f.left}</b> item looks</>}</span>
      <span className="tside-room-bar"><span style={{ width: `${s.of ? Math.round((100 * s.left) / s.of) : 100}%` }} /></span>
    </div>
  );
}

function HitRow({ h, sub, extra, tip, onClick, onRemove }: { h: Hit; sub: string; extra?: string; tip: string; onClick: () => void; onRemove?: () => void }) {
  return (
    <div className="tside-row" title={tip} onClick={(e) => { if (!(e.target as HTMLElement).closest("button")) onClick(); }}>
      {h.art ? <img src={h.art} alt="" width={32} height={32} loading="lazy" /> : <ItemIcon name={h.base} base={h.base} size={32} />}
      <div className="tside-text">
        <span className="tside-nm">{h.name}{h.base && h.base !== h.name ? <span className="muted"> · {h.base}</span> : null}</span>
        <span className="tside-sub">{sub}</span>
        {extra && <span className="tside-sub">{extra}</span>}
      </div>
      {onRemove && <span className="tside-acts"><button title="Unpin" onClick={onRemove}>×</button></span>}
    </div>
  );
}

/** Saved searches by folder, then pinned items. */
function Favourites({ lists, league, p2, edit, openSearch, openHit }: { lists: Lists; league: string | null; p2: boolean;
  edit: (op: Record<string, unknown>) => void; openSearch: (s: Search, newTab?: boolean) => void; openHit: (h: Hit) => void }) {
  const [renaming, setRenaming] = useState<{ id: string; what: "rename" | "folder"; text: string } | null>(null);
  const [shut, setShut] = usePersist<Record<string, boolean>>(`trade.fav.shut${p2 ? ".poe2" : ""}`, {});
  const folders = [...new Set(lists.saved.map((s) => s.folder ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
  const save = () => {
    if (!renaming) return;
    edit({ t: renaming.what, id: renaming.id, name: renaming.text });
    setRenaming(null);
  };
  const moved = (s: Search) => !!league && !!s.league && s.league !== league && !PERMANENT.test(s.league);
  return (
    <div className="tside-list">
      {lists.saved.length === 0 && lists.pins.length === 0 && (
        <p className="tside-empty">Press <b>☆ Save this search</b> above the trade site's results (or ♡ in Recent) to keep a search here. Put them in folders.
          Items you <b>☆ Pin</b> show here too. A search saved in an old league opens in the league you play now.</p>
      )}
      {folders.map((f) => {
        const its = lists.saved.filter((s) => (s.folder ?? "") === f);
        const k = f || "\u0000";
        return (
          <section key={k}>
            <button className="tside-group" onClick={() => setShut({ ...shut, [k]: !shut[k] })} aria-expanded={!shut[k]}>
              <span>{shut[k] ? "▸" : "▾"} {f || (folders.length > 1 ? "Not in a folder" : "Saved searches")}</span><span>{its.length}</span>
            </button>
            {!shut[k] && its.map((s) => (
              <div key={s.id}>
                <div className="tside-row" title={`${s.label}${moved(s) ? `\n\nSaved in ${s.league}: opens in ${league}.` : ""}\n\nClick to run it here.`}
                  onClick={(e) => { if (!(e.target as HTMLElement).closest("button, select")) openSearch(s); }}>
                  <div className="tside-text">
                    <span className="tside-nm">{s.label}</span>
                    <span className="tside-sub">{moved(s) ? `opens in ${league}` : s.league || "saved"} · saved {ago(s.at)}</span>
                  </div>
                  <span className="tside-acts">
                    <button title="Run it in a new tab" onClick={() => openSearch(s, true)}>⧉</button>
                    <button title="Rename it" onClick={() => setRenaming({ id: s.id, what: "rename", text: s.label })}>✎</button>
                    <button title="Put it in a folder" onClick={() => setRenaming({ id: s.id, what: "folder", text: s.folder ?? "" })}>▤</button>
                    <button title="Remove it from Favourites" onClick={() => edit({ t: "unsave", id: s.id })}>×</button>
                  </span>
                </div>
                {renaming?.id === s.id && (
                  <div className="tside-edit">
                    <input className="text" autoFocus value={renaming.text} list={renaming.what === "folder" ? "tside-folders" : undefined}
                      placeholder={renaming.what === "folder" ? "Folder name (empty: no folder)" : "Its name"}
                      onChange={(e) => setRenaming({ ...renaming, text: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setRenaming(null); }} />
                    <button className="primary small" onClick={save}>{renaming.what === "folder" ? "Move" : "Rename"}</button>
                  </div>
                )}
              </div>
            ))}
          </section>
        );
      })}
      <datalist id="tside-folders">{folders.filter(Boolean).map((f) => <option key={f} value={f} />)}</datalist>
      {lists.pins.length > 0 && (
        <section>
          <button className="tside-group" onClick={() => setShut({ ...shut, "\u0001": !shut["\u0001"] })} aria-expanded={!shut["\u0001"]}>
            <span>{shut["\u0001"] ? "▸" : "▾"} Pinned items</span><span>{lists.pins.length}</span>
          </button>
          {!shut["\u0001"] && lists.pins.map((h) => <HitRow key={h.id} h={h} sub={[h.price, h.seller, `pinned ${ago(h.at)}`].filter(Boolean).join(" · ")}
            tip={`${[h.name, h.base !== h.name ? h.base : "", ...h.mods].filter(Boolean).join("\n")}\n\nClick: back to the search it came from.`}
            onClick={() => openHit(h)} onRemove={() => edit({ t: "unpin", id: h.id })} />)}
        </section>
      )}
    </div>
  );
}

/** Step 7: your Path of Building build's gear, one trade search per slot (the same Buy as My build: the base and its
 *  mods, wearable at the stage's level). Starts at the stage you're at; the picker only changes what's shown here. */
function BuildGear() {
  const [st, setSt] = useState<PobState | null | undefined>(undefined);
  const [pick, setPick] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => invoke<PobState | null>("pob_get").then((s) => { if (live) setSt(s); }).catch(() => { if (live) setSt(null); });
    load();
    const un = listen("pob-stage", load);
    return () => { live = false; un.then((f) => f()).catch(() => {}); };
  }, []);
  if (st === undefined) return <div className="tside-list"><p className="tside-empty">Reading your build…</p></div>;
  if (!st || !st.build.stages.length) return (
    <div className="tside-list">
      <p className="tside-empty">No build yet. Add your Path of Building build on My build, and its gear shows here: one search per slot.</p>
      <button className="small" onClick={() => invoke("open_editor", { tab: "build" }).catch(() => {})}>Open My build</button>
    </div>
  );
  const i = Math.min(pick ?? st.stage, st.build.stages.length - 1);
  const stage = st.build.stages[i];
  const gear = stage.gear.filter((g) => g.copy);
  return (
    <>
      <div className="tside-head">
        <select className="twish-pick" value={i} aria-label="Which stage of your build" onChange={(e) => setPick(Number(e.target.value))}>
          {st.build.stages.map((s, k) => <option key={k} value={k}>{s.title}{k === st.stage ? " (now)" : ""}</option>)}
        </select>
      </div>
      <div className="tside-list">
        {gear.length === 0 && <p className="tside-empty">This stage has no gear in Path of Building.</p>}
        {gear.map((g) => (
          <div key={g.slot} className="tside-row tbuild-row" title={[g.name, g.base !== g.name ? g.base : "", ...g.lines].filter(Boolean).join("\n")}>
            <ItemIcon name={g.rarity === "unique" ? g.name : null} base={g.base} size={32} />
            <div className="tside-text">
              <span className="tside-sub">{slotName(g.slot)}</span>
              <span className="tside-nm" style={{ color: RARITY[g.rarity] ?? undefined }}>{g.name}</span>
              {g.base !== g.name && <span className="tside-sub">{g.base}</span>}
            </div>
            <span className="tbuild-buy"><BuyButton it={g} stage={stage.title} /></span>
          </div>
        ))}
      </div>
    </>
  );
}
