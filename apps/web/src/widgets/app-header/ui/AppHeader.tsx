import { useState } from "react";
import { Link, NavLink } from "react-router";

import { FollowingNavLink } from "@/features/following-nav";
import { SearchBox } from "@/features/search-box";
import { SettingsDialog, type SettingsTab } from "@/features/settings-dialog";
import { SourcesTab, SourceSwitch } from "@/features/source-keys";
import { UserMenu } from "@/features/user-menu";
import { m } from "@/shared/i18n";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { browseHref, poolsHref } from "@/shared/lib/routes";
import { navPill } from "@/shared/ui/components/nav-pill";

/** The top bar: brand, search, the Source, settings and the account. */
export function AppHeader() {
  const search = useBrowseParams();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");

  const openSettings = (tab: SettingsTab) => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  return (
    <header className="sticky top-0 z-30 -mx-4 flex flex-wrap items-center gap-x-3.5 gap-y-2 bg-background px-4 py-2.5 lg:h-14 lg:flex-nowrap lg:px-5 lg:py-0">
      <Link
        to={browseHref({ source: search.source })}
        className="flex items-center gap-2.5 text-[15px] font-semibold tracking-[0.02em] text-foreground lowercase"
      >
        <span
          aria-hidden
          className="size-5 shrink-0 rounded-full border border-border-strong bg-[radial-gradient(circle_at_35%_35%,var(--foreground)_0%,var(--foreground)_35%,transparent_40%),conic-gradient(from_220deg,var(--primary),var(--secondary),var(--primary))]"
        />
        {m.app_name()}
      </Link>
      <FollowingNavLink />
      <NavLink
        to={poolsHref(search.source)}
        className={navPill}
      >
        {m.nav_pools()}
      </NavLink>
      <SearchBox />
      <SourceSwitch
        current={search.source}
        onManage={() => {
          openSettings("sources");
        }}
      />
      <button
        type="button"
        onClick={() => {
          openSettings("general");
        }}
        aria-label={m.settings_open()}
        title={m.settings_open()}
        className="inline-flex size-8 items-center justify-center rounded-lg border text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <circle
            cx="12"
            cy="12"
            r="3"
          />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
        </svg>
      </button>
      <UserMenu
        onOpenSettings={() => {
          openSettings("general");
        }}
      />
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
