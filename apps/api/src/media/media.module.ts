import { Module } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { SourcesModule } from "../sources/sources.module";
import { MediaRelayController, PostDownloadController } from "./media.controller";
import { MediaFetcher } from "./media-fetcher";
import { MediaService } from "./media.service";
import { MEDIA_FETCHER } from "./tokens";

@Module({
  imports: [SourcesModule],
  controllers: [MediaRelayController, PostDownloadController],
  providers: [
    {
      provide: MEDIA_FETCHER,
      inject: [ENV],
      useFactory: (env: Env) =>
        new MediaFetcher({ userAgent: env.UPSTREAM_USER_AGENT, extraHosts: env.MEDIA_EXTRA_HOSTS }),
    },
    MediaService,
  ],
  exports: [MEDIA_FETCHER],
})
export class MediaModule {}
