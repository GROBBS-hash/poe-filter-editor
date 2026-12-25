import type { Kind } from "./wishlistGuides";

/** Is this picture a unique's? The game keeps those in a folder of their own; poecdn's links carry the path in base64. */
export function uniqueArt(url?: string | null): boolean {
  if (!url) return false;
  if (/\/Uniques?\//.test(url)) return true;
  const b64 = /\/gen\/image\/([A-Za-z0-9_-]+)/.exec(url)?.[1];
  try { return !!b64 && /\/Uniques?\\?\//.test(atob(b64.replace(/-/g, "+").replace(/_/g, "/"))); } catch { return false; }
}
/** The rarity of a trade tab's item, for its name's colour (25 Dec 2026: "It's not a unique color name"): what a wishlist
 *  says it is, else by its picture, else by its words. Null when it can't be told. */
export function tabKind(title: string, icon: string | null | undefined, wishes: Map<string, Kind>, art?: string): Kind | null {
  return wishes.get(title.toLowerCase()) ?? (uniqueArt(icon) || uniqueArt(art) ? "unique" : /^(a )?rare\b/i.test(title) ? "rare" : null);
}
