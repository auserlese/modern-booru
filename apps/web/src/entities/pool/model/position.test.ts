import { describe, expect, it } from "vitest";

import { positionLabel, progressPercent, stepIndex } from "./position";

describe("positionLabel", () => {
  it("pads to two digits", () => {
    expect(positionLabel(0, 12)).toBe("01 / 12");
    expect(positionLabel(11, 12)).toBe("12 / 12");
  });

  it("pads to the width of the total", () => {
    expect(positionLabel(4, 120)).toBe("005 / 120");
  });
});

describe("progressPercent", () => {
  it("runs from 0 to 100 and is 0 for one Post", () => {
    expect(progressPercent(0, 5)).toBe(0);
    expect(progressPercent(2, 5)).toBe(50);
    expect(progressPercent(4, 5)).toBe(100);
    expect(progressPercent(0, 1)).toBe(0);
  });
});

describe("stepIndex", () => {
  it("stays inside the loaded Posts", () => {
    expect(stepIndex(0, -1, 5)).toBe(0);
    expect(stepIndex(4, 1, 5)).toBe(4);
    expect(stepIndex(2, 1, 5)).toBe(3);
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
});
