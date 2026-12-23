import { invoke } from "@tauri-apps/api/core";
import { CURS, resellKey, type Bought, type Cur, type Paid, type Rates } from "./resellStore";
import { PRICE_AGE, pricesKey, rollPrice, type LivePrice, type RollAnswer } from "./wishPrices";

/** What the shop key (Alt+S, PoE 2, 23 Dec 2026) lists something for. A little under typical (`askChaos`). In this order: your last Ctrl+D
 *  on it, its Resell price by your rolls, else the trade site is asked, by its rolls. */

const read = <T,>(key: string, none: T): T => { try { return (JSON.parse(localStorage.getItem(key) || "null") as T) ?? none; } catch { return none; } };

type Asked = { n: number; cur: string; chaos: number | null };
/** A price check's: `n` and `cur` are Sell now, `ask` (chaos) what to ask. */
type Kept = Asked & { ask?: number; divine?: number | null; exalted?: number | null };
type Checked = Kept & { text: string; name: string; at: number };
const CHECKED = "shop.checked";
/** A price check counts for this long. */
const CHECK_AGE = 60 * 60_000;

/** The same item, whether or not it has a price note on it, however its lines end. */
export const same = (t: string) => t.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^-+$/.test(l) && !/^Note:/i.test(l)).join("\n");
export const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const nameOf = (it: { name?: string | null; base_type: string }) => plain(`${it.name ?? ""}${it.base_type}`);

/** What to ask, from Sell now (`p`, the seller's own money) and `ask` in chaos: Sell now as it is when they're the same. */
export function askWhole(p: Asked, ask: number | null | undefined, r: Rates): Paid | null {
  const higher = ask != null && p.chaos != null && ask > p.chaos * 1.001;
  return (higher ? wholePrice({ n: 0, cur: "", chaos: ask }, r) : null) ?? wholePrice(p, r);
}

/** Your Ctrl+D price for exactly this item, from the last hour: Sell from my bag uses it before asking the trade site. */
export function checkedPrice(raw: string): LivePrice | null {
  const text = same(raw), c = read<Checked[]>(CHECKED, []).filter((x) => x.text === text && Date.now() - x.at < CHECK_AGE).pop();
  return c ? { at: c.at, total: 1, typical: c.chaos ?? undefined, divine: c.divine ?? undefined, exalted: c.exalted ?? undefined, rolls: { list: { n: c.n, cur: c.cur }, ask: c.ask, loose: 0, sellers: 0, by: [] } } : null;
}

/** Ctrl+D's price, kept for the shop key. */
export function keepChecked(raw: string, item: { name?: string | null; base_type: string }, p: Kept) {
  const text = same(raw);
  const list = read<Checked[]>(CHECKED, []).filter((c) => c.text !== text && Date.now() - c.at < CHECK_AGE);
  try { localStorage.setItem(CHECKED, JSON.stringify([...list, { ...p, text, name: nameOf(item), at: Date.now() }].slice(-30))); } catch { /* not kept */ }
}

/** A price the shop takes: a whole number of divine, chaos or exalted. One the seller asked as it is; anything else (half a
 *  divine, 3 regal) in the biggest orb that loses less than a twentieth by rounding down. Null when it can't be told. */
export function wholePrice(p: Asked, r: Rates): Paid | null {
  if (CURS.includes(p.cur as Cur) && Number.isInteger(p.n) && p.n > 0) return { n: p.n, cur: p.cur as Cur };
  const per: Record<Cur, number | undefined> = { chaos: 1, divine: r.divine, exalted: r.exalted };
  const own = per[p.cur as Cur];
  const chaos = p.chaos ?? (own ? p.n * own : null);
  if (!chaos || chaos <= 0) return null;
  const orbs = CURS.filter((c) => (per[c] ?? 0) > 0).sort((a, b) => per[b]! - per[a]!);
  for (const cur of orbs) {
    const q = chaos / per[cur]!, n = Math.floor(q + 1e-6);
    if (n >= 1 && (q - n) / q < 0.05) return { n, cur };
  }
  const last = orbs[orbs.length - 1];
  return { n: Math.max(1, Math.floor(chaos / per[last]! + 1e-6)), cur: last };
}

export type ShopAsk = { id: number; text: string; name: string; poe2: boolean; league: string };
type ShopAnswer = { n?: number; cur?: Cur; from?: string; error?: string };

/** `text`: the item as the game copied it ("" when it didn't); `name`: as the price box shows it. */
export async function shopPrice(a: ShopAsk): Promise<ShopAnswer> {
  const text = same(a.text), name = plain(a.name);
  const stack = Number(/^Stack Size: ([\d,.]+)/m.exec(a.text)?.[1].replace(/[,.]/g, "") ?? 1);
  if (stack > 1) return { error: `That's a stack of ${stack}: price stacks by hand for now` };
  const prices = read<Record<string, LivePrice>>(pricesKey(a.poe2), {});
  const known = Object.values(prices).filter((p) => p.divine).sort((x, y) => y.at - x.at)[0];
  const rates: Rates = { divine: known?.divine, exalted: known?.exalted };
  const say = (p: Asked, ask: number | undefined, r: Rates, from: string): ShopAnswer => { const w = askWhole(p, ask, r); return w ? { ...w, from } : { error: `The price is ${p.n} ${p.cur}: fill it in by hand` }; };

  // By its text when there is one: two of the same unique can be worth very different amounts.
  const checks = read<Checked[]>(CHECKED, []).filter((c) => Date.now() - c.at < CHECK_AGE && (text ? c.text === text : !!name && c.name === name));
  if (!text && new Set(checks.map((c) => c.text)).size > 1) return { error: "You price checked more than one of these, so it's not clear which this is: price it by hand" };
  const c = checks[checks.length - 1];
  if (c) return say(c, c.ask, { divine: c.divine ?? rates.divine, exalted: c.exalted ?? rates.exalted }, c.ask && c.ask > (c.chaos ?? 0) * 1.001 ? "a bit under typical, your price check" : "the cheapest, your price check");

  const mine = read<Bought[]>(resellKey(a.poe2), []).filter((b) => !b.sold && b.item && (text ? same(b.item) === text : !!name && (name === plain(b.name) || name.startsWith(plain(b.name)))));
  if (mine.length === 1) {
    const lp = prices[`${a.league}|mine:${mine[0].id}:${mine[0].itemAt}`];
    if (lp?.rolls && Date.now() - lp.at < PRICE_AGE) return say({ ...lp.rolls.list, chaos: lp.typical ?? null }, lp.rolls.ask, lp, "Resell, your rolls");
  }
  const item = a.text || (mine.length === 1 ? mine[0].item! : "");
  if (!item) return { error: "The game won't say what's in the box. Close it, hover the item in your bag and press the key there" };
  try {
    const r = await invoke<RollAnswer>("roll_price", { text: item, league: a.league, poe2: a.poe2 });
    const p = rollPrice(r);
    if (!p?.rolls) return { error: "Nobody is selling one like it: price it by hand" };
    const n = p.rolls.sellers;
    return say({ ...p.rolls.list, chaos: p.typical ?? null }, p.rolls.ask, p, `${p.rolls.ask! > p.typical! * 1.001 ? "a bit under typical," : "cheapest of"} ${n} ${n === 1 ? "seller" : "sellers"}${p.rolls.loose ? ", rolls near yours" : ""}${p.rolls.by.length < r.rolls.length ? `, for ${p.rolls.by.length} of its ${r.rolls.length} mods` : ""}`);
  } catch (e) {
    return { error: String(e) === "busy" ? "The trade site needs a short rest: try again in half a minute" : String(e) };
  }
}

export async function answerShop(a: ShopAsk) {
  const answer = await shopPrice(a).catch((e): ShopAnswer => ({ error: String(e) }));
  invoke("shop_answer", { id: a.id, answer }).catch(() => {});
}
