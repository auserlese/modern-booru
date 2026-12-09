import { useEffect, useRef, type RefObject } from "react";

import type { SourceId } from "~/shared/api";

import { useMarkForYouSeen } from "./use-mark-for-you-seen";
import { createSeenTracker } from "./seen-tracker";

/** How often the page checks whether a Post has been in view long enough. */
const TICK_MS = 250;
const TILE = "[data-post-id]";

/**
 * Reports to the API which Posts under `container` the reader looked at: at least half of the tile in view for a
 * second. Reports go out in batches, and what is pending goes when the page is hidden or the page unmounts.
 */
export function useSeenReporting(
  container: RefObject<HTMLElement | null>,
  source: SourceId,
  enabled: boolean
) {
  const { mutate } = useMarkForYouSeen();
  const report = useRef(mutate);

  useEffect(() => {
    report.current = mutate;
  }, [mutate]);

  useEffect(() => {
    const root = container.current;

    if (!enabled || !root) {
      return () => {};
    }

    const tracker = createSeenTracker();
    const inView = new Set<string>();
    const send = (batches: string[][]) => {
      for (const postIds of batches) {
        report.current({ source, postIds });
      }
    };
    const idOf = (element: Element) => element.getAttribute("data-post-id");

    const observer = new IntersectionObserver(
      (entries) => {
        const now = performance.now();

        for (const entry of entries) {
          const id = idOf(entry.target);

          if (id === null) {
            continue;
          }

          if (entry.isIntersecting) {
            inView.add(id);

            if (document.visibilityState === "visible") {
              tracker.enter(id, now);
            }
          } else {
            inView.delete(id);
            tracker.leave(id, now);
          }
        }
      },
      { threshold: 0.5 }
    );
    const watch = (node: Node) => {
      if (!(node instanceof Element)) {
        return;
      }

      if (node.matches(TILE)) {
        observer.observe(node);
      }

      for (const tile of node.querySelectorAll(TILE)) {
        observer.observe(tile);
      }
    };
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          watch(node);
        }
      }
    });

    watch(root);
    mutations.observe(root, { childList: true, subtree: true });

    const onVisibility = () => {
      const now = performance.now();

      if (document.visibilityState === "hidden") {
        tracker.leaveAll(now);
        send(tracker.flush(now));

        return;
      }

      for (const id of inView) {
        tracker.enter(id, now);
      }
    };
    const timer = setInterval(() => {
      send(tracker.due(performance.now()));
    }, TICK_MS);

    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      mutations.disconnect();
      observer.disconnect();
      send(tracker.flush(performance.now()));
    };
  }, [container, enabled, source]);
}
