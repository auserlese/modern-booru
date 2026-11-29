import type { ActionKind } from "@unibooru/schemas";

/**
 * What a queued push carries: ids only. The key is resolved when the job runs, so a Credential removed after
 * the Favorite was made is honoured, and no secret ever sits in Redis next to the queue.
 * `credentialSession` is the opaque id of the visitor's ephemeral Credential set (the browser cookie's value),
 * so a session key can sign the push for as long as it lives; it is null for a request without one.
 */
export type WritebackJob = {
  accountId: string;
  postId: string;
  kind: ActionKind;
  credentialSession: string | null;
  /** The id of the request that queued the push (`X-Request-Id`), so the job's log lines tie back to it. Set by the queue, never by callers. */
  requestId?: string;
};

export type WritebackQueue = {
  enqueue(job: WritebackJob): Promise<void>;
};

export const WRITEBACK_QUEUE = Symbol("WRITEBACK_QUEUE");

/** A push that did not land. `retryable` failures (slow-down, 5xx, timeouts) are tried again; the rest are final. */
export class PushFailed extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = "PushFailed";
  }
}
