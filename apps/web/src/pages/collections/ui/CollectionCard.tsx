import { LuBookmark } from "react-icons/lu";

import { ratingAttribute } from "~/shared/analytics";
import type { Collection } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatAgo } from "~/shared/lib/format";
import { AppLink } from "~/shared/ui/components/app-link";

import { collectionHref, collectionTitle } from "../model/collection-title";

/** Up to four covers in a 2x2 mosaic; fewer than four leave their cells to the empty tone. */
export function Cover({ collection, className }: { collection: Collection; className?: string }) {
  const covers = collection.covers.slice(0, 4);

  return (
    <div
      className={cn(
        "grid aspect-[4/3] grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-lg bg-muted",
        covers.length === 1 && "grid-cols-1 grid-rows-1",
        className
      )}
    >
      {covers.length === 0 ? (
        <span
          aria-hidden
          className="col-span-2 row-span-2 flex items-center justify-center text-muted-foreground/60"
        >
          <LuBookmark size={28} />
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
    </div>
  );
}

/** One Collection on the list: the cover, the name and count, and where its posts come from and how fresh it is. */
export function CollectionCard({
  collection,
  sourceNames,
}: {
  collection: Collection;
  sourceNames: (id: string) => string;
}) {
  const origin = collection.sources.map(sourceNames).join(" · ");

  return (
    <AppLink
      to={collectionHref(collection)}
      className="group flex flex-col gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Cover
        collection={collection}
        className="ring-1 ring-foreground/5 transition-[box-shadow] group-hover:ring-foreground/20"
      />
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm font-medium">{collectionTitle(collection)}</span>
        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
          {m.collection_count({ count: collection.itemCount })}
        </span>
      </span>
      <span className="-mt-1.5 truncate text-xs text-muted-foreground">
        {collection.lastAddedAt === null
          ? m.collections_card_empty()
          : [origin, m.collections_card_updated({ when: formatAgo(collection.lastAddedAt) })]
              .filter(Boolean)
              .join(" · ")}
      </span>
    </AppLink>
  );
}
