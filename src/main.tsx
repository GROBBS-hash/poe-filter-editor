import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import QuickMenu from "./QuickMenu";
import App from "./App";
import BuildOverlay from "./BuildOverlay";
import TradeWindow from "./TradeWindow";
import TradesWindow from "./TradesWindow";
import EarningsWindow from "./EarningsWindow";
import AtlasOverlay from "./AtlasOverlay";
import { BatchWindow } from "./Batch";
import PriceSearch from "./PriceSearch";
import { SplitsWindow } from "./Splits";
import { ChallengesWindow } from "./Challenges";
import { NextWindow } from "./NextSteps";
import { ShopTabWindow } from "./ShopTab";
import { MercWindow } from "./Merc";
import { AltarMarks, ChoiceWindow, LevelWindow, NotesWindow, SearchesWindow, SheetWindow, TrackerWindow } from "./Play";
import GuideTreeWindow from "./GuideTreeWindow";
import { RuneshapeWindow, WarSpoilsWindow } from "./Runeshape";
import { ExchangeHelper } from "./ExchangeHelper";
import { GameNote } from "./GoldRares";
import { VoiceWindow } from "./Voice";
import TradePin from "./TradePin";
import "./styles.css";
import "./eclipse.css";
import "./fonts.css";
import { startFonts } from "./fonts";
import { startOwnKey } from "./ownKey";

const label = getCurrentWindow().label;
const StashBox = () => <div className="stashbox" />;
const PLAY: Record<string, () => React.ReactElement> = { stashbox: StashBox, altar: AltarMarks, runeshape: () => <RuneshapeWindow />, warspoils: () => <WarSpoilsWindow />, exchange: () => <ExchangeHelper />, voice: VoiceWindow, choice: ChoiceWindow, level: LevelWindow, tracker: TrackerWindow, searches: SearchesWindow, sheet: SheetWindow, notes: NotesWindow, splits: SplitsWindow, challenges: ChallengesWindow, next: NextWindow, shoptab: ShopTabWindow, merc: MercWindow };
document.body.classList.add(label === "overlay" || label === "build" || label === "trade" || label === "trades" || label === "earnings" || label === "atlas" || label === "batch" || label === "pricesearch" || label === "gamenote" || label === "tradepin" || label in PLAY ? "overlay" : "main");
if (label === "trade") document.body.classList.add("scroll");
startFonts();
// A window over the game with nothing drawn in it can't be seen and still takes the mouse (26 Dec 2026: "I can't mouse over any
// item in the left side of my screen"). Empty for a few looks in a row: put away, and noted in overlays.log. Not the ones the mouse
// goes through.
if (document.body.classList.contains("overlay") && !["stashbox", "altar", "runeshape", "warspoils", "exchange", "gamenote", "voice"].includes(label)) {
  const looks = ["trade", "build", "overlay", "atlas", "pricesearch", "choice"].includes(label) ? 8 : 2; // these may still be fetching
  let blank = 0;
  setInterval(async () => {
    const drawn = Array.from(document.getElementById("root")!.children).some((x) => { const b = x.getBoundingClientRect(); return b.width > 2 && b.height > 2; });
    if (drawn || !(await getCurrentWindow().isVisible().catch(() => false))) { blank = 0; return; }
    if (++blank < looks) return;
    blank = 0;
    getCurrentWindow().hide().then(() => invoke("overlay_note", { text: `${label} was open with nothing in it: put away` })).catch(() => {});
  }, 1500);
}

// Windows that come up by themselves over the game fade in, so they don't startle. The ones he opens with a key (F2, Ctrl+D,
// F6...) are there at once: an opening animation on something pressed hundreds of times a day only feels slow (DESIGN.md, Motion).
if (["trades", "gamenote", "merc", "choice", "warspoils", "exchange", "runeshape"].includes(label)) {
  const pop = () => {
    const r = document.getElementById("root");
    if (!r) return;
    r.classList.remove("pop-in");
    void r.offsetWidth;
    r.classList.add("pop-in");
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") pop(); });
  for (const ev of ["price-check", "item-picked", "build-shown", "play-shown", "choice-read", "pricesearch-shown"]) listen(ev, pop);
  pop();
}
startOwnKey(label);
const Play = PLAY[label];
createRoot(document.getElementById("root")!).render(Play ? <Play /> : label === "overlay" ? <QuickMenu /> : label === "build" ? <BuildOverlay /> : label === "trade" ? <TradeWindow /> : label === "trades" ? <TradesWindow /> : label === "earnings" ? <EarningsWindow /> : label === "atlas" ? <AtlasOverlay /> : label === "batch" ? <BatchWindow /> : label === "pricesearch" ? <PriceSearch /> : label === "guidetree" ? <GuideTreeWindow /> : label === "gamenote" ? <GameNote /> : label === "tradepin" ? <TradePin /> : <App />);
