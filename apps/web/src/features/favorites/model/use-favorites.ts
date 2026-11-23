import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

import { useAccount } from "@/entities/account";
import {
  FAVORITES,
  favoritesOf,
  useCollections,
  useMemberships,
  useSetMembership,
} from "@/entities/collection";
import { postActionsKey } from "@/entities/post-action";
import { m } from "@/shared/i18n";
import { localFavorites } from "@/shared/storage";
import { useToast } from "@/shared/ui/components/use-toast";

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
  const collections = useCollections(account !== null);
  const memberships = useMemberships(postIds, account !== null);
  const setMembership = useSetMembership();
  const client = useQueryClient();
  const toast = useToast();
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

  const toggle = useCallback(
    async (postId: string) => {
      if (!account) {
        if (localFavorites.read().includes(postId)) {
          localFavorites.remove(postId);
        } else {
          localFavorites.add(postId);
        }

        return;
      }

      // Without the list yet, the answer is not known; the id "favorites" works for the write but not for the state.
      try {
        await setMembership(postId, favoritesId ?? FAVORITES, !isFavorite(postId));
      } catch {
        toast(m.favorite_failed());
      } finally {
        // Where the push to the Source stands changed with it.
        void client.invalidateQueries({ queryKey: postActionsKey });
      }
    },
    [account, client, favoritesId, isFavorite, setMembership, toast]
  );

  return { isFavorite, toggle };
}
