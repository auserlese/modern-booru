import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { LuCheck, LuPlay, LuRepeat } from "react-icons/lu";

import type { Post, PostTile } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatCompact, formatDuration, tagLabel } from "~/shared/lib/format";
import { canMorph, withMorph } from "~/shared/lib/morph";
import { type BrowseParams, postHref } from "~/shared/lib/routes";

import { BlurCover } from "./BlurCover";
import { usePostIntent } from "../model/use-post-intent";
import { GridMedia } from "./PostMedia";
import { AppLink } from "~/shared/ui/components/app-link";

const VIDEO_PEEK_DELAY_MS = 300;

const ratingLabel = { s: m.rating_s, q: m.rating_q, e: m.rating_e } as const;

/** The artist and character a tile names: a card carries them, a whole Post says them in its tags. */
function namedBy(post: PostTile | Post) {
  if ("tags" in post) {
    return {
      artist: post.tags.find((tag) => tag.category === "artist")?.name,
      character: post.tags.find((tag) => tag.category === "character")?.name,
    };
  }

  return { artist: post.artist ?? undefined, character: post.character ?? undefined };
}

/** One grid tile. It links to the detail route and tells the router to leave the grid's scroll alone. */
export function PostThumb({
  post,
  search,
  tileWidth,
  sizes,
  visited = false,
  isNew = false,
  onOpen,
  corner,
  quick,
  cursor = false,
  animateGifs = false,
  priority = false,
  replace = false,
  to,
  selection,
}: {
  post: PostTile | Post;
  /** The search the tile sits in; only needed when the tile builds its own address. */
  search?: BrowseParams;
  tileWidth: number;
  /** The `sizes` of the image when the pixel width is not known yet (the server's markup); else it follows `tileWidth`. */
  sizes?: string;
  /** Opened before in this browser: the tile is dimmed until hovered. */
  visited?: boolean;
  /** Appeared in a feed since the viewer last looked: marked with a badge. */
  isNew?: boolean;
  /** The tile was clicked to open the Post. */
  onOpen?: () => void;
  /** A button over the tile's top-right corner (Remove, in a Collection). Use `TileButton`. */
  corner?: React.ReactNode;
  /** The glass buttons of the hover overlay's top-right row. Use `QuickButton`. */
  quick?: React.ReactNode;
  /** The keyboard cursor is on this tile. */
  cursor?: boolean;
  /** The Preference that lets a gif or video tile move under a mouse pointer. */
  animateGifs?: boolean;
  /** The tile is on the first screen: its image is fetched at once, not when scrolling nears it. */
  priority?: boolean;
  /** Opening replaces the current history entry, so a tile inside the detail view does not stack Back steps. */
  replace?: boolean;
  /** Where the tile opens, when not the browse route (a Collection has its own). */
  to?: string;
  /**
   * Select mode: a click picks the tile instead of opening it, and the tile shows a mark. `onToggle` gets the
   * click, so a shift-click can pick a range.
   */
  selection?: { selected: boolean; onToggle: (event: React.MouseEvent) => void };
}) {
  const [hovered, setHovered] = useState(false);
  // The hover overlay (names, score, quick buttons) is most of a tile's markup and nobody sees it until they
  // point at the tile or move focus to it, so it is not rendered, on the server or in the browser, before then.
  const [engaged, setEngaged] = useState(false);
  const peekTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Leaning toward a tile warms its detail, so the sidebar is ready when it opens. A covered tile or a select-mode
  // pick opens nothing, so it asks for nothing.
  const intent = usePostIntent(post.id, { enabled: !selection && post.blacklistedBy === null });

  useEffect(() => () => clearTimeout(peekTimer.current), []);
  const [revealed, setRevealed] = useState(false);
  const navigate = useNavigate();
  const href = to ?? postHref(post.id, search ?? {});
  const { artist, character } = namedBy(post);
  const covered = post.blacklistedBy !== null && !revealed;
  // Marks sit in the corners and step aside for the overlay, unless a cover is up: it has no overlay.
  const marks = cn("transition-opacity", !covered && "group-hover:opacity-0");

  return (
    <div
      className={cn(
        "group relative size-full",
        cursor && "rounded-[7px] outline-2 outline-offset-2 outline-primary"
      )}
      data-post-id={post.id}
      onFocus={() => {
        setEngaged(true);
        intent.onFocus();
      }}
    >
      <AppLink
        ref={(node) => {
          intent.watch(node);
        }}
        to={href}
        state={{ overlay: true }}
        replace={replace}
        preventScrollReset
        role={selection ? "checkbox" : undefined}
        aria-checked={selection ? selection.selected : undefined}
        onClick={(event) => {
          if (selection) {
            event.preventDefault();
            selection.onToggle(event);

            return;
          }

          onOpen?.();

          const plain =
            event.button === 0 &&
            !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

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
        onPointerDown={intent.onPointerDown}
        onPointerEnter={(event) => {
          setEngaged(true);
          intent.onPointerEnter(event);
          clearTimeout(peekTimer.current);

          if (!animateGifs || event.pointerType !== "mouse") {
            return;
          }

          // A video streams from the API, so a pointer passing over many tiles must not start a download for each.
          if (post.kind === "video") {
            peekTimer.current = setTimeout(() => {
              setHovered(true);
            }, VIDEO_PEEK_DELAY_MS);
          } else {
            setHovered(true);
          }
        }}
        onPointerLeave={() => {
          intent.onPointerLeave();
          clearTimeout(peekTimer.current);
          setHovered(false);
        }}
        className={cn(
          "relative block size-full overflow-hidden rounded-[6px] border bg-muted outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring data-[visited=true]:opacity-[.62] data-[visited=true]:hover:opacity-100 data-[visited=true]:focus-visible:opacity-100",
          selection?.selected && "border-primary ring-2 ring-primary"
        )}
      >
        <BlurCover
          term={post.blacklistedBy}
          compact
          revealed={revealed}
          onReveal={() => setRevealed(true)}
        >
          <GridMedia
            post={post}
            sizes={sizes ?? `${Math.round(tileWidth)}px`}
            animate={hovered}
            priority={priority}
          />
        </BlurCover>
        {post.kind === "image" ? null : (
          <span
            className={cn(
              "absolute top-[7px] left-[7px] inline-flex items-center gap-1 rounded-[3px] bg-black/76 px-[7px] py-[3px] font-mono text-[10px] backdrop-blur-[4px]",
              post.kind === "video" ? "text-[#ff8a8a]" : "text-[#7fdcb0]",
              selection && "left-10",
              marks
            )}
          >
            {post.kind === "video" ? <LuPlay size={10} /> : <LuRepeat size={10} />}
            {post.kind === "video" ? (
              post.duration === null ? (
                m.post_kind_video()
              ) : (
                <span title={m.post_duration({ time: formatDuration(post.duration) })}>
                  {formatDuration(post.duration)}
                </span>
              )
            ) : (
              m.post_kind_gif()
            )}
          </span>
        )}
        {isNew ? (
          <span
            data-testid="new-badge"
            className={cn(
              "pointer-events-none absolute top-[7px] right-[7px] z-[2] rounded-[3px] bg-primary px-[7px] py-[3px] font-mono text-[10px] font-semibold tracking-[0.05em] text-[#0a0a0b] uppercase",
              marks
            )}
          >
            {m.following_new_badge()}
          </span>
        ) : visited ? (
          <span
            className={cn(
              "pointer-events-none absolute top-[7px] right-[7px] z-[2] rounded-[2px] bg-[rgba(8,8,10,0.7)] px-[5px] py-[2px] font-mono text-[9px] tracking-[0.08em] text-[rgba(232,230,224,0.7)] uppercase",
              marks
            )}
          >
            {m.post_seen()}
          </span>
        ) : null}
        {post.rating === "g" ? null : (
          <span
            title={ratingLabel[post.rating]()}
            className={cn(
              "pointer-events-none absolute right-[7px] bottom-[7px] z-[2] rounded-[3px] bg-black/66 px-1.5 py-0.5 font-mono text-[10.5px] text-warning backdrop-blur-[6px]",
              marks
            )}
          >
            {post.rating.toUpperCase()}
          </span>
        )}
      </AppLink>
      {selection ? (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-2 left-2 z-[3] flex size-6 items-center justify-center rounded-full border text-primary-foreground backdrop-blur-[6px] transition-colors",
            selection.selected
              ? "border-primary bg-primary"
              : "border-white/60 bg-[rgba(8,8,10,0.55)]"
          )}
        >
          {selection.selected ? (
            <LuCheck
              size={14}
              strokeWidth={3}
            />
          ) : null}
        </span>
      ) : null}
      {covered || selection || !(engaged || cursor) ? null : (
        <span className="pointer-events-none absolute inset-0 flex flex-col justify-between rounded-[6px] bg-[linear-gradient(180deg,rgba(0,0,0,0.62)_0%,transparent_28%,transparent_54%,rgba(0,0,0,0.84)_100%)] p-2 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 group-has-[[data-popup-open]]:opacity-100">
          <span className="flex justify-end gap-[3px]">{quick}</span>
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
      )}
      {corner}
    </div>
  );
}
