import { zodResolver } from "@hookform/resolvers/zod";
import { permissionCatalog, permissionEntry, type PermissionEntry, type PermissionKey } from "@unibooru/schemas";
import { Controller, useForm } from "react-hook-form";
import { LuClock, LuPlus } from "react-icons/lu";
import { z } from "zod";

import {
  type AdminUser,
  Refusal,
  EffectTag,
  PermissionKey as PermissionLabel,
  useGrantPermission,
  useRevokePermission,
  useUsernames,
} from "~/entities/admin";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatAgo } from "~/shared/lib/format";
import { Segmented } from "~/shared/ui/components/Segmented";
import { ValidatedInput } from "~/shared/ui/components/ValidatedInput";
import { Button } from "~/shared/ui/primitives/button";
import { Field } from "~/shared/ui/primitives/field";

import { expiresAtOf, zExpiry } from "../model/expiry";
import { Block } from "./Block";
import { grantedLine } from "../model/granted";
import { ExpiryField, PickField } from "./form-parts";

const schema = z.object({
  permission: z.string().min(1, { error: () => m.admin_pick_permission_required() }),
  effect: z.enum(["allow", "deny"]),
  expiry: zExpiry,
  reason: z
    .string()
    .trim()
    .min(1, { error: () => m.admin_reason_required() })
    .max(500, { error: () => m.form_error_too_long() }),
});

function GrantForm({ user, catalog }: { user: AdminUser; catalog: PermissionEntry[] }) {
  const grant = useGrantPermission(user.id);
  const entryOf = (key: string) => catalog.find((entry) => entry.key === key);
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { permission: "", effect: "allow" as const, expiry: "week" as const, reason: "" },
  });

  const submit = form.handleSubmit(async ({ permission, effect, expiry, reason }) => {
    const entry = entryOf(permission);

    if (!entry) {
      return;
    }

    try {
      await grant.mutateAsync({
        permission: entry.key,
        effect,
        expiresAt: expiresAtOf(expiry),
        reason,
      });
      form.reset();
    } catch {
      // The refusal renders from the mutation's error.
    }
  });

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="mt-3 flex flex-col gap-4 rounded-lg border border-dashed border-border-strong p-4"
    >
      <PickField
        control={form.control}
        name="permission"
        label={m.admin_grant_permission_label()}
        items={catalog.map((entry) => entry.key)}
        labelOf={(key) => key}
        hintOf={(key) => entryOf(key)?.description ?? ""}
        placeholder={m.admin_grant_permission_placeholder()}
      />
      <div className="flex flex-wrap gap-4">
        <Controller
          control={form.control}
          name="effect"
          render={({ field }) => (
            <Field className="w-auto gap-1.5">
              <span className="text-sm font-medium">{m.admin_grant_effect_label()}</span>
              <Segmented
                label={m.admin_grant_effect_label()}
                value={field.value}
                options={[
                  { value: "allow", label: m.admin_effect_allow() },
                  { value: "deny", label: m.admin_effect_deny() },
                ]}
                onChange={field.onChange}
                className="w-fit"
              />
            </Field>
          )}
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
      <Refusal error={grant.error} />
      <Button
        type="submit"
        disabled={grant.isPending}
        className="self-start pointer-coarse:h-11"
      >
        <LuPlus aria-hidden />
        {grant.isPending ? m.admin_granting() : m.admin_grant()}
      </Button>
    </form>
  );
}

/** Exceptions made for this one Account, each with its reason and lapse, and the form that adds one. */
export function GrantsBlock({
  user,
  canGrant,
  grantable,
}: {
  user: AdminUser;
  canGrant: boolean;
  grantable: (entry: PermissionEntry) => boolean;
}) {
  const revoke = useRevokePermission(user.id);
  const usernameOf = useUsernames();
  const catalog = permissionCatalog.filter(grantable);

  return (
    <Block
      title={m.admin_user_grants()}
      count={user.grants.length}
    >
      {user.grants.length === 0 ? (
        <p className="py-3 text-[13px] text-subtle">{m.admin_user_grants_none()}</p>
      ) : (
        <ul className="divide-y">
          {user.grants.map((grant) => {
            const key: PermissionKey = grant.permission;
            const entry = permissionEntry(key);
            const revoking = revoke.isPending && revoke.variables === key;

            return (
              <li
                key={key}
                className={cn("flex items-start gap-3 py-3", revoking && "opacity-60")}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <EffectTag effect={grant.effect} />
                    <PermissionLabel
                      resource={entry.resource}
                      action={entry.action}
                    />
                    {grant.expiresAt ? (
                      <span className="inline-flex items-center gap-1 text-xs text-warning">
                        <LuClock
                          aria-hidden
                          size={12}
                        />
                        {m.admin_expires({ when: formatAgo(grant.expiresAt) })}
                      </span>
                    ) : null}
                  </p>
                  {grant.reason ? (
                    <p className="text-[13px] text-pretty text-muted-foreground">{grant.reason}</p>
                  ) : null}
                  <p className="ph-no-capture font-mono text-[11px] text-subtle">{grantedLine(grant, usernameOf)}</p>
                </div>
                {canGrant ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(key)}
                    aria-label={m.admin_revoke_named({ permission: key })}
                    className="text-subtle hover:text-destructive pointer-coarse:h-11"
                  >
                    {revoking ? m.admin_removing() : m.admin_revoke()}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <Refusal error={revoke.error} />
      {canGrant && catalog.length > 0 ? (
        <GrantForm
          user={user}
          catalog={catalog}
        />
      ) : null}
    </Block>
  );
}
