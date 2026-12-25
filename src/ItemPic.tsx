import { useEffect, useRef, useState } from "react";
import { ItemIcon } from "./icons";

/** An item's picture in a square. Long thin ones (swords, staves) are tilted and drawn as tall as the square, so they
 *  aren't a sliver (25 Dec 2026: "the icon for the Agnar is tiny"). */
export function ItemPic({ src, name, base, size }: { src?: string | null; name?: string | null; base?: string | null; size: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [long, setLong] = useState(false);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const look = () => { const i = box.querySelector("img"); if (i?.naturalWidth) setLong(i.naturalHeight / i.naturalWidth >= 1.8); };
    look();
    box.addEventListener("load", look, true); // load doesn't bubble
    return () => box.removeEventListener("load", look, true);
  }, [src, name, base]);
  return (
    <span ref={ref} className={`item-pic ${long ? "long" : ""}`} style={{ width: size, height: size }}>
      {src ? <img className="item-icon" src={src} alt="" loading="lazy" /> : <ItemIcon name={name} base={base} size={size} />}
    </span>
  );
}
