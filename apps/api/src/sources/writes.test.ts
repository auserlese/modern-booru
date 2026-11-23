import { createServer, type IncomingMessage, type Server } from "node:http";

import type { SourceId } from "@nocturne/schemas";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { baseUrls } from "../../test/base-urls";
import { SourceError } from "./errors";
import type { SourceCredential } from "./credentials";
import { MemoryBucketStore } from "./limits/bucket-store";
import { RateLimiter } from "./limits/rate-limiter";
import { createRegistry } from "./registry";
import { konachanCredential } from "./konachan/konachan.adapter";
import { yandereCredential } from "./yandere/yandere.adapter";

type Seen = {
  method: string;
  path: string;
  query: Record<string, string>;
  form: Record<string, string>;
  headers: IncomingMessage["headers"];
};

type Answer = { status: number; body?: string };

let server: Server;
let origin = "";
const seen: Seen[] = [];
let answers: Answer[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];

    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://fake");

      seen.push({
        method: req.method ?? "",
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        form: Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString())),
        headers: req.headers,
      });

      const answer = answers.shift() ?? { status: 200, body: "{}" };

      res.writeHead(answer.status, { "content-type": "application/json" });
      res.end(answer.body ?? "");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();

  if (typeof address !== "object" || address === null) {
    throw new Error("the recording server is not listening");
  }

  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(() => {
  seen.length = 0;
  answers = [];
});

function registry() {
  return createRegistry({
    limiter: new RateLimiter(new MemoryBucketStore(), { now: () => Date.now(), sleep: () => Promise.resolve() }),
    userAgent: "Nocturne-test (writes)",
    rateScale: 1000,
    baseUrls: baseUrls({
      danbooru: origin,
      e621: origin,
      yandere: origin,
      konachan: origin,
      gelbooru: origin,
      safebooru: origin,
    }),
  });
}

const adapter = (id: SourceId) => registry().get(id);

const danbooru: SourceCredential = { kind: "danbooru", login: "dan", apiKey: "dan-secret" };
const e621: SourceCredential = { kind: "e621", login: "ewe", apiKey: "ewe-secret" };
const basic = (login: string, key: string) => `Basic ${Buffer.from(`${login}:${key}`).toString("base64")}`;

describe("capabilities", () => {
  it("report exactly what each adapter implements", () => {
    const reported = Object.fromEntries(
      registry()
        .all()
        .map((entry) => [entry.info.id, entry.info.capabilities])
    );

    expect(reported).toEqual({
      danbooru: ["pools", "notes", "similar", "reverse_search", "favorite", "vote", "comment", "comment_read"],
      e621: ["pools", "notes", "similar", "favorite", "vote", "comment", "comment_read"],
      yandere: ["pools", "notes", "similar", "favorite", "comment", "comment_read"],
      konachan: ["pools", "notes", "similar", "favorite", "comment", "comment_read"],
      gelbooru: ["similar", "comment_read"],
      safebooru: ["similar", "comment_read"],
    });
  });

  it("never claim more than the Source's own API can do", () => {
    for (const entry of registry().all()) {
      expect(entry.info.supports).toEqual(expect.arrayContaining(entry.info.capabilities));
    }
  });
});

describe("Danbooru writes", () => {
  it("favorites with POST /favorites.json, the key in a Basic header and the id in the body", async () => {
    await adapter("danbooru").writes.favorite?.("42", true, danbooru);

    const [call] = seen;

    expect(call).toMatchObject({ method: "POST", path: "/favorites.json", query: {}, form: { post_id: "42" } });
    expect(call?.headers.authorization).toBe(basic("dan", "dan-secret"));
    expect(call?.headers["user-agent"]).toBe("Nocturne-test (writes)");
    expect(call?.headers["content-type"]).toBe("application/x-www-form-urlencoded");
  });

  it("unfavorites with DELETE /favorites/:post_id.json", async () => {
    await adapter("danbooru").writes.favorite?.("42", false, danbooru);

    expect(seen).toMatchObject([{ method: "DELETE", path: "/favorites/42.json" }]);
  });

  it("treats a repeat as done: 422 on favorite, 404 on unfavorite", async () => {
    answers = [{ status: 422, body: '{"success":false}' }, { status: 404 }];

    await expect(adapter("danbooru").writes.favorite?.("42", true, danbooru)).resolves.toBeUndefined();
    await expect(adapter("danbooru").writes.favorite?.("42", false, danbooru)).resolves.toBeUndefined();
  });

  it("votes by clearing the old vote then creating the new one, and clears with a delete alone", async () => {
    await adapter("danbooru").writes.vote?.("42", -1, danbooru);
    await adapter("danbooru").writes.vote?.("42", 0, danbooru);

    expect(seen.map((call) => `${call.method} ${call.path}`)).toEqual([
      "DELETE /posts/42/votes.json",
      "POST /posts/42/votes.json",
      "DELETE /posts/42/votes.json",
    ]);
    expect(seen[1]?.form).toEqual({ score: "-1" });
  });

  it("posts a comment with comment[post_id] and comment[body]", async () => {
    await adapter("danbooru").writes.comment?.("42", "nice one", danbooru);

    expect(seen[0]).toMatchObject({
      method: "POST",
      path: "/comments.json",
      form: { "comment[post_id]": "42", "comment[body]": "nice one" },
    });
  });

  it("maps a refused key to forbidden, a refusal to upstream_rejected, a throttle to a retryable code", async () => {
    answers = [{ status: 401 }, { status: 422, body: "{}" }, { status: 429 }, { status: 503 }];

    const codes: string[] = [];

    for (const body of ["a", "b", "c", "d"]) {
      await adapter("danbooru")
        .writes.comment?.("42", body, danbooru)
        .catch((error: unknown) => codes.push(error instanceof SourceError ? error.code : "?"));
    }

    expect(codes).toEqual(["forbidden", "upstream_rejected", "upstream_rate_limited", "upstream_unavailable"]);
  });

  it("reads comments with the documented search and normalizes them oldest first", async () => {
    answers = [
      {
        status: 200,
        body: JSON.stringify([
          { id: 9, post_id: 42, body: "second", score: 2, created_at: "2026-02-02T00:00:00.000Z", creator: { name: "bee" } },
          { id: 8, post_id: 42, body: "first", score: 0, created_at: "2026-02-01T00:00:00.000Z", creator: { name: "ay" } },
          { id: 7, post_id: 42, body: "gone", is_deleted: true, created_at: "2026-01-01T00:00:00.000Z" },
        ]),
      },
    ];

    const comments = await adapter("danbooru").listComments?.("42");

    expect(seen[0]).toMatchObject({
      method: "GET",
      path: "/comments.json",
      query: { group_by: "comment", "search[post_id]": "42" },
    });
    expect(comments).toEqual([
      { id: "8", author: "ay", score: 0, createdAt: "2026-02-01T00:00:00.000Z", body: "first" },
      { id: "9", author: "bee", score: 2, createdAt: "2026-02-02T00:00:00.000Z", body: "second" },
    ]);
  });
});

describe("e621 writes", () => {
  it("favorites with POST /favorites.json and removes with DELETE /favorites/:id.json, both on Basic auth", async () => {
    await adapter("e621").writes.favorite?.("7", true, e621);
    await adapter("e621").writes.favorite?.("7", false, e621);

    expect(seen).toMatchObject([
      { method: "POST", path: "/favorites.json", form: { post_id: "7" } },
      { method: "DELETE", path: "/favorites/7.json" },
    ]);
    expect(seen.every((call) => call.headers.authorization === basic("ewe", "ewe-secret"))).toBe(true);
    expect(seen[0]?.headers["user-agent"]).toBe("Nocturne-test (writes)");
  });

  it("votes with score and no_unvote so a repeat stays a vote, and clears with DELETE", async () => {
    await adapter("e621").writes.vote?.("7", 1, e621);
    await adapter("e621").writes.vote?.("7", 0, e621);

    expect(seen).toMatchObject([
      { method: "POST", path: "/posts/7/votes.json", form: { score: "1", no_unvote: "true" } },
      { method: "DELETE", path: "/posts/7/votes.json" },
    ]);
  });

  it("converges when the favorite was already so (422)", async () => {
    answers = [{ status: 422 }];

    await expect(adapter("e621").writes.favorite?.("7", true, e621)).resolves.toBeUndefined();
  });

  it("posts a comment and reads comments with creator_name", async () => {
    await adapter("e621").writes.comment?.("7", "hello", e621);

    expect(seen[0]).toMatchObject({
      method: "POST",
      path: "/comments.json",
      form: { "comment[post_id]": "7", "comment[body]": "hello" },
    });

    answers = [
      { status: 200, body: JSON.stringify([{ id: 3, post_id: 7, body: "hi", score: 4, created_at: "2026-03-01T10:00:00.000-05:00", creator_name: "wolf", is_hidden: false }]) },
    ];

    expect(await adapter("e621").listComments?.("7")).toEqual([
      { id: "3", author: "wolf", score: 4, createdAt: "2026-03-01T15:00:00.000Z", body: "hi" },
    ]);
    expect(seen[1]?.query).toMatchObject({ group_by: "comment", "search[post_id]": "7" });
  });
});

describe.each([
  ["yandere", yandereCredential("yuki", "hunter2")],
  ["konachan", konachanCredential("kona", "hunter2")],
] as const)("%s (Moebooru) writes", (id, credential) => {
  const login = credential.kind === "moebooru" ? credential.login : "";
  const hash = credential.kind === "moebooru" ? credential.passwordHash : "";

  it("favorites through post/vote with score 3 and unfavorites with 0, the login in the body", async () => {
    await adapter(id).writes.favorite?.("9", true, credential);
    await adapter(id).writes.favorite?.("9", false, credential);

    expect(seen).toMatchObject([
      { method: "POST", path: "/post/vote.json", query: {}, form: { id: "9", score: "3", login, password_hash: hash } },
      { method: "POST", path: "/post/vote.json", form: { id: "9", score: "0" } },
    ]);
    expect(seen[0]?.headers.authorization).toBeUndefined();
    expect(seen[0]?.headers["user-agent"]).toBe("Nocturne-test (writes)");
  });

  it("counts 423 Already voted as done", async () => {
    answers = [{ status: 423 }];

    await expect(adapter(id).writes.favorite?.("9", true, credential)).resolves.toBeUndefined();
  });

  it("does not offer votes, which would overwrite the favorite", () => {
    expect(Object.keys(adapter(id).writes)).not.toContain("vote");
    expect(adapter(id).info.capabilities).not.toContain("vote");
  });

  it("posts a comment with comment/create and reads comment.json by post_id", async () => {
    await adapter(id).writes.comment?.("9", "wow", credential);

    expect(seen[0]).toMatchObject({
      method: "POST",
      path: "/comment/create.json",
      form: { "comment[post_id]": "9", "comment[body]": "wow", login, password_hash: hash },
    });

    answers = [{ status: 200, body: JSON.stringify([{ id: 5, post_id: 9, creator: "mei", body: "pretty", created_at: "2026-01-01T00:00:00Z" }]) }];

    expect(await adapter(id).listComments?.("9")).toMatchObject([{ id: "5", author: "mei", body: "pretty" }]);
    expect(seen[1]).toMatchObject({ method: "GET", path: "/comment.json", query: { post_id: "9" } });
  });

  it("refuses a bad password hash as forbidden", async () => {
    answers = [{ status: 403 }];

    await expect(adapter(id).writes.favorite?.("9", true, credential)).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("Gelbooru and Safebooru", () => {
  it("have no write endpoint in DAPI, so they offer none", () => {
    for (const id of ["gelbooru", "safebooru"] as const) {
      expect(adapter(id).writes).toEqual({});
    }
  });

  it("read comments as JSON (Gelbooru) and XML (Safebooru), decoding entities", async () => {
    answers = [
      {
        status: 200,
        body: JSON.stringify({
          "@attributes": { limit: 100, offset: 0, count: 1 },
          comment: [{ id: "1", post_id: "11", body: "caf&eacute; &amp; tea", creator: "gel", created_at: "2026-04-01 10:00:00" }],
        }),
      },
    ];

    const gelbooru = await adapter("gelbooru").listComments?.("11", { credential: { kind: "gelbooru", userId: "1", apiKey: "k" } });

    expect(seen[0]?.query).toMatchObject({ page: "dapi", s: "comment", q: "index", post_id: "11", json: "1" });
    expect(gelbooru).toMatchObject([{ id: "1", author: "gel" }]);

    answers = [
      {
        status: 200,
        body: '<?xml version="1.0"?><comments type="array"><comment created_at="2026-04-02 10:00:00" post_id="11" body="a &amp; b" creator="safe" id="2" creator_id="3"/></comments>',
      },
    ];

    expect(await adapter("safebooru").listComments?.("11")).toMatchObject([{ id: "2", author: "safe", body: "a & b" }]);
    expect(seen[1]?.query).toMatchObject({ s: "comment", post_id: "11" });
    expect(seen[1]?.query).not.toHaveProperty("json");
  });
});
