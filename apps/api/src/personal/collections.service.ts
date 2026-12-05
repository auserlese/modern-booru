import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  COLLECTIONS_MAX,
  type Collection,
  type CollectionBatch,
  type CollectionBatchResult,
  type CollectionItemSort,
  type SourceId,
  sourceIdSchema,
  type CollectionItem,
  type CollectionItemPage,
  type CollectionList,
  type Sync,
  type Membership,
  type PostId,
  type Rendition,
  parsePostId,
  postIdSchema,
  safeRatings,
} from "@unibooru/schemas";
import { z } from "zod";
import { and, asc, desc, eq, gt, inArray, like, lt, or, sql } from "drizzle-orm";
import { count } from "drizzle-orm";

import type { Viewer } from "../auth/viewer";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import type { Database } from "../db/db.module";
import { collectionItems, collections } from "../db/schema";
import { DB } from "../db/tokens";
import { SafeModePolicy } from "../preferences/safe-mode";
import { sourcePostSchema } from "../sources/adapter";
import { SourceError } from "../sources/errors";
import { toMatchable } from "../sources/query-plan";
import { ActionsService } from "../writeback/actions.service";
import { SourcesService } from "../sources/sources.service";
import { BlacklistService, type ViewerBlacklist } from "./blacklist.service";
import { isUniqueViolation } from "./unique-violation";

type CollectionRow = typeof collections.$inferSelect;
type ItemRow = typeof collectionItems.$inferSelect;

type CollectionStats = { itemCount: number; sources: SourceId[]; lastAddedAt: Date | null };

const FAVORITES_NAME = "Favorites";
/** Snapshots older than this are re-read from the Source when a page of the Collection is listed. */
const REFRESH_PER_PAGE = 6;

const encodeCursor = (row: Pick<ItemRow, "addedAt" | "postId">) =>
  Buffer.from(JSON.stringify([row.addedAt.toISOString(), row.postId])).toString("base64url");

const cursorSchema = z.tuple([z.iso.datetime(), z.string().min(1)]);

function decodeCursor(cursor: string): { addedAt: Date; postId: string } {
  try {
    const [addedAt, postId] = cursorSchema.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString())
    );

    return { addedAt: new Date(addedAt), postId };
  } catch {
    throw new SourceError("invalid_cursor", "This page cursor is not valid.");
  }
}

/** Collections and their items. Every query is scoped by the Account's id, so another Account's row is `not_found`. */
@Injectable()
export class CollectionsService {
  private readonly log = new Logger(CollectionsService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Pick<Env, "COLLECTION_SNAPSHOT_TTL_SECONDS">,
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(SafeModePolicy) private readonly safeMode: SafeModePolicy,
    @Inject(BlacklistService) private readonly blacklist: BlacklistService,
    @Inject(ActionsService) private readonly actions: ActionsService
  ) {}

  async list(viewer: Viewer, accountId: string): Promise<CollectionList> {
    await this.favorites(accountId);

    const rows = await this.db
      .select()
      .from(collections)
      .where(eq(collections.userId, accountId))
      .orderBy(sql`${collections.kind} = 'favorites' desc`, collections.createdAt, collections.id);
    const ids = rows.map((row) => row.id);
    const stats = await this.stats(ids);
    const covers = await this.covers(ids, await this.safeMode.isSafe(viewer));

    return {
      items: rows.map((row) => this.toCollection(row, stats.get(row.id), covers.get(row.id) ?? [])),
    };
  }

  async create(accountId: string, name: string): Promise<Collection> {
    if (name.toLowerCase() === FAVORITES_NAME.toLowerCase()) {
      throw new SourceError("conflict", "This name is reserved for Favorites.");
    }

    const [{ total } = { total: 0 }] = await this.db
      .select({ total: count() })
      .from(collections)
      .where(eq(collections.userId, accountId));

    if (total >= COLLECTIONS_MAX) {
      throw new SourceError("limit_reached", "There are too many Collections.");
    }

    try {
      const [row] = await this.db
        .insert(collections)
        .values({ userId: accountId, name })
        .returning();

      if (!row) {
        throw new Error("Insert returned no row.");
      }

      return this.toCollection(row, undefined, []);
    } catch (error) {
      throw this.nameTaken(error);
    }
  }

  async rename(accountId: string, id: string, name: string): Promise<Collection> {
    const row = await this.owned(accountId, id);

    if (row.kind === "favorites") {
      throw new SourceError("forbidden", "Favorites cannot be renamed.");
    }

    if (name.toLowerCase() === FAVORITES_NAME.toLowerCase()) {
      throw new SourceError("conflict", "This name is reserved for Favorites.");
    }

    try {
      const [updated] = await this.db
        .update(collections)
        .set({ name })
        .where(and(eq(collections.id, row.id), eq(collections.userId, accountId)))
        .returning();

      if (!updated) {
        throw new SourceError("not_found", "No such Collection.");
      }

      return this.toCollection(updated, (await this.stats([row.id])).get(row.id), []);
    } catch (error) {
      throw this.nameTaken(error);
    }
  }

  async remove(accountId: string, id: string): Promise<void> {
    const row = await this.owned(accountId, id);

    if (row.kind === "favorites") {
      throw new SourceError("forbidden", "Favorites cannot be deleted.");
    }

    await this.db
      .delete(collections)
      .where(and(eq(collections.id, row.id), eq(collections.userId, accountId)));
  }

  /** One page of items, newest first. Stale snapshots on the page are re-read from the Source first. */
  async items(
    viewer: Viewer,
    accountId: string,
    id: string,
    {
      cursor,
      limit,
      sort = "newest",
      source,
    }: { cursor?: string; limit: number; sort?: CollectionItemSort; source?: SourceId }
  ): Promise<CollectionItemPage> {
    const collection = await this.owned(accountId, id);
    const after = cursor ? decodeCursor(cursor) : null;
    // Oldest first walks the same keys the other way.
    const before = sort === "oldest" ? gt : lt;
    const order = sort === "oldest" ? asc : desc;
    const rows = await this.db
      .select()
      .from(collectionItems)
      .where(
        and(
          eq(collectionItems.collectionId, collection.id),
          source ? like(collectionItems.postId, `${source}:%`) : undefined,
          after
            ? or(
                before(collectionItems.addedAt, after.addedAt),
                and(
                  eq(collectionItems.addedAt, after.addedAt),
                  before(collectionItems.postId, after.postId)
                )
              )
            : undefined
        )
      )
      .orderBy(order(collectionItems.addedAt), order(collectionItems.postId))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const refreshed = await this.refreshStale(page);
    const syncs =
      collection.kind === "favorites"
        ? await this.actions.favoriteSyncs(
            accountId,
            page.map((row) => row.postId)
          )
        : new Map<string, Sync>();
    const safe = await this.safeMode.isSafe(viewer);
    const blacklist = await this.blacklist.forViewer(viewer);
    const items: CollectionItem[] = [];
    let hidden = 0;

    for (const row of refreshed) {
      const item = this.present(row, blacklist, syncs.get(row.postId) ?? null);

      if (!item) {
        continue;
      }

      if (
        (safe && !safeRatings.includes(item.post.rating)) ||
        (item.post.blacklistedBy && blacklist.hides)
      ) {
        hidden += 1;
      } else {
        items.push(item);
      }
    }

    return {
      items,
      nextCursor: rows.length > limit && last ? encodeCursor(last) : null,
      hidden,
    };
  }

  /** Adds a Post, reading its snapshot from the Source now. Adding what is already there changes nothing. */
  async add(
    viewer: Viewer,
    accountId: string,
    id: string,
    postId: string
  ): Promise<CollectionItem> {
    const collection = await this.owned(accountId, id);
    const parsed = parsePostId(postId);

    if (!parsed) {
      throw new SourceError("not_found", "No such post.");
    }

    // Reads through Safe mode, so an Account in Safe mode cannot collect what it cannot see.
    const snapshot = await this.sources.getSourcePost(postId, viewer);
    const [inserted] = await this.db
      .insert(collectionItems)
      .values({
        collectionId: collection.id,
        postId,
        snapshot,
        addedAt: new Date(),
        snapshotAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();
    const row =
      inserted ??
      (
        await this.db
          .select()
          .from(collectionItems)
          .where(
            and(eq(collectionItems.collectionId, collection.id), eq(collectionItems.postId, postId))
          )
      )[0];

    if (!row) {
      throw new Error("A collection item vanished while it was added.");
    }

    // Favorites also go to the Source when they can (ADR 0008): saved here first, pushed by a job.
    const sync =
      collection.kind === "favorites"
        ? await this.actions.record(viewer, accountId, postId, "favorite", 1)
        : null;

    if (collection.kind === "favorites") {
      await this.actions.upvoteUnlessUp(viewer, accountId, postId);
    }
    const item = this.present(row, await this.blacklist.forViewer(viewer), sync);

    if (!item) {
      throw new Error("A fresh snapshot always parses.");
    }

    return item;
  }

  async removeItem(viewer: Viewer, accountId: string, id: string, postId: string): Promise<void> {
    const collection = await this.owned(accountId, id);
    const removed = await this.db
      .delete(collectionItems)
      .where(
        and(eq(collectionItems.collectionId, collection.id), eq(collectionItems.postId, postId))
      )
      .returning({ postId: collectionItems.postId });

    if (removed.length === 0) {
      throw new SourceError("not_found", "This Post is not in the Collection.");
    }

    if (collection.kind === "favorites") {
      await this.actions.record(viewer, accountId, postId, "favorite", 0);
    }
  }

  /**
   * Removes, copies or moves several Posts. A copy reuses each saved snapshot, so it asks no Source for anything,
   * except that a Post that lands in Favorites is also pushed to its Source, as a single add would.
   */
  async batch(
    viewer: Viewer,
    accountId: string,
    id: string,
    { action, postIds, to }: CollectionBatch
  ): Promise<CollectionBatchResult> {
    const from = await this.owned(accountId, id);
    const ids = [...new Set(postIds)];

    if (action === "remove") {
      return { done: await this.removeMany(viewer, accountId, from, ids) };
    }

    const target = await this.owned(accountId, to ?? "");

    if (target.id === from.id) {
      throw new SourceError("conflict", "Choose another Collection.");
    }

    const rows = await this.db
      .select()
      .from(collectionItems)
      .where(and(eq(collectionItems.collectionId, from.id), inArray(collectionItems.postId, ids)));
    const now = new Date();
    const inserted = rows.length
      ? await this.db
          .insert(collectionItems)
          .values(
            rows.map((row) => ({
              collectionId: target.id,
              postId: row.postId,
              snapshot: row.snapshot,
              snapshotAt: row.snapshotAt,
              status: row.status,
              addedAt: now,
            }))
          )
          .onConflictDoNothing()
          .returning({ postId: collectionItems.postId })
      : [];

    if (target.kind === "favorites") {
      for (const { postId } of inserted) {
        // Sequential: each one queues a write-back for its Source.
        // oxlint-disable-next-line no-await-in-loop
        await this.actions.record(viewer, accountId, postId, "favorite", 1);
        // oxlint-disable-next-line no-await-in-loop
        await this.actions.upvoteUnlessUp(viewer, accountId, postId);
      }
    }

    if (action === "move") {
      await this.removeMany(
        viewer,
        accountId,
        from,
        rows.map((row) => row.postId)
      );
    }

    return { done: inserted.length };
  }

  private async removeMany(
    viewer: Viewer,
    accountId: string,
    collection: CollectionRow,
    postIds: string[]
  ): Promise<number> {
    const removed = await this.db
      .delete(collectionItems)
      .where(
        and(
          eq(collectionItems.collectionId, collection.id),
          inArray(collectionItems.postId, postIds)
        )
      )
      .returning({ postId: collectionItems.postId });

    if (collection.kind === "favorites") {
      for (const { postId } of removed) {
        // oxlint-disable-next-line no-await-in-loop
        await this.actions.record(viewer, accountId, postId, "favorite", 0);
      }
    }

    return removed.length;
  }

  async membership(accountId: string, postIds: string[]): Promise<Membership> {
    if (postIds.length === 0) {
      return { memberships: {} };
    }

    const rows = await this.db
      .select({ postId: collectionItems.postId, collectionId: collectionItems.collectionId })
      .from(collectionItems)
      .innerJoin(collections, eq(collections.id, collectionItems.collectionId))
      .where(and(eq(collections.userId, accountId), inArray(collectionItems.postId, postIds)));
    const memberships: Record<string, string[]> = {};

    for (const row of rows) {
      (memberships[row.postId] ??= []).push(row.collectionId);
    }

    return { memberships };
  }

  /** Which of these Posts are in the Account's Favorites. Reads only: Favorites is not made for it. */
  async favoritePostIds(accountId: string, postIds: readonly string[]): Promise<Set<string>> {
    if (postIds.length === 0) {
      return new Set();
    }

    const rows = await this.db
      .select({ postId: collectionItems.postId })
      .from(collectionItems)
      .innerJoin(collections, eq(collections.id, collectionItems.collectionId))
      .where(
        and(
          eq(collections.userId, accountId),
          eq(collections.kind, "favorites"),
          inArray(collectionItems.postId, [...postIds])
        )
      );

    return new Set(rows.map((row) => row.postId));
  }

  /** The Account's Favorites, made on first use. */
  async favorites(accountId: string): Promise<CollectionRow> {
    const find = async () =>
      (
        await this.db
          .select()
          .from(collections)
          .where(and(eq(collections.userId, accountId), eq(collections.kind, "favorites")))
      )[0];
    const existing = await find();

    if (existing) {
      return existing;
    }

    await this.db
      .insert(collections)
      .values({ userId: accountId, kind: "favorites", name: FAVORITES_NAME })
      .onConflictDoNothing();

    const created = await find();

    if (!created) {
      throw new Error("Favorites could not be created.");
    }

    return created;
  }

  /** Adds Posts to Favorites, for the import of what an anonymous browser kept. Posts the Source cannot give are skipped. */
  async importFavorites(
    viewer: Viewer,
    accountId: string,
    postIds: readonly PostId[]
  ): Promise<{ added: number; skipped: number }> {
    const favorites = await this.favorites(accountId);
    let added = 0;
    let skipped = 0;

    for (const postId of postIds) {
      try {
        // Sequential on purpose: each read spends the Source's rate limit.
        // oxlint-disable-next-line no-await-in-loop
        await this.add(viewer, accountId, favorites.id, postId);
        added += 1;
      } catch (error) {
        if (!(error instanceof SourceError)) {
          throw error;
        }

        skipped += 1;
      }
    }

    return { added, skipped };
  }

  private async owned(accountId: string, id: string): Promise<CollectionRow> {
    if (id === "favorites") {
      return this.favorites(accountId);
    }

    const [row] = await this.db
      .select()
      .from(collections)
      .where(and(eq(collections.id, id), eq(collections.userId, accountId)));

    if (!row) {
      throw new SourceError("not_found", "No such Collection.");
    }

    return row;
  }

  /** Per Collection: how many items, from which Sources (most first), and when one was last added. */
  private async stats(ids: string[]): Promise<Map<string, CollectionStats>> {
    const stats = new Map<string, CollectionStats>();

    if (ids.length === 0) {
      return stats;
    }

    const rows = await this.db
      .select({
        id: collectionItems.collectionId,
        source: sql<string>`split_part(${collectionItems.postId}, ':', 1)`,
        total: count(),
        last: sql<Date>`max(${collectionItems.addedAt})`.mapWith(collectionItems.addedAt),
      })
      .from(collectionItems)
      .where(inArray(collectionItems.collectionId, ids))
      .groupBy(collectionItems.collectionId, sql`split_part(${collectionItems.postId}, ':', 1)`);
    const bySource = new Map<string, { source: SourceId; total: number }[]>();

    for (const row of rows) {
      const parsed = sourceIdSchema.safeParse(row.source);
      const current = stats.get(row.id) ?? { itemCount: 0, sources: [], lastAddedAt: null };

      current.itemCount += row.total;
      current.lastAddedAt =
        current.lastAddedAt === null || row.last > current.lastAddedAt
          ? row.last
          : current.lastAddedAt;
      stats.set(row.id, current);

      if (parsed.success) {
        bySource.set(row.id, [
          ...(bySource.get(row.id) ?? []),
          { source: parsed.data, total: row.total },
        ]);
      }
    }

    for (const [id, list] of bySource) {
      const current = stats.get(id);

      if (current) {
        current.sources = list.toSorted((a, b) => b.total - a.total).map((entry) => entry.source);
      }
    }

    return stats;
  }

  private toCollection(
    row: CollectionRow,
    stats: CollectionStats = { itemCount: 0, sources: [], lastAddedAt: null },
    covers: Rendition[]
  ): Collection {
    return {
      id: row.id,
      kind: row.kind,
      name: row.name,
      itemCount: stats.itemCount,
      covers,
      sources: stats.sources,
      lastAddedAt: stats.lastAddedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private nameTaken(error: unknown): unknown {
    return isUniqueViolation(error)
      ? new SourceError("conflict", "A Collection with this name already exists.")
      : error;
  }

  private async covers(ids: string[], safe: boolean): Promise<Map<string, Rendition[]>> {
    const covers = new Map<string, Rendition[]>();

    if (ids.length === 0) {
      return covers;
    }

    const rows = await this.db.execute<{ collection_id: string; snapshot: unknown }>(sql`
      select collection_id, snapshot from (
        select collection_id, snapshot,
               row_number() over (partition by collection_id order by added_at desc, post_id desc) as rn
        from collection_items
        where collection_id in (${sql.join(
          ids.map((id) => sql`${id}::uuid`),
          sql`, `
        )})
          ${safe ? sql`and snapshot->>'rating' in (${sql.join(safeRatings.map((rating) => sql`${rating}`), sql`, `)})` : sql``}
      ) ranked where rn <= 4 order by collection_id, rn`);

    for (const row of rows.rows) {
      const parsed = sourcePostSchema.safeParse(row.snapshot);

      if (parsed.success) {
        const [first] = this.sources.toPost(parsed.data).renditions.thumb;

        if (first) {
          covers.set(row.collection_id, [...(covers.get(row.collection_id) ?? []), first]);
        }
      }
    }

    return covers;
  }

  /** Re-reads a few stale snapshots. A 404 turns the item into a tombstone; any other failure keeps what we have. */
  private async refreshStale(rows: ItemRow[]): Promise<ItemRow[]> {
    const ttl = this.env.COLLECTION_SNAPSHOT_TTL_SECONDS * 1000;
    const now = Date.now();
    const stale = rows
      .filter((row) => now - row.snapshotAt.getTime() >= ttl)
      .toSorted((a, b) => a.snapshotAt.getTime() - b.snapshotAt.getTime())
      .slice(0, REFRESH_PER_PAGE);

    const updates = await Promise.all(stale.map((row) => this.refresh(row)));
    const byPost = new Map(updates.filter((row) => row !== null).map((row) => [row.postId, row]));

    return rows.map((row) => byPost.get(row.postId) ?? row);
  }

  private async refresh(row: ItemRow): Promise<ItemRow | null> {
    const parsed = parsePostId(row.postId);

    if (!parsed) {
      return null;
    }

    const where = and(
      eq(collectionItems.collectionId, row.collectionId),
      eq(collectionItems.postId, row.postId)
    );

    try {
      const fresh = await this.sources.fetchSourcePost(parsed.source, parsed.nativeId);
      const [updated] = await this.db
        .update(collectionItems)
        .set({ snapshot: fresh, snapshotAt: new Date(), status: "live" })
        .where(where)
        .returning();

      return updated ?? null;
    } catch (error) {
      if (error instanceof SourceError && error.code === "not_found") {
        const [updated] = await this.db
          .update(collectionItems)
          .set({ snapshotAt: new Date(), status: "gone" })
          .where(where)
          .returning();

        return updated ?? null;
      }

      this.log.warn(`Snapshot refresh of ${row.postId} failed: ${String(error)}`);

      return null;
    }
  }

  private present(
    row: ItemRow,
    blacklist: ViewerBlacklist,
    sync: Sync | null
  ): CollectionItem | null {
    const snapshot = sourcePostSchema.safeParse(row.snapshot);
    const id = postIdSchema.safeParse(row.postId);

    if (!snapshot.success || !id.success) {
      this.log.warn(`Snapshot of ${row.postId} does not parse; it is left out.`);

      return null;
    }

    return {
      postId: id.data,
      addedAt: row.addedAt.toISOString(),
      snapshotAt: row.snapshotAt.toISOString(),
      status: row.status,
      sync,
      post: this.sources.toPost(
        snapshot.data,
        blacklist.markFor(snapshot.data.source, toMatchable(snapshot.data))
      ),
    };
  }
}
