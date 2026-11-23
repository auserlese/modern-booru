import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const argon2Async = promisify(argon2);

/** OWASP's argon2id floor: 19 MiB, 2 passes, 1 lane. */
type Params = { memory: number; passes: number; parallelism: number; tagLength: number };

const PARAMS: Params = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };
const VERSION = 19;

function derive(password: string, salt: Buffer, params: Params): Promise<Buffer> {
  return argon2Async("argon2id", {
    message: password,
    nonce: salt,
    ...params,
  });
}

/** PHC string: `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`, so the parameters travel with each hash. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, PARAMS);
  const { memory, passes, parallelism } = PARAMS;

  return `$argon2id$v=${VERSION}$m=${memory},t=${passes},p=${parallelism}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/;

export async function verifyPassword({
  hash,
  password,
}: {
  hash: string;
  password: string;
}): Promise<boolean> {
  const match = PHC.exec(hash);

  if (!match) {
    return false;
  }

  const [, memory, passes, parallelism, salt, expected] = match;
  const expectedBytes = Buffer.from(expected ?? "", "base64");
  const actual = await derive(password, Buffer.from(salt ?? "", "base64"), {
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    tagLength: expectedBytes.length,
  });

  return actual.length === expectedBytes.length && timingSafeEqual(actual, expectedBytes);
}
