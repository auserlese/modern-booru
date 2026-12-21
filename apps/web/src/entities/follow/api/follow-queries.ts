import {
  zCreateFollowResponse,
  zGetFeedResponse,
  zGetFeedSummaryResponse,
  zListFollowsResponse,
} from "@unibooru/api-client";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { http, request, requestNoContent, type FollowKind, type SourceId } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";
import { GRID_PAGE_SIZE } from "~/shared/lib/grid-page-size";

export const followsKey = ["follows"] as const;
export const feedKey = ["feed"] as const;
export const feedSummaryKey = [...feedKey, "summary"] as const;

export const FEED_PAGE_SIZE = GRID_PAGE_SIZE;

export const followsQuery = queryOptions({
  queryKey: followsKey,
  queryFn: ({ signal }) => request(zListFollowsResponse, http.options({ signal }).get("/follows")),
  staleTime: inMilliseconds(1, TIME_UNIT.MINUTE),
});

/** Polled so the nav badge catches what the background job found, and refetched when the tab regains focus. */
export const feedSummaryQuery = queryOptions({
  queryKey: feedSummaryKey,
  queryFn: ({ signal }) =>
    request(zGetFeedSummaryResponse, http.options({ signal }).get("/feed/summary")),
  staleTime: inMilliseconds(30, TIME_UNIT.SECOND),
  refetchInterval: inMilliseconds(2, TIME_UNIT.MINUTE),
  refetchOnWindowFocus: true,
});

const firstPage = (): string | undefined => undefined;

export const feedQuery = infiniteQueryOptions({
  queryKey: [...feedKey, "items"],
  initialPageParam: firstPage(),
  queryFn: ({ pageParam, signal }) =>
    request(
      zGetFeedResponse,
      http
        .options({ signal })
        .query({ limit: FEED_PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) })
        .get("/feed")
    ),
  getNextPageParam: (last) => last.nextCursor ?? undefined,
  refetchOnWindowFocus: false,
});

export const createFollow = (input: {
  source: SourceId;
  kind: FollowKind;
  q: string;
  raw: boolean;
}) => request(zCreateFollowResponse, http.url("/follows").json(input).post());

export const deleteFollow = (id: string) => requestNoContent(http.url(`/follows/${id}`).delete());

export const markFeedSeen = (postIds: string[]) =>
  requestNoContent(http.url("/feed/seen").json({ postIds }).post());

export const markFeedSeenAll = () => requestNoContent(http.url("/feed/seen-all").post());
