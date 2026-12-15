import { Tip } from "./Help";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ProfileInfo } from "./types";
import BasesCard from "./Bases";
import DustCard, { DustSettings } from "./Dust";
import StyleEditor, { CustomStyle, LookButton, Preview } from "./StyleEditor";
import { ItemIcon } from "./icons";
import { SoundButton } from "./SoundPicker";

type Group = "Uniques" | "DivinationCards" | "Currency" | "Other";
type Tier = { min: number; style: CustomStyle; divines?: number | null };
type GroupSettings = { group: Group; enabled: boolean; tiers: Tier[]; hide_below?: number | null; whole_stack?: boolean };
type Settings = { enabled: boolean; groups: GroupSettings[]; bases_min?: number | null; bases_influenced?: boolean; dust?: DustSettings };
type Page = { settings: Settings; game?: string; info?: { league: string; updated: string; unit: string; count: number; divine?: number | null } | null;
  ladder?: Tier[]; examples?: [string, number, number][] };

const TITLES: Record<Group, string> = {
  Uniques: "Uniques",
  DivinationCards: "Divination cards",
  Currency: "Currency & league items",
  Other: "Other (invitations, memories, incubators…)",
};
const HINTS: Record<Group, string> = {
  Uniques: "Uniques sharing a base use the most valuable one, so nothing good is ever hidden.",
  DivinationCards: "Priced per card.",
  Currency: "Currency, fragments, essences, oils, omens and more.",
  Other: "",
};
// Stack sizes a whole-stack rule can ask for (same as STACK_STEPS in core/src/prices.rs).
const STEPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25, 30, 40, 50, 70, 100];
const stackNeeded = (line: number, each: number) => {
  if (each <= 0) return null;
  const need = Math.max(1, Math.ceil(line / each - 1e-9));
  return need <= 1 ? 1 : STEPS.find((x) => x >= need) ?? null;
};
const num = (v: number) => v >= 100 ? Math.round(v).toLocaleString() : String(Math.round(v * 100) / 100);
const short = (unit: string) => ({ chaos: "c", exalted: "ex", divine: "div" } as Record<string, string>)[unit] ?? unit;

export default function Prices({ profile }: { profile: ProfileInfo }) {
  const [page, setPage] = useState<Page | null>(null);
  const [s, setS] = useState<Settings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  const [styling, setStyling] = useState<{ g: number; t: number } | null>(null);

  const load = async () => {
    try {
      const p = await invoke<Page>("get_price_settings", { id: profile.id });
      setPage(p);
      setS(p.settings);
      setDirty(false);
    } catch (e) { setMsg(String(e)); }
  };
  useEffect(() => { load(); }, [profile.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const un = listen("prices-updated", () => { if (!dirty) load(); });
    return () => { un.then((f) => f()); };
  });

  if (!s || !page) return <div className="card">{msg || "Loading prices…"}</div>;
  const unit = page.info?.unit ?? "chaos";
  const u = short(unit);
  const divine = page.info?.divine ?? null;
  const worth = (t: Tier) => t.divines != null ? (divine ? t.divines * divine : Infinity) : t.min;

  const change = (fn: (x: Settings) => void) => {
    const copy: Settings = JSON.parse(JSON.stringify(s));
    fn(copy);
    setS(copy);
    setDirty(true);
    setMsg("");
  };
  const save = async () => {
    try {
      const w = await invoke<string[]>("set_price_settings", { id: profile.id, settings: s });
      setDirty(false);
      setMsg(w[0] ?? (s.enabled ? "Saved. Press F4 in game to reload your filter." : "Saved. Price tiers are off for this filter."));
    } catch (e) { setMsg(String(e)); }
  };
  // The bases card saves by itself: keep its choice, so "Save" here doesn't undo it.
  const keepBases = () => invoke<Page>("get_price_settings", { id: profile.id })
    .then((p) => setS((o) => o && { ...o, bases_min: p.settings.bases_min, bases_influenced: p.settings.bases_influenced })).catch(() => {});
  const refresh = async () => {
    setMsg("Checking for new prices…");
    const changed = await invoke<boolean>("refresh_prices").catch(() => false);
    await load();
    setMsg(changed ? "Got new prices." : "Prices are already up to date (they refresh hourly).");
  };
  const when = page.info ? new Date(page.info.updated).toLocaleString() : "";

  if (styling && styling.g < 0 && s.dust) {
    const tier = s.dust.tiers[styling.t];
    return (
      <div className="card prices-style">
        <h2>Dust uniques: look for tiers giving {tier.min.toLocaleString()}+ dust</h2>
        <div className="qm">
          <StyleEditor start={tier.style} label="Example item"
            onCancel={() => setStyling(null)}
            onSave={(style) => { change((x) => { x.dust!.tiers[styling.t].style = style; }); setStyling(null); }} />
        </div>
      </div>
    );
  }
  if (styling) {
    const tier = s.groups[styling.g].tiers[styling.t];
    return (
      <div className="card prices-style">
        <h2>{TITLES[s.groups[styling.g].group]}: look for tier {styling.t + 1} ({tier.divines != null ? `${tier.divines} Divine` : `${tier.min}${u}`}+)</h2>
        <div className="qm">
          <StyleEditor start={tier.style} label="Example item"
            onCancel={() => setStyling(null)}
            onSave={(style) => { change((x) => { x.groups[styling.g].tiers[styling.t].style = style; }); setStyling(null); }} />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="card">
        <div className="row between">
          <h2>Price tiers for “{profile.name}” <Tip>Uses live poe.ninja prices (updated hourly) to give items a look by what
            they're worth, on top of NeverSink's tiers. Set the value for each tier; anything above tier 1 gets the Divine-style
            drop sound. “Hide below” hides cheap items of that kind. Prices refresh every hour and the filter rebuilds by itself.
            Order: your own edits first, then these price tiers, then NeverSink.</Tip></h2>
          <button onClick={refresh}>Check for new prices</button>
        </div>
        <p className="muted">
          {page.info
            ? <>poe.ninja prices for <b>{page.info.league}</b> · {page.info.count.toLocaleString()} items · updated {when}</>
            : <>No prices downloaded yet. Check your internet connection, then press “Check for new prices”.</>}
        </p>
        <label className="check big-check">
          <input type="checkbox" checked={s.enabled} onChange={(e) => change((x) => { x.enabled = e.target.checked; })} />
          <span>Use price tiers in this filter</span>
        </label>
      </div>

      {s.groups.map((g, gi) => (
        <div key={g.group} className={`card ${!s.enabled ? "dim" : ""}`}>
          <label className="check">
            <input type="checkbox" checked={g.enabled} disabled={!s.enabled}
              onChange={(e) => change((x) => { x.groups[gi].enabled = e.target.checked; })} />
            <span className="group-title">{TITLES[g.group]}</span>
          </label>
          {HINTS[g.group] && <p className="muted small">{HINTS[g.group]}</p>}

          {g.enabled && s.enabled && (
            <>
              <ul className="tiers">
                {[...g.tiers.map((t, ti) => ({ t, ti }))].sort((a, b) => worth(b.t) - worth(a.t)).map(({ t, ti }, rank) => (
                  <li key={ti}>
                    <span className="tier-name">Tier {rank + 1}</span>
                    <span className="muted small">worth</span>
                    <input type="number" min={0} step="any" value={t.divines ?? t.min}
                      onChange={(e) => change((x) => { const v = Math.max(0, +e.target.value || 0); const y = x.groups[gi].tiers[ti]; if (y.divines != null) y.divines = v; else y.min = v; })} />
                    <select className="tier-unit" value={t.divines != null ? "div" : "unit"} title="Chaos/exalted, or Divine Orbs (follows the Divine's price)"
                      onChange={(e) => change((x) => { const y = x.groups[gi].tiers[ti];
                        if (e.target.value === "div") { y.divines = divine ? Math.max(0.01, Math.round((y.min / divine) * 100) / 100) : 1; }
                        else { y.min = divine && y.divines != null ? Math.round(y.divines * divine) : y.min; y.divines = null; } })}>
                      <option value="unit">{u}</option><option value="div">Divine</option>
                    </select>
                    <span className="muted small tier-more">or more{t.divines != null && divine ? ` (now ${num(t.divines * divine)}${u})` : ""}</span>
                    <span className="tier-preview"><LookButton onClick={() => setStyling({ g: gi, t: ti })}><Preview s={t.style} text="Example" /></LookButton></span>
                    <SoundButton value={t.style.sound} onChange={(snd) => change((x) => { x.groups[gi].tiers[ti].style.sound = snd; })} />
                    <button className="link" onClick={() => setStyling({ g: gi, t: ti })}>Change look</button>
                    <button className="link" title="Remove this tier" onClick={() => change((x) => { x.groups[gi].tiers.splice(ti, 1); })}>✕</button>
                  </li>
                ))}
              </ul>
              <button onClick={() => change((x) => {
                const low = Math.min(...x.groups[gi].tiers.map((t) => t.min), 10);
                x.groups[gi].tiers.push({ min: Math.max(1, Math.round(low / 2)), style: JSON.parse(JSON.stringify(x.groups[gi].tiers.at(-1)?.style ?? g.tiers[0]?.style)) });
              })} disabled={g.tiers.length === 0}>Add a tier</button>

              {(g.group === "Currency" || g.group === "Other") && (
                <label className="check hide-below">
                  <input type="checkbox" checked={!!g.whole_stack} onChange={(e) => change((x) => { x.groups[gi].whole_stack = e.target.checked; })} />
                  <span>Count the <b>whole stack</b>: 30 Alchemy count at what all 30 are worth, so a big stack goes up a tier</span>
                </label>
              )}
              {g.group === "Currency" && page.ladder && (
                <p className="muted small">
                  <button className="link" onClick={() => change((x) => { x.groups[gi].tiers = JSON.parse(JSON.stringify(page.ladder)); x.groups[gi].whole_stack = true; })}>
                    Use the six-step ladder</button> (10 Divines, 1 Divine, 50, 20, 5, 1{u}: size, colour, beam and sound climb together)
                </p>
              )}
              {g.group === "Currency" && g.whole_stack && (page.examples?.length ?? 0) > 0 && (
                <StackExamples tiers={g.tiers} examples={page.examples!} worth={worth} u={u} />
              )}

              {g.group !== "Currency" && (
                <label className="check hide-below">
                  <input type="checkbox" checked={g.hide_below != null}
                    onChange={(e) => change((x) => { x.groups[gi].hide_below = e.target.checked ? (unit === "chaos" ? 5 : 20) : null; })} />
                  <span>Only show ones worth at least</span>
                  <input type="number" min={0} step="any" disabled={g.hide_below == null} value={g.hide_below ?? ""}
                    onChange={(e) => change((x) => { x.groups[gi].hide_below = Math.max(0, +e.target.value || 0); })} />
                  <span>{u}</span>
                </label>
              )}
            </>
          )}
        </div>
      ))}

      {/* poe.ninja lists no PoE 2 bases, and it speaks of chaos and influence (15 Dec 2026). */}
      {page.game === "Poe1" && <BasesCard profileId={profile.id} onSaved={keepBases} />}

      {page.game === "Poe1" && s.dust && (
        <DustCard profileId={profile.id} dust={s.dust} onLook={(t) => setStyling({ g: -1, t })}
          onChange={(d) => change((x) => { x.dust = d; })} />
      )}

      <div className="save-bar">
        {msg && <span className="note">{msg}</span>}
        <button className="primary" disabled={!dirty} onClick={save}>{dirty ? "Save & rebuild filter" : "Saved"}</button>
      </div>
    </>
  );
}

/** "On the ground today": example stacks at today's prices, each shown in the tier its whole stack reaches. */
function StackExamples({ tiers, examples, worth, u }: { tiers: Tier[]; examples: [string, number, number][]; worth: (t: Tier) => number; u: string }) {
  const sorted = [...tiers].sort((a, b) => worth(b) - worth(a));
  return (
    <div className="stack-examples">
      <div className="muted small">On the ground at today's prices:</div>
      {examples.map(([name, n, each], i) => {
        const rank = sorted.findIndex((t) => { const need = stackNeeded(worth(t), each); return need != null && n >= need; });
        const t = rank >= 0 ? sorted[rank] : null;
        return (
          <div key={i} className="stack-ex">
            <ItemIcon base={name} size={28} />
            {t ? <Preview s={t.style} text={`${n > 1 ? `${n} × ` : ""}${name}`} /> : <span className="se-preview stack-ns">{`${n > 1 ? `${n} × ` : ""}${name}`}</span>}
            <span className="small">worth <b>{num(n * each)}{u}</b> → {t ? <b>Tier {rank + 1}</b> : <i className="muted">NeverSink's own look</i>}</span>
          </div>
        );
      })}
    </div>
  );
}
