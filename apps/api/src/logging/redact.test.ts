import { afterEach, describe, expect, it, vi } from "vitest";

import { redact } from "./redact";
import { RedactingLogger } from "./redacting-logger";

const SECRET = "s3cr3t-value-123";

describe("redact", () => {
  it.each([
    ["a query parameter", `GET /index.php?page=dapi&user_id=1&api_key=${SECRET}&json=1 failed`],
    ["a moebooru hash", `fetch failed https://yande.re/post.json?login=a&password_hash=${SECRET}`],
    ["a Basic header", `request headers { authorization: 'Basic ${SECRET}' }`],
    ["a Bearer header", `Authorization: Bearer ${SECRET}`],
    ["our cookie", `cookie: theme=dark; nocturne_cred=${SECRET}`],
    ["a set-cookie line", `set-cookie: nocturne_cred=${SECRET}; Path=/api; HttpOnly`],
    ["a JSON body", `{"user":"me","key":"${SECRET}"}`],
    ["a stored credential", `{"kind":"e621","login":"me","apiKey":"${SECRET}"}`],
  ])("masks %s", (_name, line) => {
    expect(redact(line)).not.toContain(SECRET);
  });

  it("leaves ordinary text alone", () => {
    expect(redact("Cache read failed: ECONNRESET on danbooru")).toBe("Cache read failed: ECONNRESET on danbooru");
  });
});

describe("RedactingLogger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("never writes a secret, in a message or in a stack trace", () => {
    const written: string[] = [];

    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => (written.push(String(chunk)), true));
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => (written.push(String(chunk)), true));

    const logger = new RedactingLogger("Test");
    const failure = new Error(`fetch failed https://gelbooru.com/index.php?api_key=${SECRET}`);

    logger.log(`calling https://gelbooru.com/index.php?api_key=${SECRET}`);
    logger.warn({ headers: { cookie: `nocturne_cred=${SECRET}` } });
    logger.error(failure.message, failure.stack);

    expect(written.length).toBeGreaterThan(0);
    expect(written.join("")).not.toContain(SECRET);
  });
});
