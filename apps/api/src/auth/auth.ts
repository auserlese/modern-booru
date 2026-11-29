import { inspect } from "node:util";

import { Logger } from "@nestjs/common";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth";
import { username } from "better-auth/plugins";

import { z } from "zod";

import type { Env } from "../config/env";
import type { Database } from "../db/db.module";
import * as schema from "../db/schema";
import type { Mailer } from "./mailer";
import { hashPassword, verifyPassword } from "./password";
import { resetPasswordMessage, verifyEmailMessage } from "./templates";
import { inSeconds, TIME_UNIT } from "../platform/duration";

const logger = new Logger("Auth");

/** Better Auth writes to the console on its own; this sends its lines through the app's logger (JSON, request id, masking). */
const betterAuthLog = new Logger("BetterAuth");

function authLogLine(message: string, args: unknown[]): string {
  const detail = args.map((arg) => (arg instanceof Error ? `${arg.name}: ${arg.message}` : inspect(arg, { depth: 2, breakLength: Infinity })));

  return [message, ...detail].join(" ").slice(0, 2000);
}

/** Not awaited by callers: response time must not tell an existing address from a new one. */
function deliver(send: Promise<void>) {
  send.catch((error: unknown) => {
    logger.error(`Mail delivery failed: ${error instanceof Error ? error.message : "unknown"}`);
  });
}

const signUpBody = z.object({ adultConfirmed: z.literal(true) });

export type AuthEnv = Pick<
  Env,
  "AUTH_SECRET" | "AUTH_PUBLIC_URL" | "AUTH_RATE_LIMIT" | "AUTH_IP_HEADER" | "CORS_ORIGINS"
>;

/** The public URL split the way Better Auth wants it: an origin, and the path its routes live under. */
export function authLocation(publicUrl: string) {
  const url = new URL(publicUrl);
  const prefix = url.pathname.replace(/\/+$/, "");

  return {
    origin: url.origin,
    prefix,
    basePath: `${prefix}/auth`,
    secure: url.protocol === "https:",
  };
}

const USERNAME = /^[a-z0-9_.]+$/i;

/**
 * Better Auth for Accounts (ADR 0004). Argon2id replaces its scrypt default. The session cookie is httpOnly and
 * SameSite=Lax, and Secure whenever the public URL is https. Better Auth also checks the Origin header of every
 * cookie-carrying request against `trustedOrigins`, which is the CSRF defence for the cookie-authenticated routes.
 */
export function createAuth(env: AuthEnv, db: Database, mailer: Mailer) {
  const { origin, basePath, secure } = authLocation(env.AUTH_PUBLIC_URL);
  return betterAuth({
    appName: "Unibooru",
    secret: env.AUTH_SECRET,
    baseURL: origin,
    basePath,
    trustedOrigins: [origin, ...env.CORS_ORIGINS],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: inSeconds(1, TIME_UNIT.HOUR),
      password: { hash: hashPassword, verify: verifyPassword },
      sendResetPassword: ({ user, url }) => {
        deliver(mailer.send(resetPasswordMessage(user.email, user.name, url)));

        return Promise.resolve();
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: ({ user, url }) => {
        deliver(mailer.send(verifyEmailMessage(user.email, user.name, url)));

        return Promise.resolve();
      },
    },
    plugins: [
      username({
        minUsernameLength: 3,
        maxUsernameLength: 24,
        usernameValidator: (value) => USERNAME.test(value),
      }),
    ],
    user: {
      additionalFields: {
        adultConfirmed: { type: "boolean", required: true, defaultValue: false, input: true },
      },
    },
    hooks: {
      before: createAuthMiddleware((ctx) => {
        if (ctx.path === "/sign-up/email" && !signUpBody.safeParse(ctx.body).success) {
          throw new APIError("BAD_REQUEST", {
            code: "ADULT_CONFIRMATION_REQUIRED",
            message: "You must confirm you are 18 or older.",
          });
        }

        return Promise.resolve();
      }),
    },
    logger: {
      log: (level, message, ...args) => {
        const line = authLogLine(message, args);

        if (level === "error") {
          betterAuthLog.error(line);
        } else if (level === "warn") {
          betterAuthLog.warn(line);
        } else if (level === "debug") {
          betterAuthLog.debug(line);
        } else {
          betterAuthLog.log(line);
        }
      },
    },
    disabledPaths: ["/is-username-available"],
    advanced: {
      // Explicit: Better Auth turns both checks off when NODE_ENV is "test", and nothing here may inherit that.
      disableCSRFCheck: false,
      disableOriginCheck: false,
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure },
      ipAddress: { ipAddressHeaders: [env.AUTH_IP_HEADER] },
    },
    rateLimit: {
      enabled: env.AUTH_RATE_LIMIT,
      window: 60,
      max: 120,
      customRules: {
        "/sign-in/email": { window: inSeconds(1, TIME_UNIT.MINUTE), max: 10 },
        "/sign-in/username": { window: inSeconds(1, TIME_UNIT.MINUTE), max: 10 },
        "/sign-up/email": { window: inSeconds(1, TIME_UNIT.HOUR), max: 10 },
        "/request-password-reset": { window: inSeconds(1, TIME_UNIT.HOUR), max: 5 },
        "/send-verification-email": { window: inSeconds(1, TIME_UNIT.HOUR), max: 5 },
        "/get-session": false,
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
