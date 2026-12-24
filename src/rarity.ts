/** An item name's colour by rarity, the same on every page (25 Dec 2026, he asked for it in the sales log). The colours are
 *  the .k- classes in styles.css, as the wishlist and Resell use. */
export const rarityOf = (text?: string): string => /^Rarity: (.+)$/m.exec(text ?? "")?.[1].trim() ?? "";
/** "Unique" gives "k-unique"; "" for one that isn't known. */
export const rarityClass = (rarity?: string): string => {
  const r = (rarity ?? "").toLowerCase();
  return ["normal", "magic", "rare", "unique", "currency", "gem"].includes(r) ? `k-${r}` : "";
};
