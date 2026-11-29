import { describe, expect, it } from "vitest";

import { parseEnv } from "./env";

const valid = {
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  REDIS_URL: "redis://localhost:6379",
  IMAGOR_SECRET: "0123456789abcdef0123",
  AUTH_SECRET: "0123456789abcdef0123456789abcdef",
};

describe("parseEnv", () => {
  it("applies defaults and splits CORS origins", () => {
    const env = parseEnv({ ...valid, CORS_ORIGINS: "http://a.test, http://b.test" });

    expect(env.API_PORT).toBe(3000);
    expect(env.CORS_ORIGINS).toEqual(["http://a.test", "http://b.test"]);
    expect(env.SAFE_MODE_LOCKED).toBe(false);
    expect(env.MEDIA_ORIGIN_SOURCES).toEqual([]);
  });

  it("reads the Safe mode lock and the origin-route Sources", () => {
    const env = parseEnv({
      ...valid,
      SAFE_MODE_LOCKED: "true",
      MEDIA_ORIGIN_SOURCES: "danbooru, gelbooru",
    });

    expect(env.SAFE_MODE_LOCKED).toBe(true);
    expect(env.MEDIA_ORIGIN_SOURCES).toEqual(["danbooru", "gelbooru"]);
  });

  it("reads an empty value as not set", () => {
    const env = parseEnv({ ...valid, CREDENTIAL_MASTER_KEY: "", E621_LOGIN: "", API_PORT: "" });

    expect(env.CREDENTIAL_MASTER_KEY).toBeUndefined();
    expect(env.E621_LOGIN).toBeUndefined();
    expect(env.API_PORT).toBe(3000);
  });

  it("names every missing variable", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL[\s\S]*REDIS_URL[\s\S]*IMAGOR_SECRET/);
  });

  describe("in production", () => {
    const production = {
      NODE_ENV: "production",
      DATABASE_URL: "postgres://unibooru:Zq81kd0aL2p@postgres:5432/unibooru",
      REDIS_URL: "redis://redis:6379",
      IMAGOR_SECRET: "b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0",
      AUTH_SECRET: "c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1",
      AUTH_PUBLIC_URL: "https://booru.example.org/api",
      SMTP_URL: "smtps://user:pass@smtp.example.org:465",
      MAIL_FROM: "Unibooru <no-reply@booru.example.org>",
    };

    it("accepts a real configuration", () => {
      expect(parseEnv(production).AUTH_PUBLIC_URL).toBe("https://booru.example.org/api");
    });

    it("refuses the development defaults and says what to fix, all at once", () => {
      expect(() =>
        parseEnv({
          ...production,
          AUTH_SECRET: "dev-only-change-me-auth-secret-0123456789abcdef",
          IMAGOR_SECRET: "dev-only-change-me-imagor-secret-0000000000",
          DATABASE_URL: "postgres://unibooru:unibooru-dev@localhost:5433/unibooru",
          AUTH_PUBLIC_URL: "http://localhost:5173/api",
          SMTP_URL: "smtp://localhost:1025",
          MAIL_FROM: "Unibooru <no-reply@unibooru.local>",
        })
      ).toThrow(/AUTH_SECRET[\s\S]*IMAGOR_SECRET[\s\S]*DATABASE_URL[\s\S]*AUTH_PUBLIC_URL[\s\S]*SMTP_URL[\s\S]*MAIL_FROM/);
    });

    it("refuses development switches unless the smoke test opts in", () => {
      const fake = {
        ...production,
        MEDIA_EXTRA_HOSTS: "fake:8897",
        UPSTREAM_RATE_SCALE: "100",
        DANBOORU_BASE_URL: "http://fake:8897",
      };

      expect(() => parseEnv(fake)).toThrow(/MEDIA_EXTRA_HOSTS[\s\S]*UPSTREAM_RATE_SCALE[\s\S]*DANBOORU_BASE_URL/);
      expect(parseEnv({ ...fake, ALLOW_FAKE_UPSTREAM: "true" }).MEDIA_EXTRA_HOSTS).toEqual(["fake:8897"]);
    });

    it("refuses a localhost address, except in the smoke test", () => {
      const local = { ...production, AUTH_PUBLIC_URL: "https://localhost:18443/api" };

      expect(() => parseEnv(local)).toThrow(/AUTH_PUBLIC_URL: must be the public address/);
      expect(parseEnv({ ...local, ALLOW_FAKE_UPSTREAM: "true" }).ALLOW_FAKE_UPSTREAM).toBe(true);
    });

    it("leaves development alone", () => {
      expect(() => parseEnv({ ...valid, DANBOORU_BASE_URL: "http://localhost:8897" })).not.toThrow();
    });
  });
});

describe("platform variables", () => {
  it("has working defaults", () => {
    const env = parseEnv(valid);

    expect(env).toMatchObject({
      NODE_ENV: "development",
      LOG_LEVEL: "info",
      LOG_FORMAT: "auto",
      SLOW_REQUEST_MS: 1000,
      TRUST_PROXY: "false",
      REQUEST_TIMEOUT_MS: 30_000,
      SHUTDOWN_TIMEOUT_SECONDS: 25,
      GLOBAL_RATE_LIMIT_PER_MINUTE: 1200,
    });
    expect(env.OPENAPI_ENABLED).toBeUndefined();
    expect(env.METRICS_TOKEN).toBeUndefined();
  });

  it("names every bad value in one readable message", () => {
    expect(() => parseEnv({ ...valid, LOG_LEVEL: "loud", METRICS_TOKEN: "short", REQUEST_TIMEOUT_MS: "-1" })).toThrow(
      /Invalid environment variables:\n(?=[\s\S]*LOG_LEVEL)(?=[\s\S]*METRICS_TOKEN)(?=[\s\S]*REQUEST_TIMEOUT_MS)/
    );
  });

  it("refuses pretty logs in production", () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: "production", LOG_FORMAT: "pretty" })).toThrow(/LOG_FORMAT/);
  });
});
