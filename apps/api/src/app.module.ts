import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { ZodSerializerInterceptor, ZodValidationPipe } from "nestjs-zod";

import { AuthModule } from "./auth/auth.module";
import { ConfigModule } from "./config/config.module";
import { CredentialsModule } from "./credentials/credentials.module";
import { DbModule } from "./db/db.module";
import { FollowsModule } from "./follows/follows.module";
import { HealthModule } from "./health/health.module";
import { MediaModule } from "./media/media.module";
import { BlacklistModule } from "./personal/blacklist.module";
import { PersonalModule } from "./personal/personal.module";
import { PreferencesModule } from "./preferences/preferences.module";
import { RedisModule } from "./redis/redis.module";
import { SourcesModule } from "./sources/sources.module";
import { WritebackModule } from "./writeback/writeback.module";

@Module({
  imports: [
    ConfigModule,
    DbModule,
    RedisModule,
    AuthModule,
    PreferencesModule,
    BlacklistModule,
    HealthModule,
    SourcesModule,
    CredentialsModule,
    MediaModule,
    PersonalModule,
    WritebackModule,
    FollowsModule,
  ],
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
  ],
})
export class AppModule {}
