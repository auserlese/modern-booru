import { describe, expect, it } from "vitest";

import { maskEmail } from "./mask-email";

describe("maskEmail", () => {
  it("keeps two letters of the name and the whole domain", () => {
    expect(maskEmail("alice@example.com")).toBe("al•••@example.com");
  });

  it("hides at least one character of a short name and caps the dots of a long one", () => {
    expect(maskEmail("ab@example.com")).toBe("ab•@example.com");
    expect(maskEmail("a@example.com")).toBe("a•@example.com");
    expect(maskEmail("a.very.long.name@example.com")).toBe("a.••••••@example.com");
  });

  it("leaves something that is not an address alone", () => {
    expect(maskEmail("not an address")).toBe("not an address");
  });
});
