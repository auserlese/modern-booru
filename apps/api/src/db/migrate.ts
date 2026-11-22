import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { parseEnv } from "../config/env";

async function run() {
  const pool = new Pool({ connectionString: parseEnv(process.env).DATABASE_URL });

  try {
    await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  } finally {
    await pool.end();
  }
}

void run();
