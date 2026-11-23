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
    SAFE_MODE_LOCKED: false,
    AUTH_SECRET: "test-auth-secret-0123456789abcdef0123456789",
    AUTH_PUBLIC_URL: "http://localhost:5173/api",
    AUTH_RATE_LIMIT: false,
    AUTH_IP_HEADER: "x-forwarded-for",
    SMTP_URL: "smtp://localhost:1025",
    MAIL_FROM: "Nocturne <no-reply@nocturne.local>",
    DANBOORU_BASE_URL: "https://danbooru.donmai.us",
    GELBOORU_BASE_URL: "https://gelbooru.com",
    E621_BASE_URL: "https://e621.net",
    YANDERE_BASE_URL: "https://yande.re",
    KONACHAN_BASE_URL: "https://konachan.net",
    SAFEBOORU_BASE_URL: "https://safebooru.org",
    CREDENTIAL_TTL_SECONDS: 3600,
    UPSTREAM_RATE_SCALE: 1,
    COLLECTION_SNAPSHOT_TTL_SECONDS: 86_400,
    UPSTREAM_USER_AGENT: "Nocturne-test",
    ...overrides,
  };
}
