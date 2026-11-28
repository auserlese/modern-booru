import { useOutletContext } from "react-router";

import { usePostOverlay } from "../model/use-post-overlay";
import { neighborsOf } from "../model/neighbors";
import type { PostListContext } from "../model/post-list-context";
import { PostDetail } from "./PostDetail";

/**
 * The body of every Post detail route. The list behind it says what its neighbors are, where its own Posts live and
 * where closing goes, so Browse, For You, Following and a Collection all open the same page over themselves.
 * `list` is for a caller that renders the detail itself instead of through a route (a Pool opening its first Post).
 */
export function PostDetailRoute({ postId, list }: { postId: string; list?: PostListContext | null }) {
  const fromOutlet = useOutletContext<PostListContext | undefined>();
  const context = list ?? fromOutlet;
  const { close, go } = usePostOverlay({
    postId,
    closeTo: context?.closeTo ?? "/",
    hrefFor: context?.hrefFor ?? (() => "/"),
  });

  return (
    <PostDetail
      postId={postId}
      neighbors={context ? neighborsOf(context.ids, postId) : { previous: null, next: null }}
      hrefFor={context?.hrefFor ?? (() => "/")}
      footer={context?.footer}
      onNavigate={go}
      onClose={close}
    />
  );
}
