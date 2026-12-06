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
    expect(env.ADMIN_EMAILS).toEqual([]);
    expect(env.MEDIA_ORIGIN_SOURCES).toEqual([]);
  });

  it("reads the admin addresses and the origin-route Sources", () => {
    const env = parseEnv({
      ...valid,
      ADMIN_EMAILS: "Root@Example.test, ops@example.test",
      MEDIA_ORIGIN_SOURCES: "danbooru, gelbooru",
    });

    expect(env.ADMIN_EMAILS).toEqual(["root@example.test", "ops@example.test"]);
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
        DANBOORU_BASE_URL: "http://fake:8897",
      };

      expect(() => parseEnv(fake)).toThrow(/MEDIA_EXTRA_HOSTS[\s\S]*DANBOORU_BASE_URL/);
      expect(parseEnv({ ...fake, ALLOW_FAKE_UPSTREAM: "true" }).MEDIA_EXTRA_HOSTS).toEqual(["fake:8897"]);
      expect(parseEnv({ ...fake, ALLOW_FAKE_UPSTREAM: "true" }).UPSTREAM_RATE_SCALE).toBe(100);
      expect(parseEnv(valid).UPSTREAM_RATE_SCALE).toBe(1);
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
    expect(() => parseEnv({ ...valid, LOG_LEVEL: "loud", METRICS_TOKEN: "short", API_PORT: "0" })).toThrow(
      /Invalid environment variables:\n(?=[\s\S]*LOG_LEVEL)(?=[\s\S]*METRICS_TOKEN)(?=[\s\S]*API_PORT)/
    );
  });

  it("refuses pretty logs in production", () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: "production", LOG_FORMAT: "pretty" })).toThrow(/LOG_FORMAT/);
  });
});

describe("storyboard variables", () => {
  const s3 = { S3_ENDPOINT: "http://s3:8333", S3_ACCESS_KEY_ID: "unibooru", S3_SECRET_ACCESS_KEY: "Zq81kd0aL2pXv7" };

  it("is off without an endpoint, with defaults that need no setting", () => {
    const env = parseEnv(valid);

    expect(env.S3_ENDPOINT).toBeUndefined();
    expect(env).toMatchObject({
      S3_REGION: "us-east-1",
      S3_BUCKET: "unibooru",
      S3_FORCE_PATH_STYLE: true,
      STORYBOARD_WORKER: true,
      STORYBOARD_MAX_BYTES: 268_435_456,
      FFMPEG_PATH: "ffmpeg",
      FFPROBE_PATH: "ffprobe",
    });
  });

  it("reads an endpoint with its keys and overrides", () => {
    const env = parseEnv({ ...valid, ...s3, S3_FORCE_PATH_STYLE: "false", STORYBOARD_MAX_BYTES: "1048576" });

    expect(env).toMatchObject({ ...s3, S3_FORCE_PATH_STYLE: false, STORYBOARD_MAX_BYTES: 1_048_576 });
  });

  it("refuses an endpoint without both keys", () => {
    expect(() => parseEnv({ ...valid, S3_ENDPOINT: s3.S3_ENDPOINT, S3_ACCESS_KEY_ID: "unibooru" })).toThrow(
      /S3_SECRET_ACCESS_KEY: both are required/
    );
  });

  it("refuses a placeholder secret key in production, and ignores it while storyboards are off", () => {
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

    expect(() => parseEnv({ ...production, ...s3, S3_SECRET_ACCESS_KEY: "dev-only-change-me" })).toThrow(
      /S3_SECRET_ACCESS_KEY: must be a generated secret/
    );
    expect(parseEnv({ ...production, ...s3 }).S3_ENDPOINT).toBe("http://s3:8333");
    expect(parseEnv({ ...production, S3_SECRET_ACCESS_KEY: "dev-only-change-me" }).S3_ENDPOINT).toBeUndefined();
  });
});
