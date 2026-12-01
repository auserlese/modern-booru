import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { StoryboardBuilder, type Tool, type ToolRunner } from "./builder";
import { MemoryStoryboardStore } from "./store";

const REQUEST = {
  source: "danbooru" as const,
  url: "https://cdn.donmai.us/original/a.mp4",
  key: "storyboards/v1/danbooru/1-9.jpg",
};
const VIDEO_BYTES = Buffer.from("not really a video");

function harness(probe: object, { fail }: { fail?: Tool } = {}) {
  const calls: { tool: Tool; args: readonly string[] }[] = [];
  const store = new MemoryStoryboardStore();
  const run: ToolRunner = async (tool, args) => {
    calls.push({ tool, args });

    if (tool === fail) {
      throw new Error(`${tool} failed`);
    }

    if (tool === "ffprobe") {
      return JSON.stringify(probe);
    }

    await writeFile(args.at(-1) ?? "", "jpeg");

    return "";
  };
  const fetcher = { open: () => Promise.resolve(new Response(VIDEO_BYTES)) };

  return {
    calls,
    store,
    builder: (tmpRoot: string) =>
      new StoryboardBuilder(fetcher, store, run, {
        maxBytes: 1000,
        downloadTimeoutMs: 1000,
        tmpRoot,
      }),
  };
}

describe("StoryboardBuilder", () => {
  it("probes the downloaded file, renders one grid in a single ffmpeg pass, and uploads sprite then manifest", async () => {
    const tmpRoot = await mkdtemp(join(tmpdir(), "builder-test-"));
    const { calls, store, builder } = harness({
      streams: [{ width: 1920, height: 1080 }],
      format: { duration: "25.0" },
    });

    const layout = await builder(tmpRoot).build(REQUEST);

    expect(layout).toEqual({
      tile: { width: 160, height: 90 },
      columns: 10,
      count: 25,
      interval: 1,
    });
    const [probe, render] = calls.map((call) => ({
      ...call,
      after: (flag: string) => call.args[call.args.indexOf(flag) + 1],
    }));
    const input = probe?.args.at(-1);

    expect(calls.map((call) => call.tool)).toEqual(["ffprobe", "ffmpeg"]);
    expect(probe?.after("-of")).toBe("json");
    expect(probe?.after("-select_streams")).toBe("v:0");
    expect(render?.after("-i")).toBe(input);
    expect(render?.after("-vf")).toBe("fps=1/1,scale=160:90,setsar=1,tile=10x3");
    expect(render?.after("-frames:v")).toBe("1");
    expect(render?.args.at(-1)).toMatch(/\.jpg$/);
    expect(store.sprites.get(REQUEST.key)?.toString()).toBe("jpeg");
    expect(store.manifests.get(REQUEST.key)).toEqual(layout);
    expect(await readdir(tmpRoot)).toEqual([]);
  });

  it("lays out a quarter-turned video by the size it plays at", async () => {
    const { calls, builder } = harness({
      streams: [{ width: 1920, height: 1080, side_data_list: [{ rotation: -90 }] }],
      format: { duration: "3" },
    });

    await builder(await mkdtemp(join(tmpdir(), "builder-test-"))).build(REQUEST);

    expect(calls[1]?.args).toContain("fps=1/1,scale=160:284,setsar=1,tile=3x1");
  });

  it("writes nothing and leaves no temp files when ffmpeg fails", async () => {
    const tmpRoot = await mkdtemp(join(tmpdir(), "builder-test-"));
    const { store, builder } = harness(
      { streams: [{ width: 16, height: 9 }], format: { duration: "5" } },
      { fail: "ffmpeg" }
    );

    await expect(builder(tmpRoot).build(REQUEST)).rejects.toThrow(/ffmpeg failed/);
    expect(store.sprites.size + store.manifests.size).toBe(0);
    expect(await readdir(tmpRoot)).toEqual([]);
  });

  it("does nothing when the manifest already exists", async () => {
    const { calls, store, builder } = harness({});
    const layout = { tile: { width: 160, height: 90 }, columns: 1, count: 1, interval: 1 };

    await store.putManifest(REQUEST.key, layout);

    expect(await builder(tmpdir()).build(REQUEST)).toEqual(layout);
    expect(calls).toEqual([]);
  });
});
