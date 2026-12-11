/** Web tools (11 Dec 2026): websites shown inside Lodestone so he never alt-tabs out of the game. They must look
 *  exactly like the real website (his rule). To add a site: add it here and to `SITES` in
 *  src-tauri/src/webtools.rs (same id), and give it an icon and colour in App.tsx (the sidebar reads this list). */
export type WebToolId = "solvedexile" | "mobalytics" | "trade";

export type WebTool = {
  id: WebToolId;
  name: string;
  /** Sidebar hover tip and page subtitle. */
  hint: string;
  /** The note in the bar: who makes it. */
  by: string;
  /** Browser extensions can be added to it (its own browser storage). */
  extensions?: boolean;
};

export const WEB_TOOLS: WebTool[] = [
  { id: "solvedexile", name: "Solved Exile", by: "A fan site by the Solved Exile team, not made by Lodestone.",
    hint: "Solved Exile's PoE 1 and PoE 2 build planner, inside Lodestone. Sign in once, it stays signed in" },
  { id: "mobalytics", name: "Mobalytics", by: "A fan site by Mobalytics, not made by Lodestone.",
    hint: "Build guides on Mobalytics. Open a guide and press Add this guide: its stages, searches, gems and quest rewards go to My build" },
  { id: "trade", name: "Trade site", extensions: true, by: "pathofexile.com's trade site (by Grinding Gear Games), shown in Lodestone.",
    hint: "The official trade site, for the game you're in (PoE 1 or PoE 2), signed in with your pathofexile.com login. Add trade extensions too" },
];
