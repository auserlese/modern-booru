import { PreviewCard } from "@base-ui/react/preview-card";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import type { SourceId, Tag } from "@/shared/api";
import { m } from "@/shared/i18n";
import { formatCount, tagLabel } from "@/shared/lib/format";
import { browseHref } from "@/shared/lib/routes";
import { MinusIcon, SearchIcon } from "@/shared/ui/components/icons";
import { tip, tipCenter } from "@/shared/ui/components/tip";
import { cn } from "@/shared/lib/cn";

import { tagQuery } from "../api/tag-query";
import { categoryDot, categoryLabel, categoryText } from "../model/category";
import { AppLink } from "@/shared/ui/components/app-link";

/** The equal-width bordered icon buttons of the hover card's action row; their label is a tooltip. */
export const tagCardButton = `${tip} ${tipCenter} flex w-full min-w-0 flex-1 items-center justify-center rounded-xs border bg-card px-1.5 py-[5px] text-[11px] text-muted-foreground outline-none hover:border-border-strong hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-primary`;

/** The danger tone of the card's Blacklist button. */
export const tagCardDanger =
  "text-destructive hover:text-destructive aria-pressed:border-destructive/50 aria-pressed:bg-destructive/10 aria-pressed:text-destructive";

function TagCard({
  source,
  tag,
  open,
  actions,
}: {
  source: SourceId;
  tag: Tag;
  open: boolean;
  actions?: React.ReactNode;
}) {
  // The card shows what the post already told us, then refreshes it from the tag endpoint once opened.
  const { data } = useQuery({
    ...tagQuery(source, tag.name),
    enabled: open,
    initialData: tag.postCount === null ? undefined : tag,
  });
  const current = data ?? tag;

  return (
    <div className="w-[300px] text-[12.5px]">
      <div className="flex items-center gap-[7px]">
        <span
          aria-hidden
          className={cn("size-[7px] shrink-0 rounded-full", categoryDot[current.category])}
        />
        <span className="min-w-0 font-semibold break-words text-foreground">
          {tagLabel(current.name)}
        </span>
        <span className="text-[9.5px] tracking-[0.08em] text-subtle uppercase">
          {categoryLabel[current.category]()}
        </span>
        <span
          className="ml-auto font-mono text-[11px] text-muted-foreground"
          title={
            current.postCount === null
              ? undefined
              : m.tag_posts_count({
                  count: current.postCount,
                  formatted: formatCount(current.postCount),
                })
          }
        >
          {current.postCount === null ? m.tag_loading() : formatCount(current.postCount)}
        </span>
      </div>
      <div className="mt-[11px] flex gap-1">
        <AppLink
          to={browseHref({ source, q: current.name })}
          className={tagCardButton}
          aria-label={m.tag_card_search()}
          data-tip={m.tag_card_search()}
        >
          <SearchIcon />
        </AppLink>
        <AppLink
          to={browseHref({ source, q: `-${current.name}` })}
          className={tagCardButton}
          aria-label={m.tag_card_exclude()}
          data-tip={m.tag_card_exclude()}
        >
          <MinusIcon />
        </AppLink>
        {actions}
      </div>
    </div>
  );
}

/** A tag as a chip linking into a search, with a hover card of its data. */
export function TagChip({
  source,
  tag,
  cardActions,
}: {
  source: SourceId;
  tag: Tag;
  /** Buttons added to the hover card's action row, such as Follow. Style them with `tagCardButton`; the caller owns what they do. */
  cardActions?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <PreviewCard.Root
      open={open}
      onOpenChange={setOpen}
    >
      <PreviewCard.Trigger
        render={
          <AppLink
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
          <PreviewCard.Popup className="rounded-[4px] border border-border-strong bg-card/97 px-[13px] py-3 text-card-foreground shadow-[0_14px_50px_rgba(0,0,0,0.6)] backdrop-blur-[16px]">
            <TagCard
              source={source}
              tag={tag}
              open={open}
              actions={cardActions}
            />
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}
