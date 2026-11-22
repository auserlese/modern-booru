import { type ArgumentsHost, Catch, type ExceptionFilter } from "@nestjs/common";
import type { FastifyReply } from "fastify";

import { SourceError } from "./errors";

/** Turns a SourceError into the typed body and status the UI renders. */
@Catch(SourceError)
export class SourceErrorFilter implements ExceptionFilter<SourceError> {
  catch(error: SourceError, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();

    if (error.retryAfterSeconds !== undefined) {
      void reply.header("retry-after", String(error.retryAfterSeconds));
    }

    void reply.status(error.status).send(error.toBody());
  }
}
