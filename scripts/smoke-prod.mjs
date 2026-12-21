// Proves the production stack from a clean state: builds both images, starts docker-compose.prod.yml under its own
// project name, and drives it through the one origin people use, behind a TLS terminator so cookies are really Secure.
//
//   node scripts/smoke-prod.mjs                 build, run, check, tear down (volumes of the smoke project only)
//   SMOKE_NO_BUILD=1 node scripts/smoke-prod.mjs   use the images already tagged unibooru-{api,ssr,web}:local
//   SMOKE_KEEP=1 node scripts/smoke-prod.mjs       leave the stack up afterwards
//
// What is faked, and only here: a Danbooru on the host (apps/api/scripts/fake-danbooru.ts, reached as
// host.docker.internal) through ALLOW_FAKE_UPSTREAM, and Mailpit as the SMTP sink (scripts/smoke/compose.yml).
// The project is `unibooru-smoke`, on other host ports than the dev stack; the dev project and its volumes are never touched.
import { strict as assert } from "node:assert";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer as createHttpsServer } from "node:https";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { checkCsp } from "./csp-check.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const PROJECT = "unibooru-smoke";
const WEB_PORT = 18080;
const TLS_PORT = 18443;
const FAKE_PORT = 18897;
const MAILPIT_PORT = 18025;
const ORIGIN = `https://localhost:${TLS_PORT}`;
const MAILPIT = `http://127.0.0.1:${MAILPIT_PORT}`;
const work = mkdtempSync(join(tmpdir(), "unibooru-smoke-"));
const envFile = join(work, "env");
const composeArgs = [
  "compose",
  "-p",
  PROJECT,
  "-f",
  "docker-compose.prod.yml",
  "-f",
  "scripts/smoke/compose.yml",
  "--env-file",
  envFile,
];

assert.notEqual(PROJECT, "unibooru", "never the dev project");

// The page is served over a self-signed certificate made for this run.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

const children = [];
let tlsServer;
let passed = 0;

const step = (name) => {
  passed += 1;
  process.stdout.write(`  ok ${String(passed).padStart(2)} ${name}\n`);
};

const compose = (args, options = {}) =>
  spawnSync("docker", [...composeArgs, ...args], { cwd: root, encoding: "utf8", ...options });

function teardown() {
  for (const child of children) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  }

  tlsServer?.close();

  if (!process.env.SMOKE_KEEP) {
    // -v removes this project's volumes only: the project name is fixed above and never the dev one.
    compose(["down", "-v", "--remove-orphans"], { stdio: "ignore" });
  }
}

const fail = (message) => {
  process.stderr.write(`\nsmoke: ${message}\n`);

  if (!process.env.SMOKE_KEEP) {
    const logs = compose(["logs", "--no-color", "--tail", "60", "api", "ssr", "web", "migrate", "imagor"]);

    process.stderr.write(`${logs.stdout}${logs.stderr}\n`);
  }

  teardown();
  process.exit(1);
};

process.once("SIGINT", () => (teardown(), process.exit(130)));

// ---- environment -----------------------------------------------------------------------------------------------
const secrets = execFileSync("node", [join(root, "scripts/gen-secrets.mjs")], { encoding: "utf8" });

writeFileSync(
  envFile,
  [
    secrets,
    `COMPOSE_PROJECT_NAME=${PROJECT}`,
    `WEB_PORT=${WEB_PORT}`,
    `AUTH_PUBLIC_URL=${ORIGIN}/api`,
    "SMTP_URL=smtp://mailpit:1025",
    "MAIL_FROM=Unibooru <no-reply@smoke.test>",
    `MAILPIT_PORT=${MAILPIT_PORT}`,
    // The fake upstream: this is the documented way to point a production API at something else.
    "ALLOW_FAKE_UPSTREAM=true",
    `DANBOORU_BASE_URL=http://host.docker.internal:${FAKE_PORT}`,
    `MEDIA_EXTRA_HOSTS=host.docker.internal:${FAKE_PORT}`,
    "",
  ].join("\n")
);
process.env.UNIBOORU_ENV_FILE = envFile;

// ---- the stack -------------------------------------------------------------------------------------------------
if (!process.env.SMOKE_NO_BUILD) {
  process.stdout.write("building images (the first run downloads dependencies)\n");

  for (const [name, dockerfile, target] of [
    ["api", "docker/api.Dockerfile"],
    ["ssr", "docker/web.Dockerfile", "server"],
    ["web", "docker/web.Dockerfile", "web"],
  ]) {
    const targetArgs = target ? ["--target", target] : [];
    const build = spawnSync("docker", ["build", "-f", dockerfile, ...targetArgs, "-t", `unibooru-${name}:local`, "."], {
      cwd: root,
      stdio: ["ignore", "ignore", "inherit"],
    });

    if (build.status !== 0) {
      fail(`docker build of the ${name} image failed`);
    }
  }
}

const fake = spawn("pnpm", ["exec", "tsx", "scripts/fake-danbooru.ts"], {
  cwd: join(root, "apps/api"),
  env: {
    ...process.env,
    FAKE_DANBOORU_PORT: String(FAKE_PORT),
    FAKE_EXTRA_POSTS: "30",
    FAKE_CDN_ORIGIN: `http://host.docker.internal:${FAKE_PORT}`,
  },
  stdio: ["ignore", "ignore", "inherit"],
  detached: true,
});

children.push(fake);

const up = compose(["up", "-d", "--no-build", "--wait", "--wait-timeout", "240"]);

if (up.status !== 0) {
  fail(`compose up failed\n${up.stdout}${up.stderr}`);
}

step("the stack starts from clean volumes (migrate ran, every healthcheck passed)");

const migrate = compose(["ps", "-a", "--format", "{{.Service}} {{.State}} {{.ExitCode}}", "migrate"]).stdout.trim();

assert.match(migrate, /^migrate exited 0$/, `the migrate service ran to completion (got "${migrate}")`);
step("migrate is a one-shot that exited 0");

const published = compose(["ps", "--format", "{{.Service}} {{.Ports}}"]).stdout;
const publishers = published.split("\n").filter((line) => /->/.test(line));

assert.deepEqual(
  publishers.map((line) => line.split(" ")[0]).toSorted(),
  ["mailpit", "web"],
  `only web (and the test's mailpit) publish ports, got ${JSON.stringify(publishers)}`
);
step("only the web container (and this test's Mailpit UI) publishes a host port");

// ---- TLS in front of the web port, the way a reverse proxy would be -------------------------------------------
const certDir = join(work, "tls");

execFileSync("mkdir", ["-p", certDir]);
execFileSync(
  "openssl",
  ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(certDir, "key.pem"), "-out", join(certDir, "cert.pem"), "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"],
  { stdio: "ignore" }
);

const { readFileSync } = await import("node:fs");

tlsServer = createHttpsServer(
  { key: readFileSync(join(certDir, "key.pem")), cert: readFileSync(join(certDir, "cert.pem")) },
  (incoming, outgoing) => {
    const upstream = httpRequest(
      {
        host: "127.0.0.1",
        port: WEB_PORT,
        method: incoming.method,
        path: incoming.url,
        headers: { ...incoming.headers, "x-forwarded-proto": "https", "x-forwarded-for": "198.51.100.23" },
      },
      (answer) => {
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(outgoing);
      }
    );

    upstream.on("error", () => outgoing.destroy());
    incoming.pipe(upstream);
  }
);
await new Promise((resolve) => tlsServer.listen(TLS_PORT, "127.0.0.1", resolve));

// ---- a browser's worth of client -------------------------------------------------------------------------------
const jar = new Map();

/** Every Set-Cookie seen, whole, so the flags can be asserted. */
const cookieLines = [];

async function call(method, path, { body, headers = {}, redirect = "manual", base = ORIGIN } = {}) {
  const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
  const response = await fetch(`${base}${path}`, {
    method,
    redirect,
    headers: {
      origin: ORIGIN,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  for (const line of response.headers.getSetCookie()) {
    cookieLines.push(line);

    const [pair] = line.split(";");
    const index = pair.indexOf("=");
    const name = pair.slice(0, index);
    const value = pair.slice(index + 1);

    if (value === "" || /max-age=0/i.test(line)) {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }

  return response;
}

const json = async (response) => response.json();

async function waitFor(check, label, ms = 30_000) {
  const deadline = Date.now() + ms;

  while (Date.now() < deadline) {
    // eslint-disable-next-line no-await-in-loop -- polling is sequential by nature
    const found = await check();

    if (found) {
      return found;
    }

    // eslint-disable-next-line no-await-in-loop -- polling is sequential by nature
    await new Promise((done) => setTimeout(done, 300));
  }

  throw new Error(`timed out waiting for ${label}`);
}

try {
  // ---- health, docs, the page and its headers ------------------------------------------------------------------
  const health = await call("GET", "/api/health");

  assert.equal(health.status, 200);
  assert.equal((await json(health)).status, "ok");
  step("/api/health through the proxy reports every backing service ok");

  assert.equal((await call("GET", "/healthz")).status, 200);
  step("/healthz answers from nginx itself");

  const sitemap = await call("GET", "/sitemap.xml");

  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers.get("content-type") ?? "", /xml/);
  const sitemapXml = await sitemap.text();

  // The default Source is served at `/`, so Danbooru is the bare origin and every other Source has its own path.
  assert.match(sitemapXml, /<urlset[\s\S]*<loc>https:\/\/[^</]+\/<\/loc>/);
  assert.match(sitemapXml, /<loc>[^<]+\/gelbooru<\/loc>/);
  assert.match(await (await call("GET", "/robots.txt")).text(), /^Sitemap: .+\/sitemap\.xml$/m);
  step("/sitemap.xml lists the Sources and robots.txt points at it");

  const hidden = await call("GET", "/api/metrics");

  assert.equal(hidden.status, 404);
  step("/api/metrics is not reachable through the proxy");

  const spec = await call("GET", "/api/openapi.json");

  assert.equal(spec.status, 200);
  assert.ok((await json(spec)).paths);
  step("/api/openapi.json is served through the proxy");

  const docs = await call("GET", "/api/docs/");

  assert.equal(docs.status, 200);
  assert.match(await docs.text(), /swagger-ui/);
  step("/api/docs/ serves the API reference UI");

  const ready = await call("GET", "/api/health/ready");

  assert.equal(ready.status, 200);
  assert.equal((await json(ready)).info.imagor.status, "up");
  step("/api/health/ready checks postgres, redis, imagor (sprites) and the queues");

  const home = await call("GET", "/", { headers: { "accept-encoding": "gzip" } });
  const html = await home.text();

  assert.equal(home.status, 200);
  assert.match(html, /<script/);
  assert.equal(home.headers.get("cache-control"), "private, no-cache", "a page depends on the visitor");
  assert.equal(home.headers.get("x-content-type-options"), "nosniff");
  assert.equal(home.headers.get("x-frame-options"), "DENY");
  assert.match(home.headers.get("referrer-policy") ?? "", /strict-origin/);
  assert.match(home.headers.get("permissions-policy") ?? "", /camera=\(\)/);
  assert.match(home.headers.get("strict-transport-security") ?? "", /max-age=\d+/);
  assert.match(home.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  assert.match(home.headers.get("content-security-policy") ?? "", /script-src 'self' 'nonce-[^']+' 'sha256-/);
  assert.doesNotMatch(home.headers.get("content-security-policy") ?? "", /script-src[^;]*unsafe-inline/);
  assert.equal(home.headers.get("server")?.includes("/"), false, "nginx does not announce its version");
  step("the home page is rendered by the server with a nonce CSP, nosniff, framing, referrer, permissions and HSTS headers, never shared-cached");

  const deep = await call("GET", "/collections/some-route");

  assert.equal(deep.status, 200);

  const deepHtml = await deep.text();

  assert.match(deepHtml, /<title>Collection \| Unibooru<\/title>/, "every page names itself");
  assert.match(deepHtml, /<meta name="robots" content="noindex"/, "a page that belongs to one visitor is kept out of search");
  step("a route is rendered by the server with its own title");

  const asset = /\/assets\/[^"']+\.js/.exec(html)?.[0];

  assert.ok(asset, "the shell names a hashed asset");

  const script = await call("GET", asset, { headers: { "accept-encoding": "gzip" } });

  assert.equal(script.status, 200);
  assert.match(script.headers.get("cache-control") ?? "", /immutable/);
  assert.equal(script.headers.get("content-encoding"), "gzip");
  step("hashed assets are immutable and gzip compressed");

  const apiAnswer = await call("GET", "/api/sources");

  assert.equal(apiAnswer.headers.get("cache-control"), "no-store");
  assert.equal((await call("GET", "/api/no-such-route")).status, 404);
  step("API answers are no-store and unknown routes reach the API's own 404");

  // ---- anonymous browsing, Source media, the relay, video ------------------------------------------------------------------------
  const page = await json(await call("GET", "/api/posts?source=danbooru&limit=40"));

  assert.ok(page.items.length > 0, "the fake upstream's posts come through the API");
  step("posts from the fake upstream are listed through /api");

  // Source media is the Source's own file: its URL is on the Source's CDN (here the fake one), not on our origin.
  const image = page.items.find((post) => post.kind === "image");
  const thumb = image.renditions.thumb[0];
  const cdn = `http://host.docker.internal:${FAKE_PORT}/`;

  assert.ok(thumb.url.startsWith(cdn), `a thumb is the Source's own file (got ${thumb.url})`);
  assert.ok(thumb.width > 0 && thumb.height > 0, "a Rendition reports the file's real size");
  assert.ok(!thumb.url.includes("/img/"), "Source media does not go through imagor");

  const file = await fetch(thumb.url.replace("host.docker.internal", "127.0.0.1"));

  assert.equal(file.status, 200);
  assert.match(file.headers.get("content-type") ?? "", /^image\//);
  step("a thumb points at the Source's CDN and is an image of its real size");

  // The relay only serves addresses the API signed, for a Source's own hosts (Gelbooru's).
  const forgedRelay = await call("GET", "/api/media/relay/gelbooru/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/aHR0cHM6Ly9pbWcxLmdlbGJvb3J1LmNvbS94LmpwZw");

  assert.equal(forgedRelay.status, 403);
  step("the media relay refuses an address the API did not sign");

  assert.equal((await call("GET", "/img/unsafe/fit-in/10x10/example.com/x.png")).status === 200, false);
  assert.ok([400, 403, 404].includes((await call("GET", "/img/AAAAAAAAAAAAAAAAAAAAAAAAAAA=/path/to/sprite.png")).status));
  step("imagor (storyboard sprites only) refuses unsigned paths and a forged signature");

  const video = (await json(await call("GET", "/api/posts?source=danbooru&q=video&limit=40"))).items.find((post) => post.kind === "video") ??
    page.items.find((post) => post.kind === "video");

  assert.ok(video, "the fake upstream has a video");
  assert.ok(video.video.url.startsWith(cdn), "a video plays from the Source's own file");

  const ranged = await fetch(video.video.url.replace("host.docker.internal", "127.0.0.1"), { headers: { range: "bytes=0-99" } });

  assert.equal(ranged.status, 206);
  assert.equal((await ranged.arrayBuffer()).byteLength, 100);
  step("a video Post carries the Source's file URL, which answers a Range request");

  // ---- an account ------------------------------------------------------------------------------------------------
  const person = { username: `smoke${Date.now().toString(36)}`, password: "correct-horse-battery-1" };
  const email = `${person.username}@smoke.test`;

  const forged = await call("POST", "/api/auth/sign-in/email", {
    body: { email, password: person.password },
    headers: { origin: "https://evil.example" },
  });

  assert.ok([401, 403].includes(forged.status), `a foreign Origin is refused (got ${forged.status})`);
  step("Better Auth refuses a write from a foreign Origin");

  const signUp = await call("POST", "/api/auth/sign-up/email", {
    body: {
      name: person.username,
      username: person.username,
      email,
      password: person.password,
      adultConfirmed: true,
      callbackURL: `${ORIGIN}/verified`,
    },
  });

  assert.equal(signUp.status, 200, await signUp.text());
  step("register through Better Auth (/api/auth/sign-up/email)");

  const link = await waitFor(async () => {
    const search = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    const [latest] = search.messages ?? [];

    if (!latest) {
      return null;
    }

    const message = await (await fetch(`${MAILPIT}/api/v1/message/${latest.ID}`)).json();

    return /https?:\/\/\S+/.exec(message.Text)?.[0] ?? null;
  }, "the verification mail");

  assert.ok(link.startsWith(`${ORIGIN}/api/auth/verify-email`), `the emailed link is on the public https origin (${link.slice(0, 60)})`);
  step("the verification mail reached the SMTP sink and links to the public https origin");

  const verified = await call("GET", link.slice(ORIGIN.length));

  assert.ok([200, 302].includes(verified.status), `verify answered ${verified.status}`);
  step("the emailed link verifies the address");

  const login = await call("POST", "/api/auth/sign-in/username", { body: { username: person.username, password: person.password } });

  assert.equal(login.status, 200, await login.text());
  step("log in by username");

  const sessionLine = cookieLines.findLast((line) => /session_token/.test(line));

  assert.ok(sessionLine, "a session cookie was set");
  assert.match(sessionLine, /HttpOnly/i);
  assert.match(sessionLine, /Secure/i);
  assert.match(sessionLine, /SameSite=Lax/i);
  assert.match(sessionLine, /^__Secure-/, "the cookie uses the __Secure- prefix");
  assert.match(sessionLine, /Path=\//i);
  step("the session cookie is HttpOnly, Secure, SameSite=Lax and __Secure- prefixed behind https");

  const me = await json(await call("GET", "/api/me"));

  assert.equal(me.account?.username, person.username);
  step("GET /api/me knows the account");

  const preferences = await call("PUT", "/api/preferences", { body: { theme: "mocha" } });

  assert.equal(preferences.status, 200, await preferences.text());
  assert.equal((await json(await call("GET", "/api/me"))).preferences.preferences.theme, "mocha");
  step("a theme preference is saved and read back");

  const saved = await call("POST", "/api/credentials/danbooru", { body: { user: "e2e-user", key: "e2e-danbooru-key", save: true } });

  assert.equal(saved.status, 200, await saved.text());
  step("a Source key is tested against the fake and saved, sealed with CREDENTIAL_MASTER_KEY");

  const favorite = await call("PUT", `/api/collections/favorites/items/${encodeURIComponent(image.id)}`);

  assert.equal(favorite.status, 200, await favorite.text());
  step("a post is favorited through the fake upstream");

  const created = await call("POST", "/api/collections", { body: { name: "Smoke" } });

  const collection = await json(created);

  assert.equal(created.status, 201, JSON.stringify(collection));
  const added = await call("PUT", `/api/collections/${collection.id}/items/${encodeURIComponent(image.id)}`);

  assert.equal(added.status, 200, await added.text());

  const listed = (await json(await call("GET", "/api/collections"))).items;

  assert.equal(listed.find((item) => item.kind === "favorites")?.itemCount, 1);
  assert.equal(listed.find((item) => item.id === collection.id)?.itemCount, 1);
  step("a post is added to a new collection and both counts are 1");

  const synced = await waitFor(async () => {
    const { actions } = await json(await call("GET", `/api/post-actions?postIds=${encodeURIComponent(image.id)}`));

    return actions[image.id]?.favorite?.sync.state === "synced";
  }, "the write-back worker to push the favorite");

  assert.ok(synced);
  step("the write-back worker inside the API container pushed the favorite to the fake Source (synced)");

  // ---- the per-client limit on testing keys ---------------------------------------------------------------------------
  const statuses = [];

  for (let i = 0; i < 22; i++) {
    // eslint-disable-next-line no-await-in-loop -- the allowance is spent one request after another
    statuses.push((await call("POST", "/api/credentials/danbooru", { body: { user: "nobody", key: `wrong-${i}` } })).status);
  }

  assert.equal(statuses.at(-1), 429, `POST /credentials is limited per client (${statuses.join(",")})`);
  step("POST /api/credentials is rate limited per client address (429 after the allowance)");

  // ---- the built SPA in a real browser, under the policy nginx sends --------------------------------------------------
  const cspProblems = await checkCsp({ baseUrl: ORIGIN, user: person.username, password: person.password });

  assert.deepEqual(cspProblems, [], `the built app breaks the Content-Security-Policy:\n${cspProblems.join("\n")}`);
  step("the built app loads under the real CSP with zero violations, console errors or blocked requests");

  process.stdout.write(`\nsmoke passed: ${passed} checks\n`);
} catch (error) {
  fail(error instanceof Error ? `${error.message}\n${error.stack}` : String(error));
}

teardown();
