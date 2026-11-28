import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useParams } from "react-router";

import { postsQuery } from "~/entities/post";
import { postIdFromRoute } from "~/shared/lib/routes";
import { PostDetailRoute, usePostList } from "~/widgets/post-detail";

/** Posts of the grid are close enough to the end of what is loaded that the next page is worth fetching. */
const PREFETCH_AHEAD = 3;

/** A Post opened from Browse: the detail route of the grid, whose own list is the grid's. */
export default function PostPage() {
  const { source, postId = "" } = useParams();
  const list = usePostList();
  const id = postIdFromRoute(source, postId);
  // The grid behind this route owns the list; this only reads what it already loaded (and asks for more).
  const pages = useInfiniteQuery({ ...postsQuery(list.search), enabled: false });
  const position = list.ids.indexOf(id);
  const loaded = list.ids.length;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = pages;

  useEffect(() => {
    if (position !== -1 && hasNextPage && !isFetchingNextPage && position >= loaded - PREFETCH_AHEAD) {
      void fetchNextPage();
    }
  }, [position, loaded, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return <PostDetailRoute postId={id} />;
}
