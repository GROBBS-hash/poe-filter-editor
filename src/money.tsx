import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CurrencyIcon } from "./icons";

/** What prices under a divine are shown in (7 Dec, he picked mock-up A): chaos in PoE 1, exalted in PoE 2, where a
 *  Chaos Orb is ~90 exalted. Money is counted in chaos everywhere; only the showing changes. `per` = how many of it
 *  one chaos is. */
export type Small = { id: "chaos" | "exalted"; per: number; short: string };

const CHAOS: Small = { id: "chaos", per: 1, short: "c" };
let small: Small = CHAOS;
const subs = new Set<() => void>();
let loaded = false;

function load() {
  invoke<{ small: string; per_chaos: number } | null>("money_unit").then((m) => {
    loaded = true;
    const next: Small = m && m.small === "exalted" && m.per_chaos > 0 ? { id: "exalted", per: m.per_chaos, short: "ex" } : CHAOS;
    if (next.id !== small.id || Math.abs(next.per - small.per) > 1e-9) { small = next; subs.forEach((f) => f()); }
  }).catch(() => {});
}
load();
listen("game-changed", load).catch(() => {});
listen("prices-updated", load).catch(() => {});

/** The unit now (for plain functions). */
export function smallUnit(): Small { return small; }

/** The unit now, re-rendering when it changes (game switch, new prices). */
export function useSmall(): Small {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    subs.add(f);
    // Asked before the app was ready (the very first import): ask again.
    if (!loaded) load();
    return () => { subs.delete(f); };
  }, []);
  return small;
}

/** An amount in chaos, in the unit shown: 12 (ex) for 0.13 chaos in PoE 2. */
export function inSmall(chaos: number): number { return chaos * small.per; }

/** One of a real currency ("chaos", "exalted", "divine") in chaos. */
export function toChaos(n: number, cur: string, divine: number | null): number {
  if (cur === "divine" && divine) return n * divine;
  if (cur === "exalted" && small.id === "exalted") return n / small.per;
  return n;
}

/** A number for showing: no long decimals. */
export function round(v: number): number {
  const a = Math.abs(v);
  return a < 1 ? +v.toFixed(2) : a < 10 ? +v.toFixed(1) : Math.round(v);
}

/** "12ex" / "180c", or "3.4 div" once it's worth a divine: text, for sentences. */
export function moneyText(chaos: number, divine: number | null): string {
  if (divine && chaos >= divine) return `${(chaos / divine).toFixed(chaos / divine < 10 ? 1 : 0)} div`;
  return `${round(inSmall(chaos)).toLocaleString()}${small.short}`;
}

/** An amount in chaos shown in the unit, with its orb picture: "12 [ex]" in PoE 2, "180 [c]" in PoE 1. */
export function SmallPrice({ c, digits }: { c: number; digits?: number }) {
  useSmall();
  const v = inSmall(c);
  return <>{digits != null ? +v.toFixed(digits) : Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : round(v)}<CurrencyIcon id={small.id} /></>;
}

/** Like SmallPrice, but in PoE 2 a divine or more shows in divines ("2.7 [div]"), as in mock-up A. PoE 1 unchanged. */
export function MoneyShort({ c, divine }: { c: number; divine: number | null }) {
  const sm = useSmall();
  if (sm.id === "exalted" && divine && Math.abs(c) >= divine) return <>{+(c / divine).toFixed(Math.abs(c / divine) >= 10 ? 0 : 1)}<CurrencyIcon id="divine" /></>;
  return <SmallPrice c={c} />;
}

/** Text: moneyText, with divines in PoE 2 only (PoE 1 keeps its chaos). */
export function moneyShortText(chaos: number, divine: number | null): string {
  return moneyText(chaos, small.id === "exalted" ? divine : null);
}
