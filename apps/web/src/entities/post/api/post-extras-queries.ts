import {
  zListMoreFromArtistResponse,
  zListSimilarPostsResponse,
  zReverseSearchPostResponse,
} from "@unibooru/api-client";
import { queryOptions } from "@tanstack/react-query";

import { env } from "~/shared/config/env";
import { http, request } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

const path = (id: string, tail: string) => `/posts/${id}/${tail}`;

export const SIMILAR_LIMIT = 12;

/** Posts that share the rarest tags of this one, and the tags the search used. */
export const similarQuery = (postId: string) =>
  queryOptions({
    queryKey: ["similar", postId],
    queryFn: ({ signal }) =>
      request(
        zListSimilarPostsResponse,
        http.query({ limit: SIMILAR_LIMIT }).options({ signal }).get(path(postId, "similar"))
      ),
    staleTime: inMilliseconds(5, TIME_UNIT.MINUTE),
  });

export const moreFromArtistQuery = (postId: string) =>
  queryOptions({
    queryKey: ["more-from-artist", postId],
    queryFn: ({ signal }) =>
      request(
        zListMoreFromArtistResponse,
        http
          .query({ limit: SIMILAR_LIMIT })
          .options({ signal })
          .get(path(postId, "more-from-artist"))
      ),
    staleTime: inMilliseconds(5, TIME_UNIT.MINUTE),
  });

/** Costs the Source a request and the provider's quota: only fetched when the panel is opened. */
export const reverseSearchQuery = (postId: string, enabled: boolean) =>
  queryOptions({
    queryKey: ["reverse-search", postId],
    queryFn: ({ signal }) =>
      request(
        zReverseSearchPostResponse,
        http.options({ signal }).get(path(postId, "reverse-search"))
      ),
    enabled,
    staleTime: inMilliseconds(10, TIME_UNIT.MINUTE),
    retry: false,
  });

/** A plain link: the API answers with the original as an attachment. */
export function downloadHref(postId: string): string {
  return `${env.API_BASE_URL}${path(postId, "download")}`;
}
