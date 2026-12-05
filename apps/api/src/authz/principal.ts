import type { Viewer } from "../auth/viewer";

/**
 * Who a decision is about. Today only an Account signed in with a session; a scoped API token is a separate kind so
 * it reuses the catalog and the evaluator without a rewrite. A token has no policy rows yet, so it may do nothing.
 */
export type Principal = { kind: "account"; id: string } | { kind: "service-token"; id: string };

export const principalOf = (viewer: Viewer): Principal | null =>
  viewer.account ? { kind: "account", id: viewer.account.id } : null;
