// What `pnpm e2e` and `pnpm prove:media` share: one set of ports, an isolated Postgres database and Redis
// logical database, and a record of every process they start so `pnpm e2e:stop` can clean up after a crash.
// Nothing here edits `.env`; the dev stack's data is never opened, only its server (compose Postgres and Redis).
import { spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const root = fileURLToPath(new URL("..", import.meta.url));

/** The e2e stack lives on other ports than `pnpm dev` (API 3000, web 5173), so both can run at once. */
export const PORTS = { api: 3300, web: 5300, fakeDanbooru: 8897, fakeGelbooru: 8898 };
export const E2E_DATABASE = "unibooru_e2e";
export const E2E_REDIS_DB = 1;
export const PID_FILE = `${root}.e2e-pids.json`;
/** The servers' stderr. A file, not our pipe: a kept server must not hold open the pipe of whoever ran `pnpm e2e`. */
export const LOG_FILE = `${root}.e2e-stack.log`;

/** `.env` as the dev stack reads it. Only read, never written. */
const dotenv = () => (existsSync(`${root}.env`) ? parseEnv(readFileSync(`${root}.env`, "utf8")) : {});

const setting = (name) => process.env[name] ?? dotenv()[name];

/** DATABASE_URL and REDIS_URL for the e2e children: the dev servers, a different database and Redis db. */
export function isolatedUrls() {
  const dev = { database: setting("DATABASE_URL"), redis: setting("REDIS_URL") };

  if (!dev.database || !dev.redis) {
    throw new Error("DATABASE_URL and REDIS_URL are not set (cp .env.example .env)");
  }

  const database = new URL(dev.database);
  const redis = new URL(dev.redis);

  if (database.pathname === `/${E2E_DATABASE}`) {
    throw new Error(`DATABASE_URL already names ${E2E_DATABASE}; the e2e database must not be the dev one`);
  }

  if (redis.pathname === `/${E2E_REDIS_DB}`) {
    throw new Error(`REDIS_URL already selects db ${E2E_REDIS_DB}; the e2e Redis db must not be the dev one`);
  }

  database.pathname = `/${E2E_DATABASE}`;
  redis.pathname = `/${E2E_REDIS_DB}`;

  return { DATABASE_URL: database.href, REDIS_URL: redis.href };
}

function compose(args, options = {}) {
  return spawnSync("docker", ["compose", ...args], { cwd: root, encoding: "utf8", ...options });
}

/** Drops and recreates the e2e database and empties the e2e Redis db. Never the dev database (`isolatedUrls` guards it). */
export function resetIsolatedData() {
  const user = setting("POSTGRES_USER") ?? "unibooru";
  const psql = (sql) =>
    compose(["exec", "-T", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-U", user, "-d", "postgres", "-c", sql]);

  for (const sql of [`DROP DATABASE IF EXISTS ${E2E_DATABASE} WITH (FORCE)`, `CREATE DATABASE ${E2E_DATABASE}`]) {
    const result = psql(sql);

    if (result.status !== 0) {
      throw new Error(`\`${sql}\` failed\n${result.stderr}`);
    }
  }

  const flush = compose(["exec", "-T", "redis", "redis-cli", "-n", String(E2E_REDIS_DB), "flushdb"]);

  if (flush.status !== 0) {
    throw new Error(`flushing Redis db ${E2E_REDIS_DB} failed\n${flush.stderr}`);
  }
}

export const listening = (port) =>
  new Promise((resolve) => {
    const socket = connect({ port, host: "127.0.0.1" });

    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });

/** Refuses to run over anything already listening: a dev server, or a leftover of an earlier `E2E_KEEP` run. */
export async function assertPortsFree(ports) {
  for (const port of ports) {
    // oxlint-disable-next-line no-await-in-loop
    if (await listening(port)) {
      throw new Error(`:${port} is already in use. If an earlier E2E_KEEP run left it, run \`pnpm e2e:stop\`; otherwise stop what uses it.`);
    }
  }
}

// ---- processes we started -------------------------------------------------------------------------------------
// Every child leads its own process group (so `pnpm`, the shell and the server under it all get the signal) and is
// recorded with its start time, so a stale pid file never makes `e2e:stop` signal an unrelated process.
const startTime = (pid) => {
  try {
    // Field 22 of /proc/<pid>/stat; the command name (field 2) may contain spaces, so count from its closing paren.
    return readFileSync(`/proc/${pid}/stat`, "utf8").replace(/^.*\) /, "").split(" ")[19];
  } catch {
    return null;
  }
};

const recorded = () => {
  try {
    return JSON.parse(readFileSync(PID_FILE, "utf8"));
  } catch {
    return [];
  }
};

const children = [];

export const logTail = (lines = 40) => {
  try {
    return readFileSync(LOG_FILE, "utf8").split("\n").slice(-lines).join("\n");
  } catch {
    return "";
  }
};

export function startTracked(command, args, { env = {}, cwd = root, onExit } = {}) {
  const log = openSync(LOG_FILE, "a");
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", log],
    detached: true,
  });

  closeSync(log);

  children.push(child);
  writeFileSync(PID_FILE, JSON.stringify([...recorded(), { pid: child.pid, started: startTime(child.pid), command: `${command} ${args.join(" ")}` }]));
  child.once("exit", (code) => onExit?.(code));

  return child;
}

const signalGroup = (pid, signal) => {
  try {
    process.kill(-pid, signal);
  } catch {
    /* already gone */
  }
};

/** Stops what this process started, synchronously enough for an `exit` handler, and forgets it. */
export function stopOwn() {
  const own = children.splice(0);

  for (const child of own) {
    signalGroup(child.pid, "SIGTERM");
  }

  // A run that refused to start owns nothing, and must leave an earlier run's record alone.
  if (own.length > 0) {
    rmSync(PID_FILE, { force: true });
  }
}

/** `pnpm e2e:stop`: ends every process an earlier run recorded, if it is still the same process. Returns how many. */
export async function stopRecorded() {
  const entries = recorded().filter(({ pid, started }) => started !== null && startTime(pid) === started);

  for (const { pid } of entries) {
    signalGroup(pid, "SIGTERM");
  }

  const deadline = Date.now() + 8000;

  while (Date.now() < deadline && entries.some(({ pid, started }) => startTime(pid) === started)) {
    // oxlint-disable-next-line no-await-in-loop
    await new Promise((done) => setTimeout(done, 100));
  }

  for (const { pid, started } of entries) {
    if (startTime(pid) === started) {
      signalGroup(pid, "SIGKILL");
    }
  }

  rmSync(PID_FILE, { force: true });

  return entries.length;
}

/** After a normal stop, give the servers a moment to release their ports before the next run needs them. */
export async function stopOwnAndWait(ports) {
  stopOwn();

  const deadline = Date.now() + 8000;

  while (Date.now() < deadline) {
    // oxlint-disable-next-line no-await-in-loop
    const busy = await Promise.all(ports.map(listening));

    if (!busy.some(Boolean)) {
      return;
    }

    // oxlint-disable-next-line no-await-in-loop
    await new Promise((done) => setTimeout(done, 100));
  }
}

/**
 * The e2e run recreates imagor with an allowlist for its fakes. Left like that, a dev stack could no longer load a
 * real Source's images, so a finished run puts imagor back as `.env` configures it (no volume is touched).
 */
export function restoreDevImagor() {
  const env = { ...process.env };

  delete env.IMAGOR_ALLOWED_SOURCES;

  return spawnSync("docker", ["compose", "up", "-d", "--wait", "imagor"], { cwd: root, env, encoding: "utf8" }).status === 0;
}
