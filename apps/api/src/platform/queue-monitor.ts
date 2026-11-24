import { Injectable } from "@nestjs/common";

export type WatchedQueue = {
  name: string;
  /** Jobs by state; rejects when the queue's store cannot be reached. */
  counts: () => Promise<Record<string, number>>;
};

/** The queues this process knows about, so the metrics gauge and the readiness check read them without importing the modules that own them. */
@Injectable()
export class QueueMonitor {
  private readonly queues: WatchedQueue[] = [];

  watch(queue: WatchedQueue) {
    this.queues.push(queue);
  }

  list(): readonly WatchedQueue[] {
    return this.queues;
  }
}
