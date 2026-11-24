import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Redis } from "ioredis";

import { CredentialVaultModule } from "../credentials/credential-vault.module";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { REDIS } from "../redis/tokens";
import { RedisCacheStore, UpstreamCache } from "./cache";
import { RenditionUrlBuilder } from "./imagor";
import { RedisBucketStore } from "./limits/bucket-store";
import { CLOCK, systemClock } from "./limits/clock";
import { RateLimiter } from "./limits/rate-limiter";
import { createRegistry } from "./registry";
import { baseUrlsOf, credentialsOf, userAgentsOf } from "./server-config";
import { ExtrasService } from "./extras.service";
import { SauceNaoClient } from "./reverse/saucenao";
import { PoolsController, PostExtrasController, PostsController, SourcesController, TagsController } from "./sources.controller";
import { SourceErrorFilter } from "./sources.filter";
import { SourcesService } from "./sources.service";
import { RATE_LIMITER, RENDITION_URLS, SAUCENAO, SOURCE_REGISTRY, UPSTREAM_CACHE } from "./tokens";

@Module({
  imports: [CredentialVaultModule],
  controllers: [SourcesController, PostExtrasController, PostsController, PoolsController, TagsController],
  providers: [
    { provide: APP_FILTER, useClass: SourceErrorFilter },
    { provide: CLOCK, useValue: systemClock },
    {
      provide: RATE_LIMITER,
      inject: [REDIS, CLOCK],
      useFactory: (redis: Redis, clock: typeof systemClock) =>
        new RateLimiter(new RedisBucketStore(redis), clock),
    },
    {
      provide: UPSTREAM_CACHE,
      inject: [REDIS, ENV],
      useFactory: (redis: Redis, env: Env) =>
        new UpstreamCache(new RedisCacheStore(redis), {
          staleSeconds: env.UPSTREAM_CACHE_STALE_SECONDS,
          negativeSeconds: env.UPSTREAM_NEGATIVE_TTL_SECONDS,
        }),
    },
    {
      provide: SOURCE_REGISTRY,
      inject: [ENV, RATE_LIMITER],
      useFactory: (env: Env, limiter: RateLimiter) =>
        createRegistry({
          limiter,
          userAgent: env.UPSTREAM_USER_AGENT,
          rateScale: env.UPSTREAM_RATE_SCALE,
          globalRateFactor: env.SOURCE_GLOBAL_RATE_FACTOR,
          userAgents: userAgentsOf(env),
          baseUrls: baseUrlsOf(env),
          credentials: credentialsOf(env),
        }),
    },
    {
      provide: RENDITION_URLS,
      inject: [ENV],
      useFactory: (env: Env) =>
        new RenditionUrlBuilder({
          secret: env.IMAGOR_SECRET,
          publicBaseUrl: env.IMAGOR_PUBLIC_BASE_URL,
          originBaseUrl: env.MEDIA_ORIGIN_BASE_URL,
          delivery: (source) => (env.MEDIA_ORIGIN_SOURCES.includes(source) ? "origin" : "direct"),
        }),
    },
    {
      provide: SAUCENAO,
      inject: [ENV, RATE_LIMITER],
      useFactory: (env: Env, limiter: RateLimiter) =>
        env.SAUCENAO_API_KEY
          ? new SauceNaoClient({
              apiKey: env.SAUCENAO_API_KEY,
              baseUrl: env.SAUCENAO_BASE_URL,
              userAgent: env.UPSTREAM_USER_AGENT,
              limiter,
            })
          : null,
    },
    SourcesService,
    ExtrasService,
  ],
  exports: [SourcesService, SOURCE_REGISTRY, UPSTREAM_CACHE],
})
export class SourcesModule {}
