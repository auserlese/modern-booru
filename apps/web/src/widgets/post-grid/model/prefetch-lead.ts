import { clamp } from "es-toolkit";

/** The next page is asked for at least this many viewport heights before the loaded tiles run out. */
export const MIN_LEAD_SCREENS = 1.5;
/** ...and never earlier than this many, however fast the viewer scrolls or slow the Source is. */
export const MAX_LEAD_SCREENS = 4.5;
/** Margin over the arithmetic: a scroll can speed up while the page is in flight. */
const SAFETY = 1.3;

/**
 * How far below the viewport (px) the loaded tiles may end before the next page is worth asking for. It is the
 * distance a viewer covers while the page is on its way (speed times the Source's recent latency), within a floor
 * of a screen and a half so a slow scroll still has room, and a ceiling so a flick cannot ask for pages the
 * viewer will not reach.
 */
export function prefetchLead({
  viewportHeight,
  speed,
  latencyMs,
}: {
  viewportHeight: number;
  /** px per second, downwards. */
  speed: number;
  latencyMs: number;
}): number {
  const travelled = (Math.max(0, speed) * latencyMs * SAFETY) / 1000;

  return clamp(travelled, MIN_LEAD_SCREENS * viewportHeight, MAX_LEAD_SCREENS * viewportHeight);
}
