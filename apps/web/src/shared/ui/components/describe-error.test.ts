import { describe, expect, it } from "vitest";

import { ApiError, NetworkError } from "~/shared/api";

import { describeError } from "./describe-error";

const typed = (code: ConstructorParameters<typeof ApiError>[2]) => new ApiError(429, "", code);

describe("describeError", () => {
  it("names the Source and the wait for a rate limit", () => {
    const error = typed({ code: "upstream_rate_limited", message: "x", retryAfterSeconds: 7 });

    expect(describeError(error, "Danbooru")).toBe(
      "Danbooru is asking us to slow down. Try again in 7 seconds."
    );
  });

  it("explains the tag limit", () => {
    expect(describeError(typed({ code: "tag_limit_exceeded", message: "x" }), "Danbooru")).toMatch(
      /Too many tags for one Danbooru search/
    );
  });

  it("names the terms over the limit", () => {
    const error = typed({ code: "tag_limit_exceeded", message: "x", terms: ["pool:5"] });

    expect(describeError(error, "Danbooru")).toMatch(/pool:5/);
  });

  it("lists the terms that did not parse", () => {
    const error = typed({ code: "invalid_query", message: "x", terms: ["score:x", "-"] });

    expect(describeError(error, "Danbooru")).toMatch(/score:x, -/);
  });

  it("distinguishes an unreachable API from a Source failure", () => {
    expect(describeError(new NetworkError(new Error("down")), "Danbooru")).toMatch(/Unibooru API/);
    expect(
      describeError(typed({ code: "upstream_unavailable", message: "x" }), "Danbooru")
    ).toMatch(/not answering/);
  });

  it("falls back to a generic sentence for anything untyped", () => {
    expect(describeError(new ApiError(500, "boom"), "Danbooru")).toBe(
      "Something went wrong. Try again."
    );
  });
});
