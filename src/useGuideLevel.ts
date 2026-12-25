import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { guideLevel, type LogChar } from "./forLevel";
import { ascendanciesOf } from "./guidePob";
import type { Guide } from "./mobaGuide";

/** The level of the character this guide is for, from the game's log ([`guideLevel`]); null when there is none yet.
 *  Guides for every class, and PoE 1 class guides without an ascendancy, follow your newest character. */
export function useGuideLevel(g: Guide | null | undefined): number | null {
  const [chars, setChars] = useState<LogChar[] | null>(null);
  useEffect(() => {
    let on = true;
    const load = () => invoke<LogChar[]>("log_characters").then((c) => { if (on) setChars(c); }).catch(() => {});
    load();
    const un = listen("char-level", load);
    return () => { on = false; un.then((f) => f()).catch(() => {}); };
  }, []);
  if (!g) return null;
  const anyone = /\ball classes\b/i.test(g.title) || (g.game === "Poe1" && !g.asc);
  return anyone ? guideLevel(chars, "", "") : guideLevel(chars, g.cls, g.asc, ascendanciesOf(g.cls));
}
