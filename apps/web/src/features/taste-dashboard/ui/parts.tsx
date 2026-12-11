import { KindMark, PostImage } from "~/entities/post";
import { categoryDot, categoryLabel, categoryText } from "~/entities/tag";
import type { PostCard, SourceId, TasteAffinity, TasteGroup, TasteProfile } from "~/shared/api";

import { GROUPS } from "./taste-view";
import { cn } from "~/shared/lib/cn";
import { tagLabel } from "~/shared/lib/format";
import { browseHref } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";

const MIN_BAR = 0.08;

/** A tag as a link to its search, colored by category. */
export function TagLink({
  tag,
  source,
  label,
  className,
}: {
  tag: Pick<TasteAffinity, "name" | "category">;
  source: SourceId;
  /** The text, when it is not the tag's own label. */
  label?: string;
  className?: string;
}) {
  return (
    <AppLink
      to={browseHref({ source, q: tag.name })}
      className={cn(
        "rounded-xs outline-none hover:underline focus-visible:underline focus-visible:ring-3 focus-visible:ring-ring/50",
        categoryText[tag.category],
        className
      )}
    >
      {label ?? tagLabel(tag.name)}
    </AppLink>
  );
}

/** A bar that grows in once, from the left, and holds. */
export function Bar({
  value,
  category,
  className,
}: {
  value: number;
  category: TasteGroup;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("block h-1 overflow-hidden rounded-full bg-muted", className)}
    >
      <span
        className={cn(
          "block h-full rounded-full transition-[width] duration-700 ease-(--ease-out-expo) starting:w-0 motion-reduce:transition-none",
          categoryDot[category]
        )}
        style={{ width: `${Math.max(MIN_BAR, Math.min(1, value)) * 100}%` }}
      />
    </span>
  );
}

/** The mix of what the liking is made of, as one strip split by category with its legend. */
export function MixStrip({ mix, className }: { mix: TasteProfile["mix"]; className?: string }) {
  const parts = GROUPS.flatMap((group) =>
    mix[group.key] > 0 ? [{ key: group.key, share: mix[group.key] }] : []
  );

  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      <div
        role="img"
        aria-label={parts
          .map((part) => `${categoryLabel[part.key]()} ${Math.round(part.share * 100)}%`)
          .join(", ")}
        className="flex h-2 gap-0.5 overflow-hidden rounded-full"
      >
        {parts.map((part) => (
          <span
            key={part.key}
            className={cn(
              "block h-full first:rounded-l-full last:rounded-r-full",
              categoryDot[part.key]
            )}
            style={{ flexGrow: part.share }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {parts.map((part) => (
          <li
            key={part.key}
            className="flex items-center gap-1.5"
          >
            <span
              aria-hidden
              className={cn("size-1.5 rounded-full", categoryDot[part.key])}
            />
            {categoryLabel[part.key]()}
            <span className="font-mono text-subtle tabular-nums">
              {Math.round(part.share * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A Favorite's still, filling its box. It is decoration for a name beside it, so it carries no text of its own. */
export function CoverImage({
  post,
  sizes,
  className,
  mark,
}: {
  post: PostCard;
  sizes: string;
  className?: string;
  /** Marks a video or gif: `badge` with its length, `icon` bare for small stills. Without it, no mark. */
  mark?: "badge" | "icon";
}) {
  return (
    <span className="relative block size-full">
      <PostImage
        postId={post.id}
        source={post.source}
        alt=""
        renditions={post.renditions.thumb}
        rating={post.rating}
        sizes={sizes}
        className={cn("size-full", className)}
        imgClassName="size-full object-cover"
      />
      {mark ? (
        <KindMark
          post={post}
          compact={mark === "icon"}
        />
      ) : null}
    </span>
  );
}
