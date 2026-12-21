import { LuGithub } from "react-icons/lu";
import { useMatch } from "react-router";

import { ForYouNavLink } from "~/features/for-you-nav";
import { FollowingNavLink } from "~/features/following-nav";
import { SaveSearchButton } from "~/features/saved-searches";
import { MobileSearch, SearchBox } from "~/features/search-box";
import { SourceSwitch } from "~/features/source-keys";
import { UserMenu } from "~/features/user-menu";
import { m } from "~/shared/i18n";
import { useBrowseParams } from "~/shared/lib/browse-params";
import { browseHref, isSourceId, poolsHref } from "~/shared/lib/routes";
import { navPill } from "~/shared/ui/components/nav-pill";

import { MobileTabs } from "./MobileTabs";
import { AppLink, AppNavLink } from "~/shared/ui/components/app-link";

/** The top bar: brand, the tabs, the search with its Source, the GitHub link and the account. */
export function AppHeader() {
  const search = useBrowseParams();
  const browseMatch = useMatch("/:source");
  const postMatch = useMatch("/:source/posts/:postId");
  // The post route renders over the grid, so a post is still the Browse tab.
  const onBrowse =
    isSourceId(browseMatch?.params.source) || isSourceId(postMatch?.params.source);

  return (
    <header className="sticky top-0 z-30 -mx-4 flex h-14 items-center gap-3.5 bg-background px-4 lg:px-5">
      <AppLink
        to={browseHref({ source: search.source })}
        aria-label={m.app_name()}
        className="flex shrink-0 items-center gap-2.5 max-[360px]:hidden text-[15px] font-semibold tracking-[0.02em] text-foreground lowercase"
      >
        <span
          aria-hidden
          className="size-5 shrink-0 rounded-full border border-border-strong bg-[radial-gradient(circle_at_35%_35%,var(--foreground)_0%,var(--foreground)_35%,transparent_40%),conic-gradient(from_220deg,var(--primary),var(--secondary),var(--primary))]"
        />
        <span className="max-[1100px]:hidden">{m.app_name()}</span>
      </AppLink>
      <nav
        aria-label={m.nav_main_label()}
        className="ml-2 flex shrink-0 items-center gap-1 max-[720px]:hidden"
      >
        <AppNavLink
          to={browseHref({ source: search.source })}
          className={() => navPill({ isActive: onBrowse })}
        >
          {m.nav_browse()}
        </AppNavLink>
        <ForYouNavLink source={search.source} />
        <FollowingNavLink />
        <AppNavLink
          to={poolsHref(search.source)}
          className={navPill}
        >
          {m.nav_pools()}
        </AppNavLink>
      </nav>
      {/* A phone gets a bar that opens a full-screen sheet; the inline editor below only fits from the tabs' breakpoint up. */}
      <SearchBox
        leading={<SourceSwitch current={search.source} />}
        trailing={<SaveSearchButton search={search} />}
        className="max-[720px]:hidden"
      />
      <MobileSearch
        leading={<SourceSwitch current={search.source} />}
        className="min-[721px]:hidden"
      />
      <div className="flex shrink-0 items-center gap-1.5">
        <a
          href="https://github.com/auserlese/modern-booru"
          target="_blank"
          rel="noopener noreferrer"
          aria-label={m.nav_github()}
          title={m.nav_github()}
          className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-[720px]:hidden"
        >
          <LuGithub aria-hidden />
        </a>
        <UserMenu />
      </div>
      <MobileTabs search={search} />
    </header>
  );
}
