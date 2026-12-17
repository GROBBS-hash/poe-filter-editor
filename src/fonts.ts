// The app's font (Settings › Looks › Font, 17 Dec 2026: GROBBS saw the trade site and asked for its font and a picker).
// A choice sets three CSS variables on <html>: --ui-font (all text), --ec-display (page titles) and, left alone here,
// --game-font (card headings, item names, label previews: always Fontin SmallCaps, see fonts.css).
// Every window runs applyFont() at start; a change in Settings reaches the others through the "storage" event.

export const FONT_KEY = "app.font";
/** "0": the windows over the game keep the Eclipse font whatever the main window uses. */
export const FONT_INGAME_KEY = "app.font.ingame";
/** He picked the trade-site look as the default (17 Dec, mock-up B). */
export const DEFAULT_FONT = "trade";
/** What the windows over the game use when "in game too" is off. */
const PLAIN_FONT = "eclipse";

const INTER = `"Inter Variable", "Segoe UI", sans-serif`;
const CINZEL = `"Cinzel", Georgia, serif`;
const SMALLCAPS = `"Fontin SmallCaps", "Alegreya SC", Georgia, serif`;
/** The UI faces are the same files a little bigger for running text (fonts.css). */
const SMALLCAPS_TEXT = `"Fontin SmallCaps UI", "Alegreya SC", Georgia, serif`;
const FONTIN_TEXT = `"Fontin UI", Georgia, serif`;
const SEGOE = `"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
const SEGOE_DISPLAY = `"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif`;

export type FontChoice = { id: string; name: string; what: string; ui: string; display: string };
export const FONTS: FontChoice[] = [
  { id: "eclipse", name: "Eclipse", what: "Clean modern text (Inter) with Cinzel page titles", ui: INTER, display: CINZEL },
  { id: "trade", name: "Trade site", what: "The game's own lettering, Fontin SmallCaps, everywhere, like pathofexile.com/trade", ui: SMALLCAPS_TEXT, display: SMALLCAPS },
  { id: "fontin", name: "Game, easier to read", what: "Fontin with normal small letters for text, the game's small caps for titles", ui: FONTIN_TEXT, display: SMALLCAPS },
  { id: "plain", name: "Windows", what: "Segoe UI, Windows' own font: the plainest", ui: SEGOE, display: SEGOE_DISPLAY },
];

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export const currentFont = () => { const v = read(FONT_KEY); return FONTS.some((f) => f.id === v) ? v! : DEFAULT_FONT; };
export const fontInGame = () => read(FONT_INGAME_KEY) !== "0";

/** Puts the picked font on this window (a window over the game keeps Eclipse when "in game too" is off). */
export function applyFont() {
  const overGame = document.body.classList.contains("overlay");
  const id = overGame && !fontInGame() ? PLAIN_FONT : currentFont();
  const f = FONTS.find((x) => x.id === id) ?? FONTS[0];
  const root = document.documentElement;
  root.dataset.font = f.id;
  root.style.setProperty("--ui-font", f.ui);
  root.style.setProperty("--ec-display", f.display);
}

/** Settings: keep the choice and show it here at once (other windows hear it through "storage"). */
export function setFont(id: string, inGame?: boolean) {
  try {
    localStorage.setItem(FONT_KEY, id);
    if (inGame !== undefined) localStorage.setItem(FONT_INGAME_KEY, inGame ? "1" : "0");
  } catch { /* not kept */ }
  applyFont();
}

let listening = false;
/** Call once per window, after its body class (main / overlay) is set. */
export function startFonts() {
  applyFont();
  if (listening) return;
  listening = true;
  window.addEventListener("storage", (e) => { if (e.key === FONT_KEY || e.key === FONT_INGAME_KEY || e.key === null) applyFont(); });
}
