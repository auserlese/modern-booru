import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { postPageSchema, postSchema } from "@unibooru/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeBooru, startFakeBooru } from "../../test/fake-boorus";
import { signRelay } from "./relay-signature";
import { FAKE_CLIP, type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";

const VIDEO = "danbooru:12607208";
const IMAGE = "danbooru:12607104";
const GIF = "danbooru:12607003";

let upstream: FakeDanbooru;
let app: NestFastifyApplication | undefined;

beforeAll(async () => {
  upstream = await startFakeDanbooru({ cdnOrigin: "self" });
});

afterAll(async () => {
  await upstream.close();
});

beforeEach(() => {
  upstream.reset();
});

afterEach(async () => {
  await app?.close();
});

/** The fake CDN is plain http on a local port, which only the development allowlist may reach. */
async function start(extra: { allowFake?: boolean } = {}) {
  const created = await createTestApp({
    DANBOORU_BASE_URL: upstream.url,
    MEDIA_EXTRA_HOSTS: extra.allowFake === false ? [] : [new URL(upstream.url).host],
  });

  app = created.app;

  return created.app;
}

describe("GET /posts/:id for media", () => {
  it("describes a video by its type, duration and file, with a poster", async () => {
    const post = postSchema.parse(
      (await (await start()).inject({ method: "GET", url: `/posts/${VIDEO}` })).json()
    );

    expect(post.kind).toBe("video");
    expect(post.video?.mimeType).toBe("video/webm");
    expect(post.video?.url).toMatch(/\.webm$/);
    expect(post.duration).toBeGreaterThan(0);
    expect(post.renditions.poster).not.toBeNull();
  });

  it("gives a gif an animated display and a still poster, and an image no poster", async () => {
    const instance = await start();
    const gif = postSchema.parse(
      (await instance.inject({ method: "GET", url: `/posts/${GIF}` })).json()
    );
    const image = postSchema.parse(
      (await instance.inject({ method: "GET", url: `/posts/${IMAGE}` })).json()
    );

    expect(gif.kind).toBe("gif");
    expect(gif.video).toBeNull();
    expect(gif.renditions.poster).not.toBeNull();
    // The gif's display is the animated file itself, not its still.
    expect(gif.renditions.display[0]?.url).not.toBe(gif.renditions.poster?.[0]?.url);
    expect(image.renditions.poster).toBeNull();
    expect(image.duration).toBeNull();
  });
});

describe("GET /media/relay/:source/:signature/:target", () => {
  let gelbooru: FakeBooru;

  beforeAll(async () => {
    gelbooru = await startFakeBooru("gelbooru");
  });

  afterAll(async () => {
    await gelbooru.close();
  });

  const startGelbooru = async () => {
    const created = await createTestApp({
      GELBOORU_BASE_URL: gelbooru.url,
      GELBOORU_USER_ID: "42",
      GELBOORU_API_KEY: "k",
      MEDIA_EXTRA_HOSTS: [new URL(gelbooru.url).host],
    });

    app = created.app;

    return created.app;
  };

  const SECRET = "test-auth-secret-0123456789abcdef0123456789";

  it("relays nothing for a Source whose CDN serves browsers", async () => {
    const sig = signRelay(SECRET, "danbooru", "https://cdn.donmai.us/x.jpg");
    const target = Buffer.from("https://cdn.donmai.us/x.jpg").toString("base64url");
    const response = await (await start()).inject({ method: "GET", url: `/media/relay/danbooru/${sig}/${target}` });

    expect(response.statusCode).toBe(404);
  });

  it("streams every file of a listed page with no upstream API call beyond the list", async () => {
    gelbooru.reset();

    const instance = await startGelbooru();
    const res = await instance.inject({ method: "GET", url: "/posts?source=gelbooru&q=scenery&limit=10" });
    const page = postPageSchema.parse(res.json());
    const urls = page.items.flatMap((post) => post.renditions.thumb.map((r) => r.url));
    const listCalls = gelbooru.requests.length;

    expect(urls.length).toBeGreaterThan(5);
    expect(urls.every((url) => /^\/api\/media\/relay\/gelbooru\/[\w-]+\/[\w-]+$/.test(url))).toBe(true);

    for (const url of urls) {
      const response = await instance.inject({ method: "GET", url: url.replace("/api", "") });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toMatch(/^image\//);
      expect(response.headers["cache-control"]).toContain("immutable");
    }

    expect(gelbooru.requests).toHaveLength(listCalls);
  });

  it("answers HEAD and a range without a lookup", async () => {
    gelbooru.reset();

    const instance = await startGelbooru();
    const res = await instance.inject({ method: "GET", url: "/posts?source=gelbooru&q=scenery&limit=2" });
    const page = postPageSchema.parse(res.json());
    const url = (page.items[0]?.renditions.thumb[0]?.url ?? "").replace("/api", "");
    const listCalls = gelbooru.requests.length;
    const head = await instance.inject({ method: "HEAD", url });
    const ranged = await instance.inject({ method: "GET", url, headers: { range: "bytes=0-9" } });

    expect(head.statusCode).toBe(200);
    expect([200, 206]).toContain(ranged.statusCode);
    expect(gelbooru.requests).toHaveLength(listCalls);
  });

  it("refuses a bad signature, a tampered target and a signed URL on a host the Source does not own", async () => {
    const instance = await startGelbooru();
    const res = await instance.inject({ method: "GET", url: "/posts?source=gelbooru&q=scenery&limit=2" });
    const page = postPageSchema.parse(res.json());
    const [, , , , , sig = "", target = ""] = (page.items[0]?.renditions.thumb[0]?.url ?? "").split("/");
    const other = Buffer.from("https://evil.example/x.jpg").toString("base64url");
    const evil = signRelay(SECRET, "gelbooru", "https://evil.example/x.jpg");
    const get = (path: string) => instance.inject({ method: "GET", url: `/media/relay/${path}` });

    expect((await get(`gelbooru/${sig}/${target}`)).statusCode).toBe(200);
    expect((await get(`gelbooru/${sig.slice(1)}A/${target}`)).statusCode).toBe(403);
    expect((await get(`gelbooru/${sig}/${other}`)).statusCode).toBe(403);
    // Signed by us, but the host is not Gelbooru's (and not an allowed dev host): the media policy refuses it.
    expect((await get(`gelbooru/${evil}/${other}`)).statusCode).toBe(403);
  });
});

describe("GET /posts/:id/download", () => {
  it("serves a video as an attachment named after the Source and id, byte for byte", async () => {
    const response = await (await start()).inject({ method: "GET", url: `/posts/${VIDEO}/download` });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-disposition"]).toBe('attachment; filename="danbooru-12607208.webm"');
    expect(response.headers["content-type"]).toBe("video/webm");
    expect(response.rawPayload).toHaveLength(FAKE_CLIP.size);
  });

  it("is range safe for a video and for a gif, and asks the CDN for the same range", async () => {
    const instance = await start();
    const video = await instance.inject({
      method: "GET",
      url: `/posts/${VIDEO}/download`,
      headers: { range: "bytes=10-19" },
    });
    const gif = await instance.inject({
      method: "GET",
      url: `/posts/${GIF}/download`,
      headers: { range: "bytes=0-9" },
    });

    expect(video.statusCode).toBe(206);
    expect(video.headers["content-range"]).toBe(`bytes 10-19/${FAKE_CLIP.size}`);
    expect(video.headers["content-disposition"]).toContain("danbooru-12607208.webm");
    expect(gif.statusCode).toBe(206);
    expect(gif.headers["content-range"]).toMatch(/^bytes 0-9\/\d+$/);
    expect(gif.headers["content-disposition"]).toBe('attachment; filename="danbooru-12607003.gif"');
    expect(gif.rawPayload).toHaveLength(10);
    expect(upstream.media.at(-1)?.range).toBe("bytes=0-9");
  });

  it("downloads a still image as an attachment of the right extension", async () => {
    const response = await (await start()).inject({ method: "GET", url: `/posts/${IMAGE}/download` });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-disposition"]).toBe('attachment; filename="danbooru-12607104.jpg"');
    expect(response.headers["content-type"]).toMatch(/^image\//);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("refuses an original on a host the Source's policy does not list, like the video route", async () => {
    const response = await (await start({ allowFake: false })).inject({
      method: "GET",
      url: `/posts/${VIDEO}/download`,
    });

    expect(response.statusCode).toBe(403);
  });

  it("answers not_found for a Post that does not exist", async () => {
    const response = await (await start()).inject({ method: "GET", url: "/posts/danbooru:1/download" });

    expect(response.statusCode).toBe(404);
  });
});
