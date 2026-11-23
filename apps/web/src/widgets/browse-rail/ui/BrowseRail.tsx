import { BlacklistEditor } from "@/features/blacklist";
import { SavedSearches } from "@/features/saved-searches";
import { m } from "@/shared/i18n";
import type { BrowseParams } from "@/shared/lib/routes";

/** The sidebar of the browse page: the Account's saved searches and its Blacklist, for the Source on screen. */
export function BrowseRail({ search }: { search: BrowseParams }) {
  return (
    <aside
      aria-label={m.rail_label()}
      className="flex flex-col gap-5 border-b bg-background px-4 pt-4 pb-6 text-[13px] lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:overflow-y-auto lg:border-r lg:border-b-0 lg:pr-3.5 lg:pb-10 lg:pl-4"
    >
      <SavedSearches search={search} />
      <BlacklistEditor source={search.source} />
    </aside>
  );
}
