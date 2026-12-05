import { type LoaderFunctionArgs, Outlet, useLocation } from "react-router";

import { type AdminOutletContext, devMockSwitch, permittedSections, StepUpDialog, useAdminAbility } from "~/entities/admin";
import { useAccount, useAuthActions } from "~/entities/account";
import { AppHeader } from "~/widgets/app-header";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { pageMeta } from "~/shared/lib/page-meta";
import { withReturnTo } from "~/shared/lib/return-to";
import { AppNavLink } from "~/shared/ui/components/app-link";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

export const loader = async ({ request }: LoaderFunctionArgs) => (await devMockSwitch(request)) ?? null;

export const clientLoader = () => null;

export const meta = () => pageMeta(m.admin_title(), { noindex: true });

const sideLink = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex h-9 pointer-coarse:h-11 items-center gap-3 rounded-lg px-3 max-md:px-2.5 text-sm whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
    isActive ? "bg-muted text-foreground" : "text-subtle hover:text-foreground"
  );

/** The Admin layout: a title and the sections the viewer's ability opens, beside the section itself. */
export default function AdminLayout() {
  const { ability, isPending } = useAdminAbility();
  const { account } = useAccount();
  const { logIn } = useAuthActions();
  const location = useLocation();
  const sections = permittedSections(ability);
  const context: AdminOutletContext = {
    signedIn: account !== null,
    loginHref: withReturnTo("/login", location),
  };

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />
      <main className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-6 pt-8 pb-24 md:grid-cols-[12rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 md:sticky md:top-20 md:self-start">
          <h1 className="px-0 text-lg font-semibold md:px-3">{m.admin_title()}</h1>
          {isPending ? (
            <div
              aria-hidden
              className="flex gap-1 md:flex-col"
            >
              {[0, 1, 2, 3].map((index) => (
                <Skeleton
                  key={index}
                  className="h-9 w-24 md:w-full"
                />
              ))}
            </div>
          ) : sections.length > 0 ? (
            <nav
              aria-label={m.admin_title()}
              className="-mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:flex-col md:overflow-visible md:px-0 max-md:[scrollbar-width:none]"
            >
              {sections.map((section) => (
                <AppNavLink
                  key={section.id}
                  to={section.href}
                  end={section.id === "settings"}
                  className={sideLink}
                >
                  {section.label()}
                </AppNavLink>
              ))}
            </nav>
          ) : null}
        </div>
        <div className="min-w-0">
          <Outlet context={context} />
        </div>
      </main>
      <StepUpDialog confirm={(password) => logIn(account?.username ?? "", password, true)} />
    </div>
  );
}
