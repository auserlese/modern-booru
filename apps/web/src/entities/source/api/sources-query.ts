import { zListSourcesResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request } from "@/shared/api";
import { inMilliseconds, TIME_UNIT } from "@/shared/lib/duration";

export const sourcesQuery = queryOptions({
  queryKey: ["sources"],
  queryFn: () => request(zListSourcesResponse, http.get("/sources")),
  staleTime: inMilliseconds(10, TIME_UNIT.MINUTE),
});
