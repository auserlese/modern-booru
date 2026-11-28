import { zAutocompleteTagsResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request, type SourceId } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

export const AUTOCOMPLETE_LIMIT = 8;

export const autocompleteQuery = (source: SourceId, text: string) =>
  queryOptions({
    queryKey: ["autocomplete", source, text],
    queryFn: ({ signal }) =>
      request(
        zAutocompleteTagsResponse,
        http
          .options({ signal })
          .query({ source, q: text, limit: AUTOCOMPLETE_LIMIT })
          .get("/tags/autocomplete")
      ).then((page) => page.items),
    staleTime: inMilliseconds(5, TIME_UNIT.MINUTE),
  });
