import { useQuery } from "@tanstack/react-query";
import { Link, Outlet } from "react-router";

import { sourcesQuery } from "@/entities/source";
import { SearchBox } from "@/features/search-box";
import { m } from "@/shared/i18n";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { PostGrid } from "@/widgets/post-grid";

/** The grid stays mounted while a post's detail route renders over it through the Outlet. */
export function BrowsePage() {
  const search = useBrowseParams();
  const sources = useQuery(sourcesQuery);
  const sourceName =
    sources.data?.items.find((item) => item.id === search.source)?.name ?? "Danbooru";

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <header className="sticky top-0 z-30 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-background/90 px-4 py-3 backdrop-blur">
        <Link
          to="/"
          className="font-mono text-sm font-semibold tracking-widest text-primary uppercase"
        >
          {m.app_name()}
        </Link>
        <SearchBox />
        <span
          className="rounded-md border px-2 py-1 font-mono text-xs text-muted-foreground"
          title={m.browse_source_label()}
        >
          {sourceName}
        </span>
      </header>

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
