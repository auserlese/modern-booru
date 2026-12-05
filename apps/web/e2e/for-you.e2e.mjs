// The For You tab against the running stack on the fake Danbooru: a visitor is asked to log in, a new Account is asked
// to teach it, five Favorites later it suggests Posts it was not shown, each with the tags that put it there, and a
// thumbs-down takes the tile away.
//
//   pnpm e2e for-you
//   E2E_BASE_URL=http://localhost:5173 E2E_SHOTS=/some/dir node e2e/for-you.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { launchGuarded } from "./browser.mjs";

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const mailpit = process.env.MAILPIT_URL ?? "http://localhost:8025";
const shots = process.env.E2E_SHOTS;
const fake = process.env.E2E_FAKE_DANBOORU ?? "http://127.0.0.1:8897";
const run = Date.now().toString(36);
const PASSWORD = "correct horse battery";
const person = { username: `e2e_fy_${run}`, email: `e2e_fy_${run}@example.test` };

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
const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
const page = await ctx.newPage();

const shot = async (name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `for-you-${name}.png`) });
  }
};

async function go(url) {
  await page.goto(url);
}

async function mailLink(to, subject) {
  const deadline = Date.now() + 15_000;

  while (Date.now() < deadline) {
    const search = await (
      await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${to} subject:"${subject}"`)}`)
    ).json();
    const [latest] = search.messages ?? [];

    if (latest) {
      const message = await (await fetch(`${mailpit}/api/v1/message/${latest.ID}`)).json();

      return /https?:\/\/\S+/.exec(message.Text)?.[0];
    }

    await new Promise((done) => setTimeout(done, 250));
  }

  throw new Error(`No "${subject}" mail reached ${to}`);
}

const tiles = () => page.locator('main [role="list"] a[href*="/posts/"]');

try {
  await go(`${baseUrl}/danbooru/for-you`);
  await page.getByText("Log in for your own feed", { exact: true }).waitFor();
  step("a visitor is asked to log in");

  await go(`${baseUrl}/register`);
  await page.getByLabel("Username", { exact: true }).fill(person.username);
  await page.getByLabel("Email", { exact: true }).fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Create account" }).last().click();
  await page.waitForURL(/\/verify\?email=/);
  await go(await mailLink(person.email, "Verify your Unibooru email"));
  await page.waitForURL(/\/verified/);

  await go(`${baseUrl}/danbooru/for-you`);
  await page.getByText("Teach it what you like", { exact: true }).waitFor();
  await shot("cold");
  step("a new Account is asked to teach the feed first");

  const liked = await page.evaluate(async () => {
    const list = await (await fetch("/api/posts?q=scenery&limit=30")).json();
    const ids = list.items.slice(0, 5).map((post) => post.id);

    for (const id of ids) {
      const response = await fetch(`/api/collections/favorites/items/${id}`, { method: "PUT" });

      if (!response.ok) {
        throw new Error(`favorite ${id}: ${response.status}`);
      }
    }

    return ids;
  });

  assert.equal(liked.length, 5);

  const firstAsk = page.waitForRequest((request) => request.url().includes("/api/for-you"));

  await go(`${baseUrl}/danbooru/for-you`);
  assert.match((await firstAsk).url(), /[?&]limit=30(&|$)/, "For You asks for as many Posts per request as Browse");
  await tiles().first().waitFor();
  const shown = await tiles().evaluateAll((links) => links.map((link) => link.getAttribute("href")));

  for (const id of liked) {
    // The tile's address carries the Source's own id, so compare on that half of the composite id.
    const native = id.slice(id.indexOf(":") + 1);

    assert.equal(
      shown.some((href) => href?.endsWith(`/posts/${native}`)),
      false,
      `${id} was favorited and must not come back`
    );
  }

  await page.getByTestId("taste").waitFor();
  await page.locator('[title^="Because you like"]').first().waitFor({ state: "attached" });
  await shot("feed");
  step(`five Favorites later the feed suggests ${shown.length} Posts it was not shown, with the tags behind each`);

  const before = await tiles().count();

  await tiles().first().hover();
  const voted = page.waitForRequest((request) => request.method() === "PUT" && request.url().includes("/vote"));

  await page.getByRole("button", { name: "Dislike" }).first().click();
  await page.getByRole("menuitem", { name: /Not my taste/ }).waitFor();
  await shot("dislike-menu");
  await page.getByRole("menuitem", { name: /Low quality/ }).click();
  assert.deepEqual(JSON.parse((await voted).postData() ?? "{}"), { value: -1, reason: "quality" });
  await page.waitForFunction((count) => document.querySelectorAll('main [role="list"] a[href*="/posts/"]').length < count, before);
  step("one dislike button asks why, sends the reason, and takes the tile out of the feed");

  await page.getByRole("button", { name: "Refresh" }).click();
  await tiles().first().waitFor();
  step("Refresh asks the Source again");

  // A Post opens over the feed it came from, and closing it comes back there.
  const openedHref = await tiles().first().getAttribute("href");

  assert.match(
    openedHref ?? "",
    /^\/danbooru\/for-you\/posts\/\d+$/,
    "a For You tile links to the feed's own detail route, with the native id"
  );
  await tiles().first().click();
  await page.waitForURL(/\/danbooru\/for-you\/posts\/\d+$/);
  await page.locator("[data-post-detail]").waitFor();
  assert.equal(new URL(page.url()).pathname, openedHref);
  await page.keyboard.press("Escape");
  await page.locator("[data-post-detail]").waitFor({ state: "detached" });
  assert.equal(new URL(page.url()).pathname, "/danbooru/for-you", "closing returns to the feed");
  await tiles().first().waitFor();
  step("a Post opened from For You sits at the feed's address over it, and closing it returns to the feed");

  await page.getByRole("button", { name: /^Browse from/ }).click();
  await page.getByRole("menuitem", { name: /Gelbooru/ }).click();
  await page.waitForURL(/\/gelbooru\/for-you/);
  step("changing Source in the top bar stays on For You");

  // An endless feed: a tag with far more Posts than one request holds keeps loading as the page is scrolled.
  const endless = `e2e_endless_${run}`;

  for (let index = 0; index < 140; index += 1) {
    await fetch(`${fake}/__fake/add-post?tags=${endless}`);
  }

  const picked = await page.evaluate(async (tag) => {
    const list = await (await fetch(`/api/posts?q=${tag}&limit=100`)).json();
    const ids = list.items.slice(0, 6).map((post) => post.id);

    for (const id of ids) {
      await fetch(`/api/collections/favorites/items/${id}`, { method: "PUT" });
    }

    return ids.length;
  }, endless);

  assert.equal(picked, 6);

  const cursorAsks = [];

  page.on("request", (request) => {
    if (request.url().includes("/api/for-you") && /[?&]cursor=/.test(request.url())) {
      cursorAsks.push(request.url());
    }
  });
  await go(`${baseUrl}/danbooru/for-you?q=`);
  await tiles().first().waitFor();

  const deadline = Date.now() + 60_000;
  let count = await tiles().count();

  while (Date.now() < deadline && cursorAsks.length < 2) {
    await page.mouse.wheel(0, 6000);
    await page.waitForTimeout(400);
    count = Math.max(count, await tiles().count());
  }

  assert.equal(cursorAsks.length >= 2, true, "scrolling to the end asked for more twice");
  step("scrolling to the end of the feed keeps loading more");
} finally {
  await browser.close();
}
