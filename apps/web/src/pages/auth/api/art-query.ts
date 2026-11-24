import { zListPostsResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request } from "@/shared/api";
import { DEFAULT_SOURCE } from "@/shared/lib/routes";

import { MOSAIC_SIZE } from "../model/mosaic";

/**
 * General-rated only (so nothing suggestive), well liked, and shuffled so each visit shows a different set.
 * Three terms: Danbooru counts only `order:` against an anonymous visitor's two-tag limit, `rating:` and `score:` are free.
 */
const ART_QUERY = "rating:g score:>150 order:random";

/** A few more than the collage shows, because gifs and videos are skipped. */
const FETCH_SIZE = MOSAIC_SIZE + 6;

/** The one small list call behind the auth art. */
export const authArtQuery = queryOptions({
  queryKey: ["auth-art", DEFAULT_SOURCE],
  queryFn: ({ signal }) =>
    request(
      zListPostsResponse,
      http
        .query({ source: DEFAULT_SOURCE, q: ART_QUERY, limit: FETCH_SIZE })
        .options({ signal })
        .get("/posts")
    ),
  staleTime: 10 * 60_000,
  retry: false,
  refetchOnWindowFocus: false,
  select: (page) => page.items,
});
