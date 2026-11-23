import {
  zListMoreFromArtistResponse,
  zListSimilarPostsResponse,
  zReverseSearchPostResponse,
} from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { env } from "@/shared/config/env";
import { http, request } from "@/shared/api";

const path = (id: string, tail: string) => `/posts/${encodeURIComponent(id)}/${tail}`;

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
    staleTime: 5 * 60 * 1000,
  });

export const moreFromArtistQuery = (postId: string) =>
  queryOptions({
    queryKey: ["more-from-artist", postId],
    queryFn: ({ signal }) =>
      request(
        zListMoreFromArtistResponse,
        http.query({ limit: SIMILAR_LIMIT }).options({ signal }).get(path(postId, "more-from-artist"))
      ),
    staleTime: 5 * 60 * 1000,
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
    staleTime: 10 * 60 * 1000,
    retry: false,
  });

/** A plain link: the API answers with the original as an attachment. */
export function downloadHref(postId: string): string {
  return `${env.API_BASE_URL}${path(postId, "download")}`;
}
