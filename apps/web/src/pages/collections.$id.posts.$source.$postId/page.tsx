import { useParams } from "react-router";

import { postIdFromRoute } from "~/shared/lib/routes";
import { PostDetailRoute } from "~/widgets/post-detail";

/** A Post opened from a Collection: the detail view over the Collection, its neighbors being the Collection's own. */
export default function CollectionPostPage() {
  const { source, postId = "" } = useParams();

  return <PostDetailRoute postId={postIdFromRoute(source, postId)} />;
}
