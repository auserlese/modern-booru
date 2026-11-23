import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useParams } from "react-router";

import { postsQuery } from "@/entities/post";
import { useBlacklistFilter } from "@/features/blacklist";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { browseHref, postHref } from "@/shared/lib/routes";
import { PostDetail, usePostOverlay } from "@/widgets/post-detail";

import { neighborsOf } from "../model/neighbors";

/** Posts of the grid are close enough to the end of what is loaded that the next page is worth fetching. */
const PREFETCH_AHEAD = 3;

export function PostPage() {
  const { postId = "" } = useParams();
  const search = useBrowseParams();
  const { close, go } = usePostOverlay({
    postId,
    closeTo: browseHref(search),
    hrefFor: (id) => postHref(id, search),
  });
  // The grid behind this route owns the list; this only reads what it already loaded (and asks for more).
  const list = useInfiniteQuery({ ...postsQuery(search), enabled: false });
  const { posts } = useBlacklistFilter(list.data?.pages, search.source);
  const ids = posts.map((post) => post.id);
  const position = ids.indexOf(postId);
  const loaded = ids.length;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;

  useEffect(() => {
    if (position !== -1 && hasNextPage && !isFetchingNextPage && position >= loaded - PREFETCH_AHEAD) {
      void fetchNextPage();
    }
  }, [position, loaded, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <PostDetail
      postId={postId}
      search={search}
      neighbors={neighborsOf(ids, postId)}
      onNavigate={go}
      onClose={close}
    />
  );
}
