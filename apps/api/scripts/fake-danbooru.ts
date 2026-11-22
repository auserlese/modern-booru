import { startFakeDanbooru } from "../test/fake-danbooru";

// Dev helper for driving the web app without touching Danbooru:
//   FAKE_CDN_ORIGIN=http://host.docker.internal:8897 tsx scripts/fake-danbooru.ts
const port = Number(process.env.FAKE_DANBOORU_PORT ?? 8897);
const fake = await startFakeDanbooru({
  port,
  extraPosts: Number(process.env.FAKE_EXTRA_POSTS ?? 0),
  ...(process.env.FAKE_CDN_ORIGIN ? { cdnOrigin: process.env.FAKE_CDN_ORIGIN } : {}),
});

process.stdout.write(`fake danbooru on ${fake.url}\n`);
