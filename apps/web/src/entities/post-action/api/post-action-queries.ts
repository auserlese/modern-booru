import {
  zGetPostActionsResponse,
  zListCommentsResponse,
  zRetrySyncResponse,
  zSetVoteResponse,
} from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request, requestNoContent, type VoteValue } from "@/shared/api";
import { inMilliseconds, TIME_UNIT } from "@/shared/lib/duration";

export const postActionsKey = ["post-actions"] as const;

const encode = (postId: string) => encodeURIComponent(postId);

/** The Account's Favorite and Vote with their sync state. While anything is pending it asks again, so "not synced" settles by itself. */
export const postActionsQuery = (postIds: readonly string[], enabled: boolean) =>
  queryOptions({
    queryKey: [...postActionsKey, postIds],
    queryFn: ({ signal }) =>
      request(
        zGetPostActionsResponse,
        http
          .options({ signal })
          .query({ postIds: postIds.join(",") })
          .get("/post-actions")
      ),
    staleTime: inMilliseconds(30, TIME_UNIT.SECOND),
    enabled: enabled && postIds.length > 0,
    refetchInterval: (query) =>
      Object.values(query.state.data?.actions ?? {}).some(
        (entry) => entry.favorite?.sync.state === "pending" || entry.vote?.sync.state === "pending"
      )
        ? 1500
        : false,
  });

export const setVote = (postId: string, value: VoteValue) =>
  request(zSetVoteResponse, http.url(`/posts/${encode(postId)}/vote`).json({ value }).put());

export const retrySync = (postId: string) =>
  request(zRetrySyncResponse, http.url(`/posts/${encode(postId)}/sync/retry`).post());

export const commentsKey = ["comments"] as const;

export const commentsQuery = (postId: string, enabled: boolean) =>
  queryOptions({
    queryKey: [...commentsKey, postId],
    queryFn: ({ signal }) =>
      request(zListCommentsResponse, http.options({ signal }).get(`/posts/${encode(postId)}/comments`)),
    staleTime: inMilliseconds(30, TIME_UNIT.SECOND),
    enabled,
  });

export const createComment = (postId: string, body: string) =>
  requestNoContent(http.url(`/posts/${encode(postId)}/comments`).json({ body }).post());
