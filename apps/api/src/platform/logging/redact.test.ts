import { describe, expect, it } from "vitest";

import { redact } from "./redact";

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

describe("redact connection strings", () => {
  it("masks the password in a URL with credentials but keeps the host", () => {
    const line = redact(`connect ECONNREFUSED postgres://nocturne:${SECRET}@10.0.0.5:5432/nocturne`);

    expect(line).not.toContain(SECRET);
    expect(line).toContain("postgres://nocturne:[redacted]@10.0.0.5:5432/nocturne");
  });

  it("masks a login in a query string", () => {
    expect(redact("GET https://e621.net/posts.json?login=someone&tags=cat")).toBe(
      "GET https://e621.net/posts.json?login=[redacted]&tags=cat"
    );
  });
});

describe("redact query parameters of a failed statement", () => {
  it("masks what the statement was run with", () => {
    const line = redact("Failed query: select 1 from \"user\" where email = $1\nparams: someone@example.test,hash-abc");

    expect(line).not.toContain("someone@example.test");
    expect(line).toContain("select 1");
  });
});
