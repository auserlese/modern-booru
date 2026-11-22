import { type ApiErrorBody, type ApiErrorCode, apiErrorStatus } from "@nocturne/schemas";

/** A failure with a code the UI knows how to render. Adapters and the upstream client throw only this. */
export class SourceError extends Error {
  readonly code: ApiErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(
    code: ApiErrorCode,
    message: string,
    options?: { retryAfterSeconds?: number; cause?: unknown }
  ) {
    super(message, { cause: options?.cause });
    this.name = "SourceError";
    this.code = code;

    if (options?.retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = options.retryAfterSeconds;
    }
  }

  get status(): number {
    return apiErrorStatus[this.code];
  }

  toBody(): ApiErrorBody {
    return {
      code: this.code,
      message: this.message,
      ...(this.retryAfterSeconds === undefined
        ? {}
        : { retryAfterSeconds: this.retryAfterSeconds }),
    };
  }
}
