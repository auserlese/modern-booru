import {
  adminRoleListSchema,
  adminUserPageSchema,
  adminUserSchema,
  adminUsersQuerySchema,
  apiErrorSchema,
  assignRoleSchema,
  auditPageSchema,
  auditQuerySchema,
  grantPermissionSchema,
  permissionKeySchema,
  putSettingSchema,
  revokeQuerySchema,
  settingKeySchema,
  settingListSchema,
  settingStateSchema,
} from "@unibooru/schemas";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export class AdminErrorDto extends createZodDto(apiErrorSchema) {}
export class AdminUserDto extends createZodDto(adminUserSchema) {}
export class AdminUserPageDto extends createZodDto(adminUserPageSchema) {}
export class AdminUsersQueryDto extends createZodDto(adminUsersQuerySchema) {}
export class AssignRoleDto extends createZodDto(assignRoleSchema) {}
export class GrantPermissionDto extends createZodDto(grantPermissionSchema) {}
export class RevokeQueryDto extends createZodDto(revokeQuerySchema) {}
export class AdminRoleListDto extends createZodDto(adminRoleListSchema) {}
export class AuditPageDto extends createZodDto(auditPageSchema) {}
export class AuditQueryDto extends createZodDto(auditQuerySchema) {}
export class SettingListDto extends createZodDto(settingListSchema) {}
export class SettingStateDto extends createZodDto(settingStateSchema) {}
export class PutSettingDto extends createZodDto(putSettingSchema) {}

const accountId = z.string().min(1).max(100);

export class RoleParamsDto extends createZodDto(z.object({ id: accountId, role: z.string().min(1).max(64) })) {}
export class PermissionParamsDto extends createZodDto(z.object({ id: accountId, permission: permissionKeySchema })) {}
export class SettingParamsDto extends createZodDto(z.object({ key: settingKeySchema })) {}
