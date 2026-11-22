import { categoryLabel, categoryOrder, categoryText, TagChip } from "@/entities/tag";
import type { SourceId, Tag } from "@/shared/api";
import { cn } from "@/shared/lib/cn";

export function TagRail({ source, tags }: { source: SourceId; tags: readonly Tag[] }) {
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
                "mb-1 px-2 font-mono text-[11px] tracking-widest uppercase",
                categoryText[category]
              )}
            >
              {categoryLabel[category]()}
            </h3>
            <ul>
              {inCategory.map((tag) => (
                <li key={tag.name}>
                  <TagChip
                    source={source}
                    tag={tag}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
