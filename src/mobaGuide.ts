/** Mobalytics build guides (11 Dec 2026): turns the guide's own page data into a Lodestone guide, split into the
 * writer's stages (e.g. "Level 1-13 (Act 1)"), with their searches, gear priorities, gems and quest rewards.
 * The page keeps everything in window.__PRELOADED_STATE__ (a GraphQL cache); this only reads that, from a guide
 * page the player opened. */

/** A piece of a line: plain text, or a named thing (gem, item, passive) the writer linked. */
export type Part = { t: string; kind?: string; link?: string };
export type Line = { list: boolean; parts: Part[] };
export type GuideSearch = { text: string; label: string };
export type GuideGear = { slot: string; name: string; unique: boolean; mods: string[]; icon: string | null };
export type GuideGem = { skill: string; icon: string | null; supports: string[]; supportIcons?: (string | null)[]; set: string | number | null };
export type GuideStage = {
  title: string; from: number | null; to: number | null;
  notes: Line[]; gear: GuideGear[]; gearNotes: Line[]; gems: GuideGem[]; gemNotes: Line[]; searches: GuideSearch[];
};
export type GuideReward = { act: string; quest: string; area: string; reward: string; what: string };
export type Guide = {
  source: "mobalytics"; url: string; title: string; author: string; updated: string; game: "Poe1" | "Poe2";
  cls: string; asc: string; stages: GuideStage[]; notes: { title: string; lines: Line[] }[]; rewards: GuideReward[];
};

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The guide document in a Mobalytics page's preloaded state (PoE 1 or PoE 2), or null. */
export function findDocument(state: Any): Any | null {
  for (const key of ["poe2State", "poeState"]) {
    const qs = state?.[key]?.apollo?.graphqlV2?.queries;
    if (!qs) continue;
    for (const q of Object.values(qs) as Any[]) {
      const data = q?.state?.data;
      for (const d of Array.isArray(data) ? data : [data]) {
        const doc = d?.game?.documents?.userGeneratedDocumentBySlug?.data;
        if (doc?.data?.buildVariants) return { doc, game: key === "poe2State" ? "Poe2" : "Poe1" };
      }
    }
  }
  return null;
}

/** "elemental-armament-i" → "Elemental Armament I". */
const fromSlug = (s: string) => s.split("-").map((w) => (/^(i|ii|iii|iv|v)$/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");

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
  ["weapon", "Weapon"], ["weapon1", "Weapon"], ["mainHand", "Weapon"], ["offHand", "Off hand"], ["weapon2", "Weapon swap"], ["helmet", "Helmet"],
  ["body", "Body armour"], ["gloves", "Gloves"], ["boots", "Boots"], ["belt", "Belt"], ["amulet", "Amulet"], ["leftRing", "Ring"], ["rightRing", "Ring"],
  ["flask1", "Flask"], ["flask2", "Flask"], ["charm1", "Charm"], ["charm2", "Charm"], ["charm3", "Charm"],
];

function gearOf(eq: Any): GuideGear[] {
  if (!eq) return [];
  const known = new Map(SLOTS);
  return Object.entries(eq).filter(([, v]) => (v as Any)?.commonItem).map(([k, v]) => {
    const it = (v as Any).commonItem;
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
    const lv = title.match(/(\d+)\s*[-–]\s*(\d+)/) ?? title.match(/(\d+)\+?/);
    return {
      title, from: lv ? +lv[1] : null, to: lv && lv[2] ? +lv[2] : null,
      notes, gear: gearOf(v.equipment), gearNotes, gems: gemsOf(v.skillGems), gemNotes,
      searches: searchesIn([...notes, ...gearNotes, ...gemNotes]),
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
    updated: doc.updatedAt ?? "", game, cls: tag("class"), asc: tag("ascendancy"), stages, notes, rewards,
  };
}

/** The stage for a character level: the last one that starts at or below it. */
export function stageFor(g: Guide, level: number): number {
  let best = 0;
  g.stages.forEach((s, i) => { if (s.from !== null && s.from <= level) best = i; });
  return best;
}
