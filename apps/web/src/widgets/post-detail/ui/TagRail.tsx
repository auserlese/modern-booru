import { tagTerm } from "@unibooru/query";
import { LuBan } from "react-icons/lu";
import { useAccount } from "~/entities/account";
import { tagTarget } from "~/entities/follow";
import { categoryDot, categoryOrder, TagChip, tagCardButton, tagCardDanger } from "~/entities/tag";
import { useBlacklist } from "~/features/blacklist";
import { FollowButton } from "~/features/follow-button";
import { queryProperties, useCapture } from "~/shared/analytics";
import type { SourceId, Tag, TagCategory } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { SectionHead } from "~/shared/ui/components/SectionHead";
import { Tip } from "~/shared/ui/components/Tip";
import { Button } from "~/shared/ui/primitives/button";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

const groupTitle: Record<TagCategory, () => string> = {
  artist: m.detail_group_artist,
  character: m.detail_group_character,
  copyright: m.detail_group_copyright,
  general: m.detail_group_general,
  meta: m.detail_group_meta,
};

/** Blacklists or un-blacklists one tag, for the Source of the post it is shown on. */
function BlacklistTagButton({ source, tag }: { source: SourceId; tag: Tag }) {
  const blacklist = useBlacklist();
  const term = tag.name.toLowerCase();
  const { account } = useAccount();
  const row = blacklist.rows.find((candidate) => candidate.term === term);

  const label = row ? m.tag_card_blacklisted() : m.tag_card_blacklist();

  return (
    <Tip
      label={account ? label : m.tag_card_blacklist_login()}
      align="center"
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={account ? row !== undefined : undefined}
        aria-disabled={account === null}
        aria-label={label}
        onClick={() => {
          if (!account) {
            return;
          }

          void (row ? blacklist.remove(row) : blacklist.add(tag.name, source)).catch(
            () => undefined
          );
        }}
        className={cn(tagCardButton, tagCardDanger)}
      >
        <LuBan />
      </Button>
    </Tip>
  );
}

/**
 * The tags of a Post in one group per category. A lone artist is followed from the group's head; every tag has
 * Follow in its hover card.
 */
export function TagRail({
  source,
  sourceName,
  tags,
}: {
  source: SourceId;
  sourceName: string;
  tags: readonly Tag[];
}) {
  const capture = useCapture();
  const followOf = (tag: Tag, variant?: "ctx" | "card") => (
    <FollowButton
      target={tagTarget(source, tag.name)}
      sourceName={sourceName}
      variant={variant}
    />
  );

  return (
    <>
      {categoryOrder.map((category) => {
        const inCategory = tags.filter((tag) => tag.category === category);
        const [only] = inCategory;

        if (!only) {
          return null;
        }

        return (
          <section key={category}>
            <SectionHead
              title={groupTitle[category]()}
              dot={categoryDot[category]}
              aside={
                category === "artist" && inCategory.length === 1
                  ? followOf(only, "ctx")
                  : inCategory.length
              }
            />
            <ul className="flex flex-wrap gap-1">
              {inCategory.map((tag) => (
                <li
                  key={tag.name}
                  className="max-w-full"
                >
                  <TagChip
                    source={source}
                    tag={tag}
                    onSelect={() => {
                      capture("search:tag_click", {
                        source_id: source,
                        from: "tag_rail",
                        tag_category: tag.category,
                        action: "open",
                      });
                      capture("search:query_submit", {
                        ...queryProperties({ terms: [tagTerm(tag.name, "and")] }),
                        source_id: source,
                        search_mode: "tag",
                        input_method: "tag_rail",
                      });
                    }}
                    cardActions={
                      <>
                        {followOf(tag, "card")}
                        <BlacklistTagButton
                          source={source}
                          tag={tag}
                        />
                      </>
                    }
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** How many rows of chips each group is drawn with: a typical Post's rail, tall enough that what follows stays below the fold. */
const skeletonRows: Record<TagCategory, number> = {
  artist: 1,
  character: 1,
  copyright: 1,
  general: 10,
  meta: 1,
};
const skeletonChipWidths = ["w-16", "w-24", "w-20", "w-28", "w-14", "w-24"];

/**
 * The rail before the Post's tags are here: every group with its real heading and rows of chips at the chips' own
 * height, so the answer fills the place instead of pushing what is below it down.
 */
export function TagRailSkeleton() {
  return (
    <div
      role="status"
      aria-label={m.detail_loading()}
      className="contents"
    >
      {categoryOrder.map((category) => (
        <section
          key={category}
          aria-hidden
        >
          <SectionHead
            title={groupTitle[category]()}
            dot={categoryDot[category]}
          />
          <ul className="flex flex-wrap gap-1">
            {Array.from({ length: skeletonRows[category] * 3 }, (_, index) => (
              <li key={index}>
                <Skeleton
                  className={cn(
                    "h-6 rounded-xs",
                    skeletonChipWidths[index % skeletonChipWidths.length]
                  )}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
