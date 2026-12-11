import { sourceMedia } from "@unibooru/schemas";
import { describe, expect, it } from "vitest";

import { contentSecurityPolicy } from "./csp.server";

const directive = (name: string) =>
  contentSecurityPolicy("n").split("; ").find((part) => part.startsWith(`${name} `)) ?? "";

describe("contentSecurityPolicy", () => {
  it("lets images and video load from every Source's media hosts, from the shared table", () => {
    for (const media of Object.values(sourceMedia).filter((candidate) => !candidate.relay)) {
      for (const host of media.hosts) {
        expect(directive("img-src")).toContain(` https://${host}`);
        expect(directive("media-src")).toContain(` https://${host}`);
      }
    }
  });

  it("does not open the media policy to a Source that is relayed through the API", () => {
    expect(directive("img-src")).not.toContain("gelbooru");
    expect(directive("media-src")).not.toContain("gelbooru");
  });

  it("allows no other remote host for media", () => {
    expect(directive("img-src").split(" ").filter((part) => part.startsWith("https://")).length).toBe(
      new Set(Object.values(sourceMedia).flatMap((media) => (media.relay ? [] : media.hosts))).size
    );
  });
});
