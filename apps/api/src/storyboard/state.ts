import type { SourceId } from "@unibooru/schemas";

import type { SourcePost } from "../sources/adapter";
import type { StoryboardLayout } from "./layout";

/** What the queue knows of one sprite's build. A finished build leaves no job behind: its manifest says it. */
export type BuildState = "none" | "queued" | "failed";

/** Everything a build needs, so the worker never resolves the Post again. */
export type BuildRequest = { source: SourceId; url: string; key: string };

/** Which sprite a Post can have, or why it cannot have one. */
export type StoryboardTarget = { kind: "unavailable" } | { kind: "video"; build: BuildRequest };

export type StoryboardState =
  | { kind: "ready"; key: string; layout: StoryboardLayout }
  | { kind: "pending" }
  | { kind: "unavailable" }
  | { kind: "missing" };

/** The bucket key of a Post's sprite. The file size is in it, so a Source that replaces the file gets a new sprite. */
export function spriteKey(source: SourceId, sourceId: string, size: number): string {
  return `storyboards/v1/${source}/${sourceId.replaceAll(/[^\w.-]/g, "_")}-${size}.jpg`;
}

export function manifestKey(key: string): string {
  return key.replace(/\.jpg$/, ".json");
}

type VideoPost = Pick<SourcePost, "source" | "sourceId"> & {
  media: Pick<SourcePost["media"], "video">;
};

export function storyboardTarget(
  enabled: boolean,
  post: VideoPost,
  maxBytes: number
): StoryboardTarget {
  const { video } = post.media;

  if (!enabled || !video || video.size > maxBytes) {
    return { kind: "unavailable" };
  }

  return {
    kind: "video",
    build: {
      source: post.source,
      url: video.url,
      key: spriteKey(post.source, post.sourceId, video.size),
    },
  };
}

/** A manifest wins over any job; a failed build stays unavailable until the queue forgets it. */
export function storyboardState(
  key: string,
  layout: StoryboardLayout | null,
  build: BuildState
): StoryboardState {
  if (layout) {
    return { kind: "ready", key, layout };
  }

  const byBuild: Record<BuildState, StoryboardState> = {
    queued: { kind: "pending" },
    failed: { kind: "unavailable" },
    none: { kind: "missing" },
  };

  return byBuild[build];
}
