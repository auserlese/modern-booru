import { canViewTransition, runViewTransition } from "@/shared/lib/view-transition";

/** The one shared name: the tile's image in the old state and the detail image in the new one (or the other way round). */
export const MORPH_NAME = "post-morph";

export const canMorph = canViewTransition;

const POLL_MS = 10;

async function until(done: () => boolean, limitMs: number): Promise<void> {
  const deadline = Date.now() + limitMs;

  while (!done() && Date.now() < deadline) {
    // oxlint-disable-next-line no-await-in-loop -- polling is sequential by nature
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

const name = (element: HTMLElement | null | undefined, value: string) => {
  if (element) {
    element.style.viewTransitionName = value;
  }
};

/**
 * Runs `update` (a navigation) inside a view transition that morphs `from` into the element `to` finds once the
 * new view is in the DOM. Without the API, or with reduced motion, it just runs `update`. A name sits on an element
 * only for the length of the transition, because a name may exist once per snapshot.
 */
export function withMorph({
  from,
  update,
  settled,
  to,
  limitMs = 400,
}: {
  from: HTMLElement | null;
  update: () => void;
  /** True once the new view has rendered. The transition waits for it, up to `limitMs`. */
  settled: () => boolean;
  to?: () => HTMLElement | null;
  limitMs?: number;
}): void {
  if (!canMorph()) {
    update();

    return;
  }

  let target: HTMLElement | null = null;
  let ended = false;

  void runViewTransition({
    prepare: () => name(from, MORPH_NAME),
    update: async () => {
      update();
      await until(settled, limitMs);

      // A transition that was superseded has already been cleaned up; naming now would leave a stale name.
      if (ended) {
        return;
      }

      name(from, "");
      target = to?.() ?? null;
      name(target, MORPH_NAME);
    },
    cleanup: () => {
      ended = true;
      name(from, "");
      name(target, "");
    },
  });
}
