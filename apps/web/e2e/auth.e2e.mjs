// Accounts, preferences and themes against the running stack (API, Postgres, Mailpit, web dev server):
// sign up, verify through the emailed link, log in by username and by email, log out, recover and reset,
// Preferences per Account across browsers, the anonymous copy and its one-time import on login, Safe mode,
// and the theme being on the root element before any script bundle runs.
//
//   pnpm --filter @nocturne/web e2e:auth        (stack on the fake Danbooru; see README, "Developing without Danbooru")
//   E2E_BASE_URL=http://localhost:5173 MAILPIT_URL=http://localhost:8025 E2E_SHOTS=/some/dir node e2e/auth.e2e.mjs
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
      match: /status of (401|403) .* from \S*\/api\/auth\/sign-in\//,
      reason: "the script signs in with a wrong password and a blocked account on purpose",
    },
    {
      match: /ERR_FAILED .* from \S*\/src\/app\//,
      reason: "the no-flash check aborts every script on purpose to see the server-rendered theme",
    },
  ],
});
const step = (message) => process.stdout.write(`ok  ${message}\n`);
const run = Date.now().toString(36);
const PASSWORD = "correct horse battery";
const THEMES = ["dark", "dim", "mocha", "material", "light"];

const shot = async (page, name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `${name}.png`) });
  }
};

const newPerson = (tag) => ({
  username: `e2e_${tag}_${run}`,
  email: `e2e_${tag}_${run}@example.test`,
});

async function context(options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
  const page = await ctx.newPage();

  return { ctx, page };
}

/** The newest mail to an address, read from Mailpit's HTTP API, and the first link in its text. */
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

/** Navigates and waits for React to take over, so the first click is handled by React and not a native submit. */
async function go(page, url) {
  await page.goto(url);
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

const htmlClass = (page) => page.evaluate(() => document.documentElement.className);
const userMenu = (page, person) =>
  page.getByRole("button", { name: `Account menu for ${person.username}` });

async function register(page, person) {
  await go(page, `${baseUrl}/register`);
  await page.getByLabel("Username", { exact: true }).fill(person.username);
  await page.getByLabel("Email", { exact: true }).fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Create account" }).last().click();
  await page.waitForURL(/\/verify\?email=/);
}

async function verify(page, person) {
  await go(page, await mailLink(person.email, "Verify your Nocturne email"));
  await page.waitForURL(/\/verified/);
  await page.getByRole("heading", { name: "Email verified" }).waitFor();
  await page.getByRole("link", { name: "Start browsing" }).click();
  await userMenu(page, person).waitFor();
}

async function logOut(page, person) {
  await userMenu(page, person).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await page.getByRole("link", { name: "Log in", exact: true }).waitFor();
}

async function logIn(page, identifier, password = PASSWORD) {
  await go(page, `${baseUrl}/login`);
  await page.getByLabel("Username or email").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).last().click();
}

async function leaveSettings(page, pages = 1) {
  for (let hop = 0; hop < pages; hop += 1) {
    await page.goBack();
  }

  await page.waitForURL((url) => !url.pathname.startsWith("/settings"));
}

async function openSettings(page) {
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.waitForURL(/\/settings$/);
}

const preferencesSaved = (page) =>
  page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/preferences" &&
      response.request().method() === "PUT"
  );

const firstRowColumns = (page) =>
  page.locator('[role="listitem"]').evaluateAll((items) => {
    const top = items[0]?.getBoundingClientRect().top;

    return items.filter((item) => item.getBoundingClientRect().top === top).length;
  });

const ratingsOf = async (page) => {
  const response = await page.request.get(`${baseUrl}/api/posts?limit=100`);

  return new Set((await response.json()).items.map((post) => post.rating));
};

try {
  const alice = newPerson("alice");
  const { ctx: aliceCtx, page } = await context();

  // Sign up ----------------------------------------------------------------------------------------------
  await go(page, `${baseUrl}/register`);
  await shot(page, "auth-register-empty");
  await page.getByLabel("Password", { exact: true }).fill("abc");
  assert.equal(await page.getByTestId("strength-meter").getAttribute("data-strength"), "0");
  await page.getByLabel("Password", { exact: true }).fill("Abcdefgh1234!?");
  assert.equal(await page.getByTestId("strength-meter").getAttribute("data-strength"), "4");
  await page.getByLabel("Username", { exact: true }).fill(alice.username);
  await page.getByLabel("Email", { exact: true }).fill(alice.email);
  await page.getByLabel("Confirm password").fill("Abcdefgh1234!?");
  await shot(page, "auth-register-filled");
  await page.getByRole("button", { name: "Create account" }).last().click();
  await page.getByText("You must confirm you are 18 or older.").waitFor();
  step("sign up needs the 18+ checkbox");

  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(`${PASSWORD}x`);
  await page.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Create account" }).last().click();
  await page.getByText("The passwords do not match.").waitFor();
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).last().click();
  await page.waitForURL(/\/verify\?email=/);
  await page.getByText(alice.email).first().waitFor();
  const resend = page.getByRole("button", { name: /Resend email in \d+s/ });

  await resend.waitFor();
  assert.equal(await resend.isDisabled(), true, "resend waits out its countdown");
  await shot(page, "auth-verify-inbox");
  step("sign up lands on the verify-inbox step with a resend countdown");

  // An unverified account cannot log in; the attempt mails a fresh link.
  await logIn(page, alice.username);
  await page.getByText("Verify your email first.").waitFor();
  step("an unverified account is refused");

  // Verify through Mailpit --------------------------------------------------------------------------------
  await verify(page, alice);
  step("the emailed link verifies the address and signs in");

  await go(page, baseUrl);
  await userMenu(page, alice).click();
  for (const label of ["Favorites", "Collections", "Following"]) {
    assert.equal(
      await page.getByRole("menuitem", { name: new RegExp(label) }).getAttribute("aria-disabled"),
      null
    );
  }
  await shot(page, "user-menu");
  await page.keyboard.press("Escape");
  step(
    "the user menu lists Favorites, Collections, Following, Settings and Log out"
  );

  const cookies = await aliceCtx.cookies();
  const session = cookies.find((cookie) => cookie.name.includes("session_token"));

  assert.ok(session, "a session cookie");
  assert.equal(session.httpOnly, true);
  assert.equal(session.sameSite, "Lax");
  step("the session cookie is httpOnly and SameSite=Lax");

  // Log out, log in both ways, wrong password ----------------------------------------------------------------
  await logOut(page, alice);
  await logIn(page, alice.username, "not the password");
  await page.getByText("The username, email or password is not right.").waitFor();
  await shot(page, "auth-login-error");
  await logIn(page, alice.username);
  await userMenu(page, alice).waitFor();
  await logOut(page, alice);
  await logIn(page, alice.email);
  await userMenu(page, alice).waitFor();
  step("log in works by username and by email, and a wrong password says so");
  await logOut(page, alice);

  // Recover and reset --------------------------------------------------------------------------------------
  await go(page, `${baseUrl}/login`);
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await page.getByLabel("Email", { exact: true }).fill(alice.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await page.getByRole("heading", { name: "Check your inbox" }).waitFor();
  await shot(page, "auth-recover-sent");
  await go(page, await mailLink(alice.email, "Reset your Nocturne password"));
  await page.waitForURL(/\/reset\?token=/);
  const fresh = "a brand new passphrase";

  await page.getByLabel("New password").fill(fresh);
  await page.getByLabel("Confirm password").fill(fresh);
  await shot(page, "auth-reset");
  await page.getByRole("button", { name: "Save password" }).click();
  await page.getByRole("heading", { name: "Password changed" }).waitFor();
  await shot(page, "auth-reset-done");
  await logIn(page, alice.username, PASSWORD);
  await page.getByText("The username, email or password is not right.").waitFor();
  await logIn(page, alice.username, fresh);
  await userMenu(page, alice).waitFor();
  step("recover emails a link, reset saves a new password, the old one stops working");

  // Preferences per Account, across browsers --------------------------------------------------------------
  await go(page, baseUrl);
  await page.locator('[role="listitem"] a').first().waitFor();
  const before = await firstRowColumns(page);

  await openSettings(page);
  await shot(page, "settings-general-dark");
  await page.getByRole("button", { name: "Mocha", exact: true }).click();
  assert.equal(await htmlClass(page), "theme-mocha");

  const saved = preferencesSaved(page);

  await page.getByRole("slider").press("End");
  await saved;
  await page.getByRole("switch", { name: "Hover peek" }).click();
  await page.getByRole("button", { name: "Hide", exact: true }).click();
  await page.waitForResponse(
    (response) =>
      response.request().method() === "PUT" &&
      new URL(response.url()).pathname === "/api/preferences"
  );
  await leaveSettings(page);
  assert.ok((await firstRowColumns(page)) > before, "a higher density fits more tiles in a row");
  step("changing density, theme and toggles updates the page at once and saves to the Account");

  const elsewhere = await context();

  await logIn(elsewhere.page, alice.username, fresh);
  await userMenu(elsewhere.page, alice).waitFor();
  assert.equal(await htmlClass(elsewhere.page), "theme-mocha");
  await openSettings(elsewhere.page);
  assert.equal(await elsewhere.page.getByTestId("density-value").textContent(), "10");
  assert.equal(
    await elsewhere.page.getByRole("switch", { name: "Hover peek" }).getAttribute("aria-checked"),
    "false"
  );
  assert.equal(
    await elsewhere.page
      .getByRole("button", { name: "Hide", exact: true })
      .getAttribute("aria-pressed"),
    "true"
  );
  await shot(elsewhere.page, "settings-general-other-browser");
  await elsewhere.ctx.close();
  step("a second browser, logged in as the same Account, sees the same Preferences");

  // Safe mode -----------------------------------------------------------------------------------------------
  const anonymous = await context();

  await go(anonymous.page, baseUrl);
  assert.ok(
    ![...(await ratingsOf(anonymous.page))].some((rating) => rating !== "g" && rating !== "s")
  );
  await openSettings(anonymous.page);
  const anonymousSafe = anonymous.page.getByRole("switch", { name: "Safe mode" });

  assert.equal(await anonymousSafe.getAttribute("aria-checked"), "true");
  assert.ok(await anonymousSafe.isDisabled(), "an anonymous visitor cannot turn Safe mode off");
  await shot(anonymous.page, "settings-safe-anonymous");
  step("an anonymous visitor sees only safe ratings and cannot turn Safe mode off");

  assert.ok(!(await ratingsOf(page)).has("e"), "a new Account starts with Safe mode on");
  await openSettings(page);
  await page.getByRole("switch", { name: "Safe mode" }).click();
  const confirm = page.getByRole("group", { name: "Turn Safe mode off?" });

  await confirm.waitFor();
  const turnOff = confirm.getByRole("button", { name: "Turn off Safe mode" });

  assert.ok(await turnOff.isDisabled(), "the button waits for the 18+ confirmation");
  await shot(page, "settings-safe-confirm");
  await confirm.getByRole("checkbox").click();
  await turnOff.click();
  await confirm.waitFor({ state: "hidden" });
  assert.equal(
    await page.getByRole("switch", { name: "Safe mode" }).getAttribute("aria-checked"),
    "false"
  );
  assert.ok((await ratingsOf(page)).has("e"), "with Safe mode off the Account sees every rating");
  assert.ok(!(await ratingsOf(anonymous.page)).has("e"), "the anonymous visitor still does not");
  await leaveSettings(page);
  await anonymous.ctx.close();
  step("Safe mode off needs the explicit confirmation, then only that Account sees every rating");

  // Visited marks --------------------------------------------------------------------------------------------
  await go(page, baseUrl);
  const tile = page.locator('[role="listitem"] a').first();

  await tile.waitFor();
  await tile.click();
  await page.waitForURL(/\/posts\//);
  await page.goBack();
  await page.locator('[role="listitem"] a[data-visited="true"]').first().waitFor();
  step("a post opened once is dimmed in the grid");

  // Themes: no flash, all five -------------------------------------------------------------------------------
  await openSettings(page);

  for (const theme of THEMES) {
    const label = theme[0].toUpperCase() + theme.slice(1);

    await page.getByRole("button", { name: label, exact: true }).click();
    assert.equal(await htmlClass(page), `theme-${theme}`);
    // Colours ease between themes; let them settle before the picture.
    await page.waitForTimeout(400);
    await shot(page, `theme-${theme}-settings`);
  }

  await leaveSettings(page);

  for (const theme of THEMES) {
    await page.evaluate((value) => {
      document.documentElement.className = `theme-${value}`;
    }, theme);
    await page.waitForTimeout(400);
    await shot(page, `theme-${theme}-grid`);
  }

  // The stored theme is on the root element before any script bundle runs: block them all and look.
  const noFlash = await context();

  await noFlash.ctx.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({ owner: "anonymous", preferences: { theme: "light", density: 7 } })
    );
  }, "nocturne:preferences");
  await noFlash.ctx.route(/\.(js|mjs|ts|tsx)(\?.*)?$/, (route) => route.abort());
  await noFlash.page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  assert.equal(
    await htmlClass(noFlash.page),
    "theme-light",
    "the inline script set the class with no bundle loaded"
  );
  const background = await noFlash.page.evaluate(
    () => getComputedStyle(document.body).backgroundColor
  );

  assert.equal(
    background,
    "rgb(246, 244, 239)",
    "the first paint uses the light background (#f6f4ef)"
  );
  await shot(noFlash.page, "no-flash-first-paint-light");
  await noFlash.ctx.close();
  step(
    "with every script blocked, a stored theme is already the root class and background on first paint"
  );

  // Anonymous Preferences: browser copy, then imported once on login ------------------------------------------------
  const bob = newPerson("bob");
  const visitor = await context();

  await go(visitor.page, baseUrl);
  await visitor.page.locator('[role="listitem"]').first().waitFor();
  await openSettings(visitor.page);
  await visitor.page.getByRole("button", { name: "Light", exact: true }).click();
  await visitor.page.getByRole("slider").press("Home");
  await leaveSettings(visitor.page);
  await visitor.page.reload();
  assert.equal(
    await htmlClass(visitor.page),
    "theme-light",
    "anonymous Preferences survive a reload"
  );
  step("anonymous Preferences live in this browser and survive a reload");

  await register(visitor.page, bob);
  await verify(visitor.page, bob);
  let imported;

  for (let attempt = 0; attempt < 40; attempt++) {
    imported = await (await visitor.page.request.get(`${baseUrl}/api/preferences`)).json();

    if (imported.initialized) {
      break;
    }

    await visitor.page.waitForTimeout(150);
  }

  assert.equal(imported.initialized, true);
  assert.equal(imported.preferences.theme, "light");
  assert.equal(imported.preferences.density, 1);
  assert.equal(imported.preferences.safeMode, true);
  await visitor.ctx.close();
  step("on the first login the anonymous Preferences become the Account's, Safe mode stays on");

  await aliceCtx.close();
} catch (error) {
  const pages = browser.contexts().flatMap((ctx) => ctx.pages());

  for (const [index, page] of pages.entries()) {
    await shot(page, `failure-${index}`);
    process.stderr.write(`page ${index}: ${page.url()}\n`);
  }

  throw error;
} finally {
  await browser.close();
}
