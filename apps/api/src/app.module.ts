import { Module } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { ZodSerializerInterceptor, ZodValidationPipe } from "nestjs-zod";

import { AdminModule } from "./admin/admin.module";
import { AuthModule } from "./auth/auth.module";
import { AuthzModule } from "./authz/authz.module";
import { CatalogModule } from "./catalog/catalog.module";
import { ConfigModule } from "./config/config.module";
import { CredentialsModule } from "./credentials/credentials.module";
import { DbModule } from "./db/db.module";
import { EventsModule } from "./events/events.module";
import { FollowsModule } from "./follows/follows.module";
import { HistoryModule } from "./history/history.module";
import { MediaModule } from "./media/media.module";
import { BlacklistModule } from "./personal/blacklist.module";
import { PersonalModule } from "./personal/personal.module";
import { PostDetailModule } from "./post-detail/post-detail.module";
import { PostListModule } from "./post-list/post-list.module";
import { PostHogModule } from "./platform/analytics/posthog.module";
import { AllExceptionsFilter } from "./platform/errors/all-exceptions.filter";
import { HealthModule } from "./platform/health/health.module";
import { LoggingModule } from "./platform/logging/logging.module";
import { MetricsModule } from "./platform/metrics/metrics.module";
import { SecurityModule } from "./platform/security/security.module";
import { PreferencesModule } from "./preferences/preferences.module";
import { RedisModule } from "./redis/redis.module";
import { SettingsModule } from "./settings/settings.module";
import { SourcesModule } from "./sources/sources.module";
import { StoryboardModule } from "./storyboard/storyboard.module";
import { TasteModule } from "./taste/taste.module";
import { WritebackModule } from "./writeback/writeback.module";

@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    PostHogModule,
    MetricsModule,
    SecurityModule,
    DbModule,
    RedisModule,
    AuthzModule,
    SettingsModule,
    AuthModule,
    PreferencesModule,
    BlacklistModule,
    HealthModule,
    SourcesModule,
    CredentialsModule,
    MediaModule,
    PersonalModule,
    PostDetailModule,
    PostListModule,
    WritebackModule,
    EventsModule,
    FollowsModule,
    HistoryModule,
    CatalogModule,
    TasteModule,
    StoryboardModule,
    AdminModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
  ],
})
export class AppModule {}
