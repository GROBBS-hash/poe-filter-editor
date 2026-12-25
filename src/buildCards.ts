/** A guide's title without its "[1.0]" and "Level 1 to Endgame". */
export const shortTitle = (s: string) => s.replace(/^\s*\[[^\]]*\]\s*/, "").replace(/\s+level\s+1\s+to\s+endgame$/i, "").trim();

/** Your build guides as character cards (25 Dec 2026, his pick B of mockups/my-build-looks-1: "they blend in Pathfinder,
 *  Huntress, Knight, Assassin... I have to like really look at which one I want"). A class portrait, a short name and the
 *  class in its own colour. Portraits: the game's own, public/classes (file names as in Path of Building's tree). */
type Cls = { color: string; asc: Record<string, string> };
const CLASSES: Record<string, Cls> = {
  Witch: { color: "#d98ac4", asc: { Infernalist: "Witch1", "Blood Mage": "Witch2", Lich: "Witch3", "Abyssal Lich": "Witch3b" } },
  Ranger: { color: "#86d28f", asc: { Deadeye: "Ranger1", Pathfinder: "Ranger3" } },
  Duelist: { color: "#ecd06f", asc: { "Master at Arms": "Duelist1", Knight: "Duelist2" } },
  Shadow: { color: "#b9a0f5", asc: { Assassin: "Shadow1", Infiltrator: "Shadow2" } },
  Warrior: { color: "#e57f68", asc: { Titan: "Warrior1", Warbringer: "Warrior2", "Smith of Kitava": "Warrior3" } },
  Sorceress: { color: "#6fd0de", asc: { Stormweaver: "Sorceress1", Chronomancer: "Sorceress2", "Disciple of Varashta": "Sorceress3" } },
  Huntress: { color: "#f0a35e", asc: { Amazon: "Huntress1", "Spirit Walker": "Huntress2", Ritualist: "Huntress3" } },
  Mercenary: { color: "#7dbcf0", asc: { Tactician: "Mercenary1", Witchhunter: "Mercenary2", "Gemling Legionnaire": "Mercenary3" } },
  Monk: { color: "#a5d4b4", asc: { "Martial Artist": "Monk1", Invoker: "Monk2", "Acolyte of Chayula": "Monk3" } },
  Druid: { color: "#b9c56a", asc: { Oracle: "Druid1", Shaman: "Druid2" } },
};
const NAMES = Object.entries(CLASSES).flatMap(([c, x]) => [c, ...Object.keys(x.asc)]).sort((a, b) => b.length - a.length);

/** A class or ascendancy's picture and colour; nothing for one that isn't a PoE 2 one. */
export function classLook(asc?: string | null, cls?: string | null): { img: string | null; color: string | null } {
  for (const n of [asc, cls]) {
    if (!n) continue;
    if (CLASSES[n]) return { img: `/classes/${n}.webp`, color: CLASSES[n].color };
    const c = Object.values(CLASSES).find((x) => x.asc[n]);
    if (c) return { img: `/classes/${c.asc[n]}.webp`, color: c.color };
  }
  return { img: null, color: null };
}

/** Short names for the guides he has; any other gets one made from its title. */
const SHORT: [RegExp, string][] = [
  [/acidic-concoction-pathfinder/, "Blade Vortex"], [/rage-poison-assassin/, "Rage Poison"], [/shadow-daggers-league-starter/, "Shadow levelling"],
  [/radiant-grief-righteous-fire/, "Radiant Grief"], [/redviles-(huntress|twink)/, "Freeze crossbow"], [/facebreaker/, "Facebreaker, 0 buttons"], [/immortal-squire-knight/, "Immortal Squire"],
];
export type CardGuide = { url: string; title: string; cls?: string | null; asc?: string | null };

export function cardName(g: CardGuide): string {
  const known = SHORT.find(([re]) => re.test(g.url));
  if (known) return known[1];
  const whole = shortTitle(g.title);
  let s = whole.replace(/\([^)]*\)/g, " ").replace(/^[^\s']+['’]s\s+/, "").split(/\s[-–|]\s|:\s/)[0];
  s = s.replace(/\b(the|new|best|ultimate|fastest|build|guide|leveling|levelling|endgame|end game|league start(er)?|twink|poe ?2)\b/gi, " ");
  for (const n of NAMES) s = s.replace(new RegExp(`\\b${n}\\b`, "gi"), " ");
  s = s.replace(/\s+/g, " ").trim();
  return s.length >= 3 ? s : whole;
}
/** "Knight", or "Any class" for a guide that says so. */
export const cardClass = (g: CardGuide) => (/\b(all|any) class(es)?\b/i.test(g.title) ? "Any class" : g.asc || g.cls || "");
