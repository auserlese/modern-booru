import { useQuery, useQueryClient } from "@tanstack/react-query";
import { followKey } from "@unibooru/query";

import { useAccount } from "~/entities/account";
import {
  type FollowTarget,
  feedKey,
  followsKey,
  followsQuery,
  useCreateFollow,
  useDeleteFollow,
} from "~/entities/follow";
import { useCapture } from "~/shared/analytics";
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
  const capture = useCapture();
  const client = useQueryClient();
  const createFollow = useCreateFollow();
  const deleteFollow = useDeleteFollow();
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
        await deleteFollow.mutateAsync(existingId);
        patchFollow(client, target, null);
        capture("follow:follow_delete", { target_kind: target.kind });
      } else {
        const created = await createFollow.mutateAsync(target);

        patchFollow(client, target, { id: created.id });
        capture("follow:follow_create", { target_kind: target.kind });
      }

      await Promise.all([
        client.invalidateQueries({ queryKey: followsKey }),
        client.invalidateQueries({ queryKey: feedKey }),
      ]);
    },
  };
}
