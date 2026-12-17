import { useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, SlidersHorizontal, X } from "lucide-react";

export type Shortcut = { id: string; name: string; hint: string; icon: ReactNode; binding?: string };
export type QuickAccess = { shortcuts: Shortcut[]; pins: string[]; togglePin: (id: string) => void };
const art: Record<string, number> = {
  pricecheck: 0, build: 1, maps: 2, craft: 3, wealth: 4, atlas: 5, gear: 6, searches: 7,
};
export function Relic({ index }: { index: number }) {
  return <span aria-hidden className="ec-relic" style={{ backgroundPosition: `${index % 4 * 100 / 3}% ${index > 3 ? 100 : 0}%` }}/>;
}

export default function Shortcuts({ shortcuts, pins, togglePin, go, game, lead }: QuickAccess & {
  go: (id: string) => void; game: string;
  /** A tile of its own before the pinned tools (PoE 2's Rares for gold switch). */
  lead?: ReactNode;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const visible = pins.flatMap(id => shortcuts.filter(s => s.id === id));
  const results = shortcuts.filter(s => s.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="ec-quick">
    <div className="ec-section"><h2>Quick access</h2>
      <button onClick={() => { setQuery(""); modal.current?.showModal(); }}><SlidersHorizontal size={14}/> Customise</button>
    </div>
    <div className="ec-shortcuts">
      {lead}
      {visible.map(s => <button key={s.id} onClick={() => go(s.id)} title={s.hint}>
        {art[s.id] != null ? <Relic index={art[s.id]} /> : <span className="ec-glyph">{s.icon}</span>}
        <span>{s.name}</span>
        {s.binding ? <kbd title="In game">{s.binding}</kbd> : <ArrowUpRight size={16}/>}
      </button>)}
      {!visible.length && <button onClick={() => modal.current?.showModal()}>+ Pin a tool to Home</button>}
    </div>
    <dialog className="ec-dialog" ref={modal} aria-label="Customise quick access"
      onClick={e => { if (e.target === modal.current) modal.current.close(); }}>
      <div>
        <div className="ec-section"><h2>Quick access · {game}</h2>
          <button aria-label="Close" onClick={() => modal.current?.close()}><X size={18}/></button></div>
        <p className="muted">Select tools in the order you want them on Home. Changes save automatically.</p>
        <input className="text" placeholder="Filter tools" aria-label="Filter tools" value={query} onChange={e => setQuery(e.target.value)} />
        <div className="ec-choices">
          {results.map(s => <button key={s.id} aria-pressed={pins.includes(s.id)} onClick={() => togglePin(s.id)} title={s.hint}>
            {s.icon}{s.name}{pins.includes(s.id) && <Check size={16}/>}
          </button>)}
          {!results.length && <p>No matching tools.</p>}
        </div>
        <div className="row between"><span className="muted">{visible.length} pinned</span>
          <button className="primary" onClick={() => modal.current?.close()}>Done</button>
        </div>
      </div>
    </dialog>
  </section>;
}
