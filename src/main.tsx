import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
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
