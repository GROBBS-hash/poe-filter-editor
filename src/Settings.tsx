import { KeysWorking } from "./KeysCheck";
import { SellersCard } from "./TradeExtras";
import { GuardRow } from "./SafetyNet";
import { Tip } from "./Help";
import ErrorBoundary from "./ErrorBoundary";
import { pageTop } from "./SideList";
import { PageLoading } from "./Loading";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import PhoneSettings from "./Phone";
import { TW_LAYOUTS, TW_LAYOUT_KEY, TW_STYLES, TW_STYLE_KEY } from "./TradeWindow";
import { TrackerSettings } from "./Play";
import { hotkey } from "./hotkeys";
import { VoiceSettings } from "./Voice";
import LeaguePicker from "./League";
import { DEFAULT_FONT, FONTS, currentFont, fontInGame, setFont } from "./fonts";

type Settings = {
  key_quick_edit: string; key_batch: string; key_reload: string; key_cycle: string; key_build: string; key_price?: string; key_atlas?: string;
  cycle_enabled: boolean; fallback_area_level: number; claude_api_key: string; map_avoid?: string[] | null;
  trade_helper?: boolean; thanks_message?: string; chat_keys?: { key: string; command: string }[];
  price_compare?: boolean; price_rolls?: boolean; price_instant_all?: boolean; price_buyout_only?: boolean; hide_avoided?: boolean; price_challenges?: boolean; build_with_tree?: boolean; key_tree?: string;
  key_level?: string; key_tracker?: string; key_searches?: string; key_sheet?: string; key_notes?: string; key_splits?: string; key_challenges?: string; key_next?: string; key_wiki?: string; key_read?: string; key_find?: string; key_shop?: string; key_shoptab?: string; key_voice?: string; key_editor?: string; key_live_hit?: string;
  clicker_autostart?: boolean; clicker_script?: string;
  hide_guard_chaos?: number;
  hide_guard_unit?: string;
  hide_guard_poe2?: number;
  hide_guard_poe2_unit?: string;
};
const CHAT_IDEAS = ["/hideout", "/kingsmarch", "/menagerie", "/delve", "/exit", "/invite", "/kick", "/afk", "/remaining"];

/** Map mods you can't run are one list on the Map mods page: Ctrl+D shows them in red and the map stash search hides them. */
function MapCheckLink() {
  return (
    <div className="card">
      <h2>Map check</h2>
      <p className="muted small">Mods you can't run are set on the Map mods page; Ctrl+D and the stash search both use them.</p>
      <div className="row"><button onClick={() => window.dispatchEvent(new CustomEvent("goto-tab", { detail: "maps" }))}>Open the Map mods page</button></div>
    </div>
  );
}

/** Click the box, then press the key (or key combo) you want. */
function KeyBox({ value, onChange, disabled }: { value: string; onChange: (k: string) => void; disabled?: boolean }) {
  const [listening, setListening] = useState(false);
  return (
    <input className={`keybox ${listening ? "on" : ""}`} readOnly disabled={disabled}
      value={listening ? "Press a key…" : value}
      onFocus={() => setListening(true)} onBlur={() => setListening(false)}
      onKeyDown={(e) => {
        e.preventDefault();
        if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
        if (e.key === "Escape") { (e.target as HTMLInputElement).blur(); return; }
        const key = e.code.startsWith("Key") ? e.code.slice(3) : e.code.startsWith("Digit") ? e.code.slice(5) : e.key.length === 1 ? e.key.toUpperCase() : e.code;
        const combo = [e.ctrlKey && "Ctrl", e.shiftKey && "Shift", e.altKey && "Alt", key].filter(Boolean).join("+");
        onChange(combo);
        (e.target as HTMLInputElement).blur();
      }} />
  );
}

/** A hotkey's short name and how it works, from hotkeys.ts (the same words as Home and Help). */
function KeyLabel({ id }: { id: string }) {
  const h = hotkey(id);
  return <span className="key-label"><b>{h.name}</b><span>{h.how}</span></span>;
}

/** A key box with a ✕ to have no key at all (the play windows can also be opened from the Game windows page). */
function ClearableKey({ value, onChange }: { value: string; onChange: (k: string) => void }) {
  return (
    <span className="row" style={{ margin: 0, flexWrap: "nowrap" }}>
      <KeyBox value={value || "No key"} onChange={onChange} />
      {value && <button className="link" title="No key" onClick={() => onChange("")}>✕</button>}
    </span>
  );
}

/** Settings is split into parts with a small menu down the side (22 Nov 2026, GROBBS picked mock-up "Settings 1"). */
const SECTIONS: [string, string, string][] = [
  ["keys", "Hotkeys", "M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8"],
  ["price", "League and prices", "M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3"],
  ["trade", "Trading", "M4 8h13l-3-3M20 16H7l3 3"],
  ["maps", "Maps and area", "M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"],
  ["tracker", "Map tracker", "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"],
  ["phone", "Phone", "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2"],
  ["looks", "Looks", "M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.2-1.6-.4-1 .3-2 1.4-2H17a4 4 0 0 0 4-4c0-5.5-4-10.4-9-10.4zM7.5 11h.01M10 7h.01M15 7h.01"],
  ["voice", "Voice", "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"],
  ["ai", "AI (optional)", "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"],
];
const SEC_KEY = "settings.section";

export default function SettingsPage() {
  const [sec, setSec] = useState(() => { try { const v = localStorage.getItem(SEC_KEY); return SECTIONS.some(([k]) => k === v) ? v! : "keys"; } catch { return "keys"; } });
  const pickSec = (k: string) => { setSec(k); try { localStorage.setItem(SEC_KEY, k); } catch { /* not kept */ } pageTop(); };
  const [s, setS] = useState<Settings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { invoke<Settings>("get_settings").then(setS).catch((e) => setMsg(String(e))); }, []);
  // Saves by itself a moment after a change, like every other page (28 Nov 2026: Settings was the only page with a Save button).
  useEffect(() => {
    if (!s || !dirty) return;
    const t = window.setTimeout(() => {
      invoke("save_settings", { settings: s }).then(() => { setDirty(false); setMsg("Saved."); }).catch((e) => setMsg(String(e)));
    }, 700);
    return () => window.clearTimeout(t);
  }, [s, dirty]);
  if (!s) return msg ? <div className="card">{msg}</div> : <PageLoading />;
  const set = (patch: Partial<Settings>) => { setS({ ...s, ...patch }); setDirty(true); setMsg(""); };

  return (
    <div className="set-layout">
      <nav className="set-nav" aria-label="Settings sections">
        {SECTIONS.map(([k, name, ico]) => (
          <button key={k} className={sec === k ? "on" : ""} onClick={() => pickSec(k)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ico} /></svg>
            {name}
          </button>
        ))}
      </nav>
      <div className="set-body">
      <ErrorBoundary key={sec} where={`Settings, “${SECTIONS.find(([k]) => k === sec)?.[1] ?? sec}”`} onError={() => { try { localStorage.removeItem(SEC_KEY); } catch { /* fine */ } }}>
      {sec === "tracker" && <TrackerSettings />}
      {sec === "phone" && <PhoneSettings />}
      {sec === "looks" && <><FontPick /><MainLook /><div className="card"><PriceLook /></div></>}
      {sec === "keys" && <div className="card">
        <h2>Hotkeys</h2>
        <p className="muted small">Click a box and press the key you want. Pick keys the game and your other tools don't use.</p>
        <div className="set-grid">
          <KeyLabel id="key_quick_edit" /><KeyBox value={s.key_quick_edit} onChange={(k) => set({ key_quick_edit: k })} />
          <KeyLabel id="key_batch" /><KeyBox value={s.key_batch} onChange={(k) => set({ key_batch: k })} />
          <KeyLabel id="key_reload" /><KeyBox value={s.key_reload} onChange={(k) => set({ key_reload: k })} />
          <KeyLabel id="key_price" /><KeyBox value={s.key_price ?? "Ctrl+D"} onChange={(k) => set({ key_price: k })} />
          <KeyLabel id="key_find" /><ClearableKey value={s.key_find ?? "Alt+F"} onChange={(k) => set({ key_find: k })} />
          <KeyLabel id="key_wiki" /><ClearableKey value={s.key_wiki ?? "Alt+W"} onChange={(k) => set({ key_wiki: k })} />
          <KeyLabel id="key_read" /><ClearableKey value={s.key_read ?? "Alt+R"} onChange={(k) => set({ key_read: k })} />
          <KeyLabel id="key_live_hit" /><ClearableKey value={s.key_live_hit ?? "Alt+L"} onChange={(k) => set({ key_live_hit: k })} />
          <KeyLabel id="key_shop" /><ClearableKey value={s.key_shop ?? "Alt+S"} onChange={(k) => set({ key_shop: k })} />
          <KeyLabel id="key_shoptab" /><ClearableKey value={s.key_shoptab ?? "Alt+P"} onChange={(k) => set({ key_shoptab: k })} />
          <KeyLabel id="key_voice" /><ClearableKey value={s.key_voice ?? "Alt+V"} onChange={(k) => set({ key_voice: k })} />
          <KeyLabel id="key_editor" /><ClearableKey value={s.key_editor ?? "`"} onChange={(k) => set({ key_editor: k })} />
          <KeyLabel id="key_build" /><KeyBox value={s.key_build ?? "F6"} onChange={(k) => set({ key_build: k })} />
          <KeyLabel id="key_atlas" /><KeyBox value={s.key_atlas ?? "F7"} onChange={(k) => set({ key_atlas: k })} />
          <KeyLabel id="key_level" /><ClearableKey value={s.key_level ?? "F8"} onChange={(k) => set({ key_level: k })} />
          <KeyLabel id="key_tracker" /><ClearableKey value={s.key_tracker ?? "F9"} onChange={(k) => set({ key_tracker: k })} />
          <KeyLabel id="key_searches" /><ClearableKey value={s.key_searches ?? "F10"} onChange={(k) => set({ key_searches: k })} />
          <KeyLabel id="key_sheet" /><ClearableKey value={s.key_sheet ?? "F11"} onChange={(k) => set({ key_sheet: k })} />
          <KeyLabel id="key_notes" /><ClearableKey value={s.key_notes ?? ""} onChange={(k) => set({ key_notes: k })} />
          <KeyLabel id="key_splits" /><ClearableKey value={s.key_splits ?? ""} onChange={(k) => set({ key_splits: k })} />
          <KeyLabel id="key_next" /><ClearableKey value={s.key_next ?? "Alt+N"} onChange={(k) => set({ key_next: k })} />
          <KeyLabel id="key_challenges" /><ClearableKey value={s.key_challenges ?? ""} onChange={(k) => set({ key_challenges: k })} />
          <label className="check"><input type="checkbox" checked={s.cycle_enabled} onChange={(e) => set({ cycle_enabled: e.target.checked })} />
            <span className="key-label"><b>{hotkey("key_cycle").name}</b><span>{hotkey("key_cycle").how} Off until you tick it.</span></span></label>
          <KeyBox value={s.key_cycle} disabled={!s.cycle_enabled} onChange={(k) => set({ key_cycle: k })} />
          <label className="check"><input type="checkbox" checked={s.build_with_tree ?? false} onChange={(e) => set({ build_with_tree: e.target.checked })} />
            <span>Open the build window (on its Tree tab) when the passive skill tree is opened in game; that key or Esc closes it.
              Set the box to the game's passive tree key (P unless you changed it). The game still gets the key.</span></label>
          <KeyBox value={s.key_tree ?? "P"} disabled={!(s.build_with_tree ?? false)} onChange={(k) => set({ key_tree: k })} />
        </div>
      </div>}

      {sec === "keys" && <KeysWorking settings={s as unknown as Record<string, unknown>} />}
      {sec === "keys" && <ClickerCard s={s} set={set} />}

      {sec === "price" && <><LeaguePicker /><div className="card">
        <h2>Safety net for things you hid</h2>
        <p className="muted small">If you hid an item by name and it becomes valuable, it shows again and the editor tells you why.
          It checks every hour: when NeverSink moves the item up in his update, or when it's worth this much or more (for a
          stack you hid, the whole stack). Each game has its own limit: chaos is cheap in PoE 1 and dear in PoE 2. Pick divine
          to follow the market by itself. It's on the home page too.</p>
        <GuardRow s={s} set={set} game="Poe1" label="PoE 1: show again at" />
        <GuardRow s={s} set={set} game="Poe2" label="PoE 2: show again at" />
      </div><div className="card">
        <h2>Price check</h2>
        <p className="muted small">What the price window shows besides the price.</p>
        <label className="check"><input type="checkbox" checked={s.price_compare ?? true} onChange={(e) => set({ price_compare: e.target.checked })} />
          <span>Compare the item with the gear you're wearing (log in under Map tracker, or click "I'm wearing this" on each item) and your build guide's</span></label>
        <label className="check"><input type="checkbox" checked={s.price_rolls ?? true} onChange={(e) => set({ price_rolls: e.target.checked })} />
          <span>Show how well each mod rolled (a bar from the lowest to the highest roll)</span></label>
        <label className="check"><input type="checkbox" checked={s.price_buyout_only ?? true} onChange={(e) => set({ price_buyout_only: e.target.checked })} />
          <span>Instant buyout only: price from listings you can buy straight away, not sellers you have to whisper</span></label>
        <label className="check"><input type="checkbox" checked={s.price_instant_all ?? false} onChange={(e) => set({ price_instant_all: e.target.checked })} />
          <span>Search rares and gear straight away too
            <span className="muted small" style={{ display: "block" }}>Uniques, currency and unidentified items always search straight away. With this off
              (like Awakened), rares and gear wait for you to tick the stats you care about and press Search.</span></span></label>
        <label className="check"><input type="checkbox" checked={s.price_challenges ?? false} onChange={(e) => set({ price_challenges: e.target.checked })} />
          <span>On maps, show which league challenges the map counts for
            <span className="muted small" style={{ display: "block" }}>It can't see the Threads or Fate you'll put on the map, so it guesses 8 Threads and a tier 3 Fate.</span></span></label>
        <p className="muted small">How the price window looks is under <button className="link" onClick={() => pickSec("looks")}>Looks</button>.</p>
      </div></>}

      {sec === "trade" && <div className="card">
        <h2>Trade helper <Tip>When someone whispers to buy from you, a small list pops up with Invite, Trade, Thanks and Kick
          buttons. Each button press types one command in game, as GGG's rules allow. It turns green when the buyer is in your area.</Tip></h2>
        <p className="muted small">Invite, Trade, Thanks and Kick buttons when someone whispers to buy.</p>
        <label className="check"><input type="checkbox" checked={s.trade_helper ?? true} onChange={(e) => set({ trade_helper: e.target.checked })} />
          <span>Show incoming trade whispers</span></label>
        <div className="row">
          <span className="muted small">Thanks message</span>
          <input className="text" value={s.thanks_message ?? "thanks, good luck!"} onChange={(e) => set({ thanks_message: e.target.value })} />
        </div>
        <h3>Chat hotkeys</h3>
        <p className="muted small">One key, one command (for example Alt+H → /hideout). They only type while the game is in front.</p>
        <div className="chat-keys">
          {(s.chat_keys ?? []).map((c, i) => {
            const edit = (p: Partial<{ key: string; command: string }>) =>
              set({ chat_keys: (s.chat_keys ?? []).map((x, j) => (j === i ? { ...x, ...p } : x)) });
            return [
              <KeyBox key={"k" + i} value={c.key || "Pick a key"} onChange={(k) => edit({ key: k })} />,
              <input key={"c" + i} className="text" list="chat-ideas" value={c.command} placeholder="/hideout" onChange={(e) => edit({ command: e.target.value })} />,
              <button key={"x" + i} onClick={() => set({ chat_keys: (s.chat_keys ?? []).filter((_, j) => j !== i) })}>Remove</button>,
            ];
          })}
        </div>
        <datalist id="chat-ideas">{CHAT_IDEAS.map((c) => <option key={c} value={c} />)}</datalist>
        <div className="row"><button onClick={() => set({ chat_keys: [...(s.chat_keys ?? []), { key: "", command: "/hideout" }] })}>Add a chat hotkey</button></div>
      </div>}

      {sec === "trade" && <SellersCard hide={s.hide_avoided ?? false} setHide={(v) => set({ hide_avoided: v })} />}

      {sec === "maps" && <><MapCheckLink />

      <div className="card">
        <h2>Area level</h2>
        <p className="muted small">The app reads your current area level from the game's log. If it can't find the log, it assumes this level.</p>
        <div className="row">
          <input type="number" className="num" min={1} max={86} value={s.fallback_area_level}
            onChange={(e) => set({ fallback_area_level: Math.max(1, Math.min(86, +e.target.value || 83)) })} />
          <span className="muted small">{s.fallback_area_level >= 68 ? "(maps)" : "(campaign)"}</span>
        </div>
      </div></>}

      {sec === "voice" && <VoiceSettings><div className="key-grid"><KeyLabel id="key_voice" /><ClearableKey value={s.key_voice ?? "Alt+V"} onChange={(k) => set({ key_voice: k })} /></div></VoiceSettings>}

      {sec === "ai" && <div className="card">
        <h2>AI for the “Describe a change” box (optional)</h2>
        <p className="muted small">The box works without this for common phrases. With your own Claude API key it understands looser wording.
          Each request costs a fraction of a cent on your Anthropic account. The key is kept only on this PC.</p>
        <input className="text" type="password" placeholder="sk-ant-…" value={s.claude_api_key}
          onChange={(e) => set({ claude_api_key: e.target.value.trim() })} />
      </div>}

      {sec !== "looks" && sec !== "phone" && <div className="save-bar">
        <span className={dirty ? "muted small" : "note"} role="status">{dirty ? "Saving…" : msg === "Saved." && sec === "keys" ? "Saved. New keys work straight away." : msg || "Changes save as you make them."}</span>
      </div>}
      {(sec === "looks" || sec === "phone") && <p className="muted small">{sec === "phone" ? "Changes save as you make them." : "Looks change straight away."}</p>}
      </ErrorBoundary>
      </div>
    </div>
  );
}


/** The font for the whole app, each choice shown in its own lettering (17 Dec 2026, he asked for the trade site's font). */
/** His AutoHotkey auto-clicker starts with Lodestone (19 Dec 2026, he asked). Shows which script and whether it runs. */
function ClickerCard({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const [st, setSt] = useState<{ path: string | null; running: boolean; default_path: string } | null>(null);
  const look = () => invoke<{ path: string | null; running: boolean; default_path: string }>("clicker_status").then(setSt).catch(() => {});
  useEffect(() => { look(); const t = window.setInterval(look, 3000); return () => window.clearInterval(t); }, [s.clicker_script]);
  return (
    <div className="card">
      <h2>Auto-clicker</h2>
      <label className="check"><input type="checkbox" checked={s.clicker_autostart ?? true} onChange={(e) => set({ clicker_autostart: e.target.checked })} />
        <span>Start the auto-clicker when Lodestone starts
          <span className="muted small" style={{ display: "block" }}>Your AutoHotkey script (needs AutoHotkey installed). If it's already running, it's left alone.</span></span></label>
      <div className="set-grid" style={{ marginTop: 8 }}>
        <span className="key-label"><b>Script</b><span>Empty = autoclick-all.ahk on your Desktop</span></span>
        <input type="text" value={s.clicker_script ?? ""} placeholder={st?.default_path || "autoclick-all.ahk on the Desktop"}
          onChange={(e) => set({ clicker_script: e.target.value })} />
      </div>
      <p className="muted small" style={{ marginTop: 8 }}>
        {!st ? "Looking…" : !st.path ? "No script found there, so nothing starts." : st.running ? <>Running: {st.path}</> : <>Found, not running: {st.path}{" "}
          <button className="link" onClick={() => invoke("clicker_start").then(() => window.setTimeout(look, 1500)).catch(() => {})}>Start it now</button></>}
      </p>
    </div>
  );
}

function FontPick() {
  const [v, setV] = useState(currentFont);
  const [inGame, setInGame] = useState(fontInGame);
  const pick = (id: string) => { setV(id); setFont(id); };
  const pickInGame = (on: boolean) => { setInGame(on); setFont(v, on); };
  return (
    <div className="card">
      <h2>Font</h2>
      <p className="muted small">The lettering for the whole app. It changes straight away.</p>
      <div className="font-opts" role="radiogroup" aria-label="Font">
        {FONTS.map((f) => (
          <button key={f.id} role="radio" aria-checked={v === f.id} className={`font-opt ${v === f.id ? "sel" : ""}`} onClick={() => pick(f.id)}>
            <span className="font-opt-name" style={{ fontFamily: f.display }}>{f.name}{f.id === DEFAULT_FONT && <em>Default</em>}</span>
            <span className="font-opt-item" style={{ fontFamily: f.ui }}>Oblivion Ichor, Emerald</span>
            <span className="font-opt-mod" style={{ fontFamily: f.ui }}>11% increased Magnitude of Ailments you inflict</span>
            <span className="font-opt-num" style={{ fontFamily: f.ui }}>Item level 81 · 2× Divine Orb · 14,868 · 0.35 div</span>
            <span className="font-opt-what" style={{ fontFamily: f.ui }}>{f.what}</span>
          </button>
        ))}
      </div>
      <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={inGame} onChange={(e) => pickInGame(e.target.checked)} />
        <span>Use it in the windows over the game too
          <span className="muted small" style={{ display: "block" }}>F2, F6, F8, the price window and the rest. Untick to keep those in the Eclipse font.</span></span></label>
      <p className="muted small font-credit">Item names and card headings are always in the game's lettering. Fontin and Fontin SmallCaps are free
        fonts by Jos Buivenga (exljbris): <button className="link small" style={{ padding: 0 }} onClick={() => invoke("open_url", { url: "https://www.exljbris.com/" }).catch(() => {})}>www.exljbris.com</button></p>
    </div>
  );
}

/** The main window's look: a colour per page, or calm (plain icons, gold only for the page you're on). */
function MainLook() {
  const KEY = "app.look";
  const [v, setV] = useState(() => { try { return localStorage.getItem(KEY) || "eclipse"; } catch { return "eclipse"; } });
  const pick = (k: string) => {
    setV(k);
    try { localStorage.setItem(KEY, k); } catch { /* not kept */ }
    window.dispatchEvent(new CustomEvent("app-look", { detail: k }));
  };
  const looks: [string, string, string][] = [
    ["eclipse", "Eclipse", "Slate panels and gold accents"],
    ["colourful", "Colourful", "Each group in the menu has its own colour"],
    ["calm", "Calm", "Plain menu icons, gold only for the page you're on; Home leads with your filter"],
    ["tooltip", "Tooltip Gold", "Like the game's item tooltips: bronze frames, gold headings in the game's lettering"],
    ["mono", "Mono Amber", "Plain greys with one amber accent, no game lettering in headings"],
  ];
  return (
    <div className="card">
      <h2>Main window look</h2>
      <div className="tw-layout-pick">
        {looks.map(([k, name, what]) => (
          <label key={k} className={v === k ? "check sel" : "check"}>
            <input type="radio" name="app-look" checked={v === k} onChange={() => pick(k)} />
            <span><b>{name}</b> <span className="muted small">{what}</span></span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** The price window's look: same choice as its Style button (shared through localStorage). */
function PriceLook() {
  const [v, setV] = useState(() => { try { return localStorage.getItem(TW_STYLE_KEY) || "eclipse"; } catch { return "eclipse"; } });
  const pick = (k: string) => { setV(k); try { localStorage.setItem(TW_STYLE_KEY, k); } catch { /* not kept */ } };
  const [lay, setLay] = useState(() => { try { return localStorage.getItem(TW_LAYOUT_KEY) || "grouped"; } catch { return "grouped"; } });
  const pickLay = (k: string) => { setLay(k); try { localStorage.setItem(TW_LAYOUT_KEY, k); } catch { /* not kept */ } };
  return (
    <div className="tw-look-pick">
      <h3>Look of the price window</h3>
      <p className="muted small">Try them for a while: "More" at the bottom of the price window has Style and Layout too.</p>
      <div className="tw-looks">
        {TW_STYLES.map(([k, name, what]) => (
          <button key={k} className={`tw-look ${v === k ? "sel" : ""}`} onClick={() => pick(k)} title={what}>
            <LookPreview k={k} />
            <b>{name}</b><span className="muted small">{what}</span>
          </button>
        ))}
      </div>
      <h3>How the stats are listed</h3>
      <div className="tw-layout-pick">
        {TW_LAYOUTS.map(([k, name, what]) => (
          <label key={k} className={lay === k ? "check sel" : "check"}>
            <input type="radio" name="tw-layout" checked={lay === k} onChange={() => pickLay(k)} />
            <span><b>{name}</b> <span className="muted small">{what}</span></span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** A tiny drawing of each look (not the real window, just its shape). */
function LookPreview({ k }: { k: string }) {
  const head = <div className={`lp-head ${k === "tooltip" ? "tt" : ""}`}><i /><span /></div>;
  const price = <div className={`lp-price ${k === "price" ? "big" : ""}`}><b /><span /></div>;
  const mods = <div className="lp-mods">{[0, 1, 2, 3].map((i) => <div key={i} className={`lp-mod ${i < 2 ? "on" : ""}`}><i /><span style={{ width: `${70 - i * 9}%` }} /></div>)}</div>;
  const listings = <div className="lp-list">{[0, 1, 2].map((i) => <div key={i} className="lp-row"><b /><span />{k === "compare" && <em><u className="g" /><u className="r" /><u /></em>}</div>)}</div>;
  const spread = <div className="lp-spread">{[30, 60, 100, 70, 40, 25].map((h, i) => <i key={i} className={i === 2 ? "me" : ""} style={{ height: `${h}%` }} />)}</div>;
  return (
    <div className={`lp lp-k-${k}`} aria-hidden>
      {k === "split" ? <div className="lp-split"><div>{head}{mods}</div><div className="lp-side">{price}{spread}</div></div>
        : k === "price" ? <>{price}{spread}{head}{mods}</>
        : k === "tooltip" ? <>{head}{mods}{price}</>
        : k === "compare" ? <>{head}{price}{mods}{listings}</>
        : <>{head}{price}{mods}{listings}</>}
    </div>
  );
}