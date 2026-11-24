import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";

let app: NestFastifyApplication | undefined;

afterEach(async () => {
  await app?.close();
});

const signIn = (server: NestFastifyApplication, address: string) =>
  server
    .inject({
      method: "POST",
      url: "/auth/sign-in/email",
      headers: { "content-type": "application/json", "x-forwarded-for": address },
      payload: { email: "nobody@example.test", password: "wrong-password-0123" },
    })
    .then((response) => response.statusCode);

describe("sign-in throttling (Better Auth's per-address limit, 10 a minute)", () => {
  it("answers 429 from the eleventh attempt of one address, and still serves another address", async () => {
    app = (await createTestApp({ AUTH_RATE_LIMIT: true })).app;

    const codes: number[] = [];

    for (let attempt = 0; attempt < 11; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop
      codes.push(await signIn(app, "203.0.113.7"));
    }

    expect(codes.slice(0, 10)).not.toContain(429);
    expect(codes[10]).toBe(429);
    expect(await signIn(app, "203.0.113.8")).not.toBe(429);
  });
});
