import { type BeforeApplicationShutdown, Injectable, type LoggerService } from "@nestjs/common";
import { inMilliseconds, TIME_UNIT } from "./duration";

/**
 * SIGTERM and SIGINT close the app: the listener stops, requests in flight finish, then the workers, Redis and the pool close,
 * and the process exits 0. (Nest's own `enableShutdownHooks` re-raises the signal afterwards, which reads as exit 143.)
 * A request that never finishes does not hold the process: after `seconds` it exits 1. `unref` so the timer never keeps a clean exit waiting.
 */
export function shutDownOnSignal(app: { close(): Promise<void> }, seconds: number, log: LoggerService) {
  let closing = false;

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      if (closing) {
        return;
      }

      closing = true;
      log.log(`${signal} received: no new requests, finishing the ones in flight (at most ${seconds}s)`);
      setTimeout(() => {
        log.error(`still not closed after ${seconds}s, exiting`);
        process.exit(1);
      }, inMilliseconds(seconds, TIME_UNIT.SECOND)).unref();
      app.close().then(
        () => {
          log.log("closed cleanly");
          process.exit(0);
        },
        (error: unknown) => {
          log.error({ err: error, msg: "closing failed" });
          process.exit(1);
        }
      );
    });
  }
}

/** A crash is logged as one structured line before the process dies, instead of a raw stack on stderr, and reported to `reportFatal` (error tracking) first. */
export function logProcessFailures(log: LoggerService, reportFatal: (error: unknown) => Promise<void> = () => Promise.resolve()) {
  process.on("unhandledRejection", (reason) => {
    log.error({ err: reason, msg: "unhandled promise rejection" });
    void reportFatal(reason);
  });
  process.on("uncaughtException", (error) => {
    log.error({ err: error, msg: "uncaught exception" });
    // The report gets a moment to leave before the process dies; exiting at once would drop it.
    void reportFatal(error).finally(() => process.exit(1));
  });
}

/**
 * True from the moment Nest starts closing the app. Answers sent after that carry `Connection: close`, so a keep-alive
 * connection that a request in flight was using ends with it instead of holding the listener open for the idle timeout,
 * and readiness answers 503 so a load balancer stops sending new work.
 */
@Injectable()
export class ShutdownState implements BeforeApplicationShutdown {
  closing = false;

  beforeApplicationShutdown() {
    this.closing = true;
  }
}
