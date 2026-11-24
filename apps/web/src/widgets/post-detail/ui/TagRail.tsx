import { tagTarget } from "@/entities/follow";
import { categoryDot, categoryOrder, TagChip } from "@/entities/tag";
import { FollowButton } from "@/features/follow-button";
import type { SourceId, Tag, TagCategory } from "@/shared/api";
import { m } from "@/shared/i18n";
import { SectionHead } from "@/shared/ui/components/SectionHead";

const groupTitle: Record<TagCategory, () => string> = {
  artist: m.detail_group_artist,
  character: m.detail_group_character,
  copyright: m.detail_group_copyright,
  general: m.detail_group_general,
  meta: m.detail_group_meta,
};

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
  const followOf = (tag: Tag, variant?: "ctx") => (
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
                    cardAction={followOf(tag)}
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
