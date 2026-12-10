import { zodResolver } from "@hookform/resolvers/zod";
import { IMPLICIT_ROLE, OWNER_ROLE } from "@unibooru/schemas";
import { useForm } from "react-hook-form";
import { LuClock, LuPlus } from "react-icons/lu";
import { z } from "zod";

import {
  type AdminUser,
  Refusal,
  type Role,
  useAssignRole,
  useRevokeRole,
  useUsernames,
} from "~/entities/admin";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatAgo } from "~/shared/lib/format";
import { ValidatedInput } from "~/shared/ui/components/ValidatedInput";
import { Button } from "~/shared/ui/primitives/button";

import { expiresAtOf, zExpiry } from "../model/expiry";
import { grantedLine } from "../model/granted";
import { ExpiryField, PickField } from "./form-parts";
import { Block } from "./Block";

const schema = z.object({
  role: z.string().min(1, { error: () => m.admin_pick_role_required() }),
  expiry: zExpiry,
  reason: z
    .string()
    .trim()
    .min(1, { error: () => m.admin_reason_required() })
    .max(500, { error: () => m.form_error_too_long() }),
});

function AssignRoleForm({ user, roles, canAssignOwner }: { user: AdminUser; roles: Role[]; canAssignOwner: boolean }) {
  const assign = useAssignRole(user.id);
  const held = new Set(user.roles.map((assignment) => assignment.role));
  const available = roles
    .filter((role) => !held.has(role.key) && role.key !== IMPLICIT_ROLE && (canAssignOwner || role.key !== OWNER_ROLE))
    .map((role) => role.key);
  const roleOf = (key: string) => roles.find((role) => role.key === key);
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { role: "", expiry: "never" as const, reason: "" },
  });

  const submit = form.handleSubmit(async ({ role, expiry, reason }) => {
    try {
      await assign.mutateAsync({ role, expiresAt: expiresAtOf(expiry), reason });
      form.reset();
    } catch {
      // The refusal renders from the mutation's error.
    }
  });

  if (available.length === 0) {
    return <p className="pt-3 text-xs text-subtle">{m.admin_roles_all_held()}</p>;
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="mt-3 flex flex-col gap-4 rounded-lg border border-dashed border-border-strong p-4"
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <PickField
          control={form.control}
          name="role"
          label={m.admin_assign_role_label()}
          items={available}
          labelOf={(key) => roleOf(key)?.name ?? key}
          placeholder={m.admin_assign_role_placeholder()}
        />
        <ExpiryField
          control={form.control}
          name="expiry"
        />
      </div>
      <ValidatedInput
        form={form}
        name="reason"
        label={m.admin_reason_label()}
        hint={m.admin_reason_hint()}
        size="md"
        maxLength={500}
      />
      <Refusal error={assign.error} />
      <Button
        type="submit"
        disabled={assign.isPending}
        className="self-start pointer-coarse:h-11"
      >
        <LuPlus aria-hidden />
        {assign.isPending ? m.admin_assigning() : m.admin_assign_role()}
      </Button>
    </form>
  );
}

/** The roles an Account holds, who gave each and why, and the form that gives one more. */
export function RolesBlock({
  user,
  roles,
  canAssign,
  canAssignOwner,
}: {
  user: AdminUser;
  roles: Role[];
  canAssign: boolean;
  canAssignOwner: boolean;
}) {
  const remove = useRevokeRole(user.id);
  const usernameOf = useUsernames();
  const held = user.roles.filter((assignment) => assignment.role !== IMPLICIT_ROLE);
  const roleOf = (key: string) => roles.find((role) => role.key === key);

  return (
    <Block
      title={m.admin_user_roles()}
      count={held.length}
    >
      <ul className="divide-y">
        {held.map((assignment) => {
          const role = roleOf(assignment.role);
          const removing = remove.isPending && remove.variables === assignment.role;

          return (
            <li
              key={assignment.role}
              className={cn("flex items-start gap-3 py-3", removing && "opacity-60")}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {role?.name ?? assignment.role}
                  {assignment.expiresAt ? (
                    <span className="inline-flex items-center gap-1 text-xs font-normal text-warning">
                      <LuClock
                        aria-hidden
                        size={12}
                      />
                      {m.admin_expires({ when: formatAgo(assignment.expiresAt) })}
                    </span>
                  ) : null}
                </p>
                {assignment.reason ? (
                  <p className="text-[13px] text-pretty text-muted-foreground">{assignment.reason}</p>
                ) : null}
                <p className="ph-no-capture font-mono text-[11px] text-subtle">
                  {grantedLine(assignment, usernameOf)}
                </p>
              </div>
              {canAssign && (canAssignOwner || assignment.role !== OWNER_ROLE) ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(assignment.role)}
                  aria-label={m.admin_remove_role_named({ role: role?.name ?? assignment.role })}
                  className="text-subtle hover:text-destructive pointer-coarse:h-11"
                >
                  {removing ? m.admin_removing() : m.admin_remove()}
                </Button>
              ) : null}
            </li>
          );
        })}
        <li className="flex items-baseline gap-2 py-3 text-sm">
          <span className="font-medium">{roleOf(IMPLICIT_ROLE)?.name ?? IMPLICIT_ROLE}</span>
          <span className="text-xs text-subtle">{m.admin_user_member_implicit()}</span>
        </li>
      </ul>
      <Refusal error={remove.error} />
      {canAssign ? (
        <AssignRoleForm
          user={user}
          roles={roles}
          canAssignOwner={canAssignOwner}
        />
      ) : null}
    </Block>
  );
}
