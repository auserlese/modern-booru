/* oxlint-disable */
// Times TasteService's model step cold (rebuilt) against warm (kept), the way every For You page and profile read pays for it.
//
//   pnpm --filter @unibooru/api exec tsx --env-file=../../.env scripts/taste-bench-cache.ts [runs]
import { performance } from "node:perf_hooks";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "../src/db/schema";
import { TasteService } from "../src/taste/taste.service";

type Probe = { models: Map<string, unknown>; modelOf(viewer: unknown, accountId: string, source: string): Promise<{ model: { liked: number } }> };

const runs = Number(process.argv[2] ?? 7);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const service = new TasteService(drizzle(pool, { schema }) as never, null as never, null as never);
const probe = service as unknown as Probe;
const median = (xs: number[]) => xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const fmt = (xs: number[]) => `${median(xs).toFixed(1)} ms (${Math.min(...xs).toFixed(1)}-${Math.max(...xs).toFixed(1)})`;
const { rows } = await pool.query<{ account_id: string; source: string }>(
  "select account_id, source from post_actions where tags is not null group by 1, 2 order by count(*) desc limit 3"
);

for (const { account_id: accountId, source } of rows) {
  const cold: number[] = [];
  const warm: number[] = [];
  let liked = 0;

  for (let run = 0; run < runs; run += 1) {
    probe.models.clear();

    let t = performance.now();
    const built = await probe.modelOf(null, accountId, source);

    cold.push(performance.now() - t);
    t = performance.now();

    const kept = await probe.modelOf(null, accountId, source);

    warm.push(performance.now() - t);
    liked = kept.model.liked;

    if (kept.model !== built.model) {
      throw new Error("the warm read did not return the kept model");
    }
  }

  console.log(`${source}: ${liked} liked, ${runs} runs, cold ${fmt(cold)}, warm ${fmt(warm)}`);
}

await pool.end();
