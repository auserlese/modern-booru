/* eslint-disable no-await-in-loop -- the steps run in order, which is what is being measured */
// Measures the upstream cache against a fake Danbooru behind a counting proxy, through the built API.
//
//   node --env-file=.env scripts/prove-upstream-cache.mjs
//
// Own ports (fake 8941, counter 8942, API 3341), own Postgres database and Redis db 7; the dev data is never opened and
// nothing on :3000 is touched. Each line prints the number of requests the Source really received.
//
//   1. 10 identical requests in a row          -> 1 upstream call
//   2. 20 identical requests at once            -> 1 upstream call (single flight)
//   3. the same request with a reader's own key -> its own entry: 1 more call, then cached
//   4. a Post that does not exist               -> 1 call for 3 requests (negative cache)
//   5. response headers: Cache-Control, ETag, Vary and a 304 on If-None-Match
//   6. comments                                 -> cached, and a comment posted drops the writer's copy
//   7. a Source that answers 429 + Retry-After  -> 1 call for 5 requests (backoff), 429 reaches the caller with the wait
import { spawn, spawnSync } from "node:child_process";
import { createServer, request as httpRequest } from "node:http";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

import { listening } from "./e2e-stack.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const PORTS = { fake: 8941, counter: 8942, api: 3341 };
const DATABASE = "unibooru_cache_audit";
const REDIS_DB = 7;
const api = `http://127.0.0.1:${PORTS.api}`;
const KEY = { user: "e2e-user", key: "e2e-danbooru-key" };
const children = [];

const sh = (args) => spawnSync("docker", ["compose", ...args], { cwd: root, encoding: "utf8" });
const redisUrl = (url) => Object.assign(new URL(url), { pathname: `/${REDIS_DB}` }).href;
const databaseUrl = (url) => Object.assign(new URL(url), { pathname: `/${DATABASE}` }).href;

assert(process.env.DATABASE_URL && process.env.REDIS_URL, "run with node --env-file=.env");
assert(new URL(process.env.REDIS_URL).pathname !== `/${REDIS_DB}`, "REDIS_URL already selects the proof's db");

function cleanup() {
  for (const child of children) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* gone */
    }
  }
}

process.once("exit", cleanup);
process.once("SIGINT", () => process.exit(130));

function start(command, args, env, cwd = root) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit"], detached: true });

  children.push(child);
}

async function waitFor(url) {
  for (let attempt = 0; attempt < 240; attempt++) {
    try {
      if ((await fetch(url)).ok) {
        return;
      }
    } catch {
      /* not up yet */
    }

    await new Promise((done) => setTimeout(done, 500));
  }

  throw new Error(`no answer at ${url}`);
}

/** Counts what reaches the fake, and answers 429 on demand. */
const seen = [];
let tooMany = 0;

const counter = createServer((req, res) => {
  if (req.url === "/__429") {
    tooMany = 1000;
    res.end("ok");
    return;
  }

  if (req.url === "/__ok") {
    tooMany = 0;
    res.end("ok");
    return;
  }

  seen.push(`${req.method} ${req.url.split("?")[0]}`);

  if (tooMany > 0 && req.url.startsWith("/posts.json")) {
    res.writeHead(429, { "retry-after": "30" }).end("slow down");
    return;
  }

  const forward = httpRequest({ host: "127.0.0.1", port: PORTS.fake, path: req.url, method: req.method, headers: req.headers }, (answer) => {
    res.writeHead(answer.statusCode, answer.headers);
    answer.pipe(res);
  });

  req.pipe(forward);
});

const posts = (q) => `/posts?source=danbooru&q=${encodeURIComponent(q)}&limit=5`;
const count = (needle) => seen.filter((path) => path.includes(needle)).length;
const step = (message) => process.stdout.write(`ok  ${message}\n`);
const call = (path, init = {}) => fetch(`${api}${path}`, { redirect: "manual", ...init });

try {
  for (const port of Object.values(PORTS)) {
    assert(!(await listening(port)), `:${port} is taken`);
  }

  counter.listen(PORTS.counter, "127.0.0.1");
  assert.equal(spawnSync("pnpm", ["--filter", "@unibooru/api", "build"], { cwd: root, stdio: ["ignore", "ignore", "inherit"] }).status, 0, "api build failed");
  const user = process.env.POSTGRES_USER ?? "unibooru";

  for (const sql of [`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`, `CREATE DATABASE ${DATABASE}`]) {
    assert.equal(sh(["exec", "-T", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-U", user, "-d", "postgres", "-c", sql]).status, 0, sql);
  }

  assert.equal(sh(["exec", "-T", "redis", "redis-cli", "-n", String(REDIS_DB), "flushdb"]).status, 0, "flush db 7");

  const env = { DATABASE_URL: databaseUrl(process.env.DATABASE_URL), REDIS_URL: redisUrl(process.env.REDIS_URL) };

  assert.equal(
    spawnSync("pnpm", ["--filter", "@unibooru/api", "db:migrate"], { cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit"] }).status,
    0,
    "migrate"
  );
  start("pnpm", ["exec", "tsx", "scripts/fake-danbooru.ts"], { FAKE_DANBOORU_PORT: String(PORTS.fake) }, `${root}apps/api`);
  start("node", ["apps/api/dist/main.cjs"], {
    ...env,
    API_PORT: String(PORTS.api),
    DANBOORU_BASE_URL: `http://127.0.0.1:${PORTS.counter}`,
    UPSTREAM_RATE_SCALE: "100",
    AUTH_RATE_LIMIT: "false",
    CORS_ORIGINS: "http://localhost:5173",
  });
  await waitFor(`${api}/health`);
  await waitFor(`http://127.0.0.1:${PORTS.fake}/posts.json`);

  seen.length = 0;
  for (let i = 0; i < 10; i++) {
    assert.equal((await call(posts("scenery"))).status, 200);
  }

  const sequential = count("/posts.json");

  assert.equal(sequential, 1, `10 identical sequential requests made ${sequential} posts.json calls`);
  step(`10 identical sequential requests -> ${sequential} upstream posts.json call`);

  seen.length = 0;
  const burst = await Promise.all(Array.from({ length: 20 }, () => call(posts("landscape"))));

  assert(burst.every((response) => response.status === 200));
  assert.equal(count("/posts.json"), 1, `20 concurrent requests made ${count("/posts.json")} calls`);
  step(`20 concurrent identical requests -> ${count("/posts.json")} upstream posts.json call (single flight)`);

  const connected = await call("/credentials/danbooru", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:5173" },
    body: JSON.stringify(KEY),
  });

  assert.equal(connected.status, 200, `connect: ${connected.status}`);
  const cookie = connected.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");

  seen.length = 0;
  assert.equal((await call(posts("scenery"), { headers: { cookie } })).status, 200);
  assert.equal((await call(posts("scenery"), { headers: { cookie } })).status, 200);
  assert.equal(count("/posts.json"), 1, "a reader's own key shares the anonymous entry, or is not cached");
  step(`same query with the reader's own key -> its own entry: ${count("/posts.json")} call for 2 requests; the anonymous entry stays separate`);

  seen.length = 0;
  const missing = [];

  for (let i = 0; i < 3; i++) {
    missing.push((await call("/posts/danbooru:999999999")).status);
  }

  assert.deepEqual(missing, [404, 404, 404]);
  assert.equal(count("/posts/999999999"), 1, `${count("/posts/999999999")} calls for a missing Post`);
  step(`3 requests for a Post that does not exist -> 404 x3, ${count("/posts/999999999")} upstream call (negative cache)`);

  seen.length = 0;
  const first = await call(posts("headers"));
  const etag = first.headers.get("etag");

  assert.equal(first.headers.get("cache-control"), "private, no-cache");
  assert.match(first.headers.get("vary") ?? "", /Cookie/);
  assert(etag);
  const revalidated = await call(posts("headers"), { headers: { "if-none-match": etag } });

  assert.equal(revalidated.status, 304);
  assert.equal((await revalidated.text()).length, 0);
  assert.equal(count("/posts.json"), 1);
  step(`GET /posts -> Cache-Control "${first.headers.get("cache-control")}", Vary "${first.headers.get("vary")}", ETag ${etag}; If-None-Match -> 304 with no body, still ${count("/posts.json")} upstream call`);

  const tag = await call("/tags/autocomplete?source=danbooru&q=sce");

  step(`GET /tags/autocomplete -> Cache-Control "${tag.headers.get("cache-control")}"`);
  step(`GET /sources -> Cache-Control "${(await call("/sources")).headers.get("cache-control")}"`);

  seen.length = 0;
  const commentsPath = "/posts/danbooru:12607104/comments";

  await call(commentsPath, { headers: { cookie } });
  await call(commentsPath, { headers: { cookie } });
  assert.equal(count("GET /comments.json"), 1);
  const sent = await call(commentsPath, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:5173", cookie },
    body: JSON.stringify({ body: "cache proof" }),
  });

  assert.equal(sent.status, 204, `comment POST ${sent.status}`);
  const after = await (await call(commentsPath, { headers: { cookie } })).json();

  assert(after.items.some((item) => item.body === "cache proof"));
  assert.equal(count("GET /comments.json"), 2);
  step("comments: 2 reads -> 1 upstream call; after posting one the writer's list is read again and shows it");

  await fetch(`http://127.0.0.1:${PORTS.counter}/__429`);
  seen.length = 0;
  const limited = [];

  for (let i = 0; i < 5; i++) {
    limited.push(await call(posts(`nope${i}`)));
  }

  assert(limited.every((response) => response.status === 429), `statuses ${limited.map((r) => r.status).join(",")}`);
  const body = await limited.at(-1).json();

  assert.equal(count("/posts.json"), 1, `${count("/posts.json")} calls reached a Source that said 429`);
  assert(body.retryAfterSeconds > 0 && body.retryAfterSeconds <= 30);
  step(`5 requests while the Source answers 429 + Retry-After 30 -> ${count("/posts.json")} upstream call; callers get 429 with retryAfterSeconds=${String(body.retryAfterSeconds)}`);


  process.stdout.write("prove-upstream-cache: all claims hold\n");
} catch (error) {
  process.stderr.write(`prove-upstream-cache FAILED: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}

process.exit(process.exitCode ?? 0);
