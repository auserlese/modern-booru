import { blacklistedBy, compileBlacklist } from "@unibooru/query";

import type { PostTile, SourceId } from "~/shared/api";
import type { LocalBlacklistEntry } from "~/shared/storage";

export type BlacklistMode = "blur" | "hide" | "show";

/** What a Blacklist entry can match on. */
type Matchable = Pick<PostTile, "sourceId" | "tagNames" | "score" | "favCount" | "width" | "height" | "rating" | "blacklistedBy">;

/**
 * What the API does for an Account, done in the browser for a visitor: the entries that apply to this
 * Source mark a Post (blur) or drop it (hide). The count is what hide removed.
 */
export function applyLocalBlacklist<TPost extends Matchable>(
  posts: readonly TPost[],
  entries: readonly LocalBlacklistEntry[],
  source: SourceId,
  mode: BlacklistMode
): { posts: TPost[]; hidden: number } {
  const compiled = compileBlacklist(
    entries
      .filter((entry) => entry.source === null || entry.source === source)
      .map((entry) => entry.term)
  );

  if (mode === "show" || compiled.length === 0) {
    return { posts: [...posts], hidden: 0 };
  }

  const kept: TPost[] = [];
  let hidden = 0;

  for (const post of posts) {
    const mark = blacklistedBy(compiled, {
      id: Number(post.sourceId),
      tags: post.tagNames ?? [],
      score: post.score,
      favs: post.favCount,
      width: post.width,
      height: post.height,
      rating: post.rating,
    });

    if (mark && mode === "hide") {
      hidden += 1;
    } else {
      kept.push(mark ? { ...post, blacklistedBy: mark } : post);
    }
  }

  return { posts: kept, hidden };
}
