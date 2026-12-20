import { z } from "zod";

import type { SourceId } from "~/shared/api";
import { createJsonStore } from "~/shared/storage";

const MAX_RECENT = 8;

const NONE: readonly string[] = [];

const recentStore = createJsonStore(
  "unibooru:recent-searches",
  z.record(z.string(), z.array(z.string()))
);

/** The searches this browser ran last, per Source, newest first. They only ever leave the device when the reader searches again. */
export const recentSearches = {
  read: (source: SourceId): readonly string[] => recentStore.read()?.[source] ?? NONE,
  subscribe: recentStore.subscribe,
  remember(source: SourceId, q: string) {
    const text = q.trim();

    if (text === "") {
      return;
    }

    const all = recentStore.read() ?? {};
    const next = [text, ...(all[source] ?? []).filter((known) => known !== text)].slice(
      0,
      MAX_RECENT
    );

    if (next[0] !== (all[source] ?? [])[0] || next.length !== (all[source] ?? []).length) {
      recentStore.write({ ...all, [source]: next });
    }
  },
  clear(source: SourceId) {
    const { [source]: _dropped, ...rest } = recentStore.read() ?? {};

    recentStore.write(rest);
  },
};
