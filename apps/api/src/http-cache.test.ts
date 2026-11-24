import Fastify from "fastify";
import { describe, expect, it } from "vitest";

import { httpCachePolicy, matchesEtag, registerHttpCache } from "./http-cache";

async function server() {
  const app = Fastify();

  registerHttpCache(app);
  app.get("/posts", () => ({ items: [1] }));
  app.get("/posts/:id/comments", () => ({ items: [] }));
  app.get("/tags/autocomplete", () => ({ items: ["a"] }));
  app.get("/sources", () => ({ items: [] }));
  app.post("/posts", () => ({ ok: true }));
  app.get("/pools/:id", (_request, reply) => reply.code(404).send({ code: "not_found" }));
  app.get("/media/video/:id", (_request, reply) => reply.header("cache-control", "private, max-age=60").send("x"));
  await app.ready();

  return app;
}

describe("httpCachePolicy", () => {
  it.each([
    ["/posts", "private, no-cache"],
    ["/posts/danbooru:1", "private, no-cache"],
    ["/posts/danbooru:1/similar", "private, no-cache"],
    ["/pools/danbooru:9/posts", "private, no-cache"],
    ["/tags/autocomplete", "private, max-age=300, stale-while-revalidate=600"],
    ["/sources", "public, max-age=300, stale-while-revalidate=600"],
  ])("%s is %s", (path, control) => {
    expect(httpCachePolicy(path)?.control).toBe(control);
  });

  it.each(["/posts/danbooru:1/comments", "/posts/danbooru:1/reverse-search", "/posts/danbooru:1/download", "/me", "/collections/favorites/items", "/credentials"])(
    "%s is left alone",
    (path) => {
      expect(httpCachePolicy(path)).toBeNull();
    }
  );
});

describe("registerHttpCache", () => {
  it("marks a viewer-dependent read as revalidate-always, filed under the cookie", async () => {
    const response = await (await server()).inject({ method: "GET", url: "/posts?source=danbooru" });

    expect(response.headers["cache-control"]).toBe("private, no-cache");
    expect(response.headers.vary).toContain("Cookie");
    expect(response.headers.etag).toMatch(/^W\/"/);
  });

  it("does not put Vary: Cookie on the public Source list", async () => {
    const response = await (await server()).inject({ method: "GET", url: "/sources" });

    expect(response.headers["cache-control"]).toMatch(/^public/);
    expect(response.headers.vary).toBeUndefined();
  });

  it("answers 304 with no body when the ETag still matches, and 200 when the body changed", async () => {
    const app = await server();
    const first = await app.inject({ method: "GET", url: "/tags/autocomplete" });
    const again = await app.inject({ method: "GET", url: "/tags/autocomplete", headers: { "if-none-match": String(first.headers.etag) } });

    expect(again.statusCode).toBe(304);
    expect(again.body).toBe("");
    expect(again.headers.etag).toBe(first.headers.etag);
    expect((await app.inject({ method: "GET", url: "/tags/autocomplete", headers: { "if-none-match": 'W/"other"' } })).statusCode).toBe(200);
  });

  it("leaves errors, writes, unlisted routes and routes with their own Cache-Control alone", async () => {
    const app = await server();

    expect((await app.inject({ method: "GET", url: "/pools/danbooru:1" })).headers["cache-control"]).toBeUndefined();
    expect((await app.inject({ method: "POST", url: "/posts" })).headers["cache-control"]).toBeUndefined();
    expect((await app.inject({ method: "GET", url: "/posts/danbooru:1/comments" })).headers.etag).toBeUndefined();
    expect((await app.inject({ method: "GET", url: "/media/video/danbooru:1" })).headers["cache-control"]).toBe("private, max-age=60");
  });
});

describe("matchesEtag", () => {
  it("compares weakly and reads lists and *", () => {
    expect(matchesEtag('"a", W/"b"', 'W/"b"')).toBe(true);
    expect(matchesEtag("*", 'W/"b"')).toBe(true);
    expect(matchesEtag(undefined, 'W/"b"')).toBe(false);
    expect(matchesEtag('"c"', 'W/"b"')).toBe(false);
  });
});
