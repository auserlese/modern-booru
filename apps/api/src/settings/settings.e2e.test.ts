import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { meSchema, settingListSchema } from "@unibooru/schemas";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import type { MailBox } from "../../test/mail-box";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import { TEST_REDIS_URL } from "../../test/test-redis";
import { RedisSettingsBus } from "./settings-bus";

const WEB = "http://localhost:5173";
const ROOT = "root@example.test";

let database: TestDatabase;
let first: NestFastifyApplication;
let second: NestFastifyApplication;
let mail: MailBox;

beforeAll(async () => {
  database = await createTestDatabase();

  const env = { ADMIN_EMAILS: [ROOT] };

  ({ app: first, mail } = await createTestApp(env, { databaseUrl: database.url, settingsBus: new RedisSettingsBus(TEST_REDIS_URL), safeModeLocked: "shipped-default" }));
  ({ app: second } = await createTestApp(env, { databaseUrl: database.url, settingsBus: new RedisSettingsBus(TEST_REDIS_URL), safeModeLocked: "shipped-default" }));
});

afterAll(async () => {
  await first.close();
  await second.close();
  await database.drop();
});

async function signedIn(email: string) {
  const cookies = new Map<string, string>();
  const call = async (app: NestFastifyApplication, method: "GET" | "POST" | "PUT", url: string, body?: unknown) => {
    const response = await app.inject({
      method,
      url,
      headers: {
        origin: WEB,
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });

    for (const cookie of response.cookies) {
      cookies.set(cookie.name, cookie.value);
    }

    return response;
  };
  const username = email.split("@")[0] ?? "x";

  await call(first, "POST", "/auth/sign-up/email", {
    name: username,
    username,
    email,
    password: "correct horse battery",
    adultConfirmed: true,
    callbackURL: `${WEB}/login`,
  });
  const link = new URL(mail.linkTo(email));

  await call(first, "GET", `${link.pathname.replace(/^\/api/, "")}${link.search}`);

  return call;
}

const lockedFor = async (call: Awaited<ReturnType<typeof signedIn>>, app: NestFastifyApplication) =>
  meSchema.parse((await call(app, "GET", "/me")).json()).preferences?.safeModeLocked;

describe("instance settings across processes", () => {
  it("starts locked by default, then two API processes agree on a change made in one", async () => {
    const owner = await signedIn(ROOT);
    const reader = await signedIn("reader@example.test");
    const [seeded] = settingListSchema.parse((await owner(first, "GET", "/admin/settings")).json()).items;

    expect(seeded).toMatchObject({ key: "safeMode.locked", value: true, source: "default", version: 0 });
    expect(await lockedFor(reader, second)).toBe(true);

    expect((await owner(first, "PUT", "/admin/settings/safeMode.locked", { value: false, version: 0 })).statusCode).toBe(200);

    await expect.poll(() => lockedFor(reader, second), { timeout: 2000, interval: 50 }).toBe(false);
    expect(await lockedFor(reader, first)).toBe(false);
  });
});
