import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { postSchema } from "@unibooru/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { FAKE_CLIP, type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import { originPath } from "./origin-signature";

const VIDEO = "danbooru:12607208";
const IMAGE = "danbooru:12607104";
const GIF = "danbooru:12607003";
const SECRET = "test-secret-0123456789";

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
async function start(extra: { allowFake?: boolean; origin?: boolean } = {}) {
  const created = await createTestApp({
    DANBOORU_BASE_URL: upstream.url,
    MEDIA_EXTRA_HOSTS: extra.allowFake === false ? [] : [new URL(upstream.url).host],
    MEDIA_ORIGIN_SOURCES: extra.origin ? ["danbooru"] : [],
  });

  app = created.app;

  return created.app;
}

describe("GET /media/video/:id", () => {
  it("streams the whole file with the headers a player needs", async () => {
    const response = await (await start()).inject({ method: "GET", url: `/media/video/${VIDEO}` });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("video/webm");
    expect(response.headers["accept-ranges"]).toBe("bytes");
    expect(response.headers["content-length"]).toBe(String(FAKE_CLIP.size));
    expect(response.headers["cache-control"]).toMatch(/max-age=\d+/);
    expect(response.rawPayload).toHaveLength(FAKE_CLIP.size);
  });

  it("answers a byte range with 206 and Content-Range, asking the CDN for exactly that range", async () => {
    const instance = await start();
    const whole = await instance.inject({ method: "GET", url: `/media/video/${VIDEO}` });
    const response = await instance.inject({
      method: "GET",
      url: `/media/video/${VIDEO}`,
      headers: { range: "bytes=100-199" },
    });

    expect(response.statusCode).toBe(206);
    expect(response.headers["content-range"]).toBe(`bytes 100-199/${FAKE_CLIP.size}`);
    expect(response.headers["content-length"]).toBe("100");
    expect(response.rawPayload.equals(whole.rawPayload.subarray(100, 200))).toBe(true);
    expect(upstream.media.at(-1)?.range).toBe("bytes=100-199");
  });

  it("resolves an open end and a suffix against the file size", async () => {
    const instance = await start();
    const open = await instance.inject({
      method: "GET",
      url: `/media/video/${VIDEO}`,
      headers: { range: `bytes=${FAKE_CLIP.size - 10}-` },
    });
    const suffix = await instance.inject({
      method: "GET",
      url: `/media/video/${VIDEO}`,
      headers: { range: "bytes=-25" },
    });

    expect(open.statusCode).toBe(206);
    expect(open.headers["content-range"]).toBe(
      `bytes ${FAKE_CLIP.size - 10}-${FAKE_CLIP.size - 1}/${FAKE_CLIP.size}`
    );
    expect(suffix.statusCode).toBe(206);
    expect(suffix.rawPayload).toHaveLength(25);
  });

  it.each(["bytes=99999999-", "bytes=50-10", "bytes=-0", "bytes=x-y"])(
    "answers %s with 416 and the file size, without touching the CDN",
    async (range) => {
      const response = await (
        await start()
      ).inject({ method: "GET", url: `/media/video/${VIDEO}`, headers: { range } });

      expect(response.statusCode).toBe(416);
      expect(response.headers["content-range"]).toBe(`bytes */${FAKE_CLIP.size}`);
      expect(upstream.media).toHaveLength(0);
    }
  );

  it("answers HEAD with the headers and no body, without fetching the file", async () => {
    const response = await (
      await start()
    ).inject({
      method: "HEAD",
      url: `/media/video/${VIDEO}`,
      headers: { range: "bytes=0-9" },
    });

    expect(response.statusCode).toBe(206);
    expect(response.headers["content-length"]).toBe("10");
    expect(response.headers["accept-ranges"]).toBe("bytes");
    expect(response.rawPayload).toHaveLength(0);
    expect(upstream.media).toHaveLength(0);
  });

  it("identifies itself to the CDN with its User-Agent and the Source as Referer", async () => {
    await (await start()).inject({ method: "GET", url: `/media/video/${VIDEO}` });

    expect(upstream.media[0]?.headers["user-agent"]).toBe("Unibooru-test");
    expect(upstream.media[0]?.headers.referer).toBe("https://danbooru.donmai.us/");
  });

  it("takes only a PostId: a URL in its place is not a route, and a post without video is not found", async () => {
    const instance = await start();

    for (const id of [
      encodeURIComponent("https://cdn.donmai.us/original/x.mp4"),
      "danbooru:999999999",
      "nope",
      IMAGE,
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await instance.inject({ method: "GET", url: `/media/video/${id}` });

      expect(response.statusCode).toBe(404);
    }

    expect(upstream.media).toHaveLength(0);
  });

  it("refuses a CDN host that is not on the Source's allowlist", async () => {
    const response = await (
      await start({ allowFake: false })
    ).inject({ method: "GET", url: `/media/video/${VIDEO}` });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ code: "forbidden" });
    expect(upstream.media).toHaveLength(0);
  });

  it("serves the post lookup from the cache on a second request", async () => {
    const instance = await start();

    await instance.inject({ method: "GET", url: `/media/video/${VIDEO}` });
    await instance.inject({ method: "GET", url: `/media/video/${VIDEO}` });

    expect(upstream.requests.filter((request) => request.startsWith("/posts/"))).toHaveLength(1);
  });
});

describe("GET /posts/:id for media", () => {
  it("describes a video by its type and duration, with a poster and no upstream URL", async () => {
    const post = postSchema.parse(
      (await (await start()).inject({ method: "GET", url: `/posts/${VIDEO}` })).json()
    );

    expect(post.kind).toBe("video");
    expect(post.video).toEqual({ mimeType: "video/webm" });
    expect(post.duration).toBeGreaterThan(0);
    expect(post.renditions.poster).not.toBeNull();
    expect(JSON.stringify(post)).not.toContain(".webm");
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
    // Signed imagor paths are opaque, so compare against the poster: the gif's display is cut from the gif itself.
    expect(gif.renditions.display[0]?.url).not.toBe(gif.renditions.poster?.[0]?.url);
    expect(image.renditions.poster).toBeNull();
    expect(image.duration).toBeNull();
    expect(gif.renditions.placeholder.width).toBeLessThanOrEqual(24);
    expect(gif.renditions.displayAvif).toBeNull();
    expect(image.renditions.displayAvif).not.toBeNull();
  });
});

const imageUrl = () => `${upstream.url}/original/0c/92/0c9226a4db8165fe0678dfba9f9fd94e.jpg`;

describe("GET /media/origin/:source/:sig/:target", () => {

  it("loads an image for imagor when the URL carries our signature", async () => {
    const response = await (
      await start()
    ).inject({ method: "GET", url: `/media/origin/${originPath(SECRET, "danbooru", imageUrl())}` });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("image/png");
    expect(response.headers["cache-control"]).toMatch(/max-age=\d+/);
    expect(response.rawPayload.subarray(1, 4).toString()).toBe("PNG");
    expect(upstream.requests).toEqual([]);
  });

  it("accepts the long URLs real CDNs have (the target is one path segment)", async () => {
    const long = `${imageUrl()}?${"a".repeat(400)}`;
    const response = await (
      await start()
    ).inject({ method: "GET", url: `/media/origin/${originPath(SECRET, "danbooru", long)}` });

    expect(response.statusCode).toBe(200);
  });

  it("refuses an unsigned request, a wrong signature and a swapped target, fetching nothing", async () => {
    const instance = await start();
    const [source, sig, target] = originPath(SECRET, "danbooru", imageUrl()).split("/");
    const other = originPath(SECRET, "danbooru", `${imageUrl()}x`).split("/")[2];
    const attempts = [
      `/media/origin/${source}/${"A".repeat(43)}/${target}`,
      `/media/origin/${source}/${sig}/${other}`,
      `/media/origin/${source}/${sig?.slice(1)}/${target}`,
      `/media/origin/${source}/-/${target}`,
      `/media/origin/${originPath("a-different-secret-0000", "danbooru", imageUrl())}`,
    ];

    for (const url of attempts) {
      // oxlint-disable-next-line no-await-in-loop
      const response = await instance.inject({ method: "GET", url });

      expect(response.statusCode, url).toBe(403);
    }

    expect(upstream.media).toHaveLength(0);
  });

  it("refuses a host outside the Source's allowlist even under a valid signature", async () => {
    const response = await (
      await start({ allowFake: false })
    ).inject({ method: "GET", url: `/media/origin/${originPath(SECRET, "danbooru", imageUrl())}` });

    expect(response.statusCode).toBe(403);

    const internal = await (
      await start()
    ).inject({
      method: "GET",
      url: `/media/origin/${originPath(SECRET, "danbooru", "http://169.254.169.254/latest/meta-data")}`,
    });

    expect(internal.statusCode).toBe(403);
  });

  it("does not relay something that is not an image", async () => {
    const clip = `${upstream.url}/original/2b/89/2b89941a3930f1b5afa5fe8d32111a09.webm`;
    const response = await (
      await start()
    ).inject({ method: "GET", url: `/media/origin/${originPath(SECRET, "danbooru", clip)}` });

    expect(response.statusCode).toBe(502);
  });

  it("answers an unknown Source before anything else", async () => {
    const response = await (
      await start()
    ).inject({ method: "GET", url: `/media/origin/nope/abc/def` });

    expect(response.statusCode).toBe(404);
  });

  it("is what a switched Source's renditions point imagor at", async () => {
    const post = postSchema.parse(
      (await (await start({ origin: true })).inject({ method: "GET", url: `/posts/${IMAGE}` })).json()
    );
    const url = decodeURIComponent(post.renditions.display[0]?.url ?? "");
    const loaded = url.slice(url.indexOf("http://api.internal/media/origin/"));

    expect(loaded.startsWith("http://api.internal/media/origin/danbooru/")).toBe(true);
    expect(url).not.toContain("cdn.donmai.us");
    expect(url).not.toContain(upstream.url);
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
