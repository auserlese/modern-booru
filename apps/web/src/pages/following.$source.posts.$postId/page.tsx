import { useParams } from "react-router";

import { postIdFromRoute } from "~/shared/lib/routes";
import { PostDetailRoute } from "~/widgets/post-detail";

/** A Post opened from Following: the same detail view, over the feed. */
export default function FollowingPostPage() {
  const { source, postId = "" } = useParams();

  return <PostDetailRoute postId={postIdFromRoute(source, postId)} />;
}
