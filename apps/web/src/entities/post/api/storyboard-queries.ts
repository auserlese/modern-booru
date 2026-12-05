import { zEnsureStoryboardResponse } from "@unibooru/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request, type Storyboard } from "~/shared/api";

const POLL_MS = 3000;
const POLL_CAP_MS = 5 * 60 * 1000;

const unavailable: Storyboard = { status: "unavailable" };

/**
 * Asking starts a build when none exists, so this POSTs, and it is safe to repeat. One in-flight ask is shared by every
 * observer, so StrictMode and re-renders send one request. While `pending` it asks again every few seconds, for five
 * minutes at most. A failed ask counts as unavailable and is not retried: the live preview covers it.
 */
export const storyboardQuery = (postId: string) =>
  queryOptions({
    queryKey: ["post", postId, "storyboard"],
    // No abort signal on purpose: cancelling on unmount would make StrictMode's remount send the POST a second time.
    queryFn: async (): Promise<Storyboard> => {
      try {
        return await request(
          zEnsureStoryboardResponse,
          http.url(`/posts/${postId}/storyboard`).post()
        );
      } catch {
        return unavailable;
      }
    },
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: (query) => (query.state.data?.status === "pending" ? 0 : Number.POSITIVE_INFINITY),
    refetchInterval: (query) =>
      query.state.data?.status === "pending" && query.state.dataUpdateCount * POLL_MS < POLL_CAP_MS
        ? POLL_MS
        : false,
  });
