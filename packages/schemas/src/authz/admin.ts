import { z } from "zod";

import { permissionConditionsSchema, permissionEffectSchema, permissionKeySchema } from "./catalog";

export const auditActionSchema = z.enum([
  "role.assign",
  "role.revoke",
  "permission.grant",
  "permission.revoke",
  "setting.write",
  "grant.expire",
  "owner.bootstrap",
  "access.denied",
]);
export type AuditAction = z.infer<typeof auditActionSchema>;

const reasonSchema = z.string().trim().min(1).max(500);
/** Absent or null: never expires. */
const expiresAtSchema = z.iso
  .datetime({ offset: true })
  .refine((value) => Date.parse(value) > Date.now(), "must be in the future")
  .nullable()
  .default(null);

export const roleAssignmentSchema = z.object({
  role: z.string(),
  expiresAt: z.iso.datetime().nullable(),
  grantedBy: z.string().nullable(),
  reason: z.string().nullable(),
  grantedAt: z.iso.datetime(),
});
export type RoleAssignment = z.infer<typeof roleAssignmentSchema>;

export const directGrantSchema = z.object({
  permission: permissionKeySchema,
  effect: permissionEffectSchema,
  expiresAt: z.iso.datetime().nullable(),
  grantedBy: z.string().nullable(),
  reason: z.string().nullable(),
  grantedAt: z.iso.datetime(),
});
export type DirectGrant = z.infer<typeof directGrantSchema>;

export const adminUserSchema = z.object({
  id: z.string(),
  username: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  createdAt: z.iso.datetime(),
  /** Roles with a row; every Account also holds `member`, which has none. */
  roles: z.array(roleAssignmentSchema),
  grants: z.array(directGrantSchema),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const ADMIN_PAGE_MAX = 100;

export const adminUsersQuerySchema = z.object({
  /** Matches username or email, case-insensitive, anywhere in the text. */
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(ADMIN_PAGE_MAX).default(25),
});

export const adminUserPageSchema = z.object({
  items: z.array(adminUserSchema),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
});
export type AdminUserPage = z.infer<typeof adminUserPageSchema>;

export const assignRoleSchema = z.object({ expiresAt: expiresAtSchema, reason: reasonSchema });
export type AssignRole = z.infer<typeof assignRoleSchema>;

export const grantPermissionSchema = z.object({
  effect: permissionEffectSchema,
  expiresAt: expiresAtSchema,
  reason: reasonSchema,
});
export type GrantPermission = z.infer<typeof grantPermissionSchema>;

/** Why a role or grant is taken away, recorded in the audit log. */
export const revokeQuerySchema = z.object({ reason: reasonSchema.optional() });

export const rolePermissionSchema = z.object({
  permission: permissionKeySchema,
  effect: permissionEffectSchema,
  conditions: permissionConditionsSchema.nullable(),
});

export const adminRoleSchema = z.object({
  key: z.string(),
  name: z.string(),
  system: z.boolean(),
  permissions: z.array(rolePermissionSchema),
  /** Accounts holding it now. Null for `member`, which every Account holds. */
  holders: z.number().int().nullable(),
});
export type AdminRole = z.infer<typeof adminRoleSchema>;

export const adminRoleListSchema = z.object({ items: z.array(adminRoleSchema) });

export const auditEntrySchema = z.object({
  id: z.string(),
  at: z.iso.datetime(),
  /** Null when the system acted (bootstrap, expiry sweep). */
  actorId: z.string().nullable(),
  actorUsername: z.string().nullable(),
  action: auditActionSchema,
  target: z.string().nullable(),
  before: z.unknown(),
  after: z.unknown(),
  reason: z.string().nullable(),
  requestId: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const auditQuerySchema = z.object({
  actor: z.string().max(100).optional(),
  action: auditActionSchema.optional(),
  /** The `nextCursor` of the previous page. */
  cursor: z.string().regex(/^\d+$/).optional(),
  limit: z.coerce.number().int().min(1).max(ADMIN_PAGE_MAX).default(50),
});

export const auditPageSchema = z.object({
  items: z.array(auditEntrySchema),
  nextCursor: z.string().nullable(),
});
export type AuditPage = z.infer<typeof auditPageSchema>;
