// Roll ranges on trade listings (src-tauri/src/trade_helper.js): node --test tools/night/ranges.test.mjs
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
const code = fs.readFileSync(new URL("../../src-tauri/src/trade_helper.js", import.meta.url), "utf8");
const part = code.split("// range:start")[1].split("// range:end")[0].replace(/^.*\r?\n/, "");
const { summed, rangeText } = new Function(part + "; return { summed, rangeText };")();
const say = (...mods) => rangeText(summed(mods.map((m) => ({ magnitudes: m.map(([min, max]) => ({ min: String(min), max: String(max) })) }))));
test("a unique's mod", () => assert.equal(say([[20, 30]]), "20–30"));
test("damage has two ranges", () => assert.equal(say([[10, 15], [20, 28]]), "10–15 to 20–28"));
test("half fixed", () => assert.equal(say([[1, 1], [20, 28]]), "1 to 20–28"));
test("nothing rolls", () => { assert.equal(say([[40, 40]]), ""); assert.equal(say([]), ""); assert.equal(rangeText(null), ""); });
test("two mods on one line add up", () => assert.equal(say([[20, 30]], [[5, 8]]), "25–38"));
test("mods that don't fit together", () => assert.equal(summed([{ magnitudes: [{ min: 1, max: 2 }] }, { magnitudes: [] }]), null));
test("reduced, stored below zero", () => assert.equal(say([[-15, -10]]), "10–15"));
test("across zero, and decimals", () => assert.equal(say([[-5, 10]]) + " " + say([[0.071, 0.13]]), "-5–10 0.07–0.13"));
