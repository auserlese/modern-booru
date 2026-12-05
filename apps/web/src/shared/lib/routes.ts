import { SOURCE_IDS } from "~/shared/api/source-ids";

import type { SourceId } from "~/shared/api";

export const DEFAULT_SOURCE: SourceId = "danbooru";

/** `q` is the Query text; with `raw` it is the Source's own syntax and the API does not parse it. */
export type BrowseParams = { source: SourceId; q: string; raw: boolean };

/** True when a string names a Source the API knows (a URL segment or a `source` search param). */
export function isSourceId(value: string | null | undefined): value is SourceId {
  return value !== null && value !== undefined && SOURCE_IDS.some((source) => source === value);
}

/** True when the first path segment is a Source; a following segment then names the section. */
export function isSourcePath(pathname: string): boolean {
  const first = pathname.split("/").find((segment) => segment !== "");

  return isSourceId(first);
}

function searchQuery({ q, raw }: Partial<BrowseParams>): string {
  const params = new URLSearchParams();

  if (q) {
    params.set("q", q);
  }

  if (raw) {
    params.set("raw", "1");
  }

  const query = params.toString();

  return query ? `?${query}` : "";
}

/** The URL of the grid for a search. The Source is the address's first segment, so it survives reloads and Back. */
export function browseHref({ source = DEFAULT_SOURCE, q, raw }: Partial<BrowseParams>): string {
  return `/${source}${searchQuery({ q, raw })}`;
}

/** A composite id is `<source>:<native id>`; a bare id is native already and takes the Source from its context. */
function splitPostId(postId: string): { source: SourceId | null; nativeId: string } {
  const colon = postId.indexOf(":");

  if (colon === -1) {
    return { source: null, nativeId: postId };
  }

  const prefix = postId.slice(0, colon);

  return { source: isSourceId(prefix) ? prefix : null, nativeId: postId.slice(colon + 1) };
}

/** The Source a composite Post id names, or null for a bare id. */
export function sourceOfPostId(postId: string): SourceId | null {
  return splitPostId(postId).source;
}

/**
 * The detail route for a Post, carrying the search so the grid behind it keeps its contents. The address names the
 * Source and the Source's own id; the composite id stays the identity of the app, never the URL.
 */
export function postHref(postId: string, params: Partial<BrowseParams>): string {
  const { source: named, nativeId } = splitPostId(postId);
  const source = named ?? params.source ?? DEFAULT_SOURCE;

  return `/${source}/posts/${nativeId}${searchQuery(params)}`;
}

/** The Post a detail route names: the Source of its path segment plus the native id, unless the id is composite. */
export function postIdFromRoute(source: string | undefined, postId: string): string {
  return postId.includes(":") ? postId : `${source ?? DEFAULT_SOURCE}:${postId}`;
}

/** The guided setup that brings a Source's favorites and votes into this Account. */
export function historySetupHref(source: SourceId): string {
  return `/settings/sources/${source}/setup`;
}

/** The For You tab for a Source. */
export function forYouHref(source: SourceId): string {
  return `/${source}/for-you`;
}

/** The detail route of a Post opened from For You, over the same feed. */
export function forYouPostHref(source: SourceId, postId: string): string {
  const { source: named, nativeId } = splitPostId(postId);

  return `/${named ?? source}/for-you/posts/${nativeId}`;
}

/** The detail route of a Post opened from Following; its Source comes from the Post, since the feed spans them. */
export function followingPostHref(postId: string): string {
  const { source, nativeId } = splitPostId(postId);

  return `/following/${source ?? DEFAULT_SOURCE}/posts/${nativeId}`;
}

/** The detail route of a Post opened from the taste page, over it. */
export function tastePostHref(postId: string, source: SourceId): string {
  const { source: named, nativeId } = splitPostId(postId);

  return `/settings/taste/posts/${named ?? source}/${nativeId}?source=${source}`;
}

/** The Pools tab for a Source, keeping the name filter. */
export function poolsHref(source: SourceId, name = ""): string {
  const params = new URLSearchParams();

  if (name) {
    params.set("name", name);
  }

  const query = params.toString();

  return `/${source}/pools${query ? `?${query}` : ""}`;
}

/** One Pool, over the list of its Source. */
export function poolHref(poolId: string, source: SourceId): string {
  return `/${source}/pools/${poolId}`;
}

/** The detail route of a Post opened from a Pool, over the Pool's own list. */
export function poolPostHref(source: SourceId, poolId: string, postId: string): string {
  const { source: named, nativeId } = splitPostId(postId);

  return `/${named ?? source}/pools/${poolId}/posts/${nativeId}`;
}

/** True when a route was opened over another one from inside the app, so closing it is Back. */
export function isOverlayState(state: unknown): boolean {
  return (
    typeof state === "object" && state !== null && "overlay" in state && state.overlay === true
  );
}

/** The detail route of a Post opened from a Collection, so the browse grid does not render underneath. */
export function collectionPostHref(collectionId: string, postId: string): string {
  const { source, nativeId } = splitPostId(postId);

  return `/collections/${collectionId}/posts/${source ?? DEFAULT_SOURCE}/${nativeId}`;
}
