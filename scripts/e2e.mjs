// Runs the web e2e scripts against the real stack on a fake Danbooru, on its own ports, its own Postgres database and
// its own Redis db, so a `pnpm dev` stack and the dev data are never touched. It starts everything itself (it
// refuses to reuse a server already listening) and stops all of it, on failure and on Ctrl-C too.
//
//   pnpm e2e                       every script
//   pnpm e2e browse personal       only these (apps/web/e2e/<name>.e2e.mjs)
//   E2E_KEEP=1 pnpm e2e auth       leave the fakes, API and web server running; `pnpm e2e:stop` ends them
//
// Needs `.env` (cp .env.example .env), Docker Compose with its services pulled, and Chromium for Playwright.
import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";

import {
  assertPortsFree,
  isolatedUrls,
  LOG_FILE,
  logTail,
  PORTS,
  resetIsolatedData,
  restoreDevImagor,
  root,
  startTracked,
  stopOwn,
  stopOwnAndWait,
} from "./e2e-stack.mjs";

const { api: API_PORT, web: WEB_PORT, fakeDanbooru: FAKE_PORT, fakeGelbooru: FAKE_GELBOORU_PORT } = PORTS;
// The fake CDN must be one host that both imagor (in Docker) and the API (on the host) can resolve. On Linux
// host.docker.internal only resolves inside containers, so use the bridge gateway, which is what it maps to.
const gateway = spawnSync(
  "docker",
  ["network", "inspect", "bridge", "-f", "{{(index .IPAM.Config 0).Gateway}}"],
  { encoding: "utf8" }
).stdout.trim();
const CDN_HOST = `${gateway || "host.docker.internal"}:${FAKE_PORT}`;
// imagor loads Renditions from the fake CDN and the origin route of the API, both on the host.
const GELBOORU_CDN_HOST = `${gateway || "host.docker.internal"}:${FAKE_GELBOORU_PORT}`;
const IMAGOR_SOURCES = `*.donmai.us,${CDN_HOST},${GELBOORU_CDN_HOST},host.docker.internal:${API_PORT}`;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const UNFAKED = "http://127.0.0.1:9";
const keep = Boolean(process.env.E2E_KEEP);
let stopping = false;

const stop = () => {
  stopping = true;

  if (!keep) {
    stopOwn();
    restoreDevImagor();
  }
};

const fail = (message) => {
  process.stderr.write(`e2e: ${message}\n${logTail()}\n`);
  process.exit(1);
};

const start = (label, command, args, options) =>
  startTracked(command, args, {
    ...options,
    onExit: (code) => {
      if (code && !stopping) {
        fail(`${label} exited with ${code}`);
      }
    },
  });

async function waitFor(url, label, ms = 240_000) {
  const deadline = Date.now() + ms;

  while (Date.now() < deadline) {
    try {
      // eslint-disable-next-line no-await-in-loop -- polling is sequential by nature
      if ((await fetch(url)).ok) {
        return;
      }
    } catch {
      /* not up yet */
    }

    // eslint-disable-next-line no-await-in-loop -- polling is sequential by nature
    await new Promise((done) => setTimeout(done, 500));
  }

  fail(`${label} did not answer at ${url} within ${ms / 1000}s`);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", ...options });

  if (result.status !== 0) {
    fail(`\`${command} ${args.join(" ")}\` failed`);
  }
}

// Whatever ends this process (Ctrl-C, a crash, a failed step), the servers it started go with it.
process.once("exit", stop);
process.once("SIGINT", () => process.exit(130));
process.once("SIGTERM", () => process.exit(143));
process.once("SIGHUP", () => process.exit(129));

const available = readdirSync(`${root}apps/web/e2e`)
  .filter((name) => name.endsWith(".e2e.mjs"))
  .map((name) => name.replace(".e2e.mjs", ""));
const order = ["browse", "query", "media", "auth", "personal", "sources", "writeback", "follows", "extras"];
const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : order.filter((name) => available.includes(name));

for (const name of names) {
  if (!available.includes(name)) {
    fail(`no apps/web/e2e/${name}.e2e.mjs (have: ${available.join(", ")})`);
  }
}

try {
  await assertPortsFree(Object.values(PORTS));
} catch (error) {
  fail(error.message);
}

rmSync(LOG_FILE, { force: true });

const docker = spawnSync("docker", ["compose", "up", "-d", "--wait"], {
  cwd: root,
  env: { ...process.env, IMAGOR_ALLOWED_SOURCES: IMAGOR_SOURCES },
  encoding: "utf8",
});

if (docker.status !== 0) {
  fail(
    `docker compose up failed. A stale container from an earlier run can hold the name; remove it with ` +
      `\`docker rm <name>\` (never the volumes) and retry.\n${docker.stderr}`
  );
}

// The compose servers are shared with the dev stack; the data inside is not: another database, another Redis db.
let isolated;

try {
  isolated = isolatedUrls();
  resetIsolatedData();
} catch (error) {
  fail(error.message);
}

const apiEnv = {
  ...isolated,
  API_PORT: String(API_PORT),
  CORS_ORIGINS: BASE_URL,
  AUTH_PUBLIC_URL: `${BASE_URL}/api`,
  DANBOORU_BASE_URL: `http://127.0.0.1:${FAKE_PORT}`,
  GELBOORU_BASE_URL: `http://127.0.0.1:${FAKE_GELBOORU_PORT}`,
  // The Sources without a fake answer nothing here (a closed port), so a feed that asks every Source never reaches the internet.
  E621_BASE_URL: UNFAKED,
  YANDERE_BASE_URL: UNFAKED,
  KONACHAN_BASE_URL: UNFAKED,
  SAFEBOORU_BASE_URL: UNFAKED,
  MEDIA_ORIGIN_BASE_URL: `http://host.docker.internal:${API_PORT}/media/origin`,
  // A fixed throwaway key so "Remember on this account" works; the fake write routes want short retries.
  CREDENTIAL_MASTER_KEY: Buffer.alloc(32, 7).toString("base64"),
  WRITEBACK_MAX_ATTEMPTS: "3",
  WRITEBACK_BACKOFF_MS: "200",
  // Polling is driven by the test-only endpoint, not by waiting an interval.
  FOLLOW_TEST_ENDPOINT: "true",
  // A fake upstream gets a 100x rate limit; the test endpoint also turns the sign-in limits off.
  ALLOW_FAKE_UPSTREAM: "true",
  MEDIA_EXTRA_HOSTS: `${CDN_HOST},${GELBOORU_CDN_HOST}`,
};

start("fake danbooru", "pnpm", ["exec", "tsx", "scripts/fake-danbooru.ts"], {
  cwd: `${root}apps/api`,
  env: { FAKE_EXTRA_POSTS: "90", FAKE_CDN_ORIGIN: `http://${CDN_HOST}`, FAKE_DANBOORU_PORT: String(FAKE_PORT) },
});
start("fake gelbooru", "pnpm", ["exec", "tsx", "scripts/fake-gelbooru.ts"], {
  cwd: `${root}apps/api`,
  env: { FAKE_CDN_ORIGIN: `http://${GELBOORU_CDN_HOST}`, FAKE_GELBOORU_PORT: String(FAKE_GELBOORU_PORT) },
});

await waitFor(`http://127.0.0.1:${FAKE_PORT}/posts.json`, "the fake Danbooru");
await waitFor(
  `http://127.0.0.1:${FAKE_GELBOORU_PORT}/index.php?page=dapi&s=post&q=index&json=1&user_id=4242&api_key=e2e-test-key`,
  "the fake Gelbooru"
);

run("pnpm", ["--filter", "@unibooru/api", "build"], { stdio: ["ignore", "ignore", "inherit"] });
run("pnpm", ["--filter", "@unibooru/api", "db:migrate"], {
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, ...isolated },
});

start("api", "node", ["--env-file=.env", "apps/api/dist/main.cjs"], { env: apiEnv });
await waitFor(`http://127.0.0.1:${API_PORT}/health`, "the API");

start("web", "pnpm", ["--filter", "@unibooru/web", "dev", "--port", String(WEB_PORT), "--strictPort"], {
  env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
});
await waitFor(`${BASE_URL}/`, "the web server");

const scriptEnv = {
  ...process.env,
  E2E_BASE_URL: BASE_URL,
  E2E_FAKE_DANBOORU: `http://127.0.0.1:${FAKE_PORT}`,
};

run("node", ["e2e/warmup.mjs"], { cwd: `${root}apps/web`, env: scriptEnv });

const results = [];

for (const name of names) {
  process.stdout.write(`\n== ${name}\n`);

  const result = spawnSync("node", [`e2e/${name}.e2e.mjs`], {
    cwd: `${root}apps/web`,
    stdio: "inherit",
    env: scriptEnv,
  });

  results.push([name, result.status === 0]);
}

stopping = true;

if (!keep) {
  await stopOwnAndWait(Object.values(PORTS));
}

process.stdout.write(`\n${results.map(([name, ok]) => `${ok ? "PASS" : "FAIL"} ${name}`).join("\n")}\n`);

if (keep) {
  process.stdout.write(`\ne2e: left running on :${API_PORT} (API) and :${WEB_PORT} (web); \`pnpm e2e:stop\` ends it\n`);
}

process.exit(results.every(([, ok]) => ok) ? 0 : 1);
