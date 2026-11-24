import { Controller, Get } from "@nestjs/common";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterEach, describe, expect, it } from "vitest";

import { LogSink } from "../../../test/log-sink";
import { createPlatformApp } from "../../../test/platform-app";

@Controller("slow")
class SlowController {
  @Get()
  async slow() {
    await new Promise((done) => setTimeout(done, 40));

    return { ok: true };
  }

  @Get("fast")
  fast() {
    return { ok: true };
  }
}

const sink = new LogSink();
let app: NestFastifyApplication | undefined;

afterEach(async () => {
  await app?.close();
});

describe("slow requests", () => {
  it("logs a request over SLOW_REQUEST_MS at warn as slow, with its duration, and a quick one at info", async () => {
    app = await createPlatformApp([SlowController], { LOG_LEVEL: "info", SLOW_REQUEST_MS: 20 }, sink);

    await app.inject({ method: "GET", url: "/slow" });
    await app.inject({ method: "GET", url: "/slow/fast" });

    const lines = sink.lines.filter((line) => line.req !== undefined);

    expect(lines[0]).toMatchObject({ level: "warn", msg: "slow request", res: { statusCode: 200 } });
    expect(Number(lines[0]?.durationMs)).toBeGreaterThanOrEqual(20);
    expect(lines[1]).toMatchObject({ level: "info", msg: "request completed" });
  });
});
