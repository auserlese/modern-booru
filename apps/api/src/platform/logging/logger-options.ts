import { isatty } from "node:tty";

import pino, { type LoggerOptions } from "pino";
import { type Options, startTime } from "pino-http";

import type { Env } from "../../config/env";
import { requestIdOf } from "../request-id";
import { REDACT_PATHS, redact } from "./redact";

type LoggingEnv = Pick<Env, "LOG_FORMAT" | "LOG_LEVEL" | "NODE_ENV" | "SLOW_REQUEST_MS">;

/** Routes whose every call would drown the log: probes and the metrics scrape. The health and metrics counters show their failures. */
const QUIET_PATH = /^\/(?:health\/(?:live|ready)|metrics)(?:\?|$)/;

export const isPretty = (env: Pick<Env, "LOG_FORMAT" | "NODE_ENV">, stdoutIsTty = isatty(1)) =>
  env.NODE_ENV !== "production" && (env.LOG_FORMAT === "pretty" || (env.LOG_FORMAT === "auto" && stdoutIsTty));

/** The URL as logged: the path, and the query with every value that can be a key or a login masked. */
export const loggableUrl = (url: string | undefined) => redact(url ?? "");

/** An error as logged: its message and stack pass through the same masking as free text (a connection string or a URL with a key can sit in either). */
export function serializeError(error: Error) {
  const serialized = pino.stdSerializers.errWithCause(error);

  return {
    ...serialized,
    message: redact(serialized.message),
    ...(serialized.stack === undefined ? {} : { stack: redact(serialized.stack) }),
  };
}

/** The root logger's options: JSON with ISO time and level names, secrets masked in objects and in text, no request or response bodies. */
export function baseOptions(env: Pick<LoggingEnv, "LOG_LEVEL">): LoggerOptions {
  return {
    level: env.LOG_LEVEL,
    base: { service: "nocturne-api" },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
    redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    hooks: {
      // Free text (a message, an upstream error that echoes a URL) goes through the same masking as objects.
      logMethod(args, method) {
        const [first, second] = args;

        if (typeof first === "string") {
          Reflect.apply(method, this, [redact(first), ...args.slice(1)]);
        } else if (typeof second === "string") {
          Reflect.apply(method, this, [first, redact(second), ...args.slice(2)]);
        } else {
          Reflect.apply(method, this, args);
        }
      },
    },
    serializers: { err: serializeError },
  };
}

/** What nestjs-pino hands to pino-http: one line per request with id, method, path, status and duration. */
export function httpOptions(env: LoggingEnv, stdoutIsTty?: boolean): Options {
  const pretty = isPretty(env, stdoutIsTty);
  // pino-http notes when the request began on the response; the level is chosen before it has worked out the duration.
  const isSlow = (response: object) => {
    const began: unknown = Reflect.get(response, startTime);

    return env.SLOW_REQUEST_MS > 0 && typeof began === "number" && Date.now() - began >= env.SLOW_REQUEST_MS;
  };

  return {
    ...baseOptions(env),
    ...(pretty
      ? { transport: { target: "pino-pretty", options: { colorize: true, singleLine: true, ignore: "pid,hostname,service" } } }
      : {}),
    genReqId: (request) => requestIdOf(request),
    // Per-request child loggers carry the request id only, not the whole serialized request.
    quietReqLogger: true,
    customAttributeKeys: { reqId: "reqId", responseTime: "durationMs" },
    serializers: {
      ...baseOptions(env).serializers,
      req: (request: { id?: string; method?: string; url?: string; remoteAddress?: string }) => ({
        method: request.method,
        url: loggableUrl(request.url),
        remoteAddress: request.remoteAddress,
      }),
      res: (response: { statusCode?: number }) => ({ statusCode: response.statusCode }),
    },
    autoLogging: {
      // Behind Nest's middleware `url` is relative to the mount point; `originalUrl` is what the caller asked for.
      ignore: (request) => {
        const url: unknown = Reflect.get(request, "originalUrl") ?? request.url;

        return typeof url === "string" && QUIET_PATH.test(url) && (request.method === "GET" || request.method === "HEAD");
      },
    },
    customLogLevel: (_request, response, error) => {
      if (error || response.statusCode >= 500) {
        return "error";
      }

      if (response.statusCode >= 400) {
        return "warn";
      }

      return isSlow(response) ? "warn" : "info";
    },
    customSuccessMessage: (_request, response) => {
      return isSlow(response) && response.statusCode < 400 ? "slow request" : "request completed";
    },
    customErrorMessage: () => "request failed",
    // pino-http invents an Error for a 5xx; the exception filter already logged the real one with its stack.
    customErrorObject: (_request, _response, _error, values: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(values).filter(([key]) => key !== "err")),
  };
}
