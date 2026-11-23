import { tagTarget } from "@/entities/follow";
import { categoryLabel, categoryOrder, categoryText, TagChip } from "@/entities/tag";
import type { SourceId, Tag } from "@/shared/api";
import { FollowButton } from "@/features/follow-button";
import { cn } from "@/shared/lib/cn";

export function TagRail({
  source,
  sourceName,
  tags,
}: {
  source: SourceId;
  sourceName: string;
  tags: readonly Tag[];
}) {
  const followOf = (tag: Tag) => (
    <FollowButton
      target={tagTarget(source, tag.name)}
      sourceName={sourceName}
    />
  );

  return (
    <div className="space-y-4">
      {categoryOrder.map((category) => {
        const inCategory = tags.filter((tag) => tag.category === category);

        if (inCategory.length === 0) {
          return null;
        }

        return (
          <section key={category}>
            <h3
              className={cn(
                "mb-1 px-2 font-mono text-[10.5px] tracking-[0.12em] uppercase",
                categoryText[category]
              )}
            >
              {categoryLabel[category]()}
            </h3>
            <ul>
              {inCategory.map((tag) => (
                <li
                  key={tag.name}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <TagChip
                      source={source}
                      tag={tag}
                      cardAction={followOf(tag)}
                    />
                  </div>
                  {category === "artist" ? followOf(tag) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
