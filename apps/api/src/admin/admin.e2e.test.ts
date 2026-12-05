import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import {
  abilityFromRules,
  adminUserSchema,
  auditPageSchema,
  meSchema,
  type PermissionAction,
  type PermissionResource,
  postPageSchema,
  settingListSchema,
  settingStateSchema,
} from "@unibooru/schemas";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import type { MailBox } from "../../test/mail-box";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import { PolicyWriter } from "../authz/policy-writer";

const WEB = "http://localhost:5173";
const ROOT = "root@example.test";

let database: TestDatabase;
let upstream: FakeDanbooru;
let app: NestFastifyApplication;
let mail: MailBox;
let pool: Pool;
let counter = 0;

beforeAll(async () => {
  database = await createTestDatabase();
  upstream = await startFakeDanbooru();
  pool = new Pool({ connectionString: database.url, max: 2 });
  ({ app, mail } = await createTestApp(
    { DANBOORU_BASE_URL: upstream.url, ADMIN_EMAILS: [ROOT, "second-root@example.test"] },
    { databaseUrl: database.url, safeModeLocked: "shipped-default" }
  ));
});

afterAll(async () => {
  await app.close();
  await pool.end();
  await upstream.close();
  await database.drop();
});

type Method = "GET" | "POST" | "PUT" | "DELETE";

function browser() {
  const jar = new Map<string, string>();
  const call = async (method: Method, url: string, body?: unknown) => {
    const response = await app.inject({
      method,
      url,
      headers: {
        origin: WEB,
        cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });

    for (const cookie of response.cookies) {
      jar.set(cookie.name, cookie.value);
    }

    return response;
  };

  return call;
}

type Call = ReturnType<typeof browser>;
type Person = { id: string; email: string; call: Call };

async function person(email = `person${++counter}@example.test`): Promise<Person> {
  const call = browser();
  const username = email.split("@")[0]?.replace(/[^a-z0-9]/g, "") ?? "x";

  await call("POST", "/auth/sign-up/email", {
    name: username,
    username,
    email,
    password: "correct horse battery",
    adultConfirmed: true,
    callbackURL: `${WEB}/login`,
  });
  const link = new URL(mail.linkTo(email));

  await call("GET", `${link.pathname.replace(/^\/api/, "")}${link.search}`);

  const { account } = meSchema.parse((await call("GET", "/me")).json());

  if (!account) {
    throw new Error(`${email} did not end up signed in`);
  }

  return { id: account.id, email, call };
}

let rootPerson: Person | undefined;

/** The owner ADMIN_EMAILS made on its first request. */
async function root() {
  rootPerson ??= await person(ROOT);

  return rootPerson;
}

const can = async <R extends PermissionResource>(call: Call, action: PermissionAction<R>, resource: R) => {
  const { permissions } = meSchema.parse((await call("GET", "/me")).json());

  return abilityFromRules(permissions.rules).can(action, resource);
};

const assign = (actor: Person, target: Person, role: string, body: object = {}) =>
  actor.call("PUT", `/admin/users/${target.id}/roles/${role}`, { reason: "test", ...body });

const grant = (actor: Person, target: Person, permission: string, body: object = {}) =>
  actor.call("PUT", `/admin/users/${target.id}/permissions/${permission}`, { effect: "allow", reason: "test", ...body });

describe("bootstrap", () => {
  it("makes the first verified ADMIN_EMAILS Account owner, and nobody after that", async () => {
    const owner = await root();

    expect(await can(owner.call, "assign-owner", "role")).toBe(true);

    const late = await person("second-root@example.test");

    expect(await can(late.call, "assign-owner", "role")).toBe(false);
    expect(await can(late.call, "use", "personal-data")).toBe(true);

    const audit = auditPageSchema.parse((await owner.call("GET", "/admin/audit?action=owner.bootstrap")).json());

    expect(audit.items.map((entry) => entry.target)).toEqual([owner.id]);
  });
});

describe("enforcement", () => {
  it("answers 401 to a visitor and 403 to a member, and audits the denial", async () => {
    const member = await person();

    expect((await browser()("GET", "/admin/users")).statusCode).toBe(401);
    expect((await member.call("GET", "/admin/users")).statusCode).toBe(403);

    const audit = auditPageSchema.parse((await (await root()).call("GET", `/admin/audit?actor=${member.id}`)).json());

    expect(audit.items[0]).toMatchObject({ action: "access.denied", target: "account:read", actorId: member.id });
  });

  it("lists users with their roles, searched and paged", async () => {
    const owner = await root();
    const page = (await owner.call("GET", "/admin/users?q=ROOT&pageSize=1")).json<{ items: unknown[]; total: number }>();

    expect(page.total).toBe(2);
    expect(page.items).toHaveLength(1);
    expect(adminUserSchema.parse(page.items[0]).roles.map((assignment) => assignment.role)).toEqual(["owner"]);
  });
});

describe("safeguards", () => {
  it("refuses privilege escalation: an admin cannot hand out owner or what it does not hold", async () => {
    const owner = await root();
    const admin = await person();
    const target = await person();

    expect((await assign(owner, admin, "admin")).statusCode).toBe(200);
    expect((await assign(admin, target, "owner")).statusCode).toBe(403);
    expect((await grant(admin, target, "role:assign-owner")).statusCode).toBe(403);
    expect((await admin.call("DELETE", `/admin/users/${owner.id}/roles/owner`)).statusCode).toBe(403);
    expect((await grant(admin, target, "content:view-unrestricted")).statusCode).toBe(200);
    expect((await assign(admin, target, "moderator")).statusCode).toBe(200);
  });

  it("never leaves the instance without a permanent owner", async () => {
    const owner = await root();
    const inAnHour = new Date(Date.now() + 3_600_000).toISOString();

    const alone = await owner.call("DELETE", `/admin/users/${owner.id}/roles/owner`);

    expect(alone.statusCode).toBe(409);
    expect(alone.json()).toMatchObject({ code: "conflict" });
    expect((await assign(owner, owner, "owner", { expiresAt: inAnHour })).statusCode).toBe(409);
    expect(await can(owner.call, "assign-owner", "role")).toBe(true);

    const heir = await person();

    expect((await assign(owner, heir, "owner")).statusCode).toBe(200);
    expect((await heir.call("DELETE", `/admin/users/${heir.id}/roles/owner?reason=handing%20back`)).statusCode).toBe(200);
  });

  it("takes a revocation into account on the very next request", async () => {
    const owner = await root();
    const reader = await person();

    expect((await reader.call("GET", "/admin/settings")).statusCode).toBe(403);
    expect((await grant(owner, reader, "settings:read")).statusCode).toBe(200);
    expect((await reader.call("GET", "/admin/settings")).statusCode).toBe(200);
    expect((await owner.call("DELETE", `/admin/users/${reader.id}/permissions/settings:read`)).statusCode).toBe(200);
    expect((await reader.call("GET", "/admin/settings")).statusCode).toBe(403);
  });

  it("lets an explicit deny beat a role's allow", async () => {
    const owner = await root();
    const admin = await person();

    await assign(owner, admin, "admin");
    expect((await admin.call("GET", "/admin/roles")).statusCode).toBe(200);
    expect((await grant(owner, admin, "role:read", { effect: "deny" })).statusCode).toBe(200);
    expect((await admin.call("GET", "/admin/roles")).statusCode).toBe(403);
  });

  it("ignores a grant once it expires, before any sweep, and the sweep then removes and audits it", async () => {
    const owner = await root();
    const reader = await person();
    const soon = new Date(Date.now() + 1500).toISOString();

    expect((await grant(owner, reader, "settings:read", { expiresAt: soon })).statusCode).toBe(200);
    expect((await reader.call("GET", "/admin/settings")).statusCode).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 1700));
    expect((await reader.call("GET", "/admin/settings")).statusCode).toBe(403);

    expect(await app.get(PolicyWriter).sweepExpired()).toBeGreaterThanOrEqual(1);

    const audit = auditPageSchema.parse((await owner.call("GET", "/admin/audit?action=grant.expire")).json());

    expect(audit.items.some((entry) => entry.target === reader.id && entry.actorId === null)).toBe(true);
  });

  it("refuses an expiry in the past", async () => {
    const owner = await root();
    const target = await person();

    expect((await grant(owner, target, "settings:read", { expiresAt: "2020-01-01T00:00:00Z" })).statusCode).toBe(400);
  });

  it("needs a fresh sign-in for a step-up action", async () => {
    const owner = await root();
    const target = await person();

    await pool.query(`update session set created_at = now() - interval '1 hour' where user_id = $1`, [owner.id]);

    try {
      const stale = await assign(owner, target, "moderator");

      expect(stale.statusCode).toBe(403);
      expect(stale.json()).toMatchObject({ code: "step_up_required" });
      expect((await owner.call("GET", "/admin/users")).statusCode).toBe(200);
    } finally {
      await pool.query(`update session set created_at = now() where user_id = $1`, [owner.id]);
    }
  });

  it("records who did what, with the request id, in an audit log nobody can rewrite", async () => {
    const owner = await root();
    const page = auditPageSchema.parse((await owner.call("GET", "/admin/audit?action=role.assign&limit=2")).json());

    expect(page.items).toHaveLength(2);
    expect(page.items[0]).toMatchObject({ actorId: owner.id, actorUsername: "root", reason: "test" });
    expect(page.items[0]?.requestId).toBeTruthy();
    expect(page.nextCursor).not.toBeNull();

    const next = auditPageSchema.parse(
      (await owner.call("GET", `/admin/audit?action=role.assign&limit=2&cursor=${page.nextCursor}`)).json()
    );

    expect(Number(next.items[0]?.id)).toBeLessThan(Number(page.items[1]?.id));
    await expect(pool.query("delete from admin_audit")).rejects.toThrow();
  });
});

describe("instance settings", () => {
  it("reads, writes with a version check, validates, and audits", async () => {
    const owner = await root();
    const before = settingListSchema.parse((await owner.call("GET", "/admin/settings")).json());

    expect(before.items).toEqual([expect.objectContaining({ key: "safeMode.locked", value: true, source: "default", version: 0 })]);
    expect((await owner.call("PUT", "/admin/settings/safeMode.locked", { value: "yes", version: 0 })).statusCode).toBe(400);

    const written = settingStateSchema.parse(
      (await owner.call("PUT", "/admin/settings/safeMode.locked", { value: false, version: 0, reason: "launch" })).json()
    );

    expect(written).toMatchObject({ value: false, source: "database", version: 1, updatedBy: owner.id });

    const stale = await owner.call("PUT", "/admin/settings/safeMode.locked", { value: true, version: 0 });

    expect(stale.statusCode).toBe(409);
    expect((await owner.call("PUT", "/admin/settings/safeMode.locked", { value: true, version: 1 })).statusCode).toBe(200);

    const audit = auditPageSchema.parse((await owner.call("GET", "/admin/audit?action=setting.write")).json());

    expect(audit.items.map((entry) => entry.after)).toEqual([{ value: true }, { value: false }]);
    expect(audit.items[1]?.before).toEqual({ value: true, source: "default" });
  });
});

const ratings = async (call: Call) =>
  postPageSchema.parse((await call("GET", "/posts?limit=100")).json()).items.map((post) => post.rating);
const seesUnsafe = async (call: Call) => (await ratings(call)).some((rating) => rating !== "g");

async function setLocked(locked: boolean) {
  const owner = await root();
  const [current] = settingListSchema.parse((await owner.call("GET", "/admin/settings")).json()).items;
  const response = await owner.call("PUT", "/admin/settings/safeMode.locked", { value: locked, version: current?.version });

  expect(response.statusCode).toBe(200);
}

describe("Safe mode as a policy", () => {
  it("matches the matrix of viewer x lock", async () => {
    const owner = await root();
    const user = await person();
    const granted = await person();
    const admin = await person();

    await setLocked(false);

    for (const each of [user, granted, admin]) {
      expect((await each.call("POST", "/preferences/safe-mode/disable", { confirmAdult: true })).statusCode).toBe(200);
    }

    await grant(owner, granted, "content:view-unrestricted");
    await assign(owner, admin, "admin");

    const viewers: [string, Call][] = [
      ["anonymous", browser()],
      ["user", user.call],
      ["user with a direct grant", granted.call],
      ["admin", admin.call],
    ];
    const matrix: Record<string, string> = {};

    for (const locked of [false, true]) {
      await setLocked(locked);

      for (const [name, call] of viewers) {
        matrix[`${name}, ${locked ? "locked" : "unlocked"}`] = (await seesUnsafe(call)) ? "every rating" : "safe";
      }
    }

    expect(matrix).toEqual({
      "anonymous, unlocked": "safe",
      "user, unlocked": "every rating",
      "user with a direct grant, unlocked": "every rating",
      "admin, unlocked": "every rating",
      "anonymous, locked": "safe",
      "user, locked": "safe",
      "user with a direct grant, locked": "every rating",
      "admin, locked": "every rating",
    });

    const me = meSchema.parse((await user.call("GET", "/me")).json());

    expect(me.preferences?.safeModeLocked).toBe(true);
    expect((await user.call("POST", "/preferences/safe-mode/disable", { confirmAdult: true })).statusCode).toBe(403);

    await setLocked(false);
  });
});
