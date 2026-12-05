import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { meSchema, type PreferencesState, postPageSchema, preferencesStateSchema } from "@unibooru/schemas";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import type { MailBox } from "../../test/mail-box";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import type { Env } from "../config/env";

const WEB = "http://localhost:5173";

let database: TestDatabase;
let upstream: FakeDanbooru;
let app: NestFastifyApplication | undefined;
let mail: MailBox;
let counter = 0;

beforeAll(async () => {
  database = await createTestDatabase();
  upstream = await startFakeDanbooru();
});

afterAll(async () => {
  await upstream.close();
  await database.drop();
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function boot(overrides: Partial<Env> = {}, options: { safeModeLocked?: boolean } = {}) {
  const created = await createTestApp(
    { DANBOORU_BASE_URL: upstream.url, ...overrides },
    { databaseUrl: database.url, ...options }
  );

  app = created.app;
  mail = created.mail;

  return created.app;
}

type Jar = Map<string, string>;

/** A browser: remembers cookies between calls, and names the origin it was served from. */
function browser(instance: NestFastifyApplication, origin = WEB) {
  const jar: Jar = new Map();

  const call = async (
    method: "GET" | "POST" | "PUT",
    url: string,
    body?: unknown,
    headers: Record<string, string> = {}
  ) => {
    const response = await instance.inject({
      method,
      url,
      headers: {
        origin,
        cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });

    for (const cookie of response.cookies) {
      if (cookie.value === "" || cookie.maxAge === 0) {
        jar.delete(cookie.name);
      } else {
        jar.set(cookie.name, cookie.value);
      }
    }

    return response;
  };

  return { jar, call };
}

type Browser = ReturnType<typeof browser>;

function newPerson() {
  counter += 1;

  return {
    username: `reader${counter}`,
    email: `reader${counter}@example.test`,
    password: "correct horse battery",
  };
}

type Person = ReturnType<typeof newPerson>;

async function signUp(web: Browser, person: Person, adultConfirmed = true) {
  return web.call("POST", "/auth/sign-up/email", {
    name: person.username,
    username: person.username,
    email: person.email,
    password: person.password,
    adultConfirmed,
    callbackURL: `${WEB}/login?verified=1`,
  });
}

/** Opens the emailed link the way the person's browser would: the API path of a public URL. */
async function openLink(web: Browser, link: string) {
  const url = new URL(link);

  return web.call("GET", `${url.pathname.replace(/^\/api/, "")}${url.search}`);
}

async function verified(instance: NestFastifyApplication, person: Person) {
  const web = browser(instance);

  expect((await signUp(web, person)).statusCode).toBe(200);
  expect((await openLink(web, mail.linkTo(person.email))).statusCode).toBe(302);

  return web;
}

async function logIn(
  instance: NestFastifyApplication,
  person: Person,
  by: "username" | "email",
  origin = WEB,
  extra: { rememberMe?: boolean } = {}
) {
  const web = browser(instance, origin);
  const response =
    by === "email"
      ? await web.call("POST", "/auth/sign-in/email", {
          email: person.email,
          password: person.password,
          ...extra,
        })
      : await web.call("POST", "/auth/sign-in/username", {
          username: person.username,
          password: person.password,
          ...extra,
        });

  return { web, response };
}

const me = async (web: Browser) =>
  (await web.call("GET", "/me")).json<{ account: { username: string } | null }>().account;

const read = (response: { json: () => unknown }): PreferencesState =>
  preferencesStateSchema.parse(response.json());

/** The Preferences of the Account behind the session, as `/me` carries them. */
const preferencesOf = async (web: Browser): Promise<PreferencesState> => {
  const { preferences } = meSchema.parse((await web.call("GET", "/me")).json());

  if (!preferences) {
    throw new Error("A signed-in session has Preferences.");
  }

  return preferences;
};

const ratings = async (web: Browser, path = "/posts?limit=100") =>
  new Set(postPageSchema.parse((await web.call("GET", path)).json()).items.map((p) => p.rating));
const unsafe = (set: Set<string>) => [...set].some((rating) => rating !== "g");

describe("sign up, verification and log in", () => {
  it("needs the 18+ confirmation to sign up", async () => {
    const instance = await boot();
    const response = await signUp(browser(instance), newPerson(), false);

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "ADULT_CONFIRMATION_REQUIRED" });
  });

  it("emails a link that verifies the address and signs the person in", async () => {
    const instance = await boot();
    const person = newPerson();
    const web = browser(instance);

    expect((await signUp(web, person)).statusCode).toBe(200);
    expect(await me(web)).toBeNull();
    expect(mail.sent.at(-1)?.subject).toMatch(/verify/i);
    expect(mail.sent.at(-1)?.html).toContain(person.username);

    const opened = await openLink(web, mail.linkTo(person.email));

    expect(opened.statusCode).toBe(302);
    expect(opened.headers.location).toBe(`${WEB}/login?verified=1`);
    expect(await me(web)).toMatchObject({ username: person.username });
  });

  it("refuses an unverified Account and sends the link again", async () => {
    const instance = await boot();
    const person = newPerson();

    await signUp(browser(instance), person);
    const before = mail.sent.length;
    const { response } = await logIn(instance, person, "email");

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
    expect(mail.sent.length).toBe(before + 1);
  });

  it("logs in by username or by email, rejects a wrong password, and logs out", async () => {
    const instance = await boot();
    const person = newPerson();

    await verified(instance, person);

    for (const by of ["username", "email"] as const) {
      const { web, response } = await logIn(instance, person, by);

      expect(response.statusCode).toBe(200);
      expect(await me(web)).toMatchObject({ username: person.username, email: person.email });
    }

    const wrong = await logIn(instance, { ...person, password: "not the password" }, "email");

    expect(wrong.response.statusCode).toBe(401);

    const { web } = await logIn(instance, person, "username");

    expect((await web.call("POST", "/auth/sign-out", {})).statusCode).toBe(200);
    expect(await me(web)).toBeNull();
  });

  it("stores the password as an Argon2id hash", async () => {
    const instance = await boot();
    const person = newPerson();

    await verified(instance, person);
    const pool = new Pool({ connectionString: database.url, max: 1 });

    try {
      const { rows } = await pool.query<{ password: string }>(
        `SELECT a.password FROM account a JOIN "user" u ON u.id = a.user_id WHERE u.email = $1`,
        [person.email]
      );

      expect(rows[0]?.password).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      expect(rows[0]?.password).not.toContain(person.password);
    } finally {
      await pool.end();
    }
  });

  it("sets an httpOnly SameSite=Lax session cookie, Secure only on an https public URL", async () => {
    const person = newPerson();
    const plain = await boot();

    await verified(plain, person);
    const first = (await logIn(plain, person, "email")).response.cookies[0];

    expect(first).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
    expect(first?.secure).toBeFalsy();
    await app?.close();

    const secure = await boot({ AUTH_PUBLIC_URL: "https://unibooru.example/api" });
    const second = (await logIn(secure, person, "email", "https://unibooru.example")).response
      .cookies[0];

    expect(second).toMatchObject({ httpOnly: true, sameSite: "Lax", secure: true });
    expect(second?.name).toMatch(/^__Secure-/);
  });

  it("keeps the session for as long as the person asked: a session cookie without Keep me logged in", async () => {
    const person = newPerson();
    const instance = await boot();

    await verified(instance, person);

    for (const by of ["username", "email"] as const) {
      const kept = await logIn(instance, person, by, WEB, { rememberMe: true });
      const dropped = await logIn(instance, person, by, WEB, { rememberMe: false });
      const plain = await logIn(instance, person, by);
      const session = (response: typeof kept.response) =>
        response.cookies.find((cookie) => cookie.name.endsWith("session_token"));

      expect(session(kept.response)?.maxAge).toBeGreaterThan(24 * 3600);
      expect(session(plain.response)?.maxAge).toBeGreaterThan(24 * 3600);
      expect(session(dropped.response)).toBeDefined();
      expect(session(dropped.response)?.maxAge).toBeUndefined();
      expect(session(dropped.response)?.expires).toBeUndefined();
      expect(await me(dropped.web)).toMatchObject({ username: person.username });
    }
  });

  it("refuses a cookie-carrying write from an origin it does not trust", async () => {
    const instance = await boot();
    const person = newPerson();

    await verified(instance, person);
    const { web } = await logIn(instance, person, "email");
    const forged = await web.call("POST", "/auth/sign-out", {}, { origin: "https://evil.example" });

    expect(forged.statusCode).toBe(403);
    expect(await me(web)).not.toBeNull();
  });
});

describe("recovering a password", () => {
  it("emails a link, accepts a new password once, and revokes the old sessions", async () => {
    const instance = await boot();
    const person = newPerson();
    const old = await verified(instance, person);
    const web = browser(instance);

    const asked = await web.call("POST", "/auth/request-password-reset", {
      email: person.email,
      redirectTo: `${WEB}/auth/reset`,
    });

    expect(asked.statusCode).toBe(200);
    expect(mail.sent.at(-1)?.subject).toMatch(/reset/i);

    const opened = await openLink(web, mail.linkTo(person.email));
    const token = new URL(opened.headers.location?.toString() ?? "").searchParams.get("token");

    expect(opened.statusCode).toBe(302);
    expect(opened.headers.location).toContain(`${WEB}/auth/reset?token=`);
    expect(token).toBeTruthy();

    const next = { ...person, password: "a brand new passphrase" };
    const reset = await web.call("POST", "/auth/reset-password", {
      newPassword: next.password,
      token,
    });

    expect(reset.statusCode).toBe(200);
    expect(
      (await web.call("POST", "/auth/reset-password", { newPassword: "again again", token }))
        .statusCode
    ).toBe(400);
    expect((await logIn(instance, person, "email")).response.statusCode).toBe(401);
    expect((await logIn(instance, next, "username")).response.statusCode).toBe(200);
    expect(await me(old)).toBeNull();
  });

  it("answers the same for an address that has no Account", async () => {
    const instance = await boot();
    const response = await browser(instance).call("POST", "/auth/request-password-reset", {
      email: "nobody@example.test",
      redirectTo: `${WEB}/auth/reset`,
    });

    expect(response.statusCode).toBe(200);
    expect(mail.sent.some((message) => message.to === "nobody@example.test")).toBe(false);
  });
});

describe("Preferences", () => {
  it("is for Accounts only", async () => {
    const instance = await boot();
    const response = await browser(instance).call("GET", "/me");

    expect(response.json()).toEqual({ account: null, preferences: null, permissions: { version: 0, rules: [] } });
    expect((await browser(instance).call("PUT", "/preferences", {})).statusCode).toBe(401);
  });

  it("starts from the defaults, saves, and shows the same on another browser", async () => {
    const instance = await boot();
    const person = newPerson();
    const first = await verified(instance, person);

    expect(await preferencesOf(first)).toMatchObject({
      initialized: false,
      preferences: { theme: "dark", density: 7, safeMode: true },
    });

    const saved = read(
      await first.call("PUT", "/preferences", { theme: "mocha", density: 3, hoverPeek: false })
    );

    expect(saved).toMatchObject({ initialized: true, preferences: { theme: "mocha", density: 3 } });

    const second = (await logIn(instance, person, "username")).web;

    expect(await preferencesOf(second)).toEqual(saved);
  });

  it("rejects values outside the schema", async () => {
    const instance = await boot();
    const web = await verified(instance, newPerson());

    expect((await web.call("PUT", "/preferences", { density: 11 })).statusCode).toBe(400);
    expect((await web.call("PUT", "/preferences", { theme: "neon" })).statusCode).toBe(400);
  });

  it("limits how often one Account may save", async () => {
    const instance = await boot();
    const web = await verified(instance, newPerson());
    const codes: number[] = [];

    for (let index = 0; index < 62; index++) {
      codes.push((await web.call("PUT", "/preferences", { density: (index % 10) + 1 })).statusCode);
    }

    expect(codes.slice(0, 60).every((code) => code === 200)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });
});

describe("Safe mode", () => {
  it("shows an anonymous request only safe ratings, whatever it sends", async () => {
    const instance = await boot();
    const anonymous = browser(instance);

    expect(unsafe(await ratings(anonymous))).toBe(false);
    expect(unsafe(await ratings(anonymous, "/posts?limit=100&q=rating:e&raw=true"))).toBe(false);
    // Forged client-side hints change nothing: Safe mode is read from the session, never from the request.
    const forged = await anonymous.call("GET", "/posts?limit=100", undefined, {
      cookie: "safeMode=off; preferences=%7B%22safeMode%22%3Afalse%7D",
      "x-safe-mode": "off",
    });

    expect(unsafe(new Set(postPageSchema.parse(forged.json()).items.map((p) => p.rating)))).toBe(
      false
    );
    expect((await anonymous.call("GET", "/posts/danbooru:12607002")).statusCode).toBe(404);
  });

  it("keeps a new Account safe, and cannot be turned off by a plain save", async () => {
    const instance = await boot();
    const web = await verified(instance, newPerson());

    expect(unsafe(await ratings(web))).toBe(false);

    const refused = await web.call("PUT", "/preferences", { safeMode: false });

    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toMatchObject({ code: "adult_confirmation_required" });
    expect(unsafe(await ratings(web))).toBe(false);
  });

  it("needs the explicit confirmation to turn off, then shows every rating until it is turned back on", async () => {
    const instance = await boot();
    const web = await verified(instance, newPerson());

    expect((await web.call("POST", "/preferences/safe-mode/disable", {})).statusCode).toBe(400);
    expect(
      (await web.call("POST", "/preferences/safe-mode/disable", { confirmAdult: false })).statusCode
    ).toBe(400);

    const off = await web.call("POST", "/preferences/safe-mode/disable", { confirmAdult: true });

    expect(off.statusCode).toBe(200);
    expect(unsafe(await ratings(web))).toBe(true);
    expect((await web.call("GET", "/posts/danbooru:12607002")).statusCode).toBe(200);

    expect((await web.call("PUT", "/preferences", { safeMode: true })).statusCode).toBe(200);
    expect(unsafe(await ratings(web))).toBe(false);
    expect((await web.call("GET", "/posts/danbooru:12607002")).statusCode).toBe(404);
  });

  it("stays on for everyone when the instance locks it", async () => {
    const instance = await boot();
    const person = newPerson();
    const web = await verified(instance, person);

    await web.call("POST", "/preferences/safe-mode/disable", { confirmAdult: true });
    expect(unsafe(await ratings(web))).toBe(true);
    await app?.close();

    const locked = await boot({}, { safeModeLocked: true });
    const again = await logIn(locked, person, "email");

    expect(again.response.statusCode).toBe(200);
    expect(unsafe(await ratings(again.web))).toBe(false);
    expect(await preferencesOf(again.web)).toMatchObject({ safeModeLocked: true });

    const refused = await again.web.call("POST", "/preferences/safe-mode/disable", { confirmAdult: true });

    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toMatchObject({ code: "forbidden" });
  });
});
