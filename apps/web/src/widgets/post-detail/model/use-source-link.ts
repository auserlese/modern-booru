import { useQuery } from "@tanstack/react-query";

import { postPageUrl } from "~/entities/post";
import { sourcesQuery } from "~/entities/source";
import { DEFAULT_SOURCE, sourceOfPostId } from "~/shared/lib/routes";

/**
 * The Source a Post id names and where the Post lives on it. The address is built from the id and the Source's host,
 * so it is there even when the Post itself could not be read; a Post that was read says its own.
 */
export function useSourceLink(postId: string, pageUrl?: string) {
  const sources = useQuery(sourcesQuery);
  const sourceId = sourceOfPostId(postId) ?? DEFAULT_SOURCE;
  const source = sources.data?.items.find((item) => item.id === sourceId);
  // The grid's copy of a Post has no address yet and says so with an empty one.
  const own = pageUrl === "" ? undefined : pageUrl;
  const nativeId = postId.slice(postId.indexOf(":") + 1);

  return {
    source,
    sourceId,
    sourceName: source?.name ?? sourceId,
    url: own ?? (source ? postPageUrl(sourceId, source.host, nativeId) : null),
  };
}
