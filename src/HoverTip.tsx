import { ReactNode, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** A hover tip that always stays on screen (15 Dec 2026: the look buttons' Windows tooltip ran off the right edge of the
 *  Tiers page). Wrap the element; the tip opens under it (above when there's no room) and slides left to fit. */
export function useHoverTip(text: string | null | undefined) {
  const [at, setAt] = useState<DOMRect | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!at || !tip.current) { setPos(null); return; }
    const w = tip.current.offsetWidth, h = tip.current.offsetHeight, m = 8;
    const left = Math.max(m, Math.min(at.left + at.width / 2 - w / 2, window.innerWidth - w - m));
    const below = at.bottom + 6;
    const top = below + h + m > window.innerHeight ? Math.max(m, at.top - h - 6) : below;
    setPos({ left, top });
  }, [at]);
  const handlers = text ? {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => setAt(e.currentTarget.getBoundingClientRect()),
    onMouseLeave: () => setAt(null),
    onFocus: (e: React.FocusEvent<HTMLElement>) => setAt(e.currentTarget.getBoundingClientRect()),
    onBlur: () => setAt(null),
  } : {};
  const node: ReactNode = text && at ? createPortal(
    <div ref={tip} className="hover-tip" role="tooltip" style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}>{text}</div>,
    document.body) : null;
  return { handlers, node };
}
