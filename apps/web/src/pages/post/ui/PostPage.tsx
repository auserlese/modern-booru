import { useEffect } from "react";
import { useLocation, useNavigate, useParams } from "react-router";

import { PostDetail } from "@/widgets/post-detail";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { browseHref } from "@/shared/lib/routes";
import { visitedPosts } from "@/shared/storage";

export function PostPage() {
  const { postId = "" } = useParams();
  const search = useBrowseParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Opened from the grid: closing is Back, which restores the grid exactly as it was.
  // Opened from a shared link: there is no grid history, so close to the search.
  const fromGrid = isOverlayState(location.state);

  useEffect(() => {
    if (postId) {
      visitedPosts.mark(postId);
    }
  }, [postId]);

  return (
    <PostDetail
      postId={postId}
      onClose={() => {
        if (fromGrid) {
          void navigate(-1);
        } else {
          void navigate(browseHref(search), { replace: true });
        }
      }}
    />
  );
}

function isOverlayState(state: unknown): boolean {
  return (
    typeof state === "object" && state !== null && "overlay" in state && state.overlay === true
  );
}
