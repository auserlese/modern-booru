import type { LoggerService } from "@nestjs/common";

/**
 * After SIGTERM or SIGINT Nest closes the app: the listener stops, requests in flight finish, then workers, Redis and the pool
 * close. This is the backstop for a request that never finishes: the process exits 1 after `seconds`. `unref` so it never keeps a
 * clean exit waiting.
 */
export function armShutdownDeadline(seconds: number, log: LoggerService) {
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      log.log(`${signal} received: no new requests, finishing the ones in flight (at most ${seconds}s)`);
      setTimeout(() => {
        log.error(`still not closed after ${seconds}s, exiting`);
        process.exit(1);
      }, seconds * 1000).unref();
    });
  }
}

/** A crash is logged as one structured line before the process dies, instead of a raw stack on stderr. */
export function logProcessFailures(log: LoggerService) {
  process.on("unhandledRejection", (reason) => {
    log.error({ err: reason, msg: "unhandled promise rejection" });
  });
  process.on("uncaughtException", (error) => {
    log.error({ err: error, msg: "uncaught exception" });
    process.exit(1);
  });
}
