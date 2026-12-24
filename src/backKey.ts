import { pressed } from "./hotkeys";

/** Is he typing here? Tick boxes, sliders and dropdowns keep the focus after a click, but nobody types in them. */
export function typingIn(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" && !["checkbox", "radio", "range", "button", "submit", "reset", "color", "file", "image"].includes((el as HTMLInputElement).type);
}

/** Does this key press in the editor mean "back to the game" (the "Open the editor" key again)?
 *  24 Dec ("when I press tilde again, it doesn't always go back to PoE"): it did nothing with a text box, a dialog or the
 *  search open. Tilde is never part of an item name or a price, so it now goes back from anywhere except the box in
 *  Settings that records a key. Another key he may choose (a letter) still types in a text box. */
export function backToGame(e: KeyboardEvent, key: string) {
  if (e.repeat || !pressed(e, key)) return false;
  if ((e.target as HTMLElement | null)?.classList?.contains("keybox")) return false;
  return e.code === "Backquote" && !e.ctrlKey && !e.altKey ? true : !typingIn(e.target);
}
