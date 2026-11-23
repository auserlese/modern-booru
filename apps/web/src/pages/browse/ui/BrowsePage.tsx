import { useQuery } from "@tanstack/react-query";
import { Outlet } from "react-router";

import { sourcesQuery } from "@/entities/source";
import { m } from "@/shared/i18n";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { AppHeader } from "@/widgets/app-header";
import { PostGrid } from "@/widgets/post-grid";

/** The grid stays mounted while a post's detail route renders over it through the Outlet. */
export function BrowsePage() {
  const search = useBrowseParams();
  const sources = useQuery(sourcesQuery);
  const sourceName =
    sources.data?.items.find((item) => item.id === search.source)?.name ?? "Danbooru";

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />

      <main className="py-4">
        <h1 className="mb-3 text-sm text-muted-foreground">
          {search.q ? m.browse_results_for({ query: search.q }) : m.browse_latest()}
        </h1>
        <PostGrid
          // A new search is a new grid: its own scroll position, its own pages.
          key={`${search.source}:${search.raw}:${search.q}`}
          search={search}
          sourceName={sourceName}
        />
      </main>

      <Outlet />
    </div>
  );
}
