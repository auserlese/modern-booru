import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LuMinus } from "react-icons/lu";

import type { SourceId, Tag } from "~/shared/api";
import { m } from "~/shared/i18n";
import { formatCount, tagLabel } from "~/shared/lib/format";
import { browseHref } from "~/shared/lib/routes";
import { cn } from "~/shared/lib/cn";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "~/shared/ui/primitives/hover-card";

import { tagQuery } from "../api/tag-query";
import { categoryDot, categoryLabel, categoryText } from "../model/category";
import { AppLink } from "~/shared/ui/components/app-link";
import { Tip } from "~/shared/ui/components/Tip";
import { buttonVariants } from "~/shared/ui/primitives/button";
import { ButtonGroup } from "~/shared/ui/primitives/button-group";

/** The equal-width bordered icon buttons of the hover card's action row; their label is a tooltip. */
export const tagCardButton =
  "min-w-0 flex-1 text-[11px] text-muted-foreground hover:text-foreground aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-primary";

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
    <div className="w-[240px] text-[12.5px]">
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
      <ButtonGroup className="mt-[11px] w-full">
        <Tip
          label={m.tag_card_exclude()}
          align="center"
        >
          <AppLink
            to={browseHref({ source, q: `-${current.name}` })}
            data-slot="button"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), tagCardButton)}
            aria-label={m.tag_card_exclude()}
          >
            <LuMinus />
          </AppLink>
        </Tip>
        {actions}
      </ButtonGroup>
    </div>
  );
}

/** A tag as a chip linking into a search, with a hover card of its data. */
export function TagChip({
  source,
  tag,
  cardActions,
  onSelect,
}: {
  source: SourceId;
  tag: Tag;
  /** Called when the chip is followed into its search. */
  onSelect?: () => void;
  /** Buttons added to the hover card's action row, such as Follow. Make them outline `Button`s with `tagCardButton`; the caller owns what they do. */
  cardActions?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <HoverCard
      open={open}
      onOpenChange={setOpen}
    >
      <HoverCardTrigger
        render={
          <AppLink
            to={browseHref({ source, q: tag.name })}
            onClick={onSelect}
            className={cn(
              "inline-flex max-w-full items-center rounded-xs border bg-card px-2 py-[3px] text-[12.5px] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60",
              categoryText[tag.category]
            )}
          />
        }
      >
        <span className="min-w-0 break-words">{tagLabel(tag.name)}</span>
      </HoverCardTrigger>
      <HoverCardContent
        side="left"
        sideOffset={8}
        className="w-auto px-[13px] py-3"
      >
        <TagCard
          source={source}
          tag={tag}
          open={open}
          actions={cardActions}
        />
      </HoverCardContent>
    </HoverCard>
  );
}
