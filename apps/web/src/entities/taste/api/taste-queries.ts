import { zGetForYouResponse, zGetTasteResponse } from "@unibooru/api-client";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { http, request, type SourceId } from "~/shared/api";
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
          .query({ limit: FOR_YOU_PAGE_SIZE, source, seed, ...(pageParam ? { cursor: pageParam } : {}) })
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
