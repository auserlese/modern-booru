import { describe, expect, it } from "vitest";

import { permissionEntry } from "@unibooru/schemas";

import type { Role } from "../api/contract";
import { effectivePermissions } from "./effective-permissions";

const now = Date.parse("2026-12-05T12:00:00.000Z");
const later = "2026-12-06T12:00:00.000Z";
const earlier = "2026-12-04T12:00:00.000Z";

const catalog = [
  permissionEntry("content:view-unrestricted"),
  permissionEntry("audit:read"),
  permissionEntry("personal-data:use"),
];

const roles: Role[] = [
  {
    key: "moderator",
    name: "Moderator",
    system: true,
    holders: 1,
    permissions: [
      { permission: "content:view-unrestricted", effect: "allow", conditions: null },
      { permission: "audit:read", effect: "allow", conditions: null },
    ],
  },
  {
    key: "member",
    name: "Member",
    system: true,
    holders: null,
    permissions: [{ permission: "personal-data:use", effect: "allow", conditions: { ownerId: "$principal.id" } }],
  },
];

const assignment = (role: string, expiresAt: string | null = null) => ({
  role,
  expiresAt,
  grantedAt: earlier,
  grantedBy: null,
  reason: null,
});

const grant = (permission: "audit:read" | "content:view-unrestricted", effect: "allow" | "deny", expiresAt: string | null) => ({
  permission,
  effect,
  expiresAt,
  grantedAt: earlier,
  grantedBy: null,
  reason: "asked",
});

const decisions = (result: ReturnType<typeof effectivePermissions>) =>
  Object.fromEntries(result.map((item) => [item.entry.key, item.decision]));

describe("effectivePermissions", () => {
  it("lets a direct deny beat a role's allow and keeps both as reasons", () => {
    const result = effectivePermissions(
      { roles: [assignment("moderator")], grants: [grant("content:view-unrestricted", "deny", null)] },
      roles,
      catalog,
      now
    );

    expect(decisions(result)["content:view-unrestricted"]).toBe("deny");
    expect(result[0]?.because.map((item) => item.via)).toEqual(["direct", "role"]);
  });

  it("ignores an expired role and an expired grant", () => {
    const result = effectivePermissions(
      { roles: [assignment("moderator", earlier)], grants: [grant("audit:read", "allow", earlier)] },
      roles,
      catalog,
      now
    );

    expect(decisions(result)["audit:read"]).toBe("none");
    expect(decisions(result)["content:view-unrestricted"]).toBe("none");
  });

  it("counts the implicit member role, conditional, and a live time-boxed role as allowed", () => {
    const result = effectivePermissions({ roles: [assignment("moderator", later)], grants: [] }, roles, catalog, now);

    expect(decisions(result)).toEqual({
      "content:view-unrestricted": "allow",
      "audit:read": "allow",
      "personal-data:use": "conditional",
    });
  });
});
