import { subject } from "@casl/ability";
import { abilityFromRules, type PermissionKey, permissionKeys, permissionEntry } from "@unibooru/schemas";
import { describe, expect, it } from "vitest";

import { compileRules, type Grant } from "./compile";

const NOW = Date.UTC(2026, 0, 1);
const HOUR = 3_600_000;

function random(seed: number) {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function randomGrants(next: () => number): Grant[] {
  const pick = <T,>(items: readonly T[]): T => {
    const item = items[Math.floor(next() * items.length)];

    if (item === undefined) {
      throw new Error("picked from an empty list");
    }

    return item;
  };

  return Array.from({ length: Math.floor(next() * 12) }, () => ({
    permission: pick(permissionKeys),
    effect: next() < 0.6 ? ("allow" as const) : ("deny" as const),
    conditions: null,
    expiresAt: pick([null, null, new Date(NOW - HOUR), new Date(NOW + HOUR), new Date(NOW + 2 * HOUR)]),
  }));
}

const isLive = (grant: Grant) => grant.expiresAt === null || grant.expiresAt.getTime() > NOW;

function can(grants: Grant[], permission: PermissionKey, principalId = "p1") {
  const { action, resource } = permissionEntry(permission);

  return abilityFromRules(compileRules(grants, principalId, NOW).rules).can(action, resource);
}

/** The rule the evaluator must agree with: allowed when some live grant allows it and no live grant denies it. */
function expected(grants: Grant[], permission: PermissionKey) {
  const live = grants.filter((grant) => isLive(grant) && grant.permission === permission);

  return live.some((grant) => grant.effect === "allow") && !live.some((grant) => grant.effect === "deny");
}

const RUNS = 500;

describe("compiled abilities", () => {
  it("deny by default: no grant allows nothing", () => {
    for (const permission of permissionKeys) {
      expect(can([], permission)).toBe(false);
    }
  });

  it("agree with the reference rule for random grant sets: deny beats allow, expired grants count for nothing", () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const grants = randomGrants(random(seed));

      for (const permission of permissionKeys) {
        expect(can(grants, permission), `seed ${seed}, ${permission}`).toBe(expected(grants, permission));
      }
    }
  });

  it("an explicit deny wins whatever order the grants arrive in", () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const grants = randomGrants(random(seed));
      const deny: Grant = { permission: "settings:write", effect: "deny", conditions: null, expiresAt: null };
      const allow: Grant = { ...deny, effect: "allow" };

      expect(can([deny, ...grants, allow], "settings:write")).toBe(false);
      expect(can([allow, ...grants, deny], "settings:write")).toBe(false);
    }
  });

  it("compiles the same rules with or without the expired grants", () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const grants = randomGrants(random(seed));

      expect(compileRules(grants, "p1", NOW)).toEqual(compileRules(grants.filter(isLive), "p1", NOW));
    }
  });

  it("is valid until the earliest live grant expires", () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const grants = randomGrants(random(seed));
      const expiries = grants.filter(isLive).flatMap((grant) => (grant.expiresAt ? [grant.expiresAt.getTime()] : []));

      expect(compileRules(grants, "p1", NOW).validUntil).toBe(expiries.length > 0 ? Math.min(...expiries) : Infinity);
    }
  });

  it("matches conditions against the subject, with $principal.id standing for the asker", () => {
    const grants: Grant[] = [
      { permission: "settings:write", effect: "allow", conditions: { ownerId: "$principal.id" }, expiresAt: null },
    ];
    const { action, resource } = permissionEntry("settings:write");
    const ability = abilityFromRules(compileRules(grants, "alice", NOW).rules);

    expect(ability.can(action, subject(resource, { ownerId: "alice" }))).toBe(true);
    expect(ability.can(action, subject(resource, { ownerId: "bob" }))).toBe(false);
  });

  it("lets a conditional deny carve an exception out of an allow", () => {
    const grants: Grant[] = [
      { permission: "settings:write", effect: "allow", conditions: null, expiresAt: null },
      { permission: "settings:write", effect: "deny", conditions: { key: "safeMode.locked" }, expiresAt: null },
    ];
    const ability = abilityFromRules(compileRules(grants, "alice", NOW).rules);

    expect(ability.can("write", subject("settings", { key: "safeMode.locked" }))).toBe(false);
    expect(ability.can("write", subject("settings", { key: "other" }))).toBe(true);
  });
});
