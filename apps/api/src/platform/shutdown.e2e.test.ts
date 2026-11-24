import { Controller, Get } from "@nestjs/common";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterEach, describe, expect, it } from "vitest";

import { createPlatformApp } from "../../test/platform-app";

@Controller("slow")
class SlowController {
  @Get()
  async slow() {
    await new Promise((done) => setTimeout(done, 300));

    return { finished: true };
  }
}

let app: NestFastifyApplication | undefined;

afterEach(async () => {
  await app?.close().catch(() => undefined);
});

describe("graceful shutdown", () => {
  it("lets a request in flight finish, then refuses new connections", async () => {
    app = await createPlatformApp([SlowController], { LOG_LEVEL: "silent" });

    await app.listen(0, "127.0.0.1");

    const url = await app.getUrl();
    const inFlight = fetch(`${url}/slow`).then(async (response) => ({ status: response.status, body: await response.json() }));

    await new Promise((done) => setTimeout(done, 50));

    const closing = app.close();

    expect(await inFlight).toEqual({ status: 200, body: { finished: true } });
    await closing;
    await expect(fetch(`${url}/slow`)).rejects.toThrow();
  });
});
