// Builds core/data/levelling_poe2.json (the levelling window's PoE 2 campaign route) from Exile UI's PoE 2 leveling
// guide (Lailloken/Exile-UI, MIT: data/english/[leveltracker] default guide 2.json + areas 2.json).
//
//   node tools/build_levelling_poe2.mjs <guide 2.json> <areas 2.json>
//
// Same shape as levelling.json (PoE 1, from exile-leveling): areas, steps with (kind, value) parts and hint subs.
// Their markup: "(img:waypoint) to areaidg1_4 ;; the grelwood", "(hint)_ ...", "(color:red)...", "(quest:3_obelisks)",
// line prefixes "optional:", "leaguestart:" (league start only) and "twinkrun:" (speedruns with twinked gear: left out).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [guideFile, areasFile] = process.argv.slice(2);
if (!guideFile || !areasFile) { console.error("usage: node tools/build_levelling_poe2.mjs <guide 2.json> <areas 2.json>"); process.exit(1); }
const guide = JSON.parse(fs.readFileSync(guideFile, "utf8"));
const areasRaw = JSON.parse(fs.readFileSync(areasFile, "utf8"));

const title = (s) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Of|The|To|In|And)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase())
  // Exile UI shortens a few for its small window, and its title case gives "Traitor'S".
  .replace(/\bEncamp\.$/, "Encampment").replace(/^Ard\. /, "Ardura ").replace(/'S\b/g, "'s");
const areas = {};
areasRaw.forEach((list, i) => {
  for (const a of list) {
    const lvl = Math.round(Number(String(a.recommendation ?? "").split("|")[0])) || 0;
    areas[a.id.toLowerCase()] = { n: title(a.name), a: i + 1, l: lvl, t: a.id.includes("town") };
  }
});

const IMG = { waypoint: "waypoint", portal: "portal", checkpoint: "checkpoint", quest_2: "", quest: "", skill: "skill gem", skill2: "skill gem",
  support: "support gem", support2: "support gem", "in-out2": "", "in-out": "", ring: "ring", rune: "rune", exa: "exalt", jeweller: "jeweller's orb",
  alch: "alchemy orb", artificer: "artificer's orb", aug: "augmentation orb", "b-rune": "rune", gcp: "gemcutter's prism", regal: "regal orb",
  trans: "transmutation orb", spirit: "spirit gem", spirit2: "spirit gem", flasks: "flasks", town2: "", arena: "boss",
  // Compass directions (a number pad: 7 = top left).
  0: "the far", 1: "south-west", 2: "south", 3: "south-east", 4: "west", 6: "east", 7: "north-west", 8: "north", 9: "north-east" };

/** One guide line -> [parts, plain text]. */
function render(line) {
  let s = line;
  const parts = [];
  // Where it takes you: the last area id on the line.
  const ids = [...s.matchAll(/areaid(\w+)/g)].map((m) => m[1].toLowerCase());
  s = s.replace(/;;[^|,]*?(?=(\|\||,|$))/g, "");
  s = s.replace(/areaid(\w+)/g, (_, id) => areas[id.toLowerCase()]?.n ?? id);
  s = s.replace(/\(img:([\w-]+)\)/g, (_, k) => (IMG[k] ?? k.replace(/_/g, " ")));
  s = s.replace(/\barena:([\w.]+)/g, (_, b) => b.replace(/_/g, " "));
  s = s.replace(/\(color:[^)]+\)/g, "").replace(/\(quest:([^)]+)\)/g, (_, q) => q.replace(/_/g, " "));
  s = s.replace(/\(hint\)_?\s*-?\s*/g, "").replace(/[<>]/g, "").replace(/_/g, " ").replace(/\|\|/g, "·").replace(/\s+/g, " ").trim();
  const last = ids[ids.length - 1];
  if (last && areas[last]) {
    const kind = /\(img:waypoint\) to areaid/.test(line) ? "waypoint" : "enter";
    // The words before the zone, then the zone (coloured by the window).
    const name = areas[last].n;
    const i = s.lastIndexOf(name);
    if (i >= 0) { parts.push(["text", s.slice(0, i)], [kind, last]); if (s.slice(i + name.length).trim()) parts.push(["text", s.slice(i + name.length)]); }
    else parts.push(["text", s + " "], [kind, last]);
  } else parts.push(["text", s]);
  return parts;
}

const steps = [];
guide.forEach((act, ai) => {
  for (const entry of act) {
    // A page is a list of lines, or { condition: ["league-start", "yes"|"no"], lines } for league-start-only pages.
    const page = Array.isArray(entry) ? entry : entry.lines;
    const pageCond = Array.isArray(entry) ? [] : entry.condition[0] === "league-start" ? [entry.condition[1] === "no" ? "!LEAGUE_START" : "LEAGUE_START"] : [];
    let skipHints = false;
    for (const raw of page) {
      let line = raw.trim();
      if (!line) continue;
      const hint = line.startsWith("(hint)");
      // Notes about Exile UI's own settings ("info: optional rewards…") and their hints: not for us.
      // Also its markers ("<guide_is_ready_for_1.0_>", "<the_act-tracker_ends_here>") and "how to:" notes.
      if (/^(\(color:\w+\))?info:/i.test(line) || /^<[^>]*>$/.test(line) || /^how to:/i.test(line)) { skipHints = true; continue; }
      if (hint && skipHints) continue;
      skipHints = false;
      let cond = [...pageCond];
      if (/^twinkrun:/i.test(line)) continue;
      if (/^leaguestart:/i.test(line)) { if (!cond.includes("LEAGUE_START")) cond.push("LEAGUE_START"); line = line.replace(/^leaguestart:\s*/i, ""); }
      // 1.0 (11 Dec 2026): Exile UI's route has Acts 1-4; Acts 5 and 6 are new and not routed by anyone yet.
      if (/act-tracker ends here/i.test(line)) line = "route ends here for now: Acts 5 and 6 are new in 1.0 and get added once their zones are known";
      const parts = render(line);
      const text = parts.map((p) => p[0] === "text" ? p[1] : areas[p[1]]?.n ?? p[1]).join("").trim();
      if (!text) continue;
      if (hint && steps.length) { steps[steps.length - 1].subs.push(text); continue; }
      const step = { act: ai + 1, parts, subs: [] };
      if (cond.length) step.cond = cond;
      steps.push(step);
    }
  }
});

// PoE 2 1.0 has six acts. Until the guide covers them all, say where the route stops instead of leaving you guessing.
if (guide.length < 6) {
  steps.push({ act: guide.length, parts: [["text", `The route ends here: Act ${guide.length + 1} onwards is new in 1.0 and the guide doesn't cover it yet`]], subs: ["Follow the story; the act timer still counts every act"] });
}

const out = { credit: "PoE 2 route and zones from Exile UI's leveling guide by Lailloken (MIT).", areas, quests: {}, gems: [], steps };
const dest = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "core", "data", "levelling_poe2.json");
fs.writeFileSync(dest, JSON.stringify(out));
console.log(`steps ${steps.length}, areas ${Object.keys(areas).length} -> ${dest}`);
