import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";

import { ApiError } from "~/shared/api";

import { postDetailQuery } from "../api/post-queries";
import { createPrefetchScheduler, type PrefetchScheduler } from "./prefetch-scheduler";

const HOVER_DWELL_MS = 120;
/** A tile that has sat on a phone's screen this long is probably being looked at, not scrolled past. */
const SIGHT_DWELL_MS = 900;

const schedulers = new WeakMap<QueryClient, PrefetchScheduler>();

/** The seconds a rate-limited answer asked to wait (0 when it did not say), or null for any other failure. */
function rateLimitOf(error: unknown): number | null {
  if (!(error instanceof ApiError)) {
    return null;
  }

  const limited =
    error.status === 429 ||
    error.body?.code === "upstream_rate_limited" ||
    error.body?.code === "too_many_requests";

  return limited ? (error.body?.retryAfterSeconds ?? 0) : null;
}

/** One scheduler per cache, so every tile of the page shares one budget against the Source. */
function schedulerFor(client: QueryClient): PrefetchScheduler {
  let scheduler = schedulers.get(client);

  if (!scheduler) {
    scheduler = createPrefetchScheduler({
      run: (postId) =>
        client.prefetchQuery({ ...postDetailQuery(client, postId), retry: false }).then(() => {
          // `prefetchQuery` never rejects; a failed ask has to be seen to pause the others.
          const state = client.getQueryState(postDetailQuery(client, postId).queryKey);

          if (state?.status === "error") {
            throw state.error instanceof Error ? state.error : new Error("The detail did not load");
          }
        }),
      has: (postId) => client.getQueryData(postDetailQuery(client, postId).queryKey) !== undefined,
      rateLimitOf,
    });
    schedulers.set(client, scheduler);
  }

  return scheduler;
}

type Sight = {
  postId: string;
  ask: (postId: string) => void;
  timer?: ReturnType<typeof setTimeout>;
};

const sights = new WeakMap<Element, Sight>();
let sightObserver: IntersectionObserver | undefined;

/** One observer for every tile: a tile still on screen after the dwell asks for its Post. */
function observeSight(element: Element, sight: Sight): () => void {
  sightObserver ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const watched = sights.get(entry.target);

        if (!watched) {
          continue;
        }

        clearTimeout(watched.timer);

        if (entry.isIntersecting) {
          watched.timer = setTimeout(() => {
            watched.ask(watched.postId);
          }, SIGHT_DWELL_MS);
        }
      }
    },
    { threshold: 0.6 }
  );
  sights.set(element, sight);
  sightObserver.observe(element);

  return () => {
    clearTimeout(sight.timer);
    sights.delete(element);
    sightObserver?.unobserve(element);
  };
}

const saveData = () =>
  // oxlint-disable-next-line consistent-type-assertions, no-unsafe-type-assertion -- `connection` is not in the DOM typings
  (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

/**
 * Warms a Post's detail when the reader leans toward its tile, so the sidebar is ready when it opens: a pointer that
 * rests on it, a press or touch, a keyboard focus, and on a touch screen a tile that stays in view. Every ask goes
 * through one scheduler (deduplicated, two at a time, spread out, paused when the Source pushes back).
 * `watch` is a ref callback for the tile's link; the `on…` handlers go on the link too.
 */
export function usePostIntent(postId: string, { enabled = true }: { enabled?: boolean } = {}) {
  const client = useQueryClient();
  const hover = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stop = useRef<(() => void) | undefined>(undefined);

  const ask = useCallback(
    (id: string, intent: "high" | "low" = "high") => {
      if (enabled && !saveData()) {
        schedulerFor(client).request(id, intent);
      }
    },
    [client, enabled]
  );

  useEffect(
    () => () => {
      clearTimeout(hover.current);
      stop.current?.();
    },
    []
  );

  const watch = useCallback(
    (node: Element | null) => {
      stop.current?.();
      stop.current = undefined;

      if (node && enabled && window.matchMedia("(pointer: coarse)").matches) {
        stop.current = observeSight(node, { postId, ask: (id) => ask(id, "low") });
      }
    },
    [ask, enabled, postId]
  );

  return {
    watch,
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType === "mouse") {
        clearTimeout(hover.current);
        hover.current = setTimeout(() => {
          ask(postId);
        }, HOVER_DWELL_MS);
      }
    },
    onPointerLeave: () => {
      clearTimeout(hover.current);
    },
    onPointerDown: () => {
      ask(postId);
    },
    onFocus: () => {
      ask(postId);
    },
  };
}
