// Compares the two live For You rankings on the real feed: the control arm (no context term) against the context arm.
// A pick is liked when the Account later gave its Post a Favorite or an up Vote. Posts served before arms existed are
// reported on their own and never enter the comparison.
//
//   pnpm exec tsx --env-file=../../.env scripts/for-you-live.ts [--account <username>] [--source <id>]
import { parseArgs } from "node:util";

import { Pool } from "pg";
import { z } from "zod";

const Z_95 = 1.96;
const Z_POWER_80 = 0.8416;
const TARGET_DIFFERENCE = 0.005;
const ARMS = ["control", "context", "before arms"] as const;

type Arm = (typeof ARMS)[number];
type Tally = { served: number; liked: number; seen: number; likedSeen: number };
type Rate = { n: number; hits: number };

const rowSchema = z.object({
  source: z.string(),
  arm: z.string().nullable(),
  served: z.number(),
  liked: z.number(),
  seen: z.number(),
  liked_seen: z.number(),
});

const LIKED = `exists (select 1 from post_actions a where a.account_id = p.account_id and a.post_id = p.post_id and ((a.kind = 'favorite' and a.value = 1) or (a.kind = 'vote' and a.value = 1)))`;

function wilson({ n, hits }: Rate): [number, number] | null {
  if (n === 0) {
    return null;
  }

  const p = hits / n;
  const z2 = Z_95 ** 2;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (Z_95 * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);

  return [centre - half, centre + half];
}

function difference(context: Rate, control: Rate): [number, number, number] | null {
  if (context.n === 0 || control.n === 0) {
    return null;
  }

  const a = context.hits / context.n;
  const b = control.hits / control.n;
  const error = Math.sqrt((a * (1 - a)) / context.n + (b * (1 - b)) / control.n);

  return [a - b, a - b - Z_95 * error, a - b + Z_95 * error];
}

const percent = (value: number) => `${(100 * value).toFixed(1)}%`;
const points = (value: number) => `${value >= 0 ? "+" : ""}${(100 * value).toFixed(1)} pp`;
const interval = (range: [number, number] | null) =>
  range ? `[${percent(range[0])}, ${percent(range[1])}]` : "n/a";
const rateText = (rate: Rate) =>
  rate.n === 0 ? "n/a" : `${percent(rate.hits / rate.n)} ${interval(wilson(rate))}`;

function verdict(result: [number, number, number] | null): string {
  if (!result || (result[1] <= 0 && result[2] >= 0)) {
    return "not distinguishable yet";
  }

  return result[1] > 0 ? "context better" : "control better";
}

function differenceLine(label: string, context: Rate, control: Rate): string {
  const result = difference(context, control);

  if (!result) {
    return `${label}: n/a (an arm has nothing to count yet)`;
  }

  return `${label}: context minus control ${points(result[0])} [${points(result[1])}, ${points(result[2])}], ${verdict(result)}`;
}

/** Posts needed per arm to see a 0.5 pp gap at the pooled rate, two-sided 95% confidence, 80% power. */
function neededPerArm(control: Rate, context: Rate): number | null {
  const n = control.n + context.n;

  if (n === 0 || control.hits + context.hits === 0) {
    return null;
  }

  const p = (control.hits + context.hits) / n;
  const q = Math.min(1, p + TARGET_DIFFERENCE);
  const variance = p * (1 - p) + q * (1 - q);

  return Math.ceil(((Z_95 + Z_POWER_80) ** 2 * variance) / TARGET_DIFFERENCE ** 2);
}

function waitLine(label: string, control: Rate, context: Rate, have: [number, number]): string {
  const needed = neededPerArm(control, context);

  if (needed === null) {
    return `${label}: no likes yet, so no estimate`;
  }

  const more = (served: number) => Math.max(0, needed - served);

  return `${label}: ${needed} per arm to detect 0.5 pp, so ${more(have[0])} more control and ${more(have[1])} more context`;
}

async function main() {
  const { values } = parseArgs({
    options: { account: { type: "string" }, source: { type: "string" } },
  });
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const { rows: accounts } = await pool.query(
      values.account
        ? `select a.account_id, u.username from post_actions a join "user" u on u.id = a.account_id where u.username = $1 group by 1, 2`
        : `select a.account_id, u.username, count(*) n from post_actions a join "user" u on u.id = a.account_id group by 1, 2 order by n desc limit 1`,
      values.account ? [values.account] : []
    );
    const account = z
      .object({ account_id: z.string(), username: z.string().nullable() })
      .safeParse(accounts[0]);

    if (!account.success) {
      process.stdout.write("No Account with ratings found.\n");

      return;
    }

    const { rows } = await pool.query(
      `select p.source, p.arm,
         count(*)::int as served,
         count(*) filter (where ${LIKED})::int as liked,
         count(*) filter (where p.seen_at is not null)::int as seen,
         count(*) filter (where p.seen_at is not null and ${LIKED})::int as liked_seen
       from for_you_picks p
       where p.account_id = $1 and ($2::text is null or p.source = $2)
       group by p.source, p.arm order by p.source`,
      [account.data.account_id, values.source ?? null]
    );
    const bySource = new Map<string, Map<Arm, Tally>>();

    for (const row of z.array(rowSchema).parse(rows)) {
      const arms = bySource.get(row.source) ?? new Map<Arm, Tally>();
      const arm: Arm = row.arm === "control" || row.arm === "context" ? row.arm : "before arms";

      arms.set(arm, {
        served: row.served,
        liked: row.liked,
        seen: row.seen,
        likedSeen: row.liked_seen,
      });
      bySource.set(row.source, arms);
    }

    process.stdout.write(
      `For You live arms for ${account.data.username ?? account.data.account_id}\n`
    );

    if (bySource.size === 0) {
      process.stdout.write("No picks served yet.\n");
    }

    for (const [source, arms] of bySource) {
      const tally = (arm: Arm): Tally =>
        arms.get(arm) ?? { served: 0, liked: 0, seen: 0, likedSeen: 0 };
      const hit = (arm: Arm): Rate => ({ n: tally(arm).served, hits: tally(arm).liked });
      const seenHit = (arm: Arm): Rate => ({ n: tally(arm).seen, hits: tally(arm).likedSeen });

      process.stdout.write(`\n${source}\n`);

      for (const arm of ARMS) {
        const t = tally(arm);

        process.stdout.write(
          `  ${arm.padEnd(12)} served ${t.served}, liked ${t.liked}, hit rate ${rateText(hit(arm))}; seen ${t.seen}, liked among seen ${t.likedSeen}, rate ${rateText(seenHit(arm))}\n`
        );
      }

      process.stdout.write(
        `  ${differenceLine("served hit rate", hit("context"), hit("control"))}\n`
      );
      process.stdout.write(
        `  ${differenceLine("seen hit rate", seenHit("context"), seenHit("control"))}\n`
      );
      process.stdout.write(
        `  ${waitLine("served", hit("control"), hit("context"), [tally("control").served, tally("context").served])}\n`
      );
      process.stdout.write(
        `  ${waitLine("seen", seenHit("control"), seenHit("context"), [tally("control").seen, tally("context").seen])}\n`
      );
    }
  } finally {
    await pool.end();
  }
}

void main();
