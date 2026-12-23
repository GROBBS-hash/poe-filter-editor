import type { Bought, Paid, Rates } from "./resellStore";
import { askWhole, plain, same } from "./shopPrice";
import { PRICE_AGE, type LivePrice } from "./wishPrices";

/** Sell from my bag (23 Dec 2026): which things in the bag are on Resell, and what each is listed for. */

export type BagItem = { id: string; x: number; y: number; text: string; cells?: number[] };
export type Match = { bag: BagItem; b?: Bought; name: string };

/** The name and base off the game's own copy: a rare or unique has both, anything else one line. */
export function itemName(text: string): { name: string; base: string } {
  const l = text.split(/\r?\n/).map((x) => x.trim()), i = l.findIndex((x) => x.startsWith("Rarity:"));
  const first = i < 0 ? "" : l[i + 1] ?? "", second = i < 0 ? "" : l[i + 2] ?? "";
  return second && !/^-+$/.test(second) ? { name: first, base: second } : { name: "", base: first };
}
const stack = (t: string) => Number(/^Stack Size: ([\d,.]+)/m.exec(t)?.[1].replace(/[,.]/g, "") ?? 1);

/** The bag's items that are on Resell. The same copy first; then by name, when Resell is waiting on at least as many as the
 *  bag holds. More in the bag than that: which one is for sale can't be told, so they're `unclear`. */
export function matchBag(bag: BagItem[], bought: Bought[]): { found: Match[]; unclear: string[]; other: number } {
  const open = bought.filter((b) => !b.sold), used = new Set<string>(), found: Match[] = [], left: { i: BagItem; names: string[]; label: string }[] = [];
  let other = 0;
  for (const i of bag) {
    const n = itemName(i.text), label = [n.name, n.base].filter(Boolean).join(" ");
    if (!label || stack(i.text) > 1) { other++; continue; }
    const b = open.find((x) => !used.has(x.id) && x.item && same(x.item) === same(i.text));
    if (b) { used.add(b.id); found.push({ bag: i, b, name: label }); }
    // A rare or unique goes by its own name, never by its base alone.
    else left.push({ i, label, names: (n.name ? [n.name, label] : [n.base]).map(plain) });
  }
  const unclear: string[] = [];
  const groups = new Map<string, typeof left>();
  for (const x of left) groups.set(x.names[0], [...(groups.get(x.names[0]) ?? []), x]);
  for (const [key, group] of groups) {
    // One he pressed Ctrl+D on is that very copy, so it never stands for another.
    const fits = open.filter((b) => !used.has(b.id) && !(b.item && b.itemBy === "ctrl") && group[0].names.includes(plain(b.name)));
    if (!key || !fits.length) other += group.length;
    else if (group.length > fits.length) unclear.push(group[0].label);
    else group.forEach((g, k) => { used.add(fits[k].id); found.push({ bag: g.i, b: fits[k], name: g.label }); });
  }
  return { found: found.sort((a, b) => a.bag.x - b.bag.x || a.bag.y - b.bag.y), unclear, other };
}

/** Everything in the bag, to list at one price (23 Dec, he asked: "if I'm just trying to dump a bunch of stuff at one chaos").
 *  Stacks stay out; `money`: currency and anything that stacks, so a lone Divine Orb is never ticked by itself. */
export function wholeBag(bag: BagItem[], bought: Bought[]): { found: (Match & { money: boolean })[]; other: number } {
  const known = new Map(matchBag(bag, bought).found.map((x) => [x.bag.id, x.b]));
  const found = bag.flatMap((i) => {
    const n = itemName(i.text), name = [n.name, n.base].filter(Boolean).join(" ");
    return !name || stack(i.text) > 1 ? [] : [{ bag: i, b: known.get(i.id), name, money: /^Rarity: Currency/m.test(i.text) || /^Stack Size:/m.test(i.text) }];
  });
  return { found: found.sort((a, b) => a.bag.x - b.bag.x || a.bag.y - b.bag.y), other: bag.length - found.length };
}

/** Resell's own price for it by its rolls, when that's still fresh. */
export function resellPrice(m: Match, prices: Record<string, LivePrice>, league: string): LivePrice | null {
  if (!m.b?.item || (m.b.itemBy === "ctrl" && same(m.b.item) !== same(m.bag.text))) return null;
  const lp = prices[`${league}|mine:${m.b.id}:${m.b.itemAt}`];
  return lp?.rolls && Date.now() - lp.at < PRICE_AGE ? lp : null;
}

export function askFor(lp: LivePrice | null | undefined): Paid | null {
  if (!lp?.rolls) return null;
  const r: Rates = { divine: lp.divine, exalted: lp.exalted };
  return askWhole({ ...lp.rolls.list, chaos: lp.typical ?? null }, lp.rolls.ask, r);
}
