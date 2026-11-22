import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ApiError, NetworkError, ResponseParseError } from "./errors";
import { http, request } from "./http";

const schema = z.object({ ok: z.boolean() });

function stubFetch(response: Response | Error) {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)))
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("request", () => {
  it("returns the body parsed by the schema", async () => {
    stubFetch(Response.json({ ok: true }));

    await expect(request(schema, http.get("/x"))).resolves.toEqual({ ok: true });
  });

  it("turns a non-2xx answer into ApiError with the status", async () => {
    stubFetch(new Response("nope", { status: 503, statusText: "Service Unavailable" }));

    await expect(request(schema, http.get("/x"))).rejects.toMatchObject({
      name: "ApiError",
      status: 503,
    });
  });

  it("turns a missing response into NetworkError", async () => {
    stubFetch(new TypeError("fetch failed"));

    await expect(request(schema, http.get("/x"))).rejects.toBeInstanceOf(NetworkError);
  });

  it("rejects a body that does not match the schema", async () => {
    stubFetch(Response.json({ ok: "yes" }));

    await expect(request(schema, http.get("/x"))).rejects.toBeInstanceOf(ResponseParseError);
  });

  it("exposes ApiError as an Error subclass", () => {
    expect(new ApiError(500, "x")).toBeInstanceOf(Error);
  });
});
