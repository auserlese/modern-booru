import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  type ApiErrorCode,
  type HistoryKind,
  historyKindSchema,
  type HistoryStatus,
  type SourceId,
  sourceIdSchema,
  type TasteTag,
} from "@unibooru/schemas";
import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";

import { SavedCredentials } from "../credentials/saved-credentials";
import type { AccountEvents } from "../events/account-events";
import { ACCOUNT_EVENTS } from "../events/tokens";
import type { Database } from "../db/db.module";
import { collectionItems, collections, historyImports, postActions } from "../db/schema";
import { DB } from "../db/tokens";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import type { SourceAdapter, SourcePost } from "../sources/adapter";
import { loginOf } from "../sources/credentials";
import { SourceError } from "../sources/errors";
import type { SourceRegistry } from "../sources/registry";
import { SOURCE_REGISTRY } from "../sources/tokens";
import { nextRequestDelayMs, retryDelayMs } from "./pace";

type ImportRow = typeof historyImports.$inferSelect;

/** Ratings per page: within every Source's own page limit, so one request is one page everywhere. */
const PAGE_SIZE = 100;
/** A worker that dies mid-page leaves its import claimed this long; then another worker takes it. */
const LEASE_MS = inMilliseconds(2, TIME_UNIT.MINUTE);
/** A finished import with Keep in sync on reads the Source again after this long. */
const SYNC_EVERY_MS = inMilliseconds(6, TIME_UNIT.HOUR);
/** How long to wait when the Source is down or slow, before trying the same page again. */
const OUTAGE_RETRY_SECONDS = 60;
const DUE_BATCH = 50;

/** What a retry cannot cure: the key is gone or refused. The import stops until it is started again. */
const PERMANENT = new Set<ApiErrorCode>(["credentials_required", "credentials_unsupported", "forbidden", "invalid_query", "unsupported_query"]);

const claimedSchema = z.array(z.object({ account_id: z.string(), source: z.string() }));

const FAVORITES_NAME = "Favorites";

/** The `post_actions` row a kind of history fills: Favorites are Favorites, both directions of Votes are Votes. */
const ROW_OF: Record<HistoryKind, { kind: "favorite" | "vote"; value: 1 | -1 }> = {
  favorites: { kind: "favorite", value: 1 },
  upVotes: { kind: "vote", value: 1 },
  downVotes: { kind: "vote", value: -1 },
};

const toTasteTags = (tags: SourcePost["tags"]): TasteTag[] => tags.map(({ name, category }) => ({ name, category }));

/** The kinds a Source lets us read back, in the order an import reads them. */
export function kindsOf(adapter: SourceAdapter): HistoryKind[] {
  const searches = adapter.reads.history?.searches("_") ?? {};

  return historyKindSchema.options.filter((kind) => searches[kind] !== undefined);
}

/**
 * Imports an Account's own Favorites and Votes from a Source, and keeps them in step. One page per step, paced under
 * the Source's rate limit with a little jitter; the next step is due at `next_run_at`, so the job survives restarts
 * and resumes at the page it stopped on. A pass that finishes removes what the Source no longer has.
 *
 * It never touches what the Account did here (`origin = local`), nor an imported rating changed here and not yet
 * pushed: those stay as the Account left them.
 */
@Injectable()
export class HistoryImporter {
  private readonly log = new Logger("History");

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(SavedCredentials) private readonly saved: SavedCredentials,
    @Inject(ACCOUNT_EVENTS) private readonly events: AccountEvents
  ) {}

  /** Tells the Account's open pages where an import stands now. */
  private announce(accountId: string, status: HistoryStatus) {
    this.events.publish(accountId, { type: "history", status });
  }

  /** Tells them their Favorites and Votes changed, so the taste read from them is read again. */
  private ratingsChanged(accountId: string) {
    this.events.publish(accountId, { type: "taste" });
  }

  async statuses(accountId: string, now = new Date()): Promise<HistoryStatus[]> {
    const rows = await this.db.select().from(historyImports).where(eq(historyImports.accountId, accountId));

    return this.registry.all().map((adapter) => {
      const row = rows.find((item) => item.source === adapter.info.id);

      return this.toStatus(adapter, row, now);
    });
  }

  async status(accountId: string, source: SourceId): Promise<HistoryStatus> {
    const [row] = await this.db
      .select()
      .from(historyImports)
      .where(and(eq(historyImports.accountId, accountId), eq(historyImports.source, source)));

    return this.toStatus(this.registry.get(source), row, new Date());
  }

  private toStatus(adapter: SourceAdapter, row: ImportRow | undefined, now: Date): HistoryStatus {
    return {
      source: adapter.info.id,
      state: row?.state ?? "idle",
      kinds: kindsOf(adapter),
      kindIndex: row?.kindIndex ?? 0,
      read: row?.read ?? 0,
      total: row?.total ?? null,
      resumeAt: row?.state === "waiting" && row.nextRunAt > now ? row.nextRunAt.toISOString() : null,
      finishedAt: row?.finishedAt?.toISOString() ?? null,
      keepSynced: row?.keepSynced ?? true,
      error: row?.lastError ?? null,
    };
  }

  /**
   * Starts a pass, or leaves a running one alone, so asking twice changes nothing. The import reads with the
   * Account's saved key: a job outlives the session, so a key kept only for the session cannot carry it.
   */
  async start(accountId: string, source: SourceId, now = new Date()): Promise<HistoryStatus> {
    const adapter = this.registry.get(source);

    if (kindsOf(adapter).length === 0) {
      throw new SourceError("credentials_unsupported", `${adapter.info.name} does not share favorites or votes.`);
    }

    if (!(await this.saved.use(accountId, source))) {
      throw new SourceError("credentials_required", `Save a ${adapter.info.name} key on your account to import its history.`);
    }

    await this.db
      .insert(historyImports)
      .values({ accountId, source, state: "running", passStartedAt: now, nextRunAt: now })
      .onConflictDoUpdate({
        target: [historyImports.accountId, historyImports.source],
        set: { state: "running", kindIndex: 0, cursor: null, read: 0, passStartedAt: now, nextRunAt: now, lastError: null },
        setWhere: sql`${historyImports.state} not in ('running', 'waiting')`,
      });

    const status = await this.status(accountId, source);

    this.announce(accountId, status);

    return status;
  }

  /** Stops the import and removes what it brought in, as if it never ran. The key and what was done here stay. */
  async cancel(accountId: string, source: SourceId): Promise<HistoryStatus> {
    await this.db.transaction(async (tx) => {
      await tx.delete(historyImports).where(and(eq(historyImports.accountId, accountId), eq(historyImports.source, source)));

      const removed = await tx
        .delete(postActions)
        .where(and(eq(postActions.accountId, accountId), eq(postActions.source, source), eq(postActions.origin, "import")))
        .returning({ postId: postActions.postId, kind: postActions.kind });

      await this.dropFromFavorites(tx, accountId, removed);
    });

    const status = await this.status(accountId, source);

    this.announce(accountId, status);
    this.ratingsChanged(accountId);

    return status;
  }

  async setKeepSynced(accountId: string, source: SourceId, keepSynced: boolean): Promise<HistoryStatus> {
    await this.db
      .update(historyImports)
      .set({ keepSynced })
      .where(and(eq(historyImports.accountId, accountId), eq(historyImports.source, source)));

    const status = await this.status(accountId, source);

    this.announce(accountId, status);

    return status;
  }

  /** Reads one page for every import that is due, and restarts finished ones that keep in sync. Returns how many it stepped. */
  async runDue(now = new Date()): Promise<number> {
    const claimed = claimedSchema.parse(
      (
        await this.db.execute(sql`
          update ${historyImports} set next_run_at = ${new Date(now.getTime() + LEASE_MS).toISOString()}::timestamptz
          where (account_id, source) in (
            select account_id, source from ${historyImports}
            where (state in ('running', 'waiting') and next_run_at <= ${now.toISOString()}::timestamptz)
               or (state = 'done' and keep_synced and finished_at <= ${new Date(now.getTime() - SYNC_EVERY_MS).toISOString()}::timestamptz)
            order by next_run_at limit ${DUE_BATCH}
            for update skip locked
          )
          returning account_id, source`)
      ).rows
    );

    for (const { account_id: accountId, source } of claimed) {
      // One page each, in turn: every Source also waits on its own limiter.
      // oxlint-disable-next-line no-await-in-loop
      await this.step(accountId, sourceIdSchema.parse(source), now);
    }

    return claimed.length;
  }

  async step(accountId: string, source: SourceId, now = new Date()): Promise<void> {
    const [found] = await this.db
      .select()
      .from(historyImports)
      .where(and(eq(historyImports.accountId, accountId), eq(historyImports.source, source)));

    if (!found) {
      return;
    }

    const fresh = found.state === "done" || (found.kindIndex === 0 && found.cursor === null && found.read === 0);
    // A pass starts on the clock that stamps what it sees, so a removal is judged on one clock even when the
    // API and the worker run apart. A finished import that keeps in sync starts its next pass here too.
    const row: ImportRow = fresh
      ? { ...found, state: "running", kindIndex: 0, cursor: null, read: 0, passStartedAt: now }
      : found;
    const adapter = this.registry.get(source);
    const key = await this.saved.use(accountId, source);

    if (!key) {
      await this.update(row, { state: "failed", lastError: "credentials_required", nextRunAt: now });
      return;
    }

    const kinds = kindsOf(adapter);
    const kind = kinds[row.kindIndex];
    const query = kind ? adapter.reads.history?.searches(loginOf(key.credential))[kind] : undefined;

    if (!kind || !query) {
      await this.finishPass(row, now);
      return;
    }

    try {
      const page = await adapter.listPosts({
        query,
        cursor: row.cursor,
        limit: PAGE_SIZE,
        safe: false,
        context: { credential: key.credential },
      });

      await this.record(accountId, source, kind, page.items, now);

      const next = { read: row.read + page.items.length, lastError: null };

      if (page.nextCursor && page.items.length > 0) {
        await this.update(row, { ...next, state: "running", cursor: page.nextCursor, nextRunAt: this.paced(source, now) });
      } else if (row.kindIndex + 1 < kinds.length) {
        await this.update(row, { ...next, state: "running", kindIndex: row.kindIndex + 1, cursor: null, nextRunAt: this.paced(source, now) });
      } else {
        await this.finishPass({ ...row, ...next }, now);
      }
    } catch (error) {
      await this.failed(row, error, now);
    }
  }

  private paced(source: SourceId, now: Date): Date {
    return new Date(now.getTime() + nextRequestDelayMs(this.registry.bucket(source)));
  }

  private async failed(row: ImportRow, error: unknown, now: Date) {
    if (!(error instanceof SourceError)) {
      this.log.warn(`history import of ${row.source} failed: ${String(error)}`);
      await this.update(row, { state: "waiting", nextRunAt: new Date(now.getTime() + retryDelayMs(OUTAGE_RETRY_SECONDS)) });
      return;
    }

    if (PERMANENT.has(error.code)) {
      await this.update(row, { state: "failed", lastError: error.code, nextRunAt: now });
      return;
    }

    // The Source asked us to slow down (or our own limiter would have had to wait too long): wait what it said, plus jitter.
    const seconds = error.code === "upstream_rate_limited" ? (error.retryAfterSeconds ?? OUTAGE_RETRY_SECONDS) : OUTAGE_RETRY_SECONDS;

    await this.update(row, { state: "waiting", lastError: error.code, nextRunAt: new Date(now.getTime() + retryDelayMs(seconds)) });
  }

  private async update(row: ImportRow, values: Partial<ImportRow>) {
    const [saved] = await this.db
      .update(historyImports)
      .set({
        state: row.state,
        kindIndex: row.kindIndex,
        cursor: row.cursor,
        read: row.read,
        passStartedAt: row.passStartedAt,
        ...values,
      })
      .where(and(eq(historyImports.accountId, row.accountId), eq(historyImports.source, row.source)))
      .returning();

    if (saved) {
      this.announce(saved.accountId, this.toStatus(this.registry.get(sourceIdSchema.parse(saved.source)), saved, new Date()));
    }
  }

  /**
   * Files one page. A rating the Account has here already keeps what it is (`origin = local` wins); one an import
   * brought in before follows the Source again, unless it was changed here and is waiting to be pushed.
   */
  private async record(accountId: string, source: SourceId, kind: HistoryKind, posts: readonly SourcePost[], now: Date) {
    if (posts.length === 0) {
      return;
    }

    const { kind: actionKind, value } = ROW_OF[kind];

    await this.db.transaction(async (tx) => {
      await tx
        .insert(postActions)
        .values(
          posts.map((post) => ({
            accountId,
            postId: post.id,
            kind: actionKind,
            source,
            value,
            syncedValue: value,
            syncState: "synced" as const,
            tags: toTasteTags(post.tags),
            reason: value === -1 ? ("taste" as const) : null,
            origin: "import" as const,
            importSeenAt: now,
            updatedAt: now,
            syncedAt: now,
          }))
        )
        .onConflictDoUpdate({
          target: [postActions.accountId, postActions.postId, postActions.kind],
          set: {
            value: sql`excluded.value`,
            syncedValue: sql`excluded.synced_value`,
            reason: sql`excluded.reason`,
            tags: sql`coalesce(${postActions.tags}, excluded.tags)`,
            importSeenAt: now,
          },
          setWhere: and(eq(postActions.origin, "import"), eq(postActions.syncState, "synced")),
        });

      if (kind === "favorites") {
        const favorites = await this.favoritesId(tx, accountId);

        await tx
          .insert(collectionItems)
          .values(posts.map((post) => ({ collectionId: favorites, postId: post.id, snapshot: post, snapshotAt: now, addedAt: now })))
          .onConflictDoNothing();
      }
    });

    this.ratingsChanged(accountId);
  }

  /** The end of a pass: what an earlier pass brought in and this one did not see was removed on the Source. */
  private async finishPass(row: ImportRow, now: Date) {
    const finished = await this.db.transaction(async (tx) => {
      const removed = await tx
        .delete(postActions)
        .where(
          and(
            eq(postActions.accountId, row.accountId),
            eq(postActions.source, row.source),
            eq(postActions.origin, "import"),
            eq(postActions.syncState, "synced"),
            or(isNull(postActions.importSeenAt), lt(postActions.importSeenAt, row.passStartedAt))
          )
        )
        .returning({ postId: postActions.postId, kind: postActions.kind });

      await this.dropFromFavorites(tx, row.accountId, removed);
      const [saved] = await tx
        .update(historyImports)
        .set({ state: "done", kindIndex: 0, cursor: null, total: row.read, read: row.read, finishedAt: now, nextRunAt: now, lastError: null })
        .where(and(eq(historyImports.accountId, row.accountId), eq(historyImports.source, row.source)))
        .returning();

      return saved;
    });

    // Removals on the Source take ratings out as the pass ends, so the taste changes here as well.
    this.ratingsChanged(row.accountId);

    if (finished) {
      this.announce(finished.accountId, this.toStatus(this.registry.get(sourceIdSchema.parse(finished.source)), finished, new Date()));
    }
  }

  private async dropFromFavorites(
    tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
    accountId: string,
    removed: readonly { postId: string; kind: string }[]
  ) {
    const postIds = removed.filter((item) => item.kind === "favorite").map((item) => item.postId);

    if (postIds.length === 0) {
      return;
    }

    const [favorites] = await tx
      .select({ id: collections.id })
      .from(collections)
      .where(and(eq(collections.userId, accountId), eq(collections.kind, "favorites")));

    if (favorites) {
      await tx.delete(collectionItems).where(and(eq(collectionItems.collectionId, favorites.id), inArray(collectionItems.postId, postIds)));
    }
  }

  /** The Account's Favorites Collection, made on first use like `CollectionsService.favorites`. */
  private async favoritesId(tx: Parameters<Parameters<Database["transaction"]>[0]>[0], accountId: string): Promise<string> {
    await tx.insert(collections).values({ userId: accountId, kind: "favorites", name: FAVORITES_NAME }).onConflictDoNothing();

    const [favorites] = await tx
      .select({ id: collections.id })
      .from(collections)
      .where(and(eq(collections.userId, accountId), eq(collections.kind, "favorites")));

    if (!favorites) {
      throw new Error("Favorites could not be created.");
    }

    return favorites.id;
  }
}
