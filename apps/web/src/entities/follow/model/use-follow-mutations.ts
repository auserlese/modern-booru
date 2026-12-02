import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  createFollow,
  deleteFollow,
  feedKey,
  feedSummaryKey,
  markFeedSeen,
  markFeedSeenAll,
} from "../api/follow-queries";
import type { FollowTarget } from "./target";

export const useCreateFollow = () =>
  useMutation({ mutationFn: (target: FollowTarget) => createFollow(target) });

export const useDeleteFollow = () => useMutation({ mutationFn: (id: string) => deleteFollow(id) });

/** Marks Posts seen; the unseen count in the badge is read again once the API has them. */
export function useMarkFeedSeen() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (postIds: string[]) => markFeedSeen(postIds),
    onSuccess: () => client.invalidateQueries({ queryKey: feedSummaryKey }),
  });
}

export function useMarkFeedSeenAll() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: () => markFeedSeenAll(),
    onSuccess: () => client.invalidateQueries({ queryKey: feedKey }),
  });
}
