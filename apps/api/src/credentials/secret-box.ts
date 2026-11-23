import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import type { Env } from "../config/env";

/** One sealed secret: what the `credentials` table keeps. The tag is the last 16 bytes of `ciphertext`. */
export type Sealed = { ciphertext: Buffer; nonce: Buffer; keyVersion: number };

const TAG_BYTES = 16;
const NONCE_BYTES = 12;

/**
 * AES-256-GCM with versioned master keys (ADR 0005). `context` is bound in as additional authenticated data,
 * so a row copied to another Account or Source fails to open instead of handing its key to someone else.
 */
export class SecretBox {
  constructor(
    private readonly keys: ReadonlyMap<number, Buffer>,
    readonly currentVersion: number
  ) {
    if (!keys.has(currentVersion)) {
      throw new Error("The current master key is not among the keys.");
    }
  }

  static fromEnv(
    env: Pick<Env, "CREDENTIAL_MASTER_KEY" | "CREDENTIAL_MASTER_KEY_VERSION" | "CREDENTIAL_PREVIOUS_KEYS">
  ): SecretBox | null {
    if (!env.CREDENTIAL_MASTER_KEY) {
      return null;
    }

    const keys = new Map<number, Buffer>();

    for (const entry of env.CREDENTIAL_PREVIOUS_KEYS) {
      const [version = "", key = ""] = entry.split(":");

      keys.set(Number(version), Buffer.from(key, "base64"));
    }

    keys.set(env.CREDENTIAL_MASTER_KEY_VERSION, Buffer.from(env.CREDENTIAL_MASTER_KEY, "base64"));

    return new SecretBox(keys, env.CREDENTIAL_MASTER_KEY_VERSION);
  }

  seal(plaintext: string, context: string): Sealed {
    const key = this.keys.get(this.currentVersion);

    if (!key) {
      throw new Error("The current master key is not among the keys.");
    }

    const nonce = randomBytes(NONCE_BYTES);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);

    cipher.setAAD(Buffer.from(context));

    const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);

    return { ciphertext: Buffer.concat([body, cipher.getAuthTag()]), nonce, keyVersion: this.currentVersion };
  }

  /** Throws when the key version is unknown, the data was altered or the context differs. */
  open({ ciphertext, nonce, keyVersion }: Sealed, context: string): string {
    const key = this.keys.get(keyVersion);

    if (!key) {
      throw new Error(`No master key for version ${keyVersion}.`);
    }

    const decipher = createDecipheriv("aes-256-gcm", key, nonce);

    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(ciphertext.subarray(ciphertext.length - TAG_BYTES));

    return Buffer.concat([
      decipher.update(ciphertext.subarray(0, ciphertext.length - TAG_BYTES)),
      decipher.final(),
    ]).toString("utf8");
  }
}
