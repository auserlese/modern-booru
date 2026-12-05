import { type AuditAction, auditActionSchema } from "@unibooru/schemas";

import { m } from "~/shared/i18n";

const ACTIONS: Record<AuditAction, () => string> = {
  "setting.write": m.admin_audit_setting_write,
  "role.assign": m.admin_audit_role_assign,
  "role.revoke": m.admin_audit_role_revoke,
  "permission.grant": m.admin_audit_permission_grant,
  "permission.revoke": m.admin_audit_permission_revoke,
  "grant.expire": m.admin_audit_grant_expire,
  "owner.bootstrap": m.admin_audit_owner_bootstrap,
  "access.denied": m.admin_audit_access_denied,
};

/** The audit actions the API records, in its own order. */
export const AUDIT_ACTIONS: readonly AuditAction[] = auditActionSchema.options;

export const isAuditAction = (value: string): value is AuditAction => AUDIT_ACTIONS.some((action) => action === value);

export const actionLabel = (action: AuditAction): string => ACTIONS[action]();
