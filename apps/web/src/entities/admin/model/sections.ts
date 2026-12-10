import type { AppAbility, PermissionAction, PermissionResource } from "@unibooru/schemas";

import { m } from "~/shared/i18n";

export type AdminSectionId = "settings" | "users" | "roles" | "audit";

export type AdminSection = {
  id: AdminSectionId;
  href: string;
  action: PermissionAction;
  subject: PermissionResource;
  label: () => string;
};

const SECTIONS: Record<AdminSectionId, AdminSection> = {
  settings: { id: "settings", href: "/admin", action: "read", subject: "settings", label: m.admin_nav_settings },
  users: { id: "users", href: "/admin/users", action: "read", subject: "account", label: m.admin_nav_users },
  roles: { id: "roles", href: "/admin/roles", action: "read", subject: "role", label: m.admin_nav_roles },
  audit: { id: "audit", href: "/admin/audit", action: "read", subject: "audit", label: m.admin_nav_audit },
};

/** Each part of Admin and the one permission that opens it, in nav order. The nav, the 403 page and the loaders read it. */
export const ADMIN_SECTIONS: readonly AdminSection[] = [SECTIONS.settings, SECTIONS.users, SECTIONS.roles, SECTIONS.audit];

export const sectionById = (id: AdminSectionId): AdminSection => SECTIONS[id];

export const permittedSections = (ability: AppAbility): AdminSection[] =>
  ADMIN_SECTIONS.filter((section) => ability.can(section.action, section.subject));

/** Only the owner role may hand out the owner role, so holding that permission is what makes an owner. */
export const isOwner = (ability: AppAbility): boolean => ability.can("assign-owner", "role");
