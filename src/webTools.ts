/** Web tools (11 Dec 2026): fan websites shown inside Lodestone so he never alt-tabs out of the game.
 *  To add a site: add it here and to `SITES` in src-tauri/src/webtools.rs (same id), and give it a sidebar entry
 *  (App.tsx reads this list). */
export type WebToolId = "solvedexile" | "mobalytics";

export type WebTool = {
  id: WebToolId;
  name: string;
  /** Sidebar hover tip and page subtitle. */
  hint: string;
  /** Shown in the address line before the site has loaded. */
  home: string;
  /** Who makes it (the fan-site note under the page title). */
  by: string;
};

export const WEB_TOOLS: WebTool[] = [
  { id: "solvedexile", name: "Solved Exile", home: "https://app.solvedexile.com/", by: "the Solved Exile team",
    hint: "Solved Exile's PoE 1 and PoE 2 build planner, inside Lodestone. Sign in once, it stays signed in" },
  { id: "mobalytics", name: "Mobalytics", home: "https://mobalytics.gg/poe-2/builds", by: "Mobalytics",
    hint: "Build guides on Mobalytics. Open a guide and press Add this guide: its stages, searches, gems and quest rewards go to My build" },
];
