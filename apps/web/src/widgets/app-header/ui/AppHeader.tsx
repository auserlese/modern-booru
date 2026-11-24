import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router";

import { FollowingNavLink } from "@/features/following-nav";
import { SavedMenu, SaveSearchButton } from "@/features/saved-searches";
import { SearchBox } from "@/features/search-box";
import { SettingsDialog, type SettingsTab } from "@/features/settings-dialog";
import { SourcesTab, SourceSwitch } from "@/features/source-keys";
import { UserMenu } from "@/features/user-menu";
import { m } from "@/shared/i18n";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { browseHref, poolsHref } from "@/shared/lib/routes";
import { navPill } from "@/shared/ui/components/nav-pill";

import { MobileTabs } from "./MobileTabs";
import { NavMore } from "./NavMore";

/** The top bar: brand, the tabs, the search with its Source, saved searches, settings and the account. */
export function AppHeader() {
  const search = useBrowseParams();
  const { pathname } = useLocation();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");
  // The post route renders over the grid, so a post is still the Browse tab.
  const onBrowse = pathname === "/" || pathname.startsWith("/posts/");

  const openSettings = (tab: SettingsTab) => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  return (
    <header className="sticky top-0 z-30 -mx-4 flex h-14 items-center gap-3.5 bg-background px-4 lg:px-5">
      <Link
        to={browseHref({ source: search.source })}
        aria-label={m.app_name()}
        className="flex shrink-0 items-center gap-2.5 text-[15px] font-semibold tracking-[0.02em] text-foreground lowercase"
      >
        <span
          aria-hidden
          className="size-5 shrink-0 rounded-full border border-border-strong bg-[radial-gradient(circle_at_35%_35%,var(--foreground)_0%,var(--foreground)_35%,transparent_40%),conic-gradient(from_220deg,var(--primary),var(--secondary),var(--primary))]"
        />
        <span className="max-[720px]:hidden">{m.app_name()}</span>
      </Link>
      <nav
        aria-label={m.nav_main_label()}
        className="ml-2 flex shrink-0 items-center gap-1 max-[720px]:hidden"
      >
        <NavLink
          to={browseHref({ source: search.source })}
          className={() => navPill({ isActive: onBrowse })}
        >
          {m.nav_browse()}
        </NavLink>
        <FollowingNavLink />
        <NavLink
          to={poolsHref(search.source)}
          className={navPill}
        >
          {m.nav_pools()}
        </NavLink>
        <NavMore />
      </nav>
      <SearchBox
        leading={
          <SourceSwitch
            current={search.source}
            onManage={() => {
              openSettings("sources");
            }}
          />
        }
        trailing={<SaveSearchButton search={search} />}
      />
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="max-[720px]:hidden">
          <SavedMenu search={search} />
        </span>
        <UserMenu
          onOpenSettings={() => {
            openSettings("general");
          }}
        />
      </div>
      <MobileTabs search={search} />
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        sourcesPanel={
          <SourcesTab
            onBrowsed={() => {
              setSettingsOpen(false);
            }}
          />
        }
        tab={settingsTab}
        onTabChange={setSettingsTab}
      />
    </header>
  );
}
