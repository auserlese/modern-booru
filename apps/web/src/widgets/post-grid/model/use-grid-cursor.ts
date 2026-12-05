import { useState } from "react";
import { useNavigate } from "react-router";

import type { PostTile } from "~/shared/api";
import { useShortcuts } from "~/shared/lib/shortcuts/use-shortcuts";

import { type Placement, tileVertically } from "./layout";

/** The sticky top bar hides this much of the page; a tile under it counts as out of view. */
const TOP_BAR_PX = 72;

/**
 * The keyboard cursor of the grid: j and k (or the arrows, once it is on) move it, Enter or o opens, f favorites, c opens the collections of the tile,
 * Esc clears. It is the Post id, so it survives the list growing. Off while a post's detail is open.
 */
export function useGridCursor({
  posts,
  placement,
  offsetTop,
  hrefFor,
  enabled,
  onFavorite,
}: {
  posts: readonly PostTile[];
  placement: Placement;
  offsetTop: number;
  /** The address of a tile in this grid, used when there is no link to click. */
  hrefFor: (post: PostTile) => string;
  enabled: boolean;
  onFavorite: (postId: string) => void;
}): string | null {
  const [cursor, setCursor] = useState<string | null>(null);
  const navigate = useNavigate();
  const at = cursor === null ? -1 : posts.findIndex((post) => post.id === cursor);
  const active = at !== -1;

  const reveal = (index: number) => {
    const tile = placement.tiles[index];

    if (!tile) {
      return;
    }

    const top = offsetTop + tile.y;
    const bottom = top + tile.height;

    if (top < window.scrollY + TOP_BAR_PX || bottom > window.scrollY + window.innerHeight - 24) {
      window.scrollTo({ top: Math.max(0, top - window.innerHeight / 3) });
    }
  };

  const moveTo = (index: number | null) => {
    const post = index === null ? undefined : posts[index];

    if (index === null || !post) {
      return;
    }

    setCursor(post.id);
    reveal(index);
  };

  // The first press lands on the first tile in view; after that it steps from the cursor.
  const firstInView = () => {
    const index = placement.tiles.findIndex(
      (tile) => offsetTop + tile.y >= window.scrollY + TOP_BAR_PX - 1
    );

    return Math.max(0, index);
  };

  const step = (event: KeyboardEvent, next: () => number | null, onlyWhenActive: boolean) => {
    if (onlyWhenActive && !active) {
      return;
    }

    event.preventDefault();
    moveTo(active ? next() : firstInView());
  };

  useShortcuts(
    {
      cursorNext: (event) => {
        step(event, () => Math.min(posts.length - 1, at + 1), event.key.startsWith("Arrow"));
      },
      cursorPrevious: (event) => {
        step(event, () => Math.max(0, at - 1), event.key.startsWith("Arrow"));
      },
      cursorDown: (event) => {
        step(event, () => tileVertically(placement.tiles, at, 1), true);
      },
      cursorUp: (event) => {
        step(event, () => tileVertically(placement.tiles, at, -1), true);
      },
      open: (event) => {
        const post = posts[at];
        const onControl =
          event.key === "Enter" &&
          event.target instanceof Element &&
          event.target.closest("a, button, summary") !== null;

        if (!post || onControl) {
          return;
        }

        event.preventDefault();
        const link = document.querySelector<HTMLAnchorElement>(
          `[data-post-id="${CSS.escape(post.id)}"] a`
        );

        if (link) {
          link.click();
        } else {
          void navigate(hrefFor(post), {
            state: { overlay: true },
            preventScrollReset: true,
          });
        }
      },
      cursorFavorite: (event) => {
        const post = posts[at];

        if (post) {
          event.preventDefault();
          onFavorite(post.id);
        }
      },
      cursorCollect: (event) => {
        const post = posts[at];
        const trigger = post
          ? document.querySelector<HTMLButtonElement>(
              `[data-post-id="${CSS.escape(post.id)}"] [data-collect-trigger]`
            )
          : null;

        if (trigger) {
          event.preventDefault();
          trigger.click();
        }
      },
      cursorClear: () => {
        if (active) {
          setCursor(null);
        }
      },
    },
    enabled
  );

  return active ? cursor : null;
}
