// Drives the running stack in a real browser: grid, paging, detail over the grid, Back restoring scroll,
// the tag hover card, search, and that the browser never talks to anything but our own origin.
//
//   pnpm --filter @unibooru/web e2e              (stack must be up; see README, "Browse e2e")
//   E2E_BASE_URL=http://localhost:5173 E2E_SHOTS=/some/dir node e2e/browse.e2e.mjs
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

const browser = await launchGuarded();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const foreign = [];
const listRequests = [];

page.on("request", (request) => {
  const url = new URL(request.url());

  if (url.origin !== origin && url.protocol.startsWith("http")) {
    foreign.push(request.url());
  }

  // StrictMode mounts the grid twice in dev, so page 1 may be requested twice; later pages are not.
  if (url.pathname === "/api/posts" && !listRequests.includes(url.search)) {
    listRequests.push(url.search);
  }
});

const shot = async (name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `${name}.png`) });
  }
};
const tiles = () => page.locator('[role="listitem"] a');
const step = (message) => process.stdout.write(`ok  ${message}\n`);

try {
  await page.goto(`${baseUrl}/danbooru`);
  await tiles().first().waitFor();
  await page.waitForFunction(() =>
    [...document.images].every((image) => image.complete && image.naturalWidth > 0)
  );
  await shot("grid");
  step("grid renders tiles with loaded images");

  const searchBox = page.getByRole("combobox", { name: "Search posts" });

  assert.equal(await searchBox.isVisible(), true);

  // The fake feed is 4 pages long. Scroll in steps (never to the end at once) so the grid has to page on demand.
  for (let attempt = 0; attempt < 40 && listRequests.length < 4; attempt++) {
    await page.mouse.wheel(0, 800);
    await page.waitForTimeout(250);
  }

  assert.equal(
    listRequests.length,
    4,
    `expected infinite scroll to load all 4 pages, saw ${listRequests.length}`
  );
  assert.ok(listRequests[1].includes("cursor="), "page 2 is requested with an opaque cursor");
  step(`infinite scroll requested ${listRequests.length} pages`);
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.waitForTimeout(300);

  await page.waitForTimeout(400);
  const scrollBefore = await page.evaluate(() => window.scrollY);

  assert.ok(scrollBefore > 1000, `scrolled down (${scrollBefore})`);

  // A tile fully inside the viewport, so the click does not scroll the page first.
  const target = await (async () => {
    const all = await tiles().all();

    for (const tile of all) {
      const box = await tile.boundingBox();

      if (box && box.y > 120 && box.y + box.height < 780) {
        return tile;
      }
    }

    throw new Error("no tile fully in the viewport");
  })();
  const targetHref = await target.getAttribute("href");
  const requestsBeforeOpen = listRequests.length;

  await target.click();
  await page.getByRole("dialog").waitFor();
  await page.waitForFunction(() => {
    const media = document.querySelector('[role="dialog"] img:not([aria-hidden]), [role="dialog"] video');

    return media instanceof HTMLVideoElement || media?.complete;
  });
  // The address names the Source's own id, never the app's composite one.
  assert.match(new URL(page.url()).pathname, /^\/danbooru\/posts\/\d+$/);
  assert.equal(new URL(page.url()).pathname, targetHref.split("?")[0]);
  await page.getByText("Details").first().waitFor();
  await shot("detail");
  step("opening a tile shows the detail dialog over the grid");

  assert.ok(
    (await page.evaluate(() => window.scrollY)) > 1000,
    "grid scroll untouched behind the dialog"
  );
  // Danbooru reports notes, so the notes toggle is not disabled for lack of the capability (it is for lack of notes).
  const notesToggle = page.getByRole("button", { name: /^Notes \d+$/ });

  await notesToggle.waitFor();
  assert.ok(!((await notesToggle.locator("..").getAttribute("title")) ?? "").includes("does not allow"));
  assert.equal(await page.getByRole("button", { name: "Upvote" }).isDisabled(), true, "a visitor cannot vote, and the control stays");
  step("unsupported capabilities render disabled, not hidden");

  await page.getByRole("link", { name: "scenery" }).first().hover();
  await page.getByText("Click to search this tag").waitFor();
  await page
    .getByText(/[\d,]+ posts/)
    .first()
    .waitFor();
  await shot("tag-card");
  step("hovering a tag shows its card with the post count");

  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.waitForTimeout(300);
  const scrollAfter = await page.evaluate(() => window.scrollY);

  assert.ok(
    Math.abs(scrollAfter - scrollBefore) <= 2,
    `Escape/Back restored scroll: ${scrollBefore} -> ${scrollAfter}`
  );
  assert.equal(new URL(page.url()).pathname, "/danbooru");
  assert.equal(listRequests.length, requestsBeforeOpen, "closing the detail reloaded no page");
  step(
    `Back restored scroll (${scrollBefore} -> ${scrollAfter}) and the loaded pages (no refetch)`
  );

  // Browser Back from a detail opened by click is the same history entry.
  await target.click();
  await page.getByRole("dialog").waitFor();
  await page.goBack();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.waitForTimeout(300);
  assert.ok(
    Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore) <= 2,
    "browser Back restored scroll"
  );
  step("browser Back button restores the grid too");

  // The URL changes before the list request goes out and the old tiles stay on screen meanwhile, so the
  // request itself is what to wait for (registered before the Enter that causes it).
  const searchRequest = page.waitForRequest(
    (request) => {
      const url = new URL(request.url());

      return url.pathname === "/api/posts" && url.searchParams.get("q") === "scenery";
    },
    { timeout: 10_000 }
  );

  await searchBox.fill("scenery");
  await searchBox.press("Enter");
  await page.waitForURL(/\?q=scenery/);
  await searchRequest;
  await tiles().first().waitFor();
  await shot("search");
  step("search box sends the Query text as q");

  assert.deepEqual(foreign, [], `no request left our origin: ${foreign.join(", ")}`);
  step("every browser request stayed on our own origin");
} finally {
  await browser.close();
}
