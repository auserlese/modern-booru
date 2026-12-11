import { useEffect, useRef, useState } from "react";

import { PostImage } from "~/entities/post";
import type { PostTile } from "~/shared/api";
import { m } from "~/shared/i18n";
import { formatCompact } from "~/shared/lib/format";

import { peekSize, placePeek } from "../model/place";

/** How long the pointer rests on a tile before the card shows. */
export const PEEK_DELAY_MS = 420;

type Shown = { post: PostTile; left: number; top: number; width: number };

/**
 * A preview card beside a grid tile once the mouse rests on it. It wraps the grid and listens for pointers over
 * any element carrying `data-post-id`, so no tile needs to know about it. Mouse only: touch has no hover, and
 * the card is supplemental (everything in it is in the detail view), so it is hidden from assistive technology.
 */
export function HoverPeek({
  posts,
  enabled,
  children,
}: {
  posts: readonly PostTile[];
  enabled: boolean;
  children: React.ReactNode;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const current = useRef<string | null>(null);
  const latest = useRef(posts);

  useEffect(() => {
    latest.current = posts;
  });

  const hide = () => {
    clearTimeout(timer.current);
    current.current = null;
    setShown(null);
  };

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    const onScrollOrKey = () => {
      clearTimeout(timer.current);
      current.current = null;
      setShown(null);
    };

    window.addEventListener("scroll", onScrollOrKey, { passive: true });
    window.addEventListener("keydown", onScrollOrKey);

    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("scroll", onScrollOrKey);
      window.removeEventListener("keydown", onScrollOrKey);
    };
  }, [enabled]);

  return (
    <div
      onPointerOver={(event) => {
        if (!enabled || event.pointerType !== "mouse") {
          return;
        }

        const tile =
          event.target instanceof Element
            ? event.target.closest<HTMLElement>("[data-post-id]")
            : null;
        const id = tile?.dataset.postId ?? null;

        if (id === current.current) {
          return;
        }

        hide();

        if (tile === null || id === null) {
          return;
        }

        current.current = id;
        timer.current = setTimeout(() => {
          const post = latest.current.find((candidate) => candidate.id === id);

          // A Post behind the blacklist cover stays covered.
          if (!post || post.blacklistedBy !== null) {
            return;
          }

          const rect = tile.getBoundingClientRect();
          const viewport = { width: window.innerWidth, height: window.innerHeight };
          const size = peekSize(post, viewport);
          const place = placePeek(rect, viewport, size);

          setShown({ post, ...place, width: size.width });
        }, PEEK_DELAY_MS);
      }}
      onPointerLeave={hide}
      onPointerDown={hide}
    >
      {children}
      {shown ? (
        <div
          aria-hidden
          data-testid="hover-peek"
          className="pointer-events-none fixed z-40 overflow-hidden rounded-xl border bg-card shadow-2xl"
          style={{ left: shown.left, top: shown.top, width: shown.width }}
        >
          <PostImage
            postId={shown.post.id}
            source={shown.post.source}
            alt=""
            renditions={shown.post.renditions.thumb}
            rating={shown.post.rating}
            sizes="380px"
            eager
            className="w-full"
            imgClassName="w-full object-contain"
          />
          <p className="flex items-center justify-between gap-2 px-3 py-2.5 font-mono text-xs">
            <span>{`#${shown.post.sourceId}`}</span>
            <span className="text-muted-foreground">
              {m.detail_info_size_value({ width: shown.post.width, height: shown.post.height })}
            </span>
            <span>{`↑ ${formatCompact(shown.post.score)}`}</span>
          </p>
        </div>
      ) : null}
    </div>
  );
}
