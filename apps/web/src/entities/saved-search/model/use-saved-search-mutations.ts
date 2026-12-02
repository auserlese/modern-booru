import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  createSavedSearch,
  deleteSavedSearch,
  savedSearchesKey,
} from "../api/saved-search-queries";

/** Both leave the list of saved searches read again, so it shows what the API holds. */
function useRefreshSavedSearches() {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: savedSearchesKey });
}

export function useCreateSavedSearch() {
  const refresh = useRefreshSavedSearches();

  return useMutation({
    mutationFn: (input: Parameters<typeof createSavedSearch>[0]) => createSavedSearch(input),
    onSuccess: refresh,
  });
}

export function useDeleteSavedSearch() {
  const refresh = useRefreshSavedSearches();

  return useMutation({ mutationFn: (id: string) => deleteSavedSearch(id), onSuccess: refresh });
}
