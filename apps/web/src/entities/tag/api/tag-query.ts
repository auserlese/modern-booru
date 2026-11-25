import { zGetTagResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request, type SourceId } from "@/shared/api";
import { inMilliseconds, TIME_UNIT } from "@/shared/lib/duration";

export const tagQuery = (source: SourceId, name: string) =>
  queryOptions({
    queryKey: ["tag", source, name],
    queryFn: ({ signal }) =>
      request(
        zGetTagResponse,
        http
          .options({ signal })
          .query({ source })
          .get(`/tags/${encodeURIComponent(name)}`)
      ),
    staleTime: inMilliseconds(1, TIME_UNIT.HOUR),
  });
