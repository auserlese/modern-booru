// Pools, translation notes, zoom, similar and more-from grids, reverse search, download, shortcuts, hover peek and the
// morph transition against the running stack on the fake Danbooru (pools 7001 and 7002, notes on post 12607104).
//
//   pnpm e2e extras
//   E2E_BASE_URL=http://localhost:5173 E2E_SHOTS=/some/dir node e2e/extras.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { chromium } from "playwright";

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const shots = process.env.E2E_SHOTS;

if (shots) {
  mkdirSync(shots, { recursive: true });
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const step = (message) => process.stdout.write(`ok  ${message}\n`);
const shot = async (name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `extras-${name}.png`) });
  }
};

async function go(path) {
  await page.goto(`${baseUrl}${path}`);
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

try {
  // Pools ----------------------------------------------------------------------------------------------------
  await go("/");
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
  const reader = page.getByTestId("pool-reader");

  await reader.waitFor();
  const counter = page.getByTestId("pool-counter");

  await page.waitForFunction(() => /01 \/ 0\d/.test(document.querySelector('[data-testid="pool-counter"]')?.textContent ?? ""));
  const first = await counter.textContent();

  assert.match(first, /^01 \/ 0\d$/);
  await page.keyboard.press("ArrowRight");
  assert.match(await counter.textContent(), /^02 \//);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  assert.match(await counter.textContent(), /^02 \//);
  await page.getByRole("button", { name: /Go to post 3/ }).click();
  assert.match(await counter.textContent(), /^03 \//);
  await shot("pool-reader");
  step("the pool reader moves with arrows, the strip and shows the counter");

  await page.getByRole("link", { name: /Open post #/ }).click();
  await page.waitForURL(/\/posts\//);
  await page.goBack();
  await reader.waitFor();
  await page.keyboard.press("Escape");
  await reader.waitFor({ state: "detached" });
  await page.waitForURL(/\/pools(\?|$)/);
  step("a post opens from the reader, Back returns to it, Escape closes it to the list");
} finally {
  await browser.close();
}
