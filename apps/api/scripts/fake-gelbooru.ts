import { startFakeBooru } from "../test/fake-boorus";

// Dev helper for the sources e2e: a Gelbooru that accepts user 4242 with key e2e-test-key and refuses every other.
//   FAKE_CDN_ORIGIN=http://172.17.0.1:8898 tsx scripts/fake-gelbooru.ts

const port = Number(process.env.FAKE_GELBOORU_PORT ?? 8898);
const fake = await startFakeBooru("gelbooru", {
  port,
  key: { user: "4242", secret: "e2e-test-key" },
  ...(process.env.FAKE_CDN_ORIGIN ? { cdnOrigin: process.env.FAKE_CDN_ORIGIN } : {}),
});

process.stdout.write(`fake gelbooru on ${fake.url}\n`);
