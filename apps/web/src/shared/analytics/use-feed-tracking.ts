import { useEffect, useRef } from "react";

import type { SourceId } from "~/shared/api";

import { useCapture } from "./use-capture";

/**
 * Sends `feed:page_load` each time the list gains a page after the first, with how deep the visitor has scrolled.
 * A new search starts over: its first page is not a "load more", so it sends nothing.
 */
export function useFeedPageLoad(source: SourceId, pageCount: number, itemsLoaded: number) {
  const capture = useCapture();
  const seen = useRef(pageCount);

  useEffect(() => {
    if (pageCount > 1 && pageCount > seen.current) {
      capture("feed:page_load", {
        source_id: source,
        page_index: pageCount - 1,
        items_loaded: itemsLoaded,
        surface: "grid",
      });
    }

    seen.current = pageCount;
    // Only the page count is a trigger; the totals ride along.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [capture, pageCount]);
}
