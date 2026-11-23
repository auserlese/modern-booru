/** The View Transitions API is there and the person has not asked their system for less motion. */
export function canViewTransition(): boolean {
  return (
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** What the browser rejects a transition's promises with when another one replaced it or the page could not be captured. */
const isSkipped = (error: unknown): boolean =>
  error instanceof DOMException && (error.name === "AbortError" || error.name === "InvalidStateError");

const ignoreSkipped = async (promise: Promise<unknown>): Promise<void> => {
  try {
    await promise;
  } catch (error) {
    if (!isSkipped(error)) {
      throw error;
    }
  }
};

type Active = { transition: ViewTransition; cleanup: () => void; ended: boolean };

let active: Active | null = null;

const end = (entry: Active) => {
  if (!entry.ended) {
    entry.ended = true;
    entry.cleanup();
  }

  if (active === entry) {
    active = null;
  }
};

/**
 * Runs `update` (the DOM change) inside a view transition when the browser can, and plainly otherwise. The update
 * always runs, also when the transition is skipped. Only one transition lives at a time: starting another skips the
 * running one and runs its `cleanup` first, so the two never fight over the same names. A skipped or aborted
 * transition is expected and resolves quietly; any other failure rejects the returned promise.
 *
 * `prepare` runs right before the snapshot of the old state is taken (put view-transition names there) and
 * `cleanup` once the transition ended for any reason.
 */
export function runViewTransition({
  update,
  prepare,
  cleanup = () => {},
}: {
  update: () => void | Promise<void>;
  prepare?: () => void;
  cleanup?: () => void;
}): Promise<void> {
  if (active) {
    active.transition.skipTransition();
    end(active);
  }

  if (!canViewTransition()) {
    return Promise.resolve(update()).finally(cleanup);
  }

  prepare?.();

  let transition: ViewTransition;

  try {
    transition = document.startViewTransition(update);
  } catch (error) {
    // Starting can throw when the document is not in a state to be captured; the update still has to happen.
    cleanup();

    return Promise.resolve(update()).then(() => {
      if (!isSkipped(error)) {
        throw error;
      }
    });
  }

  const entry: Active = { transition, cleanup, ended: false };

  active = entry;

  return Promise.all([
    ignoreSkipped(transition.ready),
    ignoreSkipped(transition.updateCallbackDone),
    ignoreSkipped(transition.finished),
  ]).then(
    () => end(entry),
    (error: unknown) => {
      end(entry);
      throw error;
    }
  );
}
