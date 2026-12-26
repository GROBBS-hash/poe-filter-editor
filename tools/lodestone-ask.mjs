// Asks Lodestone for something from a Claude chat (26 Dec 2026). It only writes a file: Lodestone does the rest, and
// never shows a window for it (src-tauri/src/ask_app.rs). Nothing here can buy.
//
//   node tools/lodestone-ask.mjs search "Irongrasp" "Crown of Eyes"         tabs, waiting for when he opens Lodestone
//   node tools/lodestone-ask.mjs live "Irongrasp" --max 100 exalted         a box over the game when one is listed
//   node tools/lodestone-ask.mjs stop "Irongrasp" | stop all | lives
//   node tools/lodestone-ask.mjs filter "hide wands for an hour" [--yes]    what Alt+V does
//   --stat explicit.stat_123=60   a roll of at least that (search and live, repeat for more)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA = process.env.LODESTONE_DATA ?? path.join(process.env.APPDATA ?? "", "com.grobbs.poefiltereditor");

/** The unique with this name as the trade site knows it; its normal version, not a runeforged or old one. */
export function findUnique(list, name) {
  const want = name.trim().toLowerCase();
  const all = list.result.flatMap((c) => c.entries).filter((e) => e.flags?.unique && !e.disc && e.name?.toLowerCase() === want);
  return all.find((e) => !/^(Runemastered|Runeforged) /.test(e.type)) ?? all[0] ?? null;
}

export function queryFor(e, stats = []) {
  const filters = stats.map(([id, min]) => ({ id, ...(min == null ? {} : { value: { min } }) }));
  return { query: { status: { option: "securable" }, name: e.name, type: e.type, ...(filters.length ? { stats: [{ type: "and", filters }] } : {}) }, sort: { price: "asc" } };
}

export function readArgs(argv) {
  const [what, ...rest] = argv;
  const names = [], stats = [];
  let max = null, cur = "exalted", yes = false;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--yes") yes = true;
    else if (rest[i] === "--max") { max = Number(rest[++i]); if (["chaos", "exalted", "divine"].includes(rest[i + 1])) cur = rest[++i]; }
    else if (rest[i] === "--stat") { const [id, min] = rest[++i].split("="); stats.push([id, min ? Number(min) : null]); }
    else names.push(rest[i]);
  }
  return { what, names, stats, max, cur, yes };
}

export function askFor(a, list) {
  const items = () => a.names.map((n) => {
    const e = findUnique(list, n);
    if (!e) throw new Error(`The trade site has no unique called "${n}"`);
    return { name: e.name, query: queryFor(e, a.stats) };
  });
  if (["search", "live", "stop"].includes(a.what) && !a.names.length) throw new Error("Say which item");
  if (a.what === "search") return { do: "search", items: items() };
  if (a.what === "live") { if (!(a.max > 0)) throw new Error("Say the most to pay: --max 100 exalted"); return { do: "live", items: items(), n: a.max, cur: a.cur }; }
  if (a.what === "stop") return { do: "stop", names: a.names };
  if (a.what === "lives") return { do: "lives" };
  if (a.what === "filter" && a.names.length) return { do: "filter", text: a.names.join(" "), yes: a.yes };
  throw new Error("search, live, stop, lives or filter");
}

export async function send(ask, dir = path.join(DATA, "asks"), wait = 45000) {
  if (!fs.existsSync(dir)) throw new Error("This Lodestone doesn't have the way in yet, or it has never run");
  const f = path.join(dir, `${Date.now()}-${process.pid}`);
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(ask));
  fs.renameSync(`${f}.tmp`, `${f}.json`);
  for (const end = Date.now() + wait; Date.now() < end;) {
    if (fs.existsSync(`${f}.answer`)) { const v = JSON.parse(fs.readFileSync(`${f}.answer`, "utf8")); fs.rmSync(`${f}.answer`); return v; }
    await new Promise((r) => setTimeout(r, 150));
  }
  fs.rmSync(`${f}.json`, { force: true });
  return { ok: false, why: "Lodestone didn't answer: is it running?" };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(DATA, "trade_items_poe2.json"), "utf8"));
    const got = await send(askFor(readArgs(process.argv.slice(2)), list));
    console.log(JSON.stringify(got, null, 1));
    if (!got.ok) process.exitCode = 1;
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
