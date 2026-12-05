import { Outlet } from "react-router";

import { m } from "~/shared/i18n";
import { pageMeta } from "~/shared/lib/page-meta";
import { tastePostHref } from "~/shared/lib/routes";
import type { PostListContext } from "~/widgets/post-detail";

import { TasteDashboard, useTasteShelf, useTasteSource } from "~/features/taste-dashboard";

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.settings_tab_taste(), { noindex: true });

export default function SettingsTastePage() {
  const source = useTasteSource();
  const list: PostListContext = {
    ids: useTasteShelf(source),
    hrefFor: (postId) => tastePostHref(postId, source),
    closeTo: `/settings/taste?source=${source}`,
    search: { source, q: "", raw: false },
  };

  return (
    <>
      <TasteDashboard />
      <Outlet context={list} />
    </>
  );
}
