import { zGetShowcaseResponse } from "@unibooru/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request, type SourceId } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

/**
 * Well liked, general-rated Posts the server picks from a Source to show the app with: the login art and the
 * examples on the personal pages. It keeps one list for every visitor for an hour, so the browser asks as often as
 * the server would change its answer. Only Sources whose search can express the pick answer it.
 */
export const showcaseQuery = (source: SourceId) =>
  queryOptions({
    queryKey: ["showcase", source],
    queryFn: ({ signal }) =>
      request(
        zGetShowcaseResponse,
        http.query({ source }).options({ signal }).get("/posts/showcase")
      ),
    staleTime: inMilliseconds(1, TIME_UNIT.HOUR),
    retry: false,
    refetchOnWindowFocus: false,
    select: (showcase) => showcase.items,
  });
