import { z } from "zod";

import { createJsonStore } from "./json-store";

const MAX_VISITED = 3000;

const NONE: readonly string[] = [];

const visitedStore = createJsonStore("unibooru:visited", z.array(z.string()));

/** Posts opened in this browser, newest last, capped. Feeds the visited dimming in the grid. */
export const visitedPosts = {
  /** The same array while nothing changed, which `useSyncExternalStore` requires. */
  read: (): readonly string[] => visitedStore.read() ?? NONE,
  empty: NONE,
  subscribe: visitedStore.subscribe,
  mark(postId: string) {
    const current = visitedStore.read() ?? [];

    if (!current.includes(postId)) {
      visitedStore.write([...current, postId].slice(-MAX_VISITED));
    }
  },
};
