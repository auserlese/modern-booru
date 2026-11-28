import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useAccount } from "~/entities/account";
import {
  createSavedSearch,
  deleteSavedSearch,
  savedSearchesKey,
  savedSearchesQuery,
} from "~/entities/saved-search";
import type { BrowseParams } from "~/shared/lib/routes";

const NAME_MAX = 60;

/** The Account's saved searches for the Source on screen, and whether the search on screen is one of them. */
export function useSavedSearches(search: BrowseParams) {
  const { account } = useAccount();
  const client = useQueryClient();
  const saved = useQuery({ ...savedSearchesQuery(search.source), enabled: account !== null });
  const items = saved.data?.items ?? [];
  const current = items.find((item) => item.q === search.q && item.raw === search.raw);
  const refresh = () => client.invalidateQueries({ queryKey: savedSearchesKey });

  return {
    available: account !== null,
    items,
    current,
    /** Saves the search on screen under its own text, or forgets it when it is already saved. */
    toggleCurrent: async () => {
      if (current) {
        await deleteSavedSearch(current.id);
      } else {
        await createSavedSearch({
          source: search.source,
          name: search.q.slice(0, NAME_MAX),
          q: search.q,
          raw: search.raw,
        });
      }

      await refresh();
    },
  };
}
