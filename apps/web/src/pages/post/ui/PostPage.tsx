import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useLocation, useNavigate, useParams } from "react-router";

import { postsQuery } from "@/entities/post";
import { useBlacklistFilter } from "@/features/blacklist";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { withMorph } from "@/shared/lib/morph";
import { browseHref, isOverlayState, postHref } from "@/shared/lib/routes";
import { visitedPosts } from "@/shared/storage";
import { PostDetail } from "@/widgets/post-detail";

import { neighborsOf } from "../model/neighbors";

/** Posts of the grid are close enough to the end of what is loaded that the next page is worth fetching. */
const PREFETCH_AHEAD = 3;

export function PostPage() {
  const { postId = "" } = useParams();
  const search = useBrowseParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Opened from the grid: closing is Back, which restores the grid exactly as it was.
  // Opened from a shared link: there is no grid history, so close to the search.
  const fromGrid = isOverlayState(location.state);
  // The grid behind this route owns the list; this only reads what it already loaded (and asks for more).
  const list = useInfiniteQuery({ ...postsQuery(search), enabled: false });
  const { posts } = useBlacklistFilter(list.data?.pages, search.source);
  const ids = posts.map((post) => post.id);
  const position = ids.indexOf(postId);
  const loaded = ids.length;
  const neighbors = neighborsOf(ids, postId);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;

  useEffect(() => {
    if (postId) {
      visitedPosts.mark(postId);
    }
  }, [postId]);

  useEffect(() => {
    if (position !== -1 && hasNextPage && !isFetchingNextPage && position >= loaded - PREFETCH_AHEAD) {
      void fetchNextPage();
    }
  }, [position, loaded, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const close = () => {
    // The image shrinks back into its tile when the grid has that tile on screen.
    withMorph({
      from: document.querySelector<HTMLElement>("[data-morph-image]"),
      update: () => {
        if (fromGrid) {
          void navigate(-1);
        } else {
          void navigate(browseHref(search), { replace: true });
        }
      },
      settled: () => document.querySelector("[data-post-detail]") === null,
      to: () =>
        document.querySelector<HTMLElement>(
          `[data-post-id="${CSS.escape(postId)}"] picture > img`
        ),
    });
  };

  return (
    <PostDetail
      postId={postId}
      search={search}
      neighbors={neighbors}
      onNavigate={(id) => {
        // Moving between neighbors replaces the entry, so Back still closes straight to the grid.
        void navigate(postHref(id, search), {
          replace: true,
          state: fromGrid ? { overlay: true } : undefined,
          preventScrollReset: true,
        });
      }}
      onClose={close}
    />
  );
}
