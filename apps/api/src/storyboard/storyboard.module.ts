import { Module } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import type { MediaFetcher } from "../media/media-fetcher";
import { MediaModule } from "../media/media.module";
import { MEDIA_FETCHER } from "../media/tokens";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import { QueueMonitor } from "../platform/queue-monitor";
import { SourcesModule } from "../sources/sources.module";
import { execTools, StoryboardBuilder, type ToolRunner } from "./builder";
import { BullStoryboardQueue } from "./queue";
import { SpriteUrlSigner } from "./sprite-url";
import { S3StoryboardStore, type StoryboardStore } from "./store";
import { StoryboardController } from "./storyboard.controller";
import { StoryboardService } from "./storyboard.service";
import { SPRITE_URLS, STORYBOARD_BUILDER, STORYBOARD_QUEUE, STORYBOARD_STORE, STORYBOARD_TOOLS } from "./tokens";

@Module({
  imports: [SourcesModule, MediaModule],
  controllers: [StoryboardController],
  providers: [
    {
      provide: SPRITE_URLS,
      inject: [ENV],
      useFactory: (env: Env) =>
        new SpriteUrlSigner({ secret: env.IMAGOR_SECRET, publicBaseUrl: env.IMAGOR_PUBLIC_BASE_URL }),
    },
    {
      provide: STORYBOARD_STORE,
      inject: [ENV],
      // No endpoint is the feature switched off: every answer is `unavailable` and the player keeps its live preview.
      useFactory: (env: Env): StoryboardStore | null =>
        env.S3_ENDPOINT
          ? new S3StoryboardStore({
              endpoint: env.S3_ENDPOINT,
              region: env.S3_REGION,
              bucket: env.S3_BUCKET,
              accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
              secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "",
              forcePathStyle: env.S3_FORCE_PATH_STYLE,
            })
          : null,
    },
    {
      provide: STORYBOARD_TOOLS,
      inject: [ENV],
      useFactory: (env: Env): ToolRunner =>
        execTools(
          { ffmpeg: env.FFMPEG_PATH, ffprobe: env.FFPROBE_PATH },
          inMilliseconds(10, TIME_UNIT.MINUTE)
        ),
    },
    {
      provide: STORYBOARD_BUILDER,
      inject: [ENV, MEDIA_FETCHER, STORYBOARD_STORE, STORYBOARD_TOOLS],
      useFactory: (
        env: Env,
        fetcher: MediaFetcher,
        store: StoryboardStore | null,
        tools: ToolRunner
      ) =>
        store
          ? new StoryboardBuilder(fetcher, store, tools, {
              maxBytes: env.STORYBOARD_MAX_BYTES,
              downloadTimeoutMs: inMilliseconds(10, TIME_UNIT.MINUTE),
            })
          : null,
    },
    {
      provide: STORYBOARD_QUEUE,
      inject: [ENV, STORYBOARD_BUILDER, QueueMonitor],
      useFactory: (env: Env, builder: StoryboardBuilder | null, monitor: QueueMonitor) =>
        new BullStoryboardQueue(
          {
            redisUrl: env.REDIS_URL,
            worker: env.STORYBOARD_WORKER,
            ...(builder ? { monitor } : {}),
          },
          builder
        ),
    },
    StoryboardService,
  ],
})
export class StoryboardModule {}
