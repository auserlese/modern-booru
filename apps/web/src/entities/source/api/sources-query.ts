import { zListSourcesResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request } from "@/shared/api";

export const sourcesQuery = queryOptions({
  queryKey: ["sources"],
  queryFn: () => request(zListSourcesResponse, http.get("/sources")),
  staleTime: 10 * 60 * 1000,
});
