// Fills core/data/challenges_poe2.json (the Challenges page's PoE 2 list) from poe2db's challenge page for a league,
// e.g. https://poe2db.tw/us/Conquerors_of_Wraeclast_challenges (save the page, then run this on the file).
//
//   node tools/build_challenges_poe2.mjs <poe2db page.html> [--out <file>] [--league "<name>"]
//
// poe2db's page has a "<League> Challenge /N" tab: per challenge a name, "Quantity: N", a description and its steps
// (li.achievementItems); and a "Challenge Rewards" tab: "Completed: N" + reward, with a hideout piece at every count.
// Mode: no steps = a running total; as many steps as the quantity = each; more steps than that = any N of them.
// Keeps the file's league/starts, bumps "version" so installed editors swap the list in from GitHub (main) within the hour.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(k); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const outArg = flag("--out");
const leagueArg = flag("--league");
const [pageFile] = args;
if (!pageFile) { console.error("usage: node tools/build_challenges_poe2.mjs <poe2db page.html> [--out <file>] [--league \"<name>\"]"); process.exit(1); }
const page = fs.readFileSync(pageFile, "utf8");

const decode = (s) => s.replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
const plain = (s) => decode(s.replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

// The first tab pane is the challenge list; the one after it the rewards.
const panes = [...page.matchAll(/<div id="([^"]+)" class="tab-pane[^"]*">/g)].map((m) => ({ id: m[1], at: m.index }));
const pane = (test) => {
  const i = panes.findIndex((p) => test(p.id));
  if (i < 0) return "";
  return page.slice(panes[i].at, i + 1 < panes.length ? panes[i + 1].at : page.length);
};
const listHtml = pane((id) => /Challenge$/.test(id));
const rewardHtml = pane((id) => /ChallengeRewards$/.test(id));
if (!listHtml) { console.error("No challenge list on that page (no tab ending in \"Challenge\")."); process.exit(1); }

const challenges = [];
const warnings = [];
// Each challenge is one column: <a ...>Name</a> ... Quantity: <span>N</span> ... achievementDescription ... li.achievementItems
for (const col of listHtml.split(/<div class="col">/).slice(1)) {
  const name = plain(col.match(/<a [^>]*>([\s\S]*?)<\/a>/)?.[1] ?? "");
  const need = Number(plain(col.match(/Quantity:\s*([\s\S]*?)<\/div>/)?.[1] ?? "")) || 1;
  const desc = plain(col.match(/class="achievementDescription">([\s\S]*?)<\/div>/)?.[1] ?? "");
  const steps = [...col.matchAll(/<li class="achievementItems">([\s\S]*?)<\/li>/g)].map((m) => plain(m[1])).filter(Boolean);
  if (!name) continue;
  let mode = "each";
  if (steps.length === 0) mode = "total";
  else if (steps.length > need) mode = "any";
  else if (steps.length < need) { warnings.push(`${name}: ${steps.length} steps but quantity ${need}; set to each of its steps, check it`); }
  const c = { name, mode, need: steps.length && steps.length < need ? steps.length : need, desc };
  if (steps.length) c.steps = steps;
  challenges.push(c);
}

// Rewards: the hideout piece that comes with every challenge once (at 1), then the other rewards at their counts.
const rewards = [];
const seen = new Map();
for (const m of rewardHtml.matchAll(/Completed:\s*(\d+)[\s\S]*?<a [^>]*>([\s\S]*?)<\/a>/g)) {
  const n = Number(m[1]), what = plain(m[2]);
  seen.set(what, (seen.get(what) ?? 0) + 1);
  rewards.push([n, what]);
}
const repeated = [...seen].filter(([, k]) => k > 3).map(([w]) => w);
const kept = [];
for (const [n, what] of rewards) {
  if (repeated.includes(what)) {
    if (!kept.some(([, w]) => w.startsWith(what))) kept.push([n, `${what} (a piece with every challenge)`]);
  } else if (!kept.some(([k, w]) => k === n && w === what)) kept.push([n, what]);
}
kept.sort((a, b) => a[0] - b[0]);

const dest = outArg ?? path.join(path.dirname(new URL(import.meta.url).pathname), "..", "core", "data", "challenges_poe2.json");
const old = fs.existsSync(dest) ? JSON.parse(fs.readFileSync(dest, "utf8")) : {};
const out = {
  version: (old.version ?? 1) + 1,
  _readme: [
    `PoE 2 challenges from ${path.basename(pageFile)} (poe2db.tw), built ${new Date().toISOString().slice(0, 10)} by tools/build_challenges_poe2.mjs. Used by core/src/challenges.rs.`,
    "mode: each = every step; any = 'need' of the steps; total = a running count up to 'need' (no steps).",
  ],
  league: leagueArg ?? old.league ?? "",
  ...(old.starts ? { starts: old.starts } : {}),
  rewards: kept.length ? kept : old.rewards ?? [],
  challenges,
  atlas_maps: old.atlas_maps ?? [],
  atlas_tiers: old.atlas_tiers ?? [],
};
fs.writeFileSync(dest, JSON.stringify(out, null, 1) + "\n");
console.log(`${challenges.length} challenges, ${out.rewards.length} rewards, version ${out.version} -> ${dest}`);
for (const c of challenges) console.log(`  ${c.name}: ${c.mode} ${c.need}${c.steps ? ` of ${c.steps.length}` : ""} | ${c.desc}`);
for (const r of out.rewards) console.log(`  reward at ${r[0]}: ${r[1]}`);
for (const w of warnings) console.warn(`  CHECK: ${w}`);
