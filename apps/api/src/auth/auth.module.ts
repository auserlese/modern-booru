import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import type { Database } from "../db/db.module";
import { DB } from "../db/tokens";
import { type Auth, createAuth } from "./auth";
import { AuthController } from "./auth.controller";
import { createSmtpMailer, type Mailer } from "./mailer";
import { MeController } from "./me.controller";
import { SessionGuard } from "./session.guard";
import { AUTH, MAILER } from "./tokens";
import { MemoryUserRateStore, USER_RATE_STORE, UserRateLimitGuard } from "./user-rate-limit";
import { AuthzGuard } from "../authz/authz.guard";

@Global()
@Module({
  controllers: [AuthController, MeController],
  providers: [
    {
      provide: MAILER,
      inject: [ENV],
      useFactory: (env: Env) => createSmtpMailer(env.SMTP_URL, env.MAIL_FROM),
    },
    {
      provide: AUTH,
      inject: [ENV, DB, MAILER],
      useFactory: (env: Env, db: Database, mailer: Mailer): Auth => createAuth(env, db, mailer),
    },
    { provide: USER_RATE_STORE, useFactory: () => new MemoryUserRateStore() },
    // Order matters: the session is resolved before the per-Account limit reads it, and a denied call still counts against the limit.
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: UserRateLimitGuard },
    { provide: APP_GUARD, useClass: AuthzGuard },
  ],
  exports: [AUTH],
})
export class AuthModule {}
