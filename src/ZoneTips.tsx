import { invoke } from "@tauri-apps/api/core";
import TIPS from "./zoneTips.json";

type Tip = { tip: string; src: number };
type Tips = { credit: string; sources: { url: string; title: string }[]; general: Tip[]; zones: Record<string, Tip[]> };
const T = TIPS as Tips;

/** F8 (11 Dec 2026, he asked): GuyThatDies' speed-levelling tips for the zone you're in, in our own words, with his
 *  videos linked. Data: src/zoneTips.json (keyed by the route's zone ids, "g1_2"). */
export default function ZoneTips({ zoneId }: { zoneId: string | null }) {
  const tips = zoneId ? T.zones[zoneId.toLowerCase()] ?? [] : [];
  if (!tips.length) return null;
  const open = (i: number) => { const u = T.sources[i]?.url; if (u) invoke("open_url", { url: u }).catch(() => {}); };
  return (
    <div className="lv-tips">
      <div className="pw-small">Speed tips {T.credit && <span className="muted">· {T.credit}</span>}</div>
      <ul>{tips.map((t, i) => <li key={i}>{t.tip} <button className="link small" title={T.sources[t.src]?.title ?? "Source"} onClick={() => open(t.src)}>↗</button></li>)}</ul>
    </div>
  );
}
