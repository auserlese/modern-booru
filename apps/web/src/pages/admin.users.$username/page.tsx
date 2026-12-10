import { useQuery } from "@tanstack/react-query";
import { permissionCatalog } from "@unibooru/schemas";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";

import {
  AdminSheet,
  adminRoute,
  type AdminUser,
  effectivePermissions,
  rolesQuery,
  useAdminAbility,
  userQuery,
} from "~/entities/admin";
import { Avatar } from "~/entities/account";
import { m } from "~/shared/i18n";
import { formatMonth } from "~/shared/lib/format";
import { pageMeta } from "~/shared/lib/page-meta";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

import { EffectiveBlock } from "./ui/EffectiveBlock";
import { GrantsBlock } from "./ui/GrantsBlock";
import { RolesBlock } from "./ui/RolesBlock";

const route = adminRoute("users", (client, { params }) =>
  Promise.all([
    client.prefetchQuery(userQuery(params.username ?? "")),
    client.prefetchQuery(rolesQuery),
  ])
);

export const loader = route.loader;
export const clientLoader = route.clientLoader;

export const meta = () => pageMeta(m.admin_nav_users(), { noindex: true });

const SKELETON_BLOCKS = ["roles", "grants", "effective"];

function PanelSkeleton() {
  return (
    <div
      aria-busy
      aria-label={m.admin_loading()}
      className="flex flex-col gap-8"
    >
      {SKELETON_BLOCKS.map((block) => (
        <div
          key={block}
          className="flex flex-col gap-3"
        >
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ))}
    </div>
  );
}

function Panel({ user }: { user: AdminUser }) {
  const { ability } = useAdminAbility();
  const roles = useQuery(rolesQuery);
  const [now] = useState(Date.now);

  if (roles.isPending) {
    return <PanelSkeleton />;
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

  return (
    <div className="flex flex-col gap-9">
      <RolesBlock
        user={user}
        roles={roles.data}
        canAssign={ability.can("assign", "role")}
        canAssignOwner={ability.can("assign-owner", "role")}
      />
      <GrantsBlock
        user={user}
        canGrant={ability.can("grant", "permission")}
        grantable={(entry) => ability.can(entry.action, entry.resource)}
      />
      <EffectiveBlock effective={effectivePermissions(user, roles.data, permissionCatalog, now)} />
    </div>
  );
}

/** One Account in a panel over the list: its roles, its direct grants, and what it may do as a result. */
export default function AdminUserPanel() {
  const { username = "" } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const user = useQuery(userQuery(username));
  const back = `/admin/users${params.size > 0 ? `?${params.toString()}` : ""}`;

  return (
    <AdminSheet
      open
      onClose={() => void navigate(back, { preventScrollReset: true })}
      title={
        user.data ? (
          <span className="flex items-center gap-3">
            <Avatar
              name={user.data.username}
              className="size-8"
            />
            <span className="flex min-w-0 flex-col">
              <span className="ph-no-capture truncate">{user.data.username}</span>
              <span className="ph-no-capture truncate text-xs font-normal text-muted-foreground">
                {user.data.email} · {m.admin_users_joined({ when: formatMonth(user.data.createdAt) })}
              </span>
            </span>
          </span>
        ) : (
          m.admin_user_loading()
        )
      }
    >
      {user.isPending ? (
        <PanelSkeleton />
      ) : user.isError ? (
        <ErrorState
          error={user.error}
          sourceName=""
          onRetry={() => void user.refetch()}
        />
      ) : (
        <Panel user={user.data} />
      )}
    </AdminSheet>
  );
}
