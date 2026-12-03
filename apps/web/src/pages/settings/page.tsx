import { Outlet } from "react-router";

import { AppHeader } from "~/widgets/app-header";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { AppNavLink } from "~/shared/ui/components/app-link";

import { useSourceRows } from "~/features/source-keys";
import { pageMeta } from "~/shared/lib/page-meta";

const sideLink = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex h-9 pointer-coarse:h-11 items-center justify-between gap-3 rounded-lg px-3 text-sm whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
    isActive ? "bg-muted text-foreground" : "text-subtle hover:text-foreground"
  );

/** The layout of the settings pages: a title and a menu of pages beside the page itself, which renders in the outlet. */
// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.settings_title(), { noindex: true });

export default function SettingsPage() {
  const { rows } = useSourceRows();
  const signedIn = rows.filter((row) => row.credential !== undefined).length;

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />
      <main className="mx-auto grid max-w-4xl gap-x-16 gap-y-6 py-8 md:grid-cols-[13rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <h1 className="px-3 text-lg font-semibold">{m.settings_title()}</h1>
          <nav
            aria-label={m.settings_title()}
            className="flex gap-1 md:flex-col"
          >
            <AppNavLink
              to="/settings"
              end
              className={sideLink}
            >
              {m.settings_tab_general()}
            </AppNavLink>
            <AppNavLink
              to="/settings/sources"
              className={sideLink}
            >
              {m.settings_tab_sources()}
              {rows.length > 0 ? (
                <span className="font-mono text-[11px] text-subtle tabular-nums">
                  {signedIn}/{rows.length}
                </span>
              ) : null}
            </AppNavLink>
          </nav>
        </div>
        <Outlet />
      </main>
    </div>
  );
}
