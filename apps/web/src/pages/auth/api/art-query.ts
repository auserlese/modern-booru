import { zListPostsResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request } from "@/shared/api";
import { DEFAULT_SOURCE } from "@/shared/lib/routes";

import { MOSAIC_SIZE } from "../model/mosaic";

/** A few more than the collage shows, because gifs and videos are skipped. An anonymous visitor only gets safe posts. */
const FETCH_SIZE = MOSAIC_SIZE + 6;

/** The one small list call behind the auth art. */
export const authArtQuery = queryOptions({
  queryKey: ["auth-art", DEFAULT_SOURCE],
  queryFn: ({ signal }) =>
    request(
      zListPostsResponse,
      http
        .query({ source: DEFAULT_SOURCE, q: "", limit: FETCH_SIZE })
        .options({ signal })
        .get("/posts")
    ),
  staleTime: 10 * 60_000,
  retry: false,
  refetchOnWindowFocus: false,
  select: (page) => page.items,
});
