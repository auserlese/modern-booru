import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { PostHog } from "posthog-node";

import type { Env } from "../../config/env";
import { ENV } from "../../config/tokens";
import { redact } from "../logging/redact";

/** The same masking the logs get: a failed connection's message can carry a password or a token, and PostHog is another party. */
function scrubbed(error: unknown): Error {
  const source = error instanceof Error ? error : new Error(String(error));
  const copy = new Error(redact(source.message));

  copy.name = source.name;
  copy.stack = source.stack ? redact(source.stack) : undefined;

  return copy;
}

export type FailureContext = {
  /** The signed-in Account id, which is also what the browser identifies as. */
  accountId?: string;
  /** The browser's own id from the tracing headers; client-controlled, so only a fallback for anonymous callers. */
  browserId?: string;
  sessionId?: string;
  properties?: Record<string, unknown>;
};

/**
 * The one PostHog client of the process. Without POSTHOG_PROJECT_TOKEN there is no client and every call is a no-op, so
 * callers never check. Only failures are sent from here (events stay in the browser), and a clean shutdown flushes the queue.
 */
@Injectable()
export class PostHogService implements OnApplicationShutdown {
  private readonly client: PostHog | null;

  constructor(@Inject(ENV) env: Pick<Env, "POSTHOG_PROJECT_TOKEN" | "POSTHOG_HOST">) {
    this.client = env.POSTHOG_PROJECT_TOKEN
      ? new PostHog(env.POSTHOG_PROJECT_TOKEN, { host: env.POSTHOG_HOST })
      : null;
  }

  get enabled() {
    return this.client !== null;
  }

  captureFailure(error: unknown, { accountId, browserId, sessionId, properties }: FailureContext = {}) {
    this.client?.captureException(scrubbed(error), {
      distinctId: accountId ?? browserId,
      properties: { ...(sessionId ? { $session_id: sessionId } : {}), ...properties },
    });
  }

  /** For a process about to exit: sends now instead of queueing. */
  async captureFatal(error: unknown) {
    this.client?.captureException(scrubbed(error));
    await this.client?.flush();
  }

  async onApplicationShutdown() {
    await this.client?.shutdown();
  }
}
