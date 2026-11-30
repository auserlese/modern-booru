import { writeFile } from "node:fs/promises";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { storyboardSchema } from "@unibooru/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { FAKE_CLIP, type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import { signImagorPath } from "../sources/imagor";
import type { Tool, ToolRunner } from "./builder";
import { MemoryStoryboardStore } from "./store";

const VIDEO = "danbooru:12607208";
const IMAGE = "danbooru:12607104";
const KEY = `storyboards/v1/danbooru/12607208-${FAKE_CLIP.size}.jpg`;
const SECRET = "test-secret-0123456789";
const SPRITE = Buffer.from("fake jpeg");

let upstream: FakeDanbooru;
let app: NestFastifyApplication | undefined;
let store: MemoryStoryboardStore;
let calls: { tool: Tool; args: readonly string[] }[];
let failing: boolean;

const tools: ToolRunner = async (tool, args) => {
  calls.push({ tool, args });

  if (failing) {
    throw new Error(`${tool} failed`);
  }

  if (tool === "ffprobe") {
    return JSON.stringify({
      streams: [{ width: 640, height: 360 }],
      format: { duration: "4.000000" },
    });
  }

  await writeFile(args.at(-1) ?? "", SPRITE);

  return "";
};

beforeAll(async () => {
  upstream = await startFakeDanbooru({ cdnOrigin: "self" });
});

afterAll(async () => {
  await upstream.close();
});

beforeEach(() => {
  upstream.reset();
  store = new MemoryStoryboardStore();
  calls = [];
  failing = false;
});

afterEach(async () => {
  await app?.close();
});

async function start({ enabled = true, maxBytes }: { enabled?: boolean; maxBytes?: number } = {}) {
  const created = await createTestApp(
    {
      DANBOORU_BASE_URL: upstream.url,
      MEDIA_EXTRA_HOSTS: [new URL(upstream.url).host],
      ...(maxBytes === undefined ? {} : { STORYBOARD_MAX_BYTES: maxBytes }),
    },
    enabled ? { storyboard: { store, tools } } : {}
  );

  app = created.app;

  return created;
}

async function ask(id: string) {
  if (!app) {
    throw new Error("start the app first");
  }

  const response = await app.inject({ method: "POST", url: `/posts/${id}/storyboard` });

  return { status: response.statusCode, body: response.json<unknown>() };
}

describe("POST /posts/:id/storyboard", () => {
  it("answers pending, builds once however often it is asked, then answers ready with a signed sprite", async () => {
    const { storyboards } = await start();

    expect(await ask(VIDEO)).toEqual({ status: 200, body: { status: "pending" } });
    expect(await ask(VIDEO)).toEqual({ status: 200, body: { status: "pending" } });
    expect([...storyboards.jobs.keys()]).toEqual([KEY]);

    await storyboards.runAll();

    expect(upstream.media.some((request) => request.path?.endsWith(".webm"))).toBe(true);
    expect(store.sprites.get(KEY)).toEqual(SPRITE);

    const ready = await ask(VIDEO);
    const path = `filters:format(webp):quality(80)/${KEY}`;

    expect(ready.status).toBe(200);
    expect(storyboardSchema.parse(ready.body)).toEqual({
      status: "ready",
      sprite: { url: `/img/${signImagorPath(path, SECRET)}`, width: 640, height: 90 },
      tile: { width: 160, height: 90 },
      columns: 4,
      count: 4,
      interval: 1,
    });
    expect(calls.map((call) => call.tool)).toEqual(["ffprobe", "ffmpeg"]);
  });

  it("answers unavailable after a failed build, without building again", async () => {
    const { storyboards } = await start();

    failing = true;
    await ask(VIDEO);
    await storyboards.runAll();

    expect(await ask(VIDEO)).toEqual({ status: 200, body: { status: "unavailable" } });
    await storyboards.runAll();
    expect(calls).toHaveLength(1);
    expect(store.manifests.size).toBe(0);
  });

  it("answers unavailable for an image, a video over the size cap, and with storage off, queueing nothing", async () => {
    const { storyboards } = await start({ maxBytes: FAKE_CLIP.size - 1 });

    expect((await ask(IMAGE)).body).toEqual({ status: "unavailable" });
    expect((await ask(VIDEO)).body).toEqual({ status: "unavailable" });
    expect(storyboards.jobs.size).toBe(0);
    await app?.close();

    const off = await start({ enabled: false });

    expect((await ask(VIDEO)).body).toEqual({ status: "unavailable" });
    expect(off.storyboards.jobs.size).toBe(0);
  });

  it("answers 404 for a Post that does not exist", async () => {
    await start();

    expect((await ask("danbooru:1")).status).toBe(404);
  });
});
