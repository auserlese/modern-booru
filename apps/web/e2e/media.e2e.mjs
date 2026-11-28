// Drives the running stack in a real browser: the duration badge on a video tile, a video playing and
// seeking in the detail view with Range requests that go to our API only, a gif animating (and holding
// still when the system asks for less motion), and that the browser never touches a Source's CDN.
//
//   pnpm --filter @nocturne/web e2e:media        (stack on the fake Danbooru; see README, "Developing without Danbooru")
//   E2E_BASE_URL=http://localhost:5173 E2E_SHOTS=/some/dir node e2e/media.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { launchGuarded } from "./browser.mjs";

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const shots = process.env.E2E_SHOTS;
const origin = new URL(baseUrl).origin;

if (shots) {
  mkdirSync(shots, { recursive: true });
}

const browser = await launchGuarded({
  allow: [
    {
      match: /status of 404 .* from \S*\/api\/tags\//,
      reason: "the fake Danbooru knows few tags; the app treats an unknown tag as one without a card",
    },
  ],
});
const step = (message) => process.stdout.write(`ok  ${message}\n`);

/** A page that records every request: what left our origin, and what hit the video endpoint. */
async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
  const page = await context.newPage();
  const seen = { foreign: [], video: [] };

  page.on("request", (request) => {
    const url = new URL(request.url());

    if (url.origin !== origin && url.protocol.startsWith("http")) {
      seen.foreign.push(request.url());
    }

    if (url.pathname.startsWith("/api/media/video/")) {
      seen.video.push({ range: request.headers().range ?? null, url: request.url() });
    }
  });

  return { page, seen, context };
}

const shot = async (page, name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `${name}.png`) });
  }
};
const tiles = (page) => page.locator('[role="listitem"] a');

try {
  const { page, seen, context } = await open();

  await page.goto(`${baseUrl}/danbooru`);
  await tiles(page).first().waitFor();
  await page.waitForFunction(() =>
    [...document.images].every((image) => image.complete && image.naturalWidth > 0)
  );

  const videoTile = tiles(page).filter({ hasText: "Video" }).first();

  assert.match(await videoTile.innerText(), /video\s+\d+:\d{2}/i);
  assert.equal(await videoTile.locator("video").count(), 0, "the grid shows a still, not a player");
  await shot(page, "grid-video-badge");
  step("a video tile shows its duration and only a still");

  await videoTile.click();
  const video = page.locator("video");

  await video.waitFor();
  assert.equal(await video.getAttribute("controls"), "");
  assert.equal(await video.getAttribute("preload"), "metadata");
  assert.ok(await video.getAttribute("poster"), "the player has a poster");
  await page.waitForFunction(() => document.querySelector("video")?.readyState >= 1);
  assert.ok(seen.video.length >= 1, "metadata came from our API");
  await shot(page, "detail-video");
  step("the detail view has a native, labelled player with a poster and preload=metadata");

  await video.focus();
  const before = await video.evaluate((element) => element.currentTime);

  await page.keyboard.press("ArrowRight");
  await page.waitForFunction((from) => document.querySelector("video").currentTime > from, before);
  step("the player seeks from the keyboard");

  const duration = await video.evaluate((element) => element.duration);

  await video.evaluate((element, to) => {
    element.currentTime = to;
  }, duration * 0.8);
  await page.waitForFunction(
    (to) => Math.abs(document.querySelector("video").currentTime - to) < 0.5,
    duration * 0.8
  );
  assert.equal(await video.evaluate((element) => element.error), null);

  const probe = await page.evaluate(async (src) => {
    const response = await fetch(src, { headers: { range: "bytes=100-199" } });

    return {
      status: response.status,
      range: response.headers.get("content-range"),
      length: (await response.arrayBuffer()).byteLength,
    };
  }, await video.getAttribute("src"));

  assert.equal(probe.status, 206);
  assert.match(probe.range ?? "", /^bytes 100-199\/\d+$/);
  assert.equal(probe.length, 100);
  assert.ok(
    seen.video.every((request) => request.range?.startsWith("bytes=")),
    `every video request asked for a range: ${JSON.stringify(seen.video)}`
  );
  assert.deepEqual(seen.foreign, [], "the browser never touched a Source's CDN");
  step(`seeking works; ${seen.video.length} video requests, all ranged, all to ${origin}`);
  await context.close();

  const gif = await open();

  await gif.page.goto(`${baseUrl}/danbooru?q=gifdemo`);
  const gifTile = tiles(gif.page).first();

  await gifTile.waitFor();
  assert.match(await gifTile.innerText(), /gif/i);
  await gif.page.waitForFunction(() => [...document.images].every((image) => image.complete));
  await shot(gif.page, "grid-gif");
  await gifTile.click();

  const toggle = gif.page.getByRole("button", { name: "Pause animation" });

  await toggle.waitFor();
  assert.equal(await toggle.getAttribute("aria-pressed"), "true");
  const animatedSrc = await gif.page.locator("picture img").last().evaluate((img) => img.currentSrc);

  await shot(gif.page, "detail-gif");
  await toggle.click();
  await gif.page.getByRole("button", { name: "Play animation" }).waitFor();
  const stillSrc = await gif.page.locator("picture img").last().evaluate((img) => img.currentSrc);

  assert.notEqual(stillSrc, animatedSrc, "pausing swaps the animation for the still poster");
  assert.deepEqual(gif.seen.foreign, []);
  step("a gif animates in the detail view and a button swaps it for its still");
  await gif.context.close();

  const calm = await open({ reducedMotion: "reduce" });

  await calm.page.goto(`${baseUrl}/danbooru?q=gifdemo`);
  await tiles(calm.page).first().click();
  await calm.page.getByRole("button", { name: "Play animation" }).waitFor();
  await shot(calm.page, "detail-gif-reduced-motion");
  step("with reduced motion a gif starts as its still");
  await calm.context.close();
} finally {
  await browser.close();
}
