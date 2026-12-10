export type {
  AccountRole,
  AdminUser,
  AuditAction,
  AuditEntry,
  CatalogEntry,
  Conditions,
  Effect,
  Grant,
  PolicyRule,
  Role,
  SettingChange,
  SettingState,
} from "./api/contract";
export { AdminError, adminReason } from "./api/admin-error";
export { USERS_PAGE_SIZE } from "./api/admin-api";
export { describeAdminError } from "./model/describe";
export { type Because, type Decision, type EffectivePermission, effectivePermissions } from "./model/effective-permissions";
export { type AdminOutletContext, useAdminOutlet } from "./model/outlet";
export {
  adminKeys,
  auditQuery,
  loadAbility,
  rolesQuery,
  SettingSaveFailed,
  settingsQuery,
  useAdminAbility,
  useAssignRole,
  useGrantPermission,
  userQuery,
  useRevokePermission,
  useRevokeRole,
  useSaveSettings,
  usersQuery,
  useUsernames,
} from "./model/queries";
export { adminRoute } from "./model/route";
export { ADMIN_SECTIONS, type AdminSection, type AdminSectionId, isOwner, permittedSections, sectionById } from "./model/sections";
export { StepUpCancelled } from "./model/step-up";
export { AdminForbidden } from "./ui/AdminForbidden";
export { AdminSheet } from "./ui/AdminSheet";
export { EffectTag } from "./ui/EffectTag";
export { PermissionKey } from "./ui/PermissionKey";
export { Refusal } from "./ui/Refusal";
export { RoleChip } from "./ui/RoleChip";
export { SaveBar } from "./ui/SaveBar";
export { SectionGate } from "./ui/SectionGate";
export { StepUpDialog } from "./ui/StepUpDialog";

/** In development, `?admin-mock=<scenario>` turns on a state the real API will not produce on demand. Production builds drop this. */
export async function devMockSwitch(request: Request): Promise<Response | null> {
  if (!import.meta.env.DEV) {
    return null;
  }

  const { mockSwitch } = await import("./api/dev-mock/mock-fetch");

  return mockSwitch(request);
}
