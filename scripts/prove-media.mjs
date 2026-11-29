// Proves the media pipeline through the internal origin route against the fake Danbooru and the real imagor container.
//
//   node --env-file=.env scripts/prove-media.mjs
//
// What it does: starts the fake Danbooru (:8897) and the built API (:3300, on the isolated e2e database and Redis db, `MEDIA_ORIGIN_SOURCES=danbooru`), recreates
// the compose `imagor` service with `IMAGOR_ALLOWED_SOURCES` widened to the fake CDN and the API (an env override, volumes
// untouched), checks every claim below against the real answers, then recreates imagor with the default env again.
//
//   1. each Rendition URL the API hands out loads the original from `MEDIA_ORIGIN_BASE_URL/<source>/<sig>/<target>`
//      (the API's origin route) and imagor answers 200 image/webp through the signed route
//   2. the gif's animated Rendition keeps every frame of the source (frame counts compared, both read from the bytes)
//   3. a still of the same gif (`max_frames(1)`, signed here) has exactly one frame
//   4. an unsigned imagor URL, a tampered imagor signature and a tampered origin signature are all refused,
//      and the control (the same upstream fetched directly) is not
// Needs Docker Compose, `.env`, and the API buildable (`pnpm --filter @unibooru/api build` runs first).
import { spawn, spawnSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

import { isolatedUrls, listening, PORTS, resetIsolatedData } from "./e2e-stack.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const FAKE_PORT = PORTS.fakeDanbooru;
const API_PORT = PORTS.api;
const secret = process.env.IMAGOR_SECRET;
const imagor = `http://127.0.0.1:${process.env.IMAGOR_PORT ?? 8095}`;
const api = `http://127.0.0.1:${API_PORT}`;
const children = [];
let imagorOverridden = false;

assert(secret, "IMAGOR_SECRET is not set (run with node --env-file=.env)");

const gateway = spawnSync("docker", ["network", "inspect", "bridge", "-f", "{{(index .IPAM.Config 0).Gateway}}"], {
  encoding: "utf8",
}).stdout.trim();
const CDN_HOST = `${gateway || "host.docker.internal"}:${FAKE_PORT}`;

function compose(env) {
  const result = spawnSync("docker", ["compose", "up", "-d", "--force-recreate", "--wait", "imagor"], {
    cwd: root,
    env,
    encoding: "utf8",
  });

  assert.equal(result.status, 0, `docker compose up imagor failed\n${result.stderr}`);
}

function cleanup() {
  for (const child of children) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* gone */
    }
  }

  if (imagorOverridden) {
    imagorOverridden = false;
    const { IMAGOR_ALLOWED_SOURCES: _override, ...defaults } = process.env;

    // The default allow-list is whatever `.env` (or the compose default) says; --env-file may have put it in our env, so read it back from the file.
    const fromFile = readFileSync(`${root}.env`, "utf8").match(/^IMAGOR_ALLOWED_SOURCES=(.*)$/m)?.[1];

    compose(fromFile ? { ...defaults, IMAGOR_ALLOWED_SOURCES: fromFile } : defaults);
    process.stdout.write("imagor recreated with its default env\n");
  }
}

process.once("exit", cleanup);
process.once("SIGINT", () => process.exit(130));

function start(command, args, env, cwd = root) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "inherit"],
    detached: true,
  });

  children.push(child);
}

async function waitFor(url, label) {
  for (let attempt = 0; attempt < 240; attempt++) {
    try {
      // eslint-disable-next-line no-await-in-loop -- polling
      if ((await fetch(url)).ok) {
        return;
      }
    } catch {
      /* not up yet */
    }

    // eslint-disable-next-line no-await-in-loop -- polling
    await new Promise((done) => setTimeout(done, 500));
  }

  throw new Error(`${label} did not answer at ${url}`);
}

/** imagor's signature: HMAC-SHA256 of the path, url-safe base64 with its padding (IMAGOR_SIGNER_TYPE=sha256). */
const sign = (path) =>
  `${createHmac("sha256", secret).update(path).digest("base64").replaceAll("+", "-").replaceAll("/", "_")}/${path}`;

/** Frames of an animated WebP: one `ANMF` chunk each. A still has none and counts as one. */
function webpFrames(bytes) {
  assert.equal(bytes.toString("latin1", 0, 4), "RIFF", "not a RIFF file");
  assert.equal(bytes.toString("latin1", 8, 12), "WEBP", "not a WebP file");
  let frames = 0;

  for (let at = 12; at + 8 <= bytes.length; ) {
    const size = bytes.readUInt32LE(at + 4);

    if (bytes.toString("latin1", at, at + 4) === "ANMF") {
      frames += 1;
    }

    at += 8 + size + (size % 2);
  }

  return Math.max(frames, 1);
}

/** Frames of a GIF: one image descriptor (0x2C) per frame, found by walking the blocks. */
function gifFrames(bytes) {
  let at = 13;

  if (bytes[10] & 0x80) {
    at += 3 * 2 ** ((bytes[10] & 7) + 1);
  }

  let frames = 0;

  while (at < bytes.length && bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) {
      at += 2;
    } else if (bytes[at] === 0x2c) {
      frames += 1;
      const packed = bytes[at + 9];

      at += 10 + (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0) + 1;
    } else {
      throw new Error(`unexpected GIF block ${bytes[at]} at ${at}`);
    }

    // Both extension blocks and image data end in sub-blocks: a length byte, that many bytes, until a zero.
    while (bytes[at] !== 0) {
      at += bytes[at] + 1;
    }

    at += 1;
  }

  return frames;
}

const get = async (url) => {
  const response = await fetch(url);
  const body = Buffer.from(await response.arrayBuffer());

  return { status: response.status, type: response.headers.get("content-type") ?? "", body };
};

const step = (message) => process.stdout.write(`ok  ${message}\n`);

try {
  assert(!(await listening(FAKE_PORT)), `:${FAKE_PORT} is taken; stop the fake Danbooru that runs there`);
  assert(!(await listening(API_PORT)), `:${API_PORT} is taken; stop the API that runs there`);

  const built = spawnSync("pnpm", ["--filter", "@unibooru/api", "build"], { cwd: root, stdio: ["ignore", "ignore", "inherit"] });

  assert.equal(built.status, 0, "api build failed");
  imagorOverridden = true;
  compose({ ...process.env, IMAGOR_ALLOWED_SOURCES: `${CDN_HOST},host.docker.internal:${API_PORT}` });
  start("pnpm", ["exec", "tsx", "scripts/fake-danbooru.ts"], { FAKE_CDN_ORIGIN: `http://${CDN_HOST}` }, `${root}apps/api`);
  // Its own database and Redis db, like `pnpm e2e`: the dev data is never read or written.
  resetIsolatedData();

  const migrated = spawnSync("pnpm", ["--filter", "@unibooru/api", "db:migrate"], {
    cwd: root,
    env: { ...process.env, ...isolatedUrls() },
    stdio: ["ignore", "ignore", "inherit"],
  });

  assert.equal(migrated.status, 0, "migrating the isolated database failed");
  start("node", ["--env-file=.env", "apps/api/dist/main.cjs"], {
    ...isolatedUrls(),
    API_PORT: String(API_PORT),
    DANBOORU_BASE_URL: `http://127.0.0.1:${FAKE_PORT}`,
    UPSTREAM_RATE_SCALE: "100",
    AUTH_RATE_LIMIT: "false",
    MEDIA_ORIGIN_SOURCES: "danbooru",
    MEDIA_ORIGIN_BASE_URL: `http://host.docker.internal:${API_PORT}/media/origin`,
    MEDIA_EXTRA_HOSTS: CDN_HOST,
  });
  await waitFor(`${api}/health`, "the API");
  await waitFor(`${imagor}/healthcheck`, "imagor");

  const list = await (await fetch(`${api}/posts?source=danbooru&q=gifdemo`)).json();
  const post = list.items[0];

  assert.equal(post?.kind, "gif", "the fake's gif post was not found");

  const urls = Object.entries(post.renditions).flatMap(([name, value]) =>
    (Array.isArray(value) ? value : value ? [value] : []).map((rendition) => ({ name, url: rendition.url }))
  );
  const toImagor = (url) => `${imagor}${url.replace(/^\/img/, "")}`;

  for (const { name, url } of urls) {
    assert.match(url, /\/media\/origin\/danbooru\//, `${name} does not load through the origin route`);
  }

  for (const { name, url } of urls) {
    // eslint-disable-next-line no-await-in-loop -- one at a time
    const answer = await get(toImagor(url));

    assert.equal(answer.status, 200, `${name}: ${answer.status} ${answer.body.toString("utf8", 0, 120)}`);
    assert.match(answer.type, /^image\//, `${name}: content-type ${answer.type}`);
  }

  step(`${urls.length} renditions (${[...new Set(urls.map((item) => item.name))].join(", ")}) came back 200 image/* through the signed route and the API's origin route`);

  const animated = post.renditions.display.at(-1).url;
  const upstream = new URL(Buffer.from(animated.split("/").at(-1), "base64url").toString());
  const source = await get(`http://127.0.0.1:${FAKE_PORT}${upstream.pathname}`);
  const sourceFrames = gifFrames(source.body);
  const animatedAnswer = await get(toImagor(animated));
  const animatedFrames = webpFrames(animatedAnswer.body);

  assert(sourceFrames > 1, `the fake's gif has ${sourceFrames} frame(s); it cannot prove animation`);
  assert.equal(animatedFrames, sourceFrames, "the animated rendition lost frames");
  step(`the animated rendition keeps ${animatedFrames} of ${sourceFrames} source frames (cap VIPS_MAX_ANIMATION_FRAMES applies above 300)`);

  const stillPath = animated.replace(/^\/img\/[^/]+\//, "").replace("filters:format(webp):quality(80)", "filters:max_frames(1):format(webp):quality(85)");
  const still = await get(toImagor(`/${sign(stillPath)}`));

  assert.equal(still.status, 200);
  assert.equal(webpFrames(still.body), 1, "the still of the gif has more than one frame");
  step("the still (max_frames(1)) of the same gif has 1 frame");

  const poster = await get(toImagor(post.renditions.poster[0].url));

  assert.equal(webpFrames(poster.body), 1);
  step("the poster rendition has 1 frame");

  const path = animated.replace(/^\/img\/[^/]+\//, "");
  const unsigned = await get(`${imagor}/unsafe/${path}`);
  const tamperedImagor = await get(toImagor(animated.replace(/^\/img\/./, "/img/A")));
  const [, before, sig, target] = /^(.*\/media\/origin\/danbooru\/)([^/]+)\/(.+)$/.exec(path);
  const tamperedSig = `${sig.slice(0, -1)}${sig.at(-1) === "A" ? "B" : "A"}`;
  const tamperedOrigin = await get(toImagor(`/${sign(`${before}${tamperedSig}/${target}`)}`));
  const otherTarget = Buffer.from(`http://${CDN_HOST}/original/ff/ff/other.gif`).toString("base64url");
  const swappedTarget = await get(toImagor(`/${sign(`${before}${sig}/${otherTarget}`)}`));

  for (const { label, answer } of [
    { label: "an unsigned imagor URL", answer: unsigned },
    { label: "a tampered imagor signature", answer: tamperedImagor },
    { label: "a validly imagor-signed URL with a tampered origin signature", answer: tamperedOrigin },
    { label: "a validly imagor-signed URL whose origin target was swapped", answer: swappedTarget },
  ]) {
    assert(answer.status >= 400, `${label} was answered ${answer.status}`);
    assert.doesNotMatch(answer.type, /^image\//, `${label} returned an image`);
    step(`${label} is refused (${answer.status})`);
  }

  const direct = await get(`${api}/media/origin/${path.split("/media/origin/")[1]}`);
  const directBad = await get(`${api}/media/origin/danbooru/${tamperedSig}/${target}`);

  assert.equal(direct.status, 200, "the API's origin route refused a correctly signed URL");
  assert.equal(gifFrames(direct.body), sourceFrames);
  assert.equal(directBad.status, 403);
  step("the origin route answers the original with a good signature (200) and 403 with a bad one");
  process.stdout.write("prove-media: all claims hold\n");
} catch (error) {
  process.stderr.write(`prove-media FAILED: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}

process.exit(process.exitCode ?? 0);
