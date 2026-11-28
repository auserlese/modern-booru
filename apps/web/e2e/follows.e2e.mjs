// Follows and the Following tab against the running stack on the fake Danbooru: a visitor sees Follow disabled with
// a reason, an Account follows a tag, the first poll is the baseline (nothing new), Posts the fake gets afterwards
// raise the nav badge, the Following tab marks them new, opening one marks it seen, and unfollowing empties it.
//
//   pnpm e2e follows
//   E2E_BASE_URL=http://localhost:5173 E2E_FAKE_DANBOORU=http://127.0.0.1:8897 E2E_SHOTS=/some/dir node e2e/follows.e2e.mjs
//
// Needs the API started with FOLLOW_TEST_ENDPOINT=true (pnpm e2e does that); the poll is triggered through it
// instead of waiting for an interval.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { launchGuarded } from "./browser.mjs";

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const mailpit = process.env.MAILPIT_URL ?? "http://localhost:8025";
const fake = process.env.E2E_FAKE_DANBOORU ?? "http://127.0.0.1:8897";
const shots = process.env.E2E_SHOTS;
const run = Date.now().toString(36);
const PASSWORD = "correct horse battery";
const person = { username: `e2e_fo_${run}`, email: `e2e_fo_${run}@example.test` };
const TAG = `e2e_follow_${run}`;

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
    await page.screenshot({ path: join(shots, `follows-${name}.png`) });
  }
};

const addPost = async () => (await fetch(`${fake}/__fake/add-post?tags=${TAG}`)).json();
const poll = async () => (await fetch(`${baseUrl}/api/test/follows/poll`, { method: "POST" })).json();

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

const feedTiles = () => page.locator('[data-testid="feed"] a[href*="/posts/"]');
const newBadges = () => page.locator('[data-testid="feed"] [data-testid="new-badge"]');
const navBadge = () => page.getByTestId("following-badge");

try {
  // Two Posts exist before anyone follows: they are the baseline ---------------------------------------------
  await addPost();
  await addPost();

  // A visitor can see Follow but not use it ---------------------------------------------------------------
  await go(`${baseUrl}/danbooru?q=${TAG}`);

  const visitorButton = page.getByRole("button", { name: `Follow the tag ${TAG}` });

  await visitorButton.waitFor();
  assert.equal(await visitorButton.isDisabled(), true);
  assert.match((await visitorButton.locator("..").getAttribute("title")) ?? "", /Log in to follow/);
  await go(`${baseUrl}/following`);
  await page.getByText("Log in to follow", { exact: true }).waitFor();
  await shot("visitor");
  step("a visitor sees Follow disabled with the reason, and the Following tab asks to log in");

  // An Account ----------------------------------------------------------------------------------------------
  await go(`${baseUrl}/register`);
  await page.getByLabel("Username", { exact: true }).fill(person.username);
  await page.getByLabel("Email", { exact: true }).fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Create account" }).last().click();
  await page.waitForURL(/\/verify\?email=/);
  await go(await mailLink(person.email, "Verify your Nocturne email"));
  await page.waitForURL(/\/verified/);

  await go(`${baseUrl}/following`);
  await page.getByText("You are not following anything").waitFor();
  await shot("none");
  step("with no follows the Following tab says so");

  await go(`${baseUrl}/danbooru?q=${TAG}`);
  await page.getByRole("button", { name: `Follow the tag ${TAG}` }).click();
  await page.getByRole("button", { name: `Stop following ${TAG}` }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: `Stop following ${TAG}` }).textContent(),
    "✓ Following"
  );
  await shot("followed");
  step("Follow on a tag search turns into Following");

  assert.equal((await poll()).polled >= 1, true, "the poll read the followed search");
  await go(`${baseUrl}/following`);
  await feedTiles().first().waitFor();
  assert.equal(await feedTiles().count(), 2);
  assert.equal(await newBadges().count(), 0, "the baseline is not new");
  assert.equal(await navBadge().count(), 0);
  await shot("baseline");
  step("the first poll is the baseline: two Posts in the feed, none new, no badge");

  // New Posts raise the badge --------------------------------------------------------------------------------
  await addPost();
  await addPost();
  await poll();
  await go(`${baseUrl}/danbooru`);
  await navBadge().waitFor();
  assert.equal((await navBadge().textContent())?.trim().startsWith("2"), true);
  await shot("badge");
  step("two newer Posts raise the nav badge to 2");

  await page.getByRole("link", { name: /^Following/ }).click();
  await page.waitForURL(/\/following$/);
  await feedTiles().nth(3).waitFor();
  assert.equal(await feedTiles().count(), 4);
  assert.equal(await newBadges().count(), 2);
  assert.match((await page.getByTestId("following-count").textContent()) ?? "", /2 new/);
  await shot("feed-new");
  step("the Following tab marks exactly the two new Posts and counts them in its head");

  // Opening a Post marks it seen -----------------------------------------------------------------------------
  const openingHref = await feedTiles().first().getAttribute("href");

  assert.match(
    openingHref ?? "",
    /^\/following\/[^/]+\/posts\/\d+$/,
    "a feed tile links to Following's own detail route, with the native id"
  );
  await feedTiles().first().click();
  await page.waitForURL(/\/following\/[^/]+\/posts\/\d+$/);
  assert.equal(new URL(page.url()).pathname, openingHref);
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(new URL(page.url()).pathname, "/following", "closing returns to the feed");
  await go(`${baseUrl}/following`);
  await feedTiles().first().waitFor();
  assert.equal(await newBadges().count(), 1);
  assert.equal((await navBadge().textContent())?.trim().startsWith("1"), true);
  await shot("one-seen");
  step("opening a new Post marks it seen: one new badge left, nav badge 1");

  // Manage and unfollow --------------------------------------------------------------------------------------
  await page.getByRole("button", { name: "Manage follows" }).click();

  const list = page.getByTestId("follow-list");

  await list.getByText(TAG).waitFor();
  assert.match((await list.textContent()) ?? "", /Up to date/);
  await shot("manage");
  await list.getByRole("button", { name: `Unfollow ${TAG}` }).click();
  await page.getByText("You are not following anything").waitFor();
  await shot("unfollowed");
  step("the follow list shows the state and unfollowing empties the tab");

  await go(`${baseUrl}/danbooru?q=${TAG}`);
  await page.getByRole("button", { name: `Follow the tag ${TAG}` }).waitFor();
  assert.equal(await navBadge().count(), 0);
  step("the button is back to Follow and the badge is gone");

  process.stdout.write("\nfollows e2e passed\n");
} catch (error) {
  await shot("failure");
  throw error;
} finally {
  await browser.close();
}
