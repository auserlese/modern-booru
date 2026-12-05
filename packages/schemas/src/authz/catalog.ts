import { z } from "zod";

const permission = <R extends string, A extends string>(
  resource: R,
  action: A,
  description: string,
  /** Needs a session signed in within the step-up window, not just a valid one. */
  stepUp = false
) => ({ key: `${resource}:${action}` as const, resource, action, description, stepUp });

/**
 * Everything that can be allowed or denied, keyed `resource:action`. Roles and grants in the database may only name
 * these; the API refuses to start on a row that names anything else.
 */
export const permissionCatalog = [
  permission(
    "personal-data",
    "use",
    "Keep Collections, Favorites, Votes, Follows, Saved searches, the Blacklist, Preferences and history imports"
  ),
  permission("content", "view-unrestricted", "See every rating while the instance locks Safe mode on"),
  permission("catalog", "refresh", "Ask for the Tag catalog to be refreshed now"),
  permission("settings", "read", "Read instance settings"),
  permission("settings", "write", "Change instance settings"),
  permission("account", "read", "List Accounts with their roles and grants"),
  permission("role", "read", "List roles and what they allow"),
  permission("role", "assign", "Assign or remove a role the actor fully holds", true),
  permission("role", "assign-owner", "Assign or remove the owner role", true),
  permission("permission", "grant", "Grant or revoke a permission the actor holds, for one Account", true),
  permission("audit", "read", "Read the admin audit log"),
] as const;

export type PermissionEntry = (typeof permissionCatalog)[number];
export type PermissionKey = PermissionEntry["key"];
export type PermissionResource = PermissionEntry["resource"];
export type PermissionAction<R extends PermissionResource = PermissionResource> = Extract<
  PermissionEntry,
  { resource: R }
>["action"];

export const permissionKeys: PermissionKey[] = permissionCatalog.map((entry) => entry.key);
export const permissionKeySchema = z.enum(permissionKeys);
export const permissionResourceSchema = z.enum([...new Set(permissionCatalog.map((entry) => entry.resource))]);
export const permissionActionSchema = z.enum([...new Set(permissionCatalog.map((entry) => entry.action))]);

const byKey = new Map<string, PermissionEntry>(permissionCatalog.map((entry) => [entry.key, entry]));

export function permissionEntry(key: PermissionKey): PermissionEntry {
  const entry = byKey.get(key);

  if (!entry) {
    throw new Error(`${key} is not in the permission catalog.`);
  }

  return entry;
}

/** The catalog entry for an action and resource read from the database, or null when the pair is not in the catalog. */
export const parsePermission = (action: string, resource: string): PermissionEntry | null =>
  byKey.get(`${resource}:${action}`) ?? null;

export const permissionEffectSchema = z.enum(["allow", "deny"]);
export type PermissionEffect = z.infer<typeof permissionEffectSchema>;

/**
 * A small equality predicate over the subject's fields. A string value `$principal.id` stands for the asking
 * Principal's id, so an ownership rule reads `{ "ownerId": "$principal.id" }`.
 */
export const permissionConditionsSchema = z.record(
  z.string().min(1).max(64),
  z.union([z.string().max(200), z.number(), z.boolean()])
);
export type PermissionConditions = z.infer<typeof permissionConditionsSchema>;

/** Roles the migrations seed and nobody edits. `member` is held by every Account without a row. */
export const systemRoleKeys = ["owner", "admin", "moderator", "member"] as const;
export type SystemRoleKey = (typeof systemRoleKeys)[number];
export const IMPLICIT_ROLE: SystemRoleKey = "member";
export const OWNER_ROLE: SystemRoleKey = "owner";
