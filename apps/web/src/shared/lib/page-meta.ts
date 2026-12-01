import type { MetaDescriptor } from "react-router";

import { pageTitle } from "./page-title";

/** The tags a page puts in its head: the title, and `noindex` for a page that belongs to one visitor and not to the web. */
export function pageMeta(
  title: string | null,
  options: { noindex?: boolean; description?: string } = {}
): MetaDescriptor[] {
  return [
    { title: pageTitle(title) },
    ...(options.description ? [{ name: "description", content: options.description }] : []),
    ...(options.noindex ? [{ name: "robots", content: "noindex" }] : []),
  ];
}
