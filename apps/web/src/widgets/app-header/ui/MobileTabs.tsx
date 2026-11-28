import { useMatch } from "react-router";

import { ForYouNavLink } from "~/features/for-you-nav";
import { FollowingNavLink } from "~/features/following-nav";
import { SavedMenu } from "~/features/saved-searches";
import { m } from "~/shared/i18n";
import type { BrowseParams } from "~/shared/lib/routes";
import { browseHref, isSourceId, poolsHref } from "~/shared/lib/routes";
import { tabLink } from "~/shared/ui/components/nav-pill";
import { AppNavLink } from "~/shared/ui/components/app-link";

/** The bottom tab bar of a narrow screen, where the top bar's tabs no longer fit. */
export function MobileTabs({ search }: { search: BrowseParams }) {
  const browseMatch = useMatch("/:source");
  const postMatch = useMatch("/:source/posts/:postId");
  const onBrowse =
    isSourceId(browseMatch?.params.source) || isSourceId(postMatch?.params.source);

  return (
    <nav
      aria-label={m.nav_tabs_label()}
      className="fixed inset-x-0 bottom-0 z-30 hidden h-14 border-t bg-background max-[720px]:flex"
    >
      <AppNavLink
        to={browseHref({ source: search.source })}
        className={() => tabLink({ isActive: onBrowse })}
      >
        {m.nav_browse()}
      </AppNavLink>
      <ForYouNavLink source={search.source} variant="tab" />
      <FollowingNavLink variant="tab" />
      <SavedMenu
        search={search}
        className="h-full min-w-0 flex-1 rounded-none text-xs"
      >
        {m.nav_saved()}
      </SavedMenu>
      <AppNavLink
        to={poolsHref(search.source)}
        className={tabLink}
      >
        {m.nav_pools()}
      </AppNavLink>
    </nav>
  );
}
