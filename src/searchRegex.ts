/** Pieces for building stash searches (PoE 1 and PoE 2). The game's search box is case-blind and reads quoted regex. */

/** Escapes a piece of text so the search reads it literally. */
export const lit = (s: string) => s.replace(/["\\]/g, "").replace(/[.*+?^${}()|[\]]/g, "\\$&");

/** "a|b" in one pair of quotes (any of them) or "a" "b" (all of them). */
export const combine = (parts: string[], all: boolean) => parts.length === 0 ? "" : all ? parts.map((p) => `"${p}"`).join(" ") : `"${parts.join("|")}"`;

const span = (lo: number, hi: number) => (lo === hi ? String(lo) : lo === 0 && hi === 9 ? "\\d" : `[${lo}-${hi}]`);

/** A whole number of at least n, as a regex. Safe without an end: a longer number is bigger. */
export function atLeast(n: number): string {
  if (n <= 0) return "\\d+";
  if (n === 1) return "[1-9]\\d*";
  const s = String(Math.floor(n));
  const zeros = s.length - s.replace(/0+$/, "").length;
  const j = s.length - zeros - 1; // the last digit that isn't a trailing 0: 40 → "[4-9]\d", 15 → "1[5-9]"
  const any = (k: number) => "\\d".repeat(k);
  const alts = [s.slice(0, j) + (s[j] === "9" ? "9" : `[${s[j]}-9]`) + any(zeros)];
  for (let i = j - 1; i >= 0; i--) {
    const d = +s[i];
    if (d === 9) continue;
    alts.push(s.slice(0, i) + (d + 1 === 9 ? "9" : `[${d + 1}-9]`) + any(s.length - i - 1));
  }
  alts.push(`\\d{${s.length + 1},}`);
  return `(${alts.join("|")})`;
}

/** Numbers from a to b, both strings of the same length (a ≤ b), as regex alternatives. */
function sameLength(a: string, b: string): string[] {
  if (a === b) return [a];
  if (a.length === 1) return [span(+a, +b)];
  if (a[0] === b[0]) return sameLength(a.slice(1), b.slice(1)).map((x) => a[0] + x);
  const n = a.length - 1;
  const out: string[] = [];
  let lo = +a[0], hi = +b[0];
  if (!/^0*$/.test(a.slice(1))) { out.push(...sameLength(a.slice(1), "9".repeat(n)).map((x) => a[0] + x)); lo++; }
  const topAll = /^9*$/.test(b.slice(1));
  if (!topAll) hi--;
  if (lo <= hi) out.push(span(lo, hi) + (n === 1 ? "\\d" : `\\d{${n}}`));
  if (!topAll) out.push(...sameLength("0".repeat(n), b.slice(1)).map((x) => b[0] + x));
  return out;
}

/** Whole numbers from lo to hi (0 ≤ lo ≤ hi) as a regex group, e.g. 3..12 → ([3-9]|1[0-2]). Needs something after it to end the number. */
export function between(lo: number, hi: number): string {
  lo = Math.max(0, Math.floor(lo)); hi = Math.floor(hi);
  const alts: string[] = [];
  for (let a = lo; a <= hi;) {
    const top = Math.min(hi, 10 ** String(a).length - 1);
    alts.push(...sameLength(String(a), String(top)));
    a = top + 1;
  }
  return alts.length === 1 ? alts[0] : `(${alts.join("|")})`;
}

/** A price note ("~price 5 exalted", "~b/o 0.5 divine") at least / at most / between amounts, in one currency.
 * Whole-number amounts; notes with decimals ("0.5") are compared properly. Rates like "1/60" never match. */
export function priceNote(how: "least" | "most" | "between", a: number, b: number, cur: string): string {
  const dec = "(\\.\\d+)?";
  let num: string;
  if (how === "least") num = `${atLeast(a)}${dec}`;
  else {
    const [lo, hi] = how === "most" ? [0, a] : [Math.min(a, b), Math.max(a, b)];
    num = hi > lo ? `(${between(lo, hi - 1)}${dec}|${hi}(\\.0+)?)` : `${hi}(\\.0+)?`;
  }
  return `"(price|b/o) ${num} ${cur}"`;
}
