import { LuX } from "react-icons/lu";

import { GridMedia, PostThumb, TileButton } from "~/entities/post";
import { SyncBadge } from "~/entities/post-action";
import type { CollectionItem } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { collectionPostHref } from "~/shared/lib/routes";

export type ItemSelection = { selected: boolean; onToggle: (event: React.MouseEvent) => void };

/** One item of a Collection: a Post that opens in the viewer, or, once the Source has dropped it, a tombstone. */
export function Item({
  item,
  collectionId,
  sourceName,
  onRemove,
  selection,
}: {
  item: CollectionItem;
  collectionId: string;
  sourceName: string;
  onRemove: () => void;
  /** Present while selecting: the tile is picked instead of opened or removed. */
  selection?: ItemSelection;
}) {
  const remove = selection ? null : (
    <TileButton
      label={m.collection_remove_item()}
      onClick={onRemove}
    >
      <LuX size={16} />
    </TileButton>
  );

  if (item.status === "live") {
    return (
      <PostThumb
        post={item.post}
        search={{ source: item.post.source, q: "", raw: false }}
        to={collectionPostHref(collectionId, item.post.id)}
        tileWidth={240}
        selection={selection}
        corner={
          <>
            {remove}
            <SyncBadge
              sync={item.sync}
              source={sourceName}
              postId={item.postId}
              label={m.capability_favorite()}
              className="absolute bottom-2 left-2 rounded-full bg-background/85 backdrop-blur"
            />
          </>
        }
      />
    );
  }

  const body = (
    <>
      <div className="size-full opacity-40 grayscale">
        <GridMedia
          post={item.post}
          sizes="240px"
        />
      </div>
      <span className="absolute inset-x-0 bottom-0 bg-background/85 px-2 py-1.5 text-center font-mono text-xs">
        {m.collection_gone({ source: sourceName })}
      </span>
    </>
  );

  // A tombstone has no Post to open, but it can still be picked, to be moved or dropped from the list.
  return selection ? (
    <button
      type="button"
      role="checkbox"
      aria-checked={selection.selected}
      data-testid="tombstone"
      title={m.collection_gone_hint()}
      onClick={selection.onToggle}
      className={cn(
        "relative block size-full overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selection.selected && "border-primary ring-2 ring-primary"
      )}
    >
      {body}
    </button>
  ) : (
    <div
      data-testid="tombstone"
      title={m.collection_gone_hint()}
      className="group relative size-full overflow-hidden rounded-lg border bg-muted"
    >
      {body}
      {remove}
    </div>
  );
}
