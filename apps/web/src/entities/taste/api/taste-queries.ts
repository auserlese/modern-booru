import {
  zGetForYouResponse,
  zGetTastePostsResponse,
  zGetTasteResponse,
} from "@unibooru/api-client";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { http, request, requestNoContent, type SourceId } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";
import { GRID_PAGE_SIZE } from "~/shared/lib/grid-page-size";

export const forYouKey = ["for-you"] as const;
export const tasteKey = ["taste"] as const;

export const FOR_YOU_PAGE_SIZE = GRID_PAGE_SIZE;

/** How long a feed counts as fresh; the session that picked its seed lives as long. */
export const FOR_YOU_STALE_TIME = inMilliseconds(10, TIME_UNIT.MINUTE);

const firstPage = (): string | undefined => undefined;

/** One pool of ranked Posts per Source and seed: a new seed asks the Source something new. */
export const forYouQuery = (source: SourceId, seed: string) =>
  infiniteQueryOptions({
    queryKey: [...forYouKey, source, seed],
    initialPageParam: firstPage(),
    queryFn: ({ pageParam, signal }) =>
      request(
        zGetForYouResponse,
        http
          .options({ signal })
          .query({
            limit: FOR_YOU_PAGE_SIZE,
            source,
            seed,
            ...(pageParam ? { cursor: pageParam } : {}),
          })
          .get("/for-you")
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchOnWindowFocus: false,
    staleTime: FOR_YOU_STALE_TIME,
  });

export const tasteQuery = (source: SourceId) =>
  queryOptions({
    queryKey: [...tasteKey, source],
    queryFn: ({ signal }) =>
      request(zGetTasteResponse, http.options({ signal }).query({ source }).get("/taste")),
    staleTime: inMilliseconds(1, TIME_UNIT.MINUTE),
  });

/** The most Posts a drawer under a name asks for, the most the API gives. */
const LIKED_LIMIT = 8;

/** The Posts the Account liked on a Source that carry every one of some tags (a tag, or the two of a combination). */
export const tasteLikedQuery = (source: SourceId, tags: readonly string[]) =>
  queryOptions({
    queryKey: [...tasteKey, source, "liked", ...tags],
    queryFn: ({ signal }) =>
      request(
        zGetTastePostsResponse,
        http
          .options({ signal })
          .query({ source, tags: tags.join(","), limit: LIKED_LIMIT })
          .get("/taste/posts")
      ),
    staleTime: inMilliseconds(5, TIME_UNIT.MINUTE),
  });

/** `keepalive` lets the last report outlive a page that is closing or navigating away. */
export const markForYouSeen = (body: { source: SourceId; postIds: string[] }) =>
  requestNoContent(http.options({ keepalive: true }).url("/for-you/seen").json(body).post());
