import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { SecretBox } from "./secret-box";

const key = () => randomBytes(32);
const flip = (buffer: Buffer, at: number) => {
  const copy = Buffer.from(buffer);

  copy[at] = (copy[at] ?? 0) ^ 1;

  return copy;
};
const box = (version = 1, others: [number, Buffer][] = []) =>
  new SecretBox(new Map([...others, [version, key()]]), version);

describe("SecretBox", () => {
  it("round-trips a secret and never stores it in the clear", () => {
    const secret = JSON.stringify({ kind: "e621", login: "a", apiKey: "very-secret-key" });
    const sealed = box().seal(secret, "ctx");

    expect(sealed.ciphertext.toString("utf8")).not.toContain("very-secret-key");
    expect(sealed.ciphertext.toString("base64")).not.toContain("very-secret-key");
    expect(sealed.nonce).toHaveLength(12);
  });

  it("opens what it sealed", () => {
    const sealer = box();

    expect(sealer.open(sealer.seal("hello", "ctx"), "ctx")).toBe("hello");
  });

  it("uses a fresh nonce each time", () => {
    const sealer = box();

    expect(sealer.seal("same", "ctx").nonce.equals(sealer.seal("same", "ctx").nonce)).toBe(false);
  });

  it("refuses altered ciphertext, an altered tag, an altered nonce and a different context", () => {
    const sealer = box();
    const sealed = sealer.seal("hello", "account-a:e621");

    expect(() => sealer.open({ ...sealed, ciphertext: flip(sealed.ciphertext, 0) }, "account-a:e621")).toThrow();
    expect(() =>
      sealer.open({ ...sealed, ciphertext: flip(sealed.ciphertext, sealed.ciphertext.length - 1) }, "account-a:e621")
    ).toThrow();
    expect(() => sealer.open({ ...sealed, nonce: flip(sealed.nonce, 0) }, "account-a:e621")).toThrow();
    expect(() => sealer.open(sealed, "account-b:e621")).toThrow();
  });

  it("refuses another master key and an unknown key version", () => {
    const sealed = box().seal("hello", "ctx");

    expect(() => box().open(sealed, "ctx")).toThrow();
    expect(() => box(2).open(sealed, "ctx")).toThrow(/version 1/);
  });

  it("opens older rows while the older key is still configured, and seals new ones under the current version", () => {
    const old = key();
    const before = new SecretBox(new Map([[1, old]]), 1).seal("hello", "ctx");
    const after = new SecretBox(
      new Map([
        [1, old],
        [2, key()],
      ]),
      2
    );

    expect(after.open(before, "ctx")).toBe("hello");
    expect(after.seal("x", "ctx").keyVersion).toBe(2);
  });

  it("reads its keys from the environment and is absent without a master key", () => {
    const current = key().toString("base64");
    const previous = key().toString("base64");

    expect(
      SecretBox.fromEnv({ CREDENTIAL_MASTER_KEY: undefined, CREDENTIAL_MASTER_KEY_VERSION: 1, CREDENTIAL_PREVIOUS_KEYS: [] })
    ).toBeNull();

    const fromEnv = SecretBox.fromEnv({
      CREDENTIAL_MASTER_KEY: current,
      CREDENTIAL_MASTER_KEY_VERSION: 2,
      CREDENTIAL_PREVIOUS_KEYS: [`1:${previous}`],
    });

    expect(fromEnv?.currentVersion).toBe(2);
  });
});
