// Write-back against the running stack on the fake Danbooru and the fake Gelbooru: a favorite made while
// disconnected stays local ("needs key") and syncs once a saved key is added (pending, then synced), a vote that
// the Source keeps refusing shows failed and syncs after Retry, vote toggling, a comment sent straight to the
// Source, Forget, and a Source with no write path (disabled controls with a tooltip, never hidden).
//
//   pnpm e2e writeback
//   E2E_BASE_URL=http://localhost:5173 E2E_FAKE_DANBOORU=http://127.0.0.1:8897 E2E_SHOTS=/some/dir node e2e/writeback.e2e.mjs
//
// Needs the API started with a CREDENTIAL_MASTER_KEY and a short WRITEBACK_BACKOFF_MS (pnpm e2e does both).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { launchGuarded } from "./browser.mjs";

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const mailpit = process.env.MAILPIT_URL ?? "http://localhost:8025";
const fake = process.env.E2E_FAKE_DANBOORU ?? "http://127.0.0.1:8897";
const shots = process.env.E2E_SHOTS;
const KEY = { user: "e2e-user", key: "e2e-danbooru-key" };
const GELBOORU = { user: "4242", key: "e2e-test-key" };
const run = Date.now().toString(36);
const PASSWORD = "correct horse battery";
const person = { username: `e2e_wb_${run}`, email: `e2e_wb_${run}@example.test` };

if (shots) {
  mkdirSync(shots, { recursive: true });
}

const browser = await launchGuarded({
  allow: [
    {
      match: /status of 422 .* from \S*\/api\/posts\/\S+\/comments/,
      reason: "the script posts a comment the Source refuses (spam) to see the refusal on the form",
    },
  ],
});
const step = (message) => process.stdout.write(`ok  ${message}\n`);
const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
const page = await ctx.newPage();

const shot = async (name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `writeback-${name}.png`) });
  }
};

const state = async () => (await fetch(`${fake}/__fake/state`)).json();
const control = (path) => fetch(`${fake}/__fake/${path}`);

async function until(check, label, ms = 10_000) {
  const deadline = Date.now() + ms;

  while (Date.now() < deadline) {
    // eslint-disable-next-line no-await-in-loop
    if (await check()) {
      return;
    }

    // eslint-disable-next-line no-await-in-loop
    await new Promise((done) => setTimeout(done, 100));
  }

  throw new Error(`timed out: ${label}`);
}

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

const tiles = () => page.locator('[role="listitem"] a[href*="/posts/"]');
const detail = () => page.getByRole("dialog");
const marker = (label) => detail().getByRole("status", { name: new RegExp(`^${label}: `) });

async function openFirstPost() {
  await tiles().first().click();
  await detail().waitFor();
  await detail().getByRole("heading", { name: "Comments" }).waitFor();
  // The address ends in the Source's own id (the app's composite id never reaches the URL).
  const id = decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1) ?? "");

  return id;
}

async function closeDetail() {
  await page.keyboard.press("Escape");
  await detail().waitFor({ state: "detached" });
}

async function leaveSettings(pages = 1) {
  for (let hop = 0; hop < pages; hop += 1) {
    await page.goBack();
  }

  await page.waitForURL((url) => !url.pathname.startsWith("/settings"));
}

async function openSources() {
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("link", { name: "Sources and API keys" }).click();
}

try {
  await control("reset-writes");

  // An Account --------------------------------------------------------------------------------------------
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
  await go(`${baseUrl}/danbooru`);
  await tiles().first().waitFor();

  // Disconnected: the favorite is kept here and says it needs a key ----------------------------------------
  const postId = await openFirstPost();
  const nativeId = Number(postId);

  await detail().getByRole("button", { name: "Add to favorites" }).click();
  await detail().getByRole("button", { name: "Remove from favorites" }).waitFor();

  const needsKey = marker("Favorite");

  await needsKey.waitFor();
  assert.match((await needsKey.getAttribute("title")) ?? "", /Add your Danbooru key/);
  assert.deepEqual((await state()).favorites, [], "nothing was sent without a key");
  await shot("needs-key");
  step("a favorite while disconnected stays local and shows Not synced with the reason");

  await closeDetail();

  // A saved key releases it: pending (the first push is refused once), then synced -------------------------
  await control("fail-writes?status=503&times=1");
  await openSources();
  await page.getByRole("button", { name: "Add API key: Danbooru" }).click();

  const form = page.getByRole("form", { name: "Add API key: Danbooru" });

  await form.getByLabel("Username").fill(KEY.user);
  await form.getByLabel("API key").fill(KEY.key);
  const remember = form.getByRole("checkbox", { name: "Remember on this account" });

  await remember.waitFor();
  await remember.click();
  assert.match((await form.textContent()) ?? "", /encrypted on the server/);
  await shot("remember-form");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Connected as e2e-user").waitFor();
  assert.match((await page.getByRole("main").textContent()) ?? "", /Saved on your account/);
  await shot("saved-key");
  await leaveSettings(2);
  await until(async () => (await state()).favorites.includes(nativeId), "the favorite reached the Source");

  const pushed = (await state()).writes.find((write) => write.path === "/favorites.json" && write.authorization);

  assert.ok(pushed, "the push was signed with the saved key");
  assert.equal(
    await page.evaluate(() =>
      Object.keys(localStorage)
        .map((name) => localStorage.getItem(name))
        .join("\n")
        .includes("e2e-danbooru-key")
    ),
    false,
    "the browser never keeps the key"
  );
  step("adding a saved key syncs the waiting favorite (refused once, retried, then landed)");

  await tiles().first().click();
  await detail().waitFor();
  await marker("Favorite").waitFor({ state: "detached" });
  await shot("synced");
  step("the marker is gone once the Source has it");

  // A vote the Source keeps refusing: failed, then Retry ------------------------------------------------------
  await control("fail-writes?status=503&times=99");
  await detail().getByRole("button", { name: "Upvote" }).click();
  await detail().getByRole("button", { name: "Upvote" }).and(page.locator('[aria-pressed="true"]')).waitFor();

  const voteMarker = marker("Vote");

  await voteMarker.waitFor();
  await until(async () => (await voteMarker.getAttribute("title"))?.includes("did not take it"), "the vote to fail", 15_000);
  assert.match((await voteMarker.getAttribute("title")) ?? "", /could not be reached/);
  await shot("failed");
  await control("fail-writes?status=503&times=0");
  await detail().getByRole("button", { name: "Retry" }).click();
  await voteMarker.waitFor({ state: "detached" });
  assert.deepEqual((await state()).votes, { [nativeId]: 1 });
  step("an upstream failure shows failed with a reason, and Retry syncs it");

  // Vote toggling -----------------------------------------------------------------------------------------------
  const up = detail().getByRole("button", { name: "Upvote" });
  const down = detail().getByRole("button", { name: "Downvote" });

  await down.click();
  await until(async () => (await state()).votes[nativeId] === -1, "the downvote to land");
  assert.equal(await down.getAttribute("aria-pressed"), "true");
  assert.equal(await up.getAttribute("aria-pressed"), "false");
  await down.click();
  await until(async () => (await state()).votes[nativeId] === undefined, "the vote to clear");
  assert.equal(await down.getAttribute("aria-pressed"), "false");
  step("voting up, down and clearing is saved here and mirrored on the Source");

  // A comment goes straight to the Source -------------------------------------------------------------------------
  await detail().getByLabel("Leave a comment").fill("A lovely palette.");
  await detail().getByRole("button", { name: "Post comment" }).click();
  await detail().getByText("A lovely palette.").waitFor();
  await detail().getByText(KEY.user, { exact: true }).first().waitFor();
  assert.equal((await state()).comments.at(-1).body, "A lovely palette.");
  await shot("comments");
  await detail().getByLabel("Leave a comment").fill("buy spam now");
  await detail().getByRole("button", { name: "Post comment" }).click();
  await detail().getByRole("alert").getByText(/Danbooru refused it/).waitFor();
  step("a comment is posted with the saved key and a Source refusal is shown on the form");

  await closeDetail();

  // Forget ---------------------------------------------------------------------------------------------------------
  await openSources();
  await page.getByRole("button", { name: "Forget key: Danbooru" }).click();
  await page.getByText("Connected as e2e-user").waitFor({ state: "detached" });
  assert.deepEqual(
    (await (await page.request.get(`${baseUrl}/api/sources`)).json()).items.filter((source) => source.credential),
    []
  );
  await leaveSettings(2);
  await tiles().first().click();
  await detail().waitFor();
  await detail().getByText(/Add your Danbooru key under Settings/).first().waitFor();
  assert.equal(await detail().getByLabel("Leave a comment").isDisabled(), true);
  step("Forget removes the saved key, and commenting says a key is needed");
  await closeDetail();

  // A Source with no write path ------------------------------------------------------------------------------------
  await openSources();
  await page.getByRole("button", { name: "Add API key: Gelbooru" }).click();
  const gelForm = page.getByRole("form", { name: "Add API key: Gelbooru" });

  await gelForm.getByLabel("User ID").fill(GELBOORU.user);
  await gelForm.getByLabel("API key").fill(GELBOORU.key);
  await gelForm.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Connected as 4242").waitFor();
  await page.getByRole("button", { name: "Browse: Gelbooru" }).click();
  await tiles().first().waitFor();
  await tiles().first().click();
  await detail().waitFor();
  await detail().getByText("Great detail.").waitFor();

  const upvote = detail().getByRole("button", { name: "Upvote" });

  assert.equal(await upvote.isDisabled(), true, "the vote control stays, disabled");
  assert.match((await upvote.locator("..").getAttribute("title")) ?? "", /Gelbooru does not allow this through Unibooru/);
  assert.equal(await detail().getByLabel("Leave a comment").isDisabled(), true);
  assert.match((await detail().locator('span[title*="does not take comments"]').first().getAttribute("title")) ?? "", /Gelbooru/);
  await detail().getByRole("button", { name: "Add to favorites" }).click();
  await marker("Favorite").waitFor();
  assert.match((await marker("Favorite").getAttribute("title")) ?? "", /Gelbooru does not take this through its API/);
  await shot("unsupported");
  step("a Source without write support keeps its controls, disabled with a tooltip, and says why a favorite stays local");

  process.stdout.write("\nwriteback e2e passed\n");
} catch (error) {
  await shot("failure");
  throw error;
} finally {
  await browser.close();
}
