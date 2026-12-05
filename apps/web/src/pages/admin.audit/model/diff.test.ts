import { describe, expect, it } from "vitest";

import { diffOf } from "./diff";

describe("diffOf", () => {
  it("compares objects field by field", () => {
    expect(diffOf({ value: "open", version: 3 }, { value: "invite", version: 4 })).toEqual([
      { path: "value", change: "changed", before: "open", after: "invite" },
      { path: "version", change: "changed", before: 3, after: 4 },
    ]);
  });

  it("compares lists of plain values item by item", () => {
    expect(diffOf({ roles: ["member", "moderator"] }, { roles: ["member", "admin"] })).toEqual([
      { path: "roles", change: "removed", before: "moderator" },
      { path: "roles", change: "added", after: "admin" },
      { path: "roles", change: "same", value: "member" },
    ]);
  });

  it("reads a missing side as a creation or a removal", () => {
    expect(diffOf(null, { effect: "allow" })).toEqual([{ path: "effect", change: "added", after: "allow" }]);
    expect(diffOf({ effect: "allow" }, null)).toEqual([{ path: "effect", change: "removed", before: "allow" }]);
  });

  it("keeps unchanged fields as same", () => {
    expect(diffOf({ name: "Auditor" }, { name: "Auditor" })).toEqual([
      { path: "name", change: "same", value: "Auditor" },
    ]);
  });
});
