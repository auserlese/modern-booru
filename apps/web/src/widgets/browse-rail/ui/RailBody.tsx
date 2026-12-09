import { BlacklistEditor } from "~/features/blacklist";
import { SavedSearches } from "~/features/saved-searches";
import type { BrowseParams } from "~/shared/lib/routes";

import { TagFacets } from "./TagFacets";

/** What the rail holds: the Account's saved searches and Blacklist, then, on a wide screen, the tags on screen. */
export default function RailBody({ search }: { search: BrowseParams }) {
  return (
    <>
      <SavedSearches search={search} />
      <BlacklistEditor source={search.source} />
      {search.raw ? null : (
        <div className="max-lg:hidden">
          <TagFacets search={search} />
        </div>
      )}
    </>
  );
}
