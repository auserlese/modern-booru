import { useQuery } from "@tanstack/react-query";
import { LuLock } from "react-icons/lu";
import { Outlet, useParams } from "react-router";

import { adminRoute, type Role, rolesQuery, SectionGate, useAdminOutlet } from "~/entities/admin";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatCount } from "~/shared/lib/format";
import { pageMeta } from "~/shared/lib/page-meta";
import { AppNavLink } from "~/shared/ui/components/app-link";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { sectionTitle } from "~/shared/ui/components/section-title";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

const route = adminRoute("roles", (client) => client.prefetchQuery(rolesQuery));

export const loader = route.loader;
export const clientLoader = route.clientLoader;

export const meta = () => pageMeta(m.admin_nav_roles(), { noindex: true });

const roleLink = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
    isActive ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
  );

function RoleGroup({ title, roles }: { title: string; roles: Role[] }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className={`${sectionTitle} px-3 pb-1`}>{title}</h3>
      <ul className="flex flex-col gap-0.5">
        {roles.map((role) => (
          <li key={role.key}>
            <AppNavLink
              to={`/admin/roles/${encodeURIComponent(role.key)}`}
              className={roleLink}
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  {role.name}
                  {role.system ? (
                    <LuLock
                      aria-label={m.admin_role_system()}
                      size={12}
                      className="text-subtle"
                    />
                  ) : null}
                </span>
                <span className="truncate font-mono text-[11px] text-subtle">{role.key}</span>
              </span>
              <span className="font-mono text-[11px] text-subtle tabular-nums">
                {role.holders === null
                  ? m.admin_role_everyone()
                  : m.admin_role_members({ count: role.holders, formatted: formatCount(role.holders) })}
              </span>
            </AppNavLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

const SKELETON_ITEMS = ["a", "b", "c", "d", "e"];

function RolesSkeleton() {
  return (
    <div
      aria-busy
      aria-label={m.admin_loading()}
      className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]"
    >
      <div className="flex flex-col gap-2">
        {SKELETON_ITEMS.map((item) => (
          <Skeleton
            key={item}
            className="h-12 w-full"
          />
        ))}
      </div>
      <div className="flex flex-col gap-3 max-lg:hidden">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-80" />
        <Skeleton className="mt-4 h-72 w-full" />
      </div>
    </div>
  );
}

function RolesScreen() {
  const roles = useQuery(rolesQuery);
  const context = useAdminOutlet();
  const { key } = useParams();

  if (roles.isPending) {
    return <RolesSkeleton />;
  }

  if (roles.isError) {
    return (
      <ErrorState
        error={roles.error}
        sourceName=""
        onRetry={() => void roles.refetch()}
      />
    );
  }

  const system = roles.data.filter((role) => role.system);
  const custom = roles.data.filter((role) => !role.system);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <div className={cn("flex flex-col gap-6 lg:sticky lg:top-20", key !== undefined && "max-lg:hidden")}>
        <RoleGroup
          title={m.admin_roles_system()}
          roles={system}
        />
        {custom.length > 0 ? (
          <RoleGroup
            title={m.admin_roles_custom()}
            roles={custom}
          />
        ) : (
          <section className="flex flex-col gap-1 px-3">
            <h3 className={`${sectionTitle} pb-1`}>{m.admin_roles_custom()}</h3>
            <p className="text-xs text-pretty text-subtle">{m.admin_roles_custom_none_readonly()}</p>
          </section>
        )}
      </div>
      <div className={cn("min-w-0", key === undefined && "max-lg:hidden")}>
        {key === undefined ? (
          <div className="flex max-w-md flex-col gap-2 rounded-lg border border-dashed p-6">
            <h2 className="text-base font-semibold">{m.admin_roles_pick_title()}</h2>
            <p className="text-[13px] text-pretty text-muted-foreground">{m.admin_roles_pick_body()}</p>
          </div>
        ) : (
          <Outlet context={context} />
        )}
      </div>
    </div>
  );
}

/** System and custom roles beside the one being read or edited. */
export default function AdminRolesPage() {
  return (
    <SectionGate
      section="roles"
      skeleton={<RolesSkeleton />}
    >
      <RolesScreen />
    </SectionGate>
  );
}
