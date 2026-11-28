import { useQuery, useQueryClient } from "@tanstack/react-query";
import { followKey } from "@nocturne/query";

import { useAccount } from "~/entities/account";
import {
  type FollowTarget,
  createFollow,
  deleteFollow,
  feedKey,
  followsKey,
  followsQuery,
} from "~/entities/follow";
import type { Follow } from "~/shared/api";

export type FollowControl = {
  /** Reading the list of follows is possible: signed in. */
  available: boolean;
  isFollowed: boolean;
  /** The list has not arrived yet, so `isFollowed` could still be wrong. */
  isLoading: boolean;
  toggle: () => Promise<void>;
};

/** Whether the Account follows this target, and a toggle that follows or unfollows it. */
export function useFollow(target: FollowTarget | null): FollowControl {
  const { account } = useAccount();
  const client = useQueryClient();
  const follows = useQuery({ ...followsQuery, enabled: account !== null });
  const key = target ? followKey(target.q, target.kind === "search" && target.raw) : null;
  const existing: Follow | undefined =
    target && key
      ? follows.data?.items.find((item) => item.source === target.source && item.key === key)
      : undefined;

  return {
    available: account !== null && target !== null,
    isFollowed: existing !== undefined,
    isLoading: account !== null && follows.isPending,
    toggle: async () => {
      if (!target) {
        return;
      }

      if (existing) {
        await deleteFollow(existing.id);
      } else {
        await createFollow(target);
      }

      await Promise.all([
        client.invalidateQueries({ queryKey: followsKey }),
        client.invalidateQueries({ queryKey: feedKey }),
      ]);
    },
  };
}
