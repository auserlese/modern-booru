import type { SourceId } from "~/shared/api";

import type { Capture } from "./use-capture";
import type { PostEntry } from "./events";

type View = { id: string; startedAt: number };

let current: View | null = null;
let views = 0;
let pendingEntry: PostEntry | null = null;

/** Marks that the next post page the visitor sees was reached by stepping to a neighbour. */
export function markNeighborStep() {
  pendingEntry = "next_prev";
}

/** How this page was reached: the first page of a visit that began on it is a landing. */
function entryOf(): PostEntry {
  if (pendingEntry !== null) {
    const entry = pendingEntry;

    pendingEntry = null;

    return entry;
  }

  const state: unknown = window.history.state;
  const isFirstEntry =
    typeof state === "object" && state !== null && "idx" in state ? state.idx === 0 : true;

  return views === 0 && isFirstEntry ? "landing" : "grid";
}

/**
 * Sends `post:post_view` once per post, when its real data is in. A cold landing renders the page two or three
 * times (hydration, grid copy, real answer), and each render must not count again.
 */
export function trackPostView(capture: Capture, id: string, source: SourceId) {
  if (current?.id === id) {
    return;
  }

  current = { id, startedAt: Date.now() };
  capture("post:post_view", { source_id: source, entry: entryOf() });
  views += 1;
}

/** Sends `post:post_close` with how long the post was open, and lets the same post count as a new view when it is opened again. */
export function trackPostClose(capture: Capture, source: SourceId | undefined) {
  if (current !== null && source !== undefined) {
    capture("post:post_close", { source_id: source, dwell_ms: Date.now() - current.startedAt });
  }

  current = null;
}
