import { Link } from "react-router";

import type { Post } from "@/shared/api";
import { m } from "@/shared/i18n";
import { formatCompact } from "@/shared/lib/format";
import { type BrowseParams, postHref } from "@/shared/lib/routes";

import { fallbackOf, srcSetOf } from "../model/srcset";

/** One grid tile. It links to the detail route and tells the router to leave the grid's scroll alone. */
export function PostThumb({
  post,
  search,
  tileWidth,
}: {
  post: Post;
  search: BrowseParams;
  tileWidth: number;
}) {
  const fallback = fallbackOf(post.renditions.thumb);

  return (
    <Link
      to={postHref(post.id, search)}
      state={{ overlay: true }}
      preventScrollReset
      className="group relative block size-full overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <img
        src={fallback.url}
        srcSet={srcSetOf(post.renditions.thumb)}
        sizes={`${Math.round(tileWidth)}px`}
        width={fallback.width}
        height={fallback.height}
        alt={m.post_alt({ id: post.sourceId })}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
      {post.kind === "image" ? null : (
        <span className="absolute top-2 left-2 rounded-md bg-background/80 px-1.5 py-0.5 font-mono text-[10px] tracking-wider uppercase backdrop-blur">
          {post.kind === "video" ? m.post_kind_video() : m.post_kind_gif()}
        </span>
      )}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent px-2 pt-6 pb-1.5 font-mono text-xs opacity-0 transition-opacity group-focus-visible:opacity-100 group-hover:opacity-100">
        <span title={m.post_score({ score: post.score })}>{`↑ ${formatCompact(post.score)}`}</span>
        {post.favCount === null ? null : (
          <span
            title={m.post_favorites({ count: post.favCount })}
          >{`♥ ${formatCompact(post.favCount)}`}</span>
        )}
      </span>
    </Link>
  );
}
