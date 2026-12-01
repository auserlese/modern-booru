import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";

import { inMilliseconds, inSeconds, TIME_UNIT } from "../platform/duration";
import type { QueueMonitor } from "../platform/queue-monitor";
import type { StoryboardBuilder } from "./builder";
import type { BuildRequest, BuildState } from "./state";

export type StoryboardQueue = {
  state(key: string): Promise<BuildState>;
  /** Asks for a build. Asking again while one is queued or recently failed is the same job. */
  enqueue(request: BuildRequest): Promise<void>;
};

export type StoryboardQueueOptions = {
  redisUrl: string;
  worker: boolean;
  prefix?: string;
  monitor?: Pick<QueueMonitor, "watch">;
  now?: () => number;
};

const QUEUE = "storyboard";
/** A failed build answers `unavailable` this long, then the next ask builds again. */
export const RETRY_FAILED_AFTER_MS = inMilliseconds(1, TIME_UNIT.HOUR);

/**
 * Builds on BullMQ, one job per sprite key. Concurrency 1: each build is a full ffmpeg decode, and the player
 * keeps its live preview meanwhile, so a backlog costs only time.
 */
export class BullStoryboardQueue
  implements StoryboardQueue, OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly log = new Logger("Storyboard");
  private readonly now: () => number;
  private connections: Redis[] = [];
  private queue: Queue<BuildRequest> | null = null;
  private worker: Worker<BuildRequest> | null = null;

  constructor(
    private readonly options: StoryboardQueueOptions,
    private readonly builder: Pick<StoryboardBuilder, "build"> | null
  ) {
    this.now = options.now ?? Date.now;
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

  private get jobs(): Queue<BuildRequest> {
    this.queue ??= new Queue<BuildRequest>(QUEUE, {
      connection: this.connect(),
      ...(this.options.prefix ? { prefix: this.options.prefix } : {}),
    });

    return this.queue;
  }

  async state(key: string): Promise<BuildState> {
    const job = await this.jobs.getJob(key);

    if (!job) {
      return "none";
    }

    const state = await job.getState();

    if (state === "failed") {
      // removeOnFail's age is only enforced when another job fails, so a lone failure is forgotten here.
      if (this.now() - (job.finishedOn ?? 0) < RETRY_FAILED_AFTER_MS) {
        return "failed";
      }

      await job.remove().catch(() => undefined);

      return "none";
    }

    return state === "completed" || state === "unknown" ? "none" : "queued";
  }

  async enqueue(request: BuildRequest): Promise<void> {
    await this.jobs.add("build", request, {
      jobId: request.key,
      removeOnComplete: true,
      removeOnFail: { age: inSeconds(RETRY_FAILED_AFTER_MS, TIME_UNIT.MILLISECOND) },
    });
  }

  onApplicationBootstrap() {
    const { builder } = this;

    if (!this.options.worker || !builder) {
      return;
    }

    this.worker = new Worker<BuildRequest>(
      QUEUE,
      async (job) => {
        await builder.build(job.data);
      },
      {
        connection: this.connect(),
        concurrency: 1,
        ...(this.options.prefix ? { prefix: this.options.prefix } : {}),
      }
    );
    this.worker.on("error", (error) => this.log.warn(error.message));
    this.worker.on("failed", (job, error) =>
      this.log.warn({ msg: "storyboard build failed", key: job?.id, error: error.message })
    );
  }

  async onApplicationShutdown() {
    await this.worker?.close();
    await this.queue?.close();

    for (const connection of this.connections) {
      connection.disconnect();
    }
  }
}

/** The queue for tests: nothing builds until the test calls `runAll`. */
export class MemoryStoryboardQueue implements StoryboardQueue {
  readonly jobs = new Map<string, { request: BuildRequest; state: "queued" | "failed" }>();
  private builder: Pick<StoryboardBuilder, "build"> | null = null;

  attach(builder: Pick<StoryboardBuilder, "build"> | null) {
    this.builder = builder;
  }

  state(key: string): Promise<BuildState> {
    return Promise.resolve(this.jobs.get(key)?.state ?? "none");
  }

  enqueue(request: BuildRequest): Promise<void> {
    if (!this.jobs.has(request.key)) {
      this.jobs.set(request.key, { request, state: "queued" });
    }

    return Promise.resolve();
  }

  async runAll(): Promise<void> {
    for (const [key, job] of this.jobs) {
      if (job.state !== "queued" || !this.builder) {
        continue;
      }

      try {
        // oxlint-disable-next-line no-await-in-loop
        await this.builder.build(job.request);
        this.jobs.delete(key);
      } catch {
        job.state = "failed";
      }
    }
  }
}
