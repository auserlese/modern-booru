import { PreviewCard } from "@base-ui/react/preview-card";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";

import type { SourceId, Tag } from "@/shared/api";
import { m } from "@/shared/i18n";
import { formatCount, tagLabel } from "@/shared/lib/format";
import { browseHref } from "@/shared/lib/routes";
import { cn } from "@/shared/lib/cn";

import { tagQuery } from "../api/tag-query";
import { categoryLabel, categoryText } from "../model/category";

function TagCard({
  source,
  tag,
  open,
  action,
}: {
  source: SourceId;
  tag: Tag;
  open: boolean;
  action?: React.ReactNode;
}) {
  // The card shows what the post already told us, then refreshes it from the tag endpoint once opened.
  const { data } = useQuery({
    ...tagQuery(source, tag.name),
    enabled: open,
    initialData: tag.postCount === null ? undefined : tag,
  });
  const current = data ?? tag;

  return (
    <div className="w-64 space-y-1.5 text-sm">
      <p className={cn("text-base font-semibold break-words", categoryText[current.category])}>
        {tagLabel(current.name)}
      </p>
      <p className="text-muted-foreground">{categoryLabel[current.category]()}</p>
      <p className="font-mono text-xs">
        {current.postCount === null
          ? m.tag_loading()
          : m.tag_posts_count({
              count: current.postCount,
              formatted: formatCount(current.postCount),
            })}
      </p>
      <p className="text-xs text-muted-foreground">{m.tag_search_hint()}</p>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

/** A tag as a chip linking into a search, with a hover card of its data. */
export function TagChip({
  source,
  tag,
  cardAction,
}: {
  source: SourceId;
  tag: Tag;
  /** An action shown in the hover card, such as Follow. The caller owns what it does. */
  cardAction?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <PreviewCard.Root
      open={open}
      onOpenChange={setOpen}
    >
      <PreviewCard.Trigger
        render={
          <Link
            to={browseHref({ source, q: tag.name })}
            className={cn(
              "inline-flex max-w-full items-center rounded-xs border bg-card px-2 py-[3px] text-[12.5px] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60",
              categoryText[tag.category]
            )}
          />
        }
      >
        <span className="min-w-0 break-words">{tagLabel(tag.name)}</span>
      </PreviewCard.Trigger>
      <PreviewCard.Portal>
        <PreviewCard.Positioner
          side="left"
          sideOffset={8}
          className="z-[60]"
        >
          <PreviewCard.Popup className="rounded-lg border bg-card p-3 text-card-foreground shadow-xl">
            <TagCard
              source={source}
              tag={tag}
              open={open}
              action={cardAction}
            />
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}
