import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { credentialListSchema, credentialStatusSchema, postPageSchema, sourceListSchema } from "@unibooru/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeBooru, KEYED_POST_ID, startFakeBooru } from "../../test/fake-boorus";
import type { Env } from "../config/env";
import { credentialScope } from "../sources/credentials";
import { yandereCredential } from "../sources/yandere/yandere.adapter";
import { CREDENTIAL_COOKIE } from "./credential-cookie";

const WEB = "http://localhost:5173";
const GELBOORU = { user: "4242", secret: "right-gelbooru-key" };
const E621_A = { user: "alice", secret: "alice-e621-key" };
const E621_B = { user: "bob", secret: "bob-e621-key" };
const YANDERE = { user: "yuki", password: "hunter2" };

let gelbooru: FakeBooru;
let e621: FakeBooru;
let yandere: FakeBooru;
let app: NestFastifyApplication | undefined;
let now = 1_800_000_000_000;

beforeAll(async () => {
  gelbooru = await startFakeBooru("gelbooru", { key: GELBOORU });
  e621 = await startFakeBooru("e621", { key: [E621_A, E621_B] });
  yandere = await startFakeBooru("yandere", {
    key: { user: YANDERE.user, secret: "", passwordHash: yandereCredentialHash() },
  });
});

afterAll(async () => {
  await Promise.all([gelbooru.close(), e621.close(), yandere.close()]);
});

beforeEach(() => {
  now = 1_800_000_000_000;
  for (const fake of [gelbooru, e621, yandere]) {
    fake.reset();
  }
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

function yandereCredentialHash(): string {
  const credential = yandereCredential(YANDERE.user, YANDERE.password);

  return credential.kind === "moebooru" ? credential.passwordHash : "";
}

async function boot(overrides: Partial<Env> = {}) {
  const created = await createTestApp(
    {
      GELBOORU_BASE_URL: gelbooru.url,
      E621_BASE_URL: e621.url,
      YANDERE_BASE_URL: yandere.url,
      UPSTREAM_RATE_SCALE: 100,
      CREDENTIAL_TTL_SECONDS: 120,
      ...overrides,
    },
    { credentialNow: () => now }
  );

  app = created.app;

  return created.app;
}

/** One browser: keeps the Credential cookie between calls and sends the Origin of our own pages by default. */
function visitor(instance: NestFastifyApplication) {
  let cookie = "";
  const setCookies: string[] = [];

  const call = async (
    method: "GET" | "POST" | "DELETE",
    url: string,
    body?: object,
    headers: Record<string, string | undefined> = { origin: WEB }
  ) => {
    const response = await instance.inject({
      method,
      url,
      headers: { ...(cookie ? { cookie } : {}), ...headers },
      ...(body === undefined ? {} : { payload: body }),
    });
    const set = response.headers["set-cookie"];

    for (const line of [set].flat()) {
      if (line) {
        setCookies.push(line);
        cookie = line.split(";")[0] ?? cookie;
      }
    }

    return {
      status: response.statusCode,
      text: response.body,
      json: (): unknown => (response.body ? JSON.parse(response.body) : null),
    };
  };

  return { call, setCookies, cookie: () => cookie, forget: () => (cookie = "") };
}

const connect = (v: ReturnType<typeof visitor>, source: string, user: string, key: string) =>
  v.call("POST", `/credentials/${source}`, { user, key });

describe("the ephemeral Credential flow", () => {
  it("tests a key, keeps it behind an opaque cookie and never sends it back", async () => {
    const v = visitor(await boot());

    expect((await v.call("GET", "/posts?source=gelbooru")).status).toBe(428);
    expect(gelbooru.requests).toHaveLength(0);

    const wrong = await connect(v, "gelbooru", GELBOORU.user, "not-the-key");

    expect(wrong.status).toBe(403);
    expect(wrong.json()).toMatchObject({ code: "forbidden" });
    expect(v.setCookies).toHaveLength(0);
    expect(credentialListSchema.parse((await v.call("GET", "/credentials")).json()).items).toEqual([]);

    const right = await connect(v, "gelbooru", GELBOORU.user, GELBOORU.secret);
    const status = credentialStatusSchema.parse(right.json());

    expect(right.status).toBe(200);
    expect(status).toMatchObject({ source: "gelbooru", user: GELBOORU.user });
    expect(new Date(status.expiresAt ?? 0).getTime() - now).toBe(120_000);
    expect(Object.keys(status).toSorted()).toEqual(["expiresAt", "source", "storage", "user", "verifiedAt"]);

    const posts = await v.call("GET", "/posts?source=gelbooru");

    expect(posts.status).toBe(200);
    expect(gelbooru.requests.at(-1)).toContain(`api_key=${GELBOORU.secret}`);

    const listed = await v.call("GET", "/credentials");

    expect(credentialListSchema.parse(listed.json()).items).toHaveLength(1);

    for (const body of [right.text, listed.text, posts.text, wrong.text]) {
      expect(body).not.toContain(GELBOORU.secret);
      expect(body).not.toContain("not-the-key");
    }

    expect((await v.call("DELETE", "/credentials/gelbooru")).status).toBe(204);
    expect((await v.call("GET", "/posts?source=gelbooru")).status).toBe(428);
    expect(credentialListSchema.parse((await v.call("GET", "/credentials")).json()).items).toEqual([]);
  });

  it("sets a httpOnly, SameSite=Strict cookie scoped to the API path, Secure only over https", async () => {
    const plain = visitor(await boot());

    await connect(plain, "gelbooru", GELBOORU.user, GELBOORU.secret);

    const [line = ""] = plain.setCookies;

    expect(line).toMatch(new RegExp(`^${CREDENTIAL_COOKIE}=[A-Za-z0-9_-]{43};`));
    expect(line).toContain("HttpOnly");
    expect(line).toContain("SameSite=Strict");
    expect(line).toContain("Path=/api");
    expect(line).not.toContain("Secure");
    expect(line).not.toContain("Max-Age");
    expect(line).not.toContain(GELBOORU.secret);

    await app?.close();

    const secure = visitor(await boot({ AUTH_PUBLIC_URL: "https://unibooru.example/api" }));

    await secure.call("POST", "/credentials/gelbooru", { user: GELBOORU.user, key: GELBOORU.secret }, {
      origin: "https://unibooru.example",
    });

    expect(secure.setCookies[0]).toContain("; Secure");
  });

  it("keeps one cookie for many Sources", async () => {
    const v = visitor(await boot());

    await connect(v, "gelbooru", GELBOORU.user, GELBOORU.secret);
    const first = v.cookie();

    await connect(v, "e621", E621_A.user, E621_A.secret);

    expect(v.cookie()).toBe(first);
    expect(
      credentialListSchema
        .parse((await v.call("GET", "/credentials")).json())
        .items.map((item) => item.source)
        .toSorted()
    ).toEqual(["e621", "gelbooru"]);

    await v.call("DELETE", "/credentials/gelbooru");

    expect(
      credentialListSchema.parse((await v.call("GET", "/credentials")).json()).items.map((item) => item.source)
    ).toEqual(["e621"]);
  });

  it("slides the expiry on use, not on a status check, and forgets a lapsed set", async () => {
    const v = visitor(await boot());

    await connect(v, "gelbooru", GELBOORU.user, GELBOORU.secret);

    now += 100_000;
    expect((await v.call("GET", "/posts?source=gelbooru")).status).toBe(200);

    now += 100_000;
    // 200 s after connecting, past the 120 s TTL: only the use at 100 s kept it alive.
    const statuses = credentialListSchema.parse((await v.call("GET", "/credentials")).json());

    expect(statuses.items).toHaveLength(1);
    expect(new Date(statuses.items[0]?.expiresAt ?? 0).getTime() - now).toBe(20_000);

    now += 15_000;
    await v.call("GET", "/credentials");
    now += 10_000;

    // The status checks at 200 s and 215 s did not extend anything.
    expect(credentialListSchema.parse((await v.call("GET", "/credentials")).json()).items).toEqual([]);
    expect((await v.call("GET", "/posts?source=gelbooru&q=other")).status).toBe(428);
  });

  it("starts a new set when the cookie points at a lapsed one", async () => {
    const v = visitor(await boot());

    await connect(v, "gelbooru", GELBOORU.user, GELBOORU.secret);
    now += 500_000;

    expect((await connect(v, "e621", E621_A.user, E621_A.secret)).status).toBe(200);
    expect(
      credentialListSchema.parse((await v.call("GET", "/credentials")).json()).items.map((item) => item.source)
    ).toEqual(["e621"]);
  });

  it("ignores a cookie that is not an id we issued", async () => {
    const v = visitor(await boot());
    const response = await v.call("GET", "/credentials", undefined, { cookie: `${CREDENTIAL_COOKIE}=not-a-session` });

    expect(response.status).toBe(200);
    expect(credentialListSchema.parse(response.json()).items).toEqual([]);
  });

  it("maps what the Source says to typed errors and keeps nothing on failure", async () => {
    const v = visitor(await boot());

    gelbooru.fail({ status: 429, headers: { "retry-after": "7" } });
    const limited = await connect(v, "gelbooru", GELBOORU.user, GELBOORU.secret);

    expect(limited.status).toBe(429);
    expect(limited.json()).toMatchObject({ code: "upstream_rate_limited", retryAfterSeconds: 7 });

    // A Source that said slow down is left alone for the time it asked, so the next check runs on a fresh server.
    const fresh = visitor(await boot());

    gelbooru.fail({ status: 500 });
    const down = await connect(fresh, "gelbooru", GELBOORU.user, GELBOORU.secret);

    expect(down.status).toBe(502);
    expect(down.json()).toMatchObject({ code: "upstream_unavailable" });

    expect(v.setCookies).toHaveLength(0);
    expect(fresh.setCookies).toHaveLength(0);
    expect(credentialListSchema.parse((await v.call("GET", "/credentials")).json()).items).toEqual([]);

    const wrongE621 = await connect(v, "e621", E621_A.user, "nope");

    expect(wrongE621.status).toBe(403);
    expect(wrongE621.json()).toMatchObject({ code: "forbidden" });
  });

  it("refuses a Source that has no key", async () => {
    const v = visitor(await boot());
    const response = await connect(v, "safebooru", "x", "y");

    expect(response.status).toBe(422);
    expect(response.json()).toMatchObject({ code: "credentials_unsupported" });
    expect((await connect(v, "nowhere", "x", "y")).status).toBe(400);
    expect((await v.call("POST", "/credentials/gelbooru", { user: "", key: "" })).status).toBe(400);
  });

  it("signs a Moebooru login with the salted hash, never the password", async () => {
    const v = visitor(await boot());

    expect((await connect(v, "yandere", YANDERE.user, "wrong")).status).toBe(403);
    expect((await connect(v, "yandere", YANDERE.user, YANDERE.password)).status).toBe(200);
    expect((await v.call("GET", "/posts?source=yandere")).status).toBe(200);
    expect(yandere.requests.every((line) => !line.includes(YANDERE.password))).toBe(true);
    expect(yandere.requests.at(-1)).toContain(`password_hash=${yandereCredentialHash()}`);
  });

  it("uses the server's key when the visitor has none, and the visitor's own when they have one", async () => {
    const v = visitor(
      await boot({ GELBOORU_USER_ID: GELBOORU.user, GELBOORU_API_KEY: GELBOORU.secret })
    );
    const sources = sourceListSchema.parse((await v.call("GET", "/sources")).json());

    expect(sources.items.find((item) => item.id === "gelbooru")?.serverKey).toBe(true);
    expect(sources.items.find((item) => item.id === "e621")?.serverKey).toBe(false);
    expect((await v.call("GET", "/posts?source=gelbooru")).status).toBe(200);

    // A visitor's own key that the Source refuses is not quietly replaced by the server's.
    expect((await connect(v, "gelbooru", GELBOORU.user, "nope")).status).toBe(403);
  });
});

const list = (v: ReturnType<typeof visitor>, q = "") => v.call("GET", `/posts?source=e621&q=${q}`);
const ids = (response: { json(): unknown }) =>
  postPageSchema.parse(response.json()).items.map((item) => item.sourceId);

describe("CSRF", () => {
  it("requires an Origin we trust on every write", async () => {
    const v = visitor(await boot({ CORS_ORIGINS: ["http://other.example"] }));
    const body = { user: GELBOORU.user, key: GELBOORU.secret };

    expect((await v.call("POST", "/credentials/gelbooru", body, {})).status).toBe(403);
    expect((await v.call("POST", "/credentials/gelbooru", body, { origin: "http://evil.example" })).status).toBe(403);
    expect((await v.call("DELETE", "/credentials/gelbooru", undefined, { origin: "http://evil.example" })).status).toBe(403);
    expect(gelbooru.requests).toHaveLength(0);
    expect((await v.call("POST", "/credentials/gelbooru", body, { origin: "http://other.example" })).status).toBe(200);
    expect((await v.call("GET", "/credentials", undefined, {})).status).toBe(200);
  });
});

describe("what a key unlocks is never shared", () => {
  it("keeps a keyed reader's cached page from an anonymous one, in either order", async () => {
    const instance = await boot();
    const alice = visitor(instance);
    const anonymous = visitor(instance);

    await connect(alice, "e621", E621_A.user, E621_A.secret);
    e621.reset();

    expect(ids(await list(alice))).toContain(String(KEYED_POST_ID));
    expect(ids(await list(anonymous))).not.toContain(String(KEYED_POST_ID));
    expect(e621.requests.filter((line) => line.startsWith("/posts.json"))).toHaveLength(2);
    expect(ids(await list(alice))).toContain(String(KEYED_POST_ID));
    expect(e621.requests.filter((line) => line.startsWith("/posts.json"))).toHaveLength(2);
  });

  it("files two visitors with different keys apart, and shares for the same key", async () => {
    const instance = await boot();
    const alice = visitor(instance);
    const bob = visitor(instance);
    const alice2 = visitor(instance);

    await connect(alice, "e621", E621_A.user, E621_A.secret);
    await connect(bob, "e621", E621_B.user, E621_B.secret);
    await connect(alice2, "e621", E621_A.user, E621_A.secret);
    e621.reset();

    await list(alice);
    await list(bob);

    const requests = () => e621.requests.filter((line) => line.startsWith("/posts.json")).length;

    expect(requests()).toBe(2);
    await list(alice2);
    expect(requests()).toBe(2);
    expect(credentialScope({ kind: "e621", login: "alice", apiKey: "a" })).not.toBe(
      credentialScope({ kind: "e621", login: "bob", apiKey: "b" })
    );
  });

  it("gives a keyed reader a rate limit bucket of their own", async () => {
    const instance = await boot({ UPSTREAM_RATE_SCALE: 1 });
    const alice = visitor(instance);
    const anonymous = visitor(instance);

    await connect(alice, "e621", E621_A.user, E621_A.secret);

    // e621's bucket holds 2 and refills at 1 a second; the limiter queues up to 5 s of waiting and then refuses.
    const statuses = [];

    for (let i = 0; i < 12; i++) {
      statuses.push((await list(anonymous, `tag${i}`)).status);
    }

    expect(statuses).toContain(429);
    expect((await list(alice, "another")).status).toBe(200);
  });

  it("limits how often one address may test keys, and counts another address apart", async () => {
    const instance = await boot();
    const noisy = visitor(instance);
    const statuses = [];

    for (let i = 0; i < 22; i++) {
      statuses.push((await noisy.call("POST", "/credentials/gelbooru", { user: "1", key: `wrong-${i}` })).status);
    }

    expect(statuses.slice(0, 20).every((status) => status !== 429)).toBe(true);
    expect(statuses.slice(20)).toEqual([429, 429]);

    const other = await instance.inject({
      method: "POST",
      url: "/credentials/gelbooru",
      headers: { origin: WEB, "x-forwarded-for": "203.0.113.9" },
      payload: { user: "1", key: "wrong" },
    });

    expect(other.statusCode).not.toBe(429);
  });
});
