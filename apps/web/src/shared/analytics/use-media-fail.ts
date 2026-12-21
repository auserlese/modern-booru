import { useCallback } from "react";

import type { AnalyticsEvents } from "./events";
import { useCapture } from "./use-capture";

/** A page of thumbnails behind one blocked CDN would otherwise send an event per tile: after this many, a visit has said enough. */
const MAX_PER_PAGE_LOAD = 20;

const reported = new Set<string>();

const hostOf = (url: string): string | null => {
  try {
    return new URL(url, window.location.href).host;
  } catch {
    return null;
  }
};

/** Reports media the browser could not load, once per address and at most a few times in a visit. */
export function useMediaLoadFail(): (
  url: string,
  info: Pick<AnalyticsEvents["post:media_load_fail"], "source_id" | "media_kind" | "surface">
) => void {
  const capture = useCapture();

  return useCallback(
    (url, info) => {
      if (reported.has(url) || reported.size >= MAX_PER_PAGE_LOAD) {
        return;
      }

      reported.add(url);
      capture("post:media_load_fail", { ...info, media_host: hostOf(url) });
    },
    [capture]
  );
}
