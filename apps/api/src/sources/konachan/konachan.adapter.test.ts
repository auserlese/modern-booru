import { describe, expect, it } from "vitest";

import { runMoebooruSuite } from "../../../test/moebooru-suite";
import { KONACHAN_ORIGIN, konachanCredential, konachanInfo } from "./konachan.adapter";

runMoebooruSuite({
  id: "konachan",
  name: "Konachan",
  salt: "So-I-Heard-You-Like-Mupkids-?--%PASSWORD%--",
  credential: konachanCredential,
  pageUrl: (origin, id) => `${origin}/post/show/${id}`,
});

describe("Konachan sites", () => {
  it("is the safe konachan.net unless the explicit konachan.com is configured", () => {
    expect(konachanInfo(KONACHAN_ORIGIN)).toMatchObject({ host: "konachan.net", siteUrl: "https://konachan.net" });
    expect(konachanInfo("https://konachan.com")).toMatchObject({ host: "konachan.com" });
  });
});
