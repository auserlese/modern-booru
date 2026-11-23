import { Link } from "react-router";

import type { Post } from "@/shared/api";
import { m } from "@/shared/i18n";
import { formatCompact, formatDuration } from "@/shared/lib/format";
import { type BrowseParams, postHref } from "@/shared/lib/routes";

import { BlurCover } from "./BlurCover";
import { PostMedia } from "./PostMedia";

/** One grid tile. It links to the detail route and tells the router to leave the grid's scroll alone. */
export function PostThumb({
  post,
  search,
  tileWidth,
  visited = false,
  corner,
}: {
  post: Post;
  search: BrowseParams;
  tileWidth: number;
  /** Opened before in this browser: the tile is dimmed until hovered. */
  visited?: boolean;
  /** A button over the tile's top-right corner (the quick heart, or Remove). Use `TileButton`. */
  corner?: React.ReactNode;
}) {
  return (
    <div className="group relative size-full">
      <Link
        to={postHref(post.id, search)}
        state={{ overlay: true }}
        preventScrollReset
        data-visited={visited ? "true" : undefined}
        className="relative block size-full overflow-hidden rounded-lg border bg-muted outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring data-[visited=true]:opacity-45 data-[visited=true]:hover:opacity-100 data-[visited=true]:focus-visible:opacity-100"
      >
        <BlurCover
          term={post.blacklistedBy}
          compact
        >
          <PostMedia
            post={post}
            variant="grid"
            sizes={`${Math.round(tileWidth)}px`}
          />
        </BlurCover>
        {post.kind === "image" ? null : (
          <span className="absolute top-2 left-2 flex items-center gap-1.5 rounded-md bg-background/80 px-1.5 py-0.5 font-mono text-[10px] tracking-wider uppercase backdrop-blur">
            {post.kind === "video" ? m.post_kind_video() : m.post_kind_gif()}
            {post.duration === null ? null : (
              <span
                title={m.post_duration({ time: formatDuration(post.duration) })}
                className="tracking-normal normal-case tabular-nums"
              >
                {formatDuration(post.duration)}
              </span>
            )}
          </span>
        )}
        <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent px-2 pt-6 pb-1.5 font-mono text-xs opacity-0 transition-opacity group-focus-visible:opacity-100 group-hover:opacity-100">
          <span
            title={m.post_score({ score: post.score })}
          >{`↑ ${formatCompact(post.score)}`}</span>
          {post.favCount === null ? null : (
            <span
              title={m.post_favorites({ count: post.favCount })}
            >{`♥ ${formatCompact(post.favCount)}`}</span>
          )}
        </span>
      </Link>
      {corner}
    </div>
  );
}
