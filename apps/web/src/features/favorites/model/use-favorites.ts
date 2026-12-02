import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

import { useAccount } from "~/entities/account";
import { useCapture } from "~/shared/analytics";
import { sourceOfPostId } from "~/shared/lib/routes";
import {
  FAVORITES,
  favoritesOf,
  useCollections,
  useMemberships,
  useSetMembership,
} from "~/entities/collection";
import { applyVoteOptimistically, postActionsKey } from "~/entities/post-action";
import { m } from "~/shared/i18n";
import { localFavorites } from "~/shared/storage";

export type Favorites = {
  isFavorite: (postId: string) => boolean;
  /** Hearts or un-hearts a Post. Resolves when the server answers (instantly for a visitor); a failure shows a toast. */
  toggle: (postId: string) => Promise<void>;
};

/**
 * The heart on a list of Posts. An Account's hearts are its Favorites Collection, optimistic over the API;
 * a visitor's are a short list in this browser, offered for import at the first login.
 */
export function useFavorites(postIds: readonly string[]): Favorites {
  const { account } = useAccount();
  const capture = useCapture();
  const collections = useCollections(account !== null);
  const memberships = useMemberships(postIds, account !== null);
  const setMembership = useSetMembership();
  const client = useQueryClient();
  const local = useSyncExternalStore(
    localFavorites.subscribe,
    localFavorites.read,
    () => localFavorites.empty
  );
  const favoritesId = favoritesOf(collections.data?.items)?.id;

  const isFavorite = useCallback(
    (postId: string) =>
      account
        ? favoritesId !== undefined && (memberships.get(postId) ?? []).includes(favoritesId)
        : local.includes(postId),
    [account, favoritesId, memberships, local]
  );

  const captureToggle = useCallback(
    (postId: string, wasFavorite: boolean, isGuest: boolean) => {
      capture(wasFavorite ? "post:favorite_remove" : "post:favorite_add", {
        source_id: sourceOfPostId(postId),
        is_guest: isGuest,
      });
    },
    [capture]
  );

  const toggle = useCallback(
    async (postId: string) => {
      const wasFavorite = isFavorite(postId);

      if (!account) {
        if (wasFavorite) {
          localFavorites.remove(postId);
        } else {
          localFavorites.add(postId);
        }

        captureToggle(postId, wasFavorite, true);
        return;
      }

      // Without the list yet, the answer is not known; the id "favorites" works for the write but not for the state.
      // Favoriting upvotes too; the Account can still take the upvote back afterwards.
      const undoUpvote = wasFavorite ? undefined : applyVoteOptimistically(client, postId, 1);

      try {
        await setMembership(postId, favoritesId ?? FAVORITES, !wasFavorite);
        captureToggle(postId, wasFavorite, false);
      } catch {
        undoUpvote?.();
        toast.error(m.favorite_failed());
      } finally {
        // Where the push to the Source stands changed with it.
        void client.invalidateQueries({ queryKey: postActionsKey });
      }
    },
    [account, captureToggle, client, favoritesId, isFavorite, setMembership]
  );

  return { isFavorite, toggle };
}
