// Opens every page of the editor (made-up data, preview-app.html) in a hidden browser, in both games and two widths, and
// looks for what he'd notice: an error, an empty page, something sticking out sideways, a missing picture, "undefined".
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { OUT, readJson, REPO, sleep, writeJson } from "./common.mjs";

let DEBUG = 0; // the hidden browser picks a free one
const PORT = 1427, URL0 = `http://localhost:${PORT}/preview-app.html`;
const BROWSERS = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"];
/** Every page in App.tsx's menu, and every window over the game: read from the code, so a new one is checked too. */
export function pageList() {
  const app = fs.readFileSync(path.join(REPO, "src/App.tsx"), "utf8"), prev = fs.readFileSync(path.join(REPO, "src/preview-app.tsx"), "utf8");
  const tabs = [...new Set([...app.matchAll(/\{ id: "([a-z]+)", name: "[^"]+", hint:/g)].map((m) => m[1]))];
  const wins = [...(/const PLAY_WINS.*?ReactElement> = \{([^}]*)\}/.exec(prev)?.[1] ?? "").matchAll(/(\w+):/g)].map((m) => m[1]);
  return [...tabs.flatMap((t) => ["poe1", "poe2"].flatMap((g) => [1440, 1000].map((w) => ({ id: `${t}-${g}-${w}`, url: `${URL0}?page=${t}${g === "poe2" ? "&game=poe2" : ""}`, w, h: 900 })))),
    { id: "saleslog-1000", url: `${URL0}?page=resell&saleslog&game=poe2`, w: 1000, h: 900 },
    ...wins.map((p) => ({ id: `window-${p}`, url: `${URL0}?play=${p}`, w: 1200, h: 900 }))];
}

/** Runs in the page. */
const LOOK = `(() => {
  const t = document.body.innerText, out = [];
  if (t.trim().length < 30) out.push("the page is empty");
  const side = document.documentElement.scrollWidth - innerWidth;
  if (side > 2) out.push("sticks out sideways by " + side + " px");
  for (const w of ["undefined", "NaN", "[object Object]"]) { const i = t.indexOf(w); if (i >= 0) out.push('shows "' + w + '": ' + t.slice(Math.max(0, i - 40), i + 30).replace(/\\s+/g, " ")); }
  const pics = [...document.images].filter((i) => i.complete && !i.naturalWidth && i.offsetWidth && i.src.startsWith(location.origin)).map((i) => i.src.slice(location.origin.length));
  if (pics.length) out.push("missing pictures: " + [...new Set(pics)].slice(0, 5).join(", "));
  return out;
})()`;

class Tab {
  static async open() {
    const t = await (await fetch(`http://127.0.0.1:${DEBUG}/json/new?about:blank`, { method: "PUT" })).json();
    const tab = new Tab();
    tab.ws = new WebSocket(t.webSocketDebuggerUrl); tab.n = 0; tab.todo = new Map(); tab.said = [];
    await new Promise((ok, no) => { tab.ws.onopen = ok; tab.ws.onerror = no; });
    tab.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { const p = tab.todo.get(m.id); tab.todo.delete(m.id); m.error ? p?.no(new Error(m.error.message)) : p?.ok(m.result); return; }
      if (m.method === "Runtime.exceptionThrown") tab.said.push(`error: ${(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).split("\n").slice(0, 2).join(" ")}`);
      if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") tab.said.push(`console: ${m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").split("\n")[0].slice(0, 220)}`);
    };
    for (const d of ["Page", "Runtime"]) await tab.do(`${d}.enable`);
    return tab;
  }
  do(method, params = {}) { const id = ++this.n; this.ws.send(JSON.stringify({ id, method, params })); return new Promise((ok, no) => { this.todo.set(id, { ok, no }); setTimeout(() => { if (this.todo.delete(id)) no(new Error(`${method} took too long`)); }, 20_000); }); }
  async js(expression) { return (await this.do("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value; }
  async check(p, shots) {
    await this.do("Emulation.setDeviceMetricsOverride", { width: p.w, height: p.h, deviceScaleFactor: 1, mobile: false });
    await this.do("Page.navigate", { url: "about:blank" });
    this.said = [];
    await this.do("Page.navigate", { url: p.url });
    // Until its words stop changing.
    let last = -1, same = 0;
    for (let i = 0; i < 40 && same < 4; i++) { await sleep(150); const n = await this.js("document.readyState === 'complete' ? document.body?.innerText.length ?? 0 : -1").catch(() => -1); same = n === last && n > 0 && i > 5 ? same + 1 : 0; last = n; }
    const bad = [...(await this.js(LOOK)) ?? ["couldn't be looked at"], ...this.said];
    const { data } = await this.do("Page.captureScreenshot", { format: "jpeg", quality: 70 });
    fs.writeFileSync(path.join(shots, `${p.id}.jpg`), Buffer.from(data, "base64"));
    return [...new Set(bad)];
  }
}

export async function pages(only) {
  const chrome = BROWSERS.find((b) => fs.existsSync(b));
  if (!chrome) return { ok: false, bad: ["No Chrome or Edge to check the pages with"] };
  const shots = path.join(OUT, "pages");
  fs.mkdirSync(shots, { recursive: true });
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "lodestone-night-"));
  // The one node_modules is in the main folder; vite finds it from a worktree too.
  const vite = spawn(process.execPath, [viteBin(), "--port", String(PORT), "--strictPort"], { cwd: REPO, stdio: "ignore", windowsHide: true });
  const web = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${prof}`, "--no-first-run", "--mute-audio", "--disable-extensions", "about:blank"], { stdio: "ignore", windowsHide: true });
  const stop = (p) => { if (p.exitCode == null) spawnSync("taskkill", ["/pid", String(p.pid), "/t", "/f"], { stdio: "ignore" }); };
  try {
    for (let i = 0, up = 0; up < 2; i++) {
      if (i > 60) return { ok: false, bad: ["The page checker couldn't start"] };
      await sleep(500);
      try { DEBUG = Number(fs.readFileSync(path.join(prof, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch { continue; }
      up = (await Promise.all([URL0, `http://127.0.0.1:${DEBUG}/json/version`].map((u) => fetch(u).then((r) => (r.ok ? 1 : 0), () => 0)))).reduce((a, b) => a + b);
    }
    const all = pageList().filter((p) => !only || p.id.includes(only)), found = {};
    let next = 0;
    // The first page alone, so vite has everything built before the rest come at once.
    const first = await Tab.open();
    await first.check(all[0], shots);
    await Promise.all([first, ...await Promise.all([1, 2, 3, 4, 5].map(() => Tab.open()))].map(async (tab) => {
      while (next < all.length) { const p = all[next++]; const bad = await tab.check(p, shots).catch(() => tab.check(p, shots)).catch((e) => [`couldn't be checked: ${e.message}`]); if (bad.length) found[p.id] = bad; }
    }));
    // The same trouble on many pages is one trouble.
    const by = new Map();
    for (const [id, bad] of Object.entries(found)) for (const b of bad) by.set(b, [...(by.get(b) ?? []), id]);
    const known = path.join(OUT, "pages-known.json"), had = readJson(known, []), now = [...by.keys()];
    if (!only) writeJson(known, now);
    return { ok: !now.length, seen: all.length, bad: [...by].map(([b, ids]) => `${b} (${ids.slice(0, 4).join(", ")}${ids.length > 4 ? ` and ${ids.length - 4} more` : ""})${had.includes(b) ? "" : " NEW"}`), shots };
  } finally {
    // Asked to close itself, so none of its helpers stay behind.
    try { const t = await (await fetch(`http://127.0.0.1:${DEBUG}/json/version`)).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; ws.onerror = ok; }); ws.send(JSON.stringify({ id: 1, method: "Browser.close" })); await sleep(1500); } catch { /* gone already */ }
    stop(web); stop(vite);
    for (let i = 0; i < 10; i++) { try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch { await sleep(500); } }
  }
}
function viteBin() {
  for (let d = REPO; ; d = path.dirname(d)) { const f = path.join(d, "node_modules/vite/bin/vite.js"); if (fs.existsSync(f)) return f; if (d === path.dirname(d)) throw new Error("vite isn't installed"); }
}
if (process.argv[1]?.endsWith("pages.mjs")) { console.log(JSON.stringify(await pages(process.argv[2]), null, 1)); process.exit(0); }
