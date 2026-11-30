/* oxlint-disable */
// Times the stages For You repeats on every request: load ratings, build the model, read tag counts, apply rarity.
//
//   pnpm --filter @unibooru/api exec tsx --env-file=../../.env scripts/taste-bench.ts [runs]
import { performance } from "node:perf_hooks";
import { Pool } from "pg";

import { buildModel, weightOf, withRarity, type Rated } from "../src/taste/taste-model";

type TasteTag = Rated["tags"][number];
type Row = { post_id: string; kind: "favorite" | "vote"; value: number; reason: string | null; tags: TasteTag[] | null; updated_at: Date };

const runs = Number(process.argv[2] ?? 7);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const BATCH = 5000;

function ratedOf(rows: Row[]): Rated[] {
  const byPost = new Map<string, { favorite: 0 | 1; vote: -1 | 0 | 1; quality: boolean; at: Date; tags: TasteTag[] | null }>();

  for (const row of rows) {
    const entry = byPost.get(row.post_id) ?? { favorite: 0, vote: 0, quality: false, at: row.updated_at, tags: null };

    if (row.kind === "favorite") {
      entry.favorite = row.value === 1 ? 1 : 0;
    } else {
      entry.vote = row.value === 1 ? 1 : row.value === -1 ? -1 : 0;
      entry.quality = row.reason === "quality";
    }

    entry.tags ??= row.tags;
    entry.at = entry.at > row.updated_at ? entry.at : row.updated_at;
    byPost.set(row.post_id, entry);
  }

  return [...byPost]
    .filter(([, entry]) => entry.tags !== null && weightOf(entry) !== 0)
    .map(([postId, entry]) => Object.assign({}, entry, { postId, tags: entry.tags ?? [] }));
}

async function counts(source: string, names: string[]): Promise<Record<string, number>> {
  const found: Record<string, number> = {};

  for (let at = 0; at < names.length; at += BATCH) {
    const { rows } = await pool.query<{ name: string; post_count: number }>(
      "select name, post_count from tags where source = $1 and name = any($2)",
      [source, names.slice(at, at + BATCH)]
    );

    for (const row of rows) {
      found[row.name] = row.post_count;
    }
  }

  return found;
}

const median = (xs: number[]) => xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const fmt = (xs: number[]) => `${median(xs).toFixed(1)} ms (${Math.min(...xs).toFixed(1)}-${Math.max(...xs).toFixed(1)})`;

const { rows: accounts } = await pool.query<{ account_id: string; source: string; n: string }>(
  "select account_id, source, count(*) n from post_actions where tags is not null group by 1, 2 order by n desc limit 3"
);

for (const { account_id: accountId, source, n } of accounts) {
  const stages = { load: [] as number[], group: [] as number[], build: [] as number[], counts: [] as number[], rarity: [] as number[], serialize: [] as number[] };
  let tagsInModel = 0;
  let known = 0;
  let size = 0;

  for (let run = 0; run < runs; run += 1) {
    let t = performance.now();
    const { rows } = await pool.query<Row>(
      "select post_id, kind, value, reason, tags, updated_at from post_actions where account_id = $1 and source = $2",
      [accountId, source]
    );

    stages.load.push(performance.now() - t);
    t = performance.now();
    const rated = ratedOf(rows);

    stages.group.push(performance.now() - t);
    t = performance.now();
    const model = buildModel(rated);

    stages.build.push(performance.now() - t);
    const names = [...model.affinities.values()].toSorted((a, b) => Math.abs(b.affinity) - Math.abs(a.affinity)).map((a) => a.name);

    t = performance.now();
    const found = await counts(source, names);

    stages.counts.push(performance.now() - t);
    t = performance.now();
    const ranked = withRarity(model, found);

    stages.rarity.push(performance.now() - t);
    t = performance.now();
    const json = JSON.stringify({ ...ranked, affinities: [...ranked.affinities], rarity: [...ranked.rarity], pairs: [...ranked.pairs] });

    JSON.parse(json);
    stages.serialize.push(performance.now() - t);
    tagsInModel = names.length;
    known = Object.keys(found).length;
    size = json.length;
  }

  const total = Object.entries(stages).filter(([key]) => key !== "serialize").map(([, xs]) => median(xs)).reduce((a, b) => a + b, 0);

  console.log(`\n${source}: ${n} tagged actions, ${tagsInModel} tags in the model, ${known} found in the catalog, ${runs} runs`);
  for (const [stage, xs] of Object.entries(stages)) {
    console.log(`  ${stage.padEnd(9)} ${fmt(xs)}`);
  }
  console.log(`  total (no serialize) ${total.toFixed(1)} ms, model JSON ${(size / 1024).toFixed(0)} KiB`);
}

await pool.end();
