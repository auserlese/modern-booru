import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

import { z } from "zod";

import type { MediaFetcher } from "../media/media-fetcher";
import { type StoryboardLayout, storyboardLayout } from "./layout";
import type { BuildRequest } from "./state";
import type { StoryboardStore } from "./store";

export type Tool = "ffmpeg" | "ffprobe";

/** Runs ffmpeg or ffprobe and resolves with its stdout; rejects when the tool exits non-zero. The seam tests replace. */
export type ToolRunner = (tool: Tool, args: readonly string[]) => Promise<string>;

export function execTools(paths: Record<Tool, string>, timeoutMs: number): ToolRunner {
  return (tool, args) =>
    new Promise((resolve, reject) => {
      execFile(
        paths[tool],
        args,
        { timeout: timeoutMs, maxBuffer: 1024 * 1024 },
        (error, stdout, stderr) => {
          if (error) {
            reject(
              new Error(`${tool} failed: ${stderr.trim().slice(-500) || error.message}`, {
                cause: error,
              })
            );
          } else {
            resolve(stdout);
          }
        }
      );
    });
}

const probedStreamSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  side_data_list: z.array(z.object({ rotation: z.number().optional() })).optional(),
});

const probeSchema = z.object({
  streams: z.tuple([probedStreamSchema], probedStreamSchema),
  format: z.object({ duration: z.coerce.number().positive() }),
});

export function probeArgs(input: string): string[] {
  return [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height:stream_side_data=rotation:format=duration",
    "-of",
    "json",
    input,
  ];
}

/** One decoding pass: a frame every `interval` seconds, scaled to the tile, laid into one grid image. */
export function spriteArgs(input: string, output: string, layout: StoryboardLayout): string[] {
  const rows = Math.ceil(layout.count / layout.columns);
  const filters = [
    `fps=1/${layout.interval}`,
    `scale=${layout.tile.width}:${layout.tile.height}`,
    "setsar=1",
    `tile=${layout.columns}x${rows}`,
  ];

  return [
    "-v",
    "error",
    "-nostdin",
    "-y",
    "-i",
    input,
    "-an",
    "-sn",
    "-dn",
    "-vf",
    filters.join(","),
    "-frames:v",
    "1",
    "-q:v",
    "4",
    output,
  ];
}

/** The frame as the player shows it: ffmpeg applies a rotation tag while decoding, so a quarter turn swaps the sides. */
function displayFrame(stream: z.infer<typeof probedStreamSchema>) {
  const rotation = Math.abs(
    stream.side_data_list?.find((entry) => entry.rotation !== undefined)?.rotation ?? 0
  );

  return rotation % 180 === 90 ? { width: stream.height, height: stream.width } : stream;
}

function byteLimit(maxBytes: number): Transform {
  let seen = 0;

  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      seen += chunk.length;
      done(seen > maxBytes ? new Error(`The video is over ${maxBytes} bytes.`) : null, chunk);
    },
  });
}

export type StoryboardBuilderOptions = {
  maxBytes: number;
  /** How long downloading the original may take before the build gives up. */
  downloadTimeoutMs: number;
  tmpRoot?: string;
};

/** Makes one sprite: download the original, measure it, render the grid, upload sprite then manifest. */
export class StoryboardBuilder {
  constructor(
    private readonly fetcher: Pick<MediaFetcher, "open">,
    private readonly store: StoryboardStore,
    private readonly run: ToolRunner,
    private readonly options: StoryboardBuilderOptions
  ) {}

  async build(request: BuildRequest): Promise<StoryboardLayout> {
    const existing = await this.store.getManifest(request.key);

    if (existing) {
      return existing;
    }

    const dir = await mkdtemp(join(this.options.tmpRoot ?? tmpdir(), "storyboard-"));

    try {
      const input = join(dir, "source");
      const output = join(dir, "sprite.jpg");

      await this.download(request, input);

      const probe = probeSchema.parse(JSON.parse(await this.run("ffprobe", probeArgs(input))));
      const layout = storyboardLayout(probe.format.duration, displayFrame(probe.streams[0]));

      await this.run("ffmpeg", spriteArgs(input, output, layout));
      await this.store.putSprite(request.key, output);
      await this.store.putManifest(request.key, layout);

      return layout;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  private async download(request: BuildRequest, file: string): Promise<void> {
    const response = await this.fetcher.open(request.source, request.url, {
      signal: AbortSignal.timeout(this.options.downloadTimeoutMs),
    });

    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error(`The Source answered ${response.status}.`);
    }

    await pipeline(
      Readable.fromWeb(response.body),
      byteLimit(this.options.maxBytes),
      createWriteStream(file)
    );
  }
}
