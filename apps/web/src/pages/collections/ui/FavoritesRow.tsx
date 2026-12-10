import { LuChevronRight, LuHeart } from "react-icons/lu";

import { ratingAttribute } from "~/shared/analytics";
import type { Collection } from "~/shared/api";
import { m } from "~/shared/i18n";
import { formatAgo } from "~/shared/lib/format";
import { AppLink } from "~/shared/ui/components/app-link";

/** Favorites sits above the rest: it is the one that also pushes to the Sources, so it says so. */
export function FavoritesRow({ collection }: { collection: Collection }) {
  const covers = collection.covers.slice(0, 4);

  return (
    <AppLink
      to="/collections/favorites"
      className="group flex items-center gap-4 rounded-lg border bg-card p-3 outline-none hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        aria-hidden
        className="grid h-16 w-28 shrink-0 grid-cols-4 gap-0.5 overflow-hidden rounded-md bg-muted max-[480px]:w-20 max-[480px]:grid-cols-2 max-[480px]:grid-rows-2 max-[480px]:h-14"
      >
        {covers.length === 0 ? (
          <span className="col-span-4 flex items-center justify-center text-primary max-[480px]:col-span-2 max-[480px]:row-span-2">
            <LuHeart size={22} />
          </span>
        ) : (
          covers.map((cover) => (
            <img
              key={cover.url}
              src={cover.url}
              alt=""
              loading="lazy"
              {...ratingAttribute(null)}
              className="size-full object-cover"
            />
          ))
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-3">
          <span className="text-base font-medium">{m.collection_favorites()}</span>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {m.collection_count({ count: collection.itemCount })}
          </span>
        </span>
        <span className="text-sm text-muted-foreground">
          {collection.lastAddedAt === null
            ? m.collections_favorites_empty()
            : m.collections_favorites_note({ when: formatAgo(collection.lastAddedAt) })}
        </span>
      </span>
      <LuChevronRight
        aria-hidden
        className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
      />
    </AppLink>
  );
}
