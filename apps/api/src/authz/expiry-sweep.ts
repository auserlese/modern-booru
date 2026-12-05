import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";

import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import { PolicyWriter } from "./policy-writer";

const EVERY_MS = inMilliseconds(5, TIME_UNIT.MINUTE);

/**
 * Deletes expired roles and grants so they leave the admin lists and the audit log says when they ended. Decisions
 * never wait for it: the evaluator already ignores an expired row. Safe to run in every process at once.
 */
@Injectable()
export class ExpirySweep implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger("ExpirySweep");
  private timer: NodeJS.Timeout | undefined;

  constructor(@Inject(PolicyWriter) private readonly writer: PolicyWriter) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      this.writer
        .sweepExpired()
        .then((removed) => removed > 0 && this.log.log(`removed ${removed} expired roles and grants`))
        .catch((error: unknown) => this.log.warn(`sweep failed: ${error instanceof Error ? error.message : String(error)}`));
    }, EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }
}
