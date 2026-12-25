/** Makes public/planner_poe2.json: the names the game's own Build Planner files use (src/buildFile.ts).
 *    { "passives": { "<tree id>": "<game id>" }, "gems": { "<name>": ["<game id>", 1 when it's a support] }, "uniques": ["<name>"] }
 *  Source: https://repoe-fork.github.io/poe2/ (passive_skill_trees/Default.json, skill_gems.min.json, uniques.min.json).
 *  Usage: node tools/build_planner_ids.mjs <folder with Default.json, gems.json, uniq.json>. Run it again after a patch that changes the tree. */
import fs from "node:fs";
const dir = process.argv[2];
const J = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const known = J("public/tree_poe2.json").nodes, passives = {}, gems = {};
for (const p of Object.values(J(`${dir}/Default.json`).passives)) if (known[p.hash]) passives[p.hash] = p.id;
// Two gems with one name: the one you can cut, not the one a unique grants.
const rank = ([id, g]) => (/\/Unique/.test(id) ? 2 : 0) + (g.crafting_level > 0 ? 0 : 1);
for (const [id, g] of Object.entries(J(`${dir}/gems.json`)).sort((a, b) => rank(a) - rank(b))) {
  const n = g.base_item.display_name;
  if (g.base_item.release_state !== "released" || /DNT|UNUSED|^\W*$/.test(n) || gems[n]) continue;
  gems[n] = g.gem_type === "support" ? [id, 1] : [id];
}
const uniques = [...new Set(Object.values(J(`${dir}/uniq.json`)).map((u) => u.name))].filter(Boolean).sort();
fs.writeFileSync("public/planner_poe2.json", JSON.stringify({ passives, gems, uniques }));
console.log(Object.keys(passives).length, "passives,", Object.keys(gems).length, "gems,", uniques.length, "uniques");
