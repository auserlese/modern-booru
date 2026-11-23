import { randomBytes } from "node:crypto";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/** The compose Postgres (`pnpm dev:services`); override with TEST_DATABASE_ADMIN_URL, a URL that may CREATE DATABASE. */
const ADMIN_URL =
  process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://nocturne:nocturne-dev@localhost:5433/postgres";

export type TestDatabase = { url: string; drop: () => Promise<void> };

/**
 * A throwaway database with every migration applied, named `nocturne_test_<random>` so test files running in
 * parallel never share state and the dev database is never touched. `drop` removes it.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `nocturne_test_${randomBytes(6).toString("hex")}`;
  const admin = new Pool({ connectionString: ADMIN_URL, max: 1 });

  try {
    await admin.query(`CREATE DATABASE ${name}`);
  } catch (error) {
    await admin.end();
    throw new Error(
      `Cannot create a test database on ${new URL(ADMIN_URL).host}. Start Postgres with \`pnpm dev:services\` or set TEST_DATABASE_ADMIN_URL.`,
      { cause: error }
    );
  }

  const url = new URL(ADMIN_URL);

  url.pathname = `/${name}`;

  const pool = new Pool({ connectionString: url.toString(), max: 1 });

  try {
    await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  } finally {
    await pool.end();
  }

  return {
    url: url.toString(),
    drop: async () => {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}
