import { Controller, HttpCode, Inject, NotFoundException, Post } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { FollowPoller } from "./follow-poller";
import { Public } from "../authz/access";

/**
 * Polls every followed search now, for tests and the browser e2e that cannot wait an interval. It answers 404
 * unless `FOLLOW_TEST_ENDPOINT` is on, and the environment refuses that flag in production. Not in the OpenAPI.
 */
@ApiExcludeController()
@Public()
@Controller("test/follows")
export class TestPollController {
  constructor(
    @Inject(FollowPoller) private readonly poller: FollowPoller,
    @Inject(ENV) private readonly env: Pick<Env, "FOLLOW_TEST_ENDPOINT">
  ) {}

  @Post("poll")
  @HttpCode(200)
  async poll() {
    if (!this.env.FOLLOW_TEST_ENDPOINT) {
      throw new NotFoundException();
    }

    return { polled: await this.poller.runDue({ force: true }) };
  }
}
