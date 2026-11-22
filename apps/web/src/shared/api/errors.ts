import { zApiErrorDto } from "@nocturne/api-client";
import type { z } from "zod";

export type ApiErrorBody = z.infer<typeof zApiErrorDto>;
export type ApiErrorCode = ApiErrorBody["code"];

/**
 * The API answered with a non-2xx status. `body` is set when the API sent one of its typed errors
 * (`upstream_rate_limited`, `tag_limit_exceeded`...), which the UI renders with its own message.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody | undefined;

  constructor(status: number, statusText: string, body?: ApiErrorBody) {
    super(`API responded ${status} ${statusText}`.trim());
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }

  get code(): ApiErrorCode | undefined {
    return this.body?.code;
  }
}

/** Reads a typed error body out of an error response's text, or undefined when it is not one of ours. */
export function parseApiErrorBody(text: string | undefined): ApiErrorBody | undefined {
  if (!text) {
    return undefined;
  }

  try {
    const parsed = zApiErrorDto.safeParse(JSON.parse(text));

    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** No response arrived (offline, refused, CORS). */
export class NetworkError extends Error {
  constructor(cause: unknown) {
    super("The API could not be reached.", { cause });
    this.name = "NetworkError";
  }
}

/** A 2xx body that is not JSON or does not match the generated schema. */
export class ResponseParseError extends Error {
  readonly issues: readonly z.core.$ZodIssue[];

  constructor(message: string, issues: readonly z.core.$ZodIssue[] = []) {
    super(message);
    this.name = "ResponseParseError";
    this.issues = issues;
  }
}
