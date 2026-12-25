import { useEffect, useState } from "react";

/** useState that's remembered on this PC (search boxes, picked options): comes back after a restart.
 *  Something that writes the same key from outside (the trade helper's "Bought it?", 20 Dec) sends
 *  `reloadPersisted(key)`, and every place showing it reads it again. */
export function usePersist<T>(key: string, start: T) {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s == null ? start : (JSON.parse(s) as T); } catch { return start; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); window.dispatchEvent(new CustomEvent("persist-saved", { detail: key })); } catch { /* not kept */ } }, [key, v]);
  useEffect(() => {
    const h = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== key) return;
      try { const s = localStorage.getItem(key); if (s != null) setV(JSON.parse(s) as T); } catch { /* keep what's shown */ }
    };
    window.addEventListener("persist-reload", h);
    return () => window.removeEventListener("persist-reload", h);
  }, [key]);
  return [v, setV] as const;
}

/** Tell every usePersist(key) on this page that the key was written from outside. */
export function reloadPersisted(key: string) {
  window.dispatchEvent(new CustomEvent("persist-reload", { detail: key }));
}
