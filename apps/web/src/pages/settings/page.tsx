import { Outlet } from "react-router";

import { AppHeader } from "~/widgets/app-header";
import { m } from "~/shared/i18n";
import { AppNavLink } from "~/shared/ui/components/app-link";
import { navPill } from "~/shared/ui/components/nav-pill";

/** The layout of the settings pages: a title and a tab per page. The page itself renders in the outlet. */
export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />
      <main className="mx-auto flex max-w-xl flex-col gap-4 py-4">
        <h1 className="text-lg font-medium">{m.settings_title()}</h1>
        <nav
          aria-label={m.settings_title()}
          className="flex gap-1"
        >
          <AppNavLink
            to="/settings"
            end
            className={navPill}
          >
            {m.settings_tab_general()}
          </AppNavLink>
          <AppNavLink
            to="/settings/sources"
            className={navPill}
          >
            {m.settings_tab_sources()}
          </AppNavLink>
        </nav>
        <Outlet />
      </main>
    </div>
  );
}
