import { chaosOf, CURS, type Cur, type Paid, type Rates, type Sale } from "./resellStore";
import { rarityOf } from "./rarity";

/** Everything you sold (23 Dec 2026, he asked for "a sales tab so we can see what kind of items sold for how much… so we know
 *  what to price them at from the start"). The trade site only shows the latest sales, so each one is kept here as it's seen. */

/** `text`: the item as the game writes it, with its modifiers (kept for the newest ones only: they take room). */
export type Sold = Sale & { icon?: string; text?: string; rarity?: string };
/** "Rare", "Unique"…; "" when the site didn't say. */
export const soldRarity = (s: Sold) => s.rarity || rarityOf(s.text);
const KEEP_TEXT = 1000;
export const salesKey = (poe2: boolean) => `sales${poe2 ? ".poe2" : ""}`;
const KEEP = 4000;

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** What it's called in the log: a unique's or rare's name with its base, else its full type ("Prospero's Coin - Strike Twice"). */
export const saleName = (s: Sold) => (s.name && s.name !== s.type && s.name !== s.base ? `${s.name} ${s.base}` : s.type || s.base).trim();

/** The log with these added, newest first; the same list when there's nothing new. */
export function addSales(log: Sold[], got: Sold[]): Sold[] {
  const have = new Set(log.map((s) => `${s.id} ${s.at}`));
  // Kept before the log had modifiers or rarities: they're added.
  const bare = (s: Sold) => !s.text && !s.rarity;
  const now = new Map(got.filter((s) => !bare(s)).map((s) => [`${s.id} ${s.at}`, s]));
  if (log.some((s) => bare(s) && now.has(`${s.id} ${s.at}`))) log = log.map((s) => (!bare(s) ? s : now.get(`${s.id} ${s.at}`) ?? s));
  const fresh = got.filter((s) => !have.has(`${s.id} ${s.at}`) && Number.isFinite(Date.parse(s.at)));
  return fresh.length ? [...fresh, ...log].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, KEEP).map((s, i) => (i >= KEEP_TEXT && s.text ? { ...s, rarity: soldRarity(s), text: undefined } : s)) : log;
}

export type Card = { rarity: string; name: string; base: string; about: string[]; mods: string[][] };
/** The item's text in parts: what it's called, its item level and such, and its modifiers section by section. */
export function cardOf(text: string): Card {
  const parts = text.split(/\r?\n-{4,}\r?\n?/).map((p) => p.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)).filter((p) => p.length);
  const head = parts[0] ?? [], at = head.findIndex((l) => l.startsWith("Rarity:"));
  const about: string[] = [], mods: string[][] = [];
  for (const p of parts.slice(1)) {
    if (p[0] === "Requirements:") continue;
    // "Item Level: 20", "Armour: 120 (augmented)", "Sockets: S S".
    const facts = p.filter((l) => /^[A-Z][A-Za-z '%()-]*: /.test(l)), rest = p.filter((l) => !facts.includes(l) && !/^\{.*\}$/.test(l));
    about.push(...facts.filter((l) => !l.startsWith("Note:"))); if (rest.length) mods.push(rest);
  }
  return { rarity: at < 0 ? "" : head[at].slice(7).trim(), name: head[at + 1] ?? "", base: head[at + 2] ?? "", about, mods };
}

export type Group = { key: string; name: string; all: Sold[]; s: Sold; n: number; usual: Paid | null; low: Paid | null; high: Paid | null; last: number; chaos: number };

const paid = (s: Sold): Paid | null => (CURS.includes(s.cur as Cur) ? { n: s.n, cur: s.cur as Cur } : null);

/** One row per item: how often it sold, the usual (middle) price, the lowest and highest, in the money it sold for. */
export function groupSales(log: Sold[], r: Rates): Group[] {
  const by = new Map<string, Sold[]>();
  for (const s of log) { const k = plain(saleName(s)); by.set(k, [...(by.get(k) ?? []), s]); }
  return [...by].map(([key, all]) => {
    const worth = all.map((s) => ({ p: paid(s), c: paid(s) && chaosOf(paid(s)!, r) })).filter((x): x is { p: Paid; c: number } => x.p != null && x.c != null).sort((a, b) => a.c - b.c);
    return { key, name: saleName(all[0]), all, s: all[0], n: all.length, usual: worth[Math.floor((worth.length - 1) / 2)]?.p ?? null, low: worth[0]?.p ?? null, high: worth[worth.length - 1]?.p ?? null,
      last: Date.parse(all[0].at), chaos: worth.reduce((a, x) => a + x.c, 0) };
  }).sort((a, b) => b.n - a.n || b.last - a.last);
}

/** What this item sold for before. A rare is one of a kind, so its base alone says nothing. */
export const soldBefore = (groups: Group[], name: string): Group | undefined => { const k = plain(name); return k ? groups.find((g) => g.key === k) : undefined; };

export type Bucket = { at: number; end: number; chaos: number; n: number; played: number };

/** What was made in each hour (`hourly`) or day from `from` to `now`, with the seconds played in it. */
export function buckets(log: Sold[], from: number, now: number, hourly: boolean, r: Rates, played: [number, number][]): Bucket[] {
  const start = (t: number) => { const d = new Date(t); d.setMinutes(0, 0, 0); if (!hourly) d.setHours(0); return d.getTime(); };
  const next = (t: number) => { if (hourly) return t + 3600_000; const d = new Date(t); d.setDate(d.getDate() + 1); return d.getTime(); };
  const out: Bucket[] = [];
  for (let t = start(from); t <= now && out.length < 400; t = next(t)) out.push({ at: t, end: next(t), chaos: 0, n: 0, played: 0 });
  const of = (t: number) => out.find((b) => t >= b.at && t < b.end);
  for (const s of log) { const p = paid(s), b = of(Date.parse(s.at)); if (b) { b.n++; b.chaos += (p && chaosOf(p, r)) ?? 0; } }
  for (const [h, sec] of played) { const b = of(h * 1000); if (b) b.played += sec; }
  return out;
}

/** Round axis marks from 0 to just over `max`: 0, 5, 10, 15. */
export function ticks(max: number): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * p).find((x) => x >= raw - 1e-9)!;
  const out = [0];
  while (out[out.length - 1] < max - 1e-9) out.push(+(out.length * step).toPrecision(6));
  return out;
}
