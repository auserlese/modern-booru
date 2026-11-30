import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";

import type { QueueMonitor } from "../platform/queue-monitor";
import type { HistoryImporter } from "./history-importer";

export type HistoryScheduler = {
  /** Ask for a step soon, ahead of the next tick. Best effort: the tick runs it anyway when it is due. */
  nudge(): Promise<void>;
};

export type HistorySchedulerOptions = {
  redisUrl: string;
  /** Run the worker (and register the tick) in this process. */
  worker: boolean;
  /** Namespaces the queue's keys in Redis; tests use their own. */
  prefix?: string;
  monitor?: Pick<QueueMonitor, "watch">;
};

const QUEUE = "history";
/** Often enough for the fastest pace (Safebooru, a page a second); each import still waits for its own `next_run_at`. */
const TICK_MS = 1000;

/**
 * History imports on BullMQ, like Follow polling: a repeating tick steps every import that is due. The tick is a
 * job scheduler keyed by name, so any number of processes registering it leave one schedule, and one job runs at a
 * time. Connections open only when first needed.
 */
export class BullHistoryScheduler implements HistoryScheduler, OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger("History");
  private connections: Redis[] = [];
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    private readonly options: HistorySchedulerOptions,
    private readonly importer: Pick<HistoryImporter, "runDue">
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
    await this.jobs.add("step", {}, { jobId: "nudge", removeOnComplete: true, removeOnFail: true });
  }

  async onApplicationBootstrap() {
    if (!this.options.worker) {
      return;
    }

    await this.jobs.upsertJobScheduler(
      "tick",
      { every: TICK_MS },
      { name: "tick", data: {}, opts: { removeOnComplete: true, removeOnFail: true } }
    );
    this.worker = new Worker(QUEUE, async () => void (await this.importer.runDue()), {
      connection: this.connect(),
      concurrency: 1,
      ...(this.options.prefix ? { prefix: this.options.prefix } : {}),
    });
    this.worker.on("error", (error) => this.log.warn(error.message));
  }

  async onApplicationShutdown() {
    await this.worker?.close();
    await this.queue?.close();

    for (const connection of this.connections) {
      connection.disconnect();
    }
  }
}

/** The scheduler for tests: nothing runs until the test calls the importer itself. */
export class MemoryHistoryScheduler implements HistoryScheduler {
  nudges = 0;

  nudge() {
    this.nudges += 1;

    return Promise.resolve();
  }
}
