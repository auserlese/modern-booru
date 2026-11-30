import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";

import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import type { QueueMonitor } from "../platform/queue-monitor";
import type { SourceId } from "@unibooru/schemas";

import type { CatalogRefresher } from "./catalog-refresher";

export type CatalogScheduler = {
  /**
   * Ask for a refresh of every Source's catalog soon. Asking while one is already waiting changes nothing, and a
   * paced Source whose sweep is under way is left to finish it.
   */
  nudge(): Promise<void>;
};

type JobData = { source?: SourceId; force?: boolean };

export type CatalogSchedulerOptions = {
  redisUrl: string;
  /** Run the worker (and register the daily schedule) in this process. */
  worker: boolean;
  /** Namespaces the queue's keys in Redis; tests use their own. */
  prefix?: string;
  monitor?: Pick<QueueMonitor, "watch">;
};

const QUEUE = "catalog";
const DAILY_MS = inMilliseconds(24, TIME_UNIT.HOUR);

/**
 * The Catalog refresh on BullMQ. A job scheduler keyed by name repeats it daily, so any number of processes
 * registering it leave one schedule; `boot` and `nudge` carry fixed job ids, so a second ask while one waits is the
 * same job. One worker with concurrency 1 runs them, so two refreshes never overlap.
 */
export class BullCatalogScheduler
  implements CatalogScheduler, OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly log = new Logger("Catalog");
  private connections: Redis[] = [];
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    private readonly options: CatalogSchedulerOptions,
    private readonly refresher: Pick<CatalogRefresher, "refreshAll" | "refreshEmpty" | "refresh" | "inProgress">
  ) {
    options.monitor?.watch({
      name: QUEUE,
      counts: () => this.jobs.getJobCounts("waiting", "active", "delayed", "failed"),
    });
  }

  private connect(): Redis {
    const connection = new Redis(this.options.redisUrl, { maxRetriesPerRequest: null });

    connection.on("error", (error: Error) => this.log.warn(error.message || "connection refused"));
    this.connections.push(connection);

    return connection;
  }

  private get jobs(): Queue {
    this.queue ??= new Queue(QUEUE, {
      connection: this.connect(),
      ...(this.options.prefix ? { prefix: this.options.prefix } : {}),
    });

    return this.queue;
  }

  async nudge(): Promise<void> {
    await this.jobs.add(
      "refresh",
      { force: true } satisfies JobData,
      { jobId: "nudge", removeOnComplete: true, removeOnFail: true }
    );
  }

  /** Gives every sweep under way a delayed job for its next burst. */
  private async arm(): Promise<void> {
    for (const sweep of await this.refresher.inProgress()) {
      const due = new Date(sweep.resumeAt).getTime();

      // oxlint-disable-next-line no-await-in-loop
      await this.jobs.add(
        "sweep",
        { source: sweep.source } satisfies JobData,
        {
          jobId: `sweep-${sweep.source}-${due}`,
          delay: Math.max(0, due - Date.now()),
          removeOnComplete: true,
          removeOnFail: true,
        }
      );
    }
  }

  async onApplicationBootstrap() {
    if (!this.options.worker) {
      return;
    }

    await this.jobs.upsertJobScheduler(
      "daily",
      { every: DAILY_MS },
      { name: "refresh", data: {}, opts: { removeOnComplete: true, removeOnFail: true } }
    );
    // A new deployment has no catalog until the first daily run, a day away; this fills the Sources that have none.
    await this.jobs.add("boot", {}, { jobId: "boot", removeOnComplete: true, removeOnFail: true });
    this.worker = new Worker<JobData>(
      QUEUE,
      async (job) => {
        try {
          if (job.name === "boot") {
            await this.refresher.refreshEmpty();
          } else if (job.name === "sweep" && job.data.source) {
            // `refresh` has logged and counted a failure, and the sweep waits for its next burst either way.
            await this.refresher.refresh(job.data.source, { force: false }).catch(() => undefined);
          } else {
            await this.refresher.refreshAll({ force: job.data.force === true });
          }
        } finally {
          await this.arm().catch((error: unknown) => this.log.warn(String(error)));
        }
      },
      {
        connection: this.connect(),
        concurrency: 1,
        ...(this.options.prefix ? { prefix: this.options.prefix } : {}),
      }
    );
    this.worker.on("error", (error) => this.log.warn(error.message));
    await this.arm().catch((error: unknown) => this.log.warn(String(error)));
  }

  async onApplicationShutdown() {
    await this.worker?.close();
    await this.queue?.close();

    for (const connection of this.connections) {
      connection.disconnect();
    }
  }
}

/** The scheduler for tests: nothing runs until the test calls the refresher itself. */
export class MemoryCatalogScheduler implements CatalogScheduler {
  nudges = 0;

  nudge() {
    this.nudges += 1;

    return Promise.resolve();
  }
}
