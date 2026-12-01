// Proves the storyboard pipeline end to end with real tools: ffmpeg renders, SeaweedFS stores, imagor serves.
//
//   pnpm --filter @unibooru/api prove:storyboard
//
// It makes a 12 s test video with the host's ffmpeg, serves it from a local HTTP server (the "CDN"), starts its own
// SeaweedFS and imagor containers on a private Docker network (unique names, random ports, removed afterwards; the dev
// stack is not touched), runs the real StoryboardBuilder (MediaFetcher download, ffprobe, one ffmpeg pass, S3 upload
// with the bucket created on first use), then checks:
//   1. the manifest read back from S3 has the layout storyboardLayout gives for 12 s of 640x360
//   2. the signed sprite URL from RenditionUrlBuilder.stored answers 200 image/webp at exactly the layout's sprite size
//   3. a second build finds the manifest and runs no tool
//   4. a tampered signature and a key that does not exist are both refused by imagor
// Needs Docker and ffmpeg/ffprobe on PATH (or FFMPEG_PATH / FFPROBE_PATH).
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createReadStream, statSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

import { MediaFetcher } from "../src/media/media-fetcher";
import { RenditionUrlBuilder } from "../src/sources/imagor";
import { execTools, StoryboardBuilder, type ToolRunner } from "../src/storyboard/builder";
import { spriteSize, storyboardLayout } from "../src/storyboard/layout";
import { spriteKey } from "../src/storyboard/state";
import { S3StoryboardStore } from "../src/storyboard/store";

const id = randomBytes(3).toString("hex");
const network = `unibooru-prove-sb-${id}`;
const s3Name = `unibooru-prove-s3-${id}`;
const imagorName = `unibooru-prove-imagor-${id}`;
const keys = { id: "prove-access", secret: `prove-secret-${randomBytes(8).toString("hex")}` };
const imagorSecret = `prove-imagor-${randomBytes(12).toString("hex")}`;
const bucket = "unibooru-prove";
const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg";
const ffprobe = process.env.FFPROBE_PATH ?? "ffprobe";

const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8" }).trim();
const hostPort = (container: string, port: number) =>
  Number(/:(\d+)$/m.exec(docker("port", container, String(port)))?.[1]);

async function waitFor(what: string, check: () => Promise<boolean>) {
  const deadline = Date.now() + 60_000;

  while (Date.now() < deadline) {
    // oxlint-disable-next-line no-await-in-loop
    if (await check().catch(() => false)) {
      return;
    }

    // oxlint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(`${what} did not come up`);
}

const log = (line: string) => process.stdout.write(`${line}\n`);

async function main(dir: string) {
  const video = join(dir, "clip.mp4");

  execFileSync(ffmpeg, [
    "-v",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "testsrc=duration=12:size=640x360:rate=25",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    video,
  ]);
  const size = statSync(video).size;

  log(`test video: 12 s, 640x360, ${size} bytes`);

  const cdn: Server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "video/mp4", "content-length": String(size) });
    createReadStream(video).pipe(response);
  });

  await new Promise<void>((resolve) => cdn.listen(0, "127.0.0.1", resolve));
  const address = cdn.address();

  assert(typeof address === "object" && address !== null, "the CDN server is listening");
  const cdnHost = `127.0.0.1:${address.port}`;

  try {
    docker("network", "create", network);
    docker(
      "run",
      "--rm",
      "-d",
      "--name",
      s3Name,
      "--network",
      network,
      "-p",
      "127.0.0.1::8333",
      "-e",
      `AWS_ACCESS_KEY_ID=${keys.id}`,
      "-e",
      `AWS_SECRET_ACCESS_KEY=${keys.secret}`,
      "chrislusf/seaweedfs:4.55",
      "server",
      "-s3",
      "-dir=/data",
      "-volume.max=20"
    );
    docker(
      "run",
      "--rm",
      "-d",
      "--name",
      imagorName,
      "--network",
      network,
      "-p",
      "127.0.0.1::8000",
      "-e",
      `IMAGOR_SECRET=${imagorSecret}`,
      "-e",
      "IMAGOR_SIGNER_TYPE=sha256",
      "-e",
      "IMAGOR_UNSAFE=0",
      "-e",
      `S3_ENDPOINT=http://${s3Name}:8333`,
      "-e",
      "S3_FORCE_PATH_STYLE=1",
      "-e",
      `S3_LOADER_BUCKET=${bucket}`,
      "-e",
      "AWS_REGION=us-east-1",
      "-e",
      `AWS_ACCESS_KEY_ID=${keys.id}`,
      "-e",
      `AWS_SECRET_ACCESS_KEY=${keys.secret}`,
      "shumc/imagor:1.10.5"
    );

    const s3 = `http://127.0.0.1:${hostPort(s3Name, 8333)}`;
    const imagor = `http://127.0.0.1:${hostPort(imagorName, 8000)}`;

    await waitFor("SeaweedFS S3", async () => (await fetch(s3)).status < 500);
    await waitFor("imagor", async () => (await fetch(`${imagor}/healthcheck`)).ok);
    log(`SeaweedFS ${s3}, imagor ${imagor}`);

    const store = new S3StoryboardStore({
      endpoint: s3,
      region: "us-east-1",
      bucket,
      accessKeyId: keys.id,
      secretAccessKey: keys.secret,
      forcePathStyle: true,
    });
    const realTools = execTools({ ffmpeg, ffprobe }, 120_000);
    const toolCalls: string[] = [];
    const tools: ToolRunner = (tool, args) => {
      toolCalls.push(tool);

      return realTools(tool, args);
    };
    const fetcher = new MediaFetcher({ userAgent: "unibooru-prove", extraHosts: [cdnHost] });
    const builder = new StoryboardBuilder(fetcher, store, tools, {
      maxBytes: 256 * 1024 * 1024,
      downloadTimeoutMs: 60_000,
    });
    const key = spriteKey("danbooru", "424242", size);
    const request = {
      source: "danbooru" as const,
      url: `http://${cdnHost}/original/clip.mp4`,
      key,
    };

    const started = Date.now();
    const layout = await builder.build(request);
    const expected = storyboardLayout(12, { width: 640, height: 360 });

    log(
      `built ${key} in ${Date.now() - started} ms with ${toolCalls.join(" + ")}: ${JSON.stringify(layout)}`
    );
    assert.deepEqual(layout, expected, "layout is storyboardLayout(12 s, 640x360)");
    assert.deepEqual(await store.getManifest(key), expected, "manifest read back from S3");
    log("1. manifest in S3 matches the layout");

    const sprite = spriteSize(layout);
    const urls = new RenditionUrlBuilder({
      secret: imagorSecret,
      publicBaseUrl: imagor,
      originBaseUrl: "http://unused",
      delivery: () => "direct",
    });
    const rendition = urls.stored(key, sprite.width, sprite.height);
    const response = await fetch(rendition.url);
    const body = Buffer.from(await response.arrayBuffer());

    assert.equal(
      response.status,
      200,
      `imagor answered ${response.status}: ${body.toString().slice(0, 200)}`
    );
    assert.equal(response.headers.get("content-type"), "image/webp");
    await writeFile(join(dir, "sprite.webp"), body);
    const [width, height] = execFileSync(
      ffprobe,
      [
        "-v",
        "error",
        "-show_entries",
        "stream=width,height",
        "-of",
        "csv=p=0",
        join(dir, "sprite.webp"),
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    )
      .trim()
      .split(",")
      .map(Number);

    assert.deepEqual(
      { width, height },
      sprite,
      "decoded sprite is columns*tile.width by rows*tile.height"
    );
    assert.deepEqual(
      { width: rendition.width, height: rendition.height },
      sprite,
      "rendition reports the sprite size"
    );
    log(
      `2. ${rendition.url.replace(imagor, "<imagor>")} -> 200 image/webp ${width}x${height}, ${body.length} bytes`
    );

    toolCalls.length = 0;
    assert.deepEqual(await builder.build(request), expected);
    assert.deepEqual(toolCalls, [], "second build runs no tool");
    log("3. second build found the manifest and ran no tool");

    const [sig, ...path] = new URL(rendition.url).pathname.slice(1).split("/");
    const tampered = await fetch(`${imagor}/${(sig ?? "").slice(0, -2)}AA/${path.join("/")}`);
    const absent = await fetch(urls.stored("storyboards/v1/danbooru/missing-1.jpg", 10, 10).url);

    assert.notEqual(tampered.status, 200, "tampered signature refused");
    assert.notEqual(absent.status, 200, "missing key refused");
    log(`4. tampered signature -> ${tampered.status}, missing key -> ${absent.status}`);
    log("storyboard proof passed");
  } finally {
    cdn.close();

    for (const name of [imagorName, s3Name]) {
      try {
        docker("rm", "-f", name);
      } catch {
        /* never started */
      }
    }

    try {
      docker("network", "rm", network);
    } catch {
      /* never created */
    }
  }
}

const dir = await mkdtemp(join(tmpdir(), "prove-storyboard-"));

try {
  await main(dir);
} finally {
  await rm(dir, { recursive: true, force: true });
}
