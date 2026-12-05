import { useParams } from "react-router";

import { postIdFromRoute } from "~/shared/lib/routes";
import { PostDetailRoute, postDetailClientLoader, postDetailLoader } from "~/widgets/post-detail";

export const loader = postDetailLoader;
export const clientLoader = postDetailClientLoader;
/** A Post opened from the taste page: the same detail view, over the page. */
export default function TastePostPage() {
  const { source, postId = "" } = useParams();

  return <PostDetailRoute postId={postIdFromRoute(source, postId)} />;
}
