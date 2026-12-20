import type { SourceId } from "@unibooru/schemas";

/** How each family of boards writes the address of one of its posts. */
const pagePath: Record<SourceId, (id: string) => string> = {
  danbooru: (id) => `/posts/${id}`,
  e621: (id) => `/posts/${id}`,
  gelbooru: (id) => `/index.php?page=post&s=view&id=${id}`,
  safebooru: (id) => `/index.php?page=post&s=view&id=${id}`,
  yandere: (id) => `/post/show/${id}`,
  konachan: (id) => `/post/show/${id}`,
};

/**
 * Where a Post lives on its own Source, from what the route alone tells us (the Source and the Source's own id), so
 * a failed detail can still send the reader to the original.
 */
export function postPageUrl(source: SourceId, host: string, nativeId: string): string {
  return `https://${host}${pagePath[source](encodeURIComponent(nativeId))}`;
}
