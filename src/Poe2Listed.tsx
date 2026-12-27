import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CurrencyIcon } from "./icons";
import { friendly } from "./errors";
import { MoneyShort, useSmall } from "./money";
import { PoeLogin } from "./LoginNeeded";

type ListedItem = { name: string; tab: string; icon: string; stack: number; kind: string; market: number | null;
  amount: number; currency: string; asking: number | null; instant: boolean };
type Listed = { time: number; league: string; account: string; total: number; items: ListedItem[] };

/** Asking under 70% of poe.ninja: likely too cheap. Over 150%: likely won't sell. */
const flag = (it: ListedItem) => it.market == null || it.asking == null ? null
  : it.asking < it.market * 0.7 ? "cheap" : it.asking > it.market * 1.5 ? "dear" : null;

/** Stash worth in PoE 2 (7 Dec): pathofexile.com won't let the website login read PoE 2 stashes, so this reads what you
 *  have up for sale on the PoE 2 trade site, by your account name, and puts poe.ninja's price next to yours. */
export default function Poe2Listed({ account, divine }: { account: string; divine: number | null }) {
  useSmall();
  const [l, setL] = useState<Listed | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [progress, setProgress] = useState<[number, number, string] | null>(null);
  const [tab, setTab] = useState("");
  const [only, setOnly] = useState<"" | "cheap" | "dear">("");

  useEffect(() => {
    invoke<Listed | null>("poe2_listed_get").then((x) => setL(x ?? null)).catch(() => {});
    const a = listen<[number, number, string]>("wealth-progress", (e) => setProgress(e.payload));
    return () => { a.then((f) => f()); };
  }, []);

  const read = () => {
    setBusy(true); setErr(""); setProgress(null);
    invoke<Listed>("poe2_listed_read").then(setL).catch((e) => setErr(friendly(e))).finally(() => setBusy(false));
  };

  const items = l?.items ?? [];
  const tabs = useMemo(() => [...new Set(items.map((i) => i.tab))].sort(), [items]);
  const shown = items.filter((i) => (!tab || i.tab === tab) && (!only || flag(i) === only));
  const market = items.reduce((a, i) => a + (i.market ?? 0), 0);
  const priced = items.filter((i) => i.market != null).length;
  const cheap = items.filter((i) => flag(i) === "cheap").length;
  const dear = items.filter((i) => flag(i) === "dear").length;

  return (
    <>
      <div className="card">
        <h2>PoE 2: your items for sale</h2>
        <p className="muted small">pathofexile.com doesn't let the editor read PoE 2 stashes yet, but the PoE 2 trade site lists everything
          you have up for sale. This reads those (by your account name) and puts poe.ninja's price next to yours. Unpriced and
          private tabs can't be seen.</p>
        {!account ? <PoeLogin big onDone={() => window.location.reload()} onError={setErr} /> : (
          <div className="row">
            <button className="primary" disabled={busy} onClick={read}>{busy ? "Reading…" : l ? "Read again" : "Read my listings"}</button>
            {busy && progress && progress[1] > 1 && <span className="muted small">{progress[0]} of {progress[1]}{progress[2].startsWith("The trade site") ? `. ${progress[2]}` : ""}</span>}
            {busy && progress && progress[1] <= 1 && progress[2] && <span className="muted small">{progress[2]}</span>}
            {!busy && l && <span className="muted small">{account} · {l.league} · read {new Date(l.time * 1000).toLocaleString()}</span>}
          </div>
        )}
        {busy && progress && progress[1] > 1 && <div className="w-bar"><div style={{ width: `${(progress[0] / Math.max(1, progress[1])) * 100}%` }} /></div>}
        {busy && <p className="muted small">The trade site allows so many searches a minute, so this takes a minute or two. Ctrl+D still goes first.</p>}
        {err && <p className="warn-text small">{err}</p>}
      </div>

      {l && (
        <>
          <div className="tiles">
            <div className="tile gold">
              <div className="tile-lab">Market value</div>
              <div className="tile-val"><MoneyShort c={market} divine={divine} /></div>
              <div className="tile-sub">poe.ninja, {priced} of {items.length} items</div>
            </div>
            <div className="tile">
              <div className="tile-lab">For sale</div>
              <div className="tile-val">{items.length}</div>
              <div className="tile-sub">{l.total > items.length ? `of ${l.total} listed (the rest couldn't be read: too many at one price)` : "items listed"}</div>
            </div>
            <div className="tile">
              <div className="tile-lab">Maybe too cheap</div>
              <div className="tile-val">{cheap}</div>
              <div className="tile-sub">under 70% of poe.ninja</div>
            </div>
            <div className="tile">
              <div className="tile-lab">Maybe too dear</div>
              <div className="tile-val">{dear}</div>
              <div className="tile-sub">over 150% of poe.ninja</div>
            </div>
          </div>

          <div className="card">
            <div className="row-between">
              <h2>Your listings</h2>
              <div className="row">
                <select value={tab} onChange={(e) => setTab(e.target.value)}>
                  <option value="">Every tab</option>
                  {tabs.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <select value={only} onChange={(e) => setOnly(e.target.value as "" | "cheap" | "dear")}>
                  <option value="">Every price</option>
                  <option value="cheap">Maybe too cheap</option>
                  <option value="dear">Maybe too dear</option>
                </select>
              </div>
            </div>
            {shown.length === 0 ? <p className="muted small">Nothing here.</p> : (
              <table className="w-table"><thead><tr><th /><th>Item</th><th>Tab</th><th>poe.ninja</th><th>Your price</th><th /></tr></thead><tbody>
                {shown.slice(0, 300).map((it, i) => {
                  const f = flag(it);
                  return (
                    <tr key={i}>
                      <td>{it.icon && <img src={it.icon} alt="" width={24} height={24} />}</td>
                      <td>{it.name}{it.stack > 1 ? ` ×${it.stack}` : ""}</td>
                      <td className="muted small">{it.tab}</td>
                      <td>{it.market != null ? <MoneyShort c={it.market} divine={divine} /> : <span className="muted small">no price</span>}</td>
                      <td>{+it.amount.toFixed(2)}<CurrencyIcon id={it.currency} /></td>
                      <td className="small">{f === "cheap" ? <span className="warn-text">too cheap?</span> : f === "dear" ? <span className="muted">too dear?</span> : null}</td>
                    </tr>
                  );
                })}
              </tbody></table>
            )}
          </div>
        </>
      )}
    </>
  );
}
