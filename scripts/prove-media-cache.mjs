/* eslint-disable no-await-in-loop -- the steps run in order, which is what is being measured */
// Measures the image path: API-signed Rendition URLs, imagor (the real compose service, storage and cache headers as shipped),
// the prod nginx config in front of it, and video Range requests.
//
//   node --env-file=.env scripts/prove-media-cache.mjs
//
// Everything is its own: compose project `unibooru-cache-audit` (an imagor with fresh volumes on :18951, removed afterwards),
// a second imagor without the original store as the "before" (:18953), the fake Danbooru (:8951) behind a counting proxy that
// stands in for the Source's CDN (:8952), the built API (:3351, Postgres database `unibooru_cache_audit`, Redis db 7) and the
// prod nginx image on :18952. The dev stack is never touched. Needs Docker, `.env` and the nginx image used by apps/web/Dockerfile.
import { spawn, spawnSync } from "node:child_process";
import { createServer, request as httpRequest } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

import { listening } from "./e2e-stack.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const PORTS = { fake: 8951, cdn: 8952, api: 3351, imagor: 18951, nginx: 18952, imagorBefore: 18953 };
/** Time a viewer takes between one Rendition and the next (a click, a resize), long enough for imagor's background save. */
const SETTLE_MS = 300;
const PROJECT = "unibooru-cache-audit";
const DATABASE = "unibooru_cache_audit";
const REDIS_DB = 7;
const NGINX_IMAGE = "nginxinc/nginx-unprivileged:1.29-alpine";
const gateway = spawnSync("docker", ["network", "inspect", "bridge", "-f", "{{(index .IPAM.Config 0).Gateway}}"], { encoding: "utf8" }).stdout.trim() || "172.17.0.1";
const CDN_HOST = `${gateway}:${PORTS.cdn}`;
const api = `http://127.0.0.1:${PORTS.api}`;
const children = [];
const containers = [];
let composeUp = false;

assert(process.env.DATABASE_URL && process.env.REDIS_URL && process.env.IMAGOR_SECRET, "run with node --env-file=.env");

const docker = (...args) => spawnSync("docker", args, { cwd: root, encoding: "utf8" });
const withPath = (url, pathname) => Object.assign(new URL(url), { pathname }).href;

function cleanup() {
  for (const child of children) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* gone */
    }
  }

  for (const name of containers) {
    docker("rm", "-f", name);
  }

  if (composeUp) {
    composeUp = false;
    docker("compose", "-p", PROJECT, "-f", "docker-compose.yml", "down", "-v", "--remove-orphans");
  }
}

process.once("exit", cleanup);
process.once("SIGINT", () => process.exit(130));

function start(command, args, env, cwd = root) {
  children.push(spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit"], detached: true }));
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

/** The Source's CDN as imagor sees it: the fake, behind a proxy that counts every file it serves. */
const files = [];
const cdn = createServer((req, res) => {
  const forward = httpRequest({ host: "127.0.0.1", port: PORTS.fake, path: req.url, method: req.method, headers: req.headers }, (answer) => {
    if (req.method === "GET") {
      files.push(req.url);
    }

    res.writeHead(answer.statusCode, answer.headers);
    answer.pipe(res);
  });

  req.pipe(forward);
});

const step = (message) => process.stdout.write(`ok  ${message}\n`);
const fetched = async (url, init) => {
  const started = performance.now();
  const response = await fetch(url, init);
  const bytes = Buffer.from(await response.arrayBuffer());

  return { response, bytes, ms: performance.now() - started };
};
const imagor = (port) => (url) => `http://127.0.0.1:${port}${url.slice(4)}`;
const header = (response, name) => response.headers.get(name) ?? "(none)";
const rows = [];

try {
  for (const port of Object.values(PORTS)) {
    assert(!(await listening(port)), `:${port} is taken`);
  }

  cdn.listen(PORTS.cdn, "0.0.0.0");
  assert.equal(spawnSync("pnpm", ["--filter", "@unibooru/api", "build"], { cwd: root, stdio: ["ignore", "ignore", "inherit"] }).status, 0, "api build failed");

  const user = process.env.POSTGRES_USER ?? "unibooru";

  for (const sql of [`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`, `CREATE DATABASE ${DATABASE}`]) {
    assert.equal(docker("compose", "exec", "-T", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-U", user, "-d", "postgres", "-c", sql).status, 0, sql);
  }

  assert.equal(docker("compose", "exec", "-T", "redis", "redis-cli", "-n", String(REDIS_DB), "flushdb").status, 0, "flush db 7");

  const env = { DATABASE_URL: withPath(process.env.DATABASE_URL, `/${DATABASE}`), REDIS_URL: withPath(process.env.REDIS_URL, `/${REDIS_DB}`) };

  assert.equal(spawnSync("pnpm", ["--filter", "@unibooru/api", "db:migrate"], { cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit"] }).status, 0, "migrate");

  composeUp = true;
  const up = spawnSync("docker", ["compose", "-p", PROJECT, "-f", "docker-compose.yml", "up", "-d", "--wait", "imagor"], {
    cwd: root,
    env: { ...process.env, IMAGOR_PORT: String(PORTS.imagor), IMAGOR_ALLOWED_SOURCES: CDN_HOST },
    encoding: "utf8",
  });

  assert.equal(up.status, 0, `compose up imagor\n${up.stderr}`);

  // The same service as shipped, minus the original store: what every Rendition cost before.
  containers.push("unibooru-cache-audit-before");
  const before = docker(
    "run", "-d", "--name", "unibooru-cache-audit-before", "-p", `${PORTS.imagorBefore}:8000`, "--tmpfs", "/data/result:uid=65534", "--tmpfs", "/tmp",
    "-e", "PORT=8000", "-e", `IMAGOR_SECRET=${process.env.IMAGOR_SECRET}`, "-e", "IMAGOR_UNSAFE=0", "-e", "IMAGOR_SIGNER_TYPE=sha256",
    "-e", `HTTP_LOADER_ALLOWED_SOURCES=${CDN_HOST}`, "-e", "FILE_RESULT_STORAGE_BASE_DIR=/data/result", "-e", "FILE_RESULT_STORAGE_EXPIRATION=168h",
    "shumc/imagor:1.10.5"
  );

  assert.equal(before.status, 0, before.stderr);

  start("pnpm", ["exec", "tsx", "scripts/fake-danbooru.ts"], { FAKE_DANBOORU_PORT: String(PORTS.fake), FAKE_CDN_ORIGIN: `http://${CDN_HOST}` }, `${root}apps/api`);
  start("node", ["apps/api/dist/main.cjs"], {
    ...env,
    API_PORT: String(PORTS.api),
    DANBOORU_BASE_URL: `http://127.0.0.1:${PORTS.fake}`,
    UPSTREAM_RATE_SCALE: "100",
    AUTH_RATE_LIMIT: "false",
    MEDIA_EXTRA_HOSTS: CDN_HOST,
  });
  await waitFor(`${api}/health`);
  await waitFor(`http://127.0.0.1:${PORTS.imagor}/healthcheck`);
  await waitFor(`http://127.0.0.1:${PORTS.imagorBefore}/healthcheck`);

  // 1. URLs ---------------------------------------------------------------------------------------------------------
  const list = async (headers = {}) => (await (await fetch(`${api}/posts?source=danbooru&q=scenery&limit=10`, { headers })).json()).items;
  const [one, two, withOtherCookie] = [await list(), await list(), await list({ cookie: "unibooru_session=someone-else", "accept-language": "pt" })];
  const post = one.find((item) => item.kind === "image" && !item.video);

  assert(post, "no plain image post in the fake");
  assert.deepEqual(post.renditions, two.find((item) => item.id === post.id).renditions, "Rendition URLs changed between two requests");
  assert.deepEqual(post.renditions, withOtherCookie.find((item) => item.id === post.id).renditions, "Rendition URLs depend on the viewer");

  const urls = Object.entries(post.renditions).flatMap(([name, value]) =>
    (Array.isArray(value) ? value : value ? [value] : []).map((rendition) => ({ name: `${name}${Array.isArray(value) ? `@${rendition.width}` : ""}`, url: rendition.url }))
  );

  assert(urls.every(({ url }) => url.startsWith("/img/")), "a Rendition URL is not relative to our origin");
  assert(urls.every(({ url }) => !/[?&](t|ts|v|_)=|\d{13}/.test(url)), "a Rendition URL carries a timestamp or cache-buster");
  step(`${urls.length} Rendition URLs for ${post.id} (${urls.map((item) => item.name).join(", ")}): relative /img/..., identical across 3 requests (different cookie and language too), no query string`);

  const originals = new Set(urls.map(({ url }) => url.slice(url.indexOf("/http") + 1)));
  const run = async (label, port) => {
    files.length = 0;
    const timings = [];

    for (const { name, url } of urls) {
      const answer = await fetched(imagor(port)(url));

      assert.equal(answer.response.status, 200, `${label} ${name}: ${answer.response.status}`);
      timings.push(`${name} ${answer.ms.toFixed(0)}ms`);
      // imagor stores the original after it has answered, so a Rendition asked for at that very moment fetches it again.
      await new Promise((done) => setTimeout(done, SETTLE_MS));
    }

    const origin = files.length;

    const repeats = [];

    for (const { url } of urls) {
      const answer = await fetched(imagor(port)(url));

      assert.equal(answer.response.status, 200);
      repeats.push(answer.ms);
    }

    assert.equal(files.length, origin, `${label}: repeats reached the Source`);
    rows.push([`${label} cold`, timings.join(", ")]);
    rows.push([`${label} repeat (result cache)`, `${repeats.map((ms) => ms.toFixed(1)).join(", ")} ms`]);

    return origin;
  };

  // 2. imagor: one fetch per original, not per Rendition ---------------------------------------------------------------
  const unique = originals.size;
  const beforeFetches = await run("before (no original store)", PORTS.imagorBefore);
  const afterFetches = await run("after (shipped config)", PORTS.imagor);

  assert.equal(beforeFetches, urls.length, `without the original store: expected one Source fetch per Rendition (${urls.length}), saw ${beforeFetches}`);
  assert.equal(afterFetches, unique, `with the original store: expected ${unique} fetches (one per distinct original), saw ${afterFetches}`);
  step(`${urls.length} Renditions of ${unique} distinct originals -> Source fetched ${beforeFetches}x without the original store, ${afterFetches}x with it; repeats of every Rendition: 0 further fetches`);

  // 3. MISS then HIT timing, headers ----------------------------------------------------------------------------------
  const probe = urls.find((item) => item.name.startsWith("display@")) ?? urls[0];
  const second = await fetched(imagor(PORTS.imagor)(probe.url));
  const direct = second.response;

  step(`direct imagor, ${probe.name}: Cache-Control "${header(direct, "cache-control")}", Vary ${header(direct, "vary")}, Content-Type ${header(direct, "content-type")}, ETag ${header(direct, "etag")}, Last-Modified ${header(direct, "last-modified")}`);

  // 4. the prod nginx in front -----------------------------------------------------------------------------------------
  const work = mkdtempSync(join(tmpdir(), "unibooru-cache-nginx-"));
  const template = readFileSync(`${root}apps/web/docker/default.conf.template`, "utf8").replace("listen 8080;", `listen ${PORTS.nginx};`);

  mkdirSync(join(work, "templates"));
  mkdirSync(join(work, "snippets"));
  writeFileSync(join(work, "templates/default.conf.template"), template);
  writeFileSync(join(work, "snippets/csp.conf"), "");

  for (const name of ["proxy.conf", "security.conf"]) {
    writeFileSync(join(work, "snippets", name), readFileSync(`${root}apps/web/docker/snippets/${name}`));
  }

  containers.push("unibooru-cache-audit-nginx");
  const nginx = docker(
    "run", "-d", "--name", "unibooru-cache-audit-nginx", "--network", "host", "-v", `${work}/templates:/etc/nginx/templates:ro`, "-v", `${work}/snippets:/etc/nginx/snippets:ro`,
    "-e", `API_UPSTREAM=127.0.0.1:${PORTS.api}`, "-e", `IMAGOR_UPSTREAM=127.0.0.1:${PORTS.imagor}`, "-e", "NGINX_RESOLVER=127.0.0.1", "-e", "TRUSTED_PROXY_CIDR=127.0.0.1/32",
    "-e", "NGINX_ENVSUBST_FILTER=^(API_UPSTREAM|IMAGOR_UPSTREAM|NGINX_RESOLVER|TRUSTED_PROXY_CIDR)$", NGINX_IMAGE
  );

  assert.equal(nginx.status, 0, nginx.stderr);
  await waitFor(`http://127.0.0.1:${PORTS.nginx}/healthz`);

  const viaNginx = await fetched(`http://127.0.0.1:${PORTS.nginx}${probe.url}`);
  const strip = (response) => Object.fromEntries(["cache-control", "content-type", "vary", "etag", "content-length"].map((name) => [name, header(response, name)]));

  assert.equal(viaNginx.response.status, 200);
  assert.equal(viaNginx.response.headers.get("cache-control"), direct.headers.get("cache-control"), "nginx changed imagor's Cache-Control");
  assert.deepEqual(strip(viaNginx.response), strip(direct), "nginx changed a response header");
  step(`through nginx /img/...: same Cache-Control, Content-Type, Vary, Content-Length as imagor direct (${JSON.stringify(strip(viaNginx.response))}); ${viaNginx.ms.toFixed(1)}ms`);

  const nginxApi = `http://127.0.0.1:${PORTS.nginx}/api`;
  const apiList = await fetch(`${nginxApi}/posts?source=danbooru&q=scenery&limit=10`);
  const apiEtag = apiList.headers.get("etag");

  await apiList.arrayBuffer();
  assert.equal(apiList.headers.get("cache-control"), "private, no-cache", "nginx did not relay the API's Cache-Control");
  assert(apiEtag, "nginx dropped the ETag");
  const conditional = await fetch(`${nginxApi}/posts?source=danbooru&q=scenery&limit=10`, { headers: { "if-none-match": apiEtag } });

  assert.equal(conditional.status, 304);
  step(`through nginx /api/posts: Cache-Control "${apiList.headers.get("cache-control")}", Vary "${apiList.headers.get("vary")}", ETag kept; If-None-Match -> 304`);
  assert.equal((await fetch(`${nginxApi}/health`)).headers.get("cache-control"), "no-store", "an unmarked API answer must stay no-store");
  step("through nginx /api/health (an answer the API did not mark): Cache-Control no-store");

  // 5. video Range -----------------------------------------------------------------------------------------------------
  const video = one.find((item) => item.video) ?? (await (await fetch(`${api}/posts?source=danbooru&q=video&limit=40`)).json()).items.find((item) => item.video);

  assert(video, "no video post in the fake");

  for (const [label, base] of [["API", `${api}/media/video`], ["nginx", `${nginxApi}/media/video`]]) {
    const ranged = await fetch(`${base}/${encodeURIComponent(video.id)}`, { headers: { range: "bytes=0-99" } });
    const body = await ranged.arrayBuffer();

    assert.equal(ranged.status, 206, `${label}: ${ranged.status}`);
    assert.equal(body.byteLength, 100);
    assert.equal(ranged.headers.get("accept-ranges"), "bytes");
    assert.match(ranged.headers.get("content-range") ?? "", /^bytes 0-99\/\d+$/);
    step(`${label} video Range bytes=0-99 -> 206, ${body.byteLength} bytes, Content-Range ${ranged.headers.get("content-range")}, Accept-Ranges bytes, Cache-Control "${ranged.headers.get("cache-control")}"`);
  }

  process.stdout.write(`timings:\n${rows.map(([name, value]) => `    ${name}: ${value}`).join("\n")}\n`);
  process.stdout.write("prove-media-cache: all claims hold\n");
} catch (error) {
  process.stderr.write(`prove-media-cache FAILED: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}

process.exit(process.exitCode ?? 0);
