import type { z } from "zod";

/** The API answered with a non-2xx status. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, statusText: string) {
    super(`API responded ${status} ${statusText}`.trim());
    this.name = "ApiError";
    this.status = status;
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
