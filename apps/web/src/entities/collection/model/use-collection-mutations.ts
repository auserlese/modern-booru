import { useMutation, useQueryClient } from "@tanstack/react-query";

import { chunk } from "es-toolkit";

import {
  BATCH_MAX,
  type BatchAction,
  batchCollectionItems,
  collectionItemsKey,
  collectionsKey,
  createCollection,
  deleteCollection,
  membershipKey,
  renameCollection,
} from "../api/collection-queries";

/** Each of these leaves the Collections list read again, so what it shows is what the API holds. */
function useRefreshCollections() {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: collectionsKey });
}

export function useCreateCollection() {
  const refresh = useRefreshCollections();

  return useMutation({ mutationFn: (name: string) => createCollection(name), onSuccess: refresh });
}

export function useRenameCollection() {
  const refresh = useRefreshCollections();

  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameCollection(id, name),
    onSuccess: refresh,
  });
}

export function useDeleteCollection() {
  const refresh = useRefreshCollections();

  return useMutation({ mutationFn: (id: string) => deleteCollection(id), onSuccess: refresh });
}

type Batch = { from: string; action: BatchAction; postIds: string[]; to?: string };

/** Removes, copies or moves Posts, in calls of at most 100. Resolves with how many Posts changed. */
export function useBatchItems() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: async ({ from, action, postIds, to }: Batch) => {
      let done = 0;

      for (const part of chunk(postIds, BATCH_MAX)) {
        // Sequential: a Favorites target queues a push to the Source for each Post.
        // oxlint-disable-next-line no-await-in-loop
        done += (await batchCollectionItems(from, { action, postIds: part, to })).done;
      }

      return done;
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: collectionsKey }),
        client.invalidateQueries({ queryKey: collectionItemsKey }),
        client.invalidateQueries({ queryKey: membershipKey }),
      ]),
  });
}
