// Runs the web e2e scripts against the real stack on a fake Danbooru, starting what is missing and
// stopping only what it started.
//
//   pnpm e2e                       every script
//   pnpm e2e browse personal       only these (apps/web/e2e/<name>.e2e.mjs)
//   E2E_KEEP=1 pnpm e2e auth       leave the fake upstream, API and web server running afterwards
//
// Needs `.env` (cp .env.example .env), Docker Compose with its services pulled, and Chromium for Playwright.
import { spawn, spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const FAKE_PORT = 8897;
const FAKE_GELBOORU_PORT = 8898;
const API_PORT = 3000;
const WEB_PORT = 5173;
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
const children = [];

const fail = (message) => {
  process.stderr.write(`e2e: ${message}\n`);
  stop();
  process.exit(1);
};

let stopping = false;

const stop = () => {
  if (process.env.E2E_KEEP) {
    return;
  }

  stopping = true;

  // Each child leads its own process group, so `pnpm`, the shell and the dev server under it all get the signal,
  // not just the process we spawned (killing only that one left Vite running).
  for (const child of children) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  }
};

const listening = (port) =>
  new Promise((resolve) => {
    const socket = connect({ port, host: "127.0.0.1" });

    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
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

function start(label, command, args, env, cwd = root) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "inherit"],
    detached: true,
  });

  child.once("exit", (code) => {
    if (code && !stopping) {
      fail(`${label} exited with ${code}`);
    }
  });
  children.push(child);
}

process.once("SIGINT", () => process.exit(130));
process.once("SIGTERM", () => process.exit(143));
// Whatever ends this process (a crash included), the servers it started go with it.
process.once("exit", stop);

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

if (!(await listening(FAKE_PORT))) {
  start(
    "fake danbooru",
    "pnpm",
    ["exec", "tsx", "scripts/fake-danbooru.ts"],
    { FAKE_EXTRA_POSTS: "90", FAKE_CDN_ORIGIN: `http://${CDN_HOST}` },
    `${root}apps/api`
  );
}

if (!(await listening(FAKE_GELBOORU_PORT))) {
  start(
    "fake gelbooru",
    "pnpm",
    ["exec", "tsx", "scripts/fake-gelbooru.ts"],
    { FAKE_CDN_ORIGIN: `http://${GELBOORU_CDN_HOST}` },
    `${root}apps/api`
  );
}

await waitFor(`http://127.0.0.1:${FAKE_PORT}/posts.json`, "the fake Danbooru");
await waitFor(
  `http://127.0.0.1:${FAKE_GELBOORU_PORT}/index.php?page=dapi&s=post&q=index&json=1&user_id=4242&api_key=e2e-test-key`,
  "the fake Gelbooru"
);

run("pnpm", ["--filter", "@nocturne/api", "build"], { stdio: ["ignore", "ignore", "inherit"] });
run("pnpm", ["--filter", "@nocturne/api", "db:migrate"], { stdio: ["ignore", "ignore", "inherit"] });

if (await listening(API_PORT)) {
  process.stdout.write(`e2e: reusing the API already on :${API_PORT}\n`);
} else {
  start(
    "api",
    "node",
    ["--env-file=.env", "apps/api/dist/main.cjs"],
    {
      DANBOORU_BASE_URL: `http://127.0.0.1:${FAKE_PORT}`,
      GELBOORU_BASE_URL: `http://127.0.0.1:${FAKE_GELBOORU_PORT}`,
      CREDENTIAL_TTL_SECONDS: "600",
      // A fixed throwaway key so "Remember on this account" works; the fake write routes want short retries.
      CREDENTIAL_MASTER_KEY: Buffer.alloc(32, 7).toString("base64"),
      WRITEBACK_MAX_ATTEMPTS: "3",
      WRITEBACK_BACKOFF_MS: "200",
      // Polling is driven by the test-only endpoint, not by waiting an interval.
      FOLLOW_TEST_ENDPOINT: "true",
      UPSTREAM_RATE_SCALE: "100",
      AUTH_RATE_LIMIT: "false",
      MEDIA_EXTRA_HOSTS: `${CDN_HOST},${GELBOORU_CDN_HOST}`,
    }
  );
}

await waitFor(`http://127.0.0.1:${API_PORT}/health`, "the API");

if (await listening(WEB_PORT)) {
  process.stdout.write(`e2e: reusing the web server already on :${WEB_PORT}\n`);
} else {
  start("web", "pnpm", ["--filter", "@nocturne/web", "dev"], {});
}

await waitFor(`http://localhost:${WEB_PORT}/`, "the web server");

run("node", ["e2e/warmup.mjs"], { cwd: `${root}apps/web` });

const results = [];

for (const name of names) {
  process.stdout.write(`\n== ${name}\n`);

  const result = spawnSync("node", [`e2e/${name}.e2e.mjs`], {
    cwd: `${root}apps/web`,
    stdio: "inherit",
    env: process.env,
  });

  results.push([name, result.status === 0]);
}

stop();
process.stdout.write(`\n${results.map(([name, ok]) => `${ok ? "PASS" : "FAIL"} ${name}`).join("\n")}\n`);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
