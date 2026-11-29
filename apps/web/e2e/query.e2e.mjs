// The chips search against the running stack: autocomplete, exclusion, metatags, URL as the source of truth,
// Back and Forward, raw mode and the typed errors. Same setup as browse.e2e.mjs (fake upstream).
//
//   pnpm --filter @unibooru/web e2e:query
//   E2E_BASE_URL=http://localhost:5173 E2E_SHOTS=/some/dir node e2e/query.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { launchGuarded } from "./browser.mjs";

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const shots = process.env.E2E_SHOTS;

if (shots) {
  mkdirSync(shots, { recursive: true });
}

const browser = await launchGuarded({
  allow: [
    {
      match: /status of 404 .* from \S*\/api\/tags\//,
      reason: "the fake Danbooru knows few tags; the app treats an unknown tag as one without a card",
    },
    {
      match: /status of 400 .* from \S*\/api\/posts\?\S*score%3Ax/,
      reason: "the script searches an invalid metatag value on purpose to see the error state",
    },
    {
      match: /status of 422 .* from \S*\/api\/posts\?\S*raw=true/,
      reason: "the script asks for a raw query the Source refuses on purpose",
    },
  ],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const listRequests = [];

page.on("request", (request) => {
  const url = new URL(request.url());

  if (url.pathname === "/api/posts") {
    listRequests.push(url.searchParams);
  }
});

const shot = async (name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `${name}.png`) });
  }
};
const step = (message) => process.stdout.write(`ok  ${message}\n`);
const search = page.getByRole("combobox", { name: "Search posts" });
const chips = page.getByRole("list", { name: "Search terms" }).getByRole("listitem");
const tiles = () => page.locator('[role="listitem"] a');
const queryOf = () => new URL(page.url()).searchParams.get("q");
const expectChips = (count) =>
  page.waitForFunction(
    (expected) => document.querySelectorAll('[aria-label="Search terms"] > li').length === expected,
    count,
    { timeout: 5000 }
  );
const lastRequest = () => listRequests.at(-1);

try {
  await page.goto(`${baseUrl}/danbooru`);
  await tiles().first().waitFor();

  await search.click();
  await search.fill("scen");
  await page.getByRole("option", { name: /scenery/ }).click();
  await page.waitForURL(/\?q=scenery$/);
  await expectChips(1);
  assert.equal(await page.getByRole("button", { name: /^scenery, required/ }).isVisible(), true);
  step("picking an autocomplete suggestion adds a tag chip and puts it in the URL");

  await search.fill("1girl ");
  await page.waitForURL(/1girl/);
  const exclude = page.getByRole("button", { name: /^1girl, required/ });

  await exclude.click();
  await page.getByRole("button", { name: /^1girl, any of/ }).click();
  await page.getByRole("button", { name: /^1girl, excluded/ }).waitFor();
  await page.waitForURL((url) => url.searchParams.get("q") === "scenery -1girl");
  step("clicking a chip cycles required, any-of, excluded and the URL follows");

  await search.fill("score:>1 ");
  await page.waitForURL((url) => url.searchParams.get("q") === "scenery -1girl score:>1");
  await expectChips(3);
  await tiles().first().waitFor();
  assert.equal(lastRequest().get("q"), "scenery -1girl score:>1");
  assert.equal(lastRequest().has("raw"), false);
  await page.getByTestId("applied-query").waitFor();
  await shot("chips");
  step(`a metatag chip joins them; the API got q=${lastRequest().get("q")}`);

  await page.reload();
  await chips.first().waitFor();
  await expectChips(3);
  assert.equal(await page.getByRole("button", { name: /^1girl, excluded/ }).isVisible(), true);
  step("reload restores the chips from the URL");

  await page.goBack();
  await page.waitForURL((url) => url.searchParams.get("q") === "scenery -1girl");
  await expectChips(2);
  await page.goForward();
  await page.waitForURL((url) => url.searchParams.get("q") === "scenery -1girl score:>1");
  await expectChips(3);
  step("Back and Forward step through the searches");

  await search.fill("score:x ");
  await page.getByRole("alert").waitFor();
  assert.match(await page.getByRole("alert").innerText(), /not valid: score:x/);
  assert.equal(await page.locator("[data-invalid]").count(), 1);
  await shot("invalid");
  step("an invalid term is outlined and the API answers with a typed error");

  await search.press("Backspace");
  await page.waitForURL((url) => url.searchParams.get("q") === "scenery -1girl score:>1");
  await tiles().first().waitFor();
  step("Backspace on an empty field removes the last chip");

  await page.locator("body").click({ position: { x: 5, y: 600 } });
  await page.keyboard.press("/");
  assert.equal(await search.evaluate((element) => element === document.activeElement), true);
  step("/ focuses the search");

  await page.getByRole("button", { name: "Raw" }).click();
  await page.waitForURL(/raw=1/);
  const rawBox = page.getByRole("searchbox", { name: "Search posts (raw)" });

  assert.equal(await rawBox.inputValue(), "scenery -1girl score:>1");
  const sent = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get("q") === "scenery highres 1girl"
  );

  await rawBox.fill("scenery highres 1girl");
  await rawBox.press("Enter");
  await sent;
  await page.waitForURL((url) => url.searchParams.get("q") === "scenery highres 1girl");
  await page.getByText(/two tags/).waitFor();
  assert.equal(lastRequest().get("raw"), "true");
  assert.equal(lastRequest().get("q"), "scenery highres 1girl");
  step("raw mode sends raw=true and the text as typed; the Source's own limit surfaces");

  await rawBox.fill("scenery order:score");
  await rawBox.press("Enter");
  await tiles().first().waitFor();
  assert.match(
    await page.getByTestId("applied-query").innerText(),
    /Raw search.*scenery order:score/
  );
  await shot("raw");
  step("raw search shows what was sent");

  await page.getByRole("button", { name: "Raw" }).click();
  await page.waitForURL((url) => !url.searchParams.has("raw"));
  await chips.first().waitFor();
  await expectChips(2);
  assert.equal(queryOf(), "scenery order:score");
  step("leaving raw mode parses the same text into chips");

  await page.goto(`${baseUrl}/danbooru?q=scenery+highres+1girl`);
  await tiles().first().waitFor();
  const applied = await page.getByTestId("applied-query").innerText();

  assert.match(applied, /Filtered here:/);
  await shot("split");
  step(`a three tag search is split instead of refused (${applied})`);
} catch (error) {
  await shot("failure");
  throw error;
} finally {
  await browser.close();
}
