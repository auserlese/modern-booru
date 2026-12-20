import { domMutationReload } from "~/shared/storage";

/**
 * The error React raises when something else (page translation, an extension) moved or replaced DOM nodes it owns:
 * `removeChild`/`insertBefore` on a node that is no longer a child. The component tree cannot be trusted afterwards,
 * but a fresh load of the same page is fine.
 */
export function isDomMutationError(error: unknown): boolean {
  return (
    typeof DOMException !== "undefined" &&
    error instanceof DOMException &&
    error.name === "NotFoundError"
  );
}

const RELOAD_WINDOW_MS = 30_000;

/** Reloads the page unless it already did so a moment ago, so a page that breaks every time never loops. Returns whether it reloaded. */
export function reloadOnce(now = Date.now()): boolean {
  const last = domMutationReload.read();

  if (last !== null && now - last < RELOAD_WINDOW_MS) {
    return false;
  }

  domMutationReload.write(now);
  window.location.reload();

  return true;
}
