import { invoke } from "@tauri-apps/api/core";
import { checkSales, priceSales, salesChecked, SALES_EVERY } from "./sales";
import { lookUnsold } from "./unsold";

/** The helpers that need the trade site, run one after the other by the main window every 25 minutes (23 Dec 2026). Each asks
 *  first (paused on the Agents page, or the game is open) and says what it did. Flip and the nightly checks run in `agents_app.rs`. */
export async function runHelpers(poe2: boolean) {
  const run = async (id: string, f: () => Promise<string | null>) => {
    if (!(await invoke<boolean>("agent_may", { id }).catch(() => false))) return;
    const t = Date.now();
    const said = await f().catch(() => null);
    if (said) await invoke("agent_ran", { id, ms: Date.now() - t, said }).catch(() => {});
  };
  await run("sales", async () => {
    if (Date.now() - salesChecked(poe2) < SALES_EVERY - 5000) return null;
    const r = await checkSales(poe2, true);
    return r && (r.fresh ? `${r.fresh} new ${r.fresh === 1 ? "sale" : "sales"}` : "Nothing sold since the last look");
  });
  const league = await invoke<string>("current_trade_league").catch(() => "");
  if (!league) return;
  await run("worth", async () => {
    const r = await priceSales(poe2, league);
    return r.left === 0 && !r.done ? "Every recent sale is priced" : `${r.done} priced, ${r.left} to go`;
  });
  if (poe2) await run("unsold", () => lookUnsold(league));
}
