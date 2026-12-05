import { applyDecorators, SetMetadata } from "@nestjs/common";
import { type PermissionAction, permissionCatalog, type PermissionEntry, type PermissionResource } from "@unibooru/schemas";

import { UserRateLimit } from "../auth/user-rate-limit";

export type AccessRule = { kind: "public" } | { kind: "authorize"; permission: PermissionEntry };

export const ACCESS_RULE = "unibooru:access-rule";
export const ADMIN_API = "unibooru:admin-api";

/** Anyone may call it, signed in or not. Every route carries this or `@Authorize`; a route with neither answers 403. */
export const Public = () => SetMetadata(ACCESS_RULE, { kind: "public" } satisfies AccessRule);

/** Needs a signed-in Principal the policy allows `action` on `resource`: 401 without one, 403 when denied. */
export function Authorize<R extends PermissionResource>(action: PermissionAction<R>, resource: R) {
  const permission = permissionCatalog.find((entry) => entry.resource === resource && entry.action === action);

  if (!permission) {
    throw new Error(`${resource}:${action} is not in the permission catalog.`);
  }

  return SetMetadata(ACCESS_RULE, { kind: "authorize", permission } satisfies AccessRule);
}

/** An admin route: reachable with a session only (never a token), denials are audited, and calls are rate limited per Account. */
export const AdminApi = () =>
  applyDecorators(SetMetadata(ADMIN_API, true), UserRateLimit({ name: "admin", max: 120, windowSeconds: 60 }));
