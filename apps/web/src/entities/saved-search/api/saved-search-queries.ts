import { zCreateSavedSearchResponse, zListSavedSearchesResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request, requestNoContent, type SourceId } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

export const savedSearchesKey = ["saved-searches"] as const;

export const savedSearchesQuery = (source: SourceId) =>
  queryOptions({
    queryKey: [...savedSearchesKey, source],
    queryFn: ({ signal }) =>
      request(
        zListSavedSearchesResponse,
        http.options({ signal }).query({ source }).get("/saved-searches")
      ),
    staleTime: inMilliseconds(5, TIME_UNIT.MINUTE),
  });

export const createSavedSearch = (input: {
  source: SourceId;
  name: string;
  q: string;
  raw: boolean;
}) => request(zCreateSavedSearchResponse, http.url("/saved-searches").json(input).post());

export const deleteSavedSearch = (id: string) =>
  requestNoContent(http.url(`/saved-searches/${id}`).delete());
