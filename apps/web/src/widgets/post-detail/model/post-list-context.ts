import type { ReactNode } from "react";
import { useOutletContext } from "react-router";

import type { BrowseParams } from "~/shared/lib/routes";

/**
 * The list a Post detail renders over. Every list page provides it through the Outlet, so the detail route has one
 * body everywhere: the same page, opening over whatever list sent the reader there.
 */
export type PostListContext = {
  /** Composite ids of the list behind the detail, in display order. */
  ids: readonly string[];
  /** The URL of a Post of this list, by composite id. */
  hrefFor: (postId: string) => string;
  /** Where closing goes when there is no history entry behind (a shared link). */
  closeTo: string;
  /** The search behind the detail, so the related tiles inside it open in this same context. */
  search: BrowseParams;
  /** Extra content at the bottom of the dialog (the Pool lane will use it). */
  footer?: ReactNode;
};

/** The context the list behind the detail provided; the detail route cannot render without one. */
export function usePostList(): PostListContext {
  return useOutletContext<PostListContext>();
}
