import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import POE2_ART from "./poe2Art.json";

/** Item pictures (name -> URL), loaded once and refreshed when prices update. */
let cache: Record<string, string> | null = null;
let loading: Promise<Record<string, string>> | null = null;
const subscribers = new Set<(m: Record<string, string>) => void>();

function load(force = false) {
  if (!loading || force) {
    loading = invoke<Record<string, string>>("get_icons").catch(() => ({})).then((m) => {
      cache = m ?? {};
      subscribers.forEach((f) => f(m ?? {}));
      return m;
    });
  }
  return loading;
}
listen("prices-updated", () => load(true)).catch(() => {});
listen("active-changed", () => load(true)).catch(() => {});

export function useIcons(): Record<string, string> {
  const [m, setM] = useState<Record<string, string>>(cache ?? {});
  useEffect(() => {
    subscribers.add(setM);
    if (!cache) load();
    // A fresh install has no pictures until the first price download; try again shortly.
    const retry = window.setTimeout(() => { if (!cache || Object.keys(cache).length === 0) load(true); }, 8000);
    return () => { subscribers.delete(setM); window.clearTimeout(retry); };
  }, []);
  return m;
}

/** NeverSink matches some items by part of the name ("Small" = every Small … Flask, "Essence of" = every essence):
 *  the picture of the first item that name fits, flasks first. Remembered per picture list. */
const partial = new WeakMap<Record<string, string>, Map<string, string | null>>();
/** A magic item's whole name ("Masochist's Diamond Flask of Rupturing", PoB gives no base for those): the base's
 *  picture, found by dropping the suffix ("of …") and prefix words until a known base is left ("Diamond Flask"). */
function magicBase(icons: Record<string, string>, name: string): string | null {
  const words = name.split(" of ")[0].split(" ");
  for (let i = 1; i < words.length; i++) { const b = words.slice(i).join(" "); if (icons[b]) return icons[b]; }
  return null;
}

function partialIcon(icons: Record<string, string>, stub: string): string | null {
  let seen = partial.get(icons);
  if (!seen) { seen = new Map(); partial.set(icons, seen); }
  if (seen.has(stub)) return seen.get(stub)!;
  const keys = Object.keys(icons);
  const starts = keys.filter((k) => k.startsWith(stub + " "));
  const hit = starts.find((k) => k.endsWith("Flask")) ?? starts[0] ?? (stub.length >= 4 ? keys.find((k) => k.includes(stub)) : undefined);
  const url = hit ? icons[hit] : null;
  seen.set(stub, url);
  return url;
}

/** Jewel bases poe.ninja's price lists leave out (cluster and abyss jewels): the game's own art (checked 23 Nov). */
const JEWEL_CDN = "https://web.poecdn.com/image/Art/2DItems/Jewels/";
const JEWEL_ART: Record<string, string> = {
  "Small Cluster Jewel": "NewGemBase1", "Medium Cluster Jewel": "NewGemBase2", "Large Cluster Jewel": "NewGemBase3",
  "Murderous Eye Jewel": "MurderousEye", "Searching Eye Jewel": "SearchingEye", "Ghastly Eye Jewel": "GhastlyEye",
  "Crimson Jewel": "basicstr", "Viridian Jewel": "basicdex", "Cobalt Jewel": "basicint",
};

/** PoE 2's gear, jewel, flask and charm bases (poe.ninja's PoE 2 lists have no bases): poe2db's copy of the game art,
 *  from tools/build_poe2_art.mjs (15 Dec 2026). */
const POE2_CDN = "https://cdn.poe2db.tw/image/Art/2DItems/";
/** The picture list is PoE 2's (only PoE 2 has these currencies). */
const isPoe2Icons = (icons: Record<string, string>) => !!(icons["Greater Jeweller's Orb"] || icons["Verisium"]);
export const poe2Art = (base: string) => (POE2_ART as Record<string, string>)[base] ? POE2_CDN + (POE2_ART as Record<string, string>)[base] + ".webp" : null;

/** A unique's own picture first, then its base type's. */
export function ItemIcon({ name, base, size = 32 }: { name?: string | null; base?: string | null; size?: number }) {
  const icons = useIcons();
  const url = (name && icons[name]) || (base && icons[base]) || (base && isPoe2Icons(icons) && poe2Art(base))
    || (base && JEWEL_ART[base] && JEWEL_CDN + JEWEL_ART[base] + ".png")
    || (base && magicBase(icons, base)) || (base && partialIcon(icons, base)) || null;
  const [broken, setBroken] = useState(false);
  if (!url || broken) return null;
  return <img className="item-icon" src={url} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)} />;
}

/** Fallback pictures for the two trade currencies (the game's own art on GGG's CDN). */
const CURRENCY_ART: Record<string, string> = {
  chaos: "https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyRerollRare.png",
  divine: "https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyModValues.png",
  exalted: "https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyAddModToRare.png",
  vaal: "https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyVaal.png",
};
// The trade site's ids for the currencies sellers price in (14 Dec: an Orb of Alchemy or Chance price had no picture).
const CURRENCY_NAME: Record<string, string> = { chaos: "Chaos Orb", divine: "Divine Orb", exalted: "Exalted Orb", vaal: "Vaal Orb",
  alch: "Orb of Alchemy", chance: "Orb of Chance", regal: "Regal Orb", aug: "Orb of Augmentation", transmute: "Orb of Transmutation",
  annul: "Orb of Annulment", alt: "Orb of Alteration", fusing: "Orb of Fusing", jewellers: "Jeweller's Orb", chrome: "Chromatic Orb",
  scour: "Orb of Scouring", gcp: "Gemcutter's Prism", mirror: "Mirror of Kalandra", wisdom: "Scroll of Wisdom", artificers: "Artificer's Orb",
  blessed: "Blessed Orb", regret: "Orb of Regret", engineers: "Engineer's Orb", chisel: "Cartographer's Chisel", "fracturing-orb": "Fracturing Orb",
  "greater-exalted-orb": "Greater Exalted Orb", "perfect-exalted-orb": "Perfect Exalted Orb", "greater-chaos-orb": "Greater Chaos Orb",
  "perfect-chaos-orb": "Perfect Chaos Orb", "greater-regal-orb": "Greater Regal Orb", "chance-shard": "Chance Shard", "regal-shard": "Regal Shard",
  "transmutation-shard": "Transmutation Shard", "artificers-shard": "Artificer's Shard" };

/** A small chaos / divine orb picture next to a price. */
export function CurrencyIcon({ id, size = 16 }: { id: string; size?: number }) {
  const icons = useIcons();
  const url = icons[CURRENCY_NAME[id] ?? ""] || CURRENCY_ART[id] || null;
  const [broken, setBroken] = useState(false);
  // No picture: say it in words instead.
  if (!url || broken) return <span className="cur-text"> {id === "divine" ? "div" : id === "chaos" ? "c" : id}</span>;
  return <img className="cur-icon" src={url} alt={id} title={CURRENCY_NAME[id] ?? id} width={size} height={size} onError={() => setBroken(true)} />;
}
