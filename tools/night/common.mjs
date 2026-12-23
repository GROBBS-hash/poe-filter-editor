// Shared by the nightly checks (23 Dec 2026, he asked). They only read: the app's data folder, the saved pictures, the
// pages in a hidden browser, and a few public trade searches. What they keep goes in `lodestone-night`, beside the repo.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// A worktree sits in <repo>/.claude/worktrees/<name>: the folder is beside the real one either way.
export const MAIN = REPO.replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, "");
export const OUT = process.env.LODESTONE_NIGHT ?? path.join(path.dirname(MAIN), "lodestone-night");
export const DATA = path.join(process.env.APPDATA ?? os.homedir(), "com.grobbs.poefiltereditor");
export const GAMES = path.join(os.homedir(), "Documents", "My Games");
fs.mkdirSync(OUT, { recursive: true });

export const readJson = (f, or = null) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return or; } };
export const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 1));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function gameOn() {
  try { return /PathOfExile/i.test(execFileSync("tasklist", ["/fo", "csv", "/nh"], { encoding: "utf8" })); } catch { return true; }
}
