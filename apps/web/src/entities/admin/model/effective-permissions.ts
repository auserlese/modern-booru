import { IMPLICIT_ROLE } from "@unibooru/schemas";

import type { AdminUser, CatalogEntry, Effect, Role } from "../api/contract";

export type Decision = "allow" | "conditional" | "deny" | "none";

export type Because =
  | { via: "role"; role: string; roleName: string; effect: Effect; conditional: boolean; expiresAt: string | null }
  | { via: "direct"; effect: Effect; expiresAt: string | null; reason: string | null };

export type EffectivePermission = { entry: CatalogEntry; decision: Decision; because: Because[] };

const live = (expiresAt: string | null, now: number) => expiresAt === null || Date.parse(expiresAt) > now;

function decide(because: Because[]): Decision {
  const firm = because.filter((item) => item.via === "direct" || !item.conditional);

  if (firm.some((item) => item.effect === "deny")) {
    return "deny";
  }

  if (firm.some((item) => item.effect === "allow")) {
    return "allow";
  }

  return because.some((item) => item.effect === "allow") ? "conditional" : "none";
}

/**
 * What an Account may do, per catalog entry, and every live role or direct grant that says so. The same rules as
 * the server's decision point: every Account holds `member`, expired rows are ignored and a deny beats any allow.
 * It explains a decision for display; the server's answer is the one that counts.
 */
export function effectivePermissions(
  user: Pick<AdminUser, "roles" | "grants">,
  roles: readonly Role[],
  catalog: readonly CatalogEntry[],
  now: number
): EffectivePermission[] {
  const held = [
    { role: IMPLICIT_ROLE, expiresAt: null },
    ...user.roles.filter((assignment) => assignment.role !== IMPLICIT_ROLE && live(assignment.expiresAt, now)),
  ];

  return catalog.map((entry) => {
    const fromRoles = held.flatMap((assignment): Because[] => {
      const role = roles.find((candidate) => candidate.key === assignment.role);

      return (role?.permissions ?? [])
        .filter((rule) => rule.permission === entry.key)
        .map((rule) => ({
          via: "role",
          role: assignment.role,
          roleName: role?.name ?? assignment.role,
          effect: rule.effect,
          conditional: rule.conditions !== null,
          expiresAt: assignment.expiresAt,
        }));
    });

    const direct = user.grants
      .filter((grant) => grant.permission === entry.key && live(grant.expiresAt, now))
      .map((grant): Because => ({ via: "direct", effect: grant.effect, expiresAt: grant.expiresAt, reason: grant.reason }));

    const because = [...direct, ...fromRoles];

    return { entry, decision: decide(because), because };
  });
}
