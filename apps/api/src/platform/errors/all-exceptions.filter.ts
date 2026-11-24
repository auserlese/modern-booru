import { type ArgumentsHost, Catch, type ExceptionFilter, Inject } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { PinoLogger } from "nestjs-pino";

import type { Env } from "../../config/env";
import { ENV } from "../../config/tokens";
import { classify } from "./problem";

/**
 * The one place an error becomes an answer. Every failure gets the same body (`application/problem+json`, with the request
 * id), a 5xx tells the caller nothing internal in production, and the log keeps what the caller is not told: a 5xx with its
 * stack at error, a 4xx without one at info (the request line already carries its status).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    @Inject(ENV) private readonly env: Pick<Env, "NODE_ENV">,
    @Inject(PinoLogger) private readonly logger: PinoLogger
  ) {
    this.logger.setContext("Http");
  }

  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const reply = http.getResponse<FastifyReply>();
    const request = http.getRequest<FastifyRequest>();
    const { problem, headers, cause } = classify(error, this.env.NODE_ENV === "production");
    const requestId = request.id;

    if (problem.status >= 500) {
      this.logger.error({ err: cause, status: problem.status }, "unhandled error");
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
