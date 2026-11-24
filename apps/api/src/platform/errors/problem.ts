import { HttpException, HttpStatus } from "@nestjs/common";
import type { ApiErrorCode } from "@nocturne/schemas";
import { ZodValidationException } from "nestjs-zod";
import { z } from "zod";

import { SourceError } from "../../sources/errors";

/**
 * The body of every error answer, shaped after RFC 9457 (`type`, `title`, `status`, `detail`) and extended with what the UI
 * already reads (`code`, `message`, `retryAfterSeconds`, `terms`), the request id and, for validation, the fields at fault.
 */
export type Problem = {
  type: "about:blank";
  title: string;
  status: number;
  detail: string;
  /** The same text as `detail`, kept for the UI, which reads `message`. */
  message: string;
  code?: ApiErrorCode;
  requestId?: string;
  errors?: { path: string; message: string }[];
  retryAfterSeconds?: number;
  terms?: string[];
};

export type Classified = {
  problem: Omit<Problem, "requestId">;
  /** The headers the answer needs besides the body (`retry-after`). */
  headers: Record<string, string>;
  /** The error itself, kept for the log. Only a 5xx is logged with its stack. */
  cause: unknown;
};

const TITLES: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  409: "Conflict",
  413: "Payload Too Large",
  415: "Unsupported Media Type",
  422: "Unprocessable Entity",
  429: "Too Many Requests",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
};

const GENERIC_5XX = "Something went wrong on our side. Quote the request id if you report it.";

const titleOf = (status: number) => TITLES[status] ?? (status >= 500 ? "Server Error" : "Request Error");

const CODES = new Map<number, ApiErrorCode>([
  [401, "unauthorized"],
  [403, "forbidden"],
  [404, "not_found"],
  [409, "conflict"],
  [429, "too_many_requests"],
]);

const zodIssues = z.object({
  issues: z.array(z.object({ path: z.array(z.union([z.string(), z.number(), z.symbol()])), message: z.string() })),
});

function issuesOf(error: ZodValidationException): { path: string; message: string }[] {
  const parsed = zodIssues.safeParse(error.getZodError());

  return (parsed.success ? parsed.data.issues : []).map((issue) => ({ path: issue.path.map(String).join("."), message: issue.message }));
}

const fastifyError = z.object({ statusCode: z.number().int().min(400).max(499), code: z.string().startsWith("FST_ERR") });

/** A Fastify error (body too large, malformed JSON) carries its own 4xx status and a code that starts with FST_ERR. */
const fastifyStatus = (error: unknown): number | undefined => {
  const parsed = fastifyError.safeParse(error);

  return parsed.success ? parsed.data.statusCode : undefined;
};

/** What a caller is told about a failure, and what is kept for the log. In production a 5xx never carries the error's own words. */
export function classify(error: unknown, production: boolean): Classified {
  if (error instanceof SourceError) {
    const status = error.status;

    return {
      problem: {
        type: "about:blank",
        title: titleOf(status),
        status,
        detail: error.message,
        ...error.toBody(),
      },
      headers: error.retryAfterSeconds === undefined ? {} : { "retry-after": String(error.retryAfterSeconds) },
      cause: error,
    };
  }

  if (error instanceof ZodValidationException) {
    return {
      problem: {
        type: "about:blank",
        title: titleOf(400),
        status: 400,
        detail: "The request did not pass validation.",
        message: "The request did not pass validation.",
        errors: issuesOf(error),
      },
      headers: {},
      cause: error,
    };
  }

  const status = error instanceof HttpException ? error.getStatus() : (fastifyStatus(error) ?? HttpStatus.INTERNAL_SERVER_ERROR);
  const own = error instanceof Error ? error.message : "";
  const detail = status >= 500 && production ? GENERIC_5XX : status >= 500 && !own ? GENERIC_5XX : own || titleOf(status);
  const code = CODES.get(status);

  return {
    problem: { type: "about:blank", title: titleOf(status), status, detail, message: detail, ...(code ? { code } : {}) },
    headers: {},
    cause: error,
  };
}

