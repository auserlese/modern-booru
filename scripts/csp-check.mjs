// Loads the BUILT single page app, served by the production nginx with its real Content-Security-Policy, in
// Chromium and fails on anything the policy (or the app) gets wrong: a securitypolicyviolation event, a console
// error, an uncaught exception, a request that was blocked or failed, or an API/asset response of 5xx.
//
//   CSP_BASE_URL=http://localhost:18081 node scripts/csp-check.mjs
//   CSP_BASE_URL=https://localhost:18443 CSP_LOGIN_USER=name CSP_LOGIN_PASSWORD=secret node scripts/csp-check.mjs
//
// Pages visited: the home grid, a detail with a video, a detail with a gif (when the Source has one), the settings
// dialog with its Sources tab, the log in page, and Following (the real feed when CSP_LOGIN_* is given).
// Exported `checkCsp` is what scripts/smoke-prod.mjs calls once its stack is up.
import { fileURLToPath } from "node:url";

import { chromium } from "../apps/web/node_modules/playwright/index.mjs";

const HOOK = `
  window.cspViolations = [];
  document.addEventListener("securitypolicyviolation", (event) => {
    window.cspViolations.push(
      event.effectiveDirective + " blocked " + (event.blockedURI || "inline") + " at " +
        event.sourceFile + ":" + event.lineNumber + " sample=" + JSON.stringify(event.sample)
    );
  });
`;

export async function checkCsp({ baseUrl, user, password, log = (line) => process.stdout.write(`${line}\n`) }) {
  const origin = new URL(baseUrl).origin;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const problems = [];
  const visited = [];
  let policy = "";
  const note = (kind, text) => problems.push(`${kind}: ${text}`);

  await context.addInitScript(HOOK);

  const page = await context.newPage();

  page.on("pageerror", (error) => note("pageerror", `${error.name}: ${error.message} (${page.url()})`));
  page.on("console", (message) => {
    if (message.type() === "error") {
      note("console.error", `${message.text()} (${page.url()})`);
    }
  });
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText ?? "";

    // The video element cancels its own range request when it is torn down; that is not a block.
    if (!/ERR_ABORTED/.test(reason)) {
      note("requestfailed", `${request.url()} ${reason}`);
    }
  });
  page.on("response", (response) => {
    const url = new URL(response.url());

    if (url.origin !== origin && url.protocol.startsWith("http")) {
      note("foreign request", response.url());
    }

    if (response.status() >= 500) {
      note("5xx", `${response.status()} ${response.url()}`);
    }

    if (response.request().resourceType() === "document" && response.status() === 200) {
      policy = response.headers()["content-security-policy"] ?? policy;
    }
  });

  const go = async (path) => {
    await page.goto(`${baseUrl}${path}`);
    await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
  };
  const collect = async (label) => {
    // Let lazy chunks, images and effects settle, then read what the hook saw on this page.
    await page.waitForTimeout(700);
    visited.push(label);

    for (const line of await page.evaluate(() => window.cspViolations.splice(0))) {
      note("securitypolicyviolation", `${line} (${label})`);
    }
  };

  try {
    const feed = await (await context.request.get(`${baseUrl}/api/posts?source=danbooru&limit=100`)).json();
    const video = feed.items?.find((post) => post.kind === "video");
    const gif = feed.items?.find((post) => post.kind === "gif");

    await go("/");
    await page.locator('[role="listitem"] a[href^="/posts/"]').first().waitFor();
    await page.locator('[role="listitem"]').nth(2).hover();
    await collect("home grid");

    // Opening a tile runs the shared-element morph (view-transition-name set from script) and the zoom stage.
    await page.locator('[role="listitem"] a[href^="/posts/"]').first().click();
    await page.waitForURL(/\/posts\//);
    await page.waitForTimeout(500);
    await page.mouse.move(700, 450);
    await page.mouse.wheel(0, -300);
    await collect("tile morph and zoom");

    if (video) {
      await go(`/posts/${encodeURIComponent(video.id)}`);
      await page.locator("video").first().waitFor();
      await collect("detail with a video");
    }

    if (gif) {
      await go(`/posts/${encodeURIComponent(gif.id)}`);
      await collect("detail with a gif");
    }

    await go("/");
    await page.getByRole("button", { name: /settings/i }).first().click();
    await page.getByRole("tab", { name: /sources/i }).click();
    await collect("settings, Sources");
    await page.keyboard.press("Escape");

    await go("/login");
    await collect("log in");

    if (user && password) {
      await page.getByLabel("Username or email").fill(user);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Log in" }).last().click();
      await page.waitForURL(`${baseUrl}/`);
    }

    for (const path of ["/pools", "/collections"]) {
      // eslint-disable-next-line no-await-in-loop -- pages are visited one after another in one browser tab
      await go(path);
      // eslint-disable-next-line no-await-in-loop -- see above
      await collect(path);
    }

    await go("/following");
    await collect(user ? "following (logged in)" : "following (visitor)");
  } catch (error) {
    note("script", error instanceof Error ? error.message.split("\n")[0] : String(error));
  }

  await browser.close();

  if (!/script-src[^;]*'sha256-/.test(policy) || /script-src[^;]*unsafe-inline/.test(policy)) {
    note("policy", `the document must carry a hash-based script-src without unsafe-inline, got: ${policy || "(no CSP header)"}`);
  }

  log(`csp: ${visited.length} pages loaded (${visited.join(", ")}) under\n  ${policy}`);

  return [...new Set(problems)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const baseUrl = process.env.CSP_BASE_URL;

  if (!baseUrl) {
    process.stderr.write("csp-check: set CSP_BASE_URL to the origin served by the production nginx\n");
    process.exit(2);
  }

  const problems = await checkCsp({
    baseUrl: baseUrl.replace(/\/$/, ""),
    user: process.env.CSP_LOGIN_USER,
    password: process.env.CSP_LOGIN_PASSWORD,
  });

  if (problems.length > 0) {
    process.stderr.write(`csp-check: ${problems.length} problem(s)\n${problems.map((line) => `  ${line}`).join("\n")}\n`);
    process.exit(1);
  }

  process.stdout.write("csp-check: zero violations, console errors or blocked requests\n");
}
