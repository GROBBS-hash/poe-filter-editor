// Ritual "Favours" prices remembered by their item's look (26 Dec 2026). Run: node --test tools/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyMemory, remember, settle, type Glance } from "../src/favourMemory.ts";
import type { Priced } from "../src/Runeshape.tsx";

const COLS = 12, ROWS = 10;
const tag = (row: number, col: number, w: number, h: number, name: string, value: number, more: Partial<Priced> = {}): Priced =>
  ({ row, col, w, h, name, value, tiers: false, more: null, count: 1, best: false, sure: true, fell: null, checked: false, deferred: false, ...more });
/** A window like his read-1798279148: a robe at 4,0, the 40 exalted omen at 7,0, a cheap omen at 0,2. */
const grid = (put: [number, number, number, number, number][]) => {
  const g = Array<number>(COLS * ROWS).fill(0);
  for (const [r, c, w, h, first] of put) for (let i = 0; i < w * h; i++) g[(r + Math.floor(i / w)) * COLS + c + (i % w)] = first + i;
  return g;
};
const HIS = grid([[4, 0, 2, 3, 10], [7, 0, 1, 1, 20], [0, 2, 1, 1, 30]]);
const TAGS = [tag(4, 0, 2, 3, "The Black Doubt", 0.3), tag(7, 0, 1, 1, "Omen of Amelioration", 38.5), tag(0, 2, 1, 1, "Omen of Bartering", 10.3)];
const at = (looks: number[], deferred: [number, number][] = []): Glance => ({ looks, deferred, mouse: null });
const names = (t: Priced[]) => t.map((x) => x.name).sort();

test("covered by the item box: gone, and back the moment it isn't", () => {
  const m = emptyMemory(); remember(m, TAGS, HIS, COLS);
  const over = [...HIS]; over[7 * COLS] = 900; over[5 * COLS + 1] = 901;
  assert.deepEqual(names(settle(m, TAGS, HIS, at(over), COLS).tags), ["Omen of Bartering"]);
  // Back, though the last full read missed both.
  const back = settle(m, [TAGS[2]], over, at(HIS), COLS).tags;
  assert.deepEqual(names(back), names(TAGS));
  assert.equal(back.find((t) => t.best)!.name, "Omen of Amelioration");
});

test("defer: the badge takes over from the price, the others stay, and undoing it brings the price back", () => {
  const m = emptyMemory(); remember(m, TAGS, HIS, COLS);
  const s = settle(m, [], HIS, at(HIS, [[7, 0]]), COLS);
  assert.deepEqual(names(s.tags), names(TAGS));
  assert.deepEqual(s.tags.filter((t) => t.deferred).map((t) => t.name), ["Omen of Amelioration"]);
  assert.equal(s.tags.find((t) => t.best)!.name, "Omen of Bartering");
  assert.equal(settle(m, [], HIS, at(HIS), COLS).tags.filter((t) => t.deferred).length, 0);
});

test("the next window: the same item has its price at once, a new one in its old place has none", () => {
  const m = emptyMemory(); remember(m, TAGS, HIS, COLS);
  const next = grid([[2, 5, 1, 1, 20], [7, 0, 1, 1, 77], [4, 0, 2, 3, 80]]);
  const s = settle(m, [], next, at(next), COLS).tags;
  assert.deepEqual(s.map((t) => [t.name, t.row, t.col]), [["Omen of Amelioration", 2, 5]]);
});

test("two of the same omen both have a price", () => {
  const m = emptyMemory(); remember(m, TAGS, HIS, COLS);
  const two = [...HIS]; two[3 * COLS + 1] = 30;
  assert.equal(settle(m, TAGS, HIS, at(two), COLS).tags.filter((t) => t.name === "Omen of Bartering").length, 2);
});

test("a Ctrl+D price stays on its own item, over the remembered one, and isn't given to others", () => {
  const m = emptyMemory(); remember(m, TAGS, HIS, COLS);
  const mine = [{ ...TAGS[0], value: 14, checked: true }, TAGS[1], TAGS[2]];
  remember(m, mine, HIS, COLS);
  assert.equal(settle(m, mine, HIS, at(HIS), COLS).tags.find((t) => t.name === "The Black Doubt")!.value, 14);
  const next = grid([[0, 6, 2, 3, 10]]);
  assert.equal(settle(m, [], next, at(next), COLS).tags[0].value, 0.3);
});

test("not sure: shown while it looks as it was read, never remembered", () => {
  const m = emptyMemory(), u = [tag(4, 0, 2, 3, "Bluetongue", 5, { sure: false })];
  remember(m, u, HIS, COLS);
  assert.equal(m.byLook.size, 0);
  assert.equal(settle(m, u, HIS, at(HIS), COLS).tags.length, 1);
  const over = [...HIS]; over[4 * COLS] = 900;
  assert.equal(settle(m, u, HIS, at(over), COLS).tags.length, 0);
});

test("one wrong read doesn't replace a price read twice", () => {
  const m = emptyMemory(); remember(m, TAGS, HIS, COLS); remember(m, TAGS, HIS, COLS);
  const wrong = [tag(7, 0, 1, 1, "Omen of Gambling", 0.6)];
  remember(m, wrong, HIS, COLS);
  assert.ok(names(settle(m, wrong, HIS, at(HIS), COLS).tags).includes("Omen of Amelioration"));
  remember(m, wrong, HIS, COLS);
  assert.ok(names(settle(m, wrong, HIS, at(HIS), COLS).tags).includes("Omen of Gambling"));
});

test("deferred with no price: the badge alone", () => {
  assert.deepEqual(settle(emptyMemory(), [], HIS, at(HIS, [[7, 0]]), COLS).loose, [[7, 0]]);
});

// 27 Dec: the window turns all he can't pay for grey at nearly every click; every price went until the next full read.
const GREY = HIS.map((n) => (n ? n + 500 : 0));
const glance = (looks: number[], window = 1): Glance => ({ looks, shapes: HIS, window, deferred: [], mouse: null });

test("drained of colour, and back: every price stays", () => {
  const m = emptyMemory(); remember(m, TAGS, HIS, COLS, HIS, 1);
  assert.deepEqual(names(settle(m, TAGS, HIS, glance(GREY), COLS).tags), names(TAGS));
  // Read while grey: the unclear ones missed, one taken for another omen of its shape. Both keep what they were.
  const read = [TAGS[0], tag(7, 0, 1, 1, "Omen of Dextral Erasure", 1798, { grey: true })];
  remember(m, read, GREY, COLS, HIS, 1);
  assert.deepEqual(names(settle(m, read, HIS, glance(GREY), COLS).tags), names(TAGS));
  assert.deepEqual(names(settle(m, read, HIS, glance(HIS), COLS).tags), names(TAGS));
  // Read as that twice running: then it is that.
  remember(m, read, GREY, COLS, HIS, 1);
  assert.ok(names(settle(m, read, HIS, glance(GREY), COLS).tags).includes("Omen of Dextral Erasure"));
});

test("a grey omen's price isn't given to another that looks the same", () => {
  const m = emptyMemory(); remember(m, [tag(7, 0, 1, 1, "Omen of Dextral Exaltation", 10, { grey: true })], HIS, COLS, HIS, 1);
  const next = grid([[2, 5, 1, 1, 20]]);
  assert.deepEqual(settle(m, [], [], { looks: next, shapes: next, window: 1, deferred: [], mouse: null }, COLS).tags, []);
});

test("in the next window an omen of the same shape on the same square has no price until it is read", () => {
  const m = emptyMemory(); remember(m, TAGS, HIS, COLS, HIS, 1);
  assert.deepEqual(settle(m, [], [], glance(GREY, 2), COLS).tags, []);
  // A read of the window before that finishes late changes nothing here.
  remember(m, TAGS, GREY.map((n) => n && n + 1), COLS, HIS, 1);
  assert.deepEqual(settle(m, [], [], glance(GREY, 2), COLS).tags, []);
});

test("covered while grey: gone, and back when it isn't", () => {
  const m = emptyMemory(); remember(m, TAGS, HIS, COLS, HIS, 1);
  const over = [...HIS]; over[7 * COLS] = 900;
  assert.deepEqual(names(settle(m, [], [], { ...glance(GREY), shapes: over }, COLS).tags), ["Omen of Bartering", "The Black Doubt"]);
  assert.deepEqual(names(settle(m, [], [], glance(GREY), COLS).tags), names(TAGS));
});
