import { invoke } from "@tauri-apps/api/core";
import { keyOf, pressed } from "./hotkeys";

/** Each window over the game and the setting that holds its key. */
const KEY: Record<string, string> = {
  build: "key_build", atlas: "key_atlas", level: "key_level", tracker: "key_tracker", searches: "key_searches", sheet: "key_sheet",
  notes: "key_notes", splits: "key_splits", challenges: "key_challenges", next: "key_next", shoptab: "key_shoptab", pricesearch: "key_find",
};

/** The key that opened a window closes it too (23 Dec 2026, he asked: F6 twice, not F6 then Esc). Normally the hotkey takes
 *  the key before this page sees it; if it gets here, the hotkey didn't, so the window hides itself. */
export function startOwnKey(label: string) {
  const setting = KEY[label];
  if (!setting) return;
  let keys: Record<string, string | undefined> = {};
  const get = () => { invoke<Record<string, string | undefined>>("get_settings").then((s) => { keys = s; }).catch(() => {}); };
  get();
  window.addEventListener("focus", get);
  window.addEventListener("keydown", (e) => {
    if (e.repeat || !pressed(e, keyOf(keys, setting))) return;
    // A plain letter or sign is typing when a text box has the keyboard.
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && (e.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable]")) return;
    e.preventDefault();
    invoke("own_key_hide", { label }).catch(() => {});
  }, true);
}
