// Personal data against the running stack: what a visitor keeps in the browser and is offered at the first
// login (import dialog), then for an Account favorites from the grid, a Collection made and filled from the
// detail view, the Collections pages, the Blacklist (blur, then hide, with the hidden count), and a saved search.
//
//   pnpm --filter @unibooru/web e2e:personal        (stack on the fake Danbooru; see README, "Developing without Danbooru")
//   E2E_BASE_URL=http://localhost:5173 MAILPIT_URL=http://localhost:8025 E2E_SHOTS=/some/dir node e2e/personal.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { launchGuarded } from "./browser.mjs";

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const mailpit = process.env.MAILPIT_URL ?? "http://localhost:8025";
const shots = process.env.E2E_SHOTS;

if (shots) {
  mkdirSync(shots, { recursive: true });
}

const browser = await launchGuarded({
  allow: [
    {
      match: /status of 500 .* from \S*\/api\/collections\/\S+\/items\//,
      reason: "the script makes the collection save fail with a stubbed 500 to see the toast and rollback",
    },
  ],
});
const step = (message) => process.stdout.write(`ok  ${message}\n`);
const run = Date.now().toString(36);
const PASSWORD = "correct horse battery";
const person = { username: `e2e_pers_${run}`, email: `e2e_pers_${run}@example.test` };

const shot = async (page, name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `${name}.png`) });
  }
};

async function go(page, url) {
  await page.goto(url);
}

async function mailLink(to, subject) {
  const deadline = Date.now() + 15_000;

  while (Date.now() < deadline) {
    const search = await (
      await fetch(
        `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${to} subject:"${subject}"`)}`
      )
    ).json();
    const [latest] = search.messages ?? [];

    if (latest) {
      const message = await (await fetch(`${mailpit}/api/v1/message/${latest.ID}`)).json();
      const link = /https?:\/\/\S+/.exec(message.Text)?.[0];

      assert.ok(link, `a link in the "${subject}" mail to ${to}`);

      return link;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`No "${subject}" mail reached ${to}`);
}

const tiles = (page) => page.locator('[role="listitem"] a[href*="/posts/"]');
const covers = (page) => page.getByTestId("blur-cover");
const hearts = (page, pressed) =>
  page.locator(`button[aria-label="Remove from favorites"][aria-pressed="${pressed}"]`);

const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const page = await ctx.newPage();

try {
  // A visitor keeps hearts and a Blacklist entry in this browser -------------------------------------------
  await go(page, `${baseUrl}/danbooru`);
  await tiles(page).first().waitFor();
  await page.getByRole("button", { name: "Add to favorites" }).first().click();
  await page
    .getByRole("button", { name: "Remove from favorites" })
    .first()
    .waitFor({ state: "attached" });
  assert.equal(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("unibooru:favorites") ?? "[]").length
    ),
    1
  );
  await page.evaluate(() =>
    localStorage.setItem("unibooru:blacklist", JSON.stringify([{ term: "black_cat", source: "danbooru" }]))
  );
  await page.reload();
  await covers(page).first().waitFor();
  assert.ok((await covers(page).count()) > 0, "a visitor's Blacklist blurs matching tiles");
  await shot(page, "personal-visitor-blur");
  step("a visitor hearts a post and blacklists a tag, both kept in this browser");

  // Sign up in the same browser: the import is offered once -------------------------------------------------
  await go(page, `${baseUrl}/register`);
  await page.getByLabel("Username", { exact: true }).fill(person.username);
  await page.getByLabel("Email", { exact: true }).fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Create account" }).last().click();
  await page.waitForURL(/\/verify\?email=/);
  await go(page, await mailLink(person.email, "Verify your Unibooru email"));
  await page.waitForURL(/\/verified/);

  const dialog = page.getByTestId("import-dialog");

  await dialog.waitFor();
  assert.match((await dialog.textContent()) ?? "", /favorites \(1\) and blacklist entries \(1\)/);
  await shot(page, "personal-import-dialog");
  await dialog.getByRole("button", { name: "Import" }).click();
  await dialog.getByText("Imported 2 of 2.").waitFor();
  await shot(page, "personal-import-done");
  await dialog.getByRole("button", { name: "Close" }).click();
  await dialog.waitFor({ state: "detached" });
  await page.getByRole("link", { name: "Start browsing" }).click();
  await page.waitForURL(/\/danbooru$/);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("unibooru:favorites")),
    null,
    "the local copy is removed once imported"
  );
  await page.reload();
  await tiles(page).first().waitFor();
  assert.equal(await dialog.count(), 0, "the offer is made once");
  step(
    "the import dialog offers the local data once, imports on confirm and clears the local copy"
  );

  // Favorites from the grid -----------------------------------------------------------------------------------
  await hearts(page, "true").first().waitFor({ state: "attached" });
  assert.equal(await hearts(page, "true").count(), 1, "the imported favorite shows as hearted");
  await page.getByRole("button", { name: "Add to favorites" }).nth(1).click();
  await page.waitForFunction(
    () => document.querySelectorAll('button[aria-label="Remove from favorites"]').length === 2
  );
  step("the quick heart on a grid tile favorites it at once");

  await page.route("**/api/collections/*/items/*", (route) =>
    route.request().method() === "PUT" ? route.fulfill({ status: 500, body: "{}" }) : route.continue()
  );
  await page.getByRole("button", { name: "Add to favorites" }).first().click();
  await page.getByText("Could not update your favorites.").waitFor();
  assert.equal(await hearts(page, "true").count(), 2, "a failed favorite leaves the hearts as they were");
  await page.unroute("**/api/collections/*/items/*");
  step("a failed favorite shows a toast");

  // A Collection made and filled from the detail view -----------------------------------------------------
  const noCover = page.locator(
    '[role="listitem"]:not(:has([data-testid="blur-cover"])) a[href*="/posts/"]'
  );

  await noCover.nth(3).click();
  await page.getByLabel("New collection name").fill("Reading list");
  await page.getByRole("button", { name: "Create and add" }).click();
  const box = page.getByRole("checkbox", { name: "Reading list" });

  await box.waitFor();
  await page.waitForFunction(
    () => document.querySelector('[role="checkbox"][aria-checked="true"]') !== null
  );
  await shot(page, "personal-detail-picker");
  await page.keyboard.press("Escape");
  step("a Collection is created from the detail view and the Post added to it");

  await page.getByRole("button", { name: /^Account menu/ }).click();
  await page.getByRole("menuitem", { name: "Collections" }).click();
  await page.getByRole("heading", { name: "Collections" }).waitFor();
  await page.getByRole("link", { name: /Reading list/ }).waitFor();
  assert.match(
    (await page.getByRole("link", { name: /Favorites/ }).textContent()) ?? "",
    /2 posts/
  );
  assert.match(
    (await page.getByRole("link", { name: /Reading list/ }).textContent()) ?? "",
    /1 post(?!s)/
  );
  await shot(page, "personal-collections");
  await page.getByRole("link", { name: /Reading list/ }).click();
  await page.getByRole("heading", { name: "Reading list" }).waitFor();
  const collectionTile = page.locator('a[href^="/collections/"][href*="/posts/"]').first();

  await collectionTile.waitFor();
  assert.match(
    (await collectionTile.getAttribute("href")) ?? "",
    /^\/collections\/[^/]+\/posts\/danbooru\/\d+$/,
    "a Collection tile links to the Post's native id under the Collection"
  );
  await shot(page, "personal-collection");
  await collectionTile.click();
  await page.waitForURL(/\/collections\/[^/]+\/posts\/danbooru\/\d+$/);
  await page.locator("[data-post-detail]").waitFor();
  assert.equal(await page.getByTestId("position-pill").count(), 0, "the browse grid is not rendered under it");
  await page.keyboard.press("Escape");
  await page.locator("[data-post-detail]").waitFor({ state: "detached" });
  await page.waitForURL(/\/collections\/[^/]+$/);
  step(
    "the Collections page lists Favorites and the new Collection with counts; the Collection page shows its post"
  );

  // Select mode: move the picked post to a new Collection, which makes it on the way -------------------------
  await page.getByRole("button", { name: "Select" }).click();
  await page.locator('a[role="checkbox"]').first().click();
  await page.getByRole("button", { name: "Move to" }).click();
  await page.getByLabel("New collection name").fill("Archive");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByText("Moved 1 post to Archive").waitFor();
  await page.getByText("Nothing here yet").waitFor();
  step("select mode moves a post into a Collection made from the move list, leaving this one empty");

  // The Blacklist: blur, then hide ---------------------------------------------------------------------------
  await go(page, `${baseUrl}/danbooru`);
  await tiles(page).first().waitFor();
  const railChips = page.getByTestId("blacklist-chips");

  await railChips.getByText("black_cat").waitFor();
  await covers(page).first().waitFor();
  const blurred = await covers(page).count();

  assert.ok(blurred > 0, "the imported entry blurs matching tiles for the Account");
  await covers(page).first().getByRole("button", { name: "Show anyway" }).click();
  assert.equal(await covers(page).count(), blurred - 1, "Show anyway reveals one tile");
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Hide", exact: true }).click();
  await page.waitForResponse(
    (response) =>
      response.request().method() === "PUT" &&
      new URL(response.url()).pathname === "/api/preferences"
  );
  await page.goBack();
  await page.getByTestId("hidden-count").waitFor();
  assert.equal(await covers(page).count(), 0, "hide removes the tiles instead of blurring");
  assert.match((await page.getByTestId("hidden-count").textContent()) ?? "", /\d+ hidden/);
  await shot(page, "personal-blacklist-hide");
  step(
    "blacklist blur shows a cover with reveal, hide drops the tiles and says how many were hidden"
  );

  await page.getByRole("button", { name: "Remove black_cat from the blacklist" }).click();
  await page.getByTestId("hidden-count").waitFor({ state: "detached" });
  step("removing the entry brings the posts back");

  // A saved search --------------------------------------------------------------------------------------------
  await go(page, `${baseUrl}/danbooru?q=scenery`);
  await tiles(page).first().waitFor();
  await page.getByRole("button", { name: "Save current search" }).click();
  await page.getByLabel("Name for this search").fill("Scenery");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByTestId("saved-searches").getByRole("link", { name: "Scenery" }).waitFor();
  await go(page, `${baseUrl}/danbooru`);
  await page.getByTestId("saved-searches").getByRole("link", { name: "Scenery" }).click();
  await page.waitForURL(/\?q=scenery/);
  await tiles(page).first().waitFor();
  await page.getByText("Loading posts").waitFor({ state: "hidden" });
  await shot(page, "personal-saved-search");
  step("a saved search is listed after a reload and opens its search");
} catch (error) {
  await shot(page, "personal-failure");
  throw error;
} finally {
  await browser.close();
}
