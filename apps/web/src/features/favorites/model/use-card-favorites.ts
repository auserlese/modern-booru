import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

import { useAccount } from "~/entities/account";
import { FAVORITES, membershipKey, useSetMembership } from "~/entities/collection";
import { postActionsKey } from "~/entities/post-action";
import { patchCard, restoreCards, snapshotCards, type PostCard } from "~/shared/api";
import { m } from "~/shared/i18n";
import { localFavorites } from "~/shared/storage";

export type CardFavorites = {
  isFavorite: (post: PostCard) => boolean;
  /** Hearts or un-hearts a Post. Resolves when the server answers (instantly for a visitor); a failure shows a toast. */
  toggle: (post: PostCard) => Promise<void>;
};

/**
 * The heart on the tiles of a grid. An Account's heart arrives on each card, so no list of Collections or of
 * memberships is asked for; a visitor's is a short list in this browser, offered for import at the first login.
 */
export function useCardFavorites(): CardFavorites {
  const { account } = useAccount();
  const client = useQueryClient();
  const setMembership = useSetMembership();
  const local = useSyncExternalStore(
    localFavorites.subscribe,
    localFavorites.read,
    () => localFavorites.empty
  );

  const isFavorite = useCallback(
    (post: PostCard) => (account ? post.mine?.favorite === true : local.includes(post.id)),
    [account, local]
  );

  const toggle = useCallback(
    async (post: PostCard) => {
      if (!account) {
        if (localFavorites.read().includes(post.id)) {
          localFavorites.remove(post.id);
        } else {
          localFavorites.add(post.id);
        }

        return;
      }

      const next = !isFavorite(post);
      const before = snapshotCards(client);

      patchCard(client, post.id, { favorite: next });

      try {
        // The API takes the id "favorites" for the Account's own Collection.
        await setMembership(post.id, FAVORITES, next);
      } catch {
        restoreCards(client, before);
        toast.error(m.favorite_failed());
      } finally {
        // Where the push to the Source stands changed with it, and the membership answers a detail view
        // holds were patched with the literal id, not the Collection's own.
        void client.invalidateQueries({ queryKey: postActionsKey });
        void client.invalidateQueries({ queryKey: membershipKey });
      }
    },
    [account, client, isFavorite, setMembership]
  );

  return { isFavorite, toggle };
}
