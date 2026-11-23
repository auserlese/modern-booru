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

  it("names every missing variable", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL[\s\S]*REDIS_URL[\s\S]*IMAGOR_SECRET/);
  });
});
