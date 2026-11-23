import { zListNotesResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request } from "@/shared/api";

export const notesQuery = (postId: string, enabled = true) =>
  queryOptions({
    queryKey: ["notes", postId],
    queryFn: ({ signal }) =>
      request(
        zListNotesResponse,
        http.options({ signal }).get(`/posts/${encodeURIComponent(postId)}/notes`)
      ),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
