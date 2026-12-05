import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { Test } from "@nestjs/testing";
import { Logger } from "nestjs-pino";
import type { DestinationStream } from "pino";

import { MAILER } from "../src/auth/tokens";
import { AppModule } from "../src/app.module";
import { LOG_STREAM } from "../src/platform/logging/logging.module";
import type { Env } from "../src/config/env";
import { ENV } from "../src/config/tokens";
import { configureApp, createAdapter } from "../src/configure-app";
import type { Database } from "../src/db/db.module";
import { instanceSetting } from "../src/db/schema";
import { DB, PG_POOL } from "../src/db/tokens";
import { MemoryCredentialStore } from "../src/credentials/credential-store";
import { CREDENTIAL_STORE } from "../src/credentials/tokens";
import { REDIS } from "../src/redis/tokens";
import { type CacheStore, MemoryCacheStore, UpstreamCache } from "../src/sources/cache";
import { MemoryBucketStore } from "../src/sources/limits/bucket-store";
import { RateLimiter } from "../src/sources/limits/rate-limiter";
import { RATE_LIMITER, UPSTREAM_CACHE } from "../src/sources/tokens";
import { FollowPoller } from "../src/follows/follow-poller";
import { MemoryFollowScheduler } from "../src/follows/follow-scheduler";
import { FOLLOW_SCHEDULER } from "../src/follows/tokens";
import { MemoryAccountEvents } from "../src/events/account-events";
import { ACCOUNT_EVENTS } from "../src/events/tokens";
import { CATALOG_SCHEDULER } from "../src/catalog/tokens";
import { MemoryCatalogScheduler } from "../src/catalog/catalog-scheduler";
import { MemoryHistoryScheduler } from "../src/history/history-scheduler";
import { HISTORY_SCHEDULER } from "../src/history/tokens";
import { WRITEBACK_QUEUE } from "../src/writeback/jobs";
import { MemoryWritebackQueue } from "../src/writeback/writeback-queue";
import { WritebackRunner } from "../src/writeback/writeback-runner";
import { MemoryStoryboardQueue } from "../src/storyboard/queue";
import type { StoryboardStore } from "../src/storyboard/store";
import type { ToolRunner } from "../src/storyboard/builder";
import { STORYBOARD_BUILDER, STORYBOARD_QUEUE, STORYBOARD_STORE, STORYBOARD_TOOLS } from "../src/storyboard/tokens";
import type { StoryboardBuilder } from "../src/storyboard/builder";
import { MemorySettingsBus, type SettingsBus } from "../src/settings/settings-bus";
import { SETTINGS_BUS } from "../src/settings/tokens";
import { MailBox } from "./mail-box";
import { testEnv } from "./test-env";

/**
 * The whole app with in-memory stand-ins for Redis, the upstream cache, the rate limiter and the mailer.
 * Postgres is a stub unless `databaseUrl` names a real test database (see `createTestDatabase`).
 */
export async function createTestApp(
  overrides: Partial<Env> = {},
  {
    databaseUrl,
    credentialNow,
    cacheStore,
    logStream,
    storyboard,
    settingsBus,
    safeModeLocked = false,
  }: {
    databaseUrl?: string;
    credentialNow?: () => number;
    cacheStore?: CacheStore;
    logStream?: DestinationStream;
    /** Turns storyboards on with this store and these stand-ins for ffmpeg and ffprobe. */
    storyboard?: { store: StoryboardStore; tools: ToolRunner };
    /** How instance setting changes reach other processes; in-memory (this app only) by default. */
    settingsBus?: SettingsBus;
    /** The instance ships locked; most tests exercise an unlocked one, so the database is seeded unlocked unless a test asks for the lock or for the setting left untouched ("shipped-default"). */
    safeModeLocked?: boolean | "shipped-default";
  } = {}
): Promise<{
  app: NestFastifyApplication;
  env: Env;
  mail: MailBox;
  queue: MemoryWritebackQueue;
  follows: MemoryFollowScheduler;
  events: MemoryAccountEvents;
  storyboards: MemoryStoryboardQueue;
}> {
  const env = testEnv(databaseUrl ? { DATABASE_URL: databaseUrl, ...overrides } : overrides);
  const mail = new MailBox();
  const queue = new MemoryWritebackQueue(env.WRITEBACK_MAX_ATTEMPTS);
  const follows = new MemoryFollowScheduler();
  const events = new MemoryAccountEvents();
  const storyboards = new MemoryStoryboardQueue();
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LOG_STREAM)
    .useValue(logStream)
    .overrideProvider(ENV)
    .useValue(env)
    .overrideProvider(MAILER)
    .useValue(mail);
  const moduleRef = await (
    databaseUrl
      ? builder
      : builder
          .overrideProvider(PG_POOL)
          .useValue({ query: () => Promise.resolve(), end: () => Promise.resolve() })
  )
    .overrideProvider(REDIS)
    .useValue({ ping: () => Promise.resolve("PONG"), disconnect: () => undefined })
    .overrideProvider(WRITEBACK_QUEUE)
    .useValue(queue)
    .overrideProvider(FOLLOW_SCHEDULER)
    .useValue(follows)
    .overrideProvider(HISTORY_SCHEDULER)
    .useValue(new MemoryHistoryScheduler())
    .overrideProvider(CATALOG_SCHEDULER)
    .useValue(new MemoryCatalogScheduler())
    .overrideProvider(STORYBOARD_QUEUE)
    .useValue(storyboards)
    .overrideProvider(STORYBOARD_STORE)
    .useValue(storyboard?.store ?? null)
    .overrideProvider(STORYBOARD_TOOLS)
    .useValue(storyboard?.tools ?? (() => Promise.reject(new Error("no ffmpeg in tests"))))
    .overrideProvider(ACCOUNT_EVENTS)
    .useValue(events)
    .overrideProvider(SETTINGS_BUS)
    .useValue(settingsBus ?? new MemorySettingsBus())
    .overrideProvider(CREDENTIAL_STORE)
    .useValue(new MemoryCredentialStore(credentialNow))
    .overrideProvider(UPSTREAM_CACHE)
    .useValue(new UpstreamCache(cacheStore ?? new MemoryCacheStore()))
    .overrideProvider(RATE_LIMITER)
    .useValue(
      new RateLimiter(new MemoryBucketStore(), {
        now: () => Date.now(),
        sleep: () => Promise.resolve(),
      })
    )
    .compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createAdapter(env));

  app.useLogger(app.get(Logger));
  await configureApp(app, env);

  if (databaseUrl && safeModeLocked !== "shipped-default") {
    await app
      .get<Database>(DB)
      .insert(instanceSetting)
      .values({ key: "safeMode.locked", value: safeModeLocked })
      .onConflictDoUpdate({ target: instanceSetting.key, set: { value: safeModeLocked } });
  }

  await app.init();
  queue.attach(app.get(WritebackRunner));
  follows.attach(app.get(FollowPoller));
  storyboards.attach(app.get<StoryboardBuilder | null>(STORYBOARD_BUILDER));
  await app.getHttpAdapter().getInstance().ready();

  return { app, env, mail, queue, follows, events, storyboards };
}
