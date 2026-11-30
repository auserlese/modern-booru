import { useQueries, useQueryClient } from "@tanstack/react-query";

import { PostThumb, postsQuery } from "~/entities/post";
import { categoryText } from "~/entities/tag";
import type { PostCard, SourceId, TasteTag } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { tagLabel } from "~/shared/lib/format";
import { postHref } from "~/shared/lib/routes";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

const PREVIEW_TAGS = 3;
const PREVIEW_POSTS = 10;
const TILE_WIDTH = 104;

/** Takes one Post from each tag in turn, so every tag shows up before any tag shows twice. */
function interleave(groups: readonly { tag: TasteTag; posts: readonly PostCard[] }[]) {
  const seen = new Set<string>();
  const picked: { tag: TasteTag; post: PostCard }[] = [];
  const longest = Math.max(0, ...groups.map((group) => group.posts.length));

  for (let index = 0; index < longest && picked.length < PREVIEW_POSTS; index += 1) {
    for (const group of groups) {
      const post = group.posts[index];

      if (post && !seen.has(post.id) && picked.length < PREVIEW_POSTS) {
        seen.add(post.id);
        picked.push({ tag: group.tag, post });
      }
    }
  }

  return picked;
}

/**
 * A first look at what For You would bring, from the strongest tags still switched on: real Posts from the Source,
 * each marked with the tag that found it. Turning a tag off takes its Posts out right away.
 */
export function TastePreview({ source, tags }: { source: SourceId; tags: readonly TasteTag[] }) {
  const client = useQueryClient();
  const shown = tags.slice(0, PREVIEW_TAGS);
  const results = useQueries({
    queries: shown.map((tag) => ({
      queryKey: ["history-preview", source, tag.name],
      // Shares the browse grid's cache, so opening the tag afterwards shows the same Posts at once.
      queryFn: async () =>
        (await client.fetchInfiniteQuery(postsQuery({ source, q: tag.name, raw: false }))).pages[0]
          ?.items ?? [],
    })),
  });
  const loading = results.some((result) => result.isPending);
  const picked = interleave(
    shown.map((tag, index) => ({ tag, posts: results[index]?.data ?? [] }))
  );

  if (shown.length === 0 || (!loading && picked.length === 0)) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[11px] tracking-[0.08em] text-subtle uppercase">
        {m.history_preview_title()}
      </h3>
      <ul className="grid grid-cols-3 gap-1 sm:grid-cols-5">
        {loading
          ? Array.from({ length: PREVIEW_POSTS }, (_, index) => (
              <li
                key={index}
                className="aspect-square"
              >
                <Skeleton className="size-full rounded-sm" />
              </li>
            ))
          : picked.map(({ tag, post }) => (
              <li
                key={post.id}
                className="relative aspect-square min-w-0"
              >
                <PostThumb
                  post={post}
                  to={postHref(post.id, { source })}
                  tileWidth={TILE_WIDTH}
                  corner={
                    <span
                      className={cn(
                        "pointer-events-none absolute bottom-1 left-1 max-w-[calc(100%-2rem)] truncate rounded-full bg-background/85 px-1.5 py-px font-mono text-[10px] backdrop-blur",
                        categoryText[tag.category]
                      )}
                    >
                      {tagLabel(tag.name)}
                    </span>
                  }
                />
              </li>
            ))}
      </ul>
    </div>
  );
}
