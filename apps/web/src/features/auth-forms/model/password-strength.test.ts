import { describe, expect, it } from "vitest";

import { passwordStrength } from "./password-strength";

describe("passwordStrength", () => {
  it("is 0 below the minimum length, whatever the characters", () => {
    expect(passwordStrength("")).toBe(0);
    expect(passwordStrength("Aa1!aa")).toBe(0);
  });

  it("grows with length and variety", () => {
    expect(passwordStrength("abcdefgh")).toBe(1);
    expect(passwordStrength("abcdefghijkl")).toBe(2);
    expect(passwordStrength("Abcdefgh1234")).toBe(3);
    expect(passwordStrength("Abcdefgh1234!?")).toBe(4);
  });

  it("rewards a long passphrase of plain words", () => {
    expect(passwordStrength("correct horse battery staple")).toBeGreaterThanOrEqual(3);
  });
});
