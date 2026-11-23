import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import { type Job, Queue, UnrecoverableError, Worker } from "bullmq";
import { Redis } from "ioredis";

import { PushFailed, type WritebackJob, type WritebackQueue } from "./jobs";
import type { WritebackRunner } from "./writeback-runner";

export type WritebackQueueOptions = {
  redisUrl: string;
  /** Run the worker in this process. */
  worker: boolean;
  maxAttempts: number;
  backoffMs: number;
  /** Namespaces the queue's keys in Redis; tests use their own. */
  prefix?: string;
};

const QUEUE = "writeback";
/** Failed jobs stay a week as the dead-letter record, then Redis drops them. */
const DEAD_LETTER_KEEP_SECONDS = 7 * 24 * 3600;

/**
 * The write-back queue on BullMQ (ADR 0003, 0008): exponential backoff, a bounded number of attempts, and the
 * failed set as the dead-letter. The worker runs inside the API by default (`WRITEBACK_WORKER`) or alone in
 * `worker.ts`. Both connections are made only when first needed, so booting without Redis still works.
 */
export class BullWritebackQueue implements WritebackQueue, OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger("Writeback");
  private connections: Redis[] = [];
  private queue: Queue<WritebackJob> | null = null;
  private worker: Worker<WritebackJob> | null = null;

  constructor(
    private readonly options: WritebackQueueOptions,
    private readonly runner: Pick<WritebackRunner, "run">
  ) {}

  private connect(): Redis {
    // BullMQ needs connections that wait for Redis instead of failing the command.
    const connection = new Redis(this.options.redisUrl, { maxRetriesPerRequest: null });

    connection.on("error", (error: Error) => this.log.warn(error.message || "connection refused"));
    this.connections.push(connection);

    return connection;
  }

  private get jobs(): Queue<WritebackJob> {
    this.queue ??= new Queue<WritebackJob>(QUEUE, {
      connection: this.connect(),
      ...(this.options.prefix ? { prefix: this.options.prefix } : {}),
    });

    return this.queue;
  }

  async enqueue(job: WritebackJob): Promise<void> {
    await this.jobs.add("push", job, {
      attempts: this.options.maxAttempts,
      backoff: { type: "exponential", delay: this.options.backoffMs },
      removeOnComplete: true,
      removeOnFail: { age: DEAD_LETTER_KEEP_SECONDS },
    });
  }

  onApplicationBootstrap() {
    if (!this.options.worker) {
      return;
    }

    this.worker = new Worker<WritebackJob>(QUEUE, (job) => this.process(job), {
      connection: this.connect(),
      concurrency: 2,
      ...(this.options.prefix ? { prefix: this.options.prefix } : {}),
    });
    this.worker.on("error", (error) => this.log.warn(error.message));
    this.worker.on("failed", (job, error) =>
      this.log.warn(`push ${job?.data.kind} ${job?.data.postId} failed: ${error.message}`)
    );
  }

  private async process(job: Job<WritebackJob>): Promise<void> {
    try {
      await this.runner.run(job.data, { attempt: job.attemptsMade + 1, maxAttempts: this.options.maxAttempts });
    } catch (error) {
      if (error instanceof PushFailed && !error.retryable) {
        throw new UnrecoverableError(error.message);
      }

      throw error;
    }
  }

  /** Jobs that ran out of attempts or failed for good, newest first. */
  async deadLetters(): Promise<WritebackJob[]> {
    return (await this.jobs.getFailed(0, 99)).map((job) => job.data);
  }

  async onApplicationShutdown() {
    await this.worker?.close();
    await this.queue?.close();

    for (const connection of this.connections) {
      connection.disconnect();
    }
  }
}

/** The queue for tests and for a process with no Redis: jobs wait in memory until `drain` runs them the way the worker would. */
export class MemoryWritebackQueue implements WritebackQueue {
  readonly pending: WritebackJob[] = [];
  readonly deadLetters: WritebackJob[] = [];
  private runner: WritebackRunner | null = null;

  constructor(private readonly maxAttempts = 3) {}

  attach(runner: WritebackRunner) {
    this.runner = runner;
  }

  enqueue(job: WritebackJob) {
    this.pending.push(job);

    return Promise.resolve();
  }

  /** Runs every waiting job, retrying a retryable failure up to the attempt limit with no delay between tries. */
  async drain(): Promise<void> {
    const { runner } = this;

    if (!runner) {
      throw new Error("Attach a runner first.");
    }

    for (let job = this.pending.shift(); job; job = this.pending.shift()) {
      for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
        try {
          // oxlint-disable-next-line no-await-in-loop
          await runner.run(job, { attempt, maxAttempts: this.maxAttempts });
          break;
        } catch (error) {
          if (!(error instanceof PushFailed) || !error.retryable) {
            this.deadLetters.push(job);
            break;
          }
        }
      }
    }
  }
}
