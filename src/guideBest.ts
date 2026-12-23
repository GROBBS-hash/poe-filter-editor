/** A guide's stage as a twink would play it (23 Dec 2026). Nothing here talks to a site: it's all in the guide already. */
type Gem = { skill: string; icon: string | null; supports: string[]; supportIcons?: (string | null)[]; set: string | number | null };
type Item = { slot: string; name: string; unique: boolean; icon: string | null; mods: string[] };
type Stage<G extends Gem = Gem, I extends Item = Item> = { title: string; gems: G[]; gear: I[] };

/** "Candlemaker's Incinerate" and "Incinerate" are the same skill. */
const skillKey = (s: string) => s.toLowerCase().replace(/^.+['’]s\s+(?=\S)/, "").trim();
const TIER = ["I", "II", "III", "IV", "V"];
const split = (s: string): [string, number] => { const m = s.match(/^(.*\S)\s+(I|II|III|IV|V)$/); return m ? [m[1].toLowerCase(), TIER.indexOf(m[2]) + 1] : [s.toLowerCase(), 0]; };

/** Each skill with the best links the writer gives it at this stage or later. Support gems have no level requirement in
 *  PoE 2, so someone with money can run the endgame ones at level 16 (he had five for Radiance; the guide's Act 2 showed
 *  Ignite I and Searing Flame I). The fullest set wins, the earliest stage of those; a skill never given more later keeps
 *  its own, each support in the highest tier the guide uses anywhere. `from`: the stage it's taken from, null for its own. */
export function bestGems<G extends Gem>(stages: Stage<G>[], si: number): { gem: G; from: string | null }[] {
  const top = new Map<string, { name: string; tier: number; icon: string | null }>();
  for (const s of stages) for (const g of s.gems) g.supports.forEach((name, i) => {
    const [k, tier] = split(name);
    if (tier && tier > (top.get(k)?.tier ?? 0)) top.set(k, { name, tier, icon: g.supportIcons?.[i] ?? null });
  });
  return (stages[si]?.gems ?? []).map((g) => {
    let best = g, from: string | null = null;
    for (let i = si + 1; i < stages.length; i++) {
      const o = stages[i].gems.find((x) => skillKey(x.skill) === skillKey(g.skill));
      if (o && o.supports.length > best.supports.length) { best = o; from = stages[i].title; }
    }
    const icons = [...(best.supportIcons ?? [])];
    const supports = best.supports.map((n, i) => { const t = top.get(split(n)[0]); if (!t || t.tier <= split(n)[1]) return n; icons[i] = t.icon ?? icons[i] ?? null; return t.name; });
    const same = !from && supports.every((n, i) => n === g.supports[i]);
    return { gem: same ? g : { ...g, supports, supportIcons: icons }, from };
  });
}

/** `ready`: you can wear it now. `next`: what the guide puts there once you're high enough. */
export type Fill<I extends Item = Item> = { item: I; from: string; later: boolean; level: number | null; ready: boolean; next: { name: string; level: number | null } | null };
const CORE: [string, number][] = [["Weapon", 1], ["Helmet", 1], ["Body armour", 1], ["Gloves", 1], ["Boots", 1], ["Belt", 1], ["Amulet", 1], ["Ring", 2], ["Flask", 2], ["Charm", 1]];
export const slotName = (s: string) => (s === "ExtraRing" ? "Third ring" : s);

/** The slots a stage's writer left out, filled from the nearest later stage that has them (what to work towards), else the
 *  nearest earlier one. With `levelOf` and `now` (23 Dec, "you can actually use it in that level stage"): something you can
 *  wear now comes first, wherever it's from, and `next` names what the guide moves to. He asked (23 Dec 2026): every slot filled at every stage, "so people don't feel lost". Nothing for
 *  a stage with no gear at all. */
export function missingSlots<I extends Item>(stages: Stage<Gem, I>[], si: number, levelOf: (name: string) => number | null = () => null, now = 100): Fill<I>[] {
  const has = stages[si]?.gear ?? [];
  if (!has.length) return [];
  const out: Fill<I>[] = [];
  const can = (x: Item) => (levelOf(x.name) ?? 0) <= now;
  for (const [slot, n] of CORE) {
    const is = (x: Item) => x.slot === slot;
    let need = n - has.filter(is).length;
    const names = new Set(has.map((x) => x.name.toLowerCase()));
    const order = [...stages.keys()].filter((i) => i > si).concat([...stages.keys()].filter((i) => i < si).reverse());
    const all = order.flatMap((i) => stages[i].gear.filter(is).map((item) => ({ item, i })));
    const goal = all.find((x) => x.i > si && !can(x.item));
    {
      for (const { item, i } of [...all.filter((x) => can(x.item)), ...all.filter((x) => !can(x.item))]) {
        if (need <= 0) break;
        // A ring he already has on, or a placeholder the writer never filled in ("Ring").
        if (names.has(item.name.toLowerCase()) || item.name.toLowerCase() === slot.toLowerCase()) continue;
        names.add(item.name.toLowerCase());
        out.push({ item, from: stages[i].title, later: i > si, level: levelOf(item.name), ready: can(item),
          next: can(item) && goal && i < si ? { name: goal.item.name, level: levelOf(goal.item.name) } : null });
        need--;
      }
    }
  }
  return out;
}
