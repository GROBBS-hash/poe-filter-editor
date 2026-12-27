/** The problem spotter's rules (27 Dec 2026): what counts as trouble, and what is slower than it was. */

/** What Lodestone says when there's nothing wrong with it: something to do first, or a wait it already told. */
export const expected = (said: string) => /log ?in|try again|slow down|busy|nothing|first|pick|choose|no longer|isn't open|not open|only (works )?on|cancel|copy (an|the|a) |stopped|PoE [12]\b.*(only|has no|uses)|this is for poe|couldn't reach|preview/i.test(said);

/** How long one question may take before it's trouble. Reading a stash or a shop waits on the site's limits. */
const LONG = /read|scan|wealth|stash|listed|import|update|voice|transcri|build|price|sales|check|search|download|guide|report|craft/;
export const humanWait = (cmd: string) => (LONG.test(cmd) ? 240_000 : 20_000);

/** Where an error came from: the first few places of its stack, our own files before the libraries' ("Play.tsx:107 < main.tsx:75"). */
export function where(stack?: string): string {
  const at = [...(stack ?? "").matchAll(/at (?:(\S+) )?\(?\S*?([\w.-]+\.(?:tsx?|m?js))(?:\?[^:\s)]*)?:(\d+):\d+/g)].map((m) => ({ s: `${m[1] ? `${m[1]} ` : ""}${m[2]}:${m[3]}`, own: /\.tsx?$/.test(m[2]) }));
  const own = at.filter((x) => x.own);
  return (own.length ? own : at).slice(0, 4).map((x) => x.s).join(" < ");
}

export type Day = { day: number; n: number; ms: number; max: number; bad: number };
/** The usual time and the last day's, in ms, and whether it got clearly slower: twice as long and half a second more, over
 *  enough goes (a handful, or two when each takes seconds). */
export function pace(days: Day[]): { usual: number | null; now: number; max: number; slower: boolean; n: number } {
  const last = days[days.length - 1], now = last.ms / Math.max(1, last.n);
  const before = days.slice(0, -1).filter((d) => d.n > 0).map((d) => d.ms / d.n).sort((a, b) => a - b);
  const usual = before.length ? before[Math.floor((before.length - 1) / 2)] : null;
  const enough = last.n >= 5 || (last.n >= 2 && now > 3000);
  return { usual, now, max: last.max, n: last.n, slower: usual != null && enough && now > 2 * usual && now - usual > 500 };
}

/** Prices over the game that go away and come back by themselves. Fed each time with what is on show; says which one
 *  flickers once it has come back three times in a minute. While the mouse is on an item, its box covers others and their
 *  prices go on purpose: those looks don't count. */
export class Flicker {
  private on = new Set<string>();
  private hovered = -1e9;
  private went = new Map<string, number>();
  private back: { tag: string; t: number }[] = [];
  /** Seconds. */
  look(t: number, tags: Iterable<string>, hovering: boolean): string | null {
    const now = new Set(tags);
    // The item box is still on screen for a moment after the mouse has left.
    if (hovering) this.hovered = t;
    if (t - this.hovered < 1) return null;
    let bad: string | null = null;
    for (const g of this.on) if (!now.has(g)) this.went.set(g, t);
    for (const g of now) if (!this.on.has(g) && this.went.has(g)) {
      if (t - this.went.get(g)! < 20) this.back.push({ tag: g, t });
      this.went.delete(g);
    }
    this.back = this.back.filter((b) => t - b.t < 60);
    for (const { tag } of this.back) if (this.back.filter((b) => b.tag === tag).length >= 3) bad = tag;
    if (bad) this.back = [];
    this.on = now;
    return bad;
  }
}
