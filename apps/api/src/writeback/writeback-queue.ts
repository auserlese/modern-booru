import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import { type Job, Queue, UnrecoverableError, Worker } from "bullmq";
import { Redis } from "ioredis";

import { PushFailed, type WritebackJob, type WritebackQueue } from "./jobs";
import type { JobRequestContext } from "../platform/request-context";
import type { QueueMonitor } from "../platform/queue-monitor";
import type { WritebackRunner } from "./writeback-runner";
import { inSeconds, TIME_UNIT } from "../platform/duration";

export type WritebackQueueOptions = {
  redisUrl: string;
  /** Run the worker in this process. */
  worker: boolean;
  maxAttempts: number;
  backoffMs: number;
  /** Namespaces the queue's keys in Redis; tests use their own. */
  prefix?: string;
  /** Stamps each job with the request that made it, and re-enters that request's id while the job runs. */
  context?: JobRequestContext;
  /** Told about this queue so metrics and readiness can read its depth. */
  monitor?: Pick<QueueMonitor, "watch">;
};

const QUEUE = "writeback";
/** Failed jobs stay a week as the dead-letter record, then Redis drops them. */
const DEAD_LETTER_KEEP_SECONDS = inSeconds(7, TIME_UNIT.DAY);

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
  ) {
    options.monitor?.watch({
      name: QUEUE,
      counts: () => this.jobs.getJobCounts("waiting", "active", "delayed", "failed"),
    });
  }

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
    const requestId = this.options.context?.currentId();

    await this.jobs.add("push", requestId === undefined ? job : { ...job, requestId }, {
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
    // The worker emits this outside the job's own context, so the request is entered by hand.
    this.worker.on("failed", (job, error) =>
      void this.inRequest(job?.data.requestId, () => {
        this.log.warn(`push ${job?.data.kind} ${job?.data.postId} failed: ${error.message}`);

        return Promise.resolve();
      })
    );
  }

  private async process(job: Job<WritebackJob>): Promise<void> {
    const { requestId, ...data } = job.data;

    try {
      await this.inRequest(requestId, () =>
        this.runner.run(data, { attempt: job.attemptsMade + 1, maxAttempts: this.options.maxAttempts })
      );
    } catch (error) {
      if (error instanceof PushFailed && !error.retryable) {
        throw new UnrecoverableError(error.message);
      }

      throw error;
    }
  }

  private inRequest(requestId: string | undefined, work: () => Promise<void>): Promise<void> {
    return this.options.context ? this.options.context.runAs(requestId, work) : work();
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
