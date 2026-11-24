import type { LoggerService } from "@nestjs/common";

/** Nest's own startup chatter: one line per module, route and provider. Useful when something does not start; noise otherwise. */
const FRAMEWORK = new Set(["NestFactory", "InstanceLoader", "RoutesResolver", "RouterExplorer", "NestApplication"]);

type Line = (message: unknown, ...params: unknown[]) => void;

/** The same logger with the framework's startup lines moved down to debug, so `info` is what the app itself says. */
export function quietFramework(inner: LoggerService): LoggerService {
  const log: Line = (message, ...params) => {
    const context = params.at(-1);

    if (typeof context === "string" && FRAMEWORK.has(context)) {
      inner.debug?.(message, ...params);
    } else {
      inner.log(message, ...params);
    }
  };
  const warn: Line = (message, ...params) => {
    inner.warn(message, ...params);
  };
  const error: Line = (message, ...params) => {
    inner.error(message, ...params);
  };
  const debug: Line = (message, ...params) => {
    inner.debug?.(message, ...params);
  };
  const verbose: Line = (message, ...params) => {
    inner.verbose?.(message, ...params);
  };
  const fatal: Line = (message, ...params) => {
    inner.fatal?.(message, ...params);
  };

  return { log, warn, error, debug, verbose, fatal };
}
