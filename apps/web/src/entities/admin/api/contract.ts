import type {
  zAdminListAuditResponse,
  zAdminListRolesResponse,
  zAdminListSettingsResponse,
  zAdminListUsersResponse,
  zAdminUserDtoOutput,
} from "@unibooru/api-client";
import type { PermissionEntry, PermissionKey } from "@unibooru/schemas";
import type { z } from "zod";

export type AdminUser = z.infer<typeof zAdminUserDtoOutput>;
export type UsersPage = z.infer<typeof zAdminListUsersResponse>;
export type AccountRole = AdminUser["roles"][number];
export type Grant = AdminUser["grants"][number];
export type Effect = Grant["effect"];
export type Role = z.infer<typeof zAdminListRolesResponse>["items"][number];
export type PolicyRule = Role["permissions"][number];
export type Conditions = NonNullable<PolicyRule["conditions"]>;
export type AuditPage = z.infer<typeof zAdminListAuditResponse>;
export type AuditEntry = AuditPage["items"][number];
export type AuditAction = AuditEntry["action"];
export type SettingState = z.infer<typeof zAdminListSettingsResponse>["items"][number];
export type CatalogEntry = PermissionEntry;
export type RoleAssignment = { expiresAt: string | null; reason: string };
export type GrantInput = { permission: PermissionKey; effect: Effect; expiresAt: string | null; reason: string };
export type SettingChange = { key: SettingState["key"]; value: unknown; version: number };
