import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";

import { withMorph } from "~/shared/lib/morph";
import { isOverlayState } from "~/shared/lib/routes";
import { visitedPosts } from "~/shared/storage";

/**
 * The navigation of a detail route rendered over a list: marks the Post visited, closes back to the list (Back
 * when it was opened from there, a move to `closeTo` when it came from a shared link) with the image shrinking
 * into its tile, and moves to a neighbor by replacing the entry so Back still closes straight to the list.
 */
export function usePostOverlay({
  postId,
  closeTo,
  hrefFor,
}: {
  postId: string;
  /** Where closing goes when there is no list behind in the history. */
  closeTo: string;
  /** The route of another Post over the same list. */
  hrefFor: (postId: string) => string;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const fromList = isOverlayState(location.state);

  useEffect(() => {
    if (postId) {
      visitedPosts.mark(postId);
    }
  }, [postId]);

  const close = () => {
    withMorph({
      from: document.querySelector<HTMLElement>("[data-morph-image]"),
      update: () => {
        if (fromList) {
          void navigate(-1);
        } else {
          void navigate(closeTo, { replace: true });
        }
      },
      settled: () => document.querySelector("[data-post-detail]") === null,
      to: () =>
        document.querySelector<HTMLElement>(`[data-post-id="${CSS.escape(postId)}"] picture > img`),
    });
  };

  const go = (id: string) => {
    void navigate(hrefFor(id), {
      replace: true,
      state: fromList ? { overlay: true } : undefined,
      preventScrollReset: true,
    });
  };

  return { close, go };
}
