import { useParams } from "react-router";

import { postIdFromRoute } from "~/shared/lib/routes";
import { PostDetailRoute, postDetailClientLoader, postDetailLoader } from "~/widgets/post-detail";

export const loader = postDetailLoader;
export const clientLoader = postDetailClientLoader;
/** A Post opened from a Pool: the detail view over the Pool, its neighbors being the Pool's own. */
export default function PoolPostPage() {
  const { source, postId = "" } = useParams();

  return <PostDetailRoute postId={postIdFromRoute(source, postId)} />;
}
