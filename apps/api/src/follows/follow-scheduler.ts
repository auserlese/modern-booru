import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import { type Job, Queue, Worker } from "bullmq";
import { Redis } from "ioredis";

import type { QueueMonitor } from "../platform/queue-monitor";
import type { JobRequestContext } from "../platform/request-context";
import type { FollowPoller } from "./follow-poller";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";

export type FollowScheduler = {
  /** Ask for one search to be read soon, ahead of its turn. Best effort: the tick reads it anyway when it is due. */
  requestPoll(targetId: string): Promise<void>;
};

/** `requestId` names the request that asked for a poll, so the poll's log lines tie back to it. The tick has none. */
export type FollowJob = { targetId: string; requestId?: string } | Record<string, never>;

export type FollowSchedulerOptions = {
  redisUrl: string;
  /** Run the worker (and register the tick) in this process. */
  worker: boolean;
  tickSeconds: number;
  /** Namespaces the queue's keys in Redis; tests use their own. */
  prefix?: string;
  context?: JobRequestContext;
  monitor?: Pick<QueueMonitor, "watch">;
};

const QUEUE = "follows";

/**
 * Follow polling on BullMQ (ADR 0003): a repeating tick finds searches that are due, and a one-off job reads a
 * brand new search at once. The tick is a job scheduler keyed by name, so any number of API and worker processes
 * registering it leave one schedule. Connections open only when first needed.
 */
export class BullFollowScheduler implements FollowScheduler, OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger("Follows");
  private connections: Redis[] = [];
  private queue: Queue<FollowJob> | null = null;
  private worker: Worker<FollowJob> | null = null;

  constructor(
    private readonly options: FollowSchedulerOptions,
    private readonly poller: Pick<FollowPoller, "runDue" | "pollTarget">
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

  private get jobs(): Queue<FollowJob> {
    this.queue ??= new Queue<FollowJob>(QUEUE, {
      connection: this.connect(),
      ...(this.options.prefix ? { prefix: this.options.prefix } : {}),
    });

    return this.queue;
  }

  async requestPoll(targetId: string): Promise<void> {
    const requestId = this.options.context?.currentId();

    await this.jobs.add("poll", { targetId, ...(requestId === undefined ? {} : { requestId }) }, { jobId: `poll-${targetId}`, removeOnComplete: true, removeOnFail: true });
  }

  async onApplicationBootstrap() {
    if (!this.options.worker) {
      return;
    }

    // A finished tick is not worth keeping: left alone, BullMQ holds each one as `repeat:tick:<time>`, one key a minute.
    await this.jobs.upsertJobScheduler(
      "tick",
      { every: inMilliseconds(this.options.tickSeconds, TIME_UNIT.SECOND) },
      { name: "tick", data: {}, opts: { removeOnComplete: true, removeOnFail: true } }
    );

    // One job at a time: polls are sequential by design, and the tick leases what it takes.
    this.worker = new Worker<FollowJob>(QUEUE, (job) => this.process(job), {
      connection: this.connect(),
      concurrency: 1,
      ...(this.options.prefix ? { prefix: this.options.prefix } : {}),
    });
    this.worker.on("error", (error) => this.log.warn(error.message));
  }

  private async process(job: Job<FollowJob>): Promise<void> {
    const work = () => ("targetId" in job.data ? this.poller.pollTarget(job.data.targetId) : this.poller.runDue());
    const requestId = "requestId" in job.data ? job.data.requestId : undefined;

    await (this.options.context ? this.options.context.runAs(requestId, async () => void (await work())) : work());
  }

  async onApplicationShutdown() {
    await this.worker?.close();
    await this.queue?.close();

    for (const connection of this.connections) {
      connection.disconnect();
    }
  }
}

/** The scheduler for tests: requests wait in memory until `drain` reads them. */
export class MemoryFollowScheduler implements FollowScheduler {
  readonly requested: string[] = [];
  private poller: FollowPoller | null = null;

  attach(poller: FollowPoller) {
    this.poller = poller;
  }

  requestPoll(targetId: string) {
    this.requested.push(targetId);

    return Promise.resolve();
  }

  async drain(): Promise<void> {
    for (let id = this.requested.shift(); id; id = this.requested.shift()) {
      // oxlint-disable-next-line no-await-in-loop
      await this.poller?.pollTarget(id);
    }
  }
}
