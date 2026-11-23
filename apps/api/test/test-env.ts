import type { Env } from "../src/config/env";

export function testEnv(overrides: Partial<Env> = {}): Env {
  return {
    API_HOST: "127.0.0.1",
    API_PORT: 0,
    DATABASE_URL: "postgres://unused",
    REDIS_URL: "redis://unused",
    CORS_ORIGINS: [],
    IMAGOR_SECRET: "test-secret-0123456789",
    IMAGOR_PUBLIC_BASE_URL: "/img",
    MEDIA_ORIGIN_SOURCES: [],
    MEDIA_EXTRA_HOSTS: [],
    MEDIA_ORIGIN_BASE_URL: "http://api.internal/media/origin",
    SAFE_MODE_ENFORCED: true,
    DANBOORU_BASE_URL: "https://danbooru.donmai.us",
    UPSTREAM_RATE_SCALE: 1,
    UPSTREAM_USER_AGENT: "Nocturne-test",
    ...overrides,
  };
}
