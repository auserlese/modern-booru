// Pools, translation notes, zoom, similar and more-from grids, reverse search, download, shortcuts, hover peek and the
// morph transition against the running stack on the fake Danbooru (pools 7001 and 7002, notes on post 12607104).
//
//   pnpm e2e extras
//   E2E_BASE_URL=http://localhost:5173 E2E_SHOTS=/some/dir node e2e/extras.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { launchGuarded } from "./browser.mjs";

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const shots = process.env.E2E_SHOTS;
const NOTED = "12607104";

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
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

// Counts the view transitions the app starts, so the morph is observable without comparing pixels.
await page.addInitScript(() => {
  window.viewTransitionsStarted = 0;

  const start = document.startViewTransition?.bind(document);

  if (start) {
    document.startViewTransition = (update) => {
      window.viewTransitionsStarted += 1;

      return start(update);
    };
  }
});
// Runs in the page: opens, closes and goes Back on the detail view at several speeds, only doing what a person could
// do from the current state (open from the grid, close or Back from a detail).
/* oxlint-disable unicorn/consistent-function-scoping -- the helpers run in the page, so they must live inside this function */
async function burst(gaps) {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const tile = () => document.querySelector('[role="listitem"] a');
  const closeButton = () =>
    [...document.querySelectorAll('[role="dialog"] button')].find((button) => button.textContent?.trim() === "Close");
  const isOpen = () => document.querySelector("[data-post-detail]") !== null;
  const open = () => {
    if (!isOpen()) {
      tile()?.click();
    }
  };
  const close = () => closeButton()?.click();
  const back = () => {
    if (isOpen()) {
      history.back();
    }
  };

  for (const gap of gaps) {
    for (const act of [open, close, open, back, open, back]) {
      act();
      await wait(gap);
    }
  }
}
/* oxlint-enable unicorn/consistent-function-scoping */

const step = (message) => process.stdout.write(`ok  ${message}\n`);
const shot = async (name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `extras-${name}.png`) });
  }
};

async function go(path) {
  await page.goto(`${baseUrl}${path}`);
}

try {
  // Pools ----------------------------------------------------------------------------------------------------
  await go("/danbooru");
  await page.getByRole("link", { name: "Pools" }).click();
  await page.waitForURL(/\/pools/);
  const list = page.getByTestId("pool-list");

  await list.waitFor();
  assert.equal(await list.getByRole("link").count(), 2, "the deleted pool is not listed");
  assert.ok((await list.textContent()).includes("5 posts"), "counts are pluralised");
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  await shot("pools");
  step("the Pools tab lists the pools of the Source with counts");

  await page.getByRole("searchbox", { name: "Search pools by name" }).fill("ichika");
  await page.waitForURL(/name=ichika/);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pool-list"] a').length === 1);
  await page.getByRole("searchbox", { name: "Search pools by name" }).fill("");
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pool-list"] a').length === 2);
  step("pools search by name");

  await list.getByRole("link", { name: /scenery cats/ }).click();

  // A Pool opens as the normal Post detail at the Pool's own address, with the strip of its Posts at the foot.
  const detail = page.locator("[data-post-detail]");
  const strip = page.getByRole("navigation", { name: "Posts in this pool" });
  const counter = () =>
    page.evaluate(
      () =>
        document
          .querySelector('nav[aria-label="Posts in this pool"]')
          ?.textContent?.match(/\d{2} \/ \d{2}/)?.[0] ?? ""
    );
  const waitForCounter = (pattern) =>
    page.waitForFunction(
      (source) =>
        new RegExp(source).test(
          document
            .querySelector('nav[aria-label="Posts in this pool"]')
            ?.textContent?.match(/\d{2} \/ \d{2}/)?.[0] ?? ""
        ),
      pattern.source
    );

  await detail.waitFor();
  // The Pool alone in the address opens its first Post there: no redirect to a Post segment.
  assert.match(
    new URL(page.url()).pathname,
    /^\/danbooru\/pools\/danbooru(%3A|:)7001$/,
    "the address is the pool's own"
  );
  await strip.waitFor();
  assert.equal(await strip.getByRole("link").count(), 4, "the strip lists every Post the Pool can show");
  assert.equal(await strip.getByRole("progressbar").count(), 1, "the strip carries a progress bar");
  await waitForCounter(/^01 \/ 0\d$/);
  assert.match(await counter(), /^01 \/ 0\d$/, "the counter starts at the first Post");
  await shot("pool-strip");
  await page.keyboard.press("ArrowRight");
  await waitForCounter(/^02 \//);
  assert.match(await counter(), /^02 \/ 0\d$/, "ArrowRight walks to the next Post of the Pool");
  await page.keyboard.press("ArrowLeft");
  await waitForCounter(/^01 \//);
  assert.match(await counter(), /^01 \/ 0\d$/, "ArrowLeft walks back");
  await strip.getByRole("link", { name: "Go to post 3" }).click();
  await waitForCounter(/^03 \//);
  assert.match(await counter(), /^03 \/ 0\d$/);
  assert.equal(
    await strip.getByRole("link", { name: "Go to post 3" }).getAttribute("aria-current"),
    "true",
    "the strip marks the Post on screen"
  );
  assert.match(
    new URL(page.url()).pathname,
    /^\/danbooru\/pools\/danbooru(%3A|:)7001\/posts\/12606686$/,
    "a move is the Pool's address with the Post's own id"
  );
  await shot("pool-post");
  step("a Pool opens the normal detail with a strip: arrows and its links walk it and the address follows");

  await page.keyboard.press("Escape");
  await detail.waitFor({ state: "detached" });
  await page.waitForURL(/\/danbooru\/pools(\?|$)/);
  assert.equal(new URL(page.url()).pathname, "/danbooru/pools");
  step("Escape closes the Post back to the Pools list");

  // Notes, zoom and the toolbar on a post with translation notes ---------------------------------------------
  await go(`/danbooru/posts/${NOTED}`);
  const boxes = page.getByTestId("note-box");

  await boxes.first().waitFor();
  assert.equal(await boxes.count(), 2, "the inactive note is not drawn");
  assert.equal(
    await boxes.first().evaluate((box) => box.parentElement.style.left),
    "10%",
    "a note sits at its percent position (248 of 2480 px)"
  );
  await page.getByRole("button", { name: "Notes 2" }).waitFor();
  await boxes.first().hover();
  const popup = page.getByTestId("note-popup");

  await popup.waitFor();
  assert.equal((await popup.textContent()).replace(/\s+/g, " ").trim(), "Hello there");
  await page.mouse.move(5, 5);
  await popup.waitFor({ state: "detached" });
  await boxes.nth(1).click();
  assert.equal(await page.locator('[data-testid="note-popup"] img, [data-testid="note-popup"] script').count(), 0);
  await shot("notes");
  step("notes are boxes at percent positions; hover and click open a popup that shows text only");

  await page.keyboard.press("n");
  await boxes.first().waitFor({ state: "detached" });
  assert.equal(await page.getByRole("button", { name: "Notes 2" }).getAttribute("aria-pressed"), "false");
  await page.keyboard.press("n");
  await boxes.first().waitFor();
  step("N toggles the notes");

  const stage = page.getByTestId("zoom-stage");
  const box = await stage.boundingBox();

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -600);
  await page.waitForFunction(() => Number(document.querySelector('[data-testid="zoom-stage"]').dataset.scale) > 1.5);
  await shot("zoomed");
  await stage.dblclick({ position: { x: box.width / 2, y: box.height / 2 } });
  assert.equal(await stage.getAttribute("data-scale"), "1.00", "a double click while zoomed goes back to fit");
  await stage.dblclick({ position: { x: box.width / 2, y: box.height / 2 } });
  assert.ok(Number(await stage.getAttribute("data-scale")) > 1.5, "a double click at fit goes to 100%");
  await stage.dblclick({ position: { x: box.width / 2, y: box.height / 2 } });
  step("the wheel zooms and a double click toggles fit and 100%");

  assert.match(
    await page.getByRole("link", { name: "Download original" }).getAttribute("href"),
    /\/posts\/danbooru%3A12607104\/download$/
  );
  step("download is a link to the API's download route");

  await page.getByRole("button", { name: "Reverse image search" }).click();
  const reverse = page.getByTestId("reverse-panel");

  await reverse.getByRole("link").first().waitFor();
  assert.ok((await reverse.textContent()).includes("92%"), "a match row shows its similarity");
  assert.ok((await reverse.textContent()).includes("#12606686"), "a match row shows the id");
  await shot("reverse");
  await page.getByRole("button", { name: "Reverse image search" }).click();
  await reverse.waitFor({ state: "detached" });
  step("reverse image search toggles a panel of matches");

  await page.getByTestId("similar-grid").getByRole("link").first().waitFor();
  await page.getByTestId("more-grid").getByRole("link").first().waitFor();
  const before = page.url();

  await page.getByTestId("similar-grid").getByRole("link").first().click();
  await page.waitForFunction((was) => location.href !== was, before);
  await page.getByTestId("zoom-stage").waitFor();
  await shot("similar");
  step("similar and more-from grids open another post");

  await page.getByRole("button", { name: "Keyboard shortcuts" }).count();
  await page.keyboard.press("Shift+?");
  const sheet = page.getByTestId("shortcuts-sheet");

  await sheet.waitFor();
  assert.ok((await sheet.textContent()).includes("Show or hide translation notes"));
  await page.waitForTimeout(300);
  await shot("shortcuts");
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  await page.getByTestId("zoom-stage").waitFor();
  step("? opens the shortcuts sheet over the detail view and Escape closes only the sheet");

  // Hover peek, neighbors by keyboard, the morph and Back from the grid ---------------------------------------
  await go("/danbooru");
  const tiles = page.locator('[role="listitem"] a');

  await tiles.first().waitFor();
  await page.waitForFunction(() => [...document.images].every((image) => image.complete && image.naturalWidth > 0));
  await page.getByTestId("position-pill").waitFor();
  await tiles.first().hover();
  await page.waitForTimeout(150);
  assert.equal(await page.getByTestId("hover-peek").count(), 0, "no card before the pointer has rested");
  const peek = page.getByTestId("hover-peek");

  await peek.waitFor();
  const peekBox = await peek.boundingBox();
  const tileBox = await tiles.first().boundingBox();

  assert.ok(Math.abs(peekBox.width - 380) < 2, `the card is 380 px wide, was ${peekBox.width}`);
  assert.ok(peekBox.x >= tileBox.x + tileBox.width, "the card sits beside the tile");
  await shot("peek");
  await page.mouse.move(2, 400);
  await peek.waitFor({ state: "detached" });
  step("hover peek shows a 380 px card beside the tile after a rest, and goes when the pointer leaves");

  const scrollBefore = await page.evaluate(() => window.scrollY);
  const firstHref = await tiles.first().getAttribute("href");

  await tiles.first().click();
  await page.waitForURL(/\/posts\//);
  await page.locator("[data-post-detail]").waitFor();
  assert.ok((await page.evaluate(() => window.viewTransitionsStarted)) >= 1, "opening ran a view transition");
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction((was) => location.pathname + location.search !== was, firstHref);
  assert.notEqual(new URL(page.url()).pathname, new URL(firstHref, baseUrl).pathname);
  await page.waitForFunction(() => document.querySelector('[aria-label="Previous post"]')?.getAttribute("aria-disabled") === "false");
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction((was) => location.pathname === new URL(was, location.origin).pathname, firstHref);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(new URL(page.url()).pathname, "/danbooru", "Escape after moving between posts closes straight to the grid");
  assert.ok((await page.evaluate(() => window.viewTransitionsStarted)) >= 2, "closing ran a view transition");
  assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore) <= 2);
  step("arrows move between neighbors, Escape closes to the grid, both directions morph");

  await tiles.first().click();
  await page.locator("[data-post-detail]").waitFor();
  await page.goBack();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(new URL(page.url()).pathname, "/danbooru");
  await page.goForward();
  await page.locator("[data-post-detail]").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  step("the morph does not break browser Back and Forward");

  // Open, close, Back and open again at several speeds: each new transition supersedes the one running.
  const problemsBefore = browser.problems().length;
  const transitionsBeforeBurst = await page.evaluate(() => window.viewTransitionsStarted);

  await page.evaluate(burst, [0, 20, 60, 120, 300]);
  await page.waitForTimeout(600);
  assert.ok(
    (await page.evaluate(() => window.viewTransitionsStarted)) > transitionsBeforeBurst + 5,
    "the burst started several view transitions"
  );
  await tiles.first().waitFor();

  if (await page.locator("[data-post-detail]").count()) {
    await page.keyboard.press("Escape");
  }

  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(new URL(page.url()).pathname, "/danbooru", "the burst ended on the grid, not in a broken half-state");
  assert.equal(
    await page.evaluate(() => document.querySelectorAll("[style*='view-transition-name']").length),
    0,
    "no inline view-transition-name is left on an element"
  );
  assert.deepEqual(browser.problems().slice(problemsBefore), [], "rapid open, close and Back raised no error");
  step("rapid open, close, Back and open again raise no console error or uncaught rejection");

  await page.keyboard.press("Control+\\");
  await page.waitForFunction(() => document.querySelector('aside[aria-label="Sidebar"], [aria-label="Sidebar"]') === null);
  await page.keyboard.press("Control+\\");
  step("Ctrl+backslash toggles the sidebar");

  await page.emulateMedia({ reducedMotion: "reduce" });
  const transitionsBefore = await page.evaluate(() => window.viewTransitionsStarted);

  await tiles.first().click();
  await page.locator("[data-post-detail]").waitFor();
  assert.equal(await page.evaluate(() => window.viewTransitionsStarted), transitionsBefore, "reduced motion skips the morph");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  step("with reduced motion the view opens without a transition");

  // A gif tile moves on hover only when the Preference is on ---------------------------------------------------
  await go("/danbooru?q=gifdemo");
  const gif = page.locator('[role="listitem"] a').first();
  const gifSrc = () => gif.locator("picture > img").evaluate((image) => image.currentSrc);

  await gif.waitFor();
  const still = await gifSrc();

  await gif.hover();
  await page.waitForTimeout(400);
  assert.equal(await gifSrc(), still, "off by default: hovering a gif tile changes nothing");
  await page.evaluate(() =>
    localStorage.setItem(
      "unibooru:preferences",
      JSON.stringify({ owner: "anonymous", preferences: { animateGifsOnHover: true, hoverPeek: false } })
    )
  );
  await go("/danbooru?q=gifdemo");
  await gif.waitFor();
  await page.mouse.move(2, 400);
  const stillAgain = await gifSrc();

  await gif.hover();
  await page.waitForFunction(
    (was) => document.querySelector('[role="listitem"] a picture > img')?.currentSrc !== was,
    stillAgain
  );
  await shot("gif-hover");
  await page.mouse.move(2, 400);
  await page.waitForFunction(
    (was) => document.querySelector('[role="listitem"] a picture > img')?.currentSrc === was,
    stillAgain
  );
  await page.evaluate(() => localStorage.removeItem("unibooru:preferences"));
  step("the animate-gifs-on-hover Preference swaps a gif tile to its moving rendition while hovered");
} finally {
  await browser.close();
}
