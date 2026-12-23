export type Pick = { name: string; why: "video" | "fewer"; at: number; after: (number | null)[] };
export const DAYS = [1, 2, 3];
/** How picks of one kind did after 1, 2 and 3 days: how many, how many rose over 10% (less is eaten by buying and selling), and the middle one. */
export function record(rows: Pick[], why: Pick["why"]) {
  return DAYS.map((_, i) => {
    const v = rows.filter((r) => r.why === why && r.after[i] != null).map((r) => r.after[i]!).sort((a, b) => a - b), h = v.length >> 1;
    return { n: v.length, up: v.filter((x) => x > 10).length, mid: v.length ? (v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2) : 0 };
  });
}
