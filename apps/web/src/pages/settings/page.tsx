import { Outlet } from "react-router";

import { AppHeader } from "~/widgets/app-header";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { AppNavLink } from "~/shared/ui/components/app-link";

import { useSourceRows } from "~/features/source-keys";
import { pageMeta } from "~/shared/lib/page-meta";

const sideLink = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex h-9 pointer-coarse:h-11 items-center justify-between gap-3 rounded-lg px-3 max-md:gap-1.5 max-md:px-2.5 max-[360px]:px-1.5 max-[360px]:text-xs text-sm whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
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
      <main className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-6 py-8 md:grid-cols-[13rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 md:sticky md:top-20 md:self-start">
          <h1 className="px-0 md:px-3 text-lg font-semibold">{m.settings_title()}</h1>
          <nav
            aria-label={m.settings_title()}
            className="-mx-4 flex gap-1 max-[360px]:gap-0 overflow-x-auto px-4 md:mx-0 md:flex-col md:overflow-visible md:px-0 max-md:snap-x max-md:scroll-px-4 max-md:[scrollbar-width:none]"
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
                <span className="font-mono text-[11px] text-subtle tabular-nums max-md:hidden">
                  {signedIn}/{rows.length}
                </span>
              ) : null}
            </AppNavLink>
            <AppNavLink
              to="/settings/taste"
              className={sideLink}
            >
              {m.settings_tab_taste()}
            </AppNavLink>
          </nav>
        </div>
        <Outlet />
      </main>
    </div>
  );
}
