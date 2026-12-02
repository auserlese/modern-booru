import { Inject, Injectable } from "@nestjs/common";
import {
  type ActionKind,
  type ApiErrorCode,
  type PostActions,
  type PostActionsMap,
  type Sync,
  type SourceId,
  type SyncState,
  type TasteTag,
  type VoteReason,
  parsePostId,
  sourceIdSchema,
  voteValueSchema,
} from "@unibooru/schemas";
import { and, eq, inArray } from "drizzle-orm";

import type { Viewer } from "../auth/viewer";
import { CredentialVault, SHARED_SCOPE } from "../credentials/credential-vault";
import type { Database } from "../db/db.module";
import { postActions } from "../db/schema";
import { DB } from "../db/tokens";
import type { AccountEvents } from "../events/account-events";
import { ACCOUNT_EVENTS } from "../events/tokens";
import { SourceError } from "../sources/errors";
import { cacheKeys } from "../sources/cache-keys";
import { credentialScope } from "../sources/credentials";
import type { UpstreamCache } from "../sources/cache";
import type { SourceRegistry } from "../sources/registry";
import { SourcesService } from "../sources/sources.service";
import { SOURCE_REGISTRY, UPSTREAM_CACHE } from "../sources/tokens";
import { WRITEBACK_QUEUE, type WritebackJob, type WritebackQueue } from "./jobs";

type Row = typeof postActions.$inferSelect;

const CAPABILITY: Record<ActionKind, "favorite" | "vote"> = { favorite: "favorite", vote: "vote" };

export const syncOf = (row: Pick<Row, "syncState" | "syncReason">): Sync => ({
  state: row.syncState,
  reason: row.syncReason,
});

/**
 * Favorites and Votes, local first (ADR 0008). `record` stores what the Account wants and says at once
 * whether a push can happen; the queue pushes it; the sync state tells the truth in between and after.
 */
@Injectable()
export class ActionsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(CredentialVault) private readonly vault: CredentialVault,
    @Inject(WRITEBACK_QUEUE) private readonly queue: WritebackQueue,
    @Inject(UPSTREAM_CACHE) private readonly cache: UpstreamCache,
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(ACCOUNT_EVENTS) private readonly events: AccountEvents
  ) {}

  /**
   * A visitor with a key for the Source but no Account has nowhere to keep a Favorite or Vote, so it goes straight
   * to the Source with their key, like a comment. Nothing is stored; an error reaches the caller.
   */
  async passThrough(viewer: Viewer, postId: string, kind: ActionKind, value: number): Promise<Sync> {
    const parsed = parsePostId(postId);

    if (!parsed) {
      throw new SourceError("not_found", "No such post.");
    }

    const adapter = this.registry.get(parsed.source);
    const write = kind === "favorite" ? adapter.writes.favorite : adapter.writes.vote;

    if (!adapter.info.capabilities.includes(CAPABILITY[kind]) || !write) {
      throw new SourceError("unsupported_capability", `${adapter.info.name} does not take this from here.`);
    }

    const credential = await this.vault.credentialFor(null, viewer.credentialSession, parsed.source);

    if (!credential) {
      throw new SourceError("credentials_required", `Connect your ${adapter.info.name} key to do this.`);
    }

    if (kind === "favorite") {
      await adapter.writes.favorite?.(parsed.nativeId, value === 1, credential);
    } else {
      await adapter.writes.vote?.(parsed.nativeId, voteValueSchema.parse(value), credential);
    }

    const upstream = this.registry.upstreamId(parsed.source);

    await Promise.all(
      [credentialScope(credential), SHARED_SCOPE].map((scope) =>
        this.cache.forget(cacheKeys.post(upstream, scope, parsed.nativeId))
      )
    );

    return { state: "synced", reason: null };
  }

  /** Stores the wanted value and decides its first sync state: unsupported, needs a key, nothing to do, or pending and queued. */
  async record(
    viewer: Viewer,
    accountId: string,
    postId: string,
    kind: ActionKind,
    value: number,
    voteReason: VoteReason | null = null
  ): Promise<Sync> {
    const parsed = parsePostId(postId);

    if (!parsed) {
      throw new SourceError("not_found", "No such post.");
    }

    const [existing] = await this.db
      .select()
      .from(postActions)
      .where(
        and(eq(postActions.accountId, accountId), eq(postActions.postId, postId), eq(postActions.kind, kind))
      );
    const { state, reason } = await this.evaluate(
      accountId,
      parsed.source,
      kind,
      value,
      existing?.syncedValue ?? null,
      viewer.credentialSession
    );
    const tags = await this.tagsOf(viewer, postId);
    const row = {
      source: parsed.source,
      value,
      syncState: state,
      syncReason: reason,
      attempts: 0,
      reason: voteReason,
      updatedAt: new Date(),
      ...(tags ? { tags } : {}),
    };

    await this.db
      .insert(postActions)
      .values({ accountId, postId, kind, ...row })
      .onConflictDoUpdate({ target: [postActions.accountId, postActions.postId, postActions.kind], set: row });

    // What the Account rates is what its taste is made of: pages showing the taste read it again.
    this.events.publish(accountId, { type: "taste" });

    if (state === "pending") {
      await this.queue.enqueue({ accountId, postId, kind, credentialSession: viewer.credentialSession });
    }

    return { state, reason };
  }

  /** Favoriting a Post means liking it, so it is upvoted too. A Vote already up is left alone; a down Vote is replaced. */
  async upvoteUnlessUp(viewer: Viewer, accountId: string, postId: string): Promise<void> {
    const [existing] = await this.db
      .select({ value: postActions.value })
      .from(postActions)
      .where(
        and(eq(postActions.accountId, accountId), eq(postActions.postId, postId), eq(postActions.kind, "vote"))
      );

    if (existing?.value !== 1) {
      await this.record(viewer, accountId, postId, "vote", 1);
    }
  }

  /** The Post's tags as the Account sees them now, for the taste model. A Post that cannot be read now is read back later. */
  private async tagsOf(viewer: Viewer, postId: string): Promise<TasteTag[] | null> {
    try {
      const post = await this.sources.getSourcePost(postId, viewer);

      return post.tags.map(({ name, category }) => ({ name, category }));
    } catch {
      return null;
    }
  }

  private async evaluate(
    accountId: string,
    source: SourceId,
    kind: ActionKind,
    value: number,
    syncedValue: number | null,
    credentialSession: string | null
  ): Promise<{ state: SyncState; reason: ApiErrorCode | null }> {
    const adapter = this.registry.get(source);

    if (!adapter.info.capabilities.includes(CAPABILITY[kind])) {
      return { state: "unsupported", reason: "unsupported_capability" };
    }

    const credential = await this.vault.credentialFor(
      accountId,
      credentialSession,
      adapter.info.id
    );

    if (!credential) {
      return { state: "needs_credentials", reason: "credentials_required" };
    }

    return syncedValue === value ? { state: "synced", reason: null } : { state: "pending", reason: null };
  }

  /** The Account's Favorites and Votes among up to 100 Posts. Posts it never acted on are absent. */
  async forPosts(accountId: string, postIds: readonly string[]): Promise<PostActionsMap> {
    const rows =
      postIds.length === 0
        ? []
        : await this.db
            .select()
            .from(postActions)
            .where(and(eq(postActions.accountId, accountId), inArray(postActions.postId, [...postIds])));
    const actions: Record<string, PostActions> = {};

    for (const row of rows) {
      const entry = (actions[row.postId] ??= { favorite: null, vote: null });

      if (row.kind === "favorite") {
        entry.favorite = { on: row.value === 1, sync: syncOf(row) };
      } else {
        entry.vote = { value: voteValueSchema.catch(0).parse(row.value), sync: syncOf(row) };
      }
    }

    return { actions };
  }

  /** Where each Post's Favorite stands, for the items of the Favorites Collection. */
  async favoriteSyncs(accountId: string, postIds: readonly string[]): Promise<Map<string, Sync>> {
    const rows =
      postIds.length === 0
        ? []
        : await this.db
            .select()
            .from(postActions)
            .where(
              and(
                eq(postActions.accountId, accountId),
                eq(postActions.kind, "favorite"),
                inArray(postActions.postId, [...postIds])
              )
            );

    return new Map(rows.map((row) => [row.postId, syncOf(row)]));
  }

  /**
   * A key for a Source just arrived: what waited for one is queued now. Posts the Source takes but
   * the Account had no key for were `needs_credentials`; nothing else changes.
   */
  async credentialsAdded(accountId: string, source: string, credentialSession: string | null): Promise<number> {
    const rows = await this.db
      .select()
      .from(postActions)
      .where(
        and(
          eq(postActions.accountId, accountId),
          eq(postActions.source, source),
          eq(postActions.syncState, "needs_credentials")
        )
      );

    return this.requeue(rows, credentialSession);
  }

  /** Tries again what did not sync: failed pushes, missing keys, and anything left pending (a lost job). */
  async retry(viewer: Viewer, accountId: string, postId: string): Promise<number> {
    const rows = await this.db
      .select()
      .from(postActions)
      .where(and(eq(postActions.accountId, accountId), eq(postActions.postId, postId)));

    if (rows.length === 0) {
      throw new SourceError("not_found", "Nothing to retry for this Post.");
    }

    return this.requeue(
      rows.filter((row) => row.syncState !== "synced" && row.syncState !== "unsupported"),
      viewer.credentialSession
    );
  }

  private async requeue(rows: Row[], credentialSession: string | null): Promise<number> {
    let queued = 0;

    for (const row of rows) {
      const source = sourceIdSchema.safeParse(row.source);

      if (!source.success) {
        continue;
      }

      // Sequential: each one reads the Account's Credential and writes its own row.
      // oxlint-disable-next-line no-await-in-loop
      const { state, reason } = await this.evaluate(
        row.accountId,
        source.data,
        row.kind,
        row.value,
        row.syncedValue,
        credentialSession
      );

      // oxlint-disable-next-line no-await-in-loop
      await this.db
        .update(postActions)
        .set({ syncState: state, syncReason: reason, attempts: 0, updatedAt: new Date() })
        .where(
          and(
            eq(postActions.accountId, row.accountId),
            eq(postActions.postId, row.postId),
            eq(postActions.kind, row.kind)
          )
        );

      if (state === "pending") {
        const job: WritebackJob = {
          accountId: row.accountId,
          postId: row.postId,
          kind: row.kind,
          credentialSession,
        };

        // oxlint-disable-next-line no-await-in-loop
        await this.queue.enqueue(job);
        queued += 1;
      }
    }

    return queued;
  }
}
