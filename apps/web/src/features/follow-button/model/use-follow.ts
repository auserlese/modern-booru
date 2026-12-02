import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePostHog } from "@posthog/react";
import { followKey } from "@unibooru/query";

import { useAccount } from "~/entities/account";
import {
  type FollowTarget,
  createFollow,
  deleteFollow,
  feedKey,
  followsKey,
  followsQuery,
} from "~/entities/follow";
import { patchFollow } from "~/shared/api";

export type FollowControl = {
  /** Reading the list of follows is possible: signed in. */
  available: boolean;
  isFollowed: boolean;
  /** The list has not arrived yet, so `isFollowed` could still be wrong. */
  isLoading: boolean;
  toggle: () => Promise<void>;
};

/**
 * What the page the button sits on already says about the target: the id of the Follow, null for none, or
 * `"pending"` while the page has not arrived. A page that says it spares the list of Follows altogether.
 */
export type KnownFollow = { id: string | null } | "pending";

/** Whether the Account follows this target, and a toggle that follows or unfollows it. */
export function useFollow(target: FollowTarget | null, known?: KnownFollow): FollowControl {
  const { account } = useAccount();
  const posthog = usePostHog();
  const client = useQueryClient();
  const follows = useQuery({ ...followsQuery, enabled: account !== null && known === undefined });
  const key = target ? followKey(target.q, target.kind === "search" && target.raw) : null;
  const existingId =
    known !== undefined
      ? known === "pending"
        ? undefined
        : (known.id ?? undefined)
      : target && key
        ? follows.data?.items.find((item) => item.source === target.source && item.key === key)?.id
        : undefined;

  return {
    available: account !== null && target !== null,
    isFollowed: existingId !== undefined,
    isLoading: account !== null && (known === undefined ? follows.isPending : known === "pending"),
    toggle: async () => {
      if (!target) {
        return;
      }

      if (existingId) {
        await deleteFollow(existingId);
        patchFollow(client, target, null);
        posthog?.capture("follow_deleted", { target_kind: target.kind });
      } else {
        const created = await createFollow(target);

        patchFollow(client, target, { id: created.id });
        posthog?.capture("follow_created", { target_kind: target.kind });
      }

      await Promise.all([
        client.invalidateQueries({ queryKey: followsKey }),
        client.invalidateQueries({ queryKey: feedKey }),
      ]);
    },
  };
}
