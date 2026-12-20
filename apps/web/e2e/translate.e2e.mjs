// A page translated by Google Translate must keep working. Emulates its DOM edit (see google-translate.mjs) and
// drives the actions that crashed in production: loading the last page of a search, removing a chip, changing the
// sort, searching, navigating. Run against a dev server: `WEB_URL=http://localhost:5173 node e2e/translate.e2e.mjs`.
// NO_GUARD=1 takes the global DOM guard out after load, so the components alone must survive.
import { chromium } from "playwright";

import { googleTranslateEmulation } from "./google-translate.mjs";

const base = process.env.WEB_URL ?? "http://localhost:5173";
const noGuard = process.env.NO_GUARD === "1";
const shots = process.env.SHOTS_DIR;
const browser = await chromium.launch();
let failures = 0;

// Danbooru allows two tags a search, so the 390px run (no chips to remove) starts bare and the 1280px run starts with one tag to remove.
async function session(width, run) {
  const page = await (await browser.newContext({ viewport: { width, height: 800 } })).newPage();
  await page.addInitScript(() => {
    window.nativeDom = {
      rc: Reflect.get(Node.prototype, "removeChild"),
      ib: Reflect.get(Node.prototype, "insertBefore"),
    };
  });
  // The next pages of a search are short, so the last one ends the list and drops the "+" from the count.
  await page.route(/\/api\/posts\?.*cursor=/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({
      response,
      json: { ...body, items: body.items.slice(0, 3), nextCursor: null },
    });
  });
  await page.goto(`${base}/danbooru${width >= 1280 ? "?q=solo" : ""}`, {
    waitUntil: "networkidle",
  });
  await page.waitForTimeout(1500);
  if (noGuard) {
    await page.evaluate(() => {
      Node.prototype.removeChild = window.nativeDom.rc;
      Node.prototype.insertBefore = window.nativeDom.ib;
    });
  }
  await page.evaluate(googleTranslateEmulation);
  await page.waitForTimeout(300);
  page.setDefaultTimeout(8000);
  try {
    await run(page);
  } catch (error) {
    // A crashed page has no controls left, so the next step times out: that is a failure too, and the end of this session.
    failures += 1;
    console.log(`FAIL ${width}px ${String(error.message).split("\n")[0]}`);
  } finally {
    await page.close();
  }
}

async function check(name, page, expected) {
  await page.waitForTimeout(4500);
  const text = await page.locator("body").innerText();
  const ok = !/Application Error/i.test(text) && (expected ? expected.test(text) : true);
  if (ok) console.log(`PASS ${name}`);
  if (shots) await page.screenshot({ path: `${shots}/${name.replace(/\W+/g, "-")}.png` });
  if (!ok) throw new Error(`${name}: crashed or showed the wrong thing`);
}

for (const width of [390, 1280]) {
  await session(width, async (page) => {
    await page.mouse.move(width / 2, 400);
    for (let i = 0; i < 8; i += 1) {
      await page.mouse.wheel(0, 3000);
      await page.waitForTimeout(350);
    }
    // The count now says how many there are: 30 + 3, no "+", and the new number is on screen.
    await check(`${width}px last page loaded`, page, /33\s+results/);
    await page.evaluate(() => scrollTo(0, 0));

    if (width >= 1280) {
      await page
        .getByRole("button", { name: /^Remove solo/ })
        .first()
        .click();
      await check(`${width}px remove chip`, page, /All posts/);
    }

    await page.getByRole("combobox", { name: /Sort the posts/ }).click();
    await page.getByRole("option").nth(1).click();
    await check(`${width}px change sort`, page, /order:favs|Most favorited/);

    await page
      .getByRole("combobox", { name: /search/i })
      .first()
      .click();
    await page.keyboard.type("hatsune_miku");
    await page.waitForTimeout(800);
    await page.keyboard.press("Enter");
    await check(`${width}px submit search`, page, /hatsune/);

    await page
      .getByRole("link", { name: /For You/ })
      .first()
      .click();
    await check(`${width}px navigate`, page);
  });
}

await browser.close();
process.exit(failures ? 1 : 0);
