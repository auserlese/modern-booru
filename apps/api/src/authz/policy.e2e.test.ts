import { permissionKeys, permissionEntry, systemRoleKeys } from "@unibooru/schemas";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import { createDatabase } from "../db/db.module";
import { accountRole, authzVersion, user } from "../db/schema";
import { Authorizer } from "./authorizer";
import { PolicyStore } from "./policy-store";

let database: TestDatabase;
let pool: Pool;
let authorizer: Authorizer;
let db: ReturnType<typeof createDatabase>;

beforeAll(async () => {
  database = await createTestDatabase();
  pool = new Pool({ connectionString: database.url, max: 2 });
  db = createDatabase(pool);
  authorizer = new Authorizer(new PolicyStore(db));
});

afterAll(async () => {
  await pool.end();
  await database.drop();
});

async function accountWith(roleKey: string | null) {
  const id = `acct-${roleKey ?? "none"}-${Math.random().toString(36).slice(2)}`;

  await db.insert(user).values({ id, name: id, email: `${id}@example.test` });

  if (roleKey && roleKey !== "member") {
    await db.insert(accountRole).values({ accountId: id, roleKey });
  }

  return id;
}

describe("seeded policy", () => {
  it("matches the committed permission matrix (catalog x system roles)", async () => {
    const holders = await Promise.all(systemRoleKeys.map(async (roleKey) => [roleKey, await accountWith(roleKey)] as const));
    const width = Math.max(...permissionKeys.map((key) => key.length));
    const lines = [`${"".padEnd(width)}  ${systemRoleKeys.map((key) => key.padEnd(9)).join(" ")}`.trimEnd()];

    for (const permission of permissionKeys) {
      const { action, resource } = permissionEntry(permission);
      const cells = await Promise.all(
        holders.map(async ([, id]) => ((await authorizer.can({ kind: "account", id }, action, resource)) ? "allow" : "-").padEnd(9))
      );

      lines.push(`${permission.padEnd(width)}  ${cells.join(" ")}`.trimEnd());
    }

    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__snapshots__/permission-matrix.txt");
  });

  it("names only catalog permissions", async () => {
    expect(await new PolicyStore(db).orphans()).toEqual([]);
  });

  it("reports a policy row that names something outside the catalog", async () => {
    await pool.query(`insert into role (key, name) values ('stray', 'Stray')`);
    await pool.query(`insert into role_permission (role_key, action, resource, effect) values ('stray', 'fly', 'kite', 'allow')`);

    try {
      expect(await new PolicyStore(db).orphans()).toEqual(["kite:fly"]);
    } finally {
      await pool.query(`delete from role where key = 'stray'`);
    }
  });

  it("denies everything to a visitor and to a service token", async () => {
    expect(await authorizer.can(null, "use", "personal-data")).toBe(false);
    expect(await authorizer.can({ kind: "service-token", id: "t" }, "use", "personal-data")).toBe(false);
  });

  it("ignores an expired role assignment", async () => {
    const id = await accountWith(null);

    await db.insert(accountRole).values({ accountId: id, roleKey: "admin", expiresAt: new Date(Date.now() - 1000) });

    expect(await authorizer.can({ kind: "account", id }, "write", "settings")).toBe(false);
  });

  it("recompiles after a version bump, and not before", async () => {
    const id = await accountWith(null);
    const principal = { kind: "account" as const, id };

    expect(await authorizer.can(principal, "write", "settings")).toBe(false);
    await db.insert(accountRole).values({ accountId: id, roleKey: "admin" });
    expect(await authorizer.can(principal, "write", "settings")).toBe(false);
    await db.update(authzVersion).set({ version: (await new PolicyStore(db).version()) + 1 });
    expect(await authorizer.can(principal, "write", "settings")).toBe(true);
  });
});

describe("admin_audit", () => {
  it("is append-only: inserts work, updates, deletes and truncates are refused", async () => {
    await pool.query(`insert into admin_audit (action, target) values ('setting.write', 'x')`);

    await expect(pool.query(`update admin_audit set target = 'y'`)).rejects.toThrow(/append-only|permission denied/);
    await expect(pool.query(`delete from admin_audit`)).rejects.toThrow(/append-only|permission denied/);
    await expect(pool.query(`truncate admin_audit`)).rejects.toThrow(/append-only|permission denied/);
  });
});
