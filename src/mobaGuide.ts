/** Mobalytics build guides (11 Dec 2026): turns the guide's own page data into a Lodestone guide, split into the
 * writer's stages (e.g. "Level 1-13 (Act 1)"), with their searches, gear priorities, gems and quest rewards.
 * The page keeps everything in window.__PRELOADED_STATE__ (a GraphQL cache); this only reads that, from a guide
 * page the player opened. */

/** A piece of a line: plain text, or a named thing (gem, item, passive) the writer linked. */
export type Part = { t: string; kind?: string; link?: string };
export type Line = { list: boolean; parts: Part[] };
export type GuideSearch = { text: string; label: string };
export type GuideGear = { slot: string; name: string; unique: boolean; mods: string[]; icon: string | null };

/** The colour a guide's item name gets, as in game (19 Dec 2026, he asked: "items that are unique have the unique colour
 *  ... if it's a rare item, then it's yellow"). Mobalytics only says unique or not, so: charms and flasks are magic
 *  (they can't be rare), anything else the guide names is a rare to buy or craft. */
export function rarityClass(g: GuideGear): string {
  if (g.unique) return "r-unique";
  return /charm|flask/i.test(g.slot) || /\b(charm|flask)$/i.test(g.name) ? "r-magic" : "r-rare";
}
export type GuideGem = { skill: string; icon: string | null; supports: string[]; supportIcons?: (string | null)[]; set: string | number | null };
/** A passive the writer put in their "take these in this order" list. */
export type GuidePick = { id: number; name: string; icon: string | null };
/** A stage's passive tree: the game's own passive ids (the same ids the tree data uses). */
export type GuideTree = {
  nodes: number[]; set1: number[]; set2: number[]; asc: number[];
  /** Notables / ascendancy points in the order the writer says to take them. */
  order: GuidePick[]; ascOrder: GuidePick[];
  /** Attribute passives: which attribute the writer picked on each. */
  attrs: { id: number; attr: string }[];
};
export type GuideStage = {
  title: string; from: number | null; to: number | null;
  notes: Line[]; gear: GuideGear[]; gearNotes: Line[]; gems: GuideGem[]; gemNotes: Line[]; searches: GuideSearch[];
  tree?: GuideTree | null;
  /** A Knight's Squire wears his own gear (25 Dec 2026). */
  squire?: GuideGear[];
};
export type GuideReward = { act: string; quest: string; area: string; reward: string; what: string };
export type Guide = {
  /** "own": your own build (ownGuide.ts), planned here, never checked on Mobalytics. */
  source: "mobalytics" | "own"; url: string; title: string; author: string; updated: string; game: "Poe1" | "Poe2";
  cls: string; asc: string; stages: GuideStage[]; notes: { title: string; lines: Line[] }[]; rewards: GuideReward[];
  /** The guide's Path of Building code, when the writer gave one. */
  pob?: string | null;
  /** How the guide was read: bump GUIDE_READ when reading improves, so saved guides are read again once. */
  read?: number;
  /** Own builds: the players its pieces come from. */
  sources?: string[];
  /** Own builds: your character as a Path of Building code (Best gains first measures on it). */
  charPob?: { code: string; at: string; title?: string; points?: number };
  /** Own builds: the last Best gains first list (BestGains.tsx GainResult). */
  gains?: unknown;
};
/** 2: trees (0.2.180); 3: weapons, which sit per weapon set (11 Dec 2026); 4: act numbers and {n} marks are not levels (17 Dec);
 *  5: "unleash-2" is Unleash (23 Dec). */
export const GUIDE_READ = 5;

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The guide document in a Mobalytics page's preloaded state (PoE 1 or PoE 2), or null. */
export function findDocument(state: Any): Any | null {
  for (const key of ["poe2State", "poeState"]) {
    const qs = state?.[key]?.apollo?.graphqlV2?.queries;
    if (!qs) continue;
    for (const q of Object.values(qs) as Any[]) {
      const data = q?.state?.data;
      for (const d of Array.isArray(data) ? data : [data]) {
        const ds = d?.game?.documents;
        // A guide on a writer's own profile page (/profile/<name>/builds/...) comes under the second name (22 Dec).
        const doc = (ds?.userGeneratedDocumentBySlug ?? ds?.userGeneratedDocumentBySlugifiedName)?.data;
        if (doc?.data?.buildVariants) return { doc, game: key === "poe2State" ? "Poe2" : "Poe1" };
      }
    }
  }
  return null;
}

/** "elemental-armament-i" → "Elemental Armament I". A number at the end only tells two pages of one name apart
 *  ("unleash-2" is the support, "unleash" the skill): dropped (23 Dec 2026, he looked for an "Unleash 2" in game). */
export const fromSlug = (s: string) => s.replace(/-\d+$/, "").split("-").map((w) => (/^(i|ii|iii|iv|v)$/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");

/** A rich-text value (Lexical editor JSON) → lines of parts. */
export function richLines(v: Any): Line[] {
  const root = v?.value?.root ?? v?.root;
  if (!root) return [];
  const out: Line[] = [];
  const inline = (n: Any, parts: Part[]) => {
    if (!n) return;
    if (n.type === "text" && typeof n.text === "string") parts.push({ t: n.text });
    else if (n.type === "static-data-widget") parts.push({ t: n.label ?? fromSlug(n.id ?? ""), kind: n.groupId ?? "thing", link: n.link ?? undefined });
    else if (n.type === "link") { const p: Part[] = []; (n.children ?? []).forEach((c: Any) => inline(c, p)); parts.push({ t: p.map((x) => x.t).join(""), kind: "link", link: n.url }); }
    else if (n.type === "linebreak") parts.push({ t: "\n" });
    else (n.children ?? []).forEach((c: Any) => inline(c, parts));
  };
  const block = (n: Any, list: boolean) => {
    if (n.type === "list") { (n.children ?? []).forEach((c: Any) => block(c, true)); return; }
    if (n.type === "listitem" && (n.children ?? []).some((c: Any) => c.type === "list")) {
      const parts: Part[] = [];
      (n.children ?? []).filter((c: Any) => c.type !== "list").forEach((c: Any) => inline(c, parts));
      if (parts.length) out.push({ list: true, parts });
      (n.children ?? []).filter((c: Any) => c.type === "list").forEach((c: Any) => block(c, true));
      return;
    }
    const parts: Part[] = [];
    inline(n, parts);
    if (parts.some((p) => p.t.trim() || p.kind)) out.push({ list, parts });
  };
  (root.children ?? []).forEach((c: Any) => block(c, false));
  return out;
}

export const lineText = (l: Line) => l.parts.map((p) => p.t).join("").replace(/\s+/g, " ").trim();

/** Stash or vendor searches written in the notes: runs of "quoted" groups with regex in them. */
export function searchesIn(lines: Line[]): GuideSearch[] {
  const out: GuideSearch[] = [];
  for (const l of lines) {
    const s = l.parts.map((p) => p.t).join("");
    for (const m of s.matchAll(/(?:!?"[^"\n]{2,}"\s*)+/g)) {
      const text = m[0].trim();
      if (!/[|\\[\]!.*]/.test(text) || text.length > 250 || out.some((o) => o.text === text)) continue;
      const label = s.slice(0, m.index).replace(/[:\-–\s]+$/, "").trim();
      out.push({ text, label: label || "Search" });
    }
  }
  return out;
}

const SLOTS: [string, string][] = [
  ["weapon", "Weapon"], ["weapon1", "Weapon"], ["mainHand", "Weapon"], ["offHand", "Off hand"], ["weapon2", "Weapon swap"], ["offHand2", "Off hand swap"], ["helmet", "Helmet"],
  ["body", "Body armour"], ["gloves", "Gloves"], ["boots", "Boots"], ["belt", "Belt"], ["amulet", "Amulet"], ["leftRing", "Ring"], ["rightRing", "Ring"],
  ["flask1", "Flask"], ["flask2", "Flask"], ["charm1", "Charm"], ["charm2", "Charm"], ["charm3", "Charm"],
];

function gearOf(eq: Any): GuideGear[] {
  if (!eq) return [];
  const known = new Map(SLOTS);
  // Weapons sit one level deeper, per weapon set: mainHand.set1.commonItem (seen 11 Dec 2026).
  const flat: [string, Any][] = [];
  for (const [k, v] of Object.entries(eq) as [string, Any][]) {
    if (v?.commonItem) flat.push([k, v]);
    else if (k === "mainHand" || k === "offHand") for (const n of [1, 2]) {
      const w = v?.[`set${n}`]; if (w?.commonItem) flat.push([n === 1 ? k : k === "mainHand" ? "weapon2" : "offHand2", w]);
    }
  }
  return flat.map(([k, v]) => {
    const it = v.commonItem;
    return { slot: known.get(k) ?? fromSlug(k), name: it.name ?? "", unique: !!it.isUnique, icon: it.iconURL ?? null,
      mods: (it.explicitDescriptions ?? []).map((e: Any) => e.description).filter(Boolean) };
  });
}

function gemsOf(sg: Any): GuideGem[] {
  return (sg?.gems ?? []).filter((g: Any) => g.activeSkill).map((g: Any) => ({
    skill: g.activeSkill.name ?? fromSlug(g.activeSkill.gemSlug ?? ""), icon: g.activeSkill.gemIconURL ?? null,
    supports: (g.subSkills ?? []).map((s: Any) => s.name ?? fromSlug(s.gemSlug ?? "")),
    supportIcons: (g.subSkills ?? []).map((s: Any) => s.gemIconURL ?? s.iconURL ?? null),
    set: g.weaponSet ?? null,
  }));
}

/** "node-10364" → 10364. */
const nodeId = (slug: unknown) => { const m = String(slug ?? "").match(/(\d+)$/); return m ? +m[1] : null; };
const ids = (list: Any) => (Array.isArray(list) ? list : []).map(nodeId).filter((n: number | null): n is number => n !== null);
const picks = (list: Any): GuidePick[] => (Array.isArray(list) ? list : [])
  .map((p: Any) => ({ id: nodeId(p?.slug), name: String(p?.name ?? "").trim(), icon: p?.iconURL ?? null }))
  .filter((p: { id: number | null }): p is GuidePick => p.id !== null);

/** Mobalytics also lists some main-tree travel nodes under set I or II (12 Dec 2026, he saw "II" on travel nodes:
 *  "that's not possible"). A node in the main tree is a normal point, so drop it from the set lists. */
export function cleanSets(t: GuideTree): GuideTree {
  const main = new Set(t.nodes);
  return { ...t, set1: t.set1.filter((id) => !main.has(id)), set2: t.set2.filter((id) => !main.has(id)) };
}

/** A stage's passive tree (buildVariants.values[i].passiveTree), or null when the writer left it empty. */
export function treeOf(pt: Any): GuideTree | null {
  if (!pt) return null;
  const t: GuideTree = {
    nodes: ids(pt.mainTree?.selectedSlugs), set1: ids(pt.set1Tree?.selectedSlugs), set2: ids(pt.set2Tree?.selectedSlugs),
    asc: ids(pt.ascendancyTree?.selectedSlugs), order: picks(pt.mainTree?.priorityList), ascOrder: picks(pt.ascendancyTree?.priorityList),
    attrs: (Array.isArray(pt.attributeNodes) ? pt.attributeNodes : []).map((a: Any) => ({ id: nodeId(a?.nodeSlug), attr: String(a?.attribute ?? "") }))
      .filter((a: { id: number | null }) => a.id !== null) as { id: number; attr: string }[],
  };
  return t.nodes.length || t.asc.length ? cleanSets(t) : null;
}

/** The PoB code field: a string, or an object holding one. */
const pobOf = (v: Any): string | null => {
  const s = typeof v === "string" ? v : v?.value ?? v?.code ?? v?.pobCode ?? null;
  return typeof s === "string" && s.trim().length > 20 ? s.trim() : null;
};

/** The first rich value in a widget's data (each widget names its own: descriptionPoeEquipment, …). */
function widgetRich(data: Any, prefix: string): Line[] {
  if (!data) return [];
  const k = Object.keys(data).find((x) => x.startsWith(prefix) && data[x]?.value?.root);
  return k ? richLines(data[k]) : [];
}

export function parseMobalytics(found: { doc: Any; game: "Poe1" | "Poe2" }, url: string): Guide {
  const { doc, game } = found;
  const byId = new Map<string, Any>((doc.content ?? []).map((c: Any) => [c.id, c]));
  const tag = (group: string) => (doc.tags?.data ?? []).find((t: Any) => t.groupSlug === group)?.name ?? "";
  const variantsWidget = (doc.content ?? []).find((c: Any) => /ContentVariants/.test(c.__typename));
  const titles: Any[] = variantsWidget?.data?.childrenVariants ?? [];
  const values: Any[] = doc.data?.buildVariants?.values ?? [];
  const inVariants = new Set<string>(titles.flatMap((t) => t.childrenIds ?? []));

  const stages: GuideStage[] = values.map((v, i) => {
    const t = titles[i];
    const title = t?.title ?? `Stage ${i + 1}`;
    const kids = (t?.childrenIds ?? []).map((id: string) => byId.get(id)).filter(Boolean);
    const eqW = kids.find((c: Any) => /Equipment/.test(c.__typename));
    const gemW = kids.find((c: Any) => /SkillGems/.test(c.__typename));
    const gearNotes = widgetRich(eqW?.data, "description");
    const gemNotes = widgetRich(gemW?.data, "description");
    const notes = t?.description ? richLines(t.description) : [];
    // Levels only: not the writer's ordering marks ("Act 1 {1}", Ky 17 Dec) or act numbers ("Act 5-6").
    const lvText = title.replace(/\{\d+\}/g, "").replace(/\bacts?\s*\d+(\s*[-–]\s*\d+)?/gi, "");
    // A lone number is a level only after "Level"/"Lvl" or before "+" ("BV Step 2" isn't level 2).
    const range = lvText.match(/(\d+)\s*[-–]\s*(\d+)/);
    const one = lvText.match(/(?:level|lvl|lv)\.?\s*(\d+)|(\d+)\s*\+/i);
    const lv = range ?? (one ? [one[0], one[1] ?? one[2]] : null);
    return {
      title, from: lv ? +lv[1] : null, to: lv && lv[2] ? +lv[2] : null,
      notes, gear: gearOf(v.equipment), gearNotes, gems: gemsOf(v.skillGems), gemNotes,
      searches: searchesIn([...notes, ...gearNotes, ...gemNotes]),
      tree: treeOf(v.passiveTree),
      ...(v.squireEquipment && gearOf(v.squireEquipment).length ? { squire: gearOf(v.squireEquipment) } : {}),
    };
  });

  // The writer's other text blocks (not inside a stage): introduction, how to play, ascendancy.
  const notes = (doc.content ?? []).filter((c: Any) => /RichText/.test(c.__typename) && !inVariants.has(c.id))
    .map((c: Any) => ({ title: c.data?.title?.value ?? (typeof c.data?.title === "string" ? c.data.title : ""), lines: widgetRich(c.data, "") }))
    .map((n: { title: Any; lines: Line[] }) => ({ title: typeof n.title === "string" ? n.title : "", lines: n.lines.length ? n.lines : [] }))
    .filter((n: { lines: Line[] }) => n.lines.length);

  const rewards: GuideReward[] = (doc.data?.questRewards?.quests ?? []).map((q: Any) => ({
    act: q.quest?.act ?? "", quest: q.quest?.name ?? "", area: q.quest?.area ?? "", reward: q.reward?.name ?? "",
    what: q.reward?.bakedDescription ?? (q.reward?.modifiers ?? []).join(", "),
  }));

  return {
    source: "mobalytics", url, title: doc.data?.name ?? "Guide", author: doc.author?.name ?? doc.author?.data?.name ?? doc.author?.slug ?? "",
    updated: doc.updatedAt ?? "", game, cls: tag("class"), asc: tag("ascendancy"), stages, notes, rewards, pob: pobOf(doc.data?.pobCode), read: GUIDE_READ,
  };
}

/** The stage for a character level: the last one that starts at or below it. */
export function stageFor(g: Guide, level: number): number {
  let best = 0;
  g.stages.forEach((s, i) => { if (s.from !== null && s.from <= level) best = i; });
  return best;
}
