import { LuChevronRight } from "react-icons/lu";

import { type AdminUser, type Role, RoleChip } from "~/entities/admin";
import { Avatar } from "~/entities/account";
import { m } from "~/shared/i18n";
import { formatMonth } from "~/shared/lib/format";
import { AppLink } from "~/shared/ui/components/app-link";
import { sectionTitle } from "~/shared/ui/components/section-title";

const IMPLICIT_ROLE = "member";

function GrantsCell({ user }: { user: AdminUser }) {
  if (user.grants.length === 0) {
    return <span className="text-subtle">—</span>;
  }

  const denies = user.grants.filter((grant) => grant.effect === "deny").length;
  const allows = user.grants.length - denies;

  return (
    <span className="inline-flex items-center gap-2 font-mono text-xs tabular-nums">
      {allows > 0 ? <span className="text-success">{m.admin_users_grants_allow({ count: allows })}</span> : null}
      {denies > 0 ? <span className="text-destructive">{m.admin_users_grants_deny({ count: denies })}</span> : null}
    </span>
  );
}

/** One row per Account: who, the roles it holds (time-boxed ones marked), its direct grants and when it was last seen. */
export function UsersTable({ users, roles, search }: { users: AdminUser[]; roles: Role[]; search: string }) {
  const nameOf = (key: string) => roles.find((role) => role.key === key)?.name ?? key;
  const suffix = search ? `?q=${encodeURIComponent(search)}` : "";

  return (
    <table className="w-full table-fixed border-collapse text-sm">
      <thead>
        <tr className={`${sectionTitle} border-b text-left [&>th]:pb-2 [&>th]:font-normal`}>
          <th className="w-[38%] max-md:w-auto">{m.admin_users_col_account()}</th>
          <th className="max-md:hidden">{m.admin_users_col_roles()}</th>
          <th className="w-32 max-lg:hidden">{m.admin_users_col_grants()}</th>
          <th className="w-28 max-lg:hidden">{m.admin_users_col_joined()}</th>
          <th className="w-8" />
        </tr>
      </thead>
      <tbody>
        {users.map((user) => {
          const held = user.roles.filter((assignment) => assignment.role !== IMPLICIT_ROLE);

          return (
            <tr
              key={user.id}
              className="group relative border-b transition-colors duration-150 hover:bg-muted/50 has-[a:focus-visible]:bg-muted/50"
            >
              <td className="py-3 pr-4">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar
                    name={user.username}
                    className="size-8 shrink-0"
                  />
                  <div className="flex min-w-0 flex-col">
                    <AppLink
                      to={`/admin/users/${encodeURIComponent(user.username)}${suffix}`}
                      className="ph-no-capture truncate font-medium outline-none after:absolute after:inset-0 after:content-['']"
                    >
                      {user.username}
                    </AppLink>
                    <span className="ph-no-capture truncate text-xs text-muted-foreground">{user.email}</span>
                    <span className="mt-1.5 flex flex-wrap gap-1 md:hidden">
                      {held.map((assignment) => (
                        <RoleChip
                          key={assignment.role}
                          name={nameOf(assignment.role)}
                          expiresAt={assignment.expiresAt}
                          tone={assignment.role === "owner" ? "strong" : "default"}
                        />
                      ))}
                    </span>
                  </div>
                </div>
              </td>
              <td className="py-3 pr-4 max-md:hidden">
                <div className="relative z-10 flex w-fit flex-wrap gap-1">
                  {held.length > 0 ? (
                    held.map((assignment) => (
                      <RoleChip
                        key={assignment.role}
                        name={nameOf(assignment.role)}
                        expiresAt={assignment.expiresAt}
                        tone={assignment.role === "owner" ? "strong" : "default"}
                      />
                    ))
                  ) : (
                    <span className="text-xs text-subtle">{m.admin_users_member_only()}</span>
                  )}
                </div>
              </td>
              <td className="py-3 pr-4 max-lg:hidden">
                <GrantsCell user={user} />
              </td>
              <td className="py-3 pr-4 text-xs text-muted-foreground max-lg:hidden">
                {formatMonth(user.createdAt)}
              </td>
              <td className="py-3 text-subtle group-hover:text-foreground">
                <LuChevronRight
                  aria-hidden
                  size={16}
                />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
