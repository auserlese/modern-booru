import { useInfiniteQuery } from "@tanstack/react-query";
import { useParams } from "react-router";

import { collectionItemsQuery } from "@/entities/collection";
import { DEFAULT_SOURCE, collectionPostHref } from "@/shared/lib/routes";
import { PostDetail, usePostOverlay } from "@/widgets/post-detail";

/** A Post opened from a Collection: the detail view over the Collection, its neighbors being the Collection's own. */
export function CollectionPostPage() {
  const { id = "", postId = "" } = useParams();
  const { close, go } = usePostOverlay({
    postId,
    closeTo: `/collections/${encodeURIComponent(id)}`,
    hrefFor: (next) => collectionPostHref(id, next),
  });
  // The Collection behind this route owns the list; this only reads what it already loaded.
  const items = useInfiniteQuery({ ...collectionItemsQuery(id), enabled: false });
  const ids = (items.data?.pages.flatMap((page) => page.items) ?? [])
    .filter((item) => item.status === "live")
    .map((item) => item.postId);
  const at = ids.indexOf(postId);

  return (
    <PostDetail
      postId={postId}
      search={{ source: DEFAULT_SOURCE, q: "", raw: false }}
      neighbors={{
        previous: at > 0 ? (ids[at - 1] ?? null) : null,
        next: at !== -1 ? (ids[at + 1] ?? null) : null,
      }}
      onNavigate={go}
      onClose={close}
    />
  );
}
