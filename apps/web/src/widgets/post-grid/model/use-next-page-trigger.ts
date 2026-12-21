import { useCallback, useEffect, useRef } from "react";

import { prefetchLead } from "./prefetch-lead";

/** What a page took to arrive before there is a measure: a cold Source is slower than this, a warm one faster. */
const FIRST_LATENCY_MS = 1500;
const LATENCY_RANGE_MS = [300, 8000] as const;
/** A scroll speed older than this no longer says how fast the viewer is moving. */
const SPEED_STALE_MS = 250;
/** Before the first scroll only the first screen is topped up: a visitor who never scrolls costs one request. */
const UNSCROLLED_LEAD_SCREENS = 0.5;

type Source = {
  list: HTMLElement | null;
  /** px from the top of the list to where the loaded tiles end. */
  contentEnd: number;
  /** There is a next page and nothing in the way of asking for it. */
  active: boolean;
  fetching: boolean;
  load: () => void;
};

/**
 * Asks for the next page while the viewer can still scroll through what is loaded. It watches the scroll itself
 * (rather than an element at the end), because how early is early enough depends on how fast the viewer moves and
 * how slow the Source is: the lead is the distance covered in one recent page's latency, between 1.5 and 4.5
 * viewport heights. A fresh page that is still short of the lead asks again at once.
 */
export function useNextPageTrigger(source: Source): void {
  const latest = useRef(source);
  const motion = useRef({ y: 0, at: 0, speed: 0, scrolled: false });
  const latency = useRef(FIRST_LATENCY_MS);
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    latest.current = source;
  });

  const check = useCallback(() => {
    const { list, contentEnd, active, fetching, load } = latest.current;

    if (!list || !active || fetching) {
      return;
    }

    const now = performance.now();
    const { speed, at, scrolled } = motion.current;
    const viewportHeight = window.innerHeight;
    const lead = scrolled
      ? prefetchLead({
          viewportHeight,
          speed: now - at > SPEED_STALE_MS ? 0 : speed,
          latencyMs: latency.current,
        })
      : UNSCROLLED_LEAD_SCREENS * viewportHeight;
    const below = list.getBoundingClientRect().top + contentEnd - viewportHeight;

    if (below < lead) {
      load();
    }
  }, []);

  // How long a page takes, smoothed: it sets how far ahead the next one must be asked for.
  useEffect(() => {
    if (source.fetching) {
      startedAt.current = performance.now();

      return;
    }

    if (startedAt.current !== null) {
      const took = performance.now() - startedAt.current;

      startedAt.current = null;
      latency.current = Math.min(
        LATENCY_RANGE_MS[1],
        Math.max(LATENCY_RANGE_MS[0], 0.5 * latency.current + 0.5 * took)
      );
    }
  }, [source.fetching]);

  useEffect(() => {
    motion.current = { y: window.scrollY, at: performance.now(), speed: 0, scrolled: window.scrollY > 0 };
    let frame = 0;

    const onScroll = () => {
      const now = performance.now();
      const { y, at, speed } = motion.current;
      const dt = now - at;
      const delta = window.scrollY - y;

      // Down only: a viewer going back up is not about to run out of tiles. Short gaps are smoothed so one
      // jittery event does not read as a fling.
      if (dt > 0) {
        const instant = Math.max(0, delta) / (dt / 1000);

        motion.current = {
          y: window.scrollY,
          at: now,
          speed: dt > SPEED_STALE_MS ? instant : 0.6 * speed + 0.4 * instant,
          scrolled: true,
        };
      }

      if (frame === 0) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          check();
        });
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [check]);

  // A page arriving, the list moving or the tiles being re-laid out (density, width) can change the distance too.
  // The values are what re-run the check, not what it reads: it reads the latest ones from the ref.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    check();
  }, [check, source.active, source.fetching, source.list, source.contentEnd]);
}
