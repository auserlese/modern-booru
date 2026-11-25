import { Inject, Injectable, Logger } from "@nestjs/common";
import { type ApiErrorCode, sourceIdSchema } from "@nocturne/schemas";
import { matches } from "@nocturne/query";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import type { Database } from "../db/db.module";
import { feedItems, feedSeen, followTargets, follows } from "../db/schema";
import { DB } from "../db/tokens";
import type { SourcePost } from "../sources/adapter";
import { SourceError } from "../sources/errors";
import { planQuery, toMatchable } from "../sources/query-plan";
import type { SourceRegistry } from "../sources/registry";
import { SOURCE_REGISTRY } from "../sources/tokens";
import { nextPollAt, stateAfterFailure } from "./schedule";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";

type Target = typeof followTargets.$inferSelect;

const PAGE_SIZE = 40;
/** Upstream pages one poll reads: enough to catch up after a quiet gap, few enough to stay polite. */
const MAX_PAGES = 3;
const BASELINE_POSTS = 20;
/** A worker that dies mid-poll leaves its target claimed for this long; then another worker takes it. */
const LEASE_MS = inMilliseconds(5, TIME_UNIT.MINUTE);
const DUE_BATCH = 25;
const SEEN_KEEP_DAYS = 90;

/** What a rerun cannot cure: the Query itself is the problem, or the Source wants a key polling does not have. */
const PERMANENT = new Set<ApiErrorCode>([
  "invalid_query",
  "unsupported_query",
  "tag_limit_exceeded",
  "credentials_required",
  "credentials_unsupported",
]);

const claimedSchema = z.array(z.object({ id: z.string() }));

export type DueOptions = { now?: Date; force?: boolean };

/**
 * Reads the Source for each followed search that is due, once however many Accounts follow it, and files what
 * it finds under the search. Polling is anonymous or with the server's key, never an Account's own, so what it
 * finds is the same for everyone who follows; a Source that needs a key nobody configured is `needs_credentials`.
 * A poll converges: rows are inserted if missing and the high-water mark only moves up, so running it twice
 * against an unchanged Source leaves the same state.
 */
@Injectable()
export class FollowPoller {
  private readonly log = new Logger("Follows");

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(ENV)
    private readonly env: Pick<
      Env,
      | "FOLLOW_POLL_INTERVAL_SECONDS"
      | "FOLLOW_BACKOFF_SECONDS"
      | "FOLLOW_FAILED_AFTER"
      | "FOLLOW_FEED_KEEP"
    >
  ) {}

  /** Polls what is due (or, forced, everything) and returns how many searches it read. */
  async runDue({ now = new Date(), force = false }: DueOptions = {}): Promise<number> {
    const claimed = claimedSchema.parse(
      (
        await this.db.execute(sql`
          update ${followTargets} set next_poll_at = ${new Date(now.getTime() + LEASE_MS).toISOString()}::timestamptz
          where id in (
            select id from ${followTargets}
            where ${force ? sql`true` : sql`next_poll_at <= ${now.toISOString()}::timestamptz`}
            order by next_poll_at limit ${force ? 1000 : DUE_BATCH}
            for update skip locked
          )
          returning id`)
      ).rows
    );

    for (const { id } of claimed) {
      // One Source at a time keeps the polls polite; each adapter also waits on its own rate limit.
      // oxlint-disable-next-line no-await-in-loop
      await this.pollTarget(id, now);
    }

    await this.db
      .delete(feedSeen)
      .where(sql`${feedSeen.seenAt} < ${new Date(now.getTime() - inMilliseconds(SEEN_KEEP_DAYS, TIME_UNIT.DAY)).toISOString()}::timestamptz`);

    return claimed.length;
  }

  async pollTarget(id: string, now: Date = new Date()): Promise<void> {
    const [target] = await this.db.select().from(followTargets).where(eq(followTargets.id, id));

    if (!target) {
      return;
    }

    try {
      await this.record(target, await this.read(target), now);
    } catch (error) {
      await this.fail(target, error, now);
    }
  }

  private async read(target: Target): Promise<SourcePost[]> {
    const adapter = this.registry.get(sourceIdSchema.parse(target.source));
    const plan = await planQuery({
      q: target.q,
      raw: target.raw,
      safe: false,
      capabilities: adapter.query,
      knowledge: (names) => adapter.tagKnowledge(names),
    });

    if (plan.empty) {
      return [];
    }

    const found: SourcePost[] = [];
    let cursor: string | null = null;

    for (let read = 0; read < MAX_PAGES; read++) {
      // Each page's cursor comes from the one before.
      // oxlint-disable-next-line no-await-in-loop
      const page = await adapter.listPosts({ query: plan.upstream, cursor, limit: PAGE_SIZE, safe: false });

      found.push(...page.items.filter((post) => matches(toMatchable(post), plan.local)));
      cursor = page.nextCursor;

      const caughtUp =
        target.highWater !== null && page.items.some((post) => Number(post.sourceId) <= (target.highWater ?? 0));
      const baselined = target.highWater === null && found.length >= BASELINE_POSTS;

      if (!cursor || caughtUp || baselined) {
        break;
      }
    }

    return found;
  }

  private async record(target: Target, posts: SourcePost[], now: Date): Promise<void> {
    const seenHigh = posts.reduce((high, post) => Math.max(high, Number(post.sourceId)), 0);
    const highWater = Math.max(target.highWater ?? 0, seenHigh);

    await this.db.transaction(async (tx) => {
      if (posts.length > 0) {
        await tx
          .insert(feedItems)
          .values(
            posts.map((post) => ({
              targetId: target.id,
              postId: post.id,
              nativeId: Number(post.sourceId),
              postedAt: new Date(post.createdAt),
              snapshot: post,
            }))
          )
          .onConflictDoNothing();
      }

      await tx
        .update(followTargets)
        .set({
          state: "ok",
          highWater,
          failures: 0,
          lastError: null,
          polledAt: now,
          nextPollAt: new Date(this.nextAt(now, 0)),
        })
        .where(eq(followTargets.id, target.id));

      // The first finished poll is the baseline: what is there now is not new for anyone already following.
      if (target.highWater === null) {
        await tx
          .update(follows)
          .set({ sinceId: highWater })
          .where(and(eq(follows.targetId, target.id), isNull(follows.sinceId)));
      }

      const keep = tx
        .select({ postId: feedItems.postId })
        .from(feedItems)
        .where(eq(feedItems.targetId, target.id))
        .orderBy(sql`${feedItems.nativeId} desc`)
        .limit(this.env.FOLLOW_FEED_KEEP);

      await tx
        .delete(feedItems)
        .where(and(eq(feedItems.targetId, target.id), sql`${feedItems.postId} not in (${keep})`));
    });
  }

  private nextAt(now: Date, failures: number, retryAfterSeconds?: number): number {
    const at = nextPollAt({
      now: now.getTime(),
      intervalMs: inMilliseconds(this.env.FOLLOW_POLL_INTERVAL_SECONDS, TIME_UNIT.SECOND),
      failures,
      backoffMs: inMilliseconds(this.env.FOLLOW_BACKOFF_SECONDS, TIME_UNIT.SECOND),
      random: Math.random(),
    });

    return retryAfterSeconds ? Math.max(at, now.getTime() + inMilliseconds(retryAfterSeconds, TIME_UNIT.SECOND)) : at;
  }

  private async fail(target: Target, error: unknown, now: Date): Promise<void> {
    const code: ApiErrorCode = error instanceof SourceError ? error.code : "upstream_unavailable";
    const retryAfter = error instanceof SourceError ? error.retryAfterSeconds : undefined;

    this.log.warn(`poll of ${target.source} ${target.key} failed: ${code}`);

    if (PERMANENT.has(code)) {
      const needsKey = code === "credentials_required" || code === "credentials_unsupported";

      await this.db
        .update(followTargets)
        .set({
          state: needsKey ? "needs_credentials" : "failed",
          lastError: code,
          failures: 0,
          polledAt: now,
          nextPollAt: new Date(this.nextAt(now, 0)),
        })
        .where(eq(followTargets.id, target.id));
      return;
    }

    const failures = target.failures + 1;

    await this.db
      .update(followTargets)
      .set({
        state: stateAfterFailure(failures, this.env.FOLLOW_FAILED_AFTER) ?? target.state,
        lastError: code,
        failures,
        nextPollAt: new Date(this.nextAt(now, failures, retryAfter)),
      })
      .where(eq(followTargets.id, target.id));
  }
}
