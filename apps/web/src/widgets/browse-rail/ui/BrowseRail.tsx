import { useInfiniteQuery } from "@tanstack/react-query";

import { postsQuery } from "@/entities/post";
import { BlacklistEditor, useBlacklistFilter } from "@/features/blacklist";
import { SavedSearches } from "@/features/saved-searches";
import { m } from "@/shared/i18n";
import type { BrowseParams } from "@/shared/lib/routes";

/** The sidebar of the browse page: the Account's saved searches and its Blacklist, for the Source on screen. */
export function BrowseRail({ search }: { search: BrowseParams }) {
  // The grid already holds this query; this shares it and only reads how many posts the Blacklist hid.
  const query = useInfiniteQuery(postsQuery(search));
  const { hidden } = useBlacklistFilter(query.data?.pages, search.source);

  return (
    <aside
      aria-label={m.rail_label()}
      className="flex flex-col gap-6 py-4"
    >
      <SavedSearches search={search} />
      <BlacklistEditor
        source={search.source}
        hidden={hidden}
      />
    </aside>
  );
}
