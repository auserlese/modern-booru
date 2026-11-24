import { useSyncExternalStore } from "react";

/** Scroll is read in steps of this many px, so the grid re-renders when the visible range moves, not on every pixel. */
const STEP = 200;

const subscribe = (notify: () => void) => {
  window.addEventListener("scroll", notify, { passive: true });
  window.addEventListener("resize", notify);

  return () => {
    window.removeEventListener("scroll", notify);
    window.removeEventListener("resize", notify);
  };
};

const scrollStep = () => Math.floor(window.scrollY / STEP) * STEP;
const viewportHeight = () => window.innerHeight;

/** Where the window looks onto the page: the top edge (rounded down to a step) and the height of the view. */
export function useScrollWindow(): { top: number; height: number } {
  const top = useSyncExternalStore(subscribe, scrollStep, () => 0);
  const height = useSyncExternalStore(subscribe, viewportHeight, () => 900);

  return { top, height };
}
