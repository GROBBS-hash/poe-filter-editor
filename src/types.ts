export type Item = {
  /** Jewels copied from the game: their mods by name ("Shimmering"), for Jewels with my mods. */
  mod_names?: string[] | null;
  item_class: string;
  rarity: string;
  name?: string | null;
  base_type: string;
  item_level?: number | null;
  stack_size?: number | null;
  quality?: number | null;
  sockets?: string | null;
  map_tier?: number | null;
  corrupted: boolean;
  mirrored: boolean;
  unidentified: boolean;
  /** Maps: blighted / blight-ravaged, and the conqueror or Elder guardian it belongs to (for its picture). */
  blighted?: boolean;
  uber_blighted?: boolean;
  zana_memory?: boolean;
  occupied_by?: string | null;
};

export type Action = "hide" | "highlight" | "louder" | "quieter";
export type Game = "Poe1" | "Poe2";

export type OldFile = { version: string; newest: string; level?: number | null };

export type ProfileInfo = {
  id: string;
  name: string;
  game: Game;
  base_file: string;
  output_file: string;
  parent?: string | null;
  rules: RuleInfo[];
  theme?: string | null;
  strictness?: number | null;
  base_version?: string | null;
  /** Built on a file of your own from an older NeverSink (`level`: the strictness it was made at). */
  old_file?: OldFile | null;
};

export type Overview = {
  profiles: ProfileInfo[];
  active?: string | null;
  poe1_dir: string;
  poe2_dir: string;
  batch_on: boolean;
};

export const RARITY_COLOUR: Record<string, string> = {
  Normal: "#c8c8c8",
  Magic: "#8888ff",
  Rare: "#ffff77",
  Unique: "#af6025",
  Currency: "#aa9e82",
  Gem: "#1ba29b",
  "Divination Card": "#9ee2ff",
};

export const COLOURS = [
  { name: "purple", hex: "#aa3cff" },
  { name: "gold", hex: "#ffc828" },
  { name: "cyan", hex: "#00f0be" },
  { name: "red", hex: "#ff3c3c" },
  { name: "green", hex: "#46e646" },
];

export const itemTitle = (i: Item) => i.name ?? i.base_type;
export const itemSub = (i: Item) =>
  [i.name ? i.base_type : null, i.item_class, i.item_level ? `ilvl ${i.item_level}` : null,
   i.map_tier ? `T${i.map_tier}` : null, i.corrupted ? "Corrupted" : null]
    .filter(Boolean).join(" · ");

export const STRICTNESS_NAMES = ["Soft", "Regular", "Semi-Strict", "Strict", "Very Strict", "Uber Strict", "Uber Plus Strict"];

export type RuleInfo = {
  index: number;
  label: string;
  detail?: {
    label: string; show: boolean; item_class: string; base_type: string; rarity?: string | null;
    min_stack?: number | null; below_stack?: number | null;
    style: { font_size?: number | null; text?: number[] | null; border?: number[] | null; background?: number[] | null;
      beam?: string | null; muted: boolean; sound?: string | null; minimap_parts?: [number, string, string] | null; label_hidden?: boolean };
  } | null;
  shadowed_by?: string | null;
  /** Switched off: listed, but left out of the filter. */
  off?: boolean;
  /** The saved look it uses, if any. */
  look?: string | null;
};
