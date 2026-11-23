import { useState } from "react";
import { Link, useNavigate } from "react-router";

import type { Post } from "@/shared/api";
import { m } from "@/shared/i18n";
import { formatCompact, formatDuration, tagLabel } from "@/shared/lib/format";
import { canMorph, withMorph } from "@/shared/lib/morph";
import { type BrowseParams, postHref } from "@/shared/lib/routes";

import { BlurCover } from "./BlurCover";
import { PostMedia } from "./PostMedia";

/** One grid tile. It links to the detail route and tells the router to leave the grid's scroll alone. */
export function PostThumb({
  post,
  search,
  tileWidth,
  visited = false,
  isNew = false,
  onOpen,
  corner,
  animateGifs = false,
  replace = false,
  to,
}: {
  post: Post;
  search: BrowseParams;
  tileWidth: number;
  /** Opened before in this browser: the tile is dimmed until hovered. */
  visited?: boolean;
  /** Appeared in a feed since the viewer last looked: marked with a badge. */
  isNew?: boolean;
  /** The tile was clicked to open the Post. */
  onOpen?: () => void;
  /** A button over the tile's top-right corner (the quick heart, or Remove). Use `TileButton`. */
  corner?: React.ReactNode;
  /** The Preference that lets a gif tile move under a mouse pointer. */
  animateGifs?: boolean;
  /** Opening replaces the current history entry, so a tile inside the detail view does not stack Back steps. */
  replace?: boolean;
  /** Where the tile opens, when not the browse route (a Collection has its own). */
  to?: string;
}) {
  const [hovered, setHovered] = useState(false);
  const navigate = useNavigate();
  const href = to ?? postHref(post.id, search);
  const artist = post.tags.find((tag) => tag.category === "artist")?.name;
  const character = post.tags.find((tag) => tag.category === "character")?.name;

  return (
    <div
      className="group relative size-full"
      data-post-id={post.id}
    >
      <Link
        to={href}
        state={{ overlay: true }}
        replace={replace}
        preventScrollReset
        onClick={(event) => {
          onOpen?.();

          const plain =
            event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

          // A detail already open (a similar or more-from tile) holds the morph name itself, and a second one in
          // the old state makes the browser drop the transition and log a duplicate name.
          const detailOpen = document.querySelector("[data-morph-image]") !== null;

          if (!plain || !canMorph() || detailOpen) {
            return;
          }

          // The thumbnail grows into the detail image; without the API the link navigates as usual.
          event.preventDefault();
          withMorph({
            from: event.currentTarget.querySelector<HTMLElement>("picture > img"),
            update: () => {
              void navigate(href, { state: { overlay: true }, preventScrollReset: true, replace });
            },
            settled: () => document.querySelector("[data-morph-image]") !== null,
          });
        }}
        data-visited={visited ? "true" : undefined}
        onPointerEnter={(event) => setHovered(animateGifs && event.pointerType === "mouse")}
        onPointerLeave={() => setHovered(false)}
        className="relative block size-full overflow-hidden rounded-[6px] border bg-muted outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring data-[visited=true]:opacity-45 data-[visited=true]:hover:opacity-100 data-[visited=true]:focus-visible:opacity-100"
      >
        <BlurCover
          term={post.blacklistedBy}
          compact
        >
          <PostMedia
            post={post}
            variant="grid"
            sizes={`${Math.round(tileWidth)}px`}
            animate={hovered}
          />
        </BlurCover>
        {post.kind === "image" && !isNew ? null : (
          <span className="absolute top-2 left-2 flex items-center gap-1">
            {isNew ? (
              <span
                data-testid="new-badge"
                className="rounded-xs bg-primary px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-primary-foreground uppercase"
              >
                {m.following_new_badge()}
              </span>
            ) : null}
            {post.kind === "image" ? null : (
              <span className="flex items-center gap-1.5 rounded-xs bg-black/66 px-1.5 py-0.5 font-mono text-[10.5px] tracking-wider text-[#e8e6e0] uppercase backdrop-blur-[6px]">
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
          </span>
        )}
        <span className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-[linear-gradient(180deg,rgba(0,0,0,0.62)_0%,transparent_28%,transparent_54%,rgba(0,0,0,0.84)_100%)] p-2 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100">
          <span className="flex items-end justify-between gap-1.5 pb-2">
            <span className="flex min-w-0 flex-col">
              {artist ? (
                <span className="truncate font-mono text-[10.5px] text-[#e8e6e0]">
                  {tagLabel(artist)}
                </span>
              ) : null}
              {character ? (
                <span className="truncate text-[10px] text-[rgba(232,230,224,0.52)] italic">
                  {tagLabel(character)}
                </span>
              ) : null}
            </span>
            <span className="flex shrink-0 flex-col items-end">
              <span
                title={m.post_score({ score: post.score })}
                className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#e8e6e0] before:inline-block before:size-[5px] before:rounded-full before:bg-primary"
              >
                {formatCompact(post.score)}
              </span>
              {post.favCount === null ? null : (
                <span
                  title={m.post_favorites({ count: post.favCount })}
                  className="font-mono text-[10px] text-[rgba(232,230,224,0.42)]"
                >{`♥ ${formatCompact(post.favCount)}`}</span>
              )}
            </span>
          </span>
        </span>
      </Link>
      {corner}
    </div>
  );
}
