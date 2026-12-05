import {
  type AuthzRule,
  type PermissionConditions,
  type PermissionEffect,
  type PermissionKey,
  permissionEntry,
} from "@unibooru/schemas";

/** One role permission or direct grant that reaches a Principal, flattened. */
export type Grant = {
  permission: PermissionKey;
  effect: PermissionEffect;
  conditions: PermissionConditions | null;
  /** The earlier of the grant's own expiry and, for a role permission, the role assignment's. */
  expiresAt: Date | null;
};

export type Compiled = {
  rules: AuthzRule[];
  /** When the earliest live grant expires: the compiled rules are wrong from then on. */
  validUntil: number;
};

const PRINCIPAL_ID = "$principal.id";

function interpolate(conditions: PermissionConditions, principalId: string): PermissionConditions {
  return Object.fromEntries(
    Object.entries(conditions).map(([field, value]) => [field, value === PRINCIPAL_ID ? principalId : value])
  );
}

/**
 * Turns grants into CASL rules. Expired grants are dropped; denies are emitted after allows because CASL lets a
 * later rule win, which is what makes an explicit deny beat any allow. No rule at all means everything is denied.
 */
export function compileRules(grants: readonly Grant[], principalId: string, now: number): Compiled {
  const live = grants.filter((grant) => grant.expiresAt === null || grant.expiresAt.getTime() > now);
  const toRule = (grant: Grant): AuthzRule => {
    const { action, resource } = permissionEntry(grant.permission);

    return {
      action,
      subject: resource,
      ...(grant.effect === "deny" ? { inverted: true } : {}),
      ...(grant.conditions ? { conditions: interpolate(grant.conditions, principalId) } : {}),
    };
  };

  return {
    rules: [
      ...live.filter((grant) => grant.effect === "allow").map(toRule),
      ...live.filter((grant) => grant.effect === "deny").map(toRule),
    ],
    validUntil: Math.min(Infinity, ...live.flatMap((grant) => (grant.expiresAt ? [grant.expiresAt.getTime()] : []))),
  };
}
