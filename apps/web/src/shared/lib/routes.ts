import type { SourceId } from "@/shared/api";

export const DEFAULT_SOURCE: SourceId = "danbooru";

/** `q` is the Query text; with `raw` it is the Source's own syntax and the API does not parse it. */
export type BrowseParams = { source: SourceId; q: string; raw: boolean };

/** The URL of the grid for a search. Defaults are left out so the plain feed is just `/`. */
export function browseHref({ source, q, raw }: Partial<BrowseParams>): string {
  const params = new URLSearchParams();

  if (q) {
    params.set("q", q);
  }

  if (raw) {
    params.set("raw", "1");
  }

  if (source && source !== DEFAULT_SOURCE) {
    params.set("source", source);
  }

  const query = params.toString();

  return query ? `/?${query}` : "/";
}

/** The detail route for a Post, carrying the search so the grid behind it keeps its contents. */
export function postHref(postId: string, params: Partial<BrowseParams>): string {
  const query = browseHref(params).replace(/^\//, "");

  return `/posts/${encodeURIComponent(postId)}${query}`;
}

/** The Pools tab for a Source; the plain address is the default Source. */
export function poolsHref(source: SourceId, name = ""): string {
  const params = new URLSearchParams();

  if (source !== DEFAULT_SOURCE) {
    params.set("source", source);
  }

  if (name) {
    params.set("name", name);
  }

  const query = params.toString();

  return query ? `/pools?${query}` : "/pools";
}

/** The reader of one Pool, over the list of its Source. */
export function poolHref(poolId: string, source: SourceId): string {
  return `/pools/${encodeURIComponent(poolId)}${source === DEFAULT_SOURCE ? "" : `?source=${source}`}`;
}

/** True when a route was opened over another one from inside the app, so closing it is Back. */
export function isOverlayState(state: unknown): boolean {
  return typeof state === "object" && state !== null && "overlay" in state && state.overlay === true;
}

/** The detail route of a Post opened from a Collection, so the browse grid does not render underneath. */
export function collectionPostHref(collectionId: string, postId: string): string {
  return `/collections/${encodeURIComponent(collectionId)}/posts/${encodeURIComponent(postId)}`;
}
