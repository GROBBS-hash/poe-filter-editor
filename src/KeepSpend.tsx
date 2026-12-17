import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { usePersist } from "./usePersist";
import { ItemIcon } from "./icons";
import { MechArt } from "./mechArt";
import { moneyShortText } from "./money";
import { Worth, type Valued } from "./Wealth";

/** poe.ninja's kind → a group on the page, with the mechanic's minimap icon where it has one. */
const GROUPS: { label: string; mech?: string; cats: string[] }[] = [
  { label: "Currency", cats: ["Currency"] },
  { label: "Ritual and omens", mech: "ritual", cats: ["Ritual", "Omen"] },
  { label: "Breach", mech: "breach", cats: ["Breach"] },
  { label: "Delirium", mech: "delirium", cats: ["Delirium", "DeliriumOrb"] },
  { label: "Abyss", mech: "abyss", cats: ["Abyss"] },
  { label: "Expedition", mech: "expedition", cats: ["Expedition", "Artifact"] },
  { label: "Essences", mech: "essence", cats: ["Essences", "Essence"] },
  { label: "Blight", mech: "blight", cats: ["Oil", "BlightedMap", "BlightRavagedMap"] },
  { label: "Bestiary", mech: "bestiary", cats: ["Beast"] },
  { label: "Delve", cats: ["Fossil", "Resonator"] },
  { label: "Runes", cats: ["Runes"] },
  { label: "Soul cores", cats: ["SoulCores"] },
  { label: "Verisium", cats: ["Verisium"] },
  { label: "Idols", cats: ["Idols"] },
  { label: "Fragments", cats: ["Fragments", "Fragment", "Invitation"] },
  { label: "Divination cards", cats: ["DivinationCard"] },
  { label: "Gems", cats: ["UncutGems", "LineageSupportGems", "SkillGem"] },
  { label: "Maps", cats: ["Map", "Waystones"] },
];
const groupOf = (cat: string) => GROUPS.find((g) => g.cats.includes(cat))
  ?? (cat.startsWith("Unique") ? { label: "Uniques", cats: [] } : { label: "Other", cats: [] });

type Kind = { name: string; each: number; cat: string };
type Row = { name: string; count: number; value: number; cat: string; icon?: string };
type Held = { name: string; count: number };

/**
 * "Keep or spend" (17 Dec, from Arbiter's net worth vs liquid worth): what you hold, grouped by league mechanic, with a
 * Keep switch on each thing you're holding on to. Spendable = the rest. PoE 1 reads the last stash scan; PoE 2's stash
 * can't be read (the website login only reaches PoE 1), so there you add what you hold and how many.
 */
export default function KeepSpend({ poe2, items, divine, keep, setKeep }: {
  poe2: boolean; items: Valued[]; divine: number | null; keep: string[]; setKeep: (k: string[]) => void;
}) {
  const [held, setHeld] = usePersist<Held[]>("wealth.held.poe2", []);
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [open, setOpen] = useState<string[]>([]);
  const [add, setAdd] = useState("");

  // PoE 1: the scan's items, the same thing in several places added up. PoE 2: the list you keep here.
  const scanned = useMemo(() => {
    const m = new Map<string, Row>();
    for (const it of items) {
      const r = m.get(it.name);
      if (r) { r.count += it.stack; r.value += it.value; } else m.set(it.name, { name: it.name, count: it.stack, value: it.value, cat: "", icon: it.icon });
    }
    return [...m.values()];
  }, [items]);
  useEffect(() => {
    invoke<Kind[]>("price_kinds", { names: poe2 ? null : scanned.map((r) => r.name) }).then(setKinds).catch(() => setKinds([]));
  }, [poe2, scanned]);
  const kindOf = useMemo(() => new Map(kinds.map((k) => [k.name, k])), [kinds]);
  const rows: Row[] = poe2
    ? held.map((h) => ({ name: h.name, count: h.count, value: (kindOf.get(h.name)?.each ?? 0) * h.count, cat: kindOf.get(h.name)?.cat ?? "" }))
    : scanned.map((r) => ({ ...r, cat: kindOf.get(r.name)?.cat ?? "" }));

  const groups = useMemo(() => {
    const out = new Map<string, { label: string; mech?: string; rows: Row[]; total: number; kept: number }>();
    for (const r of rows) {
      const g = groupOf(r.cat);
      const e = out.get(g.label) ?? { label: g.label, mech: g.mech, rows: [], total: 0, kept: 0 };
      e.rows.push(r); e.total += r.value; if (keep.includes(r.name)) e.kept += r.value;
      out.set(g.label, e);
    }
    for (const g of out.values()) g.rows.sort((a, b) => b.value - a.value);
    return [...out.values()].sort((a, b) => b.total - a.total);
  }, [rows, keep]);
  const total = groups.reduce((a, g) => a + g.total, 0);
  const kept = groups.reduce((a, g) => a + g.kept, 0);

  const toggle = (names: string[], on: boolean) =>
    setKeep(on ? [...new Set([...keep, ...names])] : keep.filter((n) => !names.includes(n)));
  const addHeld = () => {
    const k = kinds.find((x) => x.name.toLowerCase() === add.trim().toLowerCase());
    if (!k) return;
    setHeld(held.some((h) => h.name === k.name) ? held : [...held, { name: k.name, count: 1 }]);
    setOpen((o) => [...new Set([...o, groupOf(k.cat).label])]);
    setAdd("");
  };
  const setCount = (name: string, n: number) => setHeld(held.map((h) => (h.name === name ? { ...h, count: Math.max(0, n) } : h)));

  return (
    <div className="card ks">
      <h2>Keep or spend</h2>
      <p className="muted small">
        {poe2 ? "Add what you hold (the PoE 2 stash can't be read from the website) and how many. "
          : "Everything your last scan priced, grouped by league mechanic. "}
        Switch on <b>Keep</b> for anything you're holding on to (a build's next upgrade, a set you're collecting): the
        spendable number leaves it out.
      </p>
      <div className="tiles ks-tiles">
        <div className="tile"><div className="tile-lab">Worth in all</div><div className="tile-val"><Worth c={total} divine={divine} /></div></div>
        <div className="tile gold"><div className="tile-lab">Spendable</div><div className="tile-val"><Worth c={total - kept} divine={divine} /></div>
          <div className="tile-sub">{kept > 0 ? `${moneyShortText(kept, divine)} kept` : "nothing kept yet"}</div></div>
      </div>
      {poe2 && (
        <div className="row ks-add">
          <input list="ks-kinds" value={add} placeholder="Add: Divine Orb, Omen of…, Greater Essence of…" onChange={(e) => setAdd(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addHeld()} />
          <datalist id="ks-kinds">{kinds.map((k) => <option key={k.name} value={k.name} />)}</datalist>
          <button className="small" disabled={!kinds.some((x) => x.name.toLowerCase() === add.trim().toLowerCase())} onClick={addHeld}>Add</button>
        </div>
      )}
      {groups.length === 0 && <p className="muted small">{poe2 ? "Nothing added yet." : "Scan your stash to fill this in."}</p>}
      {groups.map((g) => {
        const isOpen = open.includes(g.label);
        const allKept = g.rows.every((r) => keep.includes(r.name));
        return (
          <div key={g.label} className="ks-group">
            <div className="ks-head" onClick={() => setOpen(isOpen ? open.filter((x) => x !== g.label) : [...open, g.label])}>
              <span className="ks-ico">{g.mech ? <MechArt m={g.mech} size={26} /> : <ItemIcon name={g.rows[0]?.name} base={g.rows[0]?.name} size={26} />}</span>
              <b>{g.label}</b><span className="muted small">{g.rows.length} {g.rows.length === 1 ? "kind" : "kinds"}</span>
              <span className="ks-sum"><Worth c={g.total - g.kept} divine={divine} />{g.kept > 0 && <span className="muted small"> spendable of {moneyShortText(g.total, divine)}</span>}</span>
              <label className="ks-keep" onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" checked={allKept} onChange={(e) => toggle(g.rows.map((r) => r.name), e.target.checked)} /> Keep all
              </label>
              <span className="muted">{isOpen ? "▾" : "▸"}</span>
            </div>
            {isOpen && (
              <table className="w-table"><tbody>
                {g.rows.map((r) => (
                  <tr key={r.name} className={keep.includes(r.name) ? "ks-kept" : ""}>
                    <td style={{ width: 30 }}>{r.icon ? <img src={r.icon} alt="" width={24} height={24} /> : <ItemIcon name={r.name} base={r.name} size={24} />}</td>
                    <td>{r.name}{!poe2 && r.count > 1 ? ` ×${r.count}` : ""}</td>
                    {poe2 && <td style={{ width: 90 }}><input type="number" min={0} className="ks-count" value={r.count} onChange={(e) => setCount(r.name, +e.target.value)} /></td>}
                    <td><Worth c={r.value} divine={divine} /></td>
                    <td style={{ width: 70 }}><label className="ks-keep"><input type="checkbox" checked={keep.includes(r.name)} onChange={(e) => toggle([r.name], e.target.checked)} /> Keep</label></td>
                    {poe2 && <td style={{ width: 24 }}><button className="link small" title="Take off the list" onClick={() => setHeld(held.filter((h) => h.name !== r.name))}>×</button></td>}
                  </tr>
                ))}
              </tbody></table>
            )}
          </div>
        );
      })}
    </div>
  );
}
