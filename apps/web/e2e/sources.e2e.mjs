// Source switching and the ephemeral Credential flow against the running stack, with a fake Gelbooru that
// knows one key (user 4242, key e2e-test-key): switch Source, the key-required state, a wrong key, the right
// key, a reload within the TTL, an expired session, removing the key, and that the browser never keeps the key.
//
//   pnpm e2e sources
//   E2E_BASE_URL=http://localhost:5173 E2E_SHOTS=/some/dir node e2e/sources.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { launchGuarded } from "./browser.mjs";

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const shots = process.env.E2E_SHOTS;
const USER = "4242";
const KEY = "e2e-test-key";
const WRONG = "definitely-not-the-key";

if (shots) {
  mkdirSync(shots, { recursive: true });
}

const browser = await launchGuarded({
  allow: [
    {
      match: /status of 428 .* from \S*\/api\/(posts|tags)\S*source=gelbooru/,
      reason: "Gelbooru needs an API key; the 428 is how the app learns to show the key prompt",
    },
    {
      match: /status of 403 .* from \S*\/api\/credentials\/gelbooru/,
      reason: "the script submits a rejected key on purpose",
    },
  ],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
const urls = [];

const brokenImages = [];

page.on("request", (request) => urls.push(request.url()));
page.on("response", (response) => {
  if (response.url().includes("/img/") && response.status() >= 400) {
    brokenImages.push(`${response.status()} ${response.url()}`);
  }
});

const shot = async (name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `sources-${name}.png`) });
  }
};
const step = (message) => process.stdout.write(`ok  ${message}\n`);
const tiles = () => page.locator('[role="listitem"] a');
const switcher = () => page.getByRole("button", { name: /^Browse from:/ });

async function chooseSource(name) {
  await switcher().click();
  await page.getByRole("menuitem", { name: new RegExp(`^\\S?\\s*${name}`) }).click();
}

async function leaveSettings(pages = 1) {
  for (let hop = 0; hop < pages; hop += 1) {
    await page.goBack();
  }

  await page.waitForURL((url) => !url.pathname.startsWith("/settings"));
}

async function openSourcesTab() {
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("link", { name: "Sources and API keys" }).click();
}

async function addKey(key) {
  const form = page.getByRole("form", { name: /Add API key: Gelbooru|Edit key/ });
  await form.getByLabel("User ID").fill(USER);
  await form.getByLabel("API key").fill(key);
  await form.getByRole("button", { name: "Save", exact: true }).click();

  return form;
}

try {
  await page.goto(`${baseUrl}/danbooru`);
  await tiles().first().waitFor();
  assert.match(await switcher().getAttribute("aria-label"), /Danbooru/);

  await switcher().click();
  const menu = page.getByRole("menu");
  await menu.waitFor();

  for (const name of ["Danbooru", "Gelbooru", "e621", "yande.re", "Safebooru", "Konachan"]) {
    assert.ok(await menu.getByText(name, { exact: true }).isVisible(), `${name} is in the switch`);
  }

  assert.ok(await menu.getByText("API key required").isVisible(), "Gelbooru says it needs a key");
  assert.ok(await menu.getByText("No key needed").first().isVisible());
  assert.ok(await menu.getByText("Anonymous, limited").first().isVisible());
  await shot("switch-menu");
  step("the switch lists every Source with its status line");
  await page.keyboard.press("Escape");

  await chooseSource("Gelbooru");
  await page.getByRole("heading", { name: "Gelbooru needs an API key" }).waitFor();
  assert.equal(new URL(page.url()).pathname, "/gelbooru", "the Source is a path segment");
  assert.equal(await tiles().count(), 0);
  await shot("key-required");
  step("Gelbooru shows the needs-a-key state, with the Source in the URL");

  await page.getByRole("button", { name: "Add API key", exact: true }).click();
  const form = page.getByRole("form", { name: "Add API key: Gelbooru" });
  await form.waitFor();
  assert.ok(await form.getByText("Kept for this session only", { exact: false }).isVisible());
  assert.equal(await form.getByLabel("API key").getAttribute("type"), "password");
  await form.getByLabel("API key").fill(WRONG);
  await form.getByRole("button", { name: "Show key" }).click();
  assert.equal(await form.getByLabel("API key").getAttribute("type"), "text");
  await form.getByRole("button", { name: "Hide key" }).click();
  assert.equal(await form.getByLabel("API key").getAttribute("type"), "password");
  await form.getByLabel("User ID").fill(USER);
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await form.getByRole("alert").waitFor();
  assert.match(await form.getByRole("alert").innerText(), /Gelbooru did not accept this key/);
  assert.equal(await tiles().count(), 0);
  await shot("wrong-key");
  step("a wrong key is refused with a clear error and nothing is kept");

  await form.getByLabel("API key").fill(KEY);
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await tiles().first().waitFor();
  // The fake Gelbooru serves a 1x1 pixel, which a srcset scales to a natural width of 0; "complete" with no failed Rendition is the check.
  await page.waitForFunction(() =>
    [...document.querySelectorAll("img:not([aria-hidden])")].every((image) => image.complete)
  );
  assert.deepEqual(brokenImages, []);
  await shot("connected-grid");
  assert.ok((await tiles().count()) > 3);
  step("the right key loads the grid");

  await page.reload();
  await tiles().first().waitFor();
  assert.equal(new URL(page.url()).pathname, "/gelbooru", "a reload keeps the Source in the path");
  step("a reload within the TTL is still connected");

  await openSourcesTab();
  const dialog = page.getByRole("main");
  await dialog.getByText(`Connected as ${USER}`).waitFor();
  assert.ok(await dialog.getByText("Kept until", { exact: false }).isVisible());
  assert.ok(await dialog.getByText("No key needed").first().isVisible());
  await shot("settings-connected");
  await dialog.getByRole("button", { name: "Edit key: Gelbooru" }).click();
  const edit = dialog.getByRole("form");
  assert.equal(await edit.getByLabel("User ID").inputValue(), USER);
  assert.equal(await edit.getByLabel("API key").inputValue(), "");
  await shot("settings-edit");
  await edit.getByRole("button", { name: "Cancel" }).click();
  step("Settings lists each Source's status; editing never shows the stored key back");

  // Nothing of the key sits in the browser but the opaque cookie.
  const cookies = await context.cookies();
  const credential = cookies.find((cookie) => cookie.name === "unibooru_cred");

  assert.ok(credential, "the credential cookie is set");
  assert.equal(credential.httpOnly, true);
  assert.equal(credential.sameSite, "Strict");
  assert.equal(credential.path, "/api");
  assert.match(credential.value, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(!JSON.stringify(cookies).includes(KEY), "no cookie holds the key");
  assert.ok(!JSON.stringify(cookies).includes(USER), "no cookie holds the user");
  assert.equal(await page.evaluate(() => document.cookie.includes("unibooru_cred")), false);

  const stored = await page.evaluate(() => ({
    local: JSON.stringify(Object.entries(localStorage)),
    session: JSON.stringify(Object.entries(sessionStorage)),
  }));

  assert.ok(!stored.local.includes(KEY) && !stored.session.includes(KEY), "the key is not in web storage");
  assert.ok(!stored.local.includes(WRONG) && !stored.session.includes(WRONG));
  assert.ok(!urls.some((url) => url.includes(KEY) || url.includes(WRONG)), "no URL carries a key");
  const dbs = await page.evaluate(async () => (await indexedDB.databases?.()) ?? []);
  assert.equal(dbs.length, 0, "no IndexedDB database");
  step("the browser holds no key: only the opaque httpOnly SameSite=Strict cookie");

  await dialog.getByRole("button", { name: "Forget key: Gelbooru" }).click();
  await dialog.getByText("API key required").waitFor();
  assert.ok(!(await dialog.getByText(`Connected as ${USER}`).isVisible().catch(() => false)));
  await leaveSettings(2);
  await page.getByRole("heading", { name: "Gelbooru needs an API key" }).waitFor();
  assert.equal(await tiles().count(), 0);
  step("removing the key brings the needs-a-key state back");

  await page.getByRole("link", { name: "Browse Danbooru instead" }).click();
  await tiles().first().waitFor();
  assert.equal(new URL(page.url()).pathname, "/danbooru");
  step("Browse Danbooru instead goes back to a working grid");

  await chooseSource("Gelbooru");
  await page.getByRole("button", { name: "Add API key", exact: true }).click();
  await addKey(KEY);
  await tiles().first().waitFor();
  await context.clearCookies();
  await page.getByRole("combobox", { name: "Search posts" }).fill("scenery");
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: "Gelbooru needs an API key" }).waitFor();
  await page.getByText("Your key for Gelbooru expired", { exact: false }).waitFor();
  await shot("expired");
  step("a lapsed session says so and offers the form again");

  await page.goto(baseUrl);
  await page.waitForURL(/\/gelbooru/);
  step("the plain address opens on the Source last chosen");

  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole("heading", { name: "Gelbooru needs an API key" }).waitFor();
  await shot("mobile");
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    "no horizontal scroll on a phone"
  );
  step("the needs-a-key state fits a phone");
} finally {
  await browser.close();
}
