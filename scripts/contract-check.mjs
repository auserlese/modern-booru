// Detects API drift in the public Sources: a few polite read requests per Source, parsed by the real adapters.
//
//   pnpm --filter @unibooru/api exec tsx ../../scripts/contract-check.mjs [--only danbooru,e621] [--requests 1]
//
// Run by .github/workflows/contract.yml every week. It is not part of `pnpm test`, `pnpm e2e` or normal CI.
// Read endpoints only, no keys of ours (a Source that needs one is skipped unless the operator passes its key
// in the environment, as the workflow does with repository secrets), one request at a time, a pause between
// requests, and a User-Agent that says what this is. At most `--requests` per Source (default 2: a list, then one Post).
import { sourcePageSchema, sourcePostSchema } from "../apps/api/src/sources/adapter.ts";
import { createRegistry } from "../apps/api/src/sources/registry.ts";
import { MemoryBucketStore } from "../apps/api/src/sources/limits/bucket-store.ts";
import { systemClock } from "../apps/api/src/sources/limits/clock.ts";
import { RateLimiter } from "../apps/api/src/sources/limits/rate-limiter.ts";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);

  return index === -1 ? undefined : args[index + 1];
};

const USER_AGENT =
  process.env.CONTRACT_USER_AGENT ??
  "Unibooru-contract-check/1 (weekly API drift test of a self-hosted booru browser; read-only, a few requests per Source)";
const PAUSE_MS = Number(process.env.CONTRACT_PAUSE_MS ?? 3000);
const REQUESTS = Number(option("requests") ?? 2);
const only = option("only")?.split(",");

const baseUrls = {
  danbooru: "https://danbooru.donmai.us",
  gelbooru: "https://gelbooru.com",
  e621: "https://e621.net",
  yandere: "https://yande.re",
  safebooru: "https://safebooru.org",
  konachan: "https://konachan.net",
};
const credentials =
  process.env.GELBOORU_USER_ID && process.env.GELBOORU_API_KEY
    ? { gelbooru: { kind: "gelbooru", userId: process.env.GELBOORU_USER_ID, apiKey: process.env.GELBOORU_API_KEY } }
    : {};
const MAX_REQUESTS = Number(process.env.CONTRACT_MAX_REQUESTS ?? 24);
let sent = 0;

/** Every upstream request passes here, so the cap holds however many requests an adapter makes for one call. */
const countedFetch = (input, init) => {
  sent += 1;

  if (sent > MAX_REQUESTS) {
    throw new Error(`more than ${MAX_REQUESTS} requests; refusing to send another`);
  }

  return fetch(input, init);
};
const registry = createRegistry({
  fetch: countedFetch,
  limiter: new RateLimiter(new MemoryBucketStore(), systemClock),
  userAgent: USER_AGENT,
  baseUrls,
  credentials,
});

const results = [];
const pause = () => new Promise((done) => setTimeout(done, PAUSE_MS));

async function checkSource(adapter) {
  const id = adapter.info.id;
  const started = sent;

  if (adapter.info.auth === "required" && !credentials[id]) {
    return { id, status: "skipped", detail: "needs a key and none was given" };
  }

  // A Safe mode list: nothing explicit ever crosses this script's output.
  const page = sourcePageSchema.parse(await adapter.listPosts({ query: "", cursor: null, limit: 3, safe: true }));

  if (page.items.length === 0) {
    throw new Error("the front page came back empty");
  }

  const first = page.items[0];

  if (!first.media.thumb[0] || !first.sourceId) {
    throw new Error("a Post without thumbnail or id");
  }

  if (REQUESTS > 1) {
    await pause();
    const again = sourcePostSchema.parse(await adapter.getPost(first.sourceId));

    if (again.id !== first.id) {
      throw new Error(`asked for ${first.id}, got ${again.id}`);
    }
  }

  return { id, status: "ok", detail: `${page.items.length} posts, ${sent - started} request(s)` };
}

/** One line: a schema failure names its first paths (`items.0.media.thumb.0.width`), anything else its message. */
function describe(error) {
  if (error?.issues) {
    return error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
  }

  return error instanceof Error ? error.message.slice(0, 300) : String(error);
}

const report = (result) => process.stdout.write(`${result.status.padEnd(8)} ${result.id.padEnd(10)} ${result.detail}\n`);

for (const adapter of registry.all().filter((item) => !only || only.includes(item.info.id))) {
  try {
    // eslint-disable-next-line no-await-in-loop -- one request at a time, on purpose
    results.push(await checkSource(adapter));
  } catch (error) {
    results.push({ id: adapter.info.id, status: "DRIFT", detail: describe(error) });
  }

  // Logged as soon as it is known, so a run that dies later still says which Sources parsed and which failed.
  report(results.at(-1));

  // eslint-disable-next-line no-await-in-loop -- one request at a time, on purpose
  await pause();
}

const count = (status) => results.filter((result) => result.status === status).length;
const names = (status) => results.filter((result) => result.status === status).map((result) => result.id).join(", ") || "-";

process.stdout.write(`parsed: ${names("ok")}\nfailed: ${names("DRIFT")}\nskipped: ${names("skipped")}\n`);
process.stdout.write(`${count("ok")} parsed, ${count("DRIFT")} failed, ${count("skipped")} skipped; ${sent} request(s) to the Sources in total\n`);
process.exit(results.some((result) => result.status === "DRIFT") ? 1 : 0);
