import { timingSafeEqual } from "node:crypto";

import { Controller, Get, Header, Headers, Inject, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";

import type { Env } from "../../config/env";
import { ENV } from "../../config/tokens";
import { SkipRateLimit } from "../../auth/user-rate-limit";
import { MetricsService } from "./metrics.service";
import { Public } from "../../authz/access";

const same = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);

  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Prometheus scrape target. It is off (404) until `METRICS_TOKEN` is set, then wants `Authorization: Bearer <token>`.
 * nginx never proxies it, so the token is the second lock, not the only one.
 */
@ApiExcludeController()
@SkipRateLimit()
@Public()
@Controller("metrics")
export class MetricsController {
  constructor(
    @Inject(ENV) private readonly env: Pick<Env, "METRICS_TOKEN">,
    @Inject(MetricsService) private readonly metrics: MetricsService
  ) {}

  @Get()
  @Header("cache-control", "no-store")
  @Header("content-type", "text/plain; version=0.0.4; charset=utf-8")
  async scrape(@Headers("authorization") authorization: string | undefined) {
    if (!this.env.METRICS_TOKEN) {
      throw new NotFoundException();
    }

    const given = /^Bearer (.+)$/.exec(authorization ?? "")?.[1];

    if (given === undefined || !same(given, this.env.METRICS_TOKEN)) {
      throw new UnauthorizedException();
    }

    return this.metrics.render();
  }
}
