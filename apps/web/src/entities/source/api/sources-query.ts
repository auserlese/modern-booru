import { zListSourcesResponse } from "@unibooru/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

export const sourcesKey = ["sources"] as const;

/** Every Source with what it can do and the key this visitor connected for it, in one answer. Connecting or forgetting a key asks again. */
export const sourcesQuery = queryOptions({
  queryKey: sourcesKey,
  queryFn: () => request(zListSourcesResponse, http.get("/sources")),
  staleTime: inMilliseconds(1, TIME_UNIT.MINUTE),
});
