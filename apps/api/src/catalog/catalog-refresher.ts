import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import type { SourceId } from "@unibooru/schemas";
import { and, count, eq, inArray, lt, max, ne, sql } from "drizzle-orm";

import type { Database } from "../db/db.module";
import { type CatalogSweepStatus, catalogSweeps, tagRelations, tags } from "../db/schema";
import { DB } from "../db/tokens";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import { MetricsService } from "../platform/metrics/metrics.service";
import { retryDelayMs } from "../history/pace";
import type { CatalogRelation, CatalogTag, SourceReads, SweepPacing } from "../sources/adapter";
import { SourceError } from "../sources/errors";
import type { SourceRegistry } from "../sources/registry";
import { SOURCE_REGISTRY } from "../sources/tokens";
import { CATALOG_SWEEP_OPTIONS } from "./tokens";

/** Rows per INSERT: six columns each stays well under Postgres's 65,535 parameters. */
const BATCH = 5000;

/**
 * A delta carries no post counts for tags that did not change their row (Danbooru's `updated_at` does not move with
 * every count), so a full sweep still runs this often to bring them back in line and to drop what the Source removed.
 */
const FULL_SWEEP_EVERY_MS = inMilliseconds(7, TIME_UNIT.DAY);
/** A delta starts this far before the last refresh began, so clock skew and changes made mid-sweep are not missed. */
const DELTA_OVERLAP_MS = inMilliseconds(10, TIME_UNIT.MINUTE);

export type RefreshResult = { source: SourceId; written: number; removed: number };

/** What the operator (or a test) may change of a Source's declared pacing, and the clock and dice the pacing uses. */
export type SweepOptions = {
  pacing?: Partial<Pick<SweepPacing, "pagesPerBurst" | "pauseMs" | "jitter">>;
  now?: () => Date;
  random?: () => number;
};

/** A paced sweep that has started and not finished. */
export type SweepProgress = {
  source: SourceId;
  status: Exclude<CatalogSweepStatus, "done">;
  pagesDone: number;
  startedAt: string;
  lastProgressAt: string;
  /** When the next burst runs. */
  resumeAt: string;
};

/** A transient failure in the middle of a sweep waits at least this long when the Source did not say how long. */
const RETRY_FLOOR_SECONDS = 60;

/**
 * The Catalog refresh (ADR 0014): copies a Source's tags into the Tag catalog. A refresh that fails leaves what the
 * catalog held, so a Source outage never empties it.
 */
@Injectable()
export class CatalogRefresher {
  private readonly log = new Logger("Catalog");
  /** Sources whose skip is already logged, so a daily job without a key says it once, not every day. */
  private readonly skipLogged = new Set<SourceId>();

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(MetricsService) private readonly metrics: MetricsService,
    @Optional() @Inject(CATALOG_SWEEP_OPTIONS) private readonly sweepOptions: SweepOptions = {}
  ) {}

  /** Sources with a sweep in this process right now, so a trigger that lands mid-burst starts nothing. */
  private readonly sweeping = new Set<SourceId>();

  private now(): Date {
    return this.sweepOptions.now?.() ?? new Date();
  }

  private pacingOf(source: SourceId): SweepPacing | null {
    const declared = this.registry.get(source).reads.catalog?.pacing;

    return declared ? { ...declared, ...this.sweepOptions.pacing } : null;
  }

  /** The pause before the next burst: the declared one, strayed by up to `jitter` either way. */
  private pauseMs(pacing: SweepPacing): number {
    const random = this.sweepOptions.random ?? Math.random;

    return Math.round(pacing.pauseMs * (1 - pacing.jitter + random() * 2 * pacing.jitter));
  }

  /** Paced sweeps that have started and not finished, for the nudge response and for re-arming their next burst. */
  async inProgress(): Promise<SweepProgress[]> {
    const rows = await this.db.select().from(catalogSweeps).where(ne(catalogSweeps.status, "done"));

    const known = this.sources();

    return rows.flatMap((row) => {
      const source = known.find((id) => id === row.source);

      // An unpaced sweep's row only says whether it finished; it has no next burst to arm.
      return row.status === "done" || !source || !this.pacingOf(source)
        ? []
        : [
            {
              source,
              status: row.status,
              pagesDone: row.pagesDone,
              startedAt: row.startedAt.toISOString(),
              lastProgressAt: row.lastProgressAt.toISOString(),
              resumeAt: row.nextRunAt.toISOString(),
            },
          ];
    });
  }

  /** The Sources this server can build a catalog for. */
  sources(): SourceId[] {
    return this.registry
      .all()
      .flatMap((adapter) => (adapter.reads.catalog ? [adapter.info.id] : []));
  }

  /** Every Source, one after another so the Sources' rate limits are not spent in parallel. A failure of one does not stop the rest. */
  async refreshAll(options: { force?: boolean } = {}): Promise<void> {
    await this.refreshEach(this.sources(), options.force ?? false);
  }

  /** The Sources whose catalog has no tags yet: what a fresh deployment needs at boot, without re-reading the others. */
  async refreshEmpty(): Promise<void> {
    const empty: SourceId[] = [];

    for (const source of this.sources()) {
      // oxlint-disable-next-line no-await-in-loop
      const [row] = await this.db
        .select({ total: count() })
        .from(tags)
        .where(eq(tags.source, source));

      if (!row || row.total === 0) {
        empty.push(source);
        continue;
      }

      // Rows with no finished sweep behind them are a partial catalog (or one from before sweeps were recorded).
      // oxlint-disable-next-line no-await-in-loop
      const [sweep] = await this.db.select().from(catalogSweeps).where(eq(catalogSweeps.source, source));

      if (sweep?.status !== "done") {
        empty.push(source);
        continue;
      }

      if (this.registry.get(source).reads.relations) {
        // oxlint-disable-next-line no-await-in-loop
        const [edges] = await this.db
          .select({ total: count() })
          .from(tagRelations)
          .where(eq(tagRelations.source, source));

        if (!edges || edges.total === 0) {
          empty.push(source);
        }
      }
    }

    await this.refreshEach(empty, true);
  }

  private async refreshEach(sources: readonly SourceId[], force: boolean) {
    for (const source of sources) {
      try {
        // oxlint-disable-next-line no-await-in-loop
        await this.refresh(source, { force });
      } catch {
        // `refresh` has logged and counted it.
      }
    }
  }

  /**
   * Throws when the Source cannot be read; the catalog then stays as it was. A paced Source runs one burst of its
   * sweep, or nothing when a sweep is waiting for its next burst; `force` (a nudge, or an empty catalog) starts a
   * new sweep before the schedule's own interval has passed.
   */
  async refresh(source: SourceId, options: { force?: boolean } = {}): Promise<RefreshResult> {
    const catalog = this.registry.get(source).reads.catalog;
    const startedAt = new Date();

    if (!catalog) {
      throw new SourceError("unsupported_query", `${source} has no catalog to read.`);
    }

    const pacing = this.pacingOf(source);

    if (pacing) {
      return this.pacedRefresh(source, catalog, pacing, options.force ?? true);
    }

    if (this.sweeping.has(source)) {
      return { source, written: 0, removed: 0 };
    }

    this.sweeping.add(source);

    try {
      const since = catalog.incremental ? await this.deltaSince(source) : null;
      let written = 0;
      let removed = 0;

      if (!since) {
        await this.beginSweep(source, startedAt);
      }

      for await (const page of catalog.scan(since ?? undefined)) {
        if (since) {
          // A tag the delta returns with no Posts left is gone from what a reader can see.
          // oxlint-disable-next-line no-await-in-loop
          removed += await this.removeEmpty(source, page);
        }

        // oxlint-disable-next-line no-await-in-loop
        written += await this.write(source, page, startedAt);
      }

      if (!since) {
        // A scan that found nothing is a Source that answered wrongly, not one with no tags; pruning on it would empty the catalog.
        if (written === 0) {
          throw new SourceError("upstream_unavailable", `${source} returned no tags.`);
        }

        // A full rescan saw every tag the Source has, so what this refresh did not touch is gone or has no Posts left.
        removed = (
          await this.db
            .delete(tags)
            .where(and(eq(tags.source, source), lt(tags.updatedAt, startedAt)))
            .returning({ name: tags.name })
        ).length;

        // Before the relations: the tags are complete, and a relations failure retries as a delta, not a rescan.
        await this.db
          .update(catalogSweeps)
          .set({ status: "done", cursor: null, lastError: null, lastProgressAt: new Date() })
          .where(eq(catalogSweeps.source, source));
      }

      // Last, so a Source whose relations cannot be read counts as a failed refresh and is tried again.
      const relations = await this.sweepRelations(source);

      this.skipLogged.delete(source);
      this.metrics.observeCatalogRefresh({ source, result: "ok" });
      this.log.log({
        msg: "catalog refreshed",
        source,
        mode: since ? "delta" : "full",
        written,
        removed,
        relations,
        ms: Date.now() - startedAt.getTime(),
      });

      return { source, written, removed };
    } catch (error) {
      // A Source that wants a key we do not hold (or refuses the one we hold) is a setup state, not an outage.
      if (
        error instanceof SourceError &&
        (error.code === "credentials_required" || error.code === "forbidden")
      ) {
        this.metrics.observeCatalogRefresh({ source, result: "skipped" });

        if (!this.skipLogged.has(source)) {
          this.skipLogged.add(source);
          this.log.warn({
            msg: "catalog refresh skipped, the server key is missing or refused; the catalog is left as it was",
            source,
            code: error.code,
          });
        }

        return { source, written: 0, removed: 0 };
      }

      this.metrics.observeCatalogRefresh({ source, result: "failed" });
      this.log.warn({
        msg: "catalog refresh failed, keeping the old catalog",
        source,
        code: error instanceof SourceError ? error.code : "error",
        error: error instanceof Error ? error.message : String(error),
      });

      throw error;
    } finally {
      this.sweeping.delete(source);
    }
  }

  /** Records that a full sweep is under way; it stays `running` until the scan reaches the end, so a crash leaves it unfinished. */
  private async beginSweep(source: SourceId, startedAt: Date): Promise<void> {
    await this.db
      .insert(catalogSweeps)
      .values({ source, startedAt, lastProgressAt: startedAt, nextRunAt: startedAt, status: "running" })
      .onConflictDoUpdate({
        target: catalogSweeps.source,
        set: {
          cursor: null,
          startedAt,
          lastProgressAt: startedAt,
          pagesDone: 0,
          status: "running",
          nextRunAt: startedAt,
          lastError: null,
        },
      });
  }

  /**
   * One burst of a paced sweep (ADR 0014). The sweep's state is a row per Source: its start stamps every tag it
   * writes, so pruning "what this sweep did not touch" works across bursts and restarts, and only at completion. A
   * trigger while a sweep waits for its next burst changes nothing.
   */
  private async pacedRefresh(
    source: SourceId,
    catalog: NonNullable<SourceReads["catalog"]>,
    pacing: SweepPacing,
    force: boolean
  ): Promise<RefreshResult> {
    const idle = { source, written: 0, removed: 0 };

    if (this.sweeping.has(source)) {
      return idle;
    }

    this.sweeping.add(source);

    try {
      const now = this.now();
      const [row] = await this.db.select().from(catalogSweeps).where(eq(catalogSweeps.source, source));
      let startedAt = now;
      let cursor: string | null = null;
      let pagesBefore = 0;

      if (row && row.status !== "done") {
        if (row.nextRunAt > now) {
          return idle;
        }

        ({ startedAt, cursor, pagesDone: pagesBefore } = row);
      } else {
        if (row && !force && now.getTime() - row.startedAt.getTime() < pacing.sweepEveryMs) {
          return idle;
        }

        await this.db
          .insert(catalogSweeps)
          .values({ source, startedAt, lastProgressAt: now, nextRunAt: now, status: "running" })
          .onConflictDoUpdate({
            target: catalogSweeps.source,
            set: {
              cursor: null,
              startedAt,
              lastProgressAt: now,
              pagesDone: 0,
              status: "running",
              nextRunAt: now,
              lastError: null,
            },
          });
      }

      await this.db.update(catalogSweeps).set({ status: "running" }).where(eq(catalogSweeps.source, source));

      let reported = cursor ?? undefined;
      let pages = 0;
      let written = 0;
      let paused = false;

      try {
        const scan = catalog.scan(undefined, {
          ...(cursor === null ? {} : { cursor }),
          report: (next) => {
            reported = next;
          },
        });

        for await (const page of scan) {
          // oxlint-disable-next-line no-await-in-loop
          written += await this.write(source, page, startedAt);
          pages += 1;
          // Saved only after the page is written, so a crash between the two re-reads a page and loses none.
          // oxlint-disable-next-line no-await-in-loop
          await this.db
            .update(catalogSweeps)
            .set({ cursor: reported ?? null, pagesDone: pagesBefore + pages, lastProgressAt: this.now() })
            .where(eq(catalogSweeps.source, source));

          if (pages >= pacing.pagesPerBurst) {
            paused = true;
            break;
          }
        }

        if (paused) {
          const resumeAt = new Date(this.now().getTime() + this.pauseMs(pacing));

          await this.db
            .update(catalogSweeps)
            .set({ status: "waiting", nextRunAt: resumeAt, lastError: null })
            .where(eq(catalogSweeps.source, source));
          this.log.log({
            msg: "catalog sweep paused",
            source,
            pagesDone: pagesBefore + pages,
            resumeAt: resumeAt.toISOString(),
          });

          return { source, written, removed: 0 };
        }

        // A scan that found nothing is a Source that answered wrongly, not one with no tags; pruning on it would empty the catalog.
        if (pagesBefore + pages === 0) {
          throw new SourceError("upstream_unavailable", `${source} returned no tags.`);
        }

        // The sweep saw every tag the Source has, so what it did not touch is gone or has no Posts left.
        const removed = (
          await this.db
            .delete(tags)
            .where(and(eq(tags.source, source), lt(tags.updatedAt, startedAt)))
            .returning({ name: tags.name })
        ).length;
        const relations = await this.sweepRelations(source);

        await this.db
          .update(catalogSweeps)
          .set({ status: "done", cursor: null, lastError: null, lastProgressAt: this.now() })
          .where(eq(catalogSweeps.source, source));
        this.skipLogged.delete(source);
        this.metrics.observeCatalogRefresh({ source, result: "ok" });
        this.log.log({
          msg: "catalog refreshed",
          source,
          mode: "paced",
          pagesDone: pagesBefore + pages,
          removed,
          relations,
          ms: this.now().getTime() - startedAt.getTime(),
        });

        return { source, written, removed };
      } catch (error) {
        return await this.sweepStopped(source, pacing, error, pagesBefore + pages);
      }
    } finally {
      this.sweeping.delete(source);
    }
  }

  /** A sweep that stopped on an error keeps its cursor and waits; a missing or refused key is a skip, not a failure. */
  private async sweepStopped(
    source: SourceId,
    pacing: SweepPacing,
    error: unknown,
    pagesDone: number
  ): Promise<RefreshResult> {
    const code = error instanceof SourceError ? error.code : "upstream_unavailable";

    if (error instanceof SourceError && (code === "credentials_required" || code === "forbidden")) {
      // A sweep that never got a page leaves no trace; one with progress waits a pause so a daily trigger does not retry it at once.
      await (pagesDone === 0
        ? this.db.delete(catalogSweeps).where(eq(catalogSweeps.source, source))
        : this.db
            .update(catalogSweeps)
            .set({
              status: "waiting",
              nextRunAt: new Date(this.now().getTime() + this.pauseMs(pacing)),
              lastError: code,
            })
            .where(eq(catalogSweeps.source, source)));
      this.metrics.observeCatalogRefresh({ source, result: "skipped" });

      if (!this.skipLogged.has(source)) {
        this.skipLogged.add(source);
        this.log.warn({
          msg: "catalog refresh skipped, the server key is missing or refused; the catalog is left as it was",
          source,
          code,
        });
      }

      return { source, written: 0, removed: 0 };
    }

    const wait =
      error instanceof SourceError && code === "upstream_rate_limited"
        ? retryDelayMs(error.retryAfterSeconds ?? RETRY_FLOOR_SECONDS, this.sweepOptions.random)
        : this.pauseMs(pacing);

    await this.db
      .update(catalogSweeps)
      .set({ status: "waiting", nextRunAt: new Date(this.now().getTime() + wait), lastError: code })
      .where(eq(catalogSweeps.source, source));
    this.metrics.observeCatalogRefresh({ source, result: "failed" });
    this.log.warn({
      msg: "catalog sweep stopped, it resumes from its cursor after a pause",
      source,
      code,
      pagesDone,
      error: error instanceof Error ? error.message : String(error),
    });

    throw error;
  }

  /**
   * Rewrites a Source's aliases and implications in full, every refresh: edges have no delta, and a deleted one is
   * only seen by its absence. Rows are stamped as they are seen and the unseen ones removed at the end, so a sweep
   * that stops halfway leaves the old edges and an old oldest stamp, which is what makes them stale to readers.
   * Returns how many edges were written, or null when the Source has none to give.
   */
  private async sweepRelations(source: SourceId): Promise<number | null> {
    const relations = this.registry.get(source).reads.relations;

    if (!relations) {
      return null;
    }

    const startedAt = new Date();
    let written = 0;

    for await (const page of relations.scan()) {
      // oxlint-disable-next-line no-await-in-loop
      written += await this.writeRelations(source, page, startedAt);
    }

    // A Source that publishes relations has tens of thousands; none means it answered wrongly, and pruning on it would empty them.
    if (written === 0) {
      throw new SourceError("upstream_unavailable", `${source} returned no tag relations.`);
    }

    await this.db
      .delete(tagRelations)
      .where(and(eq(tagRelations.source, source), lt(tagRelations.updatedAt, startedAt)));

    return written;
  }

  private async writeRelations(source: SourceId, page: readonly CatalogRelation[], at: Date): Promise<number> {
    const unique = new Map(page.map((edge) => [`${edge.kind}\0${edge.antecedent}\0${edge.consequent}`, edge]));
    const rows = [...unique.values()].map((edge) => ({
      source,
      kind: edge.kind,
      antecedent: edge.antecedent,
      consequent: edge.consequent,
      createdAt: edge.createdAt,
      updatedAt: at,
    }));

    for (let from = 0; from < rows.length; from += BATCH) {
      // oxlint-disable-next-line no-await-in-loop
      await this.db
        .insert(tagRelations)
        .values(rows.slice(from, from + BATCH))
        .onConflictDoUpdate({
          target: [tagRelations.source, tagRelations.kind, tagRelations.antecedent, tagRelations.consequent],
          set: { createdAt: sql`excluded.created_at`, updatedAt: sql`excluded.updated_at` },
        });
    }

    return rows.length;
  }

  /**
   * When to resume from, or null for a full sweep: the last full sweep did not finish (or was never recorded), or it
   * began a week ago. A delta on top of a partial catalog would leave the rest of the Source missing for good.
   */
  private async deltaSince(source: SourceId): Promise<Date | null> {
    const [sweep] = await this.db.select().from(catalogSweeps).where(eq(catalogSweeps.source, source));

    if (sweep?.status !== "done" || Date.now() - sweep.startedAt.getTime() > FULL_SWEEP_EVERY_MS) {
      return null;
    }

    const [row] = await this.db
      .select({ newest: max(tags.updatedAt) })
      .from(tags)
      .where(eq(tags.source, source));

    return row?.newest ? new Date(row.newest.getTime() - DELTA_OVERLAP_MS) : null;
  }

  private async removeEmpty(source: SourceId, page: readonly CatalogTag[]): Promise<number> {
    const names = page.filter((tag) => tag.postCount === 0).map((tag) => tag.name);

    if (names.length === 0) {
      return 0;
    }

    return (
      await this.db
        .delete(tags)
        .where(and(eq(tags.source, source), inArray(tags.name, names)))
        .returning({ name: tags.name })
    ).length;
  }

  /** Upserts the tags that have Posts. Returns how many it wrote. */
  private async write(source: SourceId, page: readonly CatalogTag[], at: Date): Promise<number> {
    // The same name twice in one INSERT is an error in Postgres, so the last one wins here.
    const unique = new Map(page.filter((tag) => tag.postCount > 0).map((tag) => [tag.name, tag]));
    const rows = [...unique.values()].map((tag) => ({
      source,
      name: tag.name,
      category: tag.category,
      postCount: tag.postCount,
      sourceCategory: tag.sourceCategory ?? null,
      updatedAt: at,
    }));

    for (let from = 0; from < rows.length; from += BATCH) {
      // oxlint-disable-next-line no-await-in-loop
      await this.db
        .insert(tags)
        .values(rows.slice(from, from + BATCH))
        .onConflictDoUpdate({
          target: [tags.source, tags.name],
          set: {
            category: sql`excluded.category`,
            postCount: sql`excluded.post_count`,
            sourceCategory: sql`excluded.source_category`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
    }

    return rows.length;
  }
}
