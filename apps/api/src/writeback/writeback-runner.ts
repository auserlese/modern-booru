import { Inject, Injectable } from "@nestjs/common";
import { type ApiErrorCode, type SourceId, sourceIdSchema, voteValueSchema } from "@nocturne/schemas";
import { and, eq } from "drizzle-orm";

import { CredentialVault, SHARED_SCOPE } from "../credentials/credential-vault";
import type { Database } from "../db/db.module";
import { postActions } from "../db/schema";
import { DB } from "../db/tokens";
import type { UpstreamCache } from "../sources/cache";
import { cacheKeys } from "../sources/cache-keys";
import { credentialScope } from "../sources/credentials";
import { SourceError } from "../sources/errors";
import type { SourceRegistry } from "../sources/registry";
import { SOURCE_REGISTRY, UPSTREAM_CACHE } from "../sources/tokens";
import { PushFailed, type WritebackJob } from "./jobs";

/** Failures a later attempt can cure. Everything else (a refused key, a refusal by the Source) is final. */
const RETRYABLE = new Set<ApiErrorCode>(["upstream_rate_limited", "upstream_unavailable", "upstream_timeout"]);

/**
 * Runs one push of a Favorite or Vote. It reads what the Account wants *now* from the database, not from the
 * job, and makes the Source match it, so a job that runs twice, late, or after a newer change is harmless.
 * It throws `PushFailed` when the queue should retry (`retryable`) or give up.
 */
@Injectable()
export class WritebackRunner {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(CredentialVault) private readonly vault: CredentialVault,
    @Inject(UPSTREAM_CACHE) private readonly cache: UpstreamCache
  ) {}

  async run(job: WritebackJob, { attempt, maxAttempts }: { attempt: number; maxAttempts: number }): Promise<void> {
    const where = and(
      eq(postActions.accountId, job.accountId),
      eq(postActions.postId, job.postId),
      eq(postActions.kind, job.kind)
    );
    const [row] = await this.db.select().from(postActions).where(where);
    const source = sourceIdSchema.safeParse(row?.source);

    // The Account or the row is gone (forgotten, deleted): nothing to push.
    if (!row || !source.success) {
      return;
    }

    const target = row.value;

    if (row.syncedValue === target) {
      await this.db.update(postActions).set({ syncState: "synced", syncReason: null }).where(and(where, eq(postActions.value, target)));
      return;
    }

    const adapter = this.registry.get(source.data);
    const native = job.postId.slice(job.postId.indexOf(":") + 1);
    if (!adapter.info.capabilities.includes(job.kind)) {
      await this.mark(where, "unsupported", "unsupported_capability");
      return;
    }

    const credential = await this.vault.credentialFor(job.accountId, job.credentialSession, source.data);

    if (!credential) {
      await this.mark(where, "needs_credentials", "credentials_required");
      return;
    }

    try {
      if (job.kind === "favorite") {
        await adapter.writes.favorite?.(native, target === 1, credential);
      } else {
        await adapter.writes.vote?.(native, voteValueSchema.parse(target), credential);
      }
    } catch (error) {
      throw await this.failed(where, source.data, error, attempt, maxAttempts);
    }

    // The cached Post still carries the old score or favorite count: drop it for this reader and for everyone.
    const upstream = this.registry.upstreamId(source.data);

    await Promise.all(
      [credentialScope(credential), SHARED_SCOPE].map((scope) => this.cache.forget(cacheKeys.post(upstream, scope, native)))
    );
    await this.db.update(postActions).set({ syncedValue: target, syncedAt: new Date(), attempts: attempt }).where(where);
    // Only if the Account has not changed its mind meanwhile: that change has its own job.
    await this.db
      .update(postActions)
      .set({ syncState: "synced", syncReason: null })
      .where(and(where, eq(postActions.value, target)));
  }

  private async failed(
    where: ReturnType<typeof and>,
    source: SourceId,
    error: unknown,
    attempt: number,
    maxAttempts: number
  ): Promise<PushFailed> {
    const code: ApiErrorCode = error instanceof SourceError ? error.code : "upstream_unavailable";
    const retryable = RETRYABLE.has(code);
    const last = !retryable || attempt >= maxAttempts;

    await this.db
      .update(postActions)
      .set(
        last
          ? { syncState: "failed", syncReason: code, attempts: attempt }
          : { syncReason: code, attempts: attempt }
      )
      .where(where);

    return new PushFailed(`${source} push failed (${code}, attempt ${attempt})`, retryable && !last, { cause: error });
  }

  private async mark(where: ReturnType<typeof and>, state: "unsupported" | "needs_credentials", reason: ApiErrorCode) {
    await this.db.update(postActions).set({ syncState: state, syncReason: reason }).where(where);
  }
}
