import { Controller, Get, Inject, Res, ServiceUnavailableException } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import type { FastifyReply } from "fastify";

import { SkipRateLimit } from "../../auth/user-rate-limit";
import { ShutdownState } from "../shutdown";
import { ReadinessService } from "./readiness.service";
import { Public } from "../../authz/access";

/**
 * `GET /health/live` answers 200 while the process runs; `GET /health/ready` answers 503 with the failing dependency named
 * when this instance should not receive traffic. `GET /health` (the web app's panel) stays a summary that is always 200.
 * Terminus reports a failure as a 503 exception carrying the result; the probe's body is that result, not an error problem.
 */
@ApiExcludeController()
@SkipRateLimit()
@Public()
@Controller("health")
export class ProbesController {
  constructor(
    @Inject(ReadinessService) private readonly readiness: ReadinessService,
    @Inject(ShutdownState) private readonly shutdown: ShutdownState
  ) {}

  @Get("live")
  live(@Res({ passthrough: true }) reply: FastifyReply) {
    return this.answer(reply, () => this.readiness.live());
  }

  @Get("ready")
  ready(@Res({ passthrough: true }) reply: FastifyReply) {
    if (this.shutdown.closing) {
      void reply.status(503);

      return { status: "shutting_down" };
    }

    return this.answer(reply, () => this.readiness.ready());
  }

  private async answer(reply: FastifyReply, check: () => Promise<unknown>) {
    try {
      return await check();
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        void reply.status(503);

        return error.getResponse();
      }

      throw error;
    }
  }
}
