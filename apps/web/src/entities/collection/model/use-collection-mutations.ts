import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  collectionsKey,
  createCollection,
  deleteCollection,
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
