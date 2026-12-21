import { zGetTagCategoryResponse } from "@unibooru/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request, type SourceId } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

/** What the Tag catalog holds for a name: its category, or null. Never asks the Source. */
export const tagCategoryQuery = (source: SourceId, name: string) =>
  queryOptions({
    queryKey: ["tag-category", source, name],
    queryFn: ({ signal }) =>
      request(
        zGetTagCategoryResponse,
        http
          .options({ signal })
          .query({ source })
          .get(`/tags/${encodeURIComponent(name)}/category`)
      ).then((found) => found.category),
    staleTime: inMilliseconds(1, TIME_UNIT.HOUR),
  });
