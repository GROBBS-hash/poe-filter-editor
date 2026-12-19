import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";

/** A game data file a screen reads itself (19 Dec 2026): the copy built into the app, or a newer one the app downloaded
 * from GitHub after a game patch (core/src/datafeed.rs). Switches over when a download arrives while the screen is open. */
export function useGameData<T>(name: string, bundled: T): T {
  const [data, setData] = useState(bundled);
  useEffect(() => {
    let live = true;
    const load = () =>
      invoke<string | null>("game_data_text", { name })
        .then((t) => { if (live && t) setData(JSON.parse(t) as T); })
        .catch(() => {});
    load();
    const off = listen<string[]>("game-data-update", (e) => { if (e.payload.includes(name)) load(); });
    return () => { live = false; off.then((f) => f()); };
  }, [name]);
  return data;
}
