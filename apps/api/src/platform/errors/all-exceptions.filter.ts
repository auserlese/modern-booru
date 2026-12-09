import { type ArgumentsHost, Catch, type ExceptionFilter, Inject } from "@nestjs/common";
import type { FastifyReply } from "fastify";
import { PinoLogger } from "nestjs-pino";

import type { ViewerRequest } from "../../auth/viewer";
import type { Env } from "../../config/env";
import { ENV } from "../../config/tokens";
import { PostHogService } from "../analytics/posthog.service";
import { classify } from "./problem";

const header = (request: ViewerRequest, name: string) => {
  const value = request.headers[name];

  return typeof value === "string" && value !== "" ? value : undefined;
};

/**
 * The one place an error becomes an answer. Every failure gets the same body (`application/problem+json`, with the request
 * id), a 5xx tells the caller nothing internal in production, and the log keeps what the caller is not told: a 5xx with its
 * stack at error (and in PostHog error tracking, when configured), a 4xx without one at info (the request line already carries its status).
 * A Source that took too long is the Source's trouble, not ours: it is a warn line without a stack, and the upstream metrics count it.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    @Inject(ENV) private readonly env: Pick<Env, "NODE_ENV">,
    @Inject(PinoLogger) private readonly logger: PinoLogger,
    @Inject(PostHogService) private readonly posthog: PostHogService
  ) {
    this.logger.setContext("Http");
  }

  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const reply = http.getResponse<FastifyReply>();
    const request = http.getRequest<ViewerRequest>();
    const { problem, headers, cause } = classify(error, this.env.NODE_ENV === "production");
    const requestId = request.id;

    if (problem.code === "upstream_timeout") {
      this.logger.warn({ status: problem.status, code: problem.code }, problem.detail);
    } else if (problem.status >= 500) {
      this.logger.error({ err: cause, status: problem.status }, "unhandled error");
      this.posthog.captureFailure(cause, {
        accountId: request.viewer?.account?.id,
        browserId: header(request, "x-posthog-distinct-id"),
        sessionId: header(request, "x-posthog-session-id"),
        properties: {
          $current_url: request.url,
          $request_method: request.method,
          $response_status_code: problem.status,
          requestId,
        },
      });
    } else {
      this.logger.info({ status: problem.status, ...(problem.code ? { code: problem.code } : {}) }, problem.detail);
    }

    for (const [name, value] of Object.entries(headers)) {
      void reply.header(name, value);
    }

    void reply
      .status(problem.status)
      .type("application/problem+json; charset=utf-8")
      .send({ ...problem, requestId });
  }
}
