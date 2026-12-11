import { type PostPage, postPageSchema, sourceIdSchema, sourceListSchema, sourceMedia, tagListSchema } from "@unibooru/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";

import { createTestApp } from "../../test/create-test-app";
import { type FakeBooru, type FakeKind, startFakeBooru } from "../../test/fake-boorus";
import type { Env } from "../config/env";

type Case = {
  id: string;
  kind: FakeKind;
  baseUrlVar: keyof Env;
  /** The env that gives the server a Credential, when the Source needs or takes one. */
  credentialEnv?: Partial<Env>;
  auth: "none" | "optional" | "required";
  /** Requests the Source's bucket lets through at once. */
  burst: number;
  knownPostId: string;
  knownTag: string;
  /** How a signed request shows: the Authorization header, or a query parameter. */
  signed?: { header: string } | { param: string };
  /** Overrides the Source's own User-Agent, when it has a variable for it. */
  userAgent?: { env: Partial<Env>; expected: string };
};

const CASES: Case[] = [
  {
    id: "gelbooru",
    kind: "gelbooru",
    baseUrlVar: "GELBOORU_BASE_URL",
    credentialEnv: { GELBOORU_USER_ID: "42", GELBOORU_API_KEY: "secret-key" },
    auth: "required",
    signed: { param: "api_key" },
    burst: 3,
    knownPostId: "4998",
    knownTag: "scenery",
  },
  {
    id: "e621",
    kind: "e621",
    baseUrlVar: "E621_BASE_URL",
    credentialEnv: { E621_LOGIN: "someone", E621_API_KEY: "k3y" },
    auth: "optional",
    signed: { header: "authorization" },
    burst: 2,
    knownPostId: "4998",
    knownTag: "scenery",
    userAgent: { env: { E621_USER_AGENT: "Unibooru/0.1 (by tester on e621)" }, expected: "Unibooru/0.1 (by tester on e621)" },
  },
  {
    id: "yandere",
    kind: "yandere",
    baseUrlVar: "YANDERE_BASE_URL",
    credentialEnv: { YANDERE_LOGIN: "someone", YANDERE_PASSWORD: "hunter2" },
    auth: "optional",
    signed: { param: "password_hash" },
    burst: 2,
    knownPostId: "4998",
    knownTag: "scenery",
  },
  {
    id: "safebooru",
    kind: "safebooru",
    baseUrlVar: "SAFEBOORU_BASE_URL",
    auth: "optional",
    burst: 5,
    knownPostId: "4998",
    knownTag: "scenery",
  },
  {
    id: "konachan",
    kind: "konachan",
    baseUrlVar: "KONACHAN_BASE_URL",
    credentialEnv: { KONACHAN_LOGIN: "someone", KONACHAN_PASSWORD: "hunter2" },
    auth: "optional",
    signed: { param: "password_hash" },
    burst: 2,
    knownPostId: "4998",
    knownTag: "scenery",
  },
];

const fakes = new Map<FakeKind, FakeBooru>();
let app: NestFastifyApplication | undefined;

beforeAll(async () => {
  for (const { kind } of CASES) {
    fakes.set(kind, await startFakeBooru(kind));
  }
});

afterAll(async () => {
  await Promise.all([...fakes.values()].map((fake) => fake.close()));
});

beforeEach(() => {
  for (const fake of fakes.values()) {
    fake.reset();
  }
});

afterEach(async () => {
  await app?.close();
});

async function start(overrides: Partial<Env> = {}) {
  const bases = Object.fromEntries(
    CASES.map((entry) => [entry.baseUrlVar, fakes.get(entry.kind)?.url])
  );

  ({ app } = await createTestApp({ ...bases, UPSTREAM_USER_AGENT: "Unibooru-e2e (test)", ...overrides }));

  return app;
}

function signedBy(entry: Case, request: number): boolean {
  const fake = fakeOf(entry);

  if (!entry.signed) {
    return false;
  }

  return "header" in entry.signed
    ? fake.headers[request]?.[entry.signed.header] !== undefined
    : new URL(fake.requests[request] ?? "", "http://x").searchParams.has(entry.signed.param);
}

function fakeOf(entry: Case): FakeBooru {
  const fake = fakes.get(entry.kind);

  if (!fake) {
    throw new Error("fake missing");
  }

  return fake;
}

describe("GET /sources", () => {
  it("lists every Source with how it signs in and what its API supports", async () => {
    const response = await (await start()).inject({ method: "GET", url: "/sources" });
    const { items } = sourceListSchema.parse(response.json());

    expect(items.map((item) => item.id)).toEqual(["danbooru", ...CASES.map((entry) => entry.id)]);

    // What we do through the API is exactly what each adapter implements and tests (write-back, ADR 0008).
    const capabilities: Record<string, string[]> = {
      gelbooru: ["similar", "comment_read"],
      safebooru: ["similar", "comment_read"],
      e621: ["pools", "notes", "similar", "favorite", "vote", "comment", "comment_read"],
      yandere: ["pools", "notes", "similar", "favorite", "comment", "comment_read"],
      konachan: ["pools", "notes", "similar", "favorite", "comment", "comment_read"],
    };

    for (const entry of CASES) {
      expect(items.find((item) => item.id === entry.id)).toMatchObject({
        auth: entry.auth,
        capabilities: capabilities[entry.id],
      });
    }

    const e621 = items.find((item) => item.id === "e621");

    expect(e621).toMatchObject({ host: "e621.net", userLabel: "Username" });
    expect(e621?.capabilities).toEqual(expect.arrayContaining(["favorite", "vote", "pools"]));

    expect(items.find((item) => item.id === "yandere")).toMatchObject({
      name: "yande.re",
      userLabel: "Login",
      auth: "optional",
    });

    const gelbooru = items.find((item) => item.id === "gelbooru");

    expect(gelbooru).toMatchObject({ host: "gelbooru.com", userLabel: "User ID" });
    expect(gelbooru?.hint).not.toBe("");
  });
});

for (const entry of CASES) {
  describe(`${entry.id} through the API`, () => {
    it("lists, pages, opens a Post, and reads Tags, all with ?source=", async () => {
      const server = await start(entry.credentialEnv);
      const first = postPageSchema.parse(
        (await server.inject({ method: "GET", url: `/posts?source=${entry.id}&q=scenery&limit=5` })).json()
      );

      expect(first.items.length).toBeGreaterThan(0);
      expect(first.items.every((post) => post.id.startsWith(`${entry.id}:`))).toBe(true);
      const delivery = sourceMedia[sourceIdSchema.parse(entry.id)].relay ? /^\/api\/media\/relay\// : /^https?:\/\//;

      expect(first.items.every((post) => post.renditions.thumb.every((r) => delivery.test(r.url)))).toBe(true);
      expect(first.nextCursor).not.toBeNull();

      const second: PostPage = postPageSchema.parse(
        (
          await server.inject({
            method: "GET",
            url: `/posts?source=${entry.id}&q=scenery&limit=5&cursor=${first.nextCursor}`,
          })
        ).json()
      );

      expect(second.items.map((post) => post.id)).not.toContain(first.items[0]?.id);

      const post = await server.inject({ method: "GET", url: `/posts/${entry.id}:${entry.knownPostId}` });

      expect(post.statusCode).toBe(200);
      expect(post.json()).toMatchObject({ id: `${entry.id}:${entry.knownPostId}`, source: entry.id });

      const tag = await server.inject({ method: "GET", url: `/tags/${entry.knownTag}?source=${entry.id}` });
      const found = tagListSchema.parse(
        (await server.inject({ method: "GET", url: `/tags/autocomplete?source=${entry.id}&q=scen` })).json()
      );

      expect(tag.json()).toMatchObject({ name: entry.knownTag });
      expect(found.items.length).toBeGreaterThan(0);
    });

    it("compiles the Query for the Source and reports what went upstream and what stayed here", async () => {
      const server = await start(entry.credentialEnv);
      const page = postPageSchema.parse(
        (
          await server.inject({
            method: "GET",
            url: `/posts?source=${entry.id}&q=${encodeURIComponent("scenery -tree rating:g order:score")}&limit=20`,
          })
        ).json()
      );

      expect(page.applied.raw).toBe(false);
      expect(page.applied.upstream).not.toBe("");
      expect(page.items.every((post) => post.rating === "g")).toBe(true);
      expect(page.tagCounts.some((tag) => tag.name === "tree")).toBe(false);
    });

    it("sends the configured User-Agent on every upstream call", async () => {
      const server = await start(entry.credentialEnv);

      await server.inject({ method: "GET", url: `/posts?source=${entry.id}&q=scenery&limit=3` });
      await server.inject({ method: "GET", url: `/posts/${entry.id}:${entry.knownPostId}` });

      const agents = fakeOf(entry).headers.map((headers) => headers["user-agent"]);

      expect(agents.length).toBeGreaterThan(1);
      expect(new Set(agents)).toEqual(new Set(["Unibooru-e2e (test)"]));
    });

    it("keeps its own rate limit, which another Source's traffic does not spend", async () => {
      const server = await start(entry.credentialEnv);
      const statuses: number[] = [];

      for (let limit = 1; limit <= 24; limit++) {
        // A different limit is a different cache key, so every request reaches the limiter.
        // oxlint-disable-next-line no-await-in-loop
        const response = await server.inject({ method: "GET", url: `/posts?source=${entry.id}&q=scenery&limit=${limit}` });

        statuses.push(response.statusCode);

        if (response.statusCode === 429) {
          expect(response.json()).toMatchObject({ code: "upstream_rate_limited" });
          expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
        }
      }

      expect(statuses.slice(0, entry.burst).every((status) => status === 200)).toBe(true);
      expect(statuses).toContain(429);

      const danbooru = await server.inject({ method: "GET", url: "/tags/autocomplete?source=danbooru&q=scen" });

      expect(danbooru.statusCode).not.toBe(429);
    });
  });
}

describe("optional keys", () => {
  for (const entry of CASES.filter((candidate) => candidate.auth === "optional")) {
    it(`${entry.id} reads without a key, and signs when the server has one`, async () => {
      const anonymous = await start();

      expect((await anonymous.inject({ method: "GET", url: `/posts?source=${entry.id}&q=scenery&limit=2` })).statusCode).toBe(200);
      expect(signedBy(entry, 0)).toBe(false);
      await anonymous.close();
      fakeOf(entry).reset();

      // A Source with no server key setting (Safebooru) is signed only by a visitor's own key.
      if (!entry.credentialEnv) {
        return;
      }

      const signed = await start(entry.credentialEnv);

      expect((await signed.inject({ method: "GET", url: `/posts?source=${entry.id}&q=scenery&limit=3` })).statusCode).toBe(200);
      expect(signedBy(entry, 0)).toBe(true);
    });
  }

  for (const entry of CASES.filter((candidate) => candidate.userAgent)) {
    it(`${entry.id} sends its own User-Agent when one is configured`, async () => {
      const server = await start(entry.userAgent?.env);

      await server.inject({ method: "GET", url: `/posts?source=${entry.id}&q=scenery&limit=2` });

      expect(fakeOf(entry).headers[0]?.["user-agent"]).toBe(entry.userAgent?.expected);
    });
  }
});

describe("credentials_required", () => {
  for (const entry of CASES.filter((candidate) => candidate.auth === "required")) {
    it(`${entry.id} answers the typed error, and sends nothing upstream, without a key`, async () => {
      const server = await start();
      const response = await server.inject({ method: "GET", url: `/posts?source=${entry.id}&q=scenery` });

      expect(response.statusCode).toBe(428);
      expect(response.json()).toMatchObject({ code: "credentials_required" });
      expect(fakeOf(entry).requests).toEqual([]);
    });

    it(`${entry.id} uses the server's key from the environment when it is set`, async () => {
      const server = await start(entry.credentialEnv);
      const response = await server.inject({ method: "GET", url: `/posts?source=${entry.id}&q=scenery` });
      const sent = new URL(fakeOf(entry).requests[0] ?? "", "http://x").searchParams;

      expect(response.statusCode).toBe(200);
      expect(sent.get("api_key")).toBe("secret-key");
      expect(signedBy(entry, 0)).toBe(true);
    });
  }
});
