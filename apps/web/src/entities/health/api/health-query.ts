import { zGetHealthResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request } from "@/shared/api";

export const healthQuery = queryOptions({
  queryKey: ["health"],
  queryFn: () => request(zGetHealthResponse, http.get("/health")),
  refetchInterval: 15_000,
});
