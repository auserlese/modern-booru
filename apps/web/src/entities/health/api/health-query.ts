import { zGetHealthResponse } from "@unibooru/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

export const healthQuery = queryOptions({
  queryKey: ["health"],
  queryFn: () => request(zGetHealthResponse, http.get("/health")),
  refetchInterval: inMilliseconds(15, TIME_UNIT.SECOND),
});
