import type { Viewer } from "../auth/viewer";

/** `@RequireSession()` guarantees an Account; this narrows the type where a controller needs its id. */
export function accountIdOf(viewer: Viewer): string {
  if (!viewer.account) {
    throw new Error("RequireSession guarantees an Account.");
  }

  return viewer.account.id;
}
