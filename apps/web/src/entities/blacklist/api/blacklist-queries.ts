import { zAddBlacklistEntryResponse, zListBlacklistResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request, requestNoContent, type SourceId } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

export const blacklistKey = ["blacklist"] as const;

export const blacklistQuery = queryOptions({
  queryKey: blacklistKey,
  queryFn: ({ signal }) =>
    request(zListBlacklistResponse, http.options({ signal }).get("/blacklist")),
  staleTime: inMilliseconds(5, TIME_UNIT.MINUTE),
});

export const addBlacklistEntry = (term: string, source: SourceId | null) =>
  request(zAddBlacklistEntryResponse, http.url("/blacklist").json({ term, source }).post());

export const removeBlacklistEntry = (id: string) =>
  requestNoContent(http.url(`/blacklist/${id}`).delete());
