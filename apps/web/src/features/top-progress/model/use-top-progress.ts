import { clamp } from "es-toolkit";
import { useEffect, useState, useSyncExternalStore } from "react";

/** Tuning constants for the top progress bar timing model.
 *  All durations are in milliseconds. */
export const TOP_PROGRESS_TIMING = {
  /** Where the initial fast ease-out phase aims to land. */
  FAST_TARGET: 90,
  /** How long the 0% → FAST_TARGET phase takes. */
  FAST_DURATION: 800,
  /** How much the bar creeps forward during the trickle phase. */
  TRICKLE_STEP: 1,
  /** How often the trickle phase adds TRICKLE_STEP. */
  TRICKLE_INTERVAL: 200,
  /** The highest value the trickle phase is allowed to reach. */
  TRICKLE_CAP: 97,
  /** How long the final jump to 100% takes once the request settles. */
  COMPLETE_DURATION: 200,
  /** How long the bar stays visible at 100% before it is hidden and reset. */
  FADE_DURATION: 250,
} as const;

const {
  FAST_TARGET,
  FAST_DURATION,
  TRICKLE_STEP,
  TRICKLE_INTERVAL,
  TRICKLE_CAP,
  COMPLETE_DURATION,
  FADE_DURATION,
} = TOP_PROGRESS_TIMING;

type Stage = "idle" | "loading" | "completing" | "fading";

function easeOutQuad(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

function linear(t: number): number {
  return t;
}

type ProgressSnapshot = {
  value: number;
  stage: Stage;
  visible: boolean;
  reducedMotion: boolean;
};

function createProgressStore() {
  let state: ProgressSnapshot = { value: 0, stage: "idle", visible: false, reducedMotion: false };
  let listeners: (() => void)[] = [];
  let rafId: number | null = null;
  let trickleId: ReturnType<typeof setInterval> | null = null;
  let fadeId: ReturnType<typeof setTimeout> | null = null;
  // Bumped whenever timers are cleared: a tick still queued from an older animation must not write.
  let generation = 0;

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const set = (next: Partial<ProgressSnapshot>) => {
    state = { ...state, ...next };
    notify();
  };

  const clearTimers = () => {
    generation += 1;

    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (trickleId !== null) {
      clearInterval(trickleId);
      trickleId = null;
    }
    if (fadeId !== null) {
      clearTimeout(fadeId);
      fadeId = null;
    }
  };

  const animateValue = (
    target: number,
    duration: number,
    easing: (t: number) => number,
    onDone?: () => void
  ) => {
    const mine = generation;
    const start = performance.now();
    const from = state.value;

    const tick = (now: number) => {
      if (mine !== generation) {
        return;
      }

      // A frame timestamp can be a hair older than the `performance.now()` that started the animation.
      const progress = clamp((now - start) / duration, 0, 1);
      const next = from + (target - from) * easing(progress);

      // Through `set`, never by mutating: `useSyncExternalStore` compares snapshots by reference.
      set({ value: next });

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
        onDone?.();
      }
    };

    rafId = requestAnimationFrame(tick);
  };

  const startTrickle = () => {
    if (trickleId !== null) {
      return;
    }

    trickleId = setInterval(() => {
      set({ value: Math.min(TRICKLE_CAP, state.value + TRICKLE_STEP) });
    }, TRICKLE_INTERVAL);
  };

  const startLoading = () => {
    clearTimers();
    // A finished bar starts over: hanging at 100% while a new page loads would claim progress it does not have.
    set({ stage: "loading", visible: true, value: state.value >= TRICKLE_CAP ? 0 : state.value });
    if (state.value >= FAST_TARGET) {
      startTrickle();
    } else {
      animateValue(FAST_TARGET, FAST_DURATION, easeOutQuad, startTrickle);
    }
  };

  const finish = () => {
    clearTimers();
    set({ stage: "completing", visible: true });
    animateValue(100, COMPLETE_DURATION, linear, () => {
      set({ stage: "fading", visible: false });
      fadeId = setTimeout(() => {
        set({ value: 0, stage: "idle" });
      }, FADE_DURATION);
    });
  };

  const subscribe = (listener: () => void) => {
    listeners = [...listeners, listener];
    return () => {
      listeners = listeners.filter((l) => l !== listener);
    };
  };

  const getSnapshot = () => state;

  return {
    subscribe,
    getSnapshot,
    setReducedMotion(value: boolean) {
      set({ reducedMotion: value });
    },
    setPending(pending: boolean) {
      if (state.reducedMotion) {
        if (pending) {
          clearTimers();
          set({ value: 100, stage: "loading", visible: true });
        } else if (state.stage === "loading") {
          clearTimers();
          set({ stage: "fading", visible: false });
          fadeId = setTimeout(() => {
            set({ value: 0, stage: "idle" });
          }, FADE_DURATION);
        }
        return;
      }

      if (pending && (state.stage === "idle" || state.stage === "completing" || state.stage === "fading")) {
        startLoading();
      } else if (!pending && state.stage === "loading") {
        finish();
      }
    },
    destroy() {
      clearTimers();
      listeners = [];
    },
  };
}

/** Drives the fake-progress value for a top-loading bar.
 *  Pass the pending state of the next-page fetch; the hook returns the current
 *  animated value, visibility and reduced-motion flag.
 *
 *  Timing:
 *  - pending true  → fast ease-out from wherever the bar is to FAST_TARGET,
 *    then a slow trickle (+TRICKLE_STEP every TRICKLE_INTERVAL) up to TRICKLE_CAP.
 *  - pending false → fill to 100% over COMPLETE_DURATION, fade for FADE_DURATION,
 *    then reset to 0.
 *  - If a new fetch starts while the bar is completing/fading, it resumes from
 *    its current value back into the loading phase.
 *  - Under `prefers-reduced-motion` the bar becomes an indeterminate full-width
 *    pulse instead of running the fake timing model. */
export function useTopProgress(pending: boolean) {
  const [store] = useState(createProgressStore);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    store.setReducedMotion(media.matches);
    const handler = (event: MediaQueryListEvent) => {
      store.setReducedMotion(event.matches);
      store.setPending(pending);
    };
    media.addEventListener("change", handler);
    return () => {
      media.removeEventListener("change", handler);
    };
  }, [pending, store]);

  useEffect(() => {
    store.setPending(pending);
  }, [pending, store]);

  useEffect(() => {
    return () => {
      store.destroy();
    };
  }, [store]);

  return {
    value: state.value,
    visible: state.visible,
    stage: state.stage,
    reducedMotion: state.reducedMotion,
  };
}
