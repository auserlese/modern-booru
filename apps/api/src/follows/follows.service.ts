import { Inject, Injectable, Logger } from "@nestjs/common";
import { followKey } from "@unibooru/query";
import {
  FOLLOWS_MAX,
  type CreateFollow,
  type Follow,
  type FollowList,
  followKindSchema,
  followStateSchema,
  type SourceId,
  sourceIdSchema,
} from "@unibooru/schemas";
import { and, asc, count, eq, sql } from "drizzle-orm";

import type { Database } from "../db/db.module";
import { followTargets, follows } from "../db/schema";
import { DB } from "../db/tokens";
import { isUniqueViolation } from "../personal/unique-violation";
import { SourceError } from "../sources/errors";
import { planQuery } from "../sources/query-plan";
import type { SourceRegistry } from "../sources/registry";
import { SOURCE_REGISTRY } from "../sources/tokens";
import type { FollowScheduler } from "./follow-scheduler";
import { FOLLOW_SCHEDULER } from "./tokens";

type Joined = { follow: typeof follows.$inferSelect; target: typeof followTargets.$inferSelect };

const toFollow = ({ follow, target }: Joined): Follow => ({
  id: follow.id,
  source: sourceIdSchema.parse(target.source),
  kind: followKindSchema.parse(follow.kind),
  q: follow.q,
  raw: target.raw,
  key: target.key,
  state: followStateSchema.parse(target.state),
  polledAt: target.polledAt?.toISOString() ?? null,
  createdAt: follow.createdAt.toISOString(),
});

/** An Account's Follows. Each is joined to the shared target the poller reads; every query goes through the owner's id. */
@Injectable()
export class FollowsService {
  private readonly log = new Logger("Follows");

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(FOLLOW_SCHEDULER) private readonly scheduler: FollowScheduler
  ) {}

  async list(accountId: string): Promise<FollowList> {
    const rows = await this.db
      .select({ follow: follows, target: followTargets })
      .from(follows)
      .innerJoin(followTargets, eq(follows.targetId, followTargets.id))
      .where(eq(follows.userId, accountId))
      .orderBy(asc(follows.createdAt), asc(follows.id));

    return { items: rows.map(toFollow) };
  }

  /** The Account's Follow of a target, matched by the key the target is stored under, or null. */
  async find(accountId: string, target: { source: SourceId; q: string; raw: boolean }): Promise<{ id: string } | null> {
    const [row] = await this.db
      .select({ id: follows.id })
      .from(follows)
      .innerJoin(followTargets, eq(follows.targetId, followTargets.id))
      .where(
        and(
          eq(follows.userId, accountId),
          eq(followTargets.source, target.source),
          eq(followTargets.key, followKey(target.q, target.raw))
        )
      );

    return row ?? null;
  }

  async create(accountId: string, input: CreateFollow): Promise<Follow> {
    const raw = input.kind === "search" && input.raw;
    const adapter = this.registry.get(input.source);
    const [{ total } = { total: 0 }] = await this.db
      .select({ total: count() })
      .from(follows)
      .where(eq(follows.userId, accountId));

    if (total >= FOLLOWS_MAX) {
      throw new SourceError("limit_reached", "There are too many follows.");
    }

    if (!raw) {
      // The same compile a search runs, so a Query the Source cannot take is refused now and not on every poll.
      const plan = await planQuery({
        q: input.q,
        raw,
        safe: false,
        capabilities: adapter.query,
        knowledge: (names) => adapter.tagKnowledge(names),
      });

      // Polls read without a key, so past the keyless limit only the Source can say whether it takes the Query:
      // it is asked once now, and its refusal (`tag_limit_exceeded`) is the answer, not a follow that never updates.
      if (plan.overLimit && !plan.empty) {
        await adapter.listPosts({ query: plan.upstream, cursor: null, limit: 1, safe: false });
      }
    }

    const key = followKey(input.q, raw);

    await this.db
      .insert(followTargets)
      .values({ source: input.source, key, q: input.q, raw })
      .onConflictDoNothing();

    const [target] = await this.db
      .select()
      .from(followTargets)
      .where(and(eq(followTargets.source, input.source), eq(followTargets.key, key)));

    if (!target) {
      throw new Error("A follow target just stored is missing.");
    }

    try {
      const [row] = await this.db
        .insert(follows)
        .values({
          userId: accountId,
          targetId: target.id,
          kind: input.kind,
          q: input.q,
          sinceId: target.highWater,
        })
        .returning();

      if (!row) {
        throw new Error("Insert returned no row.");
      }

      if (target.highWater === null) {
        await this.scheduler.requestPoll(target.id).catch((error: unknown) => {
          // The tick finds the target anyway; the first read is only a little later.
          this.log.warn(`could not queue the first poll: ${error instanceof Error ? error.message : "unknown"}`);
        });
      }

      return toFollow({ follow: row, target });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new SourceError("conflict", "You already follow this.");
      }

      throw error;
    }
  }

  async remove(accountId: string, id: string): Promise<void> {
    const removed = await this.db
      .delete(follows)
      .where(and(eq(follows.id, id), eq(follows.userId, accountId)))
      .returning({ targetId: follows.targetId });
    const [gone] = removed;

    if (!gone) {
      throw new SourceError("not_found", "No such follow.");
    }

    // Nobody left watching: the search stops being polled and its feed rows go with it.
    await this.db
      .delete(followTargets)
      .where(
        and(
          eq(followTargets.id, gone.targetId),
          sql`not exists (select 1 from ${follows} where ${follows.targetId} = ${followTargets.id})`
        )
      );
  }
}
