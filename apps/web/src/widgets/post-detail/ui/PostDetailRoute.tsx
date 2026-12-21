import { useOutletContext } from "react-router";

import { usePostOverlay } from "../model/use-post-overlay";
import { neighborsOf } from "../model/neighbors";
import type { PostListContext } from "../model/post-list-context";
import { useSourceLink } from "../model/use-source-link";
import { ErrorBoundary } from "~/shared/ui/components/ErrorBoundary";
import { PostDetail } from "./PostDetail";
import { PostDetailCrash } from "./PostDetailError";
import type { Neighbors } from "./PostStage";

/**
 * The body of every Post detail route. The list behind it says what its neighbors are, where its own Posts live and
 * where closing goes, so Browse, For You, Following and a Collection all open the same page over themselves.
 * `list` is for a caller that renders the detail itself instead of through a route (a Pool opening its first Post).
 * `neighbors` is for a list whose server answers them (a Browse search); without it they come from the list's ids.
 */
export function PostDetailRoute({
  postId,
  list,
  neighbors,
}: {
  postId: string;
  list?: PostListContext | null;
  neighbors?: Neighbors;
}) {
  const fromOutlet = useOutletContext<PostListContext | undefined>();
  const context = list ?? fromOutlet;
  const { close, go } = usePostOverlay({
    postId,
    closeTo: context?.closeTo ?? "/",
    hrefFor: context?.hrefFor ?? (() => "/"),
  });

  const link = useSourceLink(postId);

  // The detail view catches what goes wrong inside it; this is the last net, so whatever falls over the reader can
  // still close the view, try again and go to the Post on its Source instead of losing the page.
  return (
    <ErrorBoundary
      sourceName={link.sourceName}
      resetKey={postId}
      // oxlint-disable-next-line react/no-unstable-nested-components -- a render callback, not a component
      fallback={(error, reset) => (
        <PostDetailCrash
          error={error}
          sourceName={link.sourceName}
          sourceUrl={link.url}
          onRetry={reset}
          onClose={close}
        />
      )}
    >
      <PostDetail
        postId={postId}
        neighbors={
          neighbors ?? (context ? neighborsOf(context.ids, postId) : { previous: null, next: null })
        }
        hrefFor={context?.hrefFor ?? (() => "/")}
        footer={context?.footer}
        onNavigate={go}
        onClose={close}
      />
    </ErrorBoundary>
  );
}
