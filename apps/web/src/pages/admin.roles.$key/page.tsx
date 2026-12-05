import { useQuery } from "@tanstack/react-query";
import { LuArrowLeft, LuLock } from "react-icons/lu";
import { useParams } from "react-router";

import { adminRoute, type Role, rolesQuery } from "~/entities/admin";
import { m } from "~/shared/i18n";
import { formatCount } from "~/shared/lib/format";
import { pageMeta } from "~/shared/lib/page-meta";
import { AppLink } from "~/shared/ui/components/app-link";
import { EmptyState } from "~/shared/ui/components/EmptyState";

import { Matrix } from "./ui/Matrix";

const route = adminRoute("roles", (client) => client.prefetchQuery(rolesQuery));

export const loader = route.loader;
export const clientLoader = route.clientLoader;

export const meta = () => pageMeta(m.admin_nav_roles(), { noindex: true });

function RoleView({ role }: { role: Role }) {
  return (
    <div className="flex flex-col gap-6">
      <AppLink
        to="/admin/roles"
        className="inline-flex items-center gap-1.5 self-start rounded-md text-[13px] text-subtle outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 lg:hidden pointer-coarse:py-2"
      >
        <LuArrowLeft
          aria-hidden
          size={14}
        />
        {m.admin_nav_roles()}
      </AppLink>
      <header className="flex min-w-0 flex-col gap-1">
        <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-[-0.01em]">
          {role.name}
          {role.system ? (
            <span className="inline-flex h-5 items-center gap-1 rounded-md border border-border-strong px-1.5 font-mono text-[10px] font-normal tracking-[0.06em] text-subtle uppercase">
              <LuLock
                aria-hidden
                size={10}
              />
              {m.admin_role_system()}
            </span>
          ) : null}
        </h2>
        <p className="font-mono text-[11px] text-subtle">
          {role.key} ·{" "}
          {role.holders === null
            ? m.admin_role_everyone()
            : m.admin_role_members({ count: role.holders, formatted: formatCount(role.holders) })}
        </p>
      </header>
      <p className="rounded-lg border bg-card px-3 py-2.5 text-[13px] text-pretty text-muted-foreground">
        {role.system ? m.admin_role_system_note_readonly() : m.admin_role_custom_note_readonly()}
      </p>
      <Matrix role={role} />
    </div>
  );
}

/** One role and what it allows or denies, as a matrix over the permission catalog. Roles are read-only for now. */
export default function AdminRolePage() {
  const { key = "" } = useParams();
  const roles = useQuery(rolesQuery);

  if (roles.isPending || roles.isError) {
    return null;
  }

  const role = roles.data.find((item) => item.key === key);

  return role ? (
    <RoleView role={role} />
  ) : (
    <EmptyState
      title={m.admin_role_missing()}
      body={m.admin_role_missing_body()}
    />
  );
}
