import { useEffect, useState } from "react";

export type ViewportBox = { top: number; height: number };

/**
 * The part of the screen the page can use right now. An on-screen keyboard takes the bottom of it, and a browser
 * that does not shrink the layout for it (iOS Safari, Chrome by default) would leave a fixed sheet's bottom behind
 * the keys; the sheet sizes itself to this box instead. Null before the first read and where the API is missing.
 */
export function useVisualViewport(): ViewportBox | null {
  const [box, setBox] = useState<ViewportBox | null>(null);

  useEffect(() => {
    const viewport = globalThis.visualViewport;

    if (!viewport) {
      return undefined;
    }

    const read = () => {
      setBox((known) =>
        known && known.top === viewport.offsetTop && known.height === viewport.height
          ? known
          : { top: viewport.offsetTop, height: viewport.height }
      );
    };

    read();
    viewport.addEventListener("resize", read);
    viewport.addEventListener("scroll", read);

    return () => {
      viewport.removeEventListener("resize", read);
      viewport.removeEventListener("scroll", read);
    };
  }, []);

  return box;
}
