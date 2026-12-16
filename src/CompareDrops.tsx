import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronDown, EyeOff, Music2, ArrowRight } from "lucide-react";
import type { Drop } from "./DropPreview";
import type { ProfileInfo, Item } from "./types";
import { STRICTNESS_NAMES } from "./types";
import { friendly } from "./errors";
import { PageLoading } from "./Loading";
import { GAME_COLOURS } from "./StyleEditor";
import { ItemIcon } from "./icons";

type Sample = { drops: Drop[]; base: Drop[]; area_level: number };
const colour = (rgba?: number[] | null, fallback = "transparent") =>
  rgba ? `rgba(${rgba.slice(0,3).join(",")},${(rgba[3] ?? 255)/255})` : fallback;
function outcome(d: Drop) {
  if (d.visibility === "Hide") return "Hidden";
  if (d.style.label_hidden) return "Icon only";
  return d.visibility === "Minimal" ? "Minimal" : "Shown";
}
function difference(before: Drop, after: Drop) {
  if (outcome(before) !== outcome(after)) return outcome(after);
  if (after.visibility === "Hide") return "Same";
  return JSON.stringify(before.style) === JSON.stringify(after.style) ? "Same" : "Restyled";
}

function Label({ drop }: { drop: Drop }) {
  const s = drop.style;
  if (drop.visibility === "Hide") return <span className="ec-hidden"><EyeOff size={15}/>Hidden</span>;
  return <span className="ec-sample">
    {s.beam && <i style={{ background: GAME_COLOURS[s.beam] || "#fff" }}/>}
    {s.label_hidden ? "◆ Icon only" :
      <span style={{color:colour(s.text,"#ddd"),background:colour(s.background,"#000a"),
        borderColor:colour(s.border),fontSize:Math.max(11, Math.min(19, (s.font_size ?? 32)/2.4))}}>{drop.text}</span>}
    {s.sound && !s.muted && <Music2 size={14}/>}
  </span>;
}

function Explanation({ drop }: { drop: Drop }) {
  const s = drop.style;
  return <div><strong>{outcome(drop)}</strong> · {drop.reason || "Default behaviour"}
    <div className="muted small">{[s.muted ? "Muted" : s.sound, s.beam && s.beam + " beam", s.minimap, s.font_size && "Size " + s.font_size].filter(Boolean).join(" · ")}</div>
  </div>;
}

/** Read-only check. Both sides use the same items and area level, without reloading the game. */
export default function CompareDrops({profile, edit}: {profile: ProfileInfo; edit: (item: Item) => void}) {
  const [area,setArea] = useState<number | null>(null);
  const [data,setData] = useState<Sample | null>(null);
  const [error,setError] = useState("");
  const [mode,setMode] = useState("All");
  const [query,setQuery] = useState("");
  const [expanded,setExpanded] = useState(-1);
  useEffect(() => {
    let alive = true;
    setData(null); setError(""); setExpanded(-1);
    invoke<Sample>("preview_drops",{id:profile.id,theme:null,areaLevel:area,compareBase:true}).then(result => {
      if (!result?.base || result.base.length !== result.drops.length) throw Error("Could not match the two samples.");
      if (alive) setData(result);
    }).catch(e => { if (alive) setError(friendly(e)); });
    return () => { alive = false; };
  },[profile,area]);
  const rows = data?.drops.map((drop,i) => ({drop,base:data.base[i],i,change:difference(data.base[i],drop)})) ?? [];
  const filters = { All: rows, Changed: rows.filter(r=>r.change !== "Same"), "Now hidden":rows.filter(r=>r.change === "Hidden") };
  const visible = filters[mode as keyof typeof filters].filter(({drop}) =>
    [drop.text,drop.item.name,drop.item.item_class,drop.item.rarity].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="card ec-compare">
    <div className="row between">
      <div><h2>{profile.name}</h2><span className="muted small">Sample drops{data ? " · Area level " + data.area_level : ""} · Select a row to see why</span></div>
      <div className="ec-segments">{([["Current",null],["Levelling",30],["Maps",80]] as const).map(([name,value]) =>
        <button key={name} aria-pressed={area===value} onClick={()=>setArea(value)}>{name}</button>)}</div>
    </div>
    <div className="ec-toolbar">
      {Object.entries(filters).map(([name,list])=><button key={name} aria-pressed={mode===name} onClick={()=>setMode(name)}>
        {name} {data && <b>{list.length}</b>}</button>)}
      <input className="text" type="search" placeholder="Filter sample items" aria-label="Filter sample items" value={query} onChange={e=>setQuery(e.target.value)} />
    </div>
    {error ? <div role="alert">{error}</div> : !data ? <PageLoading/> : <>
      <div className="ec-drop-row ec-drop-head"><span>Item</span><span>{profile.strictness == null ? "Base file" : "NeverSink · "+STRICTNESS_NAMES[profile.strictness]}</span><span>With your edits</span><span>Change</span></div>
      {!visible.length && <div className="empty">{query ? "No drops match that search." : "No matching changes in this sample."}</div>}
      {visible.map(({drop,base,i,change})=><div key={i}>
        <button className="ec-drop-row" aria-expanded={expanded===i} onClick={()=>setExpanded(expanded===i?-1:i)}>
          <span className="ec-item"><ItemIcon name={drop.item.name} base={drop.item.base_type} size={30} /><span>{drop.text}<small>{drop.item.rarity} · {drop.item.item_class}</small></span></span>
          <Label drop={base}/><Label drop={drop}/>
          <span className="ec-diff" data-change={change}>{change}<ChevronDown size={14}/></span>
        </button>
        {expanded===i && <div className="ec-drop-row ec-explain"><span>Rule details</span>
          <Explanation drop={base}/><Explanation drop={drop}/>
          <button onClick={()=>edit(drop.item)}>Edit item <ArrowRight size={13}/></button>
        </div>}
      </div>)}
      <p className="muted small">A sample of common drops and your edited items. Counts apply to this sample only. The bars show beams and the notes indicate drop sounds.</p>
    </>}
  </section>;
}
