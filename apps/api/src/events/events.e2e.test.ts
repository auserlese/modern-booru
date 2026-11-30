import "reflect-metadata";

import { randomBytes } from "node:crypto";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { type AccountEvent, accountEventSchema } from "@unibooru/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { FAKE_DANBOORU_KEY, type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import type { MailBox } from "../../test/mail-box";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import { HistoryImporter } from "../history/history-importer";

const WEB = "http://localhost:5173";
const MASTER = randomBytes(32).toString("base64");
const KEY = { user: FAKE_DANBOORU_KEY.user, key: FAKE_DANBOORU_KEY.secret };
const [FAV, OTHER_FAV] = [12607104, 12606686];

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

beforeEach(() => {
  upstream.reset();
  upstream.setHistory({ favorites: [FAV, OTHER_FAV], votes: {} });
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function boot() {
  const created = await createTestApp(
    { DANBOORU_BASE_URL: upstream.url, GELBOORU_BASE_URL: "http://127.0.0.1:1", CREDENTIAL_MASTER_KEY: MASTER, UPSTREAM_RATE_SCALE: 100 },
    { databaseUrl: database.url }
  );

  app = created.app;
  mail = created.mail;

  await created.app.listen(0, "127.0.0.1");

  return { instance: created.app, address: await created.app.getUrl() };
}

type Account = { call: (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown) => Promise<{ statusCode: number }>; cookie: () => string };

async function account(instance: NestFastifyApplication, { withKey = false } = {}): Promise<Account> {
  counter += 1;
  const person = { username: `streamer${counter}`, email: `streamer${counter}@example.test` };
  const jar = new Map<string, string>();
  const cookie = () => [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
  const call: Account["call"] = async (method, url, body) => {
    const response = await instance.inject({
      method,
      url,
      headers: { origin: WEB, cookie: cookie(), ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });

    for (const set of response.cookies) {
      if (set.value === "" || set.maxAge === 0) {
        jar.delete(set.name);
      } else {
        jar.set(set.name, set.value);
      }
    }

    return response;
  };

  await call("POST", "/auth/sign-up/email", {
    name: person.username,
    ...person,
    password: "correct horse battery",
    adultConfirmed: true,
    callbackURL: `${WEB}/login?verified=1`,
  });
  const link = new URL(mail.linkTo(person.email));

  await call("GET", `${link.pathname.replace(/^\/api/, "")}${link.search}`);

  if (withKey) {
    expect((await call("POST", "/credentials/danbooru", { ...KEY, save: true })).statusCode).toBe(200);
  }

  return { call, cookie };
}

/** An open event stream, read as it arrives. */
async function openStream(address: string, cookie: string) {
  const response = await fetch(`${address}/events`, { headers: { cookie, accept: "text/event-stream" } });
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let ended = false;
  const pump = (async () => {
    if (!reader) {
      ended = true;
      return;
    }

    for (;;) {
      // oxlint-disable-next-line no-await-in-loop
      const chunk = await reader.read().catch(() => null);

      if (!chunk || chunk.done) {
        ended = true;
        return;
      }

      if (chunk.value instanceof Uint8Array) {
        text += decoder.decode(chunk.value, { stream: true });
      }
    }
  })();

  const until = async (predicate: (text: string) => boolean, ms = 5000) => {
    const deadline = Date.now() + ms;

    while (!predicate(text)) {
      if (Date.now() > deadline) {
        throw new Error(`the stream never showed what the test waited for. It showed:\n${text}`);
      }

      // oxlint-disable-next-line no-await-in-loop
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    }
  };

  return {
    status: response.status,
    contentType: response.headers.get("content-type"),
    text: () => text,
    until,
    hasEnded: () => ended,
    finished: pump,
    close: () => reader?.cancel().catch(() => undefined),
  };
}

/** The `history` and `taste` messages of a stream, parsed with the schema the pages parse them with. */
const eventsOf = (text: string, type: AccountEvent["type"]): AccountEvent[] =>
  text
    .split("\n\n")
    .filter((block) => block.includes(`event: ${type}\n`))
    .map((block) => accountEventSchema.parse(JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))?.slice(6) ?? "null")));

const historyStates = (text: string) =>
  eventsOf(text, "history").flatMap((event) => (event.type === "history" ? [event.status.state] : []));

describe("event stream", () => {
  it("needs a session", async () => {
    const { address } = await boot();
    const response = await fetch(`${address}/events`);

    expect(response.status).toBe(401);
    await response.body?.cancel();
  });

  it("opens with `ready`, as text/event-stream that no proxy should buffer", async () => {
    const { instance, address } = await boot();
    const stream = await openStream(address, (await account(instance)).cookie());

    await stream.until((text) => text.includes("event: ready"));

    expect(stream.status).toBe(200);
    expect(stream.contentType).toContain("text/event-stream");
    await stream.close();
  });

  it("says `taste` when the Account rates a Post here, and only to that Account", async () => {
    const { instance, address } = await boot();
    const mine = await account(instance);
    const someoneElse = await account(instance);
    const mineStream = await openStream(address, mine.cookie());
    const otherStream = await openStream(address, someoneElse.cookie());

    await mineStream.until((text) => text.includes("event: ready"));
    await otherStream.until((text) => text.includes("event: ready"));
    expect((await mine.call("PUT", `/collections/favorites/items/danbooru:${FAV}`)).statusCode).toBe(200);
    await mineStream.until((text) => eventsOf(text, "taste").length > 0);
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });

    expect(eventsOf(otherStream.text(), "taste")).toEqual([]);
    await mineStream.close();
    await otherStream.close();
  });

  it("follows an import: its state as it starts and each page, and `taste` as ratings land and as the pass ends", async () => {
    const { instance, address } = await boot();
    const mine = await account(instance, { withKey: true });
    const stream = await openStream(address, mine.cookie());

    await stream.until((text) => text.includes("event: ready"));
    expect((await mine.call("POST", "/history/danbooru")).statusCode).toBe(200);
    await stream.until((text) => eventsOf(text, "history").length > 0);

    let now = new Date();

    for (let round = 0; round < 20; round++) {
      // oxlint-disable-next-line no-await-in-loop
      if ((await instance.get(HistoryImporter).runDue(now)) === 0) {
        break;
      }

      now = new Date(now.getTime() + 60_000);
    }

    await stream.until((text) => historyStates(text).includes("done"));

    const states = historyStates(stream.text());

    expect(states[0]).toBe("running");
    expect(states.at(-1)).toBe("done");
    expect(eventsOf(stream.text(), "taste").length).toBeGreaterThanOrEqual(2);
    await stream.close();
  });

  it("says `taste` when a key is forgotten and its imported history goes", async () => {
    const { instance, address } = await boot();
    const mine = await account(instance, { withKey: true });

    await mine.call("POST", "/history/danbooru");

    const stream = await openStream(address, mine.cookie());

    await stream.until((text) => text.includes("event: ready"));
    expect((await mine.call("DELETE", "/credentials/danbooru")).statusCode).toBe(204);
    await stream.until((text) => historyStates(text).includes("idle"));
    await stream.until((text) => eventsOf(text, "taste").length > 0);
    await stream.close();
  });

  it("ends every open stream when the app starts closing, so a shutdown is not held up", async () => {
    const { instance, address } = await boot();
    const stream = await openStream(address, (await account(instance)).cookie());

    await stream.until((text) => text.includes("event: ready"));
    await instance.close();
    app = undefined;
    await Promise.race([stream.finished, new Promise((_, reject) => setTimeout(() => reject(new Error("the stream outlived the app")), 5000))]);

    expect(stream.hasEnded()).toBe(true);
  });
});
