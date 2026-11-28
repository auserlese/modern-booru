import { zGetShowcaseResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";
import { DEFAULT_SOURCE } from "~/shared/lib/routes";

/**
 * The posts behind the auth art. The server picks them (general-rated, well liked, shuffled) and keeps one list for
 * every visitor for an hour, so the browser asks as often as the server would change its answer.
 */
export const authArtQuery = queryOptions({
  queryKey: ["auth-art", DEFAULT_SOURCE],
  queryFn: ({ signal }) =>
    request(
      zGetShowcaseResponse,
      http.query({ source: DEFAULT_SOURCE }).options({ signal }).get("/posts/showcase")
    ),
  staleTime: inMilliseconds(1, TIME_UNIT.HOUR),
  retry: false,
  refetchOnWindowFocus: false,
  select: (showcase) => showcase.items,
});
