import type { SourceId } from "@unibooru/schemas";
import { z } from "zod";

import { inSeconds, TIME_UNIT } from "../platform/duration";
import type { Baseline } from "./taste-model";
import { DEFAULT_CONFIG, type Rated, weightOf } from "./taste-model";

export const BASELINE_TTL_SECONDS = inSeconds(7, TIME_UNIT.DAY);
/** Context tags the Account gets a baseline for, strongest first. */
export const BASELINE_MAX_TAGS = 24;
/** Baseline searches one background fill makes. Sources rate-limit one budget shared with the reader's own requests. */
export const BASELINE_FILL_MAX = 8;
export const BASELINE_SAMPLE = 100;
/** Shares below this are dropped from the stored shape: they are noise next to a sample of 100. */
const MIN_STORED_SHARE = 0.01;

/** A Baseline as kept in the cache: the share map as a plain record. */
export const storedBaselineSchema = z.object({
  posts: z.number().int().nonnegative(),
  share: z.record(z.string(), z.number()),
});
export type StoredBaseline = z.infer<typeof storedBaselineSchema>;

export const baselineKey = (source: SourceId, safe: boolean, tag: string) =>
  `taste-baseline:${source}:${safe ? "safe" : "all"}:${tag}`;

export function toStored(posts: readonly { tags: readonly { name: string }[] }[]): StoredBaseline {
  const counts = new Map<string, number>();

  for (const post of posts) {
    for (const name of new Set(post.tags.map((tag) => tag.name))) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }

  const share: Record<string, number> = {};

  for (const [name, n] of counts) {
    if (n / posts.length >= MIN_STORED_SHARE) {
      share[name] = n / posts.length;
    }
  }

  return { posts: posts.length, share };
}

export const toBaseline = (stored: StoredBaseline): Baseline => ({
  posts: stored.posts,
  share: new Map(Object.entries(stored.share)),
});

/** The characters and copyrights liked on enough Posts to be contexts, most liked Posts first. */
export function contextTagsOf(rated: readonly Rated[]): string[] {
  const liked = new Map<string, number>();

  for (const post of rated) {
    if (weightOf(post) <= 0) {
      continue;
    }

    for (const tag of new Set(
      post.tags
        .filter((t) => t.category === "character" || t.category === "copyright")
        .map((t) => t.name)
    )) {
      liked.set(tag, (liked.get(tag) ?? 0) + 1);
    }
  }

  return [...liked]
    .filter(([, posts]) => posts >= DEFAULT_CONFIG.contextMinPosts)
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, BASELINE_MAX_TAGS)
    .map(([name]) => name);
}
